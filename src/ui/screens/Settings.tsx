import { useEffect, useState } from 'react';
import { LIMITS } from '../../api/rules';
import type { DemoBackend } from '../../api/demoAdapter';
import type { Prefs } from '../../types';
import { useApp } from '../store';
import { Tog } from '../components/common';
import { Back, Frame, useGo } from '../components/layout';

export function SettingsScreen() {
  const { me, staff, isOwner, backend, run, openModal, go, session, setSession, confirm, refreshSession, toast } = useApp();
  const to = useGo();
  const [nick, setNick] = useState(me.nickname);
  useEffect(() => setNick(me.nickname), [me.nickname]);
  const P = me.prefs;
  const pcs = session.characters.filter((c) => c.kind === 'pc');
  const mine = pcs[pcs.length - 1];

  const tg = (k: keyof Prefs, b: string, s?: string) => (
    <div className="srow">
      <span>
        <b>{b}</b>
        {s ? <small>{s}</small> : null}
      </span>
      <Tog
        on={P[k]}
        label={b}
        onClick={async () => {
          if (k === 'push' && !P.push && typeof Notification !== 'undefined' && Notification.permission === 'default') {
            try {
              await Notification.requestPermission();
            } catch {
              /* 무시 */
            }
          }
          const r = await run(() => backend.updatePrefs({ [k]: !P[k] }), { bump: ['profiles'] });
          if (r) await refreshSession();
        }}
      />
    </div>
  );
  const bt = (b: string, s: string, label: string, fn: () => void, danger?: boolean, disabled?: boolean) => (
    <div className="srow">
      <span>
        <b className={danger ? 'danger' : ''}>{b}</b>
        {s ? <small>{s}</small> : null}
      </span>
      <button className={`btn ghost ${danger ? 'danger' : ''}`} onClick={fn} disabled={disabled}>
        {label}
      </button>
    </div>
  );

  const saveNick = async () => {
    const v = nick.trim();
    if (!v || v === me.nickname) return;
    const r = await run(() => backend.updateNickname(v), { ok: '오너 별명을 바꿨습니다', bump: ['profiles'] });
    if (r) await refreshSession();
    else setNick(me.nickname);
  };

  const logout = async () => {
    await run(() => backend.logout());
    setSession(null);
  };
  const withdraw = () =>
    confirm({
      title: '탈퇴',
      text: '계정과 내 캐릭터를 지웁니다. 지운 계정은 되돌릴 수 없습니다. 이미 쓴 글은 작성자 정보 없이 남거나 함께 지워질 수 있습니다.',
      ok: '탈퇴',
      danger: true,
      onOk: async () => {
        const ok = await run(() => backend.withdrawAccount().then(() => true));
        if (ok) {
          toast('탈퇴했습니다');
          setSession(null);
        }
      },
    });
  const resetDemo = () =>
    confirm({
      title: '데모 초기화',
      text: '이 브라우저에 저장된 데모 데이터를 모두 지우고 Blue Hour 예시로 되돌립니다. 로그아웃됩니다.',
      ok: '초기화',
      danger: true,
      onOk: async () => {
        const ok = await run(() => (backend as DemoBackend).reset().then(() => true));
        if (ok) setSession(null);
      },
    });

  return (
    <Frame>
      <Back title="설정" onBack={() => to('main')} />
      <div className="scroll">
        <div className="form">
          <div className="sh">계정</div>
          <div className="srows">
            <div className="srow">
              <span>
                <b>아이디</b>
              </span>
              <span className="val">{me.username}</span>
            </div>
            <div className="srow">
              <span>
                <b>오너 별명</b>
                <small>오너 대화에서 쓰는 이름 · 최대 10자</small>
              </span>
              <input
                className="in"
                maxLength={LIMITS.nickname}
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                onBlur={saveNick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
            </div>
            {bt('비밀번호', '8자 이상', '바꾸기', () => openModal({ kind: 'password' }))}
          </div>
          {staff ? (
            <>
              <div className="sh">운영</div>
              <div className="srows">
                {bt('커뮤 꾸미기', '로고 · 배경 · 박스 · 글자 색', '열기', () => openModal({ kind: 'skin' }))}
                {bt('운영실', '등록 승인 · 오너 · 프로필 항목 · NPC · 조사', '열기', () => to('admin', { atab: 'apply' }))}
                {bt('가입 코드', '새 오너를 받을 때 나눠 주는 코드', '관리', () => to('admin', { atab: 'owner' }))}
                {bt('평면도 제작', '조사에 쓸 층 · 방 · 조사 대상', '열기', () => to('map'))}
              </div>
            </>
          ) : (
            <>
              <div className="sh">캐릭터</div>
              <div className="srows">
                {mine
                  ? bt('프로필', mine.status === 'pending' ? '승인 대기 중 · 고칠 수 있습니다' : mine.status === 'rejected' ? '돌려보내짐 · 고쳐서 다시 신청' : '이름 · 그림 · 키워드 · 한마디', '수정', () =>
                      go({ screen: 'reg', reg: { kind: 'pc-edit', charId: mine.id }, regBack: 'set' }),
                    )
                  : bt('캐릭터', '아직 등록한 캐릭터가 없습니다', '등록', () => go({ screen: 'reg', reg: { kind: 'pc-new' }, regBack: 'set' }))}
              </div>
            </>
          )}
          <div className="sh">알림</div>
          <div className="srows">
            {tg('reply', '내 글에 달린 답글')}
            {tg('tag', '나를 부른 글', '@이름으로 불렸을 때')}
            {tg('dm', '오너 메시지')}
            {tg('inv', '조사 초대 · 시작')}
            {tg('push', '브라우저 푸시 알림', '창을 닫아 두어도 알림을 받습니다 (브라우저 허용 필요)')}
          </div>
          <div className="sh">화면</div>
          <div className="srows">{tg('fold', '긴 글 접어서 보기', '280자가 넘으면 접고 ‘더 보기’로 폅니다')}</div>
          <div className="sh">기록</div>
          <div className="srows">
            {bt(staff ? '전체 기록 저장' : '내 기록 저장', staff ? '비공개 대화까지 전부 파일 하나로' : '내가 낀 대화 전부를 파일 하나로', '저장', () => openModal({ kind: 'save', scope: 'all' }))}
          </div>
          <div className="sh">그 밖에</div>
          <div className="srows">
            {bt('로그아웃', '', '로그아웃', logout)}
            {bt('탈퇴', isOwner ? '대표 운영자는 탈퇴할 수 없습니다' : '계정과 캐릭터를 지웁니다', '탈퇴', withdraw, true, isOwner)}
            {backend.mode === 'demo' ? bt('데모 초기화', '로컬 데모 데이터를 처음 상태로 되돌립니다', '초기화', resetDemo, true) : null}
          </div>
          <p className="note">운영자는 둘만 보기 대화와 조사 기록 · 가방을 볼 수 있습니다. 개인 메모는 운영자도 볼 수 없습니다.</p>
        </div>
      </div>
    </Frame>
  );
}
