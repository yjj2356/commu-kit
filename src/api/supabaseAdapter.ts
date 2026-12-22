/**
 * Supabase 어댑터 — Auth + Postgres(RLS/RPC) + Storage(commu-media) + Realtime.
 * 권한은 supabase/schema.sql 이 DB에서 강제하며, 이 파일은 데이터 매핑과 오류 변환을 맡는다.
 *
 * 전제: Supabase Auth > Email 에서 "Confirm email" 을 끈다 (아이디@commu.local 내부 이메일 사용).
 */
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Character,
  CharacterApplication,
  CharacterInput,
  CommuEvent,
  CommuEventKind,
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
  InvestigationPosition,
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
  PlayerMap,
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
import { defaultCommunity } from './defaults';
import { CommuError, codeFromMessage, type ErrorCode } from './errors';
import {
  DEFAULT_PREFS,
  LIMITS,
  buildDmSummaries,
  buildThreadSummaries,
  effectivePhase,
  invitePrefix,
  isStaffRole,
  mapToExportJson,
  newId,
  normalizeInviteCode,
  parseMapExportJson,
  randomCode,
  sortNotices,
  usernameToEmail,
  validateCharacterInput,
  validateDmBody,
  validateMapPatch,
  validateNickname,
  validatePassword,
  validatePostInput,
  validatePostPatch,
  validateSessionInput,
  validateUsername,
} from './rules';

export interface SupabaseAdapterOptions {
  url: string;
  anonKey: string;
  /** 테스트용 클라이언트 주입 */
  client?: AnyClient;
}

// 스키마 타입 생성 없이 쓰므로 행은 Row(any)로 받는다
type AnyClient = SupabaseClient<any, any, any>;

export const MEDIA_BUCKET = 'commu-media';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/* ---------- 행 매핑 (snake_case → camelCase) ---------- */

const arr = <T = string>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export const mapProfile = (r: Row): Profile => ({
  id: r.id,
  username: r.username,
  nickname: r.nickname,
  role: r.role,
  prefs: { ...DEFAULT_PREFS, ...(r.prefs ?? {}) },
  createdAt: r.created_at,
});

export const mapCommunity = (r: Row | null): Community => {
  const d = defaultCommunity();
  if (!r) return d;
  return {
    name: r.name ?? d.name,
    subtitle: r.subtitle ?? '',
    sceneText: r.scene_text ?? '',
    archived: !!r.archived,
    theme: { ...d.theme, ...(r.theme ?? {}) },
    profileFields: Array.isArray(r.profile_fields) ? r.profile_fields : d.profileFields,
    profileShow: { ...d.profileShow, ...(r.profile_show ?? {}) },
  };
};

