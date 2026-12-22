/**
 * 두 어댑터가 함께 쓰는 규칙: 입력 제한, 검증, 아이디↔이메일 매핑,
 * 평면도 JSON 검증, 조사 단계 계산, 목록 파생(내 대화·미읽음 등).
 * DB 쪽 강제 규칙은 supabase/schema.sql 에 같은 값으로 들어 있다.
 */
import { CommuError } from './errors';
import type {
  BagItem,
  Character,
  CharacterImage,
  CharacterInput,
  Crop,
  DmMessage,
  DmRoom,
  DmRoomSummary,
  FloorMap,
  FloorMapInput,
  InvestigationLog,
  InvestigationPhase,
  InvestigationSession,
  MapFloor,
  MapRoom,
  MapTarget,
  PlayerMap,
  Post,
  PostInput,
  PostLink,
  PostPatch,
  Prefs,
  Profile,
  Role,
  ThreadSummary,
  TimelineTab,
} from '../types';

export const LIMITS = {
  usernameMin: 3,
  usernameMax: 20,
  passwordMin: 8,
  nickname: 10,
  charName: 12,
  charAff: 16,
  charAge: 4,
  charSex: 8,
  charHeight: 4,
  customValue: 16,
  keyCount: 3,
  keyLength: 8,
  quote: 40,
  postText: 20000,
  postImages: 4,
  dmText: 5000,
  dmImages: 4,
  noticeTitle: 40,
  mapName: 20,
  floorName: 10,
  roomName: 12,
  targetName: 16,
  sessionName: 40,
  apMax: 9,
  memo: 2000,
  foldChars: 280,
  imageBytes: 10 * 1024 * 1024,
} as const;

export const INTERNAL_EMAIL_DOMAIN = 'commu.local';

export const DEFAULT_PREFS: Prefs = { reply: true, tag: true, dm: true, inv: true, push: false, fold: true };

export const isStaffRole = (role: Role | undefined | null): boolean => role === 'owner' || role === 'admin';

/* ---------- 계정 ---------- */

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

/** 아이디 → Supabase Auth 내부 이메일. 이미 이메일이면 그대로 쓴다. */
export function usernameToEmail(username: string): string {
  const u = username.trim();
  if (u.includes('@')) return u.toLowerCase();
  return `${normalizeUsername(u)}@${INTERNAL_EMAIL_DOMAIN}`;
}

export function emailToUsername(email: string): string | null {
  const m = /^([^@]+)@commu\.local$/i.exec(email.trim());
  return m ? m[1]!.toLowerCase() : null;
}

export function validateUsername(username: string): string {
  const u = normalizeUsername(username);
  if (!/^[a-z0-9_]+$/.test(u) || u.length < LIMITS.usernameMin || u.length > LIMITS.usernameMax) {
    throw new CommuError('VALIDATION', `아이디는 영문 소문자·숫자·_ ${LIMITS.usernameMin}~${LIMITS.usernameMax}자`);
  }
  return u;
}

export function validatePassword(password: string): string {
  if (typeof password !== 'string' || password.length < LIMITS.passwordMin) {
    throw new CommuError('VALIDATION', `비밀번호는 ${LIMITS.passwordMin}자 이상`);
  }
  return password;
}

export function validateNickname(nickname: string): string {
  const n = (nickname ?? '').trim();
  if (n.length < 1 || [...n].length > LIMITS.nickname) {
    throw new CommuError('VALIDATION', `오너 별명은 1~${LIMITS.nickname}자`);
  }
  return n;
}

export function normalizeInviteCode(code: string): string {
  return (code ?? '').trim().toUpperCase();
}

const len = (s: string) => [...s].length;

function limitText(value: string | undefined, max: number, label: string): string {
  const v = (value ?? '').trim();
  if (len(v) > max) throw new CommuError('VALIDATION', `${label}은(는) 최대 ${max}자`);
  return v;
}

/* ---------- 캐릭터 ---------- */

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function normalizeCrop(c: Partial<Crop> | undefined, zMax: number, fallback: Crop): Crop {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    x: clamp(num(c?.x, fallback.x), 0, 100),
    y: clamp(num(c?.y, fallback.y), 0, 100),
    z: clamp(num(c?.z, fallback.z), 1, zMax),
  };
}

