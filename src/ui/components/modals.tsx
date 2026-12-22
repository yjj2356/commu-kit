import { useEffect, useRef, useState } from 'react';
import { DEFAULT_THEME } from '../../api/defaults';
import { LIMITS } from '../../api/rules';
import type { CharacterImage, InvestigationSession, RecordExport, RecordFormat, RecordScope, ThemeSettings } from '../../types';
import { errorMessage, fromLocalInput, toLocalInput } from '../format';
import { useApp, useLive, type ConfirmSpec } from '../store';
import { ArtModal } from './ArtModal';
import { Check, downloadFile, Overlay, openPrint, pickFiles } from './common';

export function ModalHost() {
  const { modal, closeModal } = useApp();
  if (!modal) return null;
  switch (modal.kind) {
    case 'zoom':
      return (
        <div className="ov" onClick={closeModal} role="dialog" aria-label="이미지 크게 보기">
          <img src={modal.src} alt="" />
        </div>
      );
    case 'art-mine':
      return <ArtMine />;
    case 'skin':
      return <SkinModal />;
    case 'save':
      return <SaveModal scope={modal.scope} id={modal.id} />;
    case 'confirm':
      return <ConfirmModal spec={modal.spec} />;
    case 'password':
      return <PasswordModal />;
    case 'sched':
      return <SchedModal session={modal.session} mapId={modal.mapId} />;
  }
}

/* ---------- 확인 ---------- */