export const mapInvite = (r: Row): InviteCode => ({
  id: r.id,
  code: r.code,
  usedCount: r.used_count,
  maxUses: r.max_uses,
  expiresAt: r.expires_at,
  revoked: !!r.revoked,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

export const mapCharacter = (r: Row): Character => ({
  id: r.id,
  ownerUserId: r.owner_user_id,
  kind: r.kind,
  status: r.status,
  name: r.name,
  aff: r.aff ?? '',
  age: r.age ?? '',
  sex: r.sex ?? '',
  height: r.height ?? '',
  customValues: r.custom_values ?? {},
  keys: arr(r.keys),
  quote: r.quote ?? '',
  image: r.image ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const charToRow = (v: ReturnType<typeof validateCharacterInput>) => ({
  name: v.name,
  aff: v.aff,
  age: v.age,
  sex: v.sex,
  height: v.height,
  custom_values: v.customValues,
  keys: v.keys,
  quote: v.quote,
  image: v.image,
});

export const mapPost = (r: Row): Post => ({
  id: r.id,
  parentId: r.parent_id,
  type: r.type,
  authorUserId: r.author_user_id,
  authorCharId: r.author_char_id,
  text: r.text ?? '',
  images: arr(r.images),
  link: r.link ?? null,
  opts: arr(r.opts),
  privCharIds: arr(r.priv_char_ids),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export const mapMemo = (r: Row): Memo => ({ ownerUserId: r.owner_user_id, targetCharId: r.target_char_id, content: r.content, updatedAt: r.updated_at });

export const mapDmMessage = (r: Row): DmMessage => ({
  id: r.id,
  roomId: r.room_id,
  senderUserId: r.sender_user_id,
  text: r.text ?? '',
  images: arr(r.images),
  createdAt: r.created_at,
});

export const mapNotice = (r: Row): Notice => ({
  id: r.id,
  pinned: !!r.pinned,
  title: r.title,
  text: r.text ?? '',
  authorUserId: r.author_user_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const mapFloorMap = (r: Row): FloorMap => ({
  id: r.id,
  name: r.name,
  gridW: r.grid_w,
  gridH: r.grid_h,
  ready: !!r.ready,
  floors: arr(r.floors),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const mapSession = (r: Row): InvestigationSession => ({
  id: r.id,
  name: r.name,
  mapId: r.map_id,
  phase: r.phase,
  defaultAp: r.default_ap,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  lockTimeline: !!r.lock_timeline,
  participantCharIds: arr(r.participant_char_ids),
  createdAt: r.created_at,
});

export const mapState = (r: Row): InvestigationState => ({
  sessionId: r.session_id,
  charId: r.char_id,
  ap: r.ap,
  maxAp: r.max_ap,
  floorId: r.floor_id,
  roomId: r.room_id,
  bag: arr(r.bag),
  doneTargetKeys: arr(r.done_target_keys),
});

export const mapLog = (r: Row): InvestigationLog => ({
  id: r.id,
  sessionId: r.session_id,
  kind: r.kind,
  authorUserId: r.author_user_id,
  authorCharId: r.author_char_id,
  label: r.label,
  text: r.text ?? '',
  images: arr(r.images),
  shared: !!r.shared,
  targetCharIds: arr(r.target_char_ids),
  createdAt: r.created_at,
});

/* ---------- 오류 변환 ---------- */

export function toCommuError(err: PostgrestError | { message?: string; code?: string; status?: number } | null | undefined, fallback: ErrorCode = 'UNKNOWN'): CommuError {
  if (!err) return new CommuError(fallback);
  const code = codeFromMessage(err.message);
  if (code) {
    const detail = err.message?.split(':').slice(1).join(':').trim();
    return new CommuError(code, detail || undefined);
  }
  const pg = (err as { code?: string }).code;
  if (pg === '42501' || pg === 'PGRST301') return new CommuError('FORBIDDEN');
  if (pg === 'PGRST116') return new CommuError('NOT_FOUND');
  if (pg === '23514' || pg === '22001' || pg === '23502') return new CommuError('VALIDATION', err.message);
  if (/fetch|network/i.test(err.message ?? '')) return new CommuError('NETWORK');
  return new CommuError(fallback, err.message);
}

function unwrap<T>(res: { data: T | null; error: PostgrestError | null }, fallback: ErrorCode = 'UNKNOWN'): T {
  if (res.error) throw toCommuError(res.error, fallback);
  return res.data as T;
}

const TABLE_EVENTS: Record<string, CommuEventKind> = {
  community_settings: 'community',
  profiles: 'profiles',
  characters: 'characters',
  posts: 'posts',
  dm_messages: 'dm',
  dm_rooms: 'dm',
  notices: 'notices',
  floor_maps: 'maps',
  investigation_sessions: 'investigations',
  investigation_states: 'investigations',
  investigation_logs: 'investigations',
};

class SupabaseAdapter implements CommuBackend {
  readonly mode = 'supabase' as const;
  readonly sb: AnyClient;

  constructor(opts: SupabaseAdapterOptions) {
    this.sb =
      opts.client ??
      createClient<any>(opts.url, opts.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      });
  }

  /* ================= 도우미 ================= */

  private async uid(): Promise<string> {
    const { data } = await this.sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new CommuError('NOT_AUTHENTICATED');
    return id;
  }

  private async me(): Promise<SessionInfo> {
    const s = await this.getSession();
    if (!s) throw new CommuError('NOT_AUTHENTICATED');
    return s;
  }

  private async rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const res = await this.sb.rpc(fn, args);
    if (res.error) throw toCommuError(res.error);
    return res.data as T;
  }

  private async signUpOrSignIn(email: string, password: string): Promise<void> {
    const up = await this.sb.auth.signUp({ email, password });
    if (!up.error && up.data.session) return;
    // 이미 있는 Auth 계정(프로필 생성 전 중단된 가입)이면 로그인으로 이어간다
    const inn = await this.sb.auth.signInWithPassword({ email, password });
    if (inn.error || !inn.data.session) {
      if (up.error && /already|registered|exists/i.test(up.error.message)) throw new CommuError('USERNAME_TAKEN');
      if (!up.error && !up.data.session) {
        throw new CommuError('VALIDATION', 'Supabase Auth 설정에서 Confirm email 을 꺼 주세요');
      }
      throw toCommuError(up.error ?? inn.error, 'UNKNOWN');
    }
  }

  /* ================= 인증 · 계정 ================= */

  async hasAnyOwner(): Promise<boolean> {
    return !!(await this.rpc<boolean>('has_any_owner'));
  }

  async getSession(): Promise<SessionInfo | null> {
    const { data } = await this.sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) return null;
    const prof = unwrap(await this.sb.from('profiles').select('*').eq('id', id).maybeSingle());
    if (!prof) return null;
    const chars = unwrap(await this.sb.from('characters').select('*').eq('owner_user_id', id)).map(mapCharacter);
    const active = chars.find((c) => c.kind === 'pc' && c.status === 'approved');
    return { user: mapProfile(prof), characters: chars, activeCharId: active?.id ?? null };
  }

  async bootstrapOwner(input: BootstrapOwnerInput): Promise<SessionInfo> {
    const username = validateUsername(input.username);
    validatePassword(input.password);
    const nickname = validateNickname(input.nickname);
    const name = input.communityName.trim();
    if (!name || name.length > 40) throw new CommuError('VALIDATION', '커뮤 이름은 1~40자');
    if (await this.hasAnyOwner()) throw new CommuError('ALREADY_BOOTSTRAPPED');
    await this.signUpOrSignIn(usernameToEmail(username), input.password);
    await this.rpc('bootstrap_owner', { p_username: username, p_nickname: nickname, p_community_name: name });
    return this.me();
  }

  async login(username: string, password: string): Promise<SessionInfo> {
    const res = await this.sb.auth.signInWithPassword({ email: usernameToEmail(username), password });
    if (res.error) throw new CommuError(/fetch|network/i.test(res.error.message) ? 'NETWORK' : 'INVALID_CREDENTIALS');
    const s = await this.getSession();
    if (!s) {
      await this.sb.auth.signOut();
      throw new CommuError('INVALID_CREDENTIALS', '가입이 끝나지 않은 계정입니다');
    }
    return s;
  }

  async register(input: RegisterInput): Promise<SessionInfo> {
    const username = validateUsername(input.username);
    validatePassword(input.password);
    const nickname = validateNickname(input.nickname);
    await this.signUpOrSignIn(usernameToEmail(username), input.password);
    try {
      await this.rpc('register_with_invite_code', { p_code: normalizeInviteCode(input.code), p_username: username, p_nickname: nickname });
    } catch (e) {
      await this.sb.auth.signOut();
      throw e;
    }
    return this.me();
  }

  async logout(): Promise<void> {
    await this.sb.auth.signOut();
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    validatePassword(newPassword);
    const { data } = await this.sb.auth.getSession();
    const email = data.session?.user.email;
    if (!email) throw new CommuError('NOT_AUTHENTICATED');
    const check = await this.sb.auth.signInWithPassword({ email, password: currentPassword });
    if (check.error) throw new CommuError('INVALID_CREDENTIALS');
    const res = await this.sb.auth.updateUser({ password: newPassword });
    if (res.error) throw toCommuError(res.error, 'VALIDATION');
  }

  async updateNickname(nickname: string): Promise<Profile> {
    const n = validateNickname(nickname);
    const id = await this.uid();
    return mapProfile(unwrap(await this.sb.from('profiles').update({ nickname: n }).eq('id', id).select().single()));
  }

  async updatePrefs(prefs: Partial<Prefs>): Promise<Profile> {
    const s = await this.me();
    const next = { ...s.user.prefs };
    for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) if (typeof prefs[k] === 'boolean') next[k] = prefs[k]!;
    return mapProfile(unwrap(await this.sb.from('profiles').update({ prefs: next }).eq('id', s.user.id).select().single()));
  }

  async withdrawAccount(): Promise<void> {
    await this.rpc('withdraw_my_account');
    await this.sb.auth.signOut();
  }

  /* ================= 커뮤 · 운영 ================= */

  async getCommunity(): Promise<Community> {
    return mapCommunity(unwrap(await this.sb.from('community_settings').select('*').eq('id', 1).maybeSingle()));
  }

  async updateCommunity(patch: CommunityPatch): Promise<Community> {
    const cur = await this.getCommunity();
    const row: Row = {};
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n || n.length > 40) throw new CommuError('VALIDATION', '커뮤 이름은 1~40자');
      row.name = n;
    }
    if (patch.subtitle !== undefined) row.subtitle = patch.subtitle.slice(0, 80);
    if (patch.sceneText !== undefined) row.scene_text = patch.sceneText.slice(0, 80);
    if (patch.archived !== undefined) row.archived = patch.archived;
    if (patch.theme) {
      const t = { ...cur.theme, ...patch.theme };
      t.boxAlpha = Math.min(1, Math.max(0, Number(t.boxAlpha)));
      t.boxRadius = Math.min(28, Math.max(0, Math.round(Number(t.boxRadius))));
      row.theme = t;
    }
    if (patch.profileShow) row.profile_show = { ...cur.profileShow, ...patch.profileShow };
    if (patch.profileFields) {
      row.profile_fields = patch.profileFields.map((f, i) => {
        const label = f.label.trim();
        if (!label || label.length > 6) throw new CommuError('VALIDATION', '항목 이름은 1~6자');
        if (f.unit.length > 4) throw new CommuError('VALIDATION', '단위는 최대 4자');
        return { ...f, label, order: i };
      });
    }
    const res = await this.sb.from('community_settings').update(row).eq('id', 1).select().maybeSingle();
    const data = unwrap(res);
    if (!data) throw new CommuError('FORBIDDEN');
    return mapCommunity(data);
  }

  async listInviteCodes(): Promise<InviteCode[]> {
    return unwrap(await this.sb.from('invite_codes').select('*').order('created_at', { ascending: false })).map(mapInvite);
  }

  async createInviteCode(input: InviteCodeInput): Promise<InviteCode> {
    if (!Number.isInteger(input.maxUses) || input.maxUses < 1 || input.maxUses > 999) throw new CommuError('VALIDATION', '사용 한도는 1~999');
    const id = await this.uid();
    const prefix = invitePrefix((await this.getCommunity()).name);
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = input.code ? normalizeInviteCode(input.code) : randomCode(prefix);
      const res = await this.sb
        .from('invite_codes')
        .insert({ code, max_uses: input.maxUses, expires_at: input.expiresAt ?? null, created_by: id })
        .select()
        .single();
      if (!res.error) return mapInvite(res.data);
      if (res.error.code !== '23505' || input.code) throw toCommuError(res.error, 'VALIDATION');
    }
    throw new CommuError('UNKNOWN', '코드 생성 실패');
  }

  async revokeInviteCode(id: string): Promise<InviteCode> {
    const data = unwrap(await this.sb.from('invite_codes').update({ revoked: true }).eq('id', id).select().maybeSingle());
    if (!data) throw new CommuError('NOT_FOUND');
    return mapInvite(data);
  }

  async listOwners(): Promise<Profile[]> {
    const rank = { owner: 0, admin: 1, player: 2 } as const;
    return unwrap(await this.sb.from('profiles').select('*').order('created_at'))
      .map(mapProfile)
      .sort((a, b) => rank[a.role] - rank[b.role]);
  }

  async setOwnerRole(userId: string, role: 'admin' | 'player'): Promise<Profile> {
    return mapProfile(await this.rpc('set_member_role', { p_user_id: userId, p_role: role }));
  }

  /* ================= 캐릭터 · NPC ================= */

  async listCharacters(): Promise<Character[]> {
    const [chars, posts] = await Promise.all([
      this.sb.from('characters').select('*'),
      this.sb.from('posts').select('author_char_id, created_at').is('deleted_at', null).order('created_at', { ascending: false }).limit(2000),
    ]);
    const list = unwrap(chars).map(mapCharacter);
    const activity = new Map<string, number>();
    for (const p of unwrap(posts) as Row[]) {
      if (p.author_char_id && !activity.has(p.author_char_id)) activity.set(p.author_char_id, Date.parse(p.created_at));
    }
    return list.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'pc' ? -1 : 1;
      return (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ko');
    });
  }

  async listApplications(): Promise<CharacterApplication[]> {
    const chars = unwrap(await this.sb.from('characters').select('*').eq('kind', 'pc').eq('status', 'pending').order('created_at')).map(mapCharacter);
    const ids = [...new Set(chars.map((c) => c.ownerUserId).filter(Boolean))] as string[];
    const owners = ids.length ? unwrap(await this.sb.from('profiles').select('*').in('id', ids)).map(mapProfile) : [];
    return chars.map((c) => {
      const o = owners.find((p) => p.id === c.ownerUserId);
      return { character: c, ownerNickname: o?.nickname ?? '', ownerUsername: o?.username ?? '' };
    });
  }

  async applyCharacter(input: CharacterInput): Promise<Character> {
    const v = validateCharacterInput(input);
    const id = await this.uid();
    const res = await this.sb
      .from('characters')
      .insert({ ...charToRow(v), owner_user_id: id, kind: 'pc', status: 'pending' })
      .select()
      .single();
    if (res.error) {
      if (res.error.code === '23505') throw new CommuError('ALREADY_HAS_CHARACTER');
      if (res.error.code === '42501' && (await this.getCommunity()).archived) throw new CommuError('ARCHIVED');
      throw toCommuError(res.error);
    }
    return mapCharacter(res.data);
  }

  private async setStatus(charId: string, status: 'approved' | 'rejected'): Promise<Character> {
    const res = await this.sb.from('characters').update({ status }).eq('id', charId).eq('kind', 'pc').select().maybeSingle();
    if (res.error?.code === '23505') throw new CommuError('ALREADY_HAS_CHARACTER');
    const data = unwrap(res);
    if (!data) throw new CommuError('NOT_FOUND');
    return mapCharacter(data);
  }

  approveApplication(charId: string) {
    return this.setStatus(charId, 'approved');
  }

  rejectApplication(charId: string) {
    return this.setStatus(charId, 'rejected');
  }

  private async patchCharacter(charId: string, input: Partial<CharacterInput>, kind: 'pc' | 'npc' | null): Promise<Character> {
    let q = this.sb.from('characters').select('*').eq('id', charId);
    if (kind) q = q.eq('kind', kind);
    const cur = unwrap(await q.maybeSingle());
    if (!cur) throw new CommuError('NOT_FOUND');
    const c = mapCharacter(cur);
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
    const res = await this.sb.from('characters').update(charToRow(v)).eq('id', charId).select().maybeSingle();
    if (res.error?.code === '42501' && (await this.getCommunity()).archived) throw new CommuError('ARCHIVED');
    const data = unwrap(res);
    if (!data) throw new CommuError((await this.getCommunity()).archived ? 'ARCHIVED' : 'FORBIDDEN');
    return mapCharacter(data);
  }

  updateCharacter(charId: string, input: Partial<CharacterInput>) {
    return this.patchCharacter(charId, input, null);
  }

  async createNpc(input: CharacterInput): Promise<Character> {
    const v = validateCharacterInput(input);
    return mapCharacter(
      unwrap(await this.sb.from('characters').insert({ ...charToRow(v), owner_user_id: null, kind: 'npc', status: 'approved' }).select().single(), 'FORBIDDEN'),
    );
  }

  updateNpc(charId: string, input: Partial<CharacterInput>) {
    return this.patchCharacter(charId, input, 'npc');
  }

  async deleteNpc(charId: string): Promise<void> {
    const data = unwrap(await this.sb.from('characters').delete().eq('id', charId).eq('kind', 'npc').select('id'));
    if (!data?.length) throw new CommuError('NOT_FOUND');
  }

  /* ================= 개인 메모 ================= */

  async listMyMemos(): Promise<Memo[]> {
    const id = await this.uid();
    // RLS 가 본인 것만 돌려주지만, 의도를 분명히 하려고 조건도 건다
    return unwrap(await this.sb.from('memos').select('*').eq('owner_user_id', id)).map(mapMemo);
  }

  async saveMemo(targetCharId: string, content: string): Promise<Memo | null> {
    if ([...(content ?? '')].length > LIMITS.memo) throw new CommuError('VALIDATION', `메모는 최대 ${LIMITS.memo}자`);
    const id = await this.uid();
    if (!content.trim()) {
      unwrap(await this.sb.from('memos').delete().eq('owner_user_id', id).eq('target_char_id', targetCharId));
      return null;
    }
    return mapMemo(
      unwrap(
        await this.sb
          .from('memos')
          .upsert({ owner_user_id: id, target_char_id: targetCharId, content, updated_at: new Date().toISOString() })
          .select()
          .single(),
      ),
    );
  }

  /* ================= 타임라인 ================= */

  async getTimelineBlockReason(): Promise<TimelineBlockReason | null> {
    const reason = await this.rpc<string | null>('timeline_block_reason');
    if (reason === 'ARCHIVED' || reason === 'NOT_APPROVED' || reason === 'TIMELINE_LOCKED') return reason;
    return null;
  }

  async listPosts(tab: TimelineTab): Promise<ThreadSummary[]> {
    const s = await this.me();
    const [posts, reads, chars] = await Promise.all([
      this.sb.from('posts').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(3000),
      this.sb.from('post_reads').select('thread_id, last_read_at').eq('user_id', s.user.id),
      this.sb.from('characters').select('id, name').eq('owner_user_id', s.user.id).eq('status', 'approved'),
    ]);
    const list = unwrap(posts).map(mapPost);
    const rootIds = new Set(list.filter((p) => !p.parentId).map((p) => p.id));
    const myChars = unwrap(chars) as Row[];
    return buildThreadSummaries(
      list.filter((p) => !p.parentId || rootIds.has(p.parentId)),
      {
        tab,
        viewer: { userId: s.user.id, role: s.user.role, charIds: myChars.map((c) => c.id) },
        myCharNames: myChars.map((c) => c.name),
        reads: new Map((unwrap(reads) as Row[]).map((r) => [r.thread_id, r.last_read_at])),
      },
    );
  }

  async getThread(rootId: string): Promise<Thread> {
    let root: Row | null = unwrap(await this.sb.from('posts').select('*').eq('id', rootId).is('deleted_at', null).maybeSingle());
    if (root?.parent_id) root = unwrap(await this.sb.from('posts').select('*').eq('id', root.parent_id).is('deleted_at', null).maybeSingle());
    if (!root) throw new CommuError('NOT_FOUND');
    const replies = unwrap(await this.sb.from('posts').select('*').eq('parent_id', root.id).is('deleted_at', null).order('created_at')).map(mapPost);
    return { root: mapPost(root), replies };
  }

  async markThreadRead(rootId: string): Promise<void> {
    const id = await this.uid();
    unwrap(await this.sb.from('post_reads').upsert({ user_id: id, thread_id: rootId, last_read_at: new Date().toISOString() }));
  }

  async createPost(input: PostInput): Promise<Post> {
    const v = validatePostInput(input);
    const s = await this.me();
    const staff = isStaffRole(s.user.role);
    const type = input.type ?? 'post';
    let charId: string | null = input.charId ?? null;
    if (type === 'narr' || type === 'note') charId = null;
    else if (!charId && (type === 'post' || !staff)) charId = s.activeCharId;
    if (!staff && !charId) {
      // 승인된 캐릭터가 없으면 트리거의 VALIDATION 보다 정확한 이유(NOT_APPROVED 등)를 돌려준다
      const reason = await this.rpc<string | null>('timeline_block_reason');
      throw new CommuError((codeFromMessage(reason) ?? 'NOT_APPROVED') as ErrorCode);
    }
    const res = await this.sb
      .from('posts')
      .insert({
        parent_id: input.parentId ?? null,
        type,
        author_user_id: s.user.id,
        author_char_id: charId,
        text: v.text,
        images: v.images,
        link: v.link,
        opts: v.opts,
        priv_char_ids: v.privCharIds,
      })
      .select()
      .single();
    if (res.error) {
      if (res.error.code === '42501') {
        const reason = await this.rpc<string | null>('timeline_block_reason');
        throw new CommuError((codeFromMessage(reason) ?? 'FORBIDDEN') as ErrorCode);
      }
      throw toCommuError(res.error);
    }
    const post = mapPost(res.data);
    await this.markThreadRead(post.parentId ?? post.id).catch(() => undefined);
    return post;
  }

  async updatePost(postId: string, patch: PostPatch): Promise<Post> {
    const cur = unwrap(await this.sb.from('posts').select('*').eq('id', postId).is('deleted_at', null).maybeSingle());
    if (!cur) throw new CommuError('NOT_FOUND');
    const v = validatePostPatch(mapPost(cur), patch);
    const res = await this.sb.from('posts').update({ text: v.text, images: v.images, link: v.link, opts: v.opts }).eq('id', postId).select().maybeSingle();
    const data = unwrap(res);
    if (!data) throw new CommuError((await this.getCommunity()).archived ? 'ARCHIVED' : 'FORBIDDEN');
    return mapPost(data);
  }

  async deletePost(postId: string): Promise<void> {
    await this.rpc('soft_delete_post', { p_post_id: postId });
  }

  /* ================= 오너 대화 ================= */

  private async roomsWithParticipants(roomRows: Row[]): Promise<DmRoom[]> {
    const ids = roomRows.map((r) => r.id);
    const parts = ids.length ? (unwrap(await this.sb.from('dm_participants').select('room_id, user_id').in('room_id', ids)) as Row[]) : [];
    return roomRows.map((r) => ({
      id: r.id,
      isAllRoom: !!r.is_all_room,
      createdAt: r.created_at,
      participantUserIds: parts.filter((p) => p.room_id === r.id).map((p) => p.user_id),
    }));
  }

  async listDmRooms(): Promise<DmRoomSummary[]> {
    const s = await this.me();
    const rooms = await this.roomsWithParticipants(unwrap(await this.sb.from('dm_rooms').select('*')));
    const ids = rooms.map((r) => r.id);
    const [msgs, reads, profiles, chars] = await Promise.all([
      ids.length
        ? this.sb.from('dm_messages').select('*').in('room_id', ids).order('created_at', { ascending: false }).limit(3000)
        : Promise.resolve({ data: [], error: null }),
      this.sb.from('dm_reads').select('room_id, last_read_at').eq('user_id', s.user.id),
      this.sb.from('profiles').select('*'),
      this.sb.from('characters').select('*').eq('status', 'approved'),
    ]);
    return buildDmSummaries(rooms, unwrap(msgs as { data: Row[] | null; error: PostgrestError | null }).map(mapDmMessage), {
      me: s.user,
      profiles: unwrap(profiles).map(mapProfile),
      characters: unwrap(chars).map(mapCharacter),
      reads: new Map((unwrap(reads) as Row[]).map((r) => [r.room_id, r.last_read_at])),
    });
  }

  async openDirectDm(targetUserId: string): Promise<DmRoom> {
    const roomId = await this.rpc<string>('open_direct_dm', { p_target: targetUserId });
    const row = unwrap<Row>(await this.sb.from('dm_rooms').select('*').eq('id', roomId).single());
    return (await this.roomsWithParticipants([row]))[0]!;
  }

  async listDmMessages(roomId: string): Promise<DmMessage[]> {
    const room = unwrap(await this.sb.from('dm_rooms').select('id').eq('id', roomId).maybeSingle());
    if (!room) throw new CommuError('NOT_FOUND');
    return unwrap(await this.sb.from('dm_messages').select('*').eq('room_id', roomId).order('created_at')).map(mapDmMessage);
  }

  async sendDmMessage(roomId: string, input: DmMessageInput): Promise<DmMessage> {
    const body = validateDmBody(input.text, input.images);
    const id = await this.uid();
    const res = await this.sb.from('dm_messages').insert({ room_id: roomId, sender_user_id: id, text: body.text, images: body.images }).select().single();
    if (res.error?.code === '42501') throw new CommuError((await this.getCommunity()).archived ? 'ARCHIVED' : 'NOT_FOUND');
    const msg = mapDmMessage(unwrap(res));
    await this.markDmRead(roomId).catch(() => undefined);
    return msg;
  }

  async markDmRead(roomId: string): Promise<void> {
    const id = await this.uid();
    unwrap(await this.sb.from('dm_reads').upsert({ room_id: roomId, user_id: id, last_read_at: new Date().toISOString() }));
  }

  /* ================= 공지 ================= */

  private noticeRow(input: Partial<NoticeInput>) {
    const row: Row = {};
    if (input.title !== undefined) {
      const t = input.title.trim();
      if (!t || [...t].length > LIMITS.noticeTitle) throw new CommuError('VALIDATION', `제목은 1~${LIMITS.noticeTitle}자`);
      row.title = t;
    }
    if (input.text !== undefined) row.text = input.text;
    if (input.pinned !== undefined) row.pinned = input.pinned;
    return row;
  }

  async listNotices(): Promise<Notice[]> {
    return sortNotices(unwrap(await this.sb.from('notices').select('*')).map(mapNotice));
  }

  async createNotice(input: NoticeInput): Promise<Notice> {
    const id = await this.uid();
    const row = this.noticeRow({ pinned: false, ...input, text: input.text ?? '' });
    if (!row.title) throw new CommuError('VALIDATION', '제목은 필수');
    return mapNotice(unwrap(await this.sb.from('notices').insert({ ...row, author_user_id: id }).select().single(), 'FORBIDDEN'));
  }

  async updateNotice(id: string, patch: Partial<NoticeInput>): Promise<Notice> {
    const data = unwrap(await this.sb.from('notices').update(this.noticeRow(patch)).eq('id', id).select().maybeSingle());
    if (!data) throw new CommuError('NOT_FOUND');
    return mapNotice(data);
  }

  async deleteNotice(id: string): Promise<void> {
    const data = unwrap(await this.sb.from('notices').delete().eq('id', id).select('id'));
    if (!data?.length) throw new CommuError('NOT_FOUND');
  }

  /* ================= 평면도 ================= */

  async listMaps(): Promise<FloorMap[]> {
    return unwrap(await this.sb.from('floor_maps').select('*').order('updated_at', { ascending: false })).map(mapFloorMap);
  }

  private async getMap(id: string): Promise<FloorMap> {
    const data = unwrap(await this.sb.from('floor_maps').select('*').eq('id', id).maybeSingle());
    if (!data) throw new CommuError('NOT_FOUND');
    return mapFloorMap(data);
  }

  async createMap(input: FloorMapInput = {}): Promise<FloorMap> {
    const base: FloorMap = {
      id: '',
      name: input.name ?? '새 평면도',
      gridW: input.gridW ?? 24,
      gridH: input.gridH ?? 14,
      ready: false,
      floors: input.floors ?? [{ id: newId(), name: '1층', needItem: null, bgImageUrl: null, rooms: [] }],
      createdAt: '',
      updatedAt: '',
    };
    const v = validateMapPatch(base, { ready: input.ready ?? false });
    return mapFloorMap(
      unwrap(await this.sb.from('floor_maps').insert({ name: v.name, grid_w: v.gridW, grid_h: v.gridH, ready: v.ready, floors: v.floors }).select().single(), 'FORBIDDEN'),
    );
  }

  async updateMap(id: string, patch: FloorMapInput): Promise<FloorMap> {
    const v = validateMapPatch(await this.getMap(id), patch);
    return mapFloorMap(
      unwrap(await this.sb.from('floor_maps').update({ name: v.name, grid_w: v.gridW, grid_h: v.gridH, ready: v.ready, floors: v.floors }).eq('id', id).select().single()),
    );
  }

  async deleteMap(id: string): Promise<void> {
    const res = await this.sb.from('floor_maps').delete().eq('id', id).select('id');
    if (res.error?.code === '23503') throw new CommuError('MAP_IN_USE');
    if (!unwrap(res)?.length) throw new CommuError('NOT_FOUND');
  }

  async exportMapJson(id: string): Promise<string> {
    return mapToExportJson(await this.getMap(id));
  }

  async importMapJson(json: string): Promise<FloorMap> {
    const v = parseMapExportJson(json);
    return mapFloorMap(
      unwrap(await this.sb.from('floor_maps').insert({ name: v.name, grid_w: v.gridW, grid_h: v.gridH, ready: false, floors: v.floors }).select().single(), 'FORBIDDEN'),
    );
  }

  /* ================= 조사 ================= */

  async listInvestigations(): Promise<InvestigationSummary[]> {
    const s = await this.me();
    const sessions = unwrap(await this.sb.from('investigation_sessions').select('*')).map(mapSession);
    // 플레이어는 평면도 본문을 읽을 수 없으므로 이름도 운영자에게만 채운다
    const names = new Map<string, string>();
    if (isStaffRole(s.user.role) && sessions.length) {
      for (const m of unwrap(await this.sb.from('floor_maps').select('id, name')) as Row[]) names.set(m.id, m.name);
    }
    const now = new Date();
    const order = { live: 0, scheduled: 1, ended: 2 } as const;
    return sessions
      .map((x) => ({ session: x, effectivePhase: effectivePhase(x, now), mapName: names.get(x.mapId) ?? '' }))
      .sort((a, b) => order[a.effectivePhase] - order[b.effectivePhase] || Date.parse(b.session.startsAt ?? b.session.createdAt) - Date.parse(a.session.startsAt ?? a.session.createdAt));
  }

  async getInvestigation(sessionId: string): Promise<InvestigationDetail> {
    const s = await this.me();
    const row = unwrap(await this.sb.from('investigation_sessions').select('*').eq('id', sessionId).maybeSingle());
    if (!row) throw new CommuError('NOT_FOUND');
    const session = mapSession(row);
    const [map, states, positions, logs] = await Promise.all([
      this.rpc<PlayerMap>('investigation_map', { p_session_id: sessionId }),
      this.sb.from('investigation_states').select('*').eq('session_id', sessionId),
      this.rpc<Row[]>('investigation_positions', { p_session_id: sessionId }),
      this.sb.from('investigation_logs').select('*').eq('session_id', sessionId).order('created_at'),
    ]);
    const myChars = s.characters.filter((c) => c.kind === 'pc' && c.status === 'approved').map((c) => c.id);
    const myCharId = session.participantCharIds.find((id) => myChars.includes(id)) ?? null;
    const st = unwrap(states).map(mapState);
    return {
      session,
      effectivePhase: effectivePhase(session, new Date()),
      map,
      myCharId,
      myState: st.find((x) => x.charId === myCharId) ?? null,
      states: st,
      positions: (positions ?? []).map((p): InvestigationPosition => ({ charId: p.char_id, floorId: p.floor_id, roomId: p.room_id })),
      logs: unwrap(logs).map(mapLog),
    };
  }

  private sessionRow(input: Partial<InvestigationSessionInput>): Row {
    const row: Row = {};
    if (input.name !== undefined) row.name = input.name.trim();
    if (input.mapId !== undefined) row.map_id = input.mapId;
    if (input.defaultAp !== undefined) row.default_ap = input.defaultAp;
    if (input.startsAt !== undefined) row.starts_at = input.startsAt;
    if (input.endsAt !== undefined) row.ends_at = input.endsAt;
    if (input.lockTimeline !== undefined) row.lock_timeline = input.lockTimeline;
    if (input.participantCharIds !== undefined) row.participant_char_ids = [...new Set(input.participantCharIds)];
    if (input.phase !== undefined) row.phase = input.phase;
    return row;
  }

  async createInvestigation(input: InvestigationSessionInput): Promise<InvestigationSession> {
    validateSessionInput(input);
    const map = await this.getMap(input.mapId);
    if (!map.ready) throw new CommuError('MAP_NOT_READY');
    return mapSession(unwrap(await this.sb.from('investigation_sessions').insert(this.sessionRow({ defaultAp: 5, ...input })).select().single(), 'FORBIDDEN'));
  }

  async updateInvestigation(sessionId: string, patch: Partial<InvestigationSessionInput>): Promise<InvestigationSession> {
    validateSessionInput(patch);
    if (patch.mapId) {
      const map = await this.getMap(patch.mapId);
      if (!map.ready) throw new CommuError('MAP_NOT_READY');
    }
    const data = unwrap(await this.sb.from('investigation_sessions').update(this.sessionRow(patch)).eq('id', sessionId).select().maybeSingle());
    if (!data) throw new CommuError('NOT_FOUND');
    return mapSession(data);
  }

  async deleteInvestigation(sessionId: string): Promise<void> {
    const data = unwrap(await this.sb.from('investigation_sessions').delete().eq('id', sessionId).select('id'));
    if (!data?.length) throw new CommuError('NOT_FOUND');
  }

  async moveRoom(sessionId: string, floorId: string, roomId: string): Promise<InvestigationState> {
    return mapState(await this.rpc('investigation_move', { p_session_id: sessionId, p_floor_id: floorId, p_room_id: roomId }));
  }

  async lookTarget(sessionId: string, targetIndex: number, password?: string): Promise<LookResult> {
    const r = await this.rpc<Row>('investigation_look', { p_session_id: sessionId, p_target_index: targetIndex, p_password: password ?? null });
    return { log: mapLog(r.log), state: mapState(r.state), item: r.item ?? null };
  }

  async shareFindLog(sessionId: string, logId: string): Promise<InvestigationLog> {
    return mapLog(await this.rpc('investigation_share_log', { p_session_id: sessionId, p_log_id: logId }));
  }

  async sendInvestigationChat(sessionId: string, input: DmMessageInput): Promise<InvestigationLog> {
    const body = validateDmBody(input.text, input.images);
    const s = await this.me();
    const row = unwrap(await this.sb.from('investigation_sessions').select('*').eq('id', sessionId).maybeSingle());
    if (!row) throw new CommuError('NOT_FOUND');
    const session = mapSession(row);
    const staff = isStaffRole(s.user.role);
    const charId = staff ? null : (session.participantCharIds.find((id) => s.characters.some((c) => c.id === id && c.status === 'approved')) ?? null);
    if (!staff) {
      if ((await this.getCommunity()).archived) throw new CommuError('ARCHIVED');
      if (effectivePhase(session, new Date()) !== 'live') throw new CommuError('SESSION_CLOSED');
    }
    return mapLog(
      unwrap(
        await this.sb
          .from('investigation_logs')
          .insert({ session_id: sessionId, kind: 'chat', author_user_id: s.user.id, author_char_id: charId, text: body.text, images: body.images })
          .select()
          .single(),
        'FORBIDDEN',
      ),
    );
  }

  async adjustParticipantAp(sessionId: string, charId: string, delta: number): Promise<InvestigationState> {
    return mapState(await this.rpc('admin_adjust_ap', { p_session_id: sessionId, p_char_id: charId, p_delta: delta }));
  }

  async sendInvestigationNarration(sessionId: string, text: string, targetCharId?: string | null): Promise<InvestigationLog> {
    return mapLog(await this.rpc('admin_narrate', { p_session_id: sessionId, p_target_char_id: targetCharId ?? null, p_text: text }));
  }

  async endInvestigation(sessionId: string): Promise<InvestigationSession> {
    return mapSession(await this.rpc('admin_end_investigation', { p_session_id: sessionId }));
  }

  /* ================= 미디어 · 기록 · 실시간 ================= */

  async uploadImage(file: Blob, folder: MediaFolder): Promise<string> {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new CommuError('VALIDATION', 'PNG·JPG·GIF·WEBP 이미지만 올릴 수 있습니다');
    if (file.size > LIMITS.imageBytes) throw new CommuError('VALIDATION', '이미지는 10MB 이하');
    const id = await this.uid();
    const ext = (file.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg');
    const path = `${folder}/${id}/${newId()}.${ext}`;
    const up = await this.sb.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) throw new CommuError('FORBIDDEN', up.error.message);
    return this.sb.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  exportRecord(options: RecordExportOptions): Promise<RecordExport> {
    return exportRecordVia(this, options);
  }

  subscribe(onEvent: (event: CommuEvent) => void): () => void {
    const channel = this.sb.channel(`commu-${newId()}`);
    for (const [table, kind] of Object.entries(TABLE_EVENTS)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        const rec = (payload.new && Object.keys(payload.new).length ? payload.new : payload.old) as Row;
        const action = payload.eventType === 'INSERT' ? 'insert' : payload.eventType === 'UPDATE' ? 'update' : 'delete';
        onEvent({ kind, action, id: rec?.id ?? rec?.char_id, parentId: rec?.room_id ?? rec?.session_id ?? rec?.parent_id ?? undefined });
      });
    }
    channel.subscribe();
    return () => {
      void this.sb.removeChannel(channel);
    };
  }
}

export function createSupabaseAdapter(options: SupabaseAdapterOptions): CommuBackend {
  return new SupabaseAdapter(options);
}
