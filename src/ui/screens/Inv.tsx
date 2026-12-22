import { useEffect, useRef, useState } from 'react';
import { hasItem } from '../../api/rules';
import type { InvestigationDetail, InvestigationLog, InvestigationSummary, PlayerMapFloor, PlayerMapRoom } from '../../types';
import { Icon } from '../icons';
import { errorMessage, range, remaining, when } from '../format';
import { useApp, useLive } from '../store';
import { Av, Empty, FoldText, Images, Overlay } from '../components/common';
import { Back, Frame, ProfilePanel, useGo } from '../components/layout';
import { ChatBar } from './Dm';

const U = 20;

/* ---------- 조사 목록 (플레이어) ---------- */

export function InvsScreen() {
  const { backend, go } = useApp();
  const to = useGo();
  const list = useLive(() => backend.listInvestigations(), ['investigations', 'tick'], []);
  const label = (s: InvestigationSummary) => (s.effectivePhase === 'live' ? '진행 중' : s.effectivePhase === 'scheduled' ? '초대받음' : '끝남');
  return (
    <Frame>
      <Back title="조사" onBack={() => to('main')} />
      <div className="scroll">
        <div className="listhead">초대받은 조사와 지난 조사</div>
        {list.data === null ? (
          list.error ? <Empty title="조사 목록을 불러오지 못했습니다">{list.error}</Empty> : <Empty>불러오는 중…</Empty>
        ) : list.data.length === 0 ? (
          <Empty title="초대받은 조사가 없습니다">운영자가 조사를 열고 초대하면 여기에 보입니다.</Empty>
        ) : (
          list.data.map((s) => {
            const live = s.effectivePhase === 'live';
            const left = live ? remaining(s.session.endsAt) : null;
            return (
              <div className="sess" key={s.session.id}>
                <div className="phd">
                  <b className="who">{s.session.name}</b>
                  <span className={`tag ${live ? 'inv' : ''}`}>{label(s)}</span>
                </div>
                <p className="ameta">
                  {range(s.session.startsAt, s.session.endsAt)} · 행동권 {s.session.defaultAp}
                  {left ? ` · 남은 시간 ${left}` : ''}
                  {s.session.lockTimeline && s.effectivePhase !== 'ended' ? ' · 조사 중 타임라인 쉼' : ''}
                </p>
                <div className="mini">
                  {live ? (
                    <button className="btn" onClick={() => go({ screen: 'inv', invId: s.session.id, other: null, auto: false })}>
                      들어가기
                    </button>
                  ) : s.effectivePhase === 'scheduled' ? (
                    <button className="btn ghost" disabled>
                      시작 전
                    </button>
                  ) : (
                    <button className="btn ghost" onClick={() => go({ screen: 'inv', invId: s.session.id, other: null, auto: false })}>
                      기록 보기
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Frame>
  );
}

/* ---------- 평면도 그림 (조사 화면) ---------- */

export function PlayerPlan({
  floor,
  gridW,
  gridH,
  here,
  isLocked,
  markers,
  onRoom,
}: {
  floor: PlayerMapFloor;
  gridW: number;
  gridH: number;
  here: string | null;
  isLocked: (r: PlayerMapRoom) => boolean;
  markers: Map<string, { charId: string; name: string }[]>;
  onRoom?: (r: PlayerMapRoom) => void;
}) {
  return (
    <svg className="plan" viewBox={`0 0 ${gridW * U} ${gridH * U}`} role="img" aria-label={`${floor.name} 평면도`}>
      {floor.bgImageUrl ? <image href={floor.bgImageUrl} width={gridW * U} height={gridH * U} preserveAspectRatio="xMidYMid slice" /> : null}
      {floor.rooms.map((r) => {
        const h = r.id === here;
        const lk = !h && isLocked(r);
        const cx = (r.x + r.w / 2) * U;
        const cy = (r.y + r.h / 2) * U;
        const who = markers.get(r.id) ?? [];
        const sub = lk ? '잠김' : '';
        return (
          <g key={r.id}>
            <rect className={`rm ${h ? 'here' : ''} ${lk ? 'lk' : ''}`} x={r.x * U} y={r.y * U} width={r.w * U} height={r.h * U} rx={3} onClick={() => onRoom?.(r)}>
              <title>{r.name}</title>
            </rect>
            <text className={h ? 'here' : ''} x={cx} y={sub && r.h > 1 ? cy - 6 : cy}>
              {r.name}
            </text>
            {sub && r.h > 1 ? (
              <text className="s" x={cx} y={cy + 8}>
                {sub}
              </text>
            ) : null}
            {who.map((p, i) => (
              <circle key={p.charId} className={`pp ${h ? 'h' : ''}`} cx={r.x * U + 10 + i * 12} cy={(r.y + r.h) * U - 10} r={4.5}>
                <title>{p.name}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- 조사 화면 ---------- */

export function InvScreen({ id }: { id: string }) {
  const { backend, staff, nav, go, run, toast, mob, charMap, myCharIds, openModal, bump } = useApp();
  const to = useGo();
  const det = useLive(() => backend.getInvestigation(id), ['investigations', 'characters', 'tick'], [id]);
  const [viewFloor, setViewFloor] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(true);
  const [pw, setPw] = useState<{ index: number; name: string } | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const d = det.data;
  const nLogs = d?.logs.length ?? 0;
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [nLogs]);

  if (!d) {
    return (
      <Frame>
        <Back title="조사" onBack={() => to(staff ? 'admin' : 'invs', staff ? { atab: 'inv' } : {})} />
        <div className="scroll">{det.error ? <Empty title="조사를 열 수 없습니다">{det.error}</Empty> : <Empty>불러오는 중…</Empty>}</div>
      </Frame>
    );
  }

  const live = d.effectivePhase === 'live';
  const ended = d.effectivePhase === 'ended';
  const st = d.myState;
  const bag = st?.bag ?? [];
  const canAct = live && !!st;
  const floors = d.map.floors;
  const floor = floors.find((f) => f.id === (viewFloor ?? st?.floorId)) ?? floors[0];
  const allRooms = floors.flatMap((f) => f.rooms.map((r) => ({ ...r, floorId: f.id })));
  const roomName = (rid: string | null) => allRooms.find((r) => r.id === rid)?.name ?? '—';
  const room = st?.roomId ? allRooms.find((r) => r.id === st.roomId) : undefined;
  const left = live ? remaining(d.session.endsAt) : null;
  const markers = new Map<string, { charId: string; name: string }[]>();
  for (const p of d.positions) {
    if (p.charId === d.myCharId || !p.roomId) continue;
    const arr = markers.get(p.roomId) ?? [];
    arr.push({ charId: p.charId, name: charMap.get(p.charId)?.name ?? '?' });
    markers.set(p.roomId, arr);
  }
  const lockedRoom = (r: PlayerMapRoom) => !staff && !!r.needItem && !hasItem(bag, r.needItem);
  const back = () => to(staff ? 'admin' : 'invs', staff ? { atab: 'inv' } : {});

  const pickFloor = (f: PlayerMapFloor) => {
    if (!staff && f.needItem && !hasItem(bag, f.needItem)) {
      toast(`${f.name} — 잠겨 있다. ‘${f.needItem}’이(가) 필요하다.`);
      return;
    }
    setViewFloor(f.id);
  };
  const onRoom = async (r: PlayerMapRoom) => {
    if (!canAct || r.id === st!.roomId) return;
    if (floor!.needItem && !hasItem(bag, floor!.needItem)) {
      toast(`${floor!.name} — 잠겨 있다. ‘${floor!.needItem}’이(가) 필요하다.`);
      return;
    }
    if (r.needItem && !hasItem(bag, r.needItem)) {
      toast(`${r.name} — 잠겨 있다. ‘${r.needItem}’이(가) 필요하다.`);
      return;
    }
    await run(() => backend.moveRoom(id, floor!.id, r.id), { bump: ['investigations'] });
  };
  const look = async (index: number, password?: string) => {
    try {
      const res = await backend.lookTarget(id, index, password);
      if (res.item) toast(`‘${res.item.name}’을(를) 얻었다`);
      setPw(null);
      bump('investigations');
      det.reload();
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  const nameOf = (charId: string | null) => (charId ? charMap.get(charId)?.name ?? '?' : '진행');
  const logView = (l: InvestigationLog) => {
    if (l.kind === 'sys')
      return (
        <div className="lg sys" key={l.id}>
          {l.text}
        </div>
      );
    if (l.kind === 'narr') {
      const tg = l.targetCharIds.length ? `${l.targetCharIds.map(nameOf).join(', ')}에게만` : '';
      return (
        <article className="post narr" key={l.id}>
          <div className="phd">
            <span className="tag inv">지문</span>
            <span className="time">{when(l.createdAt)}</span>
            {tg ? <span className="tgt">{tg}</span> : null}
          </div>
          <FoldText text={l.text} />
          <Images images={l.images} />
        </article>
      );
    }
    if (l.kind === 'chat') {
      const c = l.authorCharId ? charMap.get(l.authorCharId) : null;
      return (
        <article className="post re" key={l.id}>
          <Av char={c} gm={!c} onPick={c && !myCharIds.includes(c.id) ? () => go({ other: c.id, auto: false, mv: 'roster' }) : undefined} />
          <div>
            <div className="phd">
              <b className="who">{c?.name ?? '진행'}</b>
              <span className="time">{when(l.createdAt)}</span>
            </div>
            {l.text ? <div className="txt">{l.text}</div> : null}
            <Images images={l.images} />
          </div>
        </article>
      );
    }
    const mineLog = l.authorCharId === d.myCharId && !!d.myCharId;
    return (
      <div className={`lg fnd ${l.shared ? '' : 'mine'}`} key={l.id}>
        <div className="lg-h">
          {l.shared ? (
            '모두에게 공유됨'
          ) : (
            <>
              <Icon n="lock" />
              {mineLog ? '나만 보임' : `${nameOf(l.authorCharId)}만 봄`}
            </>
          )}
          {' · '}
          {l.label}
          {' · '}
          {when(l.createdAt)}
          {!l.shared && mineLog && live ? (
            <button className="btn ghost" onClick={() => run(() => backend.shareFindLog(id, l.id), { ok: '모두에게 공유했습니다', bump: ['investigations'] })}>
              모두에게 공유
            </button>
          ) : null}
        </div>
        <div className="txt">{l.text}</div>
      </div>
    );
  };

  const side = <InvSide d={d} roomName={roomName} onLeave={back} />;
  const right = nav.other ? <ProfilePanel charId={nav.other} backLabel="가방" /> : side;

  return (
    <Frame right={right}>
      <Back
        title={d.session.name}
        onBack={back}
        extra={
          <button className="tool" onClick={() => openModal({ kind: 'save', scope: 'inv', id })}>
            <Icon n="down" />
            저장
          </button>
        }
      />
      {ended ? (
        <div className="endbar">
          <Icon n="lock" />
          <span>
            <b>끝난 조사입니다.</b> 기록과 가방만 볼 수 있습니다.
          </span>
        </div>
      ) : !live ? (
        <div className="endbar">
          <Icon n="clock" />
          <span>
            <b>아직 시작 전입니다.</b> {range(d.session.startsAt, d.session.endsAt)}
          </span>
        </div>
      ) : null}
      <div className="invtop">
        <div className="invstat">
          {st ? (
            <span>
              행동권{' '}
              <span className="ap">
                {Array.from({ length: Math.max(st.maxAp, st.ap) }, (_, i) => (
                  <i key={i} className={i < st.ap ? 'on' : ''} />
                ))}
              </span>{' '}
              <b>{st.ap}</b> / {st.maxAp}
            </span>
          ) : (
            <span>{staff ? '운영자 관전' : '참여자가 아닙니다'}</span>
          )}
          {left ? (
            <span>
              남은 시간 <b>{left}</b>
            </span>
          ) : null}
          <span className="sp" />
          {mob ? (
            <button className="tool" onClick={() => setBagOpen(true)}>
              <Icon n="bag" />
              가방 {bag.length}
            </button>
          ) : null}
          <button className="tool" onClick={() => setMapOpen(!mapOpen)}>
            {mapOpen ? '지도 접기' : '지도 펴기'}
          </button>
        </div>
        {mapOpen && floor ? (
          <>
            <div className="ftabs">
              {floors.map((f) => (
                <button key={f.id} className={f.id === floor.id ? 'on' : ''} onClick={() => pickFloor(f)}>
                  {!staff && f.needItem && !hasItem(bag, f.needItem) ? <Icon n="lock" /> : null}
                  {f.name}
                </button>
              ))}
            </div>
            <PlayerPlan floor={floor} gridW={d.map.gridW} gridH={d.map.gridH} here={st?.roomId ?? null} isLocked={lockedRoom} markers={markers} onRoom={canAct ? onRoom : undefined} />
          </>
        ) : null}
      </div>
      <div className="scroll invlog" ref={logRef}>
        {d.logs.length ? d.logs.map(logView) : <Empty title="아직 기록이 없습니다">{live ? '방을 골라 조사를 시작해 보세요.' : ''}</Empty>}
      </div>
      {canAct && room ? (
        <div className="dock">
          <div className="dock-h">
            지금 있는 곳 <b>{room.name}</b> · {room.targets.length ? '조사 한 번에 행동권 1' : '여기에는 조사할 것이 없다'}
          </div>
          <div className="tgs">
            {room.targets.map((t) => {
              const done = st!.doneTargetKeys.includes(`${room.id}:${t.index}`);
              return (
                <button
                  key={t.index}
                  className={`tg ${done ? 'done' : ''}`}
                  disabled={!done && st!.ap <= 0}
                  onClick={() => {
                    if (done || st!.ap <= 0) return;
                    if (t.hasPassword) setPw({ index: t.index, name: t.name });
                    else void look(t.index);
                  }}
                >
                  {done ? <Icon n="check" /> : t.hasPassword ? <Icon n="lock" /> : null}
                  {t.name || '이름 없음'}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {live && (st || staff) ? (
        <ChatBar
          draftKey={`inv:${id}`}
          placeholder="같이 조사하는 사람들에게 말하기"
          folder="investigations"
          onSend={async (dr) => !!(await run(() => backend.sendInvestigationChat(id, { text: dr.text, images: dr.images }), { bump: ['investigations'] }))}
        />
      ) : null}
      {pw ? <PwModal name={pw.name} onClose={() => setPw(null)} onOk={(v) => look(pw.index, v)} /> : null}
      {bagOpen ? (
        <Overlay onClose={() => setBagOpen(false)}>
          <div className="dlg">
            <h4>가방 · 같이 조사하는 사람</h4>
            <InvSide d={d} roomName={roomName} onLeave={back} />
            <div className="dlg-b">
              <span />
              <button className="btn" onClick={() => setBagOpen(false)}>
                닫기
              </button>
            </div>
          </div>
        </Overlay>
      ) : null}
    </Frame>
  );
}

function PwModal({ name, onClose, onOk }: { name: string; onClose: () => void; onOk: (v: string) => void }) {
  const [v, setV] = useState('');
  return (
    <Overlay onClose={onClose}>
      <div className="dlg" style={{ width: 340 }}>
        <h4>{name}</h4>
        <p>잠겨 있다. 비밀번호를 넣어야 열린다.</p>
        <input
          className="in"
          style={{ marginTop: 14 }}
          autoFocus
          placeholder="비밀번호"
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && v.trim()) onOk(v.trim());
          }}
        />
        <div className="dlg-b">
          <button className="btn ghost" onClick={onClose}>
            그만두기
          </button>
          <button className="btn" disabled={!v.trim()} onClick={() => onOk(v.trim())}>
            열기
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function InvSide({ d, roomName, onLeave }: { d: InvestigationDetail; roomName: (id: string | null) => string; onLeave: () => void }) {
  const { staff, charMap, openModal } = useApp();
  const bag = d.myState?.bag ?? [];
  const people = d.positions;
  return (
    <>
      {d.myState ? (
        <div className="box">
          <div className="box-h">
            가방<small>{bag.length}개</small>
          </div>
          {bag.length ? (
            bag.map((b, i) => (
              <div className="bagi" key={b.name + i}>
                <b>{b.name}</b>
                <small>{b.desc}</small>
              </div>
            ))
          ) : (
            <p className="note">가방이 비어 있습니다. 조사하다 얻은 물건이 여기에 들어옵니다.</p>
          )}
        </div>
      ) : staff ? (
        <div className="box">
          <div className="box-h">
            가방<small>참여자별</small>
          </div>
          {d.states.length ? (
            d.states.map((s) => (
              <div className="bagi" key={s.charId}>
                <b>{charMap.get(s.charId)?.name ?? '?'}</b>
                <small>{s.bag.map((b) => b.name).join(', ') || '없음'}</small>
              </div>
            ))
          ) : (
            <p className="note">참여자가 없습니다.</p>
          )}
        </div>
      ) : null}
      <div className="box">
        <div className="box-h">
          같이 조사하는 사람<small>{people.length}명</small>
        </div>
        {people.length ? (
          people.map((p) => {
            const c = charMap.get(p.charId);
            return (
              <div className="pl" key={p.charId}>
                <Av char={c} />
                {c?.name ?? '?'}
                {p.charId === d.myCharId ? ' (나)' : ''}
                <small>{roomName(p.roomId)}</small>
              </div>
            );
          })
        ) : (
          <p className="note">아직 아무도 없습니다.</p>
        )}
      </div>
      <div className="box">
        <button className="rowbtn" onClick={() => openModal({ kind: 'save', scope: 'inv', id: d.session.id })}>
          <Icon n="down" />
          조사 기록 저장
        </button>
        <button className="rowbtn dim" onClick={onLeave}>
          <Icon n="back" />
          조사 나가기
        </button>
      </div>
    </>
  );
}
