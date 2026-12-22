import { useEffect, useState } from 'react';
import { LIMITS } from '../../api/rules';
import type { Character, Post, PostType, ThreadSummary } from '../../types';
import { Icon } from '../icons';
import { isHttpUrl, linkDomain, otherPcs, when } from '../format';
import { emptyDraft, useApp, type Draft } from '../store';
import { Av, Check, FoldText, Images, LinkCard, pickFiles } from './common';
import { useGo } from './layout';

/* ---------- 글 하나 ---------- */

export function PostView({
  post,
  root,
  re,
  summary,
  onOpen,
  onDeleted,
}: {
  post: Post;
  root?: boolean;
  re?: boolean;
  summary?: ThreadSummary;
  onOpen?: () => void;
  onDeleted?: () => void;
}) {
  const { charMap, go, staff, me, myCharIds, backend, run, confirm, community } = useApp();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.text);
  const canEdit = staff || (post.authorUserId === me.id && !community.archived);
  const edited = Date.parse(post.updatedAt) - Date.parse(post.createdAt) > 1000;

  const save = async () => {
    if (!text.trim() && !post.images.length) return;
    const r = await run(() => backend.updatePost(post.id, { text }), { ok: '고쳤습니다', bump: ['posts'] });
    if (r) setEditing(false);
  };
  const del = () =>
    confirm({
      title: post.parentId ? '답글 지우기' : '글 지우기',
      text: post.parentId ? '이 답글을 지웁니다. 되돌릴 수 없습니다.' : '이 글과 달린 답글을 모두 지웁니다. 되돌릴 수 없습니다.',
      ok: '지우기',
      danger: true,
      onOk: async () => {
        const ok = await run(() => backend.deletePost(post.id).then(() => true), { ok: '지웠습니다', bump: ['posts'] });
        if (ok) onDeleted?.();
      },
    });

  const actions = canEdit && !editing ? (
    <span className="pacts">
      <button onClick={() => { setText(post.text); setEditing(true); }}>수정</button>
      <button onClick={del}>삭제</button>
    </span>
  ) : null;

  const body = editing ? (
    <div className="editbox">
      <textarea value={text} maxLength={LIMITS.postText} onChange={(e) => setText(e.target.value)} autoFocus />
      <div className="mini">
        <span className="len" style={{ marginRight: 'auto', marginLeft: 0 }}>
          {text.length.toLocaleString()} / 20,000
        </span>
        <button className="btn ghost" onClick={() => setEditing(false)}>
          취소
        </button>
        <button className="btn" onClick={save} disabled={!text.trim() && !post.images.length}>
          저장
        </button>
      </div>
    </div>
  ) : (
    <FoldText text={post.text} />
  );

  if (post.type === 'narr' || post.type === 'note') {
    return (
      <article className="post narr">
        <div className="phd">
          <span className="tag inv">{post.type === 'note' ? '공지' : '지문'}</span>
          <span className="time">{when(post.createdAt)}</span>
          {edited ? <span className="edited">수정됨</span> : null}
          {actions}
        </div>
        {body}
        <Images images={post.images} />
        {post.link ? <LinkCard link={post.link} /> : null}
        {post.opts.length ? (
          <div className="opts">
            <span>조사 가능</span>
            {post.opts.map((o, i) => (
              <b key={i}>{o}</b>
            ))}
          </div>
        ) : null}
        {!root && !re && onOpen ? <ReplyAct summary={summary} onOpen={onOpen} /> : null}
      </article>
    );
  }

  const c = post.authorCharId ? charMap.get(post.authorCharId) : null;
  const pick = c && !myCharIds.includes(c.id) ? () => go({ other: c.id, auto: false, mv: 'roster' }) : undefined;
  const priv = post.privCharIds.length > 0;
  return (
    <article className={`post ${priv ? 'priv' : ''} ${root ? 'root' : ''} ${re ? 're' : ''}`}>
      <Av char={c} gm={!c} onPick={pick} />
      <div>
        <div className="phd">
          <b className="who" data-act={pick ? 'who' : undefined} onClick={pick}>
            {c?.name ?? '알 수 없음'}
          </b>
          {c?.kind === 'npc' ? <span className="tag">NPC</span> : null}
          <span className="time">{when(post.createdAt)}</span>
          {edited ? <span className="edited">수정됨</span> : null}
          {actions}
        </div>
        {priv ? (
          <div className="lock">
            <Icon n="lock" />
            {staff ? '비공개 · 운영자 열람' : '둘만 보기'} · {post.privCharIds.map((id) => charMap.get(id)?.name ?? '?').join(' ↔ ')}
          </div>
        ) : null}
        {body}
        <Images images={post.images} />
        {post.link ? <LinkCard link={post.link} /> : null}
        {!root && !re && onOpen ? <ReplyAct summary={summary} onOpen={onOpen} /> : null}
      </div>
    </article>
  );
}