export function normalizeImage(img: CharacterImage | null | undefined): CharacterImage | null {
  if (!img || typeof img.src !== 'string' || !img.src) return null;
  return {
    src: img.src,
    card: normalizeCrop(img.card, 3, { x: 50, y: 50, z: 1 }),
    face: normalizeCrop(img.face, 4, { x: 50, y: 40, z: 1.8 }),
  };
}

export type NormalizedCharacterInput = Required<Omit<CharacterInput, 'image'>> & { image: CharacterImage | null };

export function validateCharacterInput(input: CharacterInput): NormalizedCharacterInput {
  const name = (input.name ?? '').trim();
  if (!name) throw new CommuError('VALIDATION', '이름은 필수');
  if (len(name) > LIMITS.charName) throw new CommuError('VALIDATION', `이름은 최대 ${LIMITS.charName}자`);
  const keys = (input.keys ?? []).map((k) => k.trim()).filter(Boolean);
  if (keys.length > LIMITS.keyCount) throw new CommuError('VALIDATION', `성격 키워드는 최대 ${LIMITS.keyCount}개`);
  if (keys.some((k) => len(k) > LIMITS.keyLength)) {
    throw new CommuError('VALIDATION', `성격 키워드는 각 ${LIMITS.keyLength}자 이하`);
  }
  const customValues: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.customValues ?? {})) {
    customValues[k] = limitText(String(v ?? ''), LIMITS.customValue, '프로필 항목');
  }
  return {
    name,
    aff: limitText(input.aff, LIMITS.charAff, '소속'),
    age: limitText(input.age, LIMITS.charAge, '나이'),
    sex: limitText(input.sex, LIMITS.charSex, '성별'),
    height: limitText(input.height, LIMITS.charHeight, '키'),
    customValues,
    keys,
    quote: limitText(input.quote, LIMITS.quote, '한마디'),
    image: normalizeImage(input.image ?? null),
  };
}

/* ---------- 글 ---------- */

export function validateLink(link: PostLink | null | undefined): PostLink | null {
  if (!link) return null;
  const url = (link.url ?? '').trim();
  if (!/^https?:\/\/\S+$/i.test(url)) throw new CommuError('VALIDATION', '링크는 http(s) 주소');
  const title = (link.title ?? '').trim() || url;
  return { title: title.slice(0, 200), url };
}

export function validatePostBody(text: string, images: string[] | undefined): { text: string; images: string[] } {
  const t = text ?? '';
  const imgs = (images ?? []).filter((s) => typeof s === 'string' && s.length > 0);
  if (len(t) > LIMITS.postText) throw new CommuError('VALIDATION', `글은 최대 ${LIMITS.postText.toLocaleString()}자`);
  if (imgs.length > LIMITS.postImages) throw new CommuError('VALIDATION', `이미지는 최대 ${LIMITS.postImages}장`);
  if (!t.trim() && imgs.length === 0) throw new CommuError('VALIDATION', '내용이나 이미지를 넣어 주세요');
  return { text: t, images: imgs };
}

export function validatePostInput(input: PostInput) {
  const body = validatePostBody(input.text, input.images);
  const priv = [...new Set(input.privCharIds ?? [])];
  if (priv.length !== 0 && priv.length !== 2) throw new CommuError('VALIDATION', '둘만 보기는 2명');
  return {
    ...body,
    link: validateLink(input.link),
    opts: (input.opts ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 12),
    privCharIds: priv,
  };
}

export function validatePostPatch(current: Post, patch: PostPatch) {
  const body = validatePostBody(patch.text ?? current.text, patch.images ?? current.images);
  return {
    ...body,
    link: patch.link === undefined ? current.link : validateLink(patch.link),
    opts: patch.opts === undefined ? current.opts : patch.opts.map((o) => o.trim()).filter(Boolean).slice(0, 12),
  };
}

