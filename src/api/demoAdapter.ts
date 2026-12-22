/**
 * 로컬 데모 어댑터 — Supabase 환경변수가 없을 때 쓰인다.
 * localStorage 에 전체 상태를 JSON 으로 저장하고, supabase/schema.sql 의 RLS/RPC 와
 * 같은 권한 규칙을 TypeScript 로 강제한다. (프론트 개발 · 로컬 체험 · 자동화 테스트용)
 *
 * 데모 계정: 대표 운영자 gm / 플레이어 seoha, ihyun, yujin, siu … (비밀번호 demo1234)
 */
import { createBlueHourDb, createEmptyDb, type DemoDb, type DemoUser } from '../data/seed';
import { defaultCommunity } from './defaults';
import type {
  BagItem,
  Character,
  CharacterApplication,
  CharacterInput,
  CommuEvent,
  Community,
  CommunityPatch,
  DmMessage,
  DmMessageInput,
  DmRoom,
  DmRoomSummary,
  FloorMap,
  FloorMapInput,
  InvestigationDetail,
  InvestigationLog,
  InvestigationSession,
  InvestigationSessionInput,
  InvestigationState,
  InvestigationSummary,
  InviteCode,
  InviteCodeInput,
  LookResult,
  MediaFolder,
  Memo,
  Notice,
  NoticeInput,
  Post,
  PostInput,
  PostPatch,
  Prefs,
  Profile,
  RecordExport,
  RecordExportOptions,
  SessionInfo,
  Thread,
  ThreadSummary,
  TimelineBlockReason,
  TimelineTab,
} from '../types';
import { exportRecordVia } from '../utils/exportRecord';
import type { BootstrapOwnerInput, CommuBackend, RegisterInput } from './backend';
import { CommuError } from './errors';
import { EventBus } from './events';
import {
  DEFAULT_PREFS,
  LIMITS,
  buildDmSummaries,
  buildThreadSummaries,
  canSeeInvestigationLog,
  canSeePost,
  effectivePhase,
  emailToUsername,
  firstRoom,
  hasItem,
  invitePrefix,
  isInviteUsable,
  isStaffRole,
  mapToExportJson,
  newId,
  normalizeInviteCode,
  normalizeUsername,
  parseMapExportJson,
  randomCode,
  sanitizeMapForPlayer,
  sortNotices,
  targetKey,
  validateCharacterInput,
  validateDmBody,
  validateMapPatch,
  validateMapStructure,
  validateNickname,
  validatePassword,
  validatePostInput,
  validatePostPatch,
  validateSessionInput,
  validateUsername,
  type Viewer,
} from './rules';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

export interface DemoAdapterOptions {
  storage?: KeyValueStorage;
  storageKey?: string;
  /** 시계 주입 (테스트용) */
  now?: () => Date;
  /** 처음 저장소가 비어 있을 때 넣을 데이터 */
  seed?: 'blueHour' | 'empty';
  /** 기록 HTML 이미지 내려받기에 쓸 fetch */
  fetcher?: typeof fetch;
}

export interface DemoBackend extends CommuBackend {
  readonly mode: 'demo';
  /** 데모 데이터를 처음 상태로 되돌린다 */
  reset(seed?: 'blueHour' | 'empty'): Promise<void>;
}

const copy = <T>(v: T): T => structuredClone(v);
const buses = new WeakMap<object, EventBus>();

function defaultStorage(): KeyValueStorage {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (ls) {
      const probe = '__commu_probe__';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    }
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return new MemoryStorage();
}

const publicProfile = (u: DemoUser): Profile => ({
  id: u.id,
  username: u.username,
  nickname: u.nickname,
  role: u.role,
  prefs: { ...u.prefs },
  createdAt: u.createdAt,
});

class DemoAdapter implements DemoBackend {
  readonly mode = 'demo' as const;
  private readonly storage: KeyValueStorage;
  private readonly key: string;
  private readonly now: () => Date;
  private readonly seedKind: 'blueHour' | 'empty';
  private readonly fetcher?: typeof fetch;
  private readonly bus: EventBus;
  /** 저장소 용량 초과 시 메모리에만 유지 */
  private fallback: DemoDb | null = null;

  constructor(opts: DemoAdapterOptions = {}) {
    this.storage = opts.storage ?? defaultStorage();
    this.key = opts.storageKey ?? 'commu-kit:demo';
    this.now = opts.now ?? (() => new Date());
    this.seedKind = opts.seed ?? 'blueHour';
    this.fetcher = opts.fetcher;
    let bus = buses.get(this.storage);
    if (!bus) {
      bus = new EventBus();
      buses.set(this.storage, bus);
      const w = globalThis as { addEventListener?: (t: string, l: (e: StorageEvent) => void) => void };
      if (typeof w.addEventListener === 'function' && this.storage === (globalThis as { localStorage?: unknown }).localStorage) {
        const evKey = `${this.key}:event`;
        const b = bus;
        w.addEventListener('storage', (e) => {
          if (e.key === evKey && e.newValue) {
            try {
              b.emit(JSON.parse(e.newValue) as CommuEvent);
            } catch {
              /* 무시 */
            }
          }
        });
      }
    }
    this.bus = bus;
  }

  /* ================= 저장소 ================= */

  private load(): DemoDb {
    if (this.fallback) return this.fallback;
    const raw = this.storage.getItem(this.key);
    if (raw) {
      try {
        const db = JSON.parse(raw) as DemoDb;
        if (db && db.version === 1) return db;
      } catch {
        /* 손상된 데이터는 새로 만든다 */
      }
    }
    const db = this.seedKind === 'empty' ? createEmptyDb() : createBlueHourDb(this.now());
    this.save(db);
    return db;
  }

