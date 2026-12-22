/**
 * 자캐커뮤 키트 — 도메인 타입 (SPEC.md §6)
 * DB(snake_case) ↔ 프론트(camelCase) 매핑은 각 어댑터가 담당한다.
 * 시각 값은 모두 ISO 8601 문자열이다.
 */

export type Role = 'owner' | 'admin' | 'player';

export interface Prefs {
  /** 내 글에 달린 답글 알림 */
  reply: boolean;
  /** 나를 부른 글(@이름) 알림 */
  tag: boolean;
  /** 오너 메시지 알림 */
  dm: boolean;
  /** 조사 초대·시작 알림 */
  inv: boolean;
  /** 브라우저 푸시 */
  push: boolean;
  /** 긴 글 접어서 보기 (280자 초과) */
  fold: boolean;
}

export interface Profile {
  id: string;
  username: string;
  nickname: string;
  role: Role;
  prefs: Prefs;
  createdAt: string;
}

export interface SessionInfo {
  user: Profile;
  /** 내 캐릭터 전체(승인 대기·반려 포함) */
  characters: Character[];
  /** 활동에 쓰는 승인된 내 PC id (없으면 null) */
  activeCharId: string | null;
}

/* ---------- 커뮤 설정 ---------- */

export interface ThemeSettings {
  logoUrl: string | null;
  bgUrl: string | null;
  /** 박스 배경색 #rrggbb */
  boxBg: string;
  /** 박스 불투명도 0~1 */
  boxAlpha: number;
  /** 박스 둥글기 0~28(px) */
  boxRadius: number;
  boxLine: string;
  ink: string;
  sub: string;
}

export interface ProfileField {
  key: string;
  label: string;
  unit: string;
  enabled: boolean;
  custom: boolean;
  order: number;
}

export interface ProfileShow {
  aff: boolean;
  keys: boolean;
  quote: boolean;
}

export interface Community {
  name: string;
  subtitle: string;
  sceneText: string;
  archived: boolean;
  theme: ThemeSettings;
  profileFields: ProfileField[];
  profileShow: ProfileShow;
}

export type CommunityPatch = Partial<Omit<Community, 'theme' | 'profileShow'>> & {
  theme?: Partial<ThemeSettings>;
  profileShow?: Partial<ProfileShow>;
};

export interface InviteCode {
  id: string;
  code: string;
  usedCount: number;
  maxUses: number;
  expiresAt: string | null;
  revoked: boolean;
  createdBy: string | null;
  createdAt: string;
}

export interface InviteCodeInput {
  maxUses: number;
  expiresAt?: string | null;
  /** 생략 시 자동 생성 */
  code?: string;
}

/* ---------- 캐릭터 ---------- */

export interface Crop {
  x: number;
  y: number;
  z: number;
}

export interface CharacterImage {
  src: string;
  card: Crop;
  face: Crop;
}

export type CharacterKind = 'pc' | 'npc';
export type CharacterStatus = 'pending' | 'approved' | 'rejected';

