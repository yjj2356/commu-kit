/**
 * 화면 전체가 나눠 쓰는 상태: 백엔드, 로그인 정보, 커뮤 설정, 캐릭터·오너 목록,
 * 화면 이동(nav), 모달, 토스트, 실시간 변경 버전.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CommuBackend } from '../api/backend';
import { isStaffRole } from '../api/rules';
import type {
  Character,
  CommuEventKind,
  Community,
  DmRoomSummary,
  InvestigationSession,
  Memo,
  PostLink,
  Profile,
  RecordScope,
  SessionInfo,
  ThreadSummary,
  TimelineBlockReason,
} from '../types';
import { errorMessage } from './format';

export type Screen = 'main' | 'reg' | 'set' | 'dm' | 'notice' | 'invs' | 'inv' | 'admin' | 'map';
export type AdminTab = 'apply' | 'owner' | 'field' | 'npc' | 'inv';
export type BumpKind = CommuEventKind | 'reads';
export type MobileView = 'feed' | 'roster' | 'me';

export type RegTarget =
  | { kind: 'pc-new' }
  | { kind: 'pc-edit'; charId: string }
  | { kind: 'npc-new' }
  | { kind: 'npc-edit'; charId: string };

export interface Nav {
  screen: Screen;
  tab: 'all' | 'mine';
  thread: string | null;
  /** 오른쪽 칸에 띄운 캐릭터 */
  other: string | null;
  /** 1:1 스레드에서 자동으로 띄운 것인지 */
  auto: boolean;
  mv: MobileView;
  dm: string | null;
  nt: string | null;
  atab: AdminTab;
  invId: string | null;
  mapId: string | null;
  reg: RegTarget | null;
  /** 등록 화면을 닫을 때 돌아갈 곳 */
  regBack: Screen;
}

export const INITIAL_NAV: Nav = {
  screen: 'main',
  tab: 'all',
  thread: null,
  other: null,
  auto: false,
  mv: 'feed',
  dm: null,
  nt: null,
  atab: 'apply',
  invId: null,
  mapId: null,
  reg: null,
  regBack: 'main',
};

export interface ConfirmSpec {
  title: string;
  text?: string;
  ok: string;
  danger?: boolean;
  onOk: () => Promise<unknown> | unknown;
}

export type Modal =
  | { kind: 'zoom'; src: string }
  | { kind: 'art-mine' }
  | { kind: 'skin' }
  | { kind: 'save'; scope: RecordScope; id?: string }
  | { kind: 'confirm'; spec: ConfirmSpec }
  | { kind: 'password' }
  | { kind: 'sched'; session?: InvestigationSession; mapId?: string };

export interface Draft {
  text: string;
  images: string[];
  link: PostLink | null;
  linkOpen: boolean;
  opts: string[];
  priv: boolean;
}

export const emptyDraft = (): Draft => ({ text: '', images: [], link: null, linkOpen: false, opts: [], priv: false });

export interface Globals {
  community: Community | null;
  chars: Character[];
  owners: Profile[];
  memos: Memo[];
  mine: ThreadSummary[];
  dms: DmRoomSummary[];
  appCount: number;
  block: TimelineBlockReason | null;
}

const EMPTY_GLOBALS: Globals = { community: null, chars: [], owners: [], memos: [], mine: [], dms: [], appCount: 0, block: null };

