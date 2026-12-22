/**
 * 화면용 순수 도우미 — DOM 없이 테스트할 수 있게 모아 둔다.
 */
import { CommuError, ERROR_MESSAGES } from '../api/errors';
import type { Character, ProfileField, ThemeSettings } from '../types';

/* ---------- 색 · 테마 ---------- */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 메인 색 위에 올라가는 글자색: YIQ 밝기 < 150 이면 흰색, 아니면 검정 */
export function inkContrast(hex: string): '#fff' | '#111' {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 < 150 ? '#fff' : '#111';
}

/** 커뮤 꾸미기 값 → CSS 변수 (--mute 등 파생값은 CSS 의 color-mix 가 계산) */
export function themeVars(t: ThemeSettings): Record<string, string> {
  return {
    '--box-bg': hexToRgb(t.boxBg).join(','),
    '--box-alpha': String(t.boxAlpha),
    '--box-radius': `${t.boxRadius}px`,
    '--box-line': t.boxLine,
    '--ink': t.ink,
    '--sub': t.sub,
    '--inv': inkContrast(t.ink),
  };
}

/* ---------- 시각 ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

function clock(d: Date): string {
  const h = d.getHours();
  const ap = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ap} ${h12}:${pad(d.getMinutes())}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 목록용 짧은 시각: 오늘은 '오후 6:52', 어제는 '어제', 그 전은 '12월 20일' */
export function when(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (sameDay(d, now)) return clock(d);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return '어제';
  if (d.getFullYear() !== now.getFullYear()) return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** '12월 24일 오후 9:00' */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${clock(d)}`;
}

/** 조사 일정 '12월 24일 오후 9:00 – 10:00' */
export function range(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt && !endsAt) return '시간 제한 없음';
  if (startsAt && !endsAt) return `${dateTime(startsAt)}부터`;
  if (!startsAt && endsAt) return `${dateTime(endsAt)}까지`;
  const a = new Date(startsAt!);
  const b = new Date(endsAt!);
  return sameDay(a, b) ? `${dateTime(startsAt)} – ${clock(b).replace(/^오[전후] /, '')}` : `${dateTime(startsAt)} – ${dateTime(endsAt)}`;
}

/** 남은 시간 '42분' · '1시간 5분' · 끝났으면 '끝남', 끝 시각이 없으면 null */
export function remaining(endsAt: string | null, now: Date = new Date()): string | null {
  if (!endsAt) return null;
  const ms = Date.parse(endsAt) - now.getTime();
  if (ms <= 0) return '끝남';
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}

/** ISO → <input type="datetime-local"> 값 (로컬 시각) */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> 값 → ISO (빈 값은 null) */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ---------- 글 ---------- */

export interface TextPart {
  text: string;
  at: boolean;
}

/** '@이름' 멘션을 강조용 조각으로 나눈다 */
export function splitMentions(text: string): TextPart[] {
  const out: TextPart[] = [];
  const re = /@(\S+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), at: false });
    out.push({ text: m[0], at: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), at: false });
  return out;
}

export const FOLD_CHARS = 280;

export function shouldFold(text: string, foldPref: boolean): boolean {
  return foldPref && [...text].length > FOLD_CHARS;
}

export function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function linkDomain(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** 첫 줄 미리보기 */
export const firstLine = (s: string) => s.split('\n').find((l) => l.trim()) ?? '';

/* ---------- 캐릭터 ---------- */

export function fieldValue(c: Pick<Character, 'age' | 'sex' | 'height' | 'customValues'>, key: string): string {
  if (key === 'age') return c.age;
  if (key === 'sex') return c.sex;
  if (key === 'height') return c.height;
  return c.customValues?.[key] ?? '';
}

/** 카드 정보 줄 값: 숫자만이면 단위를 붙이고, 비어 있으면 '—' */
export function factParts(value: string, unit: string): { value: string; unit: string } {
  if (!value) return { value: '—', unit: '' };
  return /^\d+$/.test(value) ? { value, unit } : { value, unit: '' };
}

export function enabledFields(fields: ProfileField[]): ProfileField[] {
  return fields.filter((f) => f.enabled).sort((a, b) => a.order - b.order);
}

/** 스레드 참여자 중 '나'와 NPC 를 뺀 상대 PC 목록 */
export function otherPcs(participantCharIds: string[], myCharIds: string[], pcIds: Set<string>): string[] {
  return [...new Set(participantCharIds)].filter((id) => !myCharIds.includes(id) && pcIds.has(id));
}

/** 성격 키워드 칩 추가: 최대 3개 · 각 8자 · 중복 무시 */
export function addKeyword(keys: string[], raw: string, max = 3, maxLen = 8): string[] {
  const v = raw.trim().replace(/,/g, '').slice(0, maxLen);
  if (!v || keys.length >= max || keys.includes(v)) return keys;
  return [...keys, v];
}

/* ---------- 오류 ---------- */

export function errorMessage(e: unknown): string {
  if (e instanceof CommuError) return e.message;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    const msg = (e as { message: string }).message;
    if (/fetch|network/i.test(msg)) return ERROR_MESSAGES.NETWORK;
    return msg || ERROR_MESSAGES.UNKNOWN;
  }
  return ERROR_MESSAGES.UNKNOWN;
}

/** 파일 이름에 못 쓰는 글자 정리 */
export const safeFilename = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'file';
