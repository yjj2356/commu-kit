import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Character } from '../../types';
import { Icon } from '../icons';
import { otherPcs } from '../format';
import { useApp, type Nav } from '../store';
import { Av, GmCard, ProfileCard } from './common';

/* ---------- 화면 틀: 나 | 읽는 칸 | 캐릭터 ---------- */

export function Frame({ left, right, children }: { left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <>
      <aside className="side l">{left ?? <LeftDefault />}</aside>
      <main className="mid">{children}</main>
      <aside className="side r">{right ?? <RightDefault />}</aside>
    </>
  );
}

/** 화면 이동: 하위 화면 상태를 정리하며 옮긴다 */
export function useGo() {
  const { go } = useApp();
  return (screen: Nav['screen'], extra: Partial<Nav> = {}) =>
    go({ screen, thread: null, mv: 'feed', dm: null, nt: null, other: null, auto: false, reg: null, ...extra });
}

export function Logo() {
  const { community, previewTheme } = useApp();
  const t = previewTheme ?? community.theme;
  return <div className="logo">{t.logoUrl ? <img src={t.logoUrl} alt={community.name} /> : (community.name || '커뮤').toUpperCase()}</div>;
}

export function Bar() {
  const { staff, g } = useApp();
  const to = useGo();
  const dmN = g.dms.reduce((a, r) => a + r.unreadCount, 0);
  return (
    <div className="bar">
      <button onClick={() => to('main', { tab: 'all' })} aria-label="메인으로">
        <Logo />
      </button>
      <nav className="menu">
        <button onClick={() => to('notice')}>공지</button>
        <button onClick={() => to(staff ? 'admin' : 'invs')}>
          {staff ? '운영실' : '조사'}
          {staff && g.appCount ? <span className="n">{g.appCount}</span> : null}
        </button>
        <button onClick={() => to('dm')}>
          오너 대화{dmN ? <span className="n">{dmN}</span> : null}
        </button>
        <button onClick={() => to('set')}>설정</button>
      </nav>
    </div>
  );
}

export function Back({ title, small, onBack, extra }: { title: ReactNode; small?: ReactNode; onBack: () => void; extra?: ReactNode }) {
  return (
    <div className="head">
      <Bar />
      <div className="back">
        <button onClick={onBack} aria-label="뒤로">
          <Icon n="back" />
        </button>
        {title}
        {small ? <small>{small}</small> : null}
        {extra}
      </div>
    </div>
  );
}

export function SaveTool({ scope, id }: { scope: 'thread' | 'dm' | 'inv' | 'all'; id?: string }) {
  const { openModal } = useApp();
  return (
    <button className="tool" onClick={() => openModal({ kind: 'save', scope, id })}>
      <Icon n="down" />
      저장
    </button>
  );
}

/* ---------- 왼쪽: 내 카드 ---------- */

export function LeftDefault() {
  const { staff, session, activeChar, openModal, go, g } = useApp();
  const to = useGo();
  if (staff) {
    return (
      <>
        <GmCard />
        <div className="box">
          <button className="rowbtn" onClick={() => to('admin')}>
            <Icon n="users" />
            운영실{g.appCount ? <span className="n">{g.appCount}</span> : null}
          </button>
          <button className="rowbtn" onClick={() => openModal({ kind: 'skin' })}>
            <Icon n="img" />
            커뮤 꾸미기
          </button>
          <button className="rowbtn" onClick={() => to('map')}>
            <Icon n="map" />
            평면도 제작
          </button>
        </div>
        {activeChar ? <ProfileCard char={activeChar} label="내 캐릭터" /> : null}
      </>
    );
  }
  const pcs = session.characters.filter((c) => c.kind === 'pc');
  const mine = activeChar ?? pcs[pcs.length - 1] ?? null;
  if (!mine) {
    return (
      <article className="card">
        <div className="art">
          <span className="pic none">?</span>
        </div>
        <div className="info">
          <small className="lab">내 캐릭터</small>
          <h3 className="ph">아직 없음</h3>
          <p className="aff pad">캐릭터를 등록하면 활동할 수 있습니다</p>
        </div>
        <button className="cardbtn" onClick={() => go({ screen: 'reg', reg: { kind: 'pc-new' }, regBack: 'main', thread: null, other: null, auto: false })}>
          캐릭터 등록
        </button>
      </article>
    );
  }
  const status = mine.status;
  return (
    <ProfileCard
      char={mine}
      label={status === 'approved' ? '내 캐릭터' : status === 'pending' ? '내 캐릭터 · 승인 대기' : '내 캐릭터 · 돌려보냄'}
      onArt={status === 'approved' ? () => openModal({ kind: 'art-mine' }) : undefined}
      onEdit={() => go({ screen: 'reg', reg: { kind: 'pc-edit', charId: mine.id }, regBack: 'main', thread: null, other: null, auto: false, mv: 'feed' })}
      extra={
        status !== 'approved' ? (
          <p className="stat">
            {status === 'pending' ? (
              <>
                <b>승인 대기 중</b> · 운영자가 확인하면 활동할 수 있습니다.
              </>
            ) : (
              <>
                <b>돌려보내졌습니다</b> · 프로필을 고쳐 다시 신청해 주세요.
              </>
            )}
          </p>
        ) : null
      }
    />
  );
}

