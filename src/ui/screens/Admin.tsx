import { useEffect, useRef, useState } from 'react';
import { isStaffRole } from '../../api/rules';
import type { Character, Community, InvestigationSummary, InviteCode, ProfileField } from '../../types';
import { Icon } from '../icons';
import { dateTime, enabledFields, factParts, fieldValue, range, remaining, when } from '../format';
import { useApp, useLive, type AdminTab } from '../store';
import { Av, copyText, Empty, ProfileCard, Tog } from '../components/common';
import { Back, Frame, useGo } from '../components/layout';

export function AdminScreen() {
  const { nav, go, g } = useApp();
  const to = useGo();
  const tabs: [AdminTab, string, number?][] = [
    ['apply', '등록 승인', g.appCount],
    ['owner', '오너 · 가입 코드'],
    ['field', '프로필 항목'],
    ['npc', 'NPC'],
    ['inv', '조사'],
  ];
  const t = nav.atab;
  return (
    <Frame>
      <Back title="운영실" onBack={() => to('main')} />
      <div className="scroll pad">
        <div className="ftabs atabs">
          {tabs.map(([k, l, n]) => (
            <button key={k} className={t === k ? 'on' : ''} onClick={() => go({ atab: k })}>
              {l}
              {n ? <span className="n">{n}</span> : null}
            </button>
          ))}
        </div>
        {t === 'apply' ? <ApplyTab /> : t === 'owner' ? <OwnerTab /> : t === 'field' ? <FieldTab /> : t === 'npc' ? <NpcTab /> : <InvTab />}
      </div>
    </Frame>
  );
}

/* ---------- 등록 승인 ---------- */

