import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { LIMITS } from '../../api/rules';
import type { FloorMap, MapFloor, MapRoom } from '../../types';
import { Icon } from '../icons';
import { errorMessage, safeFilename } from '../format';
import { useApp, useLive } from '../store';
import { downloadFile, Empty, pickFiles } from '../components/common';
import { Back, Frame, LeftDefault, useGo } from '../components/layout';

const U = 20;
const rid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 격자 안에 방이 들어가도록 좌표·크기를 맞춘다 (테스트용으로 내보냄) */
export function clampRoom(r: Pick<MapRoom, 'x' | 'y' | 'w' | 'h'>, gridW: number, gridH: number) {
  const w = clamp(Math.round(r.w), 1, gridW);
  const h = clamp(Math.round(r.h), 1, gridH);
  return { x: clamp(Math.round(r.x), 0, gridW - w), y: clamp(Math.round(r.y), 0, gridH - h), w, h };
}

type Save = 'saved' | 'dirty' | 'saving' | 'error';

export function MapEditorScreen() {
  const { backend, nav, go, run, confirm, toast, mob, openModal, bump } = useApp();
  const to = useGo();
  const maps = useLive(() => backend.listMaps(), ['maps'], []);
  const list = maps.data ?? [];
  const sel = list.find((m) => m.id === nav.mapId) ?? list[0] ?? null;
  const [M, setM] = useState<FloorMap | null>(null);
  const [ef, setEf] = useState<string | null>(null);
  const [selRoom, setSelRoom] = useState<string | null>(null);
  const [tool, setTool] = useState<'sel' | 'draw'>('sel');
  const [save, setSave] = useState<Save>('saved');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<FloorMap | null>(null);
  const saveRef = useRef<Save>('saved');
  saveRef.current = save;

  // 고른 평면도를 편집용으로 복사 (저장 안 한 변경이 있으면 덮어쓰지 않음)
  useEffect(() => {
    if (!sel) {
      setM(null);
      return;
    }
    if (M && M.id === sel.id && saveRef.current !== 'saved') return;
    if (M && M.id === sel.id && sel.updatedAt === M.updatedAt) return;
    const copy = structuredClone(sel);
    setM(copy);
    latest.current = copy;
    if (!M || M.id !== sel.id) {
      setEf(copy.floors[0]?.id ?? null);
      setSelRoom(null);
    }
  }, [sel?.id, sel?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const m = latest.current;
    if (!m || saveRef.current === 'saved') return true;
    setSave('saving');
    try {
      const r = await backend.updateMap(m.id, { name: m.name, gridW: m.gridW, gridH: m.gridH, floors: m.floors, ready: m.ready });
      latest.current = { ...m, updatedAt: r.updatedAt };
      setM((cur) => (cur && cur.id === r.id ? { ...cur, updatedAt: r.updatedAt } : cur));
      setSave('saved');
      bump('maps');
      return true;
    } catch (e) {
      setSave('error');
      toast(errorMessage(e));
      return false;
    }
  };
  useEffect(
    () => () => {
      void flush();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const change = (fn: (m: FloorMap) => FloorMap, immediate = false) => {
    setM((cur) => {
      if (!cur) return cur;
      const n = fn(structuredClone(cur));
      latest.current = n;
      return n;
    });
    setSave('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), immediate ? 0 : 900);
  };

  const floor = M?.floors.find((f) => f.id === ef) ?? M?.floors[0] ?? null;
  const room = floor?.rooms.find((r) => r.id === selRoom) ?? null;
  const updFloor = (p: Partial<MapFloor>) => change((m) => ({ ...m, floors: m.floors.map((f) => (f.id === floor!.id ? { ...f, ...p } : f)) }));
  const updRoom = (p: Partial<MapRoom>) => updFloor({ rooms: floor!.rooms.map((r) => (r.id === room!.id ? { ...r, ...p } : r)) });

  const pickMap = async (id: string) => {
    if (!(await flush())) return;
    go({ mapId: id });
    setSelRoom(null);
  };
  const newMap = async () => {
    if (!(await flush())) return;
    const m = await run(() => backend.createMap({ name: '새 평면도' }), { ok: '빈 도면을 만들었습니다', bump: ['maps'] });
    if (m) {
      go({ mapId: m.id });
      setTool('draw');
    }
  };
  const importMap = async () => {
    const [f] = await pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    const text = await f.text();
    const m = await run(() => backend.importMapJson(text), { ok: '평면도를 가져왔습니다 (초안)', bump: ['maps'] });
    if (m) go({ mapId: m.id });
  };
  const exportMap = async () => {
    if (!M || !(await flush())) return;
    const json = await run(() => backend.exportMapJson(M.id));
    if (json) downloadFile(`${safeFilename(M.name)}.json`, json, 'application/json');
  };
  const delMap = () => {
    if (!M) return;
    confirm({
      title: '평면도 지우기',
      text: `‘${M.name}’을(를) 지웁니다. 조사에 쓴 평면도는 지울 수 없습니다.`,
      ok: '지우기',
      danger: true,
      onOk: async () => {
        if (timer.current) clearTimeout(timer.current);
        setSave('saved');
        const ok = await run(() => backend.deleteMap(M.id).then(() => true), { ok: '평면도를 지웠습니다', bump: ['maps'] });
        if (ok) go({ mapId: list.find((x) => x.id !== M.id)?.id ?? null });
      },
    });
  };
  const toggleReady = async () => {
    if (!M) return;
    if (!(await flush())) return;
    const r = await run(() => backend.updateMap(M.id, { ready: !M.ready }), { ok: M.ready ? '확정을 풀었습니다 (초안)' : '확정했습니다. 이제 조사를 열 수 있습니다.', bump: ['maps'] });
    if (r) {
      const n = { ...M, ready: r.ready, updatedAt: r.updatedAt };
      latest.current = n;
      setM(n);
    }
  };
  const openSched = async () => {
    if (!M) return;
    if (!M.ready) {
      toast('평면도를 먼저 확정해야 조사를 열 수 있습니다');
      return;
    }
    if (await flush()) openModal({ kind: 'sched', mapId: M.id });
  };
  const addFloor = () => {
    const f: MapFloor = { id: rid('f'), name: `${(M?.floors.length ?? 0) + 1}층`, needItem: null, bgImageUrl: null, rooms: [] };
    change((m) => ({ ...m, floors: [...m.floors, f] }));
    setEf(f.id);
    setSelRoom(null);
  };
  const delFloor = () => {
    if (!M || !floor || M.floors.length <= 1) return;
    confirm({
      title: '층 지우기',
      text: `‘${floor.name}’과(와) 그 안의 방 ${floor.rooms.length}개를 지웁니다.`,
      ok: '지우기',
      danger: true,
      onOk: () => {
        change((m) => ({ ...m, floors: m.floors.filter((f) => f.id !== floor.id) }));
        setEf(M.floors.find((f) => f.id !== floor.id)?.id ?? null);
        setSelRoom(null);
      },
    });
  };
  const uploadBg = async () => {
    const [f] = await pickFiles();
    if (!f || !floor) return;
    const url = await run(() => backend.uploadImage(f, 'maps'));
    if (url) updFloor({ bgImageUrl: url });
  };

  /* ----- 도면 조작: 방 고르기 · 옮기기 · 크기 바꾸기 · 새로 그리기 ----- */
  const svgRef = useRef<SVGSVGElement>(null);
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!M || !floor || !svgRef.current) return;
    const bx = svgRef.current.getBoundingClientRect();
    const cell = (ev: { clientX: number; clientY: number }) => [((ev.clientX - bx.left) / bx.width) * M.gridW, ((ev.clientY - bx.top) / bx.height) * M.gridH] as const;
    const [sx, sy] = cell(e);
    const t = e.target as SVGElement;
    let mode: 'size' | 'new' | 'move' | '' = '';
    let target: MapRoom | null = null;
    if (t.dataset.hd && room) {
      target = room;
      mode = 'size';
    } else if (tool === 'draw') {
      target = { id: rid('r'), name: '새 방', x: clamp(Math.floor(sx), 0, M.gridW - 1), y: clamp(Math.floor(sy), 0, M.gridH - 1), w: 1, h: 1, needItem: null, targets: [] };
      mode = 'new';
      const nr = target;
      change((m) => ({ ...m, floors: m.floors.map((f) => (f.id === floor.id ? { ...f, rooms: [...f.rooms, nr] } : f)) }));
    } else if (t.dataset.room) {
      target = floor.rooms.find((r) => r.id === t.dataset.room) ?? null;
      mode = target ? 'move' : '';
    }
    setSelRoom(target?.id ?? null);
    if (!target || !mode) return;
    e.preventDefault();
    const o = { ...target };
    const id = target.id;
    const mv = (ev: PointerEvent) => {
      const [x, y] = cell(ev);
      const dx = Math.round(x - sx);
      const dy = Math.round(y - sy);
      let p: Pick<MapRoom, 'x' | 'y' | 'w' | 'h'>;
      if (mode === 'move') p = { x: clamp(o.x + dx, 0, M.gridW - o.w), y: clamp(o.y + dy, 0, M.gridH - o.h), w: o.w, h: o.h };
      else if (mode === 'size') p = { x: o.x, y: o.y, w: clamp(o.w + dx, 1, M.gridW - o.x), h: clamp(o.h + dy, 1, M.gridH - o.y) };
      else {
        const x2 = clamp(Math.floor(x), 0, M.gridW - 1);
        const y2 = clamp(Math.floor(y), 0, M.gridH - 1);
        p = { x: Math.min(o.x, x2), y: Math.min(o.y, y2), w: Math.abs(x2 - o.x) + 1, h: Math.abs(y2 - o.y) + 1 };
      }
      change((m) => ({ ...m, floors: m.floors.map((f) => (f.id === floor.id ? { ...f, rooms: f.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) } : f)) }));
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (mode === 'new') setTool('sel');
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const plan =
    M && floor ? (
      <svg ref={svgRef} className={`plan ed ${tool === 'draw' ? 'draw' : ''}`} viewBox={`0 0 ${M.gridW * U} ${M.gridH * U}`} onPointerDown={onDown}>
        {floor.bgImageUrl ? <image href={floor.bgImageUrl} width={M.gridW * U} height={M.gridH * U} preserveAspectRatio="xMidYMid slice" /> : null}
        {Array.from({ length: M.gridW + 1 }, (_, i) => (
          <path key={`v${i}`} className="gridl" d={`M${i * U} 0V${M.gridH * U}`} />
        ))}
        {Array.from({ length: M.gridH + 1 }, (_, i) => (
          <path key={`h${i}`} className="gridl" d={`M0 ${i * U}H${M.gridW * U}`} />
        ))}
        {floor.rooms.map((r) => {
          const s = r.id === selRoom;
          const cx = (r.x + r.w / 2) * U;
          const cy = (r.y + r.h / 2) * U;
          const sub = `조사 ${r.targets.length}${r.needItem ? ' · 잠김' : ''}`;
          return (
            <g key={r.id}>
              <rect className={`rm ${s ? 'sel' : ''}`} data-room={r.id} x={r.x * U} y={r.y * U} width={r.w * U} height={r.h * U} rx={3} />
              <text x={cx} y={r.h > 1 ? cy - 6 : cy}>
                {r.name}
              </text>
              {r.h > 1 ? (
                <text className="s" x={cx} y={cy + 8}>
                  {sub}
                </text>
              ) : null}
              {s ? <rect className="hd" data-hd="1" x={(r.x + r.w) * U - 6} y={(r.y + r.h) * U - 6} width={12} height={12} rx={2} /> : null}
            </g>
          );
        })}
      </svg>
    ) : null;

  const saveLabel = save === 'saved' ? '저장됨' : save === 'saving' ? '저장 중…' : save === 'error' ? '저장 실패 — 다시 시도' : '바뀐 내용 있음';

  const props =
    M && floor ? (
      <>
        <div className="box pf">
          <div className="box-h">
            평면도<small>{M.ready ? '확정됨' : '초안'}</small>
          </div>
          <label>
            이름
            <input className="in" maxLength={LIMITS.mapName} value={M.name} onChange={(e) => change((m) => ({ ...m, name: e.target.value }))} />
          </label>
          <label>
            지금 층 이름
            <input className="in" maxLength={LIMITS.floorName} value={floor.name} onChange={(e) => updFloor({ name: e.target.value })} />
          </label>
          <label>
            이 층에 들어갈 때 필요한 아이템
            <input className="in" value={floor.needItem ?? ''} placeholder="비워 두면 누구나" onChange={(e) => updFloor({ needItem: e.target.value || null })} />
          </label>
          <div className="mini">
            <button className="btn" onClick={toggleReady}>
              {M.ready ? '확정 풀기' : '확정'}
            </button>
            <button className="btn ghost" onClick={openSched}>
              조사 열기
            </button>
            <button className="btn ghost" onClick={exportMap}>
              내보내기
            </button>
          </div>
          <div className="mini" style={{ alignItems: 'center' }}>
            <span className={`savest ${save !== 'saved' ? 'dirty' : ''}`}>{saveLabel}</span>
            {save === 'dirty' || save === 'error' ? (
              <button className="btn ghost" onClick={() => void flush()}>
                지금 저장
              </button>
            ) : null}
          </div>
        </div>
        {room ? (
          <div className="box pf">
            <div className="box-h">
              고른 방
              <small>
                <button
                  onClick={() => {
                    updFloor({ rooms: floor.rooms.filter((x) => x.id !== room.id) });
                    setSelRoom(null);
                  }}
                >
                  방 지우기
                </button>
              </small>
            </div>
            <label>
              이름
              <input className="in" maxLength={LIMITS.roomName} value={room.name} onChange={(e) => updRoom({ name: e.target.value })} />
            </label>
            <label>
              들어갈 때 필요한 아이템
              <input className="in" value={room.needItem ?? ''} placeholder="비워 두면 누구나" onChange={(e) => updRoom({ needItem: e.target.value || null })} />
            </label>
            <div className="box-h">
              조사 대상<small>{room.targets.length}개</small>
            </div>
            {room.targets.map((t, i) => {
              const upd = (p: Partial<typeof t>) => updRoom({ targets: room.targets.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <div className="tgc pf" key={t.id}>
                  <div className="tgc-h">
                    {i + 1}
                    <button onClick={() => updRoom({ targets: room.targets.filter((_, j) => j !== i) })}>지우기</button>
                  </div>
                  <input className="in" maxLength={LIMITS.targetName} value={t.name} placeholder="이름  예) 캐비닛" onChange={(e) => upd({ name: e.target.value })} />
                  <textarea className="in" rows={3} value={t.text} placeholder="조사하면 나오는 지문" onChange={(e) => upd({ text: e.target.value })} />
                  <input className="in" value={t.rewardItem ?? ''} placeholder="얻는 아이템 (없으면 비움)" onChange={(e) => upd({ rewardItem: e.target.value || null })} />
                  <input className="in" value={t.password ?? ''} placeholder="비밀번호 (없으면 비움)" onChange={(e) => upd({ password: e.target.value || null })} />
                </div>
              );
            })}
            <button className="rowbtn dim" onClick={() => updRoom({ targets: [...room.targets, { id: rid('t'), name: '', text: '', rewardItem: null, password: null }] })}>
              <Icon n="plus" />
              조사 대상 추가
            </button>
          </div>
        ) : (
          <div className="box">
            <div className="box-h">방</div>
            <p className="hint" style={{ margin: 0 }}>
              도면에서 방을 누르면 여기서 이름과 조사 대상을 고칩니다.
            </p>
          </div>
        )}
      </>
    ) : null;

  const mapList = (
    <div className="box">
      <div className="box-h">
        평면도<small>{list.length}개</small>
      </div>
      {list.map((m) => (
        <button key={m.id} className={`maprow ${M?.id === m.id ? 'on' : ''}`} onClick={() => pickMap(m.id)}>
          {M?.id === m.id ? M.name || '이름 없음' : m.name || '이름 없음'}
          <small>{(M?.id === m.id ? M.ready : m.ready) ? '확정됨' : '초안'}</small>
        </button>
      ))}
      <button className="rowbtn dim" onClick={newMap}>
        <Icon n="plus" />
        빈 도면으로 새로 만들기
      </button>
      <button className="rowbtn dim" onClick={importMap}>
        <Icon n="up" />
        파일에서 가져오기
      </button>
      {M ? (
        <button className="rowbtn dim" onClick={delMap}>
          <Icon n="trash" />
          이 평면도 지우기
        </button>
      ) : null}
    </div>
  );

  return (
    <Frame
      left={
        <>
          <LeftDefault />
          {mapList}
        </>
      }
      right={props ?? <div className="box"><p className="hint" style={{ margin: 0 }}>왼쪽에서 평면도를 고르거나 새로 만드세요.</p></div>}
    >
      <Back title="평면도 제작" small={M?.name} onBack={async () => { await flush(); to('admin', { atab: 'inv' }); }} />
      <div className="scroll">
        {maps.data === null ? (
          <Empty>{maps.error ?? '불러오는 중…'}</Empty>
        ) : !M || !floor ? (
          <>
            <Empty title="아직 평면도가 없습니다">빈 도면을 만들거나 내보내 둔 JSON 파일을 가져오세요.</Empty>
            {mob ? <div className="edwrap">{mapList}</div> : null}
          </>
        ) : (
          <div className="edwrap">
            <div className="ftabs">
              {M.floors.map((f) => (
                <button key={f.id} className={f.id === floor.id ? 'on' : ''} onClick={() => { setEf(f.id); setSelRoom(null); }}>
                  {f.name || '이름 없음'}
                </button>
              ))}
              <button onClick={addFloor}>
                <Icon n="plus" />층
              </button>
              {M.floors.length > 1 ? (
                <button onClick={delFloor} title="지금 층 지우기">
                  <Icon n="trash" />
                </button>
              ) : null}
              <i />
              {(
                [
                  ['sel', '선택 · 이동'],
                  ['draw', '방 그리기'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={tool === k ? 'on' : ''} onClick={() => setTool(k)}>
                  {l}
                </button>
              ))}
              <i />
              <button onClick={uploadBg}>
                <Icon n="img" />
                밑그림
              </button>
              {floor.bgImageUrl ? <button onClick={() => updFloor({ bgImageUrl: null })}>밑그림 빼기</button> : null}
            </div>
            <div className="planbox">{plan}</div>
            <p className="hint">
              {tool === 'draw' ? '도면 위에서 끌면 그만큼 방이 생깁니다.' : '방을 누르면 고를 수 있고, 끌면 옮겨집니다. 고른 방의 오른쪽 아래 네모를 끌면 크기가 바뀝니다.'} 바꾼 내용은 자동으로 저장됩니다 · <b>{saveLabel}</b>
            </p>
            {mob ? (
              <>
                {props}
                <div style={{ marginTop: 12 }}>{mapList}</div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </Frame>
  );
}