export interface AppCtx {
  backend: CommuBackend;
  session: SessionInfo;
  me: Profile;
  staff: boolean;
  isOwner: boolean;
  /** 승인된 내 PC id 목록 */
  myCharIds: string[];
  activeChar: Character | null;
  g: Globals;
  community: Community;
  charMap: Map<string, Character>;
  ownerMap: Map<string, Profile>;
  memoMap: Map<string, string>;
  nav: Nav;
  go: (patch: Partial<Nav> | ((n: Nav) => Partial<Nav>)) => void;
  modal: Modal | null;
  openModal: (m: Modal) => void;
  closeModal: () => void;
  confirm: (spec: ConfirmSpec) => void;
  toast: (msg: string) => void;
  /** 실행 → 실패하면 한국어 안내 토스트. 성공 시 결과, 실패 시 undefined */
  run: <T>(fn: () => Promise<T>, opts?: { ok?: string; bump?: BumpKind[] }) => Promise<T | undefined>;
  versions: Record<string, number>;
  bump: (...kinds: BumpKind[]) => void;
  tick: number;
  mob: boolean;
  drafts: Map<string, Draft>;
  setSession: (s: SessionInfo | null) => void;
  refreshSession: () => Promise<void>;
  toastMsg: string | null;
  /** 꾸미기 모달에서 저장 전 미리 보는 테마 */
  previewTheme: Community['theme'] | null;
  setPreviewTheme: (t: Community['theme'] | null) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

export const ALL_KINDS: CommuEventKind[] = ['community', 'profiles', 'invites', 'characters', 'posts', 'memos', 'dm', 'notices', 'maps', 'investigations'];

/**
 * 실시간 반영 데이터 읽기. kinds 중 하나라도 바뀌면(또는 deps 가 바뀌면) 다시 읽는다.
 */
export function useLive<T>(fetcher: () => Promise<T>, kinds: (BumpKind | 'tick')[], deps: unknown[] = []) {
  const { versions, tick } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const key = kinds.map((k) => (k === 'tick' ? tick : versions[k] ?? 0)).join(',');
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const depKey = JSON.stringify(deps);
  const lastDep = useRef(depKey);
  useEffect(() => {
    let alive = true;
    if (lastDep.current !== depKey) {
      lastDep.current = depKey;
      setData(null);
      setLoading(true);
    }
    fetchRef
      .current()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(errorMessage(e));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, depKey, nonce]);
  return { data, error, loading, reload: () => setNonce((n) => n + 1), setData };
}

export function AppProvider({
  backend,
  session,
  setSession,
  children,
}: {
  backend: CommuBackend;
  session: SessionInfo;
  setSession: (s: SessionInfo | null) => void;
  children: ReactNode;
}) {
  const [nav, setNav] = useState<Nav>(() => {
    // 가입 직후처럼 캐릭터가 하나도 없으면 바로 등록 화면으로
    const staff = isStaffRole(session.user.role);
    if (!staff && session.characters.filter((c) => c.kind === 'pc').length === 0) {
      return { ...INITIAL_NAV, screen: 'reg', reg: { kind: 'pc-new' } };
    }
    return INITIAL_NAV;
  });
  const [modal, setModal] = useState<Modal | null>(null);
  const [versions, setVersions] = useState<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  const [mob, setMob] = useState(() => typeof window !== 'undefined' && window.innerWidth < 760);
  const [g, setG] = useState<Globals>(EMPTY_GLOBALS);
  const [previewTheme, setPreviewTheme] = useState<Community['theme'] | null>(null);
  const drafts = useRef(new Map<string, Draft>()).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  /* ----- 실시간: 이벤트가 오면 종류별 버전을 올린다 (같은 틱에 몰린 것은 한 번에) ----- */
  const pending = useRef(new Set<string>());
  const flush = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bump = useCallback((...kinds: BumpKind[]) => {
    kinds.forEach((k) => pending.current.add(k));
    if (flush.current) return;
    flush.current = setTimeout(() => {
      flush.current = null;
      const ks = [...pending.current];
      pending.current.clear();
      setVersions((v) => {
        const n = { ...v };
        ks.forEach((k) => (n[k] = (n[k] ?? 0) + 1));
        return n;
      });
    }, 30);
  }, []);

  useEffect(() => backend.subscribe((ev) => bump(ev.kind)), [backend, bump]);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const fit = () => setMob(window.innerWidth < 760);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const s = await backend.getSession();
      setSession(s);
    } catch (e) {
      toast(errorMessage(e));
    }
  }, [backend, setSession, toast]);

  const staff = isStaffRole(session.user.role);

  /* ----- 화면 공통 데이터 ----- */
  const v = (k: BumpKind) => versions[k] ?? 0;
  const gKey = [v('community'), v('characters'), v('profiles'), v('memos'), v('posts'), v('dm'), v('investigations'), v('reads'), tick, session.user.id, session.user.role].join(',');
  useEffect(() => {
    let alive = true;
    const safe = <T,>(p: Promise<T>, fb: T) => p.catch(() => fb);
    Promise.all([
      safe(backend.getCommunity(), null),
      safe(backend.listCharacters(), [] as Character[]),
      safe(backend.listOwners(), [] as Profile[]),
      safe(backend.listMyMemos(), [] as Memo[]),
      safe(backend.listPosts('mine'), [] as ThreadSummary[]),
      safe(backend.listDmRooms(), [] as DmRoomSummary[]),
      staff ? safe(backend.listApplications().then((a) => a.length), 0) : Promise.resolve(0),
      safe(backend.getTimelineBlockReason(), null),
    ]).then(([community, chars, owners, memos, mine, dms, appCount, block]) => {
      if (!alive) return;
      setG({ community, chars, owners, memos, mine, dms, appCount, block });
    });
    return () => {
      alive = false;
    };
  }, [gKey, backend, staff]);

  // 역할·캐릭터 상태가 바뀌었을 수 있으니 세션도 다시 읽는다
  useEffect(() => {
    if ((versions.profiles ?? 0) + (versions.characters ?? 0) === 0) return;
    let alive = true;
    backend
      .getSession()
      .then((s) => {
        if (!alive) return;
        if (!s) setSession(null);
        else if (JSON.stringify(s) !== JSON.stringify(session)) setSession(s);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions.profiles, versions.characters]);

  const go = useCallback((patch: Partial<Nav> | ((n: Nav) => Partial<Nav>)) => {
    setNav((n) => ({ ...n, ...(typeof patch === 'function' ? patch(n) : patch) }));
  }, []);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, opts: { ok?: string; bump?: BumpKind[] } = {}): Promise<T | undefined> => {
      try {
        const r = await fn();
        if (opts.ok) toast(opts.ok);
        if (opts.bump?.length) bump(...opts.bump);
        return r;
      } catch (e) {
        toast(errorMessage(e));
        return undefined;
      }
    },
    [toast, bump],
  );

  const myCharIds = useMemo(
    () => session.characters.filter((c) => c.kind === 'pc' && c.status === 'approved').map((c) => c.id),
    [session],
  );
  const activeChar = session.characters.find((c) => c.id === session.activeCharId) ?? null;
  const charMap = useMemo(() => {
    const m = new Map<string, Character>();
    g.chars.forEach((c) => m.set(c.id, c));
    session.characters.forEach((c) => m.set(c.id, c));
    return m;
  }, [g.chars, session]);
  const ownerMap = useMemo(() => new Map(g.owners.map((o) => [o.id, o])), [g.owners]);
  const memoMap = useMemo(() => new Map(g.memos.map((m) => [m.targetCharId, m.content])), [g.memos]);

  const ctx: AppCtx = {
    backend,
    session,
    me: session.user,
    staff,
    isOwner: session.user.role === 'owner',
    myCharIds,
    activeChar,
    g,
    community: g.community ?? FALLBACK_COMMUNITY,
    charMap,
    ownerMap,
    memoMap,
    nav,
    go,
    modal,
    openModal: setModal,
    closeModal: () => setModal(null),
    confirm: (spec) => setModal({ kind: 'confirm', spec }),
    toast,
    run,
    versions,
    bump,
    tick,
    mob,
    drafts,
    setSession,
    refreshSession,
    toastMsg,
    previewTheme,
    setPreviewTheme,
  };

  return (
    <Ctx.Provider value={ctx}>
      {children}
    </Ctx.Provider>
  );
}

const FALLBACK_COMMUNITY: Community = {
  name: '',
  subtitle: '',
  sceneText: '',
  archived: false,
  theme: { logoUrl: null, bgUrl: null, boxBg: '#ffffff', boxAlpha: 1, boxRadius: 12, boxLine: '#111111', ink: '#111111', sub: '#5c5c5c' },
  profileFields: [],
  profileShow: { aff: true, keys: true, quote: true },
};
