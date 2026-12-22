import { useEffect } from 'react';
import type { ThreadSummary } from '../../types';
import { Icon } from '../icons';
import { firstLine, otherPcs, when } from '../format';
import { useApp, useLive } from '../store';
import { Av, Empty } from '../components/common';
import { Back, Bar, Frame, SaveTool } from '../components/layout';
import { BlockBanner, Composer, PostView } from '../components/post';

/** 스레드 열기 — 둘이 하는 스레드면 상대 프로필을 오른쪽에 자동으로 띄운다 */
export function useOpenThread() {
  const { go, g, myCharIds } = useApp();
  return (id: string, s?: ThreadSummary) => {
    const pcIds = new Set(g.chars.filter((c) => c.kind === 'pc').map((c) => c.id));
    const os = s ? otherPcs(s.participantCharIds, myCharIds, pcIds) : [];
    go((n) => ({
      thread: id,
      mv: 'feed',
      ...(os.length === 1 ? { other: os[0], auto: true } : n.auto ? { other: null, auto: false } : {}),
    }));
  };
}

export function MainScreen() {
  const { nav } = useApp();
  return <Frame>{nav.thread ? <ThreadView id={nav.thread} /> : <Timeline />}</Frame>;
}

function Timeline() {
  const { nav, go, staff, g, community, backend } = useApp();
  const open = useOpenThread();
  const cnt = staff ? 0 : g.mine.filter((s) => s.unreadCount > 0).length;
  const t2 = staff ? '모든 대화' : '내 대화';
  const all = useLive(() => backend.listPosts('all'), ['posts', 'characters', 'reads'], [nav.tab]);
  const switchTab = (tab: 'all' | 'mine') => go((n) => ({ tab, thread: null, ...(n.auto ? { other: null, auto: false } : {}) }));
  return (
    <>
      <div className="head">
        <Bar />
        <div className="tabs">
          <button className={`tab ${nav.tab === 'all' ? 'on' : ''}`} onClick={() => switchTab('all')}>
            전체
          </button>
          <button className={`tab ${nav.tab === 'mine' ? 'on' : ''}`} onClick={() => switchTab('mine')}>
            {t2}
            {cnt ? <span className="n">{cnt}</span> : null}
          </button>
          {community.sceneText ? <span className="scene">{community.sceneText}</span> : null}
        </div>
      </div>
      <div className="scroll">
        {nav.tab === 'all' ? (
          <>
            {g.block ? <BlockBanner /> : <Composer />}
            {all.data === null ? (
              all.error ? <Empty title="글을 불러오지 못했습니다">{all.error}</Empty> : <Empty>불러오는 중…</Empty>
            ) : all.data.length ? (
              all.data.map((s) => <PostView key={s.post.id} post={s.post} summary={s} onOpen={() => open(s.post.id, s)} />)
            ) : (
              <Empty title="아직 올라온 글이 없습니다">{g.block ? '글쓰기가 열리면 첫 이야기를 시작해 보세요.' : '위 작성란에서 첫 이야기를 시작해 보세요.'}</Empty>
            )}
          </>
        ) : (
          <MineList onOpen={open} />
        )}
      </div>
    </>
  );
}

function MineList({ onOpen }: { onOpen: (id: string, s: ThreadSummary) => void }) {
  const { g, staff, charMap, myCharIds } = useApp();
  const pcIds = new Set(g.chars.filter((c) => c.kind === 'pc').map((c) => c.id));
  return (
    <>
      <div className="listhead">{staff ? '비공개 역극까지 전부' : '내가 낀 대화와 나를 부른 글'} · 최근 답글 순</div>
      {g.mine.length === 0 ? (
        <Empty title={staff ? '아직 답글이 달린 글이 없습니다' : '아직 내 대화가 없습니다'}>
          {staff ? '답글이 달리거나 비공개 대화가 시작되면 여기에 모입니다.' : '내 글에 답글이 달리거나, 내가 답글을 달거나, 누군가 @이름으로 부르면 여기에 모입니다.'}
        </Empty>
      ) : null}
      {g.mine.map((s) => {
        const p = s.post;
        const os = otherPcs(s.participantCharIds, myCharIds, pcIds);
        const oId = os[0] ?? p.authorCharId;
        const o = oId ? charMap.get(oId) : null;
        const nw = staff ? 0 : s.unreadCount;
        const names = staff && p.privCharIds.length ? p.privCharIds.map((x) => charMap.get(x)?.name ?? '?').join(' ↔ ') : o?.name ?? (p.type === 'narr' ? '지문' : p.type === 'note' ? '공지' : '진행');
        const l = s.lastReply;
        const lc = l?.authorCharId ? charMap.get(l.authorCharId) : null;
        return (
          <button key={p.id} className={`item ${nw ? 'new' : ''}`} onClick={() => onOpen(p.id, s)}>
            <i className="dot" />
            <Av char={o} gm={!o} />
            <span>
              <span className="it-h">
                {names}
                {s.hasPrivate ? <Icon n="lock" /> : null}
              </span>
              <span className="it-t">{firstLine(p.text) || (p.images.length ? `이미지 ${p.images.length}장` : '')}</span>
              <span className="it-l">{l ? `${lc?.name ?? '진행'}: ${firstLine(l.text) || '이미지'}` : '나를 부른 글'}</span>
            </span>
            <span className="it-r">
              <span>{when(s.lastActivityAt)}</span>
              {nw ? <span className="n">{nw}</span> : s.replyCount ? <span>답글 {s.replyCount}</span> : null}
            </span>
          </button>
        );
      })}
    </>
  );
}

function ThreadView({ id }: { id: string }) {
  const { backend, go, nav, staff, g, bump } = useApp();
  const t = useLive(() => backend.getThread(id), ['posts', 'characters'], [id]);
  const leave = () => go((n) => ({ thread: null, ...(n.auto ? { other: null, auto: false } : {}) }));
  const sig = t.data ? `${t.data.root.id}:${t.data.replies.length}:${t.data.replies.at(-1)?.id ?? ''}` : '';
  useEffect(() => {
    if (!sig) return;
    backend
      .markThreadRead(id)
      .then(() => bump('reads'))
      .catch(() => {});
  }, [sig, id, backend, bump]);
  // 새 답글이 오면 맨 아래로
  useEffect(() => {
    const el = document.querySelector('.mid .scroll');
    if (el && t.data) el.scrollTop = el.scrollHeight;
  }, [t.data?.replies.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = nav.tab === 'all' ? '전체' : staff ? '모든 대화' : '내 대화';
  return (
    <>
      <Back title={title} small="스레드" onBack={leave} extra={<SaveTool scope="thread" id={id} />} />
      <div className="scroll">
        {t.data ? (
          <>
            <PostView post={t.data.root} root onDeleted={leave} />
            <div className="divider">{t.data.replies.length ? `답글 ${t.data.replies.length} · 오래된 순` : '아직 답글이 없습니다'}</div>
            {t.data.replies.map((r) => (
              <PostView key={r.id} post={r} re />
            ))}
          </>
        ) : t.error ? (
          <Empty title="스레드를 열 수 없습니다">{t.error}</Empty>
        ) : (
          <Empty>불러오는 중…</Empty>
        )}
      </div>
      {t.data ? g.block ? <BlockBanner bottom /> : <Composer root={t.data.root} replies={t.data.replies} onSent={() => t.reload()} /> : null}
    </>
  );
}
