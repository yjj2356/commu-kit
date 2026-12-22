import { useState, type FormEvent } from 'react';
import type { CommuBackend } from '../../api/backend';
import { LIMITS } from '../../api/rules';
import type { Community, SessionInfo } from '../../types';
import { errorMessage } from '../format';

const DEMO_PASSWORD = 'demo1234';

export function LoginScreen({
  backend,
  community,
  hasOwner,
  onSession,
}: {
  backend: CommuBackend;
  community: Community | null;
  hasOwner: boolean;
  onSession: (s: SessionInfo) => void;
}) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [commName, setCommName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const boot = !hasOwner;
  const up = mode === 'up';
  const name = community?.name || '자캐커뮤 키트';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    if ((boot || up) && password.length < LIMITS.passwordMin) return setErr(`비밀번호는 ${LIMITS.passwordMin}자 이상이어야 합니다.`);
    if ((boot || up) && !nickname.trim()) return setErr('오너 별명을 적어 주세요.');
    if (boot && !commName.trim()) return setErr('커뮤 이름을 적어 주세요.');
    if (up && !code.trim()) return setErr('운영자에게 받은 가입 코드를 적어 주세요.');
    setBusy(true);
    try {
      const s = boot
        ? await backend.bootstrapOwner({ username, password, nickname: nickname.trim(), communityName: commName.trim() })
        : up
          ? await backend.register({ code, username, password, nickname: nickname.trim() })
          : await backend.login(username, password);
      onSession(s);
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  const fill = (u: string) => {
    setMode('in');
    setUsername(u);
    setPassword(DEMO_PASSWORD);
    setErr(null);
  };

  return (
    <div className="login">
      <form className="box lbox" onSubmit={submit}>
        <div className="logo">{community?.theme.logoUrl && !boot ? <img src={community.theme.logoUrl} alt={name} /> : name.toUpperCase()}</div>
        {boot ? (
          <>
            <h4>초기 설정 — 대표 운영자 만들기</h4>
            <p>처음 한 번만 보이는 화면입니다. 여기서 만든 계정이 커뮤의 대표 운영자가 됩니다.</p>
            <div className="fld">
              <label>커뮤 이름</label>
              <input className="in" maxLength={40} value={commName} onChange={(e) => setCommName(e.target.value)} placeholder="예) Blue Hour" />
            </div>
          </>
        ) : (
          <>
            {community?.subtitle ? <p>{community.subtitle}</p> : null}
            <div className="seg">
              <button type="button" className={up ? '' : 'on'} onClick={() => { setMode('in'); setErr(null); }}>
                로그인
              </button>
              <button type="button" className={up ? 'on' : ''} onClick={() => { setMode('up'); setErr(null); }}>
                가입
              </button>
            </div>
          </>
        )}
        {up && !boot ? (
          <div className="fld">
            <label>
              가입 코드<small>운영자에게 받은 코드</small>
            </label>
            <input className="in mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="예) BLUE-7F3K" autoCapitalize="characters" />
          </div>
        ) : null}
        <div className="fld">
          <label>
            아이디{boot || up ? <small>영문 소문자 · 숫자 · _ 3~20자</small> : null}
          </label>
          <input className="in" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="off" spellCheck={false} />
        </div>
        <div className="fld">
          <label>
            비밀번호{boot || up ? <small>8자 이상</small> : null}
          </label>
          <input className="in" type="password" autoComplete={boot || up ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {boot || up ? (
          <div className="fld">
            <label>
              오너 별명<small>오너 대화에서 쓰는 이름 · 최대 10자</small>
            </label>
            <input className="in" maxLength={LIMITS.nickname} value={nickname} onChange={(e) => setNickname(e.target.value)} />
          </div>
        ) : null}
        {err ? (
          <p className="err" role="alert">
            {err}
          </p>
        ) : null}
        <button className="btn" type="submit" disabled={busy || !username.trim() || !password}>
          {busy ? '잠시만요…' : boot ? '대표 운영자 만들기' : up ? '가입하고 캐릭터 만들기' : '로그인'}
        </button>
        <small>
          {boot
            ? '대표 운영자는 운영진을 지정하고, 가입 코드를 발급해 오너를 받습니다.'
            : up
              ? '운영자는 둘만 보기 대화와 조사 기록 · 가방을 볼 수 있습니다.'
              : '비밀번호를 잊었다면 운영자에게 알려 주세요.'}
        </small>
        {backend.mode === 'demo' && !boot ? (
          <div className="demohint">
            로컬 데모 모드 · 운영자 <b>gm</b> / 플레이어 <b>seoha</b> (비밀번호 {DEMO_PASSWORD})
            <div className="mini">
              <button type="button" className="btn ghost" onClick={() => fill('gm')}>
                운영자로 채우기
              </button>
              <button type="button" className="btn ghost" onClick={() => fill('seoha')}>
                플레이어로 채우기
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