export function validateDmBody(text: string, images?: string[]) {
  const t = text ?? '';
  const imgs = (images ?? []).filter(Boolean);
  if (len(t) > LIMITS.dmText) throw new CommuError('VALIDATION', `메시지는 최대 ${LIMITS.dmText}자`);
  if (imgs.length > LIMITS.dmImages) throw new CommuError('VALIDATION', `이미지는 최대 ${LIMITS.dmImages}장`);
  if (!t.trim() && imgs.length === 0) throw new CommuError('VALIDATION', '내용이나 이미지를 넣어 주세요');
  return { text: t, images: imgs };
}

/* ---------- 평면도 ---------- */

export const MAP_EXPORT_FORMAT = 'commu-kit/floor-map';
export const MAP_EXPORT_VERSION = 1;

export interface MapExportFile {
  format: typeof MAP_EXPORT_FORMAT;
  version: number;
  map: { name: string; gridW: number; gridH: number; floors: MapFloor[] };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const optStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

function fail(path: string, msg: string): never {
  throw new CommuError('VALIDATION', `${path}: ${msg}`);
}

function reqStr(v: unknown, path: string, max: number, allowEmpty = false): string {
  if (typeof v !== 'string') fail(path, '문자열이어야 합니다');
  const s = v.trim();
  if (!allowEmpty && !s) fail(path, '비어 있습니다');
  if (len(s) > max) fail(path, `최대 ${max}자`);
  return s;
}

function reqInt(v: unknown, path: string, lo: number, hi: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) fail(path, `${lo}~${hi} 정수`);
  return v;
}

/**
 * 평면도 구조 검증 (가져오기·저장 공통). 격자 경계, id 중복, 글자 수를 확인한다.
 */
export function validateMapStructure(raw: unknown): { name: string; gridW: number; gridH: number; floors: MapFloor[] } {
  if (!isObj(raw)) fail('map', '객체가 아닙니다');
  const name = reqStr(raw.name, 'map.name', LIMITS.mapName);
  const gridW = raw.gridW === undefined ? 24 : reqInt(raw.gridW, 'map.gridW', 4, 60);
  const gridH = raw.gridH === undefined ? 14 : reqInt(raw.gridH, 'map.gridH', 4, 60);
  if (!Array.isArray(raw.floors) || raw.floors.length === 0) fail('map.floors', '층이 하나 이상 있어야 합니다');
  const floorIds = new Set<string>();
  const roomIds = new Set<string>();
  const floors: MapFloor[] = raw.floors.map((f: unknown, fi: number): MapFloor => {
    const fp = `floors[${fi}]`;
    if (!isObj(f)) fail(fp, '객체가 아닙니다');
    const id = reqStr(f.id, `${fp}.id`, 40);
    if (floorIds.has(id)) fail(`${fp}.id`, `중복 id "${id}"`);
    floorIds.add(id);
    if (!Array.isArray(f.rooms)) fail(`${fp}.rooms`, '배열이어야 합니다');
    const rooms: MapRoom[] = f.rooms.map((r: unknown, ri: number): MapRoom => {
      const rp = `${fp}.rooms[${ri}]`;
      if (!isObj(r)) fail(rp, '객체가 아닙니다');
      const rid = reqStr(r.id, `${rp}.id`, 40);
      if (roomIds.has(rid)) fail(`${rp}.id`, `중복 id "${rid}"`);
      roomIds.add(rid);
      const x = reqInt(r.x, `${rp}.x`, 0, gridW - 1);
      const y = reqInt(r.y, `${rp}.y`, 0, gridH - 1);
      const w = reqInt(r.w, `${rp}.w`, 1, gridW);
      const h = reqInt(r.h, `${rp}.h`, 1, gridH);
      if (x + w > gridW || y + h > gridH) fail(rp, '격자 밖으로 나갑니다');
      const tRaw = r.targets === undefined ? [] : r.targets;
      if (!Array.isArray(tRaw)) fail(`${rp}.targets`, '배열이어야 합니다');
      const targets: MapTarget[] = tRaw.map((t: unknown, ti: number): MapTarget => {
        const tp = `${rp}.targets[${ti}]`;
        if (!isObj(t)) fail(tp, '객체가 아닙니다');
        return {
          id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : `${rid}-t${ti}`,
          name: reqStr(t.name, `${tp}.name`, LIMITS.targetName),
          text: typeof t.text === 'string' ? t.text : fail(`${tp}.text`, '문자열이어야 합니다'),
          rewardItem: optStr(t.rewardItem),
          password: optStr(t.password),
        };
      });
      return {
        id: rid,
        name: reqStr(r.name, `${rp}.name`, LIMITS.roomName),
        x,
        y,
        w,
        h,
        needItem: optStr(r.needItem),
        targets,
      };
    });
    return {
      id,
      name: reqStr(f.name, `${fp}.name`, LIMITS.floorName),
      needItem: optStr(f.needItem),
      bgImageUrl: optStr(f.bgImageUrl),
      rooms,
    };
  });
  return { name, gridW, gridH, floors };
}

