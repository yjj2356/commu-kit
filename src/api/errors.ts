/**
 * 어댑터 공통 오류. supabase/schema.sql 의 RPC는 `raise exception '<CODE>'` 로
 * 같은 코드를 돌려주며, Supabase 어댑터가 이를 CommuError 로 바꾼다.
 */
export const ERROR_CODES = [
  'NOT_AUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION',
  'INVALID_INVITE',
  'USERNAME_TAKEN',
  'INVALID_CREDENTIALS',
  'ALREADY_BOOTSTRAPPED',
  'ALREADY_REGISTERED',
  'ALREADY_HAS_CHARACTER',
  'OWNER_CANNOT_WITHDRAW',
  'ARCHIVED',
  'NOT_APPROVED',
  'TIMELINE_LOCKED',
  'MAP_NOT_READY',
  'MAP_IN_USE',
  'SESSION_CLOSED',
  'LOCKED',
  'NO_AP',
  'ALREADY_DONE',
  'WRONG_PASSWORD',
  'NETWORK',
  'UNKNOWN',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** 화면에 그대로 띄울 수 있는 기본 안내 문구 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  NOT_AUTHENTICATED: '로그인이 필요합니다.',
  FORBIDDEN: '권한이 없습니다.',
  NOT_FOUND: '찾을 수 없습니다.',
  VALIDATION: '입력값을 확인해 주세요.',
  INVALID_INVITE: '가입 코드가 맞지 않거나 만료되었습니다.',
  USERNAME_TAKEN: '이미 쓰는 아이디입니다.',
  INVALID_CREDENTIALS: '아이디 또는 비밀번호가 맞지 않습니다.',
  ALREADY_BOOTSTRAPPED: '이미 대표 운영자가 있습니다.',
  ALREADY_REGISTERED: '이미 가입한 계정입니다.',
  ALREADY_HAS_CHARACTER: '이미 등록했거나 승인 대기 중인 캐릭터가 있습니다.',
  OWNER_CANNOT_WITHDRAW: '대표 운영자는 탈퇴할 수 없습니다.',
  ARCHIVED: '아카이브된 커뮤라 읽기만 할 수 있습니다.',
  NOT_APPROVED: '캐릭터 등록이 승인된 뒤에 활동할 수 있습니다.',
  TIMELINE_LOCKED: '조사 중에는 타임라인에 글을 쓸 수 없습니다.',
  MAP_NOT_READY: '확정된 평면도만 조사에 쓸 수 있습니다.',
  MAP_IN_USE: '조사에 쓰인 평면도는 지울 수 없습니다.',
  SESSION_CLOSED: '진행 중인 조사가 아닙니다.',
  LOCKED: '잠겨 있다.',
  NO_AP: '행동권이 없습니다.',
  ALREADY_DONE: '이미 조사했습니다.',
  WRONG_PASSWORD: '맞지 않는다.',
  NETWORK: '네트워크 오류입니다. 잠시 뒤 다시 시도해 주세요.',
  UNKNOWN: '알 수 없는 오류입니다.',
};

export class CommuError extends Error {
  readonly code: ErrorCode;
  readonly detail?: string;

  constructor(code: ErrorCode, detail?: string) {
    super(detail ? `${ERROR_MESSAGES[code]} (${detail})` : ERROR_MESSAGES[code]);
    this.name = 'CommuError';
    this.code = code;
    this.detail = detail;
  }
}

export function isCommuError(e: unknown, code?: ErrorCode): e is CommuError {
  return e instanceof CommuError && (code === undefined || e.code === code);
}

/** `raise exception 'CODE: detail'` 형식의 메시지에서 코드를 찾는다. */
export function codeFromMessage(message: string | undefined | null): ErrorCode | null {
  if (!message) return null;
  const head = message.split(':')[0]?.trim() ?? '';
  return (ERROR_CODES as readonly string[]).includes(head) ? (head as ErrorCode) : null;
}
