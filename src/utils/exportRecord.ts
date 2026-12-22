/**
 * 기록 저장 (SPEC §5.11): 스레드 / 오너 대화 / 조사 / 전체(내) 기록을 TXT 또는 HTML로 만든다.
 * - TXT: UTF-8 BOM 포함
 * - HTML: 첨부 이미지를 <img> 로 실제 포함 (inlineImages 시 data URI 로 내려받아 파일 하나로 완결)
 * - PDF: 화면 쪽에서 HTML을 인쇄 창으로 띄워 처리
 *
 * 데이터는 CommuBackend 의 읽기 메서드로만 모으므로 권한 규칙(RLS/데모)이 그대로 적용된다.
 */
import type { CommuBackend } from '../api/backend';
import { CommuError } from '../api/errors';
import { isStaffRole } from '../api/rules';
import type { Character, Post, Profile, RecordExport, RecordExportOptions } from '../types';

export interface RecordEntry {
  /** null 이면 구분선 */
  at: string | null;
  who: string;
  text: string;
  images: string[];
  tags: string[];
  kind: 'line' | 'sys' | 'divider';
}

export interface RecordDocument {
  title: string;
  entries: RecordEntry[];
}

const BOM = '\ufeff';

export function formatRecordTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 파일 이름: <커뮤명>_<제목>.<확장자> (목업: BlueHour_<제목>) */
export function recordFilename(communityName: string, title: string, ext: string): string {
  const base = `${communityName.replace(/\s+/g, '')}_${title}`.replace(/[\\/:*?"<>|·\s]+/g, '_').replace(/_+/g, '_');
  return `${base.replace(/^_|_$/g, '')}.${ext}`;
}

export function entryToLine(e: RecordEntry, showTime: boolean): string {
  if (e.kind === 'divider') return '';
  if (e.kind === 'sys') return `— ${e.text} —`;
  const time = showTime && e.at ? `[${formatRecordTime(e.at)}] ` : '';
  const tags = e.tags.length ? `  (${e.tags.join(' · ')})` : '';
  const imgs = e.images.length ? `  (이미지 ${e.images.length}장)` : '';
  return `${time}${e.who} ${e.text}${tags}${imgs}`;
}

export function renderRecordTxt(doc: RecordDocument, showTime: boolean): string {
  return BOM + doc.title + '\n\n' + doc.entries.map((e) => entryToLine(e, showTime)).join('\n');
}

export function renderRecordHtml(doc: RecordDocument, showTime: boolean, imageSrc: (src: string) => string = (s) => s): string {
  const body = doc.entries
    .map((e) => {
      if (e.kind === 'divider') return '<hr>';
      if (e.kind === 'sys') return `<p class="sys">— ${escapeHtml(e.text)} —</p>`;
      const time = showTime && e.at ? `<time>${escapeHtml(formatRecordTime(e.at))}</time> ` : '';
      const tags = e.tags.length ? ` <small>(${escapeHtml(e.tags.join(' · '))})</small>` : '';
      const imgs = e.images.length
        ? `<div class="imgs">${e.images.map((src, i) => `<img src="${escapeHtml(imageSrc(src))}" alt="첨부 이미지 ${i + 1}" loading="lazy">`).join('')}</div>`
        : '';
      return `<div class="e"><p>${time}<b>${escapeHtml(e.who)}</b> ${escapeHtml(e.text)}${tags}</p>${imgs}</div>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title>
<style>
body{font:15px/1.8 "Pretendard Variable",sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#111}
h1{font-size:20px}.e p{white-space:pre-wrap;margin:0 0 6px}.e{margin:0 0 14px}
time{color:#5c5c5c;font-size:13px}.sys{color:#5c5c5c;text-align:center;font-size:13px}
.imgs{display:flex;flex-wrap:wrap;gap:6px}.imgs img{max-width:100%;max-height:440px;border-radius:6px}
@media print{.imgs img{max-height:320px}}
</style></head><body>
<h1>${escapeHtml(doc.title)}</h1>
${body}
</body></html>`;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 외부 이미지 URL을 data URI 로 바꾼다. 실패하면 원래 URL을 쓴다. */
export async function inlineImageMap(srcs: string[], fetcher: typeof fetch | undefined = globalThis.fetch): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    [...new Set(srcs)].map(async (src) => {
      if (src.startsWith('data:') || !fetcher) {
        out.set(src, src);
        return;
      }
      try {
        const res = await fetcher(src);
        if (!res.ok) throw new Error(String(res.status));
        const type = res.headers.get('content-type') ?? 'image/png';
        out.set(src, `data:${type};base64,${toBase64(new Uint8Array(await res.arrayBuffer()))}`);
      } catch {
        out.set(src, src);
      }
    }),
  );
  return out;
}

/* ---------- 데이터 모으기 ---------- */

interface Ctx {
  me: Profile;
  staff: boolean;
  chars: Map<string, Character>;
  profiles: Map<string, Profile>;
  communityName: string;
}

function postWho(p: Post, ctx: Ctx): string {
  if (p.type === 'narr') return '[지문]';
  if (p.type === 'note') return '[공지]';
  const c = p.authorCharId ? ctx.chars.get(p.authorCharId) : undefined;
  return `${c?.name ?? '(알 수 없음)'}:`;
}

function postEntry(p: Post, ctx: Ctx): RecordEntry {
  const tags: string[] = [];
  if (p.privCharIds.length) tags.push('둘만 보기');
  if (p.link) tags.push(`링크: ${p.link.title} ${p.link.url}`);
  return { at: p.createdAt, who: postWho(p, ctx), text: p.text, images: p.images, tags, kind: 'line' };
}

async function threadEntries(backend: CommuBackend, rootId: string, includePrivate: boolean, ctx: Ctx): Promise<{ root: Post; entries: RecordEntry[] }> {
  const th = await backend.getThread(rootId);
  const replies = th.replies.filter((r) => includePrivate || r.privCharIds.length === 0 || th.root.privCharIds.length > 0);
  return { root: th.root, entries: [postEntry(th.root, ctx), ...replies.map((r) => postEntry(r, ctx))] };
}

export async function collectRecord(backend: CommuBackend, o: RecordExportOptions): Promise<RecordDocument> {
  const session = await backend.getSession();
  if (!session) throw new CommuError('NOT_AUTHENTICATED');
  const [community, characters, owners] = await Promise.all([backend.getCommunity(), backend.listCharacters(), backend.listOwners()]);
  const ctx: Ctx = {
    me: session.user,
    staff: isStaffRole(session.user.role),
    chars: new Map(characters.map((c) => [c.id, c])),
    profiles: new Map(owners.map((p) => [p.id, p])),
    communityName: community.name,
  };

  if (o.scope === 'thread') {
    if (!o.id) throw new CommuError('VALIDATION', 'id');
    const { root, entries } = await threadEntries(backend, o.id, o.includePrivate, ctx);
    const who = root.type === 'narr' || root.type === 'note' ? '진행' : (ctx.chars.get(root.authorCharId ?? '')?.name ?? '글');
    return { title: `${who}의 글과 답글`, entries };
  }

  if (o.scope === 'dm') {
    if (!o.id) throw new CommuError('VALIDATION', 'id');
    const rooms = await backend.listDmRooms();
    const room = rooms.find((r) => r.room.id === o.id);
    if (!room) throw new CommuError('NOT_FOUND');
    const msgs = await backend.listDmMessages(o.id);
    return {
      title: `오너 대화 · ${room.title}`,
      entries: msgs.map((m) => ({
        at: m.createdAt,
        who: `${(m.senderUserId && ctx.profiles.get(m.senderUserId)?.nickname) || '(탈퇴한 오너)'}:`,
        text: m.text,
        images: m.images,
        tags: [],
        kind: 'line' as const,
      })),
    };
  }

  if (o.scope === 'inv') {
    if (!o.id) throw new CommuError('VALIDATION', 'id');
    const inv = await backend.getInvestigation(o.id);
    const entries: RecordEntry[] = inv.logs
      .filter((l) => o.includePrivate || l.kind !== 'find' || l.shared)
      .map((l): RecordEntry => {
        if (l.kind === 'sys') return { at: l.createdAt, who: '', text: l.text, images: [], tags: [], kind: 'sys' };
        if (l.kind === 'narr') return { at: l.createdAt, who: '[지문]', text: l.text, images: l.images, tags: [], kind: 'line' };
        if (l.kind === 'chat') {
          const name = l.authorCharId ? ctx.chars.get(l.authorCharId)?.name : null;
          return { at: l.createdAt, who: `${name ?? '진행'}:`, text: l.text, images: l.images, tags: [], kind: 'line' };
        }
        return {
          at: l.createdAt,
          who: `[조사 · ${l.label ?? ''}${l.shared ? '' : ' · 나만 봄'}]`,
          text: l.text,
          images: l.images,
          tags: [],
          kind: 'line',
        };
      });
    if (inv.myState && inv.myState.bag.length) {
      entries.push({ at: null, who: '', text: '', images: [], tags: [], kind: 'divider' });
      entries.push({ at: null, who: '[가방]', text: inv.myState.bag.map((b) => b.name).join(', '), images: [], tags: [], kind: 'line' });
    } else if (ctx.staff && inv.states.length) {
      entries.push({ at: null, who: '', text: '', images: [], tags: [], kind: 'divider' });
      for (const st of inv.states) {
        const name = ctx.chars.get(st.charId)?.name ?? st.charId;
        entries.push({ at: null, who: `[가방 · ${name}]`, text: st.bag.map((b) => b.name).join(', ') || '(비어 있음)', images: [], tags: [], kind: 'line' });
      }
    }
    return { title: inv.session.name, entries };
  }

  // all: 운영자는 전체(비공개 포함 옵션), 플레이어는 내 대화
  const list = await backend.listPosts(ctx.staff ? 'all' : 'mine');
  let roots = list.map((s) => s.post);
  if (ctx.staff && o.includePrivate) {
    const mine = await backend.listPosts('mine');
    const seen = new Set(roots.map((r) => r.id));
    roots = [...roots, ...mine.map((s) => s.post).filter((p) => !seen.has(p.id))];
  }
  roots.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const entries: RecordEntry[] = [];
  for (const r of roots) {
    const t = await threadEntries(backend, r.id, o.includePrivate, ctx);
    entries.push(...t.entries, { at: null, who: '', text: '', images: [], tags: [], kind: 'divider' });
  }
  const myChar = session.activeCharId ? ctx.chars.get(session.activeCharId)?.name : null;
  return { title: ctx.staff ? '전체 기록' : `${myChar ?? session.user.nickname}의 기록`, entries };
}

/** CommuBackend.exportRecord 공통 구현 */
export async function exportRecordVia(backend: CommuBackend, o: RecordExportOptions, fetcher?: typeof fetch): Promise<RecordExport> {
  const doc = await collectRecord(backend, o);
  const community = await backend.getCommunity();
  const lines = doc.entries.map((e) => entryToLine(e, o.showTime));
  const imageCount = doc.entries.reduce((n, e) => n + e.images.length, 0);
  let content: string;
  if (o.format === 'txt') {
    content = renderRecordTxt(doc, o.showTime);
  } else {
    const map = o.inlineImages === false ? new Map<string, string>() : await inlineImageMap(doc.entries.flatMap((e) => e.images), fetcher);
    content = renderRecordHtml(doc, o.showTime, (s) => map.get(s) ?? s);
  }
  return {
    title: doc.title,
    filename: recordFilename(community.name, doc.title, o.format),
    mimeType: o.format === 'txt' ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8',
    content,
    lineCount: lines.filter(Boolean).length,
    preview: lines.slice(0, 6),
    imageCount,
  };
}