export function validateMapPatch(current: FloorMap, patch: FloorMapInput) {
  const merged = validateMapStructure({
    name: patch.name ?? current.name,
    gridW: patch.gridW ?? current.gridW,
    gridH: patch.gridH ?? current.gridH,
    floors: patch.floors ?? current.floors,
  });
  const ready = patch.ready ?? current.ready;
  if (ready && !merged.floors.some((f) => f.rooms.length > 0)) {
    throw new CommuError('VALIDATION', '방이 하나 이상 있어야 확정할 수 있습니다');
  }
  return { ...merged, ready };
}

export function mapToExportJson(map: FloorMap): string {
  const file: MapExportFile = {
    format: MAP_EXPORT_FORMAT,
    version: MAP_EXPORT_VERSION,
    map: { name: map.name, gridW: map.gridW, gridH: map.gridH, floors: map.floors },
  };
  return JSON.stringify(file, null, 2);
}

/** 내보낸 JSON 파일을 검증해 평면도 구조로 바꾼다. */
export function parseMapExportJson(json: string) {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new CommuError('VALIDATION', 'JSON 형식이 아닙니다');
  }
  if (!isObj(data)) fail('file', '객체가 아닙니다');
  if (data.format !== MAP_EXPORT_FORMAT) fail('file.format', `"${MAP_EXPORT_FORMAT}" 이어야 합니다`);
  if (typeof data.version !== 'number' || data.version > MAP_EXPORT_VERSION) fail('file.version', '지원하지 않는 버전');
  return validateMapStructure(data.map);
}

/** 플레이어용 평면도: 조사 결과 지문·비밀번호·보상을 뺀다. (SQL investigation_map 과 같음) */
export function sanitizeMapForPlayer(map: FloorMap): PlayerMap {
  return {
    id: map.id,
    name: map.name,
    gridW: map.gridW,
    gridH: map.gridH,
    floors: map.floors.map((f) => ({
      id: f.id,
      name: f.name,
      needItem: f.needItem ?? null,
      bgImageUrl: f.bgImageUrl ?? null,
      rooms: f.rooms.map((r) => ({
        id: r.id,
        name: r.name,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        needItem: r.needItem ?? null,
        targets: r.targets.map((t, index) => ({ index, name: t.name, hasPassword: !!(t.password && t.password.trim()) })),
      })),
    })),
  };
}

export const targetKey = (roomId: string, index: number) => `${roomId}:${index}`;

export function hasItem(bag: BagItem[], item: string | null | undefined): boolean {
  const need = (item ?? '').trim();
  return !need || bag.some((b) => b.name === need);
}

export function firstRoom(map: Pick<FloorMap, 'floors'>): { floorId: string | null; roomId: string | null } {
  for (const f of map.floors) {
    if (f.rooms.length > 0) return { floorId: f.id, roomId: f.rooms[0]!.id };
  }
  return { floorId: map.floors[0]?.id ?? null, roomId: null };
}

/* ---------- 조사 단계 ---------- */

/** 저장된 단계 + 시각으로 실제 단계를 계산한다. (SQL session_open 과 같음) */
export function effectivePhase(s: Pick<InvestigationSession, 'phase' | 'startsAt' | 'endsAt'>, now: Date): InvestigationPhase {
  if (s.phase === 'ended') return 'ended';
  const t = now.getTime();
  if (s.endsAt && t >= Date.parse(s.endsAt)) return 'ended';
  if (s.phase === 'live') return 'live';
  if (s.startsAt && t >= Date.parse(s.startsAt)) return 'live';
  return 'scheduled';
}