function ApplyTab() {
  const { backend, run, community } = useApp();
  const list = useLive(() => backend.listApplications(), ['characters'], []);
  const fs = enabledFields(community.profileFields);
  return (
    <>
      <div className="listhead">승인하면 캐릭터 목록에 올라가고 글을 쓸 수 있게 됩니다</div>
      {list.data === null ? (
        list.error ? <Empty title="불러오지 못했습니다">{list.error}</Empty> : <Empty>불러오는 중…</Empty>
      ) : list.data.length === 0 ? (
        <p className="nores">기다리는 신청이 없습니다</p>
      ) : (
        list.data.map(({ character: a, ownerNickname }) => (
          <div className="acard" key={a.id}>
            <Av char={a} />
            <div>
              <div className="phd">
                <b className="who">{a.name}</b>
                <span className="time">
                  오너 {ownerNickname} · {when(a.updatedAt)} 신청
                </span>
              </div>
              <p className="ameta">
                {[
                  community.profileShow.aff ? a.aff : '',
                  ...fs.map((f) => {
                    const p = factParts(fieldValue(a, f.key), f.unit);
                    return `${f.label} ${p.value}${p.unit}`;
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {a.keys.length ? (
                <p className="ameta">
                  <b>{a.keys.join(' / ')}</b>
                </p>
              ) : null}
              {a.quote ? <p className="ameta">“{a.quote}”</p> : null}
              <div className="mini">
                <button className="btn" onClick={() => run(() => backend.approveApplication(a.id), { ok: `${a.name} 승인 — 캐릭터 목록에 올라갔습니다`, bump: ['characters'] })}>
                  승인
                </button>
                <button className="btn ghost" onClick={() => run(() => backend.rejectApplication(a.id), { ok: `${a.name} 신청을 돌려보냈습니다`, bump: ['characters'] })}>
                  돌려보내기
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  );
}

/* ---------- 오너 · 가입 코드 · 커뮤 정보 ---------- */

function codeState(c: InviteCode): string {
  if (c.revoked) return '폐기됨';
  const exp = c.expiresAt ? `${dateTime(c.expiresAt).replace(/ 오[전후].*$/, '')}까지` : '기한 없음';
  const expired = c.expiresAt && Date.parse(c.expiresAt) < Date.now();
  const full = c.usedCount >= c.maxUses;
  return `${c.usedCount} / ${c.maxUses}명 사용 · ${expired ? '만료됨' : exp}${full ? ' · 다 씀' : ''}`;
}

function OwnerTab() {
  const { backend, run, g, isOwner, me, community, confirm, toast } = useApp();
  const codes = useLive(() => backend.listInviteCodes(), ['invites'], []);
  const [maxUses, setMaxUses] = useState(1);
  const [exp, setExp] = useState('');
  const [info, setInfo] = useState({ name: community.name, subtitle: community.subtitle, sceneText: community.sceneText });
  useEffect(() => setInfo({ name: community.name, subtitle: community.subtitle, sceneText: community.sceneText }), [community.name, community.subtitle, community.sceneText]);
  const dirty = info.name !== community.name || info.subtitle !== community.subtitle || info.sceneText !== community.sceneText;

  const issue = () =>
    run(
      () =>
        backend.createInviteCode({
          maxUses: Math.max(1, Math.min(999, Math.floor(maxUses) || 1)),
          expiresAt: exp ? new Date(`${exp}T23:59:59`).toISOString() : null,
        }),
      { ok: '코드를 발급했습니다', bump: ['invites'] },
    );
  const pcOf = (uid: string) => g.chars.find((c) => c.ownerUserId === uid && c.kind === 'pc' && c.status === 'approved');

  return (
    <div className="form">
      <div className="sh">가입 코드</div>
      <div className="srows">
        {codes.data === null ? (
          <p className="nores">{codes.error ?? '불러오는 중…'}</p>
        ) : codes.data.length === 0 ? (
          <p className="nores">아직 발급한 코드가 없습니다</p>
        ) : (
          codes.data.map((c) => (
            <div className="srow" key={c.id}>
              <span>
                <b className="mono" style={c.revoked ? { color: 'var(--mute)', textDecoration: 'line-through' } : undefined}>
                  {c.code}
                </b>
                <small>{codeState(c)}</small>
              </span>
              {!c.revoked ? (
                <>
                  <button
                    className="tool"
                    onClick={async () => toast((await copyText(c.code)) ? `${c.code} 복사했습니다` : '복사하지 못했습니다. 직접 골라 복사해 주세요.')}
                    aria-label="복사"
                  >
                    <Icon n="copy" />
                    복사
                  </button>
                  <button
                    className="btn ghost"
                    onClick={() =>
                      confirm({
                        title: '가입 코드 폐기',
                        text: `${c.code} 코드로는 더 이상 가입할 수 없게 됩니다.`,
                        ok: '폐기',
                        danger: true,
                        onOk: () => run(() => backend.revokeInviteCode(c.id), { ok: '코드를 폐기했습니다', bump: ['invites'] }),
                      })
                    }
                  >
                    폐기
                  </button>
                </>
              ) : null}
            </div>
          ))
        )}
      </div>
      <div className="inline-form">
        <div className="row2">
          <label>
            사용 한도(명)
            <input className="in" type="number" min={1} max={999} value={maxUses} onChange={(e) => setMaxUses(+e.target.value)} />
          </label>
          <label>
            만료일<small style={{ fontWeight: 400, color: 'var(--mute)', marginLeft: 6 }}>비우면 기한 없음</small>
            <input className="in" type="date" value={exp} onChange={(e) => setExp(e.target.value)} />
          </label>
          <button className="btn" style={{ margin: 0 }} onClick={issue}>
            <Icon n="plus" />
            코드 발급
          </button>
        </div>
      </div>

      <div className="sh">오너</div>
      <div className="srows">
        {g.owners.map((o) => {
          const c = pcOf(o.id);
          return (
            <div className="srow" key={o.id}>
              <Av char={c} gm={isStaffRole(o.role) && !c} />
              <span>
                <b>
                  {o.nickname}
                  {c ? ` · ${c.name}` : ''}
                  {o.id === me.id ? ' (나)' : ''}
                </b>
                <small>
                  {o.role === 'owner' ? '대표 운영자' : o.role === 'admin' ? '운영자' : '플레이어'} · @{o.username}
                </small>
              </span>
              {o.role !== 'owner' ? (
                <button
                  className="btn ghost"
                  disabled={!isOwner}
                  title={isOwner ? undefined : '대표 운영자만 바꿀 수 있습니다'}
                  onClick={() =>
                    confirm({
                      title: o.role === 'admin' ? '운영자 해제' : '운영자로 지정',
                      text:
                        o.role === 'admin'
                          ? `${o.nickname} 님을 플레이어로 되돌립니다.`
                          : `${o.nickname} 님이 운영실, 둘만 보기 대화, 조사 기록·가방을 볼 수 있게 됩니다.`,
                      ok: o.role === 'admin' ? '해제' : '지정',
                      onOk: () => run(() => backend.setOwnerRole(o.id, o.role === 'admin' ? 'player' : 'admin'), { ok: '역할을 바꿨습니다', bump: ['profiles'] }),
                    })
                  }
                >
                  {o.role === 'admin' ? '운영자 해제' : '운영자로'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {!isOwner ? <p className="note">운영자 지정 · 해제와 아카이브 전환은 대표 운영자만 할 수 있습니다.</p> : null}

      <div className="sh">커뮤 정보</div>
      <div className="srows">
        <div className="srow wrapm">
          <span>
            <b>커뮤 이름</b>
            <small>로고가 없을 때 글자로 보입니다</small>
          </span>
          <input className="in w" maxLength={40} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} />
        </div>
        <div className="srow wrapm">
          <span>
            <b>부제</b>
            <small>로그인 화면에 보입니다</small>
          </span>
          <input className="in w" maxLength={80} value={info.subtitle} onChange={(e) => setInfo({ ...info, subtitle: e.target.value })} />
        </div>
        <div className="srow wrapm">
          <span>
            <b>지금 장면</b>
            <small>타임라인 탭 오른쪽에 보이는 문구</small>
          </span>
          <input className="in w" maxLength={80} value={info.sceneText} placeholder="예) 제3장 · 해가 진 뒤의 교실" onChange={(e) => setInfo({ ...info, sceneText: e.target.value })} />
        </div>
      </div>
      <div className="mini">
        <button className="btn" disabled={!dirty || !info.name.trim()} onClick={() => run(() => backend.updateCommunity({ name: info.name.trim(), subtitle: info.subtitle, sceneText: info.sceneText }), { ok: '커뮤 정보를 저장했습니다', bump: ['community'] })}>
          저장
        </button>
        {dirty ? (
          <button className="btn ghost" onClick={() => setInfo({ name: community.name, subtitle: community.subtitle, sceneText: community.sceneText })}>
            되돌리기
          </button>
        ) : null}
      </div>

      <div className="sh">커뮤 상태</div>
      <div className="srows">
        <div className="srow">
          <span>
            <b>아카이브로 전환</b>
            <small>{community.archived ? '지금 아카이브 상태입니다 · 읽기만 됩니다' : '모든 글쓰기와 조사를 멈추고 읽기만 되게 합니다'}</small>
          </span>
          <Tog
            on={community.archived}
            disabled={!isOwner}
            label="아카이브"
            onClick={() =>
              confirm({
                title: community.archived ? '아카이브 풀기' : '아카이브로 전환',
                text: community.archived ? '다시 글쓰기와 조사를 할 수 있게 됩니다.' : '플레이어는 더 이상 글 · 답글 · 오너 대화 · 조사를 쓸 수 없고 읽기만 할 수 있습니다. 언제든 다시 풀 수 있습니다.',
                ok: community.archived ? '풀기' : '전환',
                danger: !community.archived,
                onOk: () => run(() => backend.updateCommunity({ archived: !community.archived }), { ok: community.archived ? '아카이브를 풀었습니다' : '아카이브로 전환했습니다', bump: ['community'] }),
              })
            }
          />
        </div>
      </div>
    </div>
  );
}

/* ---------- 프로필 항목 ---------- */

const SAMPLE: Pick<Character, 'name' | 'aff' | 'age' | 'sex' | 'height' | 'customValues' | 'keys' | 'quote' | 'image' | 'kind'> = {
  name: '예시 캐릭터',
  aff: '소속',
  age: '17',
  sex: '여',
  height: '162',
  customValues: {},
  keys: ['키워드', '예시'],
  quote: '한마디가 여기에 보입니다.',
  image: null,
  kind: 'pc',
};

function FieldTab() {
  const { community, backend, run, g } = useApp();
  const [fields, setFields] = useState<ProfileField[]>(() => [...community.profileFields].sort((a, b) => a.order - b.order));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(fields);
  const sample = g.chars.find((c) => c.kind === 'pc' && c.status === 'approved') ?? SAMPLE;
  useEffect(() => {
    if (!timer.current) setFields([...community.profileFields].sort((a, b) => a.order - b.order));
  }, [community.profileFields]);
  const persist = (next: ProfileField[], delay = 0) => {
    latest.current = next;
    setFields(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void run(() => backend.updateCommunity({ profileFields: latest.current.map((f, i) => ({ ...f, order: i })) }), { bump: ['community'] });
    }, delay);
  };
  const patch = (i: number, p: Partial<ProfileField>, delay = 0) => persist(fields.map((f, j) => (j === i ? { ...f, ...p } : f)), delay);
  const showT = (k: keyof Community['profileShow']) =>
    run(() => backend.updateCommunity({ profileShow: { [k]: !community.profileShow[k] } }), { bump: ['community'] });
  return (
    <div className="form">
      <div className="fprev">
        <ProfileCard char={sample} label="미리보기" fields={fields} />
      </div>
      <p className="note">카드에 보일 항목입니다. 이름과 단위를 바꾸거나 끌 수 있고, 새로 넣은 항목은 캐릭터 등록 화면에도 입력칸이 생깁니다. 바꾸면 바로 저장됩니다.</p>
      <div className="sh">정보 줄</div>
      <div className="srows">
        {fields.map((f, i) => (
          <div className="srow" key={f.key}>
            <span className="frow">
              <input className="in" maxLength={6} value={f.label} aria-label="항목 이름" onChange={(e) => patch(i, { label: e.target.value }, 600)} />
              <input className="in u" maxLength={4} value={f.unit} placeholder="단위" aria-label="단위" onChange={(e) => patch(i, { unit: e.target.value }, 600)} />
            </span>
            {f.custom ? (
              <button className="tool" onClick={() => persist(fields.filter((_, j) => j !== i))}>
                지우기
              </button>
            ) : null}
            <Tog on={f.enabled} label={`${f.label} 보이기`} onClick={() => patch(i, { enabled: !f.enabled })} />
          </div>
        ))}
      </div>
      <div className="mini">
        <button
          className="btn ghost"
          disabled={fields.length >= 9}
          onClick={() => persist([...fields, { key: `c_${Math.random().toString(36).slice(2, 8)}`, label: '새 항목', unit: '', enabled: true, custom: true, order: fields.length }])}
        >
          <Icon n="plus" />
          항목 추가
        </button>
      </div>
      <div className="sh">그 밖의 줄</div>
      <div className="srows">
        {(
          [
            ['aff', '소속'],
            ['keys', '성격 키워드'],
            ['quote', '한마디'],
          ] as const
        ).map(([k, l]) => (
          <div className="srow" key={k}>
            <span>
              <b>{l}</b>
            </span>
            <Tog on={community.profileShow[k]} label={l} onClick={() => showT(k)} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- NPC ---------- */

function NpcTab() {
  const { g, go, confirm, run, backend } = useApp();
  const npcs = g.chars.filter((c) => c.kind === 'npc');
  return (
    <div className="form">
      <div className="srows">
        {npcs.length === 0 ? <p className="nores">아직 NPC가 없습니다</p> : null}
        {npcs.map((c) => (
          <div className="srow" key={c.id}>
            <Av char={c} />
            <span>
              <b>{c.name || '이름 없음'}</b>
              <small>{[c.aff, c.quote].filter(Boolean).join(' · ')}</small>
            </span>
            <button className="btn ghost" onClick={() => go({ screen: 'reg', reg: { kind: 'npc-edit', charId: c.id }, regBack: 'admin' })}>
              수정
            </button>
            <button
              className="tool"
              aria-label="삭제"
              onClick={() =>
                confirm({
                  title: 'NPC 지우기',
                  text: `${c.name}을(를) 지웁니다. 이미 올린 대사는 이름 없이 남을 수 있습니다.`,
                  ok: '지우기',
                  danger: true,
                  onOk: () => run(() => backend.deleteNpc(c.id), { ok: 'NPC를 지웠습니다', bump: ['characters'] }),
                })
              }
            >
              <Icon n="trash" />
            </button>
          </div>
        ))}
      </div>
      <div className="mini">
        <button className="btn" onClick={() => go({ screen: 'reg', reg: { kind: 'npc-new' }, regBack: 'admin' })}>
          <Icon n="plus" />
          NPC 추가
        </button>
      </div>
      <p className="note">글을 쓸 때 ‘NPC 대사’를 고르고 옆 목록에서 말할 NPC를 고릅니다.</p>
    </div>
  );
}

/* ---------- 조사 ---------- */

function InvTab() {
  const { backend, openModal, go, run, confirm } = useApp();
  const to = useGo();
  const list = useLive(() => backend.listInvestigations(), ['investigations', 'tick'], []);
  const label = (s: InvestigationSummary) => (s.effectivePhase === 'live' ? '진행 중' : s.effectivePhase === 'scheduled' ? '예약' : '끝남');
  return (
    <>
      <div className="sess">
        <div className="mini" style={{ margin: 0 }}>
          <button className="btn" onClick={() => openModal({ kind: 'sched' })}>
            <Icon n="plus" />
            조사 열기
          </button>
          <button className="btn ghost" onClick={() => to('map')}>
            평면도 제작
          </button>
        </div>
      </div>
      {list.data === null ? (
        <Empty>{list.error ?? '불러오는 중…'}</Empty>
      ) : list.data.length === 0 ? (
        <Empty title="아직 연 조사가 없습니다">평면도를 만들어 확정한 뒤 ‘조사 열기’로 시작합니다.</Empty>
      ) : (
        list.data.map((s) => (
          <div className="sess" key={s.session.id}>
            <div className="phd">
              <b className="who">{s.session.name}</b>
              <span className={`tag ${s.effectivePhase === 'live' ? 'inv' : ''}`}>{label(s)}</span>
            </div>
            <p className="ameta">
              {range(s.session.startsAt, s.session.endsAt)} · 행동권 {s.session.defaultAp} · {s.mapName || '평면도 없음'} · {s.session.participantCharIds.length}명
              {s.session.lockTimeline ? ' · 타임라인 제한' : ''}
            </p>
            {s.effectivePhase === 'live' ? (
              <LiveControl s={s} />
            ) : s.effectivePhase === 'scheduled' ? (
              <div className="mini">
                <button className="btn ghost" onClick={() => openModal({ kind: 'sched', session: s.session })}>
                  바꾸기
                </button>
                <button
                  className="btn ghost"
                  onClick={() =>
                    run(() => backend.updateInvestigation(s.session.id, { phase: 'live', startsAt: new Date().toISOString() }), { ok: '조사를 시작했습니다', bump: ['investigations'] })
                  }
                >
                  지금 시작
                </button>
                <button
                  className="btn ghost danger"
                  onClick={() =>
                    confirm({
                      title: '예약 취소',
                      text: `‘${s.session.name}’ 예약을 지웁니다.`,
                      ok: '예약 취소',
                      danger: true,
                      onOk: () => run(() => backend.deleteInvestigation(s.session.id), { ok: '예약을 취소했습니다', bump: ['investigations'] }),
                    })
                  }
                >
                  예약 취소
                </button>
              </div>
            ) : (
              <div className="mini">
                <button className="btn ghost" onClick={() => go({ screen: 'inv', invId: s.session.id, other: null, auto: false })}>
                  기록 · 가방 보기
                </button>
                <button className="btn ghost" onClick={() => openModal({ kind: 'save', scope: 'inv', id: s.session.id })}>
                  기록 저장
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </>
  );
}

function LiveControl({ s }: { s: InvestigationSummary }) {
  const { backend, run, charMap, confirm, go, openModal } = useApp();
  const id = s.session.id;
  const det = useLive(() => backend.getInvestigation(id), ['investigations', 'characters'], [id]);
  const [to, setTo] = useState<string>('all');
  const [tx, setTx] = useState('');
  const d = det.data;
  const roomName = (rid: string | null) => d?.map.floors.flatMap((f) => f.rooms).find((r) => r.id === rid)?.name ?? '—';
  const left = remaining(s.session.endsAt);
  const send = async () => {
    if (!tx.trim()) return;
    const r = await run(() => backend.sendInvestigationNarration(id, tx.trim(), to === 'all' ? null : to), {
      ok: `${to === 'all' ? '모두' : charMap.get(to)?.name ?? ''}에게 지문을 전달했습니다`,
      bump: ['investigations'],
    });
    if (r) setTx('');
  };
  return (
    <>
      <div className="plist">
        {!d ? (
          <p className="nores">{det.error ?? '불러오는 중…'}</p>
        ) : d.states.length === 0 ? (
          <p className="nores">참여자가 없습니다</p>
        ) : (
          d.states.map((st) => {
            const c = charMap.get(st.charId);
            return (
              <div className="prow" key={st.charId}>
                <Av char={c} />
                <span>
                  <b>{c?.name ?? '?'}</b>
                  <small>
                    {roomName(st.roomId)} · 가방: {st.bag.map((b) => b.name).join(', ') || '없음'}
                  </small>
                </span>
                <span className="step">
                  행동권
                  <button disabled={st.ap <= 0} onClick={() => run(() => backend.adjustParticipantAp(id, st.charId, -1), { bump: ['investigations'] })} aria-label="행동권 빼기">
                    −
                  </button>
                  <b>{st.ap}</b>
                  <button disabled={st.ap >= 9} onClick={() => run(() => backend.adjustParticipantAp(id, st.charId, 1), { bump: ['investigations'] })} aria-label="행동권 더하기">
                    +
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>
      <div className="livebox">
        <div className="mini">
          {[['all', '모두에게'] as const, ...(d?.states ?? []).map((st) => [st.charId, charMap.get(st.charId)?.name ?? '?'] as const)].map(([k, l]) => (
            <button key={k} className={`pickb ${to === k ? 'on' : ''}`} onClick={() => setTo(k)}>
              {l}
            </button>
          ))}
        </div>
        <textarea className="in livetx" rows={2} placeholder="조사하는 사람에게 바로 보내는 지문" value={tx} onChange={(e) => setTx(e.target.value)} />
        <div className="mini">
          <button className="btn" disabled={!tx.trim()} onClick={send}>
            지문 전달
          </button>
          <button className="btn ghost" onClick={() => go({ screen: 'inv', invId: id, other: null, auto: false })}>
            조사 화면 보기
          </button>
          <button className="btn ghost" onClick={() => openModal({ kind: 'save', scope: 'inv', id })}>
            기록 저장
          </button>
          <button
            className="btn ghost danger"
            onClick={() =>
              confirm({
                title: '모두의 조사 끝내기',
                text: `‘${s.session.name}’을(를) 지금 끝냅니다. 기록과 가방은 남습니다.`,
                ok: '끝내기',
                danger: true,
                onOk: () => run(() => backend.endInvestigation(id), { ok: '조사를 끝냈습니다. 기록은 남아 있습니다.', bump: ['investigations'] }),
              })
            }
          >
            모두의 조사 끝내기
          </button>
        </div>
        <div className="srow" style={{ minHeight: 0, borderBottom: 0, padding: 0 }}>
          <span>
            <b>조사 중 타임라인 제한</b>
            <small>{s.session.lockTimeline ? '참여자는 조사가 끝날 때까지 타임라인에 글을 쓸 수 없습니다' : '참여자도 타임라인에 글을 쓸 수 있습니다'}</small>
          </span>
          <Tog
            on={s.session.lockTimeline}
            label="타임라인 제한"
            onClick={() => run(() => backend.updateInvestigation(id, { lockTimeline: !s.session.lockTimeline }), { ok: s.session.lockTimeline ? '타임라인 제한을 풀었습니다' : '타임라인을 제한했습니다', bump: ['investigations'] })}
          />
        </div>
        {left ? <p className="note">남은 시간 {left}</p> : null}
      </div>
    </>
  );
}