export interface Character {
  id: string;
  ownerUserId: string | null;
  kind: CharacterKind;
  status: CharacterStatus;
  name: string;
  aff: string;
  age: string;
  sex: string;
  height: string;
  customValues: Record<string, string>;
  keys: string[];
  quote: string;
  image: CharacterImage | null;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterInput {
  name: string;
  aff?: string;
  age?: string;
  sex?: string;
  height?: string;
  customValues?: Record<string, string>;
  keys?: string[];
  quote?: string;
  image?: CharacterImage | null;
}

export interface CharacterApplication {
  character: Character;
  ownerNickname: string;
  ownerUsername: string;
}

/* ---------- 개인 메모 ---------- */

export interface Memo {
  ownerUserId: string;
  targetCharId: string;
  content: string;
  updatedAt: string;
}

/* ---------- 타임라인 ---------- */

export type PostType = 'post' | 'narr' | 'npc' | 'note';

export interface PostLink {
  title: string;
  url: string;
}

export interface Post {
  id: string;
  parentId: string | null;
  type: PostType;
  authorUserId: string | null;
  /** 지문·공지(GM)는 null, NPC 대사는 NPC id */
  authorCharId: string | null;
  text: string;
  images: string[];
  link: PostLink | null;
  opts: string[];
  /** 둘만 보기 참여 캐릭터 2인 (공개 글은 빈 배열) */
  privCharIds: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface PostInput {
  /** 답글이면 루트 글 id */
  parentId?: string | null;
  type?: PostType;
  /** 플레이어는 생략 시 내 활성 캐릭터, NPC 대사는 NPC id */
  charId?: string | null;
  text: string;
  images?: string[];
  link?: PostLink | null;
  opts?: string[];
  /** 둘만 보기 참여자 2인 (나 + 상대). 비공개 루트의 답글은 자동 상속 */
  privCharIds?: string[];
}

export interface PostPatch {
  text?: string;
  images?: string[];
  link?: PostLink | null;
  opts?: string[];
}

export type TimelineTab = 'all' | 'mine';

export type TimelineBlockReason = 'ARCHIVED' | 'NOT_APPROVED' | 'TIMELINE_LOCKED';

export interface ThreadSummary {
  post: Post;
  replyCount: number;
  unreadCount: number;
  /** 마지막 답글 (없으면 null) */
  lastReply: Post | null;
  /** 루트 또는 답글 중 비공개가 있는지 */
  hasPrivate: boolean;
  /** 루트·답글에 참여한 캐릭터 id 목록 (중복 제거) */
  participantCharIds: string[];
  /** 마지막 답글 시각(없으면 글 시각) */
  lastActivityAt: string;
}

export interface Thread {
  root: Post;
  /** 오래된 순 */
  replies: Post[];
}

/* ---------- 오너 대화 ---------- */

export interface DmRoom {
  id: string;
  isAllRoom: boolean;
  participantUserIds: string[];
  createdAt: string;
}

export interface DmMessage {
  id: string;
  roomId: string;
  senderUserId: string | null;
  text: string;
  images: string[];
  createdAt: string;
}

export interface DmRoomSummary {
  room: DmRoom;
  /** '오너 전체방' 또는 '별명 · 캐릭터명 오너' / '별명 · 운영자' */
  title: string;
  otherUser: Profile | null;
  lastMessage: DmMessage | null;
  unreadCount: number;
}

export interface DmMessageInput {
  text: string;
  images?: string[];
}

/* ---------- 공지 ---------- */

export interface Notice {
  id: string;
  pinned: boolean;
  title: string;
  text: string;
  authorUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoticeInput {
  title: string;
  text: string;
  pinned?: boolean;
}

/* ---------- 평면도 ---------- */

export interface MapTarget {
  id: string;
  name: string;
  text: string;
  rewardItem?: string | null;
  password?: string | null;
}

export interface MapRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  needItem?: string | null;
  targets: MapTarget[];
}

export interface MapFloor {
  id: string;
  name: string;
  needItem?: string | null;
  bgImageUrl?: string | null;
  rooms: MapRoom[];
}

export interface FloorMap {
  id: string;
  name: string;
  gridW: number;
  gridH: number;
  ready: boolean;
  floors: MapFloor[];
  createdAt: string;
  updatedAt: string;
}

export interface FloorMapInput {
  name?: string;
  gridW?: number;
  gridH?: number;
  ready?: boolean;
  floors?: MapFloor[];
}

/** 플레이어에게 내려가는 평면도 (조사 결과 지문·비밀번호·보상 제외) */
export interface PlayerMapTarget {
  index: number;
  name: string;
  hasPassword: boolean;
}

export interface PlayerMapRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  needItem: string | null;
  targets: PlayerMapTarget[];
}

export interface PlayerMapFloor {
  id: string;
  name: string;
  needItem: string | null;
  bgImageUrl: string | null;
  rooms: PlayerMapRoom[];
}

export interface PlayerMap {
  id: string;
  name: string;
  gridW: number;
  gridH: number;
  floors: PlayerMapFloor[];
}

/* ---------- 조사 ---------- */

export type InvestigationPhase = 'scheduled' | 'live' | 'ended';

export interface InvestigationSession {
  id: string;
  name: string;
  mapId: string;
  /** 저장된 단계 */
  phase: InvestigationPhase;
  defaultAp: number;
  startsAt: string | null;
  endsAt: string | null;
  lockTimeline: boolean;
  participantCharIds: string[];
  createdAt: string;
}

export interface InvestigationSessionInput {
  name: string;
  mapId: string;
  defaultAp?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  lockTimeline?: boolean;
  participantCharIds: string[];
  phase?: InvestigationPhase;
}

export interface BagItem {
  name: string;
  desc: string;
}

export interface InvestigationState {
  sessionId: string;
  charId: string;
  ap: number;
  maxAp: number;
  floorId: string | null;
  roomId: string | null;
  bag: BagItem[];
  doneTargetKeys: string[];
}

export interface InvestigationPosition {
  charId: string;
  floorId: string | null;
  roomId: string | null;
}

export type InvestigationLogKind = 'narr' | 'find' | 'sys' | 'chat';

export interface InvestigationLog {
  id: string;
  sessionId: string;
  kind: InvestigationLogKind;
  authorUserId: string | null;
  authorCharId: string | null;
  label: string | null;
  text: string;
  images: string[];
  shared: boolean;
  /** 비어 있으면 모두에게, 아니면 해당 캐릭터에게만 */
  targetCharIds: string[];
  createdAt: string;
}

export interface InvestigationSummary {
  session: InvestigationSession;
  /** 시각을 반영한 실제 단계 */
  effectivePhase: InvestigationPhase;
  mapName: string;
}

export interface InvestigationDetail {
  session: InvestigationSession;
  effectivePhase: InvestigationPhase;
  map: PlayerMap;
  /** 이 조사에서 내가 쓰는 캐릭터 (운영자는 null) */
  myCharId: string | null;
  myState: InvestigationState | null;
  /** 운영자: 전체 참여자 상태, 플레이어: 내 상태만 */
  states: InvestigationState[];
  /** 같이 조사하는 사람들의 현재 위치 */
  positions: InvestigationPosition[];
  /** 오래된 순 */
  logs: InvestigationLog[];
}

export interface LookResult {
  log: InvestigationLog;
  state: InvestigationState;
  /** 새로 얻은 아이템 */
  item: BagItem | null;
}

/* ---------- 미디어 · 기록 · 실시간 ---------- */

export type MediaFolder = 'characters' | 'posts' | 'dm' | 'investigations' | 'community' | 'maps';

export type RecordScope = 'thread' | 'dm' | 'inv' | 'all';
export type RecordFormat = 'txt' | 'html';

export interface RecordExportOptions {
  scope: RecordScope;
  /** thread: 루트 글 id, dm: 방 id, inv: 세션 id, all: 생략 */
  id?: string;
  format: RecordFormat;
  showTime: boolean;
  /** 둘만 보기 답글 / 나만 본 조사 결과 넣기 (DM은 무시) */
  includePrivate: boolean;
  /** HTML: 외부 이미지 URL을 data URI로 내려받아 파일 하나에 포함 (기본 true) */
  inlineImages?: boolean;
}

export interface RecordExport {
  title: string;
  filename: string;
  mimeType: string;
  content: string;
  lineCount: number;
  /** 미리보기 상위 6줄 */
  preview: string[];
  imageCount: number;
}

export type CommuEventKind =
  | 'community'
  | 'profiles'
  | 'invites'
  | 'characters'
  | 'posts'
  | 'memos'
  | 'dm'
  | 'notices'
  | 'maps'
  | 'investigations';

export interface CommuEvent {
  kind: CommuEventKind;
  action: 'insert' | 'update' | 'delete' | 'change';
  id?: string;
  /** dm: 방 id, investigations: 세션 id */
  parentId?: string;
}