export function validateSessionInput<T extends { name?: string; defaultAp?: number; startsAt?: string | null; endsAt?: string | null }>(
  input: T,
): T {
  if (input.name !== undefined) {
    const n = input.name.trim();
    if (!n || len(n) > LIMITS.sessionName) throw new CommuError('VALIDATION', `조사 이름은 1~${LIMITS.sessionName}자`);
  }
  if (input.defaultAp !== undefined && (!Number.isInteger(input.defaultAp) || input.defaultAp < 0 || input.defaultAp > LIMITS.apMax)) {
    throw new CommuError('VALIDATION', `행동권은 0~${LIMITS.apMax}`);
  }
  if (input.startsAt && input.endsAt && Date.parse(input.endsAt) <= Date.parse(input.startsAt)) {
    throw new CommuError('VALIDATION', '종료 일시는 시작 일시보다 뒤여야 합니다');
  }
  return input;
}

/* ---------- 열람 규칙 (RLS 와 같은 판정 — 데모 어댑터가 사용) ---------- */

export interface Viewer {
  userId: string;
  role: Role;
  /** 승인된 내 PC id 목록 */
  charIds: string[];
}

export function canSeePost(p: Post, v: Viewer): boolean {
  if (p.deletedAt) return false;
  if (p.privCharIds.length === 0) return true;
  if (isStaffRole(v.role)) return true;
  return p.privCharIds.some((id) => v.charIds.includes(id));
}

export function canSeeInvestigationLog(l: InvestigationLog, v: Viewer): boolean {
  if (isStaffRole(v.role)) return true;
  if (l.kind === 'find' && !l.shared && l.authorUserId !== v.userId) return false;
  if (l.targetCharIds.length > 0 && l.authorUserId !== v.userId && !l.targetCharIds.some((id) => v.charIds.includes(id))) {
    return false;
  }
  return true;
}

/* ---------- 목록 파생 ---------- */

export interface ThreadListContext {
  tab: TimelineTab;
  viewer: Viewer;
  /** 내 캐릭터 이름 (@멘션 판정) */
  myCharNames: string[];
  /** threadId → 마지막으로 읽은 시각 */
  reads: Map<string, string>;
}

const ts = (iso: string) => Date.parse(iso);

/** 이미 열람 규칙이 적용된 글 목록에서 탭별 스레드 요약을 만든다. */
export function buildThreadSummaries(posts: Post[], ctx: ThreadListContext): ThreadSummary[] {
  const live = posts.filter((p) => !p.deletedAt);
  const replies = new Map<string, Post[]>();
  for (const p of live) {
    if (p.parentId) {
      const arr = replies.get(p.parentId) ?? [];
      arr.push(p);
      replies.set(p.parentId, arr);
    }
  }
  const staff = isStaffRole(ctx.viewer.role);
  const mine = (p: Post) => p.authorUserId === ctx.viewer.userId;
  const mentionsMe = (text: string) => ctx.myCharNames.some((n) => n && text.includes(`@${n}`));

  const out: ThreadSummary[] = [];
  for (const root of live) {
    if (root.parentId) continue;
    const reps = (replies.get(root.id) ?? []).sort((a, b) => ts(a.createdAt) - ts(b.createdAt));
    let include: boolean;
    if (ctx.tab === 'all') {
      include = root.privCharIds.length === 0;
    } else if (staff) {
      include = root.privCharIds.length > 0 || reps.length > 0;
    } else {
      include =
        (mine(root) && reps.length > 0) ||
        reps.some(mine) ||
        mentionsMe(root.text) ||
        reps.some((r) => mentionsMe(r.text)) ||
        root.privCharIds.some((id) => ctx.viewer.charIds.includes(id));
    }
    if (!include) continue;
    const lastRead = ctx.reads.get(root.id);
    const rootUnread =
      !staff &&
      !mine(root) &&
      (mentionsMe(root.text) || root.privCharIds.some((id) => ctx.viewer.charIds.includes(id))) &&
      (!lastRead || ts(root.createdAt) > ts(lastRead))
        ? 1
        : 0;
    const replyUnread = reps.filter((r) => !mine(r) && (!lastRead || ts(r.createdAt) > ts(lastRead))).length;
    const unread = staff ? 0 : replyUnread + (reps.length === 0 ? rootUnread : 0);
    const participantCharIds = [
      ...new Set([root.authorCharId, ...reps.map((r) => r.authorCharId)].filter((id): id is string => !!id)),
    ];
    out.push({
      post: root,
      replyCount: reps.length,
      unreadCount: unread,
      lastReply: reps.length ? reps[reps.length - 1]! : null,
      hasPrivate: root.privCharIds.length > 0 || reps.some((r) => r.privCharIds.length > 0),
      participantCharIds,
      lastActivityAt: reps.length ? reps[reps.length - 1]!.createdAt : root.createdAt,
    });
  }
  if (ctx.tab === 'all') out.sort((a, b) => ts(b.post.createdAt) - ts(a.post.createdAt));
  else out.sort((a, b) => ts(b.lastActivityAt) - ts(a.lastActivityAt));
  return out;
}