  private save(db: DemoDb): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(db));
      this.fallback = null;
    } catch (e) {
      console.warn('[commu demo] 저장 공간이 부족해 이 탭의 메모리에만 저장합니다.', e);
      this.fallback = db;
    }
  }

  private read<T>(fn: (db: DemoDb) => T): T {
    return copy(fn(this.load()));
  }

  private write<T>(fn: (db: DemoDb) => T, ...events: CommuEvent[]): T {
    const db = this.load();
    const result = fn(db);
    this.save(db);
    for (const ev of events) this.emit(ev);
    return copy(result);
  }

  private emit(ev: CommuEvent) {
    this.bus.emit(ev);
    try {
      this.storage.setItem(`${this.key}:event`, JSON.stringify({ ...ev, nonce: Math.random() }));
    } catch {
      /* 무시 */
    }
  }

  private iso(): string {
    return this.now().toISOString();
  }

  /* ================= 권한 도우미 ================= */

  private sessionUserId(): string | null {
    return this.storage.getItem(`${this.key}:session`);
  }

  private setSessionUser(id: string | null) {
    if (id) this.storage.setItem(`${this.key}:session`, id);
    else this.storage.removeItem(`${this.key}:session`);
  }

  private currentUser(db: DemoDb): DemoUser | null {
    const id = this.sessionUserId();
    return (id && db.users.find((u) => u.id === id)) || null;
  }

  private requireUser(db: DemoDb): DemoUser {
    const u = this.currentUser(db);
    if (!u) throw new CommuError('NOT_AUTHENTICATED');
    return u;
  }

  private requireStaff(db: DemoDb): DemoUser {
    const u = this.requireUser(db);
    if (!isStaffRole(u.role)) throw new CommuError('FORBIDDEN');
    return u;
  }

  private myCharIds(db: DemoDb, userId: string): string[] {
    return db.characters.filter((c) => c.ownerUserId === userId && c.kind === 'pc' && c.status === 'approved').map((c) => c.id);
  }

  private viewer(db: DemoDb, u: DemoUser): Viewer {
    return { userId: u.id, role: u.role, charIds: this.myCharIds(db, u.id) };
  }

  private sessionOpen(s: InvestigationSession): boolean {
    return effectivePhase(s, this.now()) === 'live';
  }

  /** SQL timeline_block_reason() 와 같은 판정 */
  private timelineBlockReason(db: DemoDb, u: DemoUser): 'ARCHIVED' | 'NOT_APPROVED' | 'TIMELINE_LOCKED' | null {
    if (isStaffRole(u.role)) return null;
    if (db.community.archived) return 'ARCHIVED';
    const mine = this.myCharIds(db, u.id);
    if (mine.length === 0) return 'NOT_APPROVED';
    const locked = db.sessions.some(
      (s) => s.lockTimeline && this.sessionOpen(s) && s.participantCharIds.some((id) => mine.includes(id)),
    );
    return locked ? 'TIMELINE_LOCKED' : null;
  }

  private assertPlayerWritable(db: DemoDb, u: DemoUser) {
    if (!isStaffRole(u.role) && db.community.archived) throw new CommuError('ARCHIVED');
  }

  private sessionInfo(db: DemoDb, u: DemoUser): SessionInfo {
    const characters = db.characters.filter((c) => c.ownerUserId === u.id);
    const active = characters.find((c) => c.kind === 'pc' && c.status === 'approved');
    return { user: publicProfile(u), characters: copy(characters), activeCharId: active?.id ?? null };
  }

  private ensureAllRoom(db: DemoDb): string {
    let room = db.dmRooms.find((r) => r.isAllRoom);
    if (!room) {
      room = { id: newId(), isAllRoom: true, createdAt: this.iso() };
      db.dmRooms.push(room);
    }
    return room.id;
  }

  private joinRoom(db: DemoDb, roomId: string, userId: string) {
    if (!db.dmParticipants.some((p) => p.roomId === roomId && p.userId === userId)) db.dmParticipants.push({ roomId, userId });
  }

  /* ================= 인증 · 계정 ================= */

  async getTimelineBlockReason(): Promise<TimelineBlockReason | null> {
    return this.read((db) => {
      const u = this.currentUser(db);
      if (!u) return null;
      return this.timelineBlockReason(db, u);
    });
  }

  async hasAnyOwner(): Promise<boolean> {
    return this.read((db) => db.users.some((u) => u.role === 'owner'));
  }

  async getSession(): Promise<SessionInfo | null> {
    return this.read((db) => {
      const u = this.currentUser(db);
      return u ? this.sessionInfo(db, u) : null;
    });
  }

  async bootstrapOwner(input: BootstrapOwnerInput): Promise<SessionInfo> {
    const username = validateUsername(input.username);
    validatePassword(input.password);
    const nickname = validateNickname(input.nickname);
    const name = (input.communityName ?? '').trim();
    if (!name || name.length > 40) throw new CommuError('VALIDATION', '커뮤 이름은 1~40자');
    return this.write(
      (db) => {
        if (db.users.length > 0) throw new CommuError('ALREADY_BOOTSTRAPPED');
        const user: DemoUser = { id: newId(), username, nickname, role: 'owner', prefs: { ...DEFAULT_PREFS }, createdAt: this.iso(), password: input.password };
        db.users.push(user);
        db.community = { ...defaultCommunity(name), ...{ name } };
        this.joinRoom(db, this.ensureAllRoom(db), user.id);
        this.setSessionUser(user.id);
        return this.sessionInfo(db, user);
      },
      { kind: 'profiles', action: 'insert' },
      { kind: 'community', action: 'update' },
    );
  }

  async login(username: string, password: string): Promise<SessionInfo> {
    return this.read((db) => {
      const name = username.includes('@') ? emailToUsername(username) : normalizeUsername(username);
      const u = db.users.find((x) => x.username === name);
      if (!u || u.password !== password) throw new CommuError('INVALID_CREDENTIALS');
      this.setSessionUser(u.id);
      return this.sessionInfo(db, u);
    });
  }

  async register(input: RegisterInput): Promise<SessionInfo> {
    const username = validateUsername(input.username);
    validatePassword(input.password);
    const nickname = validateNickname(input.nickname);
    const code = normalizeInviteCode(input.code);
    return this.write(
      (db) => {
        if (db.community.archived) throw new CommuError('ARCHIVED');
        if (db.users.some((u) => u.username === username)) throw new CommuError('USERNAME_TAKEN');
        const invite = db.inviteCodes.find((c) => c.code === code);
        if (!invite || !isInviteUsable(invite, this.now())) throw new CommuError('INVALID_INVITE');
        invite.usedCount += 1;
        const user: DemoUser = { id: newId(), username, nickname, role: 'player', prefs: { ...DEFAULT_PREFS }, createdAt: this.iso(), password: input.password };
        db.users.push(user);
        this.joinRoom(db, this.ensureAllRoom(db), user.id);
        this.setSessionUser(user.id);
        return this.sessionInfo(db, user);
      },
      { kind: 'profiles', action: 'insert' },
      { kind: 'invites', action: 'update' },
    );
  }

  async logout(): Promise<void> {
    this.setSessionUser(null);
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    validatePassword(newPassword);
    this.write((db) => {
      const u = this.requireUser(db);
      if (u.password !== currentPassword) throw new CommuError('INVALID_CREDENTIALS');
      u.password = newPassword;
    });
  }

  async updateNickname(nickname: string): Promise<Profile> {
    const n = validateNickname(nickname);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        u.nickname = n;
        return publicProfile(u);
      },
      { kind: 'profiles', action: 'update' },
    );
  }

  async updatePrefs(prefs: Partial<Prefs>): Promise<Profile> {
    return this.write((db) => {
      const u = this.requireUser(db);
      const next = { ...u.prefs };
      for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) if (typeof prefs[k] === 'boolean') next[k] = prefs[k]!;
      u.prefs = next;
      return publicProfile(u);
    });
  }

  async withdrawAccount(): Promise<void> {
    this.write(
      (db) => {
        const u = this.requireUser(db);
        if (u.role === 'owner') throw new CommuError('OWNER_CANNOT_WITHDRAW');
        const now = this.iso();
        const charIds = db.characters.filter((c) => c.ownerUserId === u.id).map((c) => c.id);
        for (const p of db.posts) {
          if (p.authorUserId === u.id && !p.deletedAt) p.deletedAt = now;
          if (p.authorUserId === u.id) p.authorUserId = null;
          if (p.authorCharId && charIds.includes(p.authorCharId)) p.authorCharId = null;
        }
        db.characters = db.characters.filter((c) => c.ownerUserId !== u.id);
        db.memos = db.memos.filter((m) => m.ownerUserId !== u.id && !charIds.includes(m.targetCharId));
        db.postReads = db.postReads.filter((r) => r.userId !== u.id);
        db.dmParticipants = db.dmParticipants.filter((p) => p.userId !== u.id);
        db.dmReads = db.dmReads.filter((r) => r.userId !== u.id);
        for (const m of db.dmMessages) if (m.senderUserId === u.id) m.senderUserId = null;
        db.states = db.states.filter((s) => !charIds.includes(s.charId));
        for (const l of db.logs) if (l.authorUserId === u.id) l.authorUserId = null;
        for (const n of db.notices) if (n.authorUserId === u.id) n.authorUserId = null;
        for (const c of db.inviteCodes) if (c.createdBy === u.id) c.createdBy = null;
        db.users = db.users.filter((x) => x.id !== u.id);
        this.setSessionUser(null);
      },
      { kind: 'profiles', action: 'delete' },
      { kind: 'characters', action: 'delete' },
      { kind: 'posts', action: 'change' },
    );
  }

  /* ================= 커뮤 · 운영 ================= */

  async getCommunity(): Promise<Community> {
    return this.read((db) => db.community);
  }

  async updateCommunity(patch: CommunityPatch): Promise<Community> {
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        const c = db.community;
        if (patch.archived !== undefined && patch.archived !== c.archived && u.role !== 'owner') throw new CommuError('FORBIDDEN');
        if (patch.name !== undefined) {
          const n = patch.name.trim();
          if (!n || n.length > 40) throw new CommuError('VALIDATION', '커뮤 이름은 1~40자');
          c.name = n;
        }
        if (patch.subtitle !== undefined) c.subtitle = patch.subtitle.slice(0, 80);
        if (patch.sceneText !== undefined) c.sceneText = patch.sceneText.slice(0, 80);
        if (patch.archived !== undefined) c.archived = patch.archived;
        if (patch.theme) {
          const t = { ...c.theme, ...patch.theme };
          t.boxAlpha = Math.min(1, Math.max(0, Number(t.boxAlpha)));
          t.boxRadius = Math.min(28, Math.max(0, Math.round(Number(t.boxRadius))));
          c.theme = t;
        }
        if (patch.profileShow) c.profileShow = { ...c.profileShow, ...patch.profileShow };
        if (patch.profileFields) {
          c.profileFields = patch.profileFields.map((f, i) => {
            const label = f.label.trim();
            if (!label || label.length > 6) throw new CommuError('VALIDATION', '항목 이름은 1~6자');
            if (f.unit.length > 4) throw new CommuError('VALIDATION', '단위는 최대 4자');
            return { ...f, label, order: i };
          });
        }
        return c;
      },
      { kind: 'community', action: 'update' },
    );
  }

  async listInviteCodes(): Promise<InviteCode[]> {
    return this.read((db) => {
      this.requireStaff(db);
      return [...db.inviteCodes].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    });
  }

  async createInviteCode(input: InviteCodeInput): Promise<InviteCode> {
    if (!Number.isInteger(input.maxUses) || input.maxUses < 1 || input.maxUses > 999) throw new CommuError('VALIDATION', '사용 한도는 1~999');
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        let code = input.code ? normalizeInviteCode(input.code) : '';
        if (code && !/^[A-Z0-9-]{4,32}$/.test(code)) throw new CommuError('VALIDATION', '코드는 영문 대문자·숫자·- 4~32자');
        if (!code) {
          do code = randomCode(invitePrefix(db.community.name));
          while (db.inviteCodes.some((c) => c.code === code));
        } else if (db.inviteCodes.some((c) => c.code === code)) {
          throw new CommuError('VALIDATION', '이미 있는 코드');
        }
        const ic: InviteCode = { id: newId(), code, usedCount: 0, maxUses: input.maxUses, expiresAt: input.expiresAt ?? null, revoked: false, createdBy: u.id, createdAt: this.iso() };
        db.inviteCodes.push(ic);
        return ic;
      },
      { kind: 'invites', action: 'insert' },
    );
  }

  async revokeInviteCode(id: string): Promise<InviteCode> {
    return this.write(
      (db) => {
        this.requireStaff(db);
        const c = db.inviteCodes.find((x) => x.id === id);
        if (!c) throw new CommuError('NOT_FOUND');
        c.revoked = true;
        return c;
      },
      { kind: 'invites', action: 'update', id },
    );
  }

  async listOwners(): Promise<Profile[]> {
    return this.read((db) => {
      this.requireUser(db);
      const rank = { owner: 0, admin: 1, player: 2 } as const;
      return db.users
        .map(publicProfile)
        .sort((a, b) => rank[a.role] - rank[b.role] || Date.parse(a.createdAt) - Date.parse(b.createdAt));
    });
  }

  async setOwnerRole(userId: string, role: 'admin' | 'player'): Promise<Profile> {
    if (role !== 'admin' && role !== 'player') throw new CommuError('VALIDATION');
    return this.write(
      (db) => {
        const me = this.requireUser(db);
        if (me.role !== 'owner') throw new CommuError('FORBIDDEN');
        const target = db.users.find((u) => u.id === userId);
        if (!target) throw new CommuError('NOT_FOUND');
        if (target.role === 'owner') throw new CommuError('FORBIDDEN');
        target.role = role;
        return publicProfile(target);
      },
      { kind: 'profiles', action: 'update', id: userId },
    );
  }

  /* ================= 캐릭터 · NPC ================= */

  async listCharacters(): Promise<Character[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const staff = isStaffRole(u.role);
      const v = this.viewer(db, u);
      const list = db.characters.filter((c) => staff || c.status === 'approved' || c.ownerUserId === u.id);
      const activity = new Map<string, number>();
      for (const p of db.posts) {
        if (!p.authorCharId || !canSeePost(p, v)) continue;
        activity.set(p.authorCharId, Math.max(activity.get(p.authorCharId) ?? 0, Date.parse(p.createdAt)));
      }
      return list.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'pc' ? -1 : 1;
        return (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ko');
      });
    });
  }

  async listApplications(): Promise<CharacterApplication[]> {
    return this.read((db) => {
      this.requireStaff(db);
      return db.characters
        .filter((c) => c.kind === 'pc' && c.status === 'pending')
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .map((c) => {
          const owner = db.users.find((u) => u.id === c.ownerUserId);
          return { character: c, ownerNickname: owner?.nickname ?? '', ownerUsername: owner?.username ?? '' };
        });
    });
  }

  async applyCharacter(input: CharacterInput): Promise<Character> {
    const v = validateCharacterInput(input);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        this.assertPlayerWritable(db, u);
        if (db.characters.some((c) => c.ownerUserId === u.id && c.kind === 'pc' && c.status !== 'rejected')) {
          throw new CommuError('ALREADY_HAS_CHARACTER');
        }
        const now = this.iso();
        const c: Character = { id: newId(), ownerUserId: u.id, kind: 'pc', status: 'pending', ...v, createdAt: now, updatedAt: now };
        db.characters.push(c);
        return c;
      },
      { kind: 'characters', action: 'insert' },
    );
  }

  private setStatus(charId: string, status: 'approved' | 'rejected'): Character {
    return this.write(
      (db) => {
        this.requireStaff(db);
        const c = db.characters.find((x) => x.id === charId && x.kind === 'pc');
        if (!c) throw new CommuError('NOT_FOUND');
        if (status === 'approved' && db.characters.some((x) => x.id !== c.id && x.ownerUserId === c.ownerUserId && x.kind === 'pc' && x.status === 'approved')) {
          throw new CommuError('ALREADY_HAS_CHARACTER');
        }
        c.status = status;
        c.updatedAt = this.iso();
        return c;
      },
      { kind: 'characters', action: 'update', id: charId },
    );
  }

  async approveApplication(charId: string): Promise<Character> {
    return this.setStatus(charId, 'approved');
  }

  async rejectApplication(charId: string): Promise<Character> {
    return this.setStatus(charId, 'rejected');
  }

  private patchCharacter(c: Character, input: Partial<CharacterInput>) {
    const v = validateCharacterInput({
      name: input.name ?? c.name,
      aff: input.aff ?? c.aff,
      age: input.age ?? c.age,
      sex: input.sex ?? c.sex,
      height: input.height ?? c.height,
      customValues: input.customValues ?? c.customValues,
      keys: input.keys ?? c.keys,
      quote: input.quote ?? c.quote,
      image: input.image === undefined ? c.image : input.image,
    });
    Object.assign(c, v, { updatedAt: this.iso() });
  }

  async updateCharacter(charId: string, input: Partial<CharacterInput>): Promise<Character> {
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        const c = db.characters.find((x) => x.id === charId);
        if (!c) throw new CommuError('NOT_FOUND');
        const staff = isStaffRole(u.role);
        if (!staff && c.ownerUserId !== u.id) throw new CommuError('FORBIDDEN');
        this.assertPlayerWritable(db, u);
        this.patchCharacter(c, input);
        if (!staff && c.status === 'rejected') c.status = 'pending';
        return c;
      },
      { kind: 'characters', action: 'update', id: charId },
    );
  }

  async createNpc(input: CharacterInput): Promise<Character> {
    const v = validateCharacterInput(input);
    return this.write(
      (db) => {
        this.requireStaff(db);
        const now = this.iso();
        const c: Character = { id: newId(), ownerUserId: null, kind: 'npc', status: 'approved', ...v, createdAt: now, updatedAt: now };
        db.characters.push(c);
        return c;
      },
      { kind: 'characters', action: 'insert' },
    );
  }

  async updateNpc(charId: string, input: Partial<CharacterInput>): Promise<Character> {
    return this.write(
      (db) => {
        this.requireStaff(db);
        const c = db.characters.find((x) => x.id === charId && x.kind === 'npc');
        if (!c) throw new CommuError('NOT_FOUND');
        this.patchCharacter(c, input);
        return c;
      },
      { kind: 'characters', action: 'update', id: charId },
    );
  }

  async deleteNpc(charId: string): Promise<void> {
    this.write(
      (db) => {
        this.requireStaff(db);
        if (!db.characters.some((x) => x.id === charId && x.kind === 'npc')) throw new CommuError('NOT_FOUND');
        db.characters = db.characters.filter((x) => x.id !== charId);
        db.memos = db.memos.filter((m) => m.targetCharId !== charId);
        for (const p of db.posts) if (p.authorCharId === charId) p.authorCharId = null;
      },
      { kind: 'characters', action: 'delete', id: charId },
    );
  }

  /* ================= 개인 메모 ================= */

  async listMyMemos(): Promise<Memo[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      // 운영자 예외 없음: 오직 작성자 본인 것만
      return db.memos.filter((m) => m.ownerUserId === u.id);
    });
  }

  async saveMemo(targetCharId: string, content: string): Promise<Memo | null> {
    if ([...(content ?? '')].length > LIMITS.memo) throw new CommuError('VALIDATION', `메모는 최대 ${LIMITS.memo}자`);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        if (!db.characters.some((c) => c.id === targetCharId)) throw new CommuError('NOT_FOUND');
        const idx = db.memos.findIndex((m) => m.ownerUserId === u.id && m.targetCharId === targetCharId);
        if (!content.trim()) {
          if (idx >= 0) db.memos.splice(idx, 1);
          return null;
        }
        const memo: Memo = { ownerUserId: u.id, targetCharId, content, updatedAt: this.iso() };
        if (idx >= 0) db.memos[idx] = memo;
        else db.memos.push(memo);
        return memo;
      },
      { kind: 'memos', action: 'change', id: targetCharId },
    );
  }

  /* ================= 타임라인 ================= */

  async listPosts(tab: TimelineTab): Promise<ThreadSummary[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const v = this.viewer(db, u);
      const visible = db.posts.filter((p) => canSeePost(p, v));
      // 부모가 안 보이는 답글은 제외
      const rootIds = new Set(visible.filter((p) => !p.parentId).map((p) => p.id));
      const posts = visible.filter((p) => !p.parentId || rootIds.has(p.parentId));
      const reads = new Map(db.postReads.filter((r) => r.userId === u.id).map((r) => [r.threadId, r.lastReadAt]));
      const myCharNames = db.characters.filter((c) => v.charIds.includes(c.id)).map((c) => c.name);
      return buildThreadSummaries(posts, { tab, viewer: v, myCharNames, reads });
    });
  }

  async getThread(rootId: string): Promise<Thread> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const v = this.viewer(db, u);
      let root = db.posts.find((p) => p.id === rootId);
      if (root?.parentId) root = db.posts.find((p) => p.id === root!.parentId);
      if (!root || !canSeePost(root, v)) throw new CommuError('NOT_FOUND');
      const replies = db.posts
        .filter((p) => p.parentId === root!.id && canSeePost(p, v))
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      return { root, replies };
    });
  }

  async markThreadRead(rootId: string): Promise<void> {
    this.write((db) => {
      const u = this.requireUser(db);
      const r = db.postReads.find((x) => x.userId === u.id && x.threadId === rootId);
      if (r) r.lastReadAt = this.iso();
      else db.postReads.push({ userId: u.id, threadId: rootId, lastReadAt: this.iso() });
    });
  }

  async createPost(input: PostInput): Promise<Post> {
    const v = validatePostInput(input);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        const viewer = this.viewer(db, u);
        const staff = isStaffRole(u.role);
        const type = input.type ?? 'post';
        let parent: Post | undefined;
        let priv = v.privCharIds;
        if (input.parentId) {
          parent = db.posts.find((p) => p.id === input.parentId);
          if (!parent || !canSeePost(parent, viewer)) throw new CommuError('NOT_FOUND');
          if (parent.parentId) throw new CommuError('VALIDATION', '답글에는 답글을 달 수 없습니다');
          if (parent.privCharIds.length) priv = [...parent.privCharIds];
        }
        if (priv.some((id) => !db.characters.some((c) => c.id === id && c.kind === 'pc'))) throw new CommuError('VALIDATION', '둘만 보기 상대');
        let charId: string | null;
        if (!staff) {
          if (type !== 'post') throw new CommuError('FORBIDDEN');
          const reason = this.timelineBlockReason(db, u);
          if (reason) throw new CommuError(reason);
          charId = input.charId ?? viewer.charIds[0] ?? null;
          if (!charId || !viewer.charIds.includes(charId)) throw new CommuError('FORBIDDEN');
          if (priv.length && !priv.includes(charId)) throw new CommuError('FORBIDDEN');
        } else if (type === 'narr' || type === 'note') {
          charId = null;
        } else if (type === 'npc') {
          charId = input.charId ?? null;
          if (!db.characters.some((c) => c.id === charId && c.kind === 'npc')) throw new CommuError('VALIDATION', 'NPC를 골라 주세요');
        } else {
          charId = input.charId ?? viewer.charIds[0] ?? null;
          if (!charId || !viewer.charIds.includes(charId)) throw new CommuError('VALIDATION', '캐릭터를 골라 주세요');
        }
        const now = this.iso();
        const post: Post = {
          id: newId(),
          parentId: parent?.id ?? null,
          type,
          authorUserId: u.id,
          authorCharId: charId,
          text: v.text,
          images: v.images,
          link: v.link,
          opts: v.opts,
          privCharIds: priv,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        db.posts.push(post);
        // 내가 쓴 답글/글은 읽음 처리
        const threadId = post.parentId ?? post.id;
        const r = db.postReads.find((x) => x.userId === u.id && x.threadId === threadId);
        if (r) r.lastReadAt = now;
        else db.postReads.push({ userId: u.id, threadId, lastReadAt: now });
        return post;
      },
      { kind: 'posts', action: 'insert', parentId: input.parentId ?? undefined },
    );
  }

  private editablePost(db: DemoDb, u: DemoUser, postId: string): Post {
    const p = db.posts.find((x) => x.id === postId);
    if (!p || !canSeePost(p, this.viewer(db, u))) throw new CommuError('NOT_FOUND');
    if (!isStaffRole(u.role)) {
      if (p.authorUserId !== u.id) throw new CommuError('FORBIDDEN');
      if (db.community.archived) throw new CommuError('ARCHIVED');
    }
    return p;
  }

  async updatePost(postId: string, patch: PostPatch): Promise<Post> {
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        const p = this.editablePost(db, u, postId);
        Object.assign(p, validatePostPatch(p, patch), { updatedAt: this.iso() });
        return p;
      },
      { kind: 'posts', action: 'update', id: postId },
    );
  }

  async deletePost(postId: string): Promise<void> {
    this.write(
      (db) => {
        const u = this.requireUser(db);
        const p = this.editablePost(db, u, postId);
        const now = this.iso();
        for (const x of db.posts) if ((x.id === p.id || x.parentId === p.id) && !x.deletedAt) x.deletedAt = now;
      },
      { kind: 'posts', action: 'delete', id: postId },
    );
  }

  /* ================= 오너 대화 ================= */

  private roomOf(db: DemoDb, roomId: string): DmRoom | null {
    const r = db.dmRooms.find((x) => x.id === roomId);
    if (!r) return null;
    return { ...r, participantUserIds: db.dmParticipants.filter((p) => p.roomId === roomId).map((p) => p.userId) };
  }

  private visibleRoom(db: DemoDb, u: DemoUser, roomId: string): DmRoom {
    const room = this.roomOf(db, roomId);
    // 운영자도 타인 간 1:1 대화는 볼 수 없다
    if (!room || !(room.isAllRoom || room.participantUserIds.includes(u.id))) throw new CommuError('NOT_FOUND');
    return room;
  }

  async listDmRooms(): Promise<DmRoomSummary[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const rooms = db.dmRooms
        .map((r) => this.roomOf(db, r.id)!)
        .filter((r) => r.isAllRoom || r.participantUserIds.includes(u.id));
      const ids = new Set(rooms.map((r) => r.id));
      const messages = db.dmMessages.filter((m) => ids.has(m.roomId));
      const reads = new Map(db.dmReads.filter((r) => r.userId === u.id).map((r) => [r.roomId, r.lastReadAt]));
      return buildDmSummaries(rooms, messages, {
        me: publicProfile(u),
        profiles: db.users.map(publicProfile),
        characters: db.characters.filter((c) => c.status === 'approved'),
        reads,
      });
    });
  }

  async openDirectDm(targetUserId: string): Promise<DmRoom> {
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        if (targetUserId === u.id || !db.users.some((x) => x.id === targetUserId)) throw new CommuError('VALIDATION', '대화 상대');
        this.assertPlayerWritable(db, u);
        const existing = db.dmRooms.find((r) => {
          if (r.isAllRoom) return false;
          const ps = db.dmParticipants.filter((p) => p.roomId === r.id).map((p) => p.userId);
          return ps.length === 2 && ps.includes(u.id) && ps.includes(targetUserId);
        });
        if (existing) return this.roomOf(db, existing.id)!;
        const id = newId();
        db.dmRooms.push({ id, isAllRoom: false, createdAt: this.iso() });
        this.joinRoom(db, id, u.id);
        this.joinRoom(db, id, targetUserId);
        return this.roomOf(db, id)!;
      },
      { kind: 'dm', action: 'insert' },
    );
  }

  async listDmMessages(roomId: string): Promise<DmMessage[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      this.visibleRoom(db, u, roomId);
      return db.dmMessages.filter((m) => m.roomId === roomId).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    });
  }

  async sendDmMessage(roomId: string, input: DmMessageInput): Promise<DmMessage> {
    const body = validateDmBody(input.text, input.images);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        this.visibleRoom(db, u, roomId);
        this.assertPlayerWritable(db, u);
        const m: DmMessage = { id: newId(), roomId, senderUserId: u.id, ...body, createdAt: this.iso() };
        db.dmMessages.push(m);
        const r = db.dmReads.find((x) => x.roomId === roomId && x.userId === u.id);
        if (r) r.lastReadAt = m.createdAt;
        else db.dmReads.push({ roomId, userId: u.id, lastReadAt: m.createdAt });
        return m;
      },
      { kind: 'dm', action: 'insert', parentId: roomId },
    );
  }

  async markDmRead(roomId: string): Promise<void> {
    this.write((db) => {
      const u = this.requireUser(db);
      this.visibleRoom(db, u, roomId);
      const r = db.dmReads.find((x) => x.roomId === roomId && x.userId === u.id);
      if (r) r.lastReadAt = this.iso();
      else db.dmReads.push({ roomId, userId: u.id, lastReadAt: this.iso() });
    });
  }

  /* ================= 공지 ================= */

  private validateNotice(input: Partial<NoticeInput>, current?: Notice) {
    const title = (input.title ?? current?.title ?? '').trim();
    if (!title || [...title].length > LIMITS.noticeTitle) throw new CommuError('VALIDATION', `제목은 1~${LIMITS.noticeTitle}자`);
    return { title, text: input.text ?? current?.text ?? '', pinned: input.pinned ?? current?.pinned ?? false };
  }

  async listNotices(): Promise<Notice[]> {
    return this.read((db) => {
      this.requireUser(db);
      return sortNotices(db.notices);
    });
  }

  async createNotice(input: NoticeInput): Promise<Notice> {
    const v = this.validateNotice(input);
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        const now = this.iso();
        const n: Notice = { id: newId(), ...v, authorUserId: u.id, createdAt: now, updatedAt: now };
        db.notices.push(n);
        return n;
      },
      { kind: 'notices', action: 'insert' },
    );
  }

  async updateNotice(id: string, patch: Partial<NoticeInput>): Promise<Notice> {
    return this.write(
      (db) => {
        this.requireStaff(db);
        const n = db.notices.find((x) => x.id === id);
        if (!n) throw new CommuError('NOT_FOUND');
        Object.assign(n, this.validateNotice(patch, n), { updatedAt: this.iso() });
        return n;
      },
      { kind: 'notices', action: 'update', id },
    );
  }

  async deleteNotice(id: string): Promise<void> {
    this.write(
      (db) => {
        this.requireStaff(db);
        if (!db.notices.some((x) => x.id === id)) throw new CommuError('NOT_FOUND');
        db.notices = db.notices.filter((x) => x.id !== id);
      },
      { kind: 'notices', action: 'delete', id },
    );
  }

  /* ================= 평면도 ================= */

  async listMaps(): Promise<FloorMap[]> {
    return this.read((db) => {
      this.requireStaff(db);
      return [...db.maps].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    });
  }

  private insertMap(db: DemoDb, v: ReturnType<typeof validateMapStructure>, ready: boolean): FloorMap {
    const now = this.iso();
    const m: FloorMap = { id: newId(), ...v, ready, createdAt: now, updatedAt: now };
    db.maps.push(m);
    return m;
  }

  async createMap(input: FloorMapInput = {}): Promise<FloorMap> {
    const base = {
      name: input.name ?? '새 평면도',
      gridW: input.gridW ?? 24,
      gridH: input.gridH ?? 14,
      floors: input.floors ?? [{ id: newId(), name: '1층', needItem: null, bgImageUrl: null, rooms: [] }],
    };
    const v = validateMapPatch({ ...base, id: '', ready: false, createdAt: '', updatedAt: '' }, { ready: input.ready ?? false });
    return this.write(
      (db) => {
        this.requireStaff(db);
        return this.insertMap(db, v, v.ready);
      },
      { kind: 'maps', action: 'insert' },
    );
  }

  async updateMap(id: string, patch: FloorMapInput): Promise<FloorMap> {
    return this.write(
      (db) => {
        this.requireStaff(db);
        const m = db.maps.find((x) => x.id === id);
        if (!m) throw new CommuError('NOT_FOUND');
        Object.assign(m, validateMapPatch(m, patch), { updatedAt: this.iso() });
        return m;
      },
      { kind: 'maps', action: 'update', id },
    );
  }

  async deleteMap(id: string): Promise<void> {
    this.write(
      (db) => {
        this.requireStaff(db);
        if (!db.maps.some((x) => x.id === id)) throw new CommuError('NOT_FOUND');
        if (db.sessions.some((s) => s.mapId === id)) throw new CommuError('MAP_IN_USE');
        db.maps = db.maps.filter((x) => x.id !== id);
      },
      { kind: 'maps', action: 'delete', id },
    );
  }

  async exportMapJson(id: string): Promise<string> {
    return this.read((db) => {
      this.requireStaff(db);
      const m = db.maps.find((x) => x.id === id);
      if (!m) throw new CommuError('NOT_FOUND');
      return mapToExportJson(m);
    });
  }

  async importMapJson(json: string): Promise<FloorMap> {
    const v = parseMapExportJson(json);
    return this.write(
      (db) => {
        this.requireStaff(db);
        return this.insertMap(db, v, false);
      },
      { kind: 'maps', action: 'insert' },
    );
  }

  /* ================= 조사 ================= */

  private participantChar(db: DemoDb, u: DemoUser, s: InvestigationSession): string | null {
    const mine = this.myCharIds(db, u.id);
    return s.participantCharIds.find((id) => mine.includes(id)) ?? null;
  }

  private canViewSession(db: DemoDb, u: DemoUser, s: InvestigationSession): boolean {
    return isStaffRole(u.role) || this.participantChar(db, u, s) !== null;
  }

  private syncStates(db: DemoDb, s: InvestigationSession) {
    const map = db.maps.find((m) => m.id === s.mapId);
    const start = map ? firstRoom(map) : { floorId: null, roomId: null };
    for (const charId of s.participantCharIds) {
      if (!db.states.some((x) => x.sessionId === s.id && x.charId === charId)) {
        db.states.push({ sessionId: s.id, charId, ap: s.defaultAp, maxAp: s.defaultAp, ...start, bag: [], doneTargetKeys: [] });
      }
    }
  }

  private validateParticipants(db: DemoDb, ids: string[]): string[] {
    const uniq = [...new Set(ids)];
    if (uniq.some((id) => !db.characters.some((c) => c.id === id && c.kind === 'pc' && c.status === 'approved'))) {
      throw new CommuError('VALIDATION', '참여자는 승인된 캐릭터만');
    }
    return uniq;
  }

  private addLog(db: DemoDb, l: Omit<InvestigationLog, 'id' | 'createdAt' | 'images' | 'shared' | 'label' | 'targetCharIds'> & Partial<InvestigationLog>): InvestigationLog {
    const log: InvestigationLog = { id: newId(), createdAt: this.iso(), images: [], shared: false, label: null, targetCharIds: [], ...l };
    db.logs.push(log);
    return log;
  }

  async listInvestigations(): Promise<InvestigationSummary[]> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const order = { live: 0, scheduled: 1, ended: 2 } as const;
      return db.sessions
        .filter((s) => this.canViewSession(db, u, s))
        .map((s) => ({ session: s, effectivePhase: effectivePhase(s, this.now()), mapName: db.maps.find((m) => m.id === s.mapId)?.name ?? '' }))
        .sort((a, b) => order[a.effectivePhase] - order[b.effectivePhase] || Date.parse(b.session.startsAt ?? b.session.createdAt) - Date.parse(a.session.startsAt ?? a.session.createdAt));
    });
  }

  async getInvestigation(sessionId: string): Promise<InvestigationDetail> {
    return this.read((db) => {
      const u = this.requireUser(db);
      const s = db.sessions.find((x) => x.id === sessionId);
      if (!s || !this.canViewSession(db, u, s)) throw new CommuError('NOT_FOUND');
      const map = db.maps.find((m) => m.id === s.mapId);
      if (!map) throw new CommuError('NOT_FOUND');
      const staff = isStaffRole(u.role);
      const myCharId = this.participantChar(db, u, s);
      const all = db.states.filter((x) => x.sessionId === s.id && s.participantCharIds.includes(x.charId));
      const v = this.viewer(db, u);
      return {
        session: s,
        effectivePhase: effectivePhase(s, this.now()),
        map: sanitizeMapForPlayer(map),
        myCharId,
        myState: all.find((x) => x.charId === myCharId) ?? null,
        states: staff ? all : all.filter((x) => x.charId === myCharId),
        positions: all.map((x) => ({ charId: x.charId, floorId: x.floorId, roomId: x.roomId })),
        logs: db.logs
          .filter((l) => l.sessionId === s.id && canSeeInvestigationLog(l, v))
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
      };
    });
  }

  async createInvestigation(input: InvestigationSessionInput): Promise<InvestigationSession> {
    validateSessionInput(input);
    return this.write(
      (db) => {
        this.requireStaff(db);
        const map = db.maps.find((m) => m.id === input.mapId);
        if (!map) throw new CommuError('NOT_FOUND');
        if (!map.ready) throw new CommuError('MAP_NOT_READY');
        const s: InvestigationSession = {
          id: newId(),
          name: input.name.trim(),
          mapId: map.id,
          phase: input.phase ?? 'scheduled',
          defaultAp: input.defaultAp ?? 5,
          startsAt: input.startsAt ?? null,
          endsAt: input.endsAt ?? null,
          lockTimeline: input.lockTimeline ?? false,
          participantCharIds: this.validateParticipants(db, input.participantCharIds),
          createdAt: this.iso(),
        };
        db.sessions.push(s);
        this.syncStates(db, s);
        return s;
      },
      { kind: 'investigations', action: 'insert' },
    );
  }

  async updateInvestigation(sessionId: string, patch: Partial<InvestigationSessionInput>): Promise<InvestigationSession> {
    validateSessionInput(patch);
    return this.write(
      (db) => {
        this.requireStaff(db);
        const s = db.sessions.find((x) => x.id === sessionId);
        if (!s) throw new CommuError('NOT_FOUND');
        if (patch.mapId !== undefined && patch.mapId !== s.mapId) {
          const map = db.maps.find((m) => m.id === patch.mapId);
          if (!map) throw new CommuError('NOT_FOUND');
          if (!map.ready) throw new CommuError('MAP_NOT_READY');
          s.mapId = map.id;
        }
        if (patch.name !== undefined) s.name = patch.name.trim();
        if (patch.defaultAp !== undefined) s.defaultAp = patch.defaultAp;
        if (patch.startsAt !== undefined) s.startsAt = patch.startsAt;
        if (patch.endsAt !== undefined) s.endsAt = patch.endsAt;
        if (patch.lockTimeline !== undefined) s.lockTimeline = patch.lockTimeline;
        if (patch.phase !== undefined) s.phase = patch.phase;
        if (patch.participantCharIds !== undefined) s.participantCharIds = this.validateParticipants(db, patch.participantCharIds);
        validateSessionInput({ startsAt: s.startsAt, endsAt: s.endsAt });
        this.syncStates(db, s);
        return s;
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  async deleteInvestigation(sessionId: string): Promise<void> {
    this.write(
      (db) => {
        this.requireStaff(db);
        if (!db.sessions.some((x) => x.id === sessionId)) throw new CommuError('NOT_FOUND');
        db.sessions = db.sessions.filter((x) => x.id !== sessionId);
        db.states = db.states.filter((x) => x.sessionId !== sessionId);
        db.logs = db.logs.filter((x) => x.sessionId !== sessionId);
      },
      { kind: 'investigations', action: 'delete', id: sessionId },
    );
  }

  /** SQL investigation_* RPC 공통 앞부분 */
  private playerContext(db: DemoDb, sessionId: string) {
    const u = this.requireUser(db);
    if (db.community.archived) throw new CommuError('ARCHIVED');
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new CommuError('NOT_FOUND');
    const charId = this.participantChar(db, u, s);
    if (!charId) throw new CommuError('FORBIDDEN');
    if (!this.sessionOpen(s)) throw new CommuError('SESSION_CLOSED');
    const state = db.states.find((x) => x.sessionId === s.id && x.charId === charId);
    const map = db.maps.find((m) => m.id === s.mapId);
    if (!state || !map) throw new CommuError('NOT_FOUND');
    const char = db.characters.find((c) => c.id === charId)!;
    return { u, s, charId, char, state, map };
  }

  async moveRoom(sessionId: string, floorId: string, roomId: string): Promise<InvestigationState> {
    return this.write(
      (db) => {
        const { u, charId, char, state, map } = this.playerContext(db, sessionId);
        const floor = map.floors.find((f) => f.id === floorId);
        const room = floor?.rooms.find((r) => r.id === roomId);
        if (!floor || !room) throw new CommuError('NOT_FOUND');
        if (!hasItem(state.bag, floor.needItem)) throw new CommuError('LOCKED', floor.needItem ?? undefined);
        if (!hasItem(state.bag, room.needItem)) throw new CommuError('LOCKED', room.needItem ?? undefined);
        // 방 이동은 행동권을 쓰지 않는다
        state.floorId = floor.id;
        state.roomId = room.id;
        this.addLog(db, { sessionId, kind: 'sys', authorUserId: u.id, authorCharId: charId, text: `${char.name} → ${room.name}` });
        return state;
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  async lookTarget(sessionId: string, targetIndex: number, password?: string): Promise<LookResult> {
    return this.write(
      (db) => {
        const { u, charId, state, map } = this.playerContext(db, sessionId);
        const floor = map.floors.find((f) => f.id === state.floorId);
        const room = floor?.rooms.find((r) => r.id === state.roomId);
        const target = room?.targets[targetIndex];
        if (!room || !target) throw new CommuError('NOT_FOUND');
        const key = targetKey(room.id, targetIndex);
        if (state.doneTargetKeys.includes(key)) throw new CommuError('ALREADY_DONE');
        if (state.ap < 1) throw new CommuError('NO_AP');
        const pw = target.password?.trim();
        // 비밀번호가 틀리면 행동권을 쓰지 않는다
        if (pw && (password ?? '').trim() !== pw) throw new CommuError('WRONG_PASSWORD');
        state.ap -= 1;
        state.doneTargetKeys.push(key);
        const log = this.addLog(db, {
          sessionId,
          kind: 'find',
          authorUserId: u.id,
          authorCharId: charId,
          label: `${room.name} · ${target.name}`,
          text: target.text,
          shared: false,
        });
        let item: BagItem | null = null;
        const reward = target.rewardItem?.trim();
        if (reward && !state.bag.some((b) => b.name === reward)) {
          item = { name: reward, desc: `${room.name} · ${target.name}에서 찾았다` };
          state.bag.push(item);
          this.addLog(db, { sessionId, kind: 'sys', authorUserId: u.id, authorCharId: charId, text: `${reward} 획득`, targetCharIds: [charId] });
        }
        return { log, state, item };
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  async shareFindLog(sessionId: string, logId: string): Promise<InvestigationLog> {
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        if (db.community.archived) throw new CommuError('ARCHIVED');
        const s = db.sessions.find((x) => x.id === sessionId);
        if (!s || !this.participantChar(db, u, s)) throw new CommuError('NOT_FOUND');
        const log = db.logs.find((l) => l.id === logId && l.sessionId === sessionId);
        if (!log || log.kind !== 'find' || log.authorUserId !== u.id) throw new CommuError('NOT_FOUND');
        log.shared = true;
        return log;
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  async sendInvestigationChat(sessionId: string, input: DmMessageInput): Promise<InvestigationLog> {
    const body = validateDmBody(input.text, input.images);
    return this.write(
      (db) => {
        const u = this.requireUser(db);
        const s = db.sessions.find((x) => x.id === sessionId);
        if (!s || !this.canViewSession(db, u, s)) throw new CommuError('NOT_FOUND');
        const staff = isStaffRole(u.role);
        if (!staff) {
          if (db.community.archived) throw new CommuError('ARCHIVED');
          if (!this.sessionOpen(s)) throw new CommuError('SESSION_CLOSED');
        }
        return this.addLog(db, { sessionId, kind: 'chat', authorUserId: u.id, authorCharId: staff ? null : this.participantChar(db, u, s), ...body });
      },
      { kind: 'investigations', action: 'insert', id: sessionId },
    );
  }

  async adjustParticipantAp(sessionId: string, charId: string, delta: number): Promise<InvestigationState> {
    if (!Number.isInteger(delta)) throw new CommuError('VALIDATION');
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        const st = db.states.find((x) => x.sessionId === sessionId && x.charId === charId);
        if (!st) throw new CommuError('NOT_FOUND');
        st.ap = Math.min(LIMITS.apMax, Math.max(0, st.ap + delta));
        st.maxAp = Math.max(st.maxAp, st.ap);
        this.addLog(db, { sessionId, kind: 'sys', authorUserId: u.id, authorCharId: null, text: `행동권 ${delta >= 0 ? '+' : ''}${delta} (남은 ${st.ap})`, targetCharIds: [charId] });
        return st;
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  async sendInvestigationNarration(sessionId: string, text: string, targetCharId?: string | null): Promise<InvestigationLog> {
    if (!text.trim()) throw new CommuError('VALIDATION', '지문을 입력해 주세요');
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        const s = db.sessions.find((x) => x.id === sessionId);
        if (!s) throw new CommuError('NOT_FOUND');
        if (targetCharId && !s.participantCharIds.includes(targetCharId)) throw new CommuError('VALIDATION', '참여자가 아닙니다');
        return this.addLog(db, { sessionId, kind: 'narr', authorUserId: u.id, authorCharId: null, text, targetCharIds: targetCharId ? [targetCharId] : [] });
      },
      { kind: 'investigations', action: 'insert', id: sessionId },
    );
  }

  async endInvestigation(sessionId: string): Promise<InvestigationSession> {
    return this.write(
      (db) => {
        const u = this.requireStaff(db);
        const s = db.sessions.find((x) => x.id === sessionId);
        if (!s) throw new CommuError('NOT_FOUND');
        const now = this.iso();
        s.phase = 'ended';
        if (!s.endsAt || Date.parse(s.endsAt) > Date.parse(now)) s.endsAt = now;
        if (s.startsAt && Date.parse(s.startsAt) >= Date.parse(now)) s.startsAt = new Date(Date.parse(now) - 1000).toISOString();
        this.addLog(db, { sessionId, kind: 'sys', authorUserId: u.id, authorCharId: null, text: '조사가 끝났다.' });
        return s;
      },
      { kind: 'investigations', action: 'update', id: sessionId },
    );
  }

  /* ================= 미디어 · 기록 · 실시간 ================= */

  async uploadImage(file: Blob, folder: MediaFolder): Promise<string> {
    const db = this.load();
    const u = this.requireUser(db);
    if ((folder === 'community' || folder === 'maps') && !isStaffRole(u.role)) throw new CommuError('FORBIDDEN');
    if (!file.type.startsWith('image/')) throw new CommuError('VALIDATION', '이미지 파일만 올릴 수 있습니다');
    if (file.size > LIMITS.imageBytes) throw new CommuError('VALIDATION', '이미지는 10MB 이하');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${file.type};base64,${btoa(bin)}`;
  }

  async exportRecord(options: RecordExportOptions): Promise<RecordExport> {
    return exportRecordVia(this, options, this.fetcher);
  }

  subscribe(onEvent: (event: CommuEvent) => void): () => void {
    return this.bus.on(onEvent);
  }

  async reset(seed: 'blueHour' | 'empty' = this.seedKind): Promise<void> {
    this.fallback = null;
    this.save(seed === 'empty' ? createEmptyDb() : createBlueHourDb(this.now()));
    this.setSessionUser(null);
    this.emit({ kind: 'community', action: 'change' });
  }
}

export function createDemoAdapter(options: DemoAdapterOptions = {}): DemoBackend {
  return new DemoAdapter(options);
}
