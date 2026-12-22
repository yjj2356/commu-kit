/**
 * CommuBackend — 화면이 쓰는 단일 데이터 인터페이스.
 *
 * - VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY 가 있으면 Supabase 어댑터
 * - 없으면 localStorage + Blue Hour 예시 데이터로 동작하는 로컬 데모 어댑터
 *
 * 두 어댑터는 같은 규격으로 동작하며, 권한 판정은 Supabase 쪽에서는
 * supabase/schema.sql 의 RLS/RPC가, 데모 쪽에서는 demoAdapter 가 같은 규칙으로 강제한다.
 */
import type {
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

export type BackendMode = 'supabase' | 'demo';

export interface BootstrapOwnerInput {
  username: string;
  password: string;
  nickname: string;
  communityName: string;
}

export interface RegisterInput {
  code: string;
  username: string;
  password: string;
  nickname: string;
}

export interface CommuBackend {
  readonly mode: BackendMode;

  /* ----- 인증 · 계정 ----- */
  /** 대표 운영자가 있는지 (없으면 초기 설정 화면) — 로그인 없이 호출 가능 */
  hasAnyOwner(): Promise<boolean>;
  getSession(): Promise<SessionInfo | null>;
  /** 최초 1회: 대표 운영자 계정 만들기 */
  bootstrapOwner(input: BootstrapOwnerInput): Promise<SessionInfo>;
  login(username: string, password: string): Promise<SessionInfo>;
  /** 가입 코드로 가입 (코드 검증·사용 횟수 증가·전체방 참여) */
  register(input: RegisterInput): Promise<SessionInfo>;
  logout(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  updateNickname(nickname: string): Promise<Profile>;
  updatePrefs(prefs: Partial<Prefs>): Promise<Profile>;
  /** 탈퇴: 계정과 캐릭터 삭제 (대표 운영자는 불가) */
  withdrawAccount(): Promise<void>;

  /* ----- 커뮤 · 운영 ----- */
  getCommunity(): Promise<Community>;
  /** 운영자. archived 변경은 대표 운영자만 */
  updateCommunity(patch: CommunityPatch): Promise<Community>;
  listInviteCodes(): Promise<InviteCode[]>;
  createInviteCode(input: InviteCodeInput): Promise<InviteCode>;
  revokeInviteCode(id: string): Promise<InviteCode>;
  /** 오너 목록 (대표 운영자 + 운영자 + 참여자) */
  listOwners(): Promise<Profile[]>;
  /** 대표 운영자 전용: 운영자 지정/해제 */
  setOwnerRole(userId: string, role: 'admin' | 'player'): Promise<Profile>;

  /* ----- 캐릭터 · NPC ----- */
  /** 승인된 PC + NPC (+ 내 승인 대기/반려 캐릭터, 운영자는 전체) */
  listCharacters(): Promise<Character[]>;
  /** 운영자: 승인 대기 신청 */
  listApplications(): Promise<CharacterApplication[]>;
  /** 플레이어: 캐릭터 등록 신청 (승인 대기) */
  applyCharacter(input: CharacterInput): Promise<Character>;
  approveApplication(charId: string): Promise<Character>;
  rejectApplication(charId: string): Promise<Character>;
  /** 내 캐릭터 수정 (반려된 캐릭터는 수정 시 다시 승인 대기) */
  updateCharacter(charId: string, input: Partial<CharacterInput>): Promise<Character>;
  createNpc(input: CharacterInput): Promise<Character>;
  updateNpc(charId: string, input: Partial<CharacterInput>): Promise<Character>;
  deleteNpc(charId: string): Promise<void>;

  /* ----- 개인 메모 (작성자 본인만, 운영자도 열람 불가) ----- */
  listMyMemos(): Promise<Memo[]>;
  /** 빈 내용이면 메모를 지운다 */
  saveMemo(targetCharId: string, content: string): Promise<Memo | null>;

  /* ----- 타임라인 · 스레드 ----- */
  /** 타임라인 글쓰기 제한 사유 (없으면 null) */
  getTimelineBlockReason(): Promise<TimelineBlockReason | null>;
  listPosts(tab: TimelineTab): Promise<ThreadSummary[]>;
  getThread(rootId: string): Promise<Thread>;
  markThreadRead(rootId: string): Promise<void>;
  createPost(input: PostInput): Promise<Post>;
  updatePost(postId: string, patch: PostPatch): Promise<Post>;
  /** 루트 글을 지우면 답글도 함께 지워진다 */
  deletePost(postId: string): Promise<void>;

  /* ----- 오너 대화 ----- */
  listDmRooms(): Promise<DmRoomSummary[]>;
  /** 1:1 방 열기(없으면 생성). 플레이어 → 운영자 문의도 이것으로 */
  openDirectDm(targetUserId: string): Promise<DmRoom>;
  listDmMessages(roomId: string): Promise<DmMessage[]>;
  sendDmMessage(roomId: string, input: DmMessageInput): Promise<DmMessage>;
  markDmRead(roomId: string): Promise<void>;

  /* ----- 공지 ----- */
  listNotices(): Promise<Notice[]>;
  createNotice(input: NoticeInput): Promise<Notice>;
  updateNotice(id: string, patch: Partial<NoticeInput>): Promise<Notice>;
  deleteNotice(id: string): Promise<void>;

  /* ----- 평면도 (운영자) ----- */
  listMaps(): Promise<FloorMap[]>;
  createMap(input?: FloorMapInput): Promise<FloorMap>;
  updateMap(id: string, patch: FloorMapInput): Promise<FloorMap>;
  deleteMap(id: string): Promise<void>;
  exportMapJson(id: string): Promise<string>;
  /** JSON 검증 후 새 평면도(초안)로 가져온다 */
  importMapJson(json: string): Promise<FloorMap>;

  /* ----- 조사 ----- */
  listInvestigations(): Promise<InvestigationSummary[]>;
  /** 진행 중·끝난 조사 모두 기록/가방 포함 */
  getInvestigation(sessionId: string): Promise<InvestigationDetail>;
  /** 확정된 평면도만 가능 */
  createInvestigation(input: InvestigationSessionInput): Promise<InvestigationSession>;
  updateInvestigation(sessionId: string, patch: Partial<InvestigationSessionInput>): Promise<InvestigationSession>;
  deleteInvestigation(sessionId: string): Promise<void>;
  /** 방 이동 (행동권 소모 없음, 잠금 아이템 확인) */
  moveRoom(sessionId: string, floorId: string, roomId: string): Promise<InvestigationState>;
  /** 현재 방의 조사 대상 조사 (행동권 1, 비밀번호 오답은 소모 없음) */
  lookTarget(sessionId: string, targetIndex: number, password?: string): Promise<LookResult>;
  shareFindLog(sessionId: string, logId: string): Promise<InvestigationLog>;
  sendInvestigationChat(sessionId: string, input: DmMessageInput): Promise<InvestigationLog>;
  adjustParticipantAp(sessionId: string, charId: string, delta: number): Promise<InvestigationState>;
  /** targetCharId 생략 시 모두에게 */
  sendInvestigationNarration(sessionId: string, text: string, targetCharId?: string | null): Promise<InvestigationLog>;
  endInvestigation(sessionId: string): Promise<InvestigationSession>;

  /* ----- 미디어 · 기록 · 실시간 ----- */
  /** 업로드 후 화면에 쓸 URL을 돌려준다 */
  uploadImage(file: Blob, folder: MediaFolder): Promise<string>;
  /** TXT/HTML 기록 (HTML에는 첨부 이미지가 <img>로 들어간다) */
  exportRecord(options: RecordExportOptions): Promise<RecordExport>;
  /** 변경 알림 구독. 반환 함수로 해제 */
  subscribe(onEvent: (event: CommuEvent) => void): () => void;
}


export interface BackendEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export function detectBackendMode(env: BackendEnv): BackendMode {
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  return url && key ? 'supabase' : 'demo';
}

let instance: Promise<CommuBackend> | null = null;

/**
 * 환경변수를 보고 어댑터를 고른다. 어댑터 모듈은 동적으로 불러와
 * 데모 배포에 Supabase 클라이언트가, 운영 배포에 데모 시드가 섞이지 않게 한다.
 */
/** 사이트 폴더의 config.js 가 넣어 두는 값 (깃허브 없이 파일로 올리는 배포용) */
export interface RuntimeConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

/**
 * 빌드할 때 넣은 환경변수(Vercel)가 있으면 그것을, 없으면 config.js 값을 쓴다.
 * 둘 다 비어 있으면 데모 모드가 된다.
 */
export function resolveBackendEnv(buildEnv: BackendEnv, runtime?: RuntimeConfig | null): BackendEnv {
  if (detectBackendMode(buildEnv) === 'supabase') return buildEnv;
  return {
    VITE_SUPABASE_URL: runtime?.supabaseUrl,
    VITE_SUPABASE_ANON_KEY: runtime?.supabaseAnonKey,
  };
}

function readRuntimeConfig(): RuntimeConfig | null {
  if (typeof window === 'undefined') return null;
  return (window as { COMMU_CONFIG?: RuntimeConfig }).COMMU_CONFIG ?? null;
}

export function createBackend(
  env: BackendEnv = resolveBackendEnv(import.meta.env, readRuntimeConfig()),
): Promise<CommuBackend> {
  if (detectBackendMode(env) === 'supabase') {
    return import('./supabaseAdapter').then((m) =>
      m.createSupabaseAdapter({ url: env.VITE_SUPABASE_URL!.trim(), anonKey: env.VITE_SUPABASE_ANON_KEY!.trim() }),
    );
  }
  return import('./demoAdapter').then((m) => m.createDemoAdapter());
}

/** 앱 전체에서 하나만 쓰는 백엔드 */
export function getBackend(): Promise<CommuBackend> {
  instance ??= createBackend();
  return instance;
}