/* ---------- 오른쪽: 캐릭터 목록 ↔ 프로필 + 개인 메모 ---------- */

export function RightDefault({ backLabel = '목록' }: { backLabel?: string }) {
  const { nav } = useApp();
  return nav.other ? <ProfilePanel charId={nav.other} backLabel={backLabel} /> : <Roster />;
}

/** 내 대화 요약에서 캐릭터별 미읽음 합계 */
export function useUnreadByChar(): Map<string, number> {
  const { g, myCharIds, staff } = useApp();
  return useMemo(() => {
    const m = new Map<string, number>();
    if (staff) return m;
    const pcIds = new Set(g.chars.filter((c) => c.kind === 'pc').map((c) => c.id));
    for (const s of g.mine) {
      if (!s.unreadCount) continue;
      const o = otherPcs(s.participantCharIds, myCharIds, pcIds)[0];
      if (o) m.set(o, (m.get(o) ?? 0) + s.unreadCount);
    }
    return m;
  }, [g.mine, g.chars, myCharIds, staff]);
}

export function Roster() {
  const { g, myCharIds, staff, go, memoMap } = useApp();
  const [q, setQ] = useState('');
  const unread = useUnreadByChar();
  const approved = g.chars.filter((c) => c.status === 'approved');
  const hit = (c: Character) => {
    const s = q.trim();
    return !s || [c.name, c.aff, ...c.keys].join(' ').toLowerCase().includes(s.toLowerCase());
  };
  const pcs = approved.filter((c) => c.kind === 'pc' && !myCharIds.includes(c.id));
  const npcs = approved.filter((c) => c.kind === 'npc');
  const shownPcs = pcs.filter(hit);
  const shownNpcs = npcs.filter(hit);
  const add = staff && !q.trim();
  const row = (c: Character) => {
    const n = unread.get(c.id) ?? 0;
    return (
      <button key={c.id} className="row" onClick={() => go({ other: c.id, auto: false, mv: 'roster' })}>
        <Av char={c} />
        <span>
          <b>{c.name}</b>
          <small>{c.quote}</small>
        </span>
        <span className="mk">
          {memoMap.get(c.id) ? <Icon n="pen" title="메모 있음" /> : null}
          {n ? <span className="n">{n}</span> : null}
        </span>
      </button>
    );
  };
  return (
    <div className="box">
      <div className="box-h">
        캐릭터<small>{pcs.length}명 · 최근 활동 순</small>
      </div>
      <input className="find" placeholder="이름 · 소속 · 키워드로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="rlist">
        {shownPcs.map(row)}
        {!shownPcs.length && !shownNpcs.length ? <p className="nores">{q.trim() ? '찾는 캐릭터가 없습니다' : '아직 다른 캐릭터가 없습니다'}</p> : null}
        {shownNpcs.length || add ? (
          <>
            <div className="sub-h">NPC</div>
            {shownNpcs.map(row)}
            {add ? (
              <button className="rowbtn dim" onClick={() => go({ screen: 'reg', reg: { kind: 'npc-new' }, regBack: 'main', thread: null, other: null, auto: false, mv: 'feed' })}>
                <Icon n="plus" />
                NPC 추가
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

export function ProfilePanel({ charId, backLabel }: { charId: string; backLabel: string }) {
  const { charMap, go, nav, ownerMap, me, backend, memoMap, run, bump, myCharIds, mob } = useApp();
  // 모바일에서 조사 · 스레드 같은 하위 화면에서 연 프로필은 닫으면 원래 화면으로
  const backTo = () => go({ other: null, auto: false, ...(mob && nav.screen !== 'main' ? { mv: 'feed' as const } : {}) });
  const to = useGo();
  const c = charMap.get(charId);
  if (!c) {
    return (
      <button className="tolist" onClick={backTo}>
        <Icon n="back" />
        {backLabel}
      </button>
    );
  }
  const owner = c.ownerUserId ? ownerMap.get(c.ownerUserId) : null;
  const mine = myCharIds.includes(c.id);
  const openDm = async () => {
    if (!c.ownerUserId) return;
    const room = await run(() => backend.openDirectDm(c.ownerUserId!), { bump: ['dm'] });
    if (room) to('dm', { dm: room.id });
  };
  return (
    <>
      <button className="tolist" onClick={backTo}>
        <Icon n="back" />
        {backLabel}
      </button>
      <ProfileCard char={c} label={c.kind === 'npc' ? 'NPC' : mine ? '내 캐릭터' : nav.auto ? '대화 상대' : '캐릭터'} />
      {!mine ? <MemoBox key={c.id} charId={c.id} name={c.name} initial={memoMap.get(c.id) ?? ''} onSaved={() => bump('memos')} /> : null}
      {c.kind === 'pc' && owner && owner.id !== me.id ? (
        <div className="box">
          <button className="rowbtn" onClick={openDm}>
            <Icon n="reply" />
            오너 ‘{owner.nickname}’에게 메시지
          </button>
        </div>
      ) : null}
    </>
  );
}

/** 개인 메모 — 나만 보임, 입력을 멈추면 자동 저장 */
function MemoBox({ charId, name, initial, onSaved }: { charId: string; name: string; initial: string; onSaved: () => void }) {
  const { backend, toast } = useApp();
  const [text, setText] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  const dirty = useRef(false);
  const save = async () => {
    if (!dirty.current) return;
    dirty.current = false;
    setState('saving');
    try {
      await backend.saveMemo(charId, latest.current);
      setState('saved');
      onSaved();
    } catch (e) {
      setState('idle');
      toast(e instanceof Error ? e.message : '메모를 저장하지 못했습니다');
    }
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (dirty.current) void backend.saveMemo(charId, latest.current).then(onSaved, () => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <label className="box">
      <span className="box-h">
        <Icon n="lock" />
        개인 메모<small>{state === 'saving' ? '저장 중…' : state === 'saved' ? '저장됨 · 나만 보임' : '나만 보임'}</small>
      </span>
      <textarea
        className="memo"
        rows={4}
        maxLength={2000}
        placeholder={`${name}에 대한 메모`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          latest.current = e.target.value;
          dirty.current = true;
          setState('idle');
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(save, 700);
        }}
        onBlur={() => {
          if (timer.current) clearTimeout(timer.current);
          void save();
        }}
      />
    </label>
  );
}

/* ---------- 모바일 아래 바 ---------- */

export function MobileNav() {
  const { nav, go, staff, g } = useApp();
  const cnt = staff ? 0 : g.mine.filter((s) => s.unreadCount > 0).length;
  const on = (k: string) => ((k === 'roster' || k === 'me' ? nav.mv === k : nav.mv === 'feed' && nav.tab === k) ? 'on' : '');
  const mv = (id: 'all' | 'mine' | 'roster' | 'me') => {
    go((n) => {
      const base: Partial<Nav> = n.screen !== 'main' ? { screen: 'main', dm: null, reg: null, nt: null } : {};
      if (id === 'all' || id === 'mine') {
        const leave = n.mv === 'feed' || n.tab !== id;
        return { ...base, tab: id, mv: 'feed', ...(leave ? { thread: null, ...(n.auto ? { other: null, auto: false } : {}) } : {}) };
      }
      return { ...base, mv: id };
    });
  };
  return (
    <nav className="mnav">
      <button className={on('all')} onClick={() => mv('all')}>
        <Icon n="home" />
        전체
      </button>
      <button className={on('mine')} onClick={() => mv('mine')}>
        <Icon n="reply" />
        {staff ? '모든 대화' : '내 대화'}
        {cnt ? <span className="n">{cnt}</span> : null}
      </button>
      <button className={on('roster')} onClick={() => mv('roster')}>
        <Icon n="users" />
        캐릭터
      </button>
      <button className={on('me')} onClick={() => mv('me')}>
        <Icon n="user" />
        {staff ? '운영' : '나'}
      </button>
    </nav>
  );
}
