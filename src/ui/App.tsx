import { useEffect, useState, type CSSProperties } from 'react';
import { getBackend, type CommuBackend } from '../api/backend';
import type { Community, SessionInfo, ThemeSettings } from '../types';
import { errorMessage, themeVars } from './format';
import { AppProvider, useApp } from './store';
import { MobileNav } from './components/layout';
import { ModalHost } from './components/modals';
import { MainScreen } from './screens/Main';
import { RegScreen } from './screens/Reg';
import { DmScreen } from './screens/Dm';
import { NoticeScreen } from './screens/Notice';
import { InvScreen, InvsScreen } from './screens/Inv';
import { AdminScreen } from './screens/Admin';
import { MapEditorScreen } from './screens/MapEditor';
import { SettingsScreen } from './screens/Settings';
import { LoginScreen } from './screens/Login';

export function rootStyle(theme: ThemeSettings | null | undefined): CSSProperties {
  if (!theme) return {};
  return { ...(themeVars(theme) as CSSProperties), backgroundImage: theme.bgUrl ? `url("${theme.bgUrl.replace(/"/g, '%22')}")` : 'none' };
}

/** injected: 테스트에서 쓸 백엔드 (없으면 환경변수로 고른 백엔드) */
export function App({ backend: injected }: { backend?: CommuBackend } = {}) {
  const [backend, setBackend] = useState<CommuBackend | null>(null);
  const [session, setSession] = useState<SessionInfo | null | undefined>(undefined);
  const [hasOwner, setHasOwner] = useState(true);
  const [community, setCommunity] = useState<Community | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (injected ? Promise.resolve(injected) : getBackend())
      .then(async (b) => {
        const [s, owner, c] = await Promise.all([b.getSession(), b.hasAnyOwner(), b.getCommunity().catch(() => null)]);
        if (!alive) return;
        setBackend(b);
        setHasOwner(owner);
        setCommunity(c);
        setSession(s);
      })
      .catch((e: unknown) => alive && setFatal(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [injected]);

  // 로그아웃 상태에서도 로고·색을 맞추고, 다른 탭의 변화를 따라간다
  useEffect(() => {
    if (!backend || session) return;
    const refresh = () => {
      backend.hasAnyOwner().then(setHasOwner).catch(() => {});
      backend.getCommunity().then(setCommunity).catch(() => {});
    };
    refresh();
    return backend.subscribe(refresh);
  }, [backend, session]);

  useEffect(() => {
    if (community?.name) document.title = community.name;
  }, [community?.name]);

  if (fatal) {
    return (
      <div className="bw">
        <div className="boot">
          <p>
            서버에 연결하지 못했습니다. {fatal}
            <br />
            연결 열쇠(Vercel 환경변수 또는 config.js 의 Supabase 주소·키)와 SETUP.md 를 확인해 주세요.
          </p>
        </div>
      </div>
    );
  }
  if (!backend || session === undefined) {
    return (
      <div className="bw">
        <div className="boot">불러오는 중…</div>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="bw" style={rootStyle(community?.theme)}>
        <LoginScreen
          backend={backend}
          community={community}
          hasOwner={hasOwner}
          onSession={(s) => {
            setHasOwner(true);
            setSession(s);
          }}
        />
      </div>
    );
  }
  return (
    <AppProvider
      key={session.user.id}
      backend={backend}
      session={session}
      setSession={(s) => {
        setSession(s);
        if (!s) backend.getCommunity().then(setCommunity).catch(() => {});
      }}
    >
      <Shell />
    </AppProvider>
  );
}

function Shell() {
  const { nav, community, previewTheme, mob, toastMsg, g } = useApp();
  useEffect(() => {
    if (community.name) document.title = community.name;
  }, [community.name]);
  const deep = nav.thread || nav.screen !== 'main';
  const cls = `bw${mob ? ` m mv-${nav.mv}` : ''}${deep ? ' deep' : ''}`;
  let screen;
  switch (nav.screen) {
    case 'reg':
      screen = nav.reg ? <RegScreen key={JSON.stringify(nav.reg)} target={nav.reg} /> : <MainScreen />;
      break;
    case 'set':
      screen = <SettingsScreen />;
      break;
    case 'dm':
      screen = <DmScreen />;
      break;
    case 'notice':
      screen = <NoticeScreen />;
      break;
    case 'invs':
      screen = <InvsScreen />;
      break;
    case 'inv':
      screen = nav.invId ? <InvScreen key={nav.invId} id={nav.invId} /> : <InvsScreen />;
      break;
    case 'admin':
      screen = <AdminScreen />;
      break;
    case 'map':
      screen = <MapEditorScreen />;
      break;
    default:
      screen = <MainScreen />;
  }
  return (
    <div className={cls} style={rootStyle(previewTheme ?? (g.community ? community.theme : null))}>
      <div className="wrap">{screen}</div>
      <MobileNav />
      <ModalHost />
      {toastMsg ? (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
}