export interface DmListContext {
  me: Profile;
  profiles: Profile[];
  characters: Character[];
  reads: Map<string, string>;
}

export function dmRoomTitle(room: DmRoom, ctx: Pick<DmListContext, 'me' | 'profiles' | 'characters'>): { title: string; other: Profile | null } {
  if (room.isAllRoom) return { title: '오너 전체방', other: null };
  const otherId = room.participantUserIds.find((id) => id !== ctx.me.id) ?? null;
  const other = ctx.profiles.find((p) => p.id === otherId) ?? null;
  if (!other) return { title: '(탈퇴한 오너)', other: null };
  const pc = ctx.characters.find((c) => c.ownerUserId === other.id && c.kind === 'pc' && c.status === 'approved');
  const suffix = pc ? `${pc.name} 오너` : isStaffRole(other.role) ? '운영자' : '오너';
  return { title: `${other.nickname} · ${suffix}`, other };
}

export function buildDmSummaries(rooms: DmRoom[], messages: DmMessage[], ctx: DmListContext): DmRoomSummary[] {
  const byRoom = new Map<string, DmMessage[]>();
  for (const m of messages) {
    const arr = byRoom.get(m.roomId) ?? [];
    arr.push(m);
    byRoom.set(m.roomId, arr);
  }
  const list = rooms.map((room): DmRoomSummary => {
    const msgs = (byRoom.get(room.id) ?? []).sort((a, b) => ts(a.createdAt) - ts(b.createdAt));
    const lastRead = ctx.reads.get(room.id);
    const { title, other } = dmRoomTitle(room, ctx);
    return {
      room,
      title,
      otherUser: other,
      lastMessage: msgs[msgs.length - 1] ?? null,
      unreadCount: msgs.filter((m) => m.senderUserId !== ctx.me.id && (!lastRead || ts(m.createdAt) > ts(lastRead))).length,
    };
  });
  return list.sort((a, b) => {
    if (a.room.isAllRoom !== b.room.isAllRoom) return a.room.isAllRoom ? -1 : 1;
    const ta = a.lastMessage ? ts(a.lastMessage.createdAt) : ts(a.room.createdAt);
    const tb = b.lastMessage ? ts(b.lastMessage.createdAt) : ts(b.room.createdAt);
    return tb - ta;
  });
}

export function sortNotices<T extends { pinned: boolean; createdAt: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : ts(b.createdAt) - ts(a.createdAt)));
}

/* ---------- 기타 ---------- */

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(prefix = 'COMMU', length = 4): string {
  let s = '';
  const buf = new Uint32Array(length);
  globalThis.crypto.getRandomValues(buf);
  for (const n of buf) s += CODE_CHARS[n % CODE_CHARS.length];
  return `${prefix}-${s}`;
}

export function invitePrefix(communityName: string): string {
  const word = /[A-Za-z]+/.exec(communityName)?.[0];
  return word ? word.toUpperCase().slice(0, 6) : 'COMMU';
}

export function isInviteUsable(c: { revoked: boolean; expiresAt: string | null; usedCount: number; maxUses: number }, now: Date) {
  return !c.revoked && (!c.expiresAt || Date.parse(c.expiresAt) > now.getTime()) && c.usedCount < c.maxUses;
}

export function newId(): string {
  return globalThis.crypto.randomUUID();
}