function ReplyAct({ summary, onOpen }: { summary?: ThreadSummary; onOpen: () => void }) {
  const { staff } = useApp();
  const n = summary?.replyCount ?? 0;
  const nw = staff ? 0 : summary?.unreadCount ?? 0;
  return (
    <div className="acts">
      <button className="act" onClick={onOpen}>
        <Icon n="reply" />
        {n ? `답글 ${n}` : '답글'}
        {nw ? <b>· 새 답글 {nw}</b> : null}
      </button>
    </div>
  );
}

/* ---------- 글쓰기 제한 안내 ---------- */

export function BlockBanner({ bottom }: { bottom?: boolean }) {
  const { g, session, go } = useApp();
  const to = useGo();
  const reason = g.block;
  if (!reason) return null;
  const pcs = session.characters.filter((c) => c.kind === 'pc');
  const mine = pcs[pcs.length - 1];
  let title = '';
  let sub = '';
  let action: { label: string; fn: () => void } | null = null;
  if (reason === 'ARCHIVED') {
    title = '아카이브된 커뮤입니다';
    sub = '지난 이야기를 읽고 기록을 저장할 수 있습니다. 새 글은 쓸 수 없습니다.';
  } else if (reason === 'TIMELINE_LOCKED') {
    title = '조사 중에는 타임라인에 글을 쓸 수 없습니다';
    sub = '조사가 끝나면 다시 쓸 수 있습니다.';
    action = { label: '조사로 이동', fn: () => to('invs') };
  } else {
    if (!mine) {
      title = '캐릭터를 등록하면 글을 쓸 수 있습니다';
      sub = '등록 신청 후 운영자가 승인하면 활동이 시작됩니다.';
      action = { label: '캐릭터 등록', fn: () => go({ screen: 'reg', reg: { kind: 'pc-new' }, regBack: 'main', thread: null }) };
    } else if (mine.status === 'rejected') {
      title = '등록 신청이 돌려보내졌습니다';
      sub = '프로필을 고쳐 저장하면 다시 승인 대기로 올라갑니다.';
      action = { label: '수정해서 다시 신청', fn: () => go({ screen: 'reg', reg: { kind: 'pc-edit', charId: mine.id }, regBack: 'main', thread: null }) };
    } else {
      title = '승인 대기 중입니다';
      sub = '운영자가 등록을 승인하면 글을 쓸 수 있습니다. 그동안 프로필을 고칠 수 있습니다.';
      action = { label: '프로필 수정', fn: () => go({ screen: 'reg', reg: { kind: 'pc-edit', charId: mine.id }, regBack: 'main', thread: null }) };
    }
  }
  return (
    <div className={`banner ${bottom ? 'bottom' : ''}`} role="status">
      <Icon n={reason === 'ARCHIVED' ? 'lock' : reason === 'TIMELINE_LOCKED' ? 'clock' : 'info'} />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      {action ? (
        <button className="btn" onClick={action.fn}>
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/* ---------- 글쓰기 · 답글 작성란 ---------- */

type OMode = 'narr' | 'npc' | 'note' | 'pc';
let lastMode: OMode = 'narr';
let lastNpc: string | null = null;

export function useDraft(key: string): [Draft, (patch: Partial<Draft>) => void, () => void] {
  const { drafts } = useApp();
  const [d, setD] = useState<Draft>(() => drafts.get(key) ?? emptyDraft());
  useEffect(() => {
    setD(drafts.get(key) ?? emptyDraft());
  }, [key, drafts]);
  const update = (patch: Partial<Draft>) =>
    setD((cur) => {
      const n = { ...cur, ...patch };
      drafts.set(key, n);
      return n;
    });
  const clear = () => {
    drafts.delete(key);
    setD(emptyDraft());
  };
  return [d, update, clear];
}

/** 이미지 올리기 (남은 칸만큼) */
export function useImageUpload(d: Draft, update: (p: Partial<Draft>) => void, folder: 'posts' | 'dm' | 'investigations') {
  const { backend, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    const room = 4 - d.images.length;
    if (room <= 0) {
      toast('이미지는 4장까지 넣을 수 있습니다');
      return;
    }
    const files = (await pickFiles({ multiple: true })).slice(0, room);
    if (!files.length) return;
    setBusy(true);
    const urls: string[] = [];
    try {
      for (const f of files) urls.push(await backend.uploadImage(f, folder));
    } catch (e) {
      toast(e instanceof Error ? e.message : '이미지를 올리지 못했습니다');
    } finally {
      setBusy(false);
    }
    if (urls.length) update({ images: [...d.images, ...urls].slice(0, 4) });
  };
  return { pick, busy };
}

export function Thumbs({ images, onRemove }: { images: string[]; onRemove: (i: number) => void }) {
  if (!images.length) return null;
  return (
    <div className="thumbs">
      {images.map((u, i) => (
        <span key={i} style={{ backgroundImage: `url("${u}")` }}>
          <button onClick={() => onRemove(i)} aria-label="이미지 빼기">
            <Icon n="x" />
          </button>
        </span>
      ))}
    </div>
  );
}

export function Composer({ root, replies, onSent }: { root?: Post | null; replies?: Post[]; onSent?: () => void }) {
  const { staff, activeChar, g, charMap, backend, run, myCharIds, toast } = useApp();
  const reply = !!root;
  const key = root ? `thread:${root.id}` : 'new';
  const [d, update, clear] = useDraft(key);
  const { pick, busy } = useImageUpload(d, update, 'posts');
  const npcs = g.chars.filter((c) => c.kind === 'npc' && c.status === 'approved');
  const [mode, setModeState] = useState<OMode>(() => (lastMode === 'pc' && !activeChar ? 'narr' : lastMode));
  const [npcId, setNpcState] = useState<string | null>(() => (lastNpc && npcs.some((n) => n.id === lastNpc) ? lastNpc : npcs[0]?.id ?? null));
  const [optsRaw, setOptsRaw] = useState(d.opts.join(', '));
  const [sending, setSending] = useState(false);
  useEffect(() => setOptsRaw(d.opts.join(', ')), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!npcId && npcs[0]) setNpcState(npcs[0].id);
  }, [npcs, npcId]);
  const setMode = (m: OMode) => {
    lastMode = m;
    setModeState(m);
  };
  const setNpc = (id: string) => {
    lastNpc = id;
    setNpcState(id);
  };

  // 답글 상대 (나와 NPC 를 뺀 참여자)
  const pcIds = new Set(g.chars.filter((c) => c.kind === 'pc').map((c) => c.id));
  const summary = root ? g.mine.find((s) => s.post.id === root.id) : undefined;
  const threadParticipants = root
    ? [
        ...new Set(
          [
            root.authorCharId,
            ...(replies?.map((r) => r.authorCharId) ?? []),
            ...(summary?.participantCharIds ?? []),
          ].filter((id): id is string => !!id),
        ),
      ]
    : [];
  const partnerId = root ? otherPcs(threadParticipants, myCharIds, pcIds)[0] ?? null : null;
  const partner = partnerId ? charMap.get(partnerId) : null;

  const speaker: Character | null = staff ? (mode === 'npc' ? (npcId ? charMap.get(npcId) ?? null : null) : mode === 'pc' ? activeChar : null) : activeChar;
  const placeholder = staff
    ? { narr: '지문 — 장면, 상황, 조사 결과를 서술하세요', npc: `${speaker?.name ?? 'NPC'}의 대사`, note: '공지', pc: reply ? '답글 쓰기' : `${activeChar?.name ?? ''}(으)로 이야기하기` }[mode]
    : reply
      ? '답글 쓰기'
      : `${activeChar?.name ?? ''}(으)로 이야기하기`;

  const linkOk = !d.link || (isHttpUrl(d.link.url) && !!d.link.url.trim());
  const empty = !d.text.trim() && !d.images.length;
  const send = async () => {
    if (empty || sending) return;
    if (d.link && !linkOk) {
      toast('링크 주소는 http:// 또는 https:// 로 시작해야 합니다');
      return;
    }
    if (staff && mode === 'npc' && !npcId) {
      toast('말할 NPC를 먼저 만들어 주세요');
      return;
    }
    const type: PostType = staff ? (mode === 'pc' ? 'post' : mode) : 'post';
    const privOn = !staff && reply && !root!.privCharIds.length && d.priv && partnerId && activeChar;
    setSending(true);
    const r = await run(
      () =>
        backend.createPost({
          parentId: root?.id ?? null,
          type,
          charId: type === 'npc' ? npcId : type === 'post' ? activeChar?.id ?? null : null,
          text: d.text,
          images: d.images,
          link: d.link && d.link.url.trim() ? { title: d.link.title.trim() || linkDomain(d.link.url.trim()), url: d.link.url.trim() } : null,
          opts: type === 'narr' ? d.opts : [],
          privCharIds: privOn ? [activeChar!.id, partnerId!] : [],
        }),
      { bump: ['posts'] },
    );
    setSending(false);
    if (r) {
      clear();
      setOptsRaw('');
      onSent?.();
    }
  };

  const seg = staff ? (
    <div className="seg">
      {(
        [
          ['narr', '지문'],
          ['npc', 'NPC 대사'],
          ['note', '공지'],
          ...(activeChar ? ([['pc', activeChar.name]] as [OMode, string][]) : []),
        ] as [OMode, string][]
      ).map(([m, l]) => (
        <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          {l}
        </button>
      ))}
      {mode === 'npc' ? (
        npcs.length ? (
          <select className="npcsel" value={npcId ?? ''} onChange={(e) => setNpc(e.target.value)} aria-label="말할 NPC">
            {npcs.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        ) : (
          <span style={{ color: 'var(--mute)', fontWeight: 500 }}>NPC가 없습니다 — 운영실에서 추가</span>
        )
      ) : null}
    </div>
  ) : reply ? (
    <div className="to">{partner ? `${partner.name}에게 답글` : '이 글에 답글'}</div>
  ) : null;

  const lockRow =
    reply && !staff ? (
      root!.privCharIds.length ? (
        <Check on label="둘만 보는 대화" sub="처음부터 비공개로 시작한 대화입니다" />
      ) : (
        <Check
          on={d.priv}
          onClick={partner ? () => update({ priv: !d.priv }) : undefined}
          disabled={!partner}
          label="둘만 보기"
          sub={partner ? `${partner.name} · 나 · 운영자만 볼 수 있어요` : '상대가 답글을 단 뒤에 켤 수 있어요'}
        />
      )
    ) : null;

  return (
    <div className={`comp ${reply ? 'bottom' : ''}`}>
      <Av char={speaker} gm={!speaker} />
      <div>
        {seg}
        <textarea
          rows={reply ? 1 : 2}
          placeholder={placeholder}
          value={d.text}
          maxLength={LIMITS.postText}
          onChange={(e) => update({ text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Thumbs images={d.images} onRemove={(i) => update({ images: d.images.filter((_, j) => j !== i) })} />
        {d.linkOpen ? (
          <div className="linkin">
            <input className="in t" placeholder="링크 제목 (선택)" maxLength={80} value={d.link?.title ?? ''} onChange={(e) => update({ link: { title: e.target.value, url: d.link?.url ?? '' } })} />
            <input className="in" placeholder="https://" inputMode="url" value={d.link?.url ?? ''} onChange={(e) => update({ link: { title: d.link?.title ?? '', url: e.target.value } })} />
          </div>
        ) : null}
        {d.linkOpen && d.link?.url && !linkOk ? <p className="err">http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다</p> : null}
        {staff && mode === 'narr' ? (
          <div className="linkin optin">
            <input
              className="in"
              placeholder="조사 가능 (선택 · 쉼표로 구분)  예) 방송실 문, 복도 끝 창문"
              value={optsRaw}
              onChange={(e) => {
                setOptsRaw(e.target.value);
                update({ opts: e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12) });
              }}
            />
          </div>
        ) : null}
        {lockRow}
        <div className="tools">
          <button className="tool" onClick={pick} disabled={busy}>
            <Icon n="img" />
            {busy ? '올리는 중…' : `이미지 ${d.images.length}/4`}
          </button>
          <button
            className={`tool ${d.linkOpen ? 'on' : ''}`}
            onClick={() => (d.linkOpen ? update({ linkOpen: false, link: null }) : update({ linkOpen: true, link: d.link ?? { title: '', url: '' } }))}
          >
            <Icon n="link" />
            {d.linkOpen ? '링크 빼기' : '링크'}
          </button>
          <span className="len">{d.text.length.toLocaleString()} / 20,000</span>
          <button className="btn" onClick={send} disabled={empty || sending || !linkOk}>
            {reply ? '답글' : staff && mode !== 'pc' ? '올리기' : '게시'}
          </button>
        </div>
      </div>
    </div>
  );
}