function ConfirmModal({ spec }: { spec: ConfirmSpec }) {
  const { closeModal } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Overlay onClose={closeModal}>
      <div className="dlg" style={{ width: 380 }} role="alertdialog">
        <h4>{spec.title}</h4>
        {spec.text ? <p>{spec.text}</p> : null}
        <div className="dlg-b">
          <button className="btn ghost" onClick={closeModal}>
            취소
          </button>
          <button
            className={`btn ${spec.danger ? 'ghost danger' : ''}`}
            disabled={busy}
            autoFocus
            onClick={async () => {
              setBusy(true);
              try {
                await spec.onOk();
              } finally {
                setBusy(false);
                closeModal();
              }
            }}
          >
            {spec.ok}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/* ---------- 내 그림 편집 (왼쪽 카드의 '그림 편집') ---------- */

function ArtMine() {
  const { activeChar, closeModal, backend, run, refreshSession } = useApp();
  const [img, setImg] = useState<CharacterImage | null>(activeChar?.image ?? null);
  const [busy, setBusy] = useState(false);
  if (!activeChar) return null;
  return (
    <ArtModal
      image={img}
      name={activeChar.name}
      onChange={setImg}
      onClose={closeModal}
      busy={busy}
      onDone={async () => {
        setBusy(true);
        const r = await run(() => backend.updateCharacter(activeChar.id, { image: img }), { ok: '그림을 저장했습니다', bump: ['characters'] });
        setBusy(false);
        if (r) {
          await refreshSession();
          closeModal();
        }
      }}
    />
  );
}

/* ---------- 커뮤 꾸미기 ---------- */

function SkinModal() {
  const { community, closeModal, setPreviewTheme, backend, run, toast } = useApp();
  const [t, setT] = useState<ThemeSettings>(() => ({ ...community.theme }));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(t);
  const dirty = useRef(false);
  const save = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    await run(() => backend.updateCommunity({ theme: latest.current }), { bump: ['community'] });
  };
  const set = (p: Partial<ThemeSettings>, delay = 400) => {
    const n = { ...latest.current, ...p };
    latest.current = n;
    dirty.current = true;
    setT(n);
    setPreviewTheme(n);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), delay);
  };
  useEffect(
    () => () => {
      void save().then(() => setPreviewTheme(null));
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const upload = async (k: 'logoUrl' | 'bgUrl') => {
    const [f] = await pickFiles();
    if (!f) return;
    try {
      const url = await backend.uploadImage(f, 'community');
      set({ [k]: url }, 0);
    } catch (e) {
      toast(errorMessage(e));
    }
  };
  const alpha = Math.round((1 - t.boxAlpha) * 100);
  return (
    <Overlay clear onClose={closeModal}>
      <div className="dlg">
        <h4>커뮤 꾸미기</h4>
        <p>바꾸는 대로 뒤 화면에 바로 반영되고 자동으로 저장됩니다.</p>
        <div className="sec">이미지</div>
        <div className="rows">
          <div>
            <b>로고</b>
            <small>가운데 칸 맨 위 · 높이 30px{t.logoUrl ? '' : ' · 지금은 글자'}</small>
            <button className="btn ghost" onClick={() => upload('logoUrl')}>
              올리기
            </button>
            <button className="tool" onClick={() => set({ logoUrl: null }, 0)}>
              글자로
            </button>
          </div>
          <div>
            <b>배경</b>
            <small>화면 전체 뒤에 깔림{t.bgUrl ? '' : ' · 지금은 없음'}</small>
            <button className="btn ghost" onClick={() => upload('bgUrl')}>
              올리기
            </button>
            <button className="tool" onClick={() => set({ bgUrl: null }, 0)}>
              없음
            </button>
          </div>
        </div>
        <div className="sec">
          박스
          <button
            onClick={() =>
              set(
                {
                  boxBg: DEFAULT_THEME.boxBg,
                  boxAlpha: DEFAULT_THEME.boxAlpha,
                  boxRadius: DEFAULT_THEME.boxRadius,
                  boxLine: DEFAULT_THEME.boxLine,
                  ink: DEFAULT_THEME.ink,
                  sub: DEFAULT_THEME.sub,
                },
                0,
              )
            }
          >
            색 · 박스 기본값으로
          </button>
        </div>
        <div className="rows">
          <div>
            <b>박스 색</b>
            <small>양옆 박스와 타임라인 · {t.boxBg}</small>
            <input type="color" value={t.boxBg} onChange={(e) => set({ boxBg: e.target.value })} />
          </div>
          <div>
            <b>박스 투명도</b>
            <input className="ctl" type="range" min={0} max={100} value={alpha} onChange={(e) => set({ boxAlpha: 1 - +e.target.value / 100 })} />
            <small className="val">{alpha}%</small>
          </div>
          <div>
            <b>모서리 둥글기</b>
            <input className="ctl" type="range" min={0} max={28} value={t.boxRadius} onChange={(e) => set({ boxRadius: +e.target.value })} />
            <small className="val">{t.boxRadius}px</small>
          </div>
          <div>
            <b>테두리 색</b>
            <small>양옆 박스 · {t.boxLine}</small>
            <input type="color" value={t.boxLine} onChange={(e) => set({ boxLine: e.target.value })} />
          </div>
        </div>
        <div className="sec">글자</div>
        <div className="rows">
          <div>
            <b>메인 색</b>
            <small>본문 글자 · 버튼 · 지문/NPC 라벨 · {t.ink}</small>
            <input type="color" value={t.ink} onChange={(e) => set({ ink: e.target.value })} />
          </div>
          <div>
            <b>서브 색</b>
            <small>시간 · 설명 같은 보조 글자 · {t.sub}</small>
            <input type="color" value={t.sub} onChange={(e) => set({ sub: e.target.value })} />
          </div>
        </div>
        <div className="dlg-b">
          <button className="tool" onClick={() => set({ ...DEFAULT_THEME }, 0)}>
            처음 상태로 (이미지 포함)
          </button>
          <button className="btn" onClick={closeModal}>
            완료
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/* ---------- 기록 저장 ---------- */

function SaveModal({ scope, id }: { scope: RecordScope; id?: string }) {
  const { closeModal, backend, toast } = useApp();
  const [fmt, setFmt] = useState<RecordFormat | 'pdf'>('txt');
  const [showTime, setShowTime] = useState(true);
  const [priv, setPriv] = useState(true);
  const [busy, setBusy] = useState(false);
  const pv = useLive(() => backend.exportRecord({ scope, id, format: 'txt', showTime, includePrivate: priv, inlineImages: false }), [], [scope, id, showTime, priv]);
  const p: RecordExport | null = pv.data;
  const ext = fmt;
  const filename = p ? p.filename.replace(/\.txt$/, `.${ext === 'pdf' ? 'pdf' : ext}`) : '';
  const go = async () => {
    setBusy(true);
    try {
      if (fmt === 'txt') {
        const r = await backend.exportRecord({ scope, id, format: 'txt', showTime, includePrivate: priv });
        downloadFile(r.filename, r.content, r.mimeType);
        toast('기록을 저장했습니다');
      } else {
        const r = await backend.exportRecord({ scope, id, format: 'html', showTime, includePrivate: priv, inlineImages: true });
        if (fmt === 'html') {
          downloadFile(r.filename, r.content, r.mimeType);
          toast('기록을 저장했습니다');
        } else if (!openPrint(r.content)) {
          toast('팝업이 막혀 인쇄 창을 열지 못했습니다. 팝업을 허용해 주세요.');
          return;
        }
      }
      closeModal();
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Overlay onClose={closeModal}>
      <div className="dlg">
        <h4>기록 저장</h4>
        <p>{p ? `${p.title} · ${p.lineCount}줄${p.imageCount ? ` · 이미지 ${p.imageCount}장` : ''}` : pv.error ?? '기록을 모으는 중…'}</p>
        <div className="seg">
          {(['txt', 'html', 'pdf'] as const).map((k) => (
            <button key={k} className={fmt === k ? 'on' : ''} onClick={() => setFmt(k)}>
              {k.toUpperCase()}
            </button>
          ))}
        </div>
        <Check on={showTime} onClick={() => setShowTime(!showTime)} label="시간 표시" />
        {scope === 'dm' ? null : <Check on={priv} onClick={() => setPriv(!priv)} label={scope === 'inv' ? '나만 본 조사 결과 넣기' : '둘만 보기 답글 넣기'} />}
        <pre className="pv">
          {p ? (p.preview.length ? p.preview.join('\n') + (p.lineCount > p.preview.length ? '\n…' : '') : '(저장할 내용이 없습니다)') : '…'}
        </pre>
        {p && p.imageCount ? (
          <p className="note" style={{ marginTop: 8 }}>
            {fmt === 'txt' ? `첨부 이미지 ${p.imageCount}장은 TXT에 ‘(이미지 N장)’으로만 적힙니다. 이미지까지 남기려면 HTML이나 PDF를 고르세요.` : `첨부 이미지 ${p.imageCount}장이 파일 안에 함께 들어갑니다.`}
          </p>
        ) : null}
        <div className="dlg-b">
          <small>{filename}</small>
          <button className="btn" disabled={!p || busy} onClick={go}>
            {busy ? '만드는 중…' : fmt === 'pdf' ? '인쇄 창 열기' : '저장'}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/* ---------- 비밀번호 바꾸기 ---------- */

function PasswordModal() {
  const { closeModal, backend, toast } = useApp();
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [nw2, setNw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr(null);
    if (nw.length < LIMITS.passwordMin) return setErr(`새 비밀번호는 ${LIMITS.passwordMin}자 이상이어야 합니다.`);
    if (nw !== nw2) return setErr('새 비밀번호 두 칸이 서로 다릅니다.');
    setBusy(true);
    try {
      await backend.changePassword(cur, nw);
      toast('비밀번호를 바꿨습니다');
      closeModal();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Overlay onClose={closeModal}>
      <form
        className="dlg"
        style={{ width: 380 }}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h4>비밀번호 바꾸기</h4>
        <div className="pf" style={{ marginTop: 14 }}>
          <label>
            지금 비밀번호
            <input className="in" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} autoFocus />
          </label>
          <label>
            새 비밀번호 <small style={{ fontWeight: 400, color: 'var(--mute)' }}>8자 이상</small>
            <input className="in" type="password" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} />
          </label>
          <label>
            새 비밀번호 한 번 더
            <input className="in" type="password" autoComplete="new-password" value={nw2} onChange={(e) => setNw2(e.target.value)} />
          </label>
        </div>
        {err ? <p className="err">{err}</p> : null}
        <div className="dlg-b">
          <button type="button" className="btn ghost" onClick={closeModal}>
            취소
          </button>
          <button type="submit" className="btn" disabled={busy || !cur || !nw || !nw2}>
            바꾸기
          </button>
        </div>
      </form>
    </Overlay>
  );
}

/* ---------- 조사 열기 · 바꾸기 ---------- */

function SchedModal({ session, mapId }: { session?: InvestigationSession; mapId?: string }) {
  const { closeModal, backend, run, g } = useApp();
  const maps = useLive(() => backend.listMaps(), ['maps'], []);
  const ready = (maps.data ?? []).filter((m) => m.ready || m.id === session?.mapId);
  const pcs = g.chars.filter((c) => c.kind === 'pc' && c.status === 'approved');
  const def = () => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d;
  };
  const [name, setName] = useState(session?.name ?? '새 조사');
  const [map, setMap] = useState(session?.mapId ?? mapId ?? '');
  const [ap, setAp] = useState(session?.defaultAp ?? 5);
  const [start, setStart] = useState(toLocalInput(session?.startsAt ?? def().toISOString()));
  const [end, setEnd] = useState(toLocalInput(session?.endsAt ?? new Date(def().getTime() + 3600_000).toISOString()));
  const [who, setWho] = useState<string[]>(session?.participantCharIds ?? []);
  const [lock, setLock] = useState(session?.lockTimeline ?? false);
  const [now, setNow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!map && ready[0]) setMap(ready[0].id);
  }, [ready, map]);
  const toggle = (id: string) => setWho((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]));
  const submit = async () => {
    setErr(null);
    if (!name.trim()) return setErr('조사 이름을 적어 주세요.');
    if (!map) return setErr('확정된 평면도를 골라 주세요.');
    if (!who.length) return setErr('참여자를 한 명 이상 골라 주세요.');
    const startsAt = now ? new Date().toISOString() : fromLocalInput(start);
    const endsAt = fromLocalInput(end);
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return setErr('끝 일시는 시작 일시보다 뒤여야 합니다.');
    const input = { name: name.trim(), mapId: map, defaultAp: Math.max(0, Math.min(LIMITS.apMax, Math.floor(ap) || 0)), startsAt, endsAt, lockTimeline: lock, participantCharIds: who, phase: now ? ('live' as const) : ('scheduled' as const) };
    const r = session
      ? await run(() => backend.updateInvestigation(session.id, input), { ok: '조사를 바꿨습니다', bump: ['investigations'] })
      : await run(() => backend.createInvestigation(input), { ok: now ? '조사를 시작했습니다' : '조사를 예약했습니다. 초대 알림이 갑니다.', bump: ['investigations'] });
    if (r) closeModal();
  };
  return (
    <Overlay onClose={closeModal}>
      <div className="dlg">
        <h4>{session ? '조사 바꾸기' : '조사 열기'}</h4>
        <p>{ready.length ? '확정한 평면도로 조사를 엽니다. 고른 사람에게 초대 알림이 갑니다.' : '평면도를 먼저 만들어 확정해야 조사를 열 수 있습니다.'}</p>
        <div className="pf">
          <label>
            조사 이름
            <input className="in" maxLength={LIMITS.sessionName} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            평면도
            <select className="mapsel" value={map} onChange={(e) => setMap(e.target.value)} disabled={!ready.length}>
              {ready.length ? null : <option value="">확정된 평면도가 없습니다</option>}
              {ready.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.ready ? '확정됨' : '초안'}
                </option>
              ))}
            </select>
          </label>
          <div className="pfrow">
            <label>
              행동권
              <input className="in" type="number" min={0} max={LIMITS.apMax} value={ap} onChange={(e) => setAp(+e.target.value)} />
            </label>
            <label>
              시작
              <input className="in" type="datetime-local" value={start} disabled={now} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              끝
              <input className="in" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          {!session ? (
            <div className="twosel">
              <button className={`pickb ${!now ? 'on' : ''}`} onClick={() => setNow(false)}>
                예약
              </button>
              <button className={`pickb ${now ? 'on' : ''}`} onClick={() => setNow(true)}>
                바로 시작
              </button>
            </div>
          ) : null}
          <label>
            참여자 <small style={{ fontWeight: 400, color: 'var(--mute)' }}>{who.length}명 골랐음</small>
          </label>
          <div className="mini">
            {pcs.length ? (
              pcs.map((c) => (
                <button key={c.id} className={`pickb ${who.includes(c.id) ? 'on' : ''}`} onClick={() => toggle(c.id)}>
                  {c.name}
                </button>
              ))
            ) : (
              <span className="note">승인된 캐릭터가 없습니다</span>
            )}
          </div>
          <label className="chk">
            <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
            조사 중 타임라인 제한 <small style={{ fontWeight: 400, color: 'var(--mute)' }}>진행 중에는 참여자가 타임라인에 글을 쓸 수 없음</small>
          </label>
        </div>
        {err ? <p className="err">{err}</p> : null}
        <div className="dlg-b">
          <button className="btn ghost" onClick={closeModal}>
            취소
          </button>
          <button className="btn" onClick={submit} disabled={!ready.length}>
            {session ? '저장' : now ? '바로 시작' : '조사 예약'}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
