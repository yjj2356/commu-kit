/**
 * 로컬 데모 어댑터용 데이터 구조 + Blue Hour 예시 데이터 (mockups/bw.html 의
 * CHARS · SEED · MEMO · NICK · DMS · MAPDATA · INVSEED · NOTICES · APPS 를 옮긴 것).
 * 모든 캐릭터·글·그림은 가상의 예시이다.
 */
import { DEFAULT_PREFS } from '../api/rules';
import { DEFAULT_THEME, defaultCommunity } from '../api/defaults';

export { DEFAULT_PROFILE_FIELDS, DEFAULT_THEME, defaultCommunity } from '../api/defaults';
import type {
  Character,
  Community,
  DmMessage,
  DmRoom,
  FloorMap,
  InvestigationLog,
  InvestigationSession,
  InvestigationState,
  InviteCode,
  Memo,
  Notice,
  Post,
  Profile,
} from '../types';
import { ART, BG, LOGO, SHOT } from './seedArt';

export interface DemoUser extends Profile {
  /** 데모 전용 — 실제 서비스(Supabase Auth)에서는 비밀번호를 저장하지 않는다 */
  password: string;
}

export interface DemoDb {
  version: 1;
  users: DemoUser[];
  community: Community;
  inviteCodes: InviteCode[];
  characters: Character[];
  posts: Post[];
  postReads: { userId: string; threadId: string; lastReadAt: string }[];
  memos: Memo[];
  dmRooms: Omit<DmRoom, 'participantUserIds'>[];
  dmParticipants: { roomId: string; userId: string }[];
  dmMessages: DmMessage[];
  dmReads: { roomId: string; userId: string; lastReadAt: string }[];
  notices: Notice[];
  maps: FloorMap[];
  sessions: InvestigationSession[];
  states: InvestigationState[];
  logs: InvestigationLog[];
}

/** 대표 운영자가 없는 빈 커뮤 (초기 설정 화면 체험·테스트용) */
export function createEmptyDb(): DemoDb {
  return {
    version: 1,
    users: [],
    community: defaultCommunity(),
    inviteCodes: [],
    characters: [],
    posts: [],
    postReads: [],
    memos: [],
    dmRooms: [],
    dmParticipants: [],
    dmMessages: [],
    dmReads: [],
    notices: [],
    maps: [],
    sessions: [],
    states: [],
    logs: [],
  };
}

export const DEMO_PASSWORD = 'demo1234';
export const DEMO_OWNER_USERNAME = 'gm';

const PLAYERS: [key: string, nick: string][] = [
  ['seoha', '모래'],
  ['ihyun', '귤'],
  ['yujin', '단풍'],
  ['siu', '파도'],
  ['serin', '유리'],
  ['taeo', '곰'],
  ['haram', '졸음'],
  ['jian', '콩'],
  ['doyun', '연필'],
  ['eunho', '소금'],
  ['sol', '밤비'],
];

type CharSeed = Pick<Character, 'name' | 'aff' | 'age' | 'sex' | 'height' | 'keys' | 'quote'>;

const CHARS: Record<string, CharSeed> = {
  seoha: { name: '윤서하', aff: '2학년 3반', age: '17', sex: '여', height: '162', keys: ['신중함', '관찰자', '고집'], quote: '확인하기 전까진 아무것도 믿지 않아.' },
  ihyun: { name: '도이현', aff: '3학년 1반', age: '18', sex: '남', height: '178', keys: ['느긋함', '능청', '의리'], quote: '뭐, 어떻게든 되겠지.' },
  yujin: { name: '한유진', aff: '2학년 3반', age: '17', sex: '여', height: '158', keys: ['다정함', '겁쟁이', '기억력'], quote: '방금 그 소리, 나만 들은 거 아니지?' },
  siu: { name: '백시우', aff: '3학년 2반', age: '18', sex: '남', height: '181', keys: ['원칙주의', '무뚝뚝', '책임감'], quote: '규칙에는 이유가 있어.' },
  serin: { name: '오세린', aff: '3학년 1반', age: '18', sex: '여', height: '168', keys: ['완벽주의', '리더', '비밀'], quote: '방송부 얘기는 여기까지만 해.' },
  taeo: { name: '강태오', aff: '3학년 4반', age: '18', sex: '남', height: '183', keys: ['승부욕', '단순함', '섬세함'], quote: '일단 가 보면 알겠지.' },
  haram: { name: '문하람', aff: '2학년 1반', age: '17', sex: '여', height: '165', keys: ['무심함', '현실주의', '잠'], quote: '귀신보다 내일 시험이 더 무서워.' },
  jian: { name: '서지안', aff: '1학년 2반', age: '16', sex: '여', height: '160', keys: ['호기심', '수다', '눈치'], quote: '선배, 그거 진짜예요?' },
  doyun: { name: '임도윤', aff: '1학년 5반', age: '16', sex: '남', height: '171', keys: ['소심함', '기록광', '성실'], quote: '저, 전부 적어 뒀어요.' },
};

const APPS: Record<string, CharSeed> = {
  eunho: { name: '차은호', aff: '1학년 3반', age: '16', sex: '남', height: '174', keys: ['장난기', '눈썰미', '허세'], quote: '그거, 내가 봤는데.' },
  sol: { name: '남궁솔', aff: '3학년 4반', age: '18', sex: '여', height: '166', keys: ['냉정함', '결벽'], quote: '증거부터 가져와.' },
};

const LONG = `음악실 앞을 지나는데 피아노 소리가 났어. 한 음씩, 아주 천천히. 누가 연습하나 싶어서 문을 열었는데 아무도 없더라.

뚜껑은 닫혀 있었고, 의자는 벽 쪽으로 밀려 있었어. 그런데 건반 덮개 위에 먼지가 없는 자리가 딱 손바닥만큼 있었어. 방금 누가 짚고 일어난 것처럼.

무서워서 바로 나오려다가, 보면대에 악보 대신 종이가 한 장 꽂혀 있는 걸 봤어. 방송부 원고 용지였어. 맨 위에 날짜가 적혀 있었는데 2019년 10월 31일. 그 아래로는 전부 지워져 있고, 마지막 줄에만 연필로 눌러 쓴 글씨가 남아 있었어.

“일곱 시 전에 불을 끌 것.”

사진을 찍으려고 휴대폰을 꺼냈는데 그 순간 복도 불이 한 번 깜빡였어. 다시 봤을 땐 종이가 없었고. 내가 잘못 본 걸까? 그래도 날짜는 확실히 기억해. 나, 숫자는 한 번 보면 안 잊어버리잖아.

혹시 2019년에 방송부에서 무슨 일이 있었는지 아는 사람 있어?`;

export const uid = (key: string) => `u-${key}`;

/** Blue Hour 예시 데이터. 목업의 "오후 6:58"을 now 로 맞춰 시각을 상대적으로 배치한다. */
export function createBlueHourDb(now: Date = new Date()): DemoDb {
  const db = createEmptyDb();
  const nowMs = now.getTime();
  const T = (h: number, m: number) => h * 60 + m;
  /** 목업 시각(분) → ISO. 목업의 현재 18:58 = now */
  const at = (mockMinutes: number) => new Date(nowMs + (mockMinutes - T(18, 58)) * 60_000).toISOString();
  /** 조사 화면 시각(목업 21:09 = now) */
  const invAt = (mockMinutes: number) => new Date(nowMs + (mockMinutes - T(21, 9)) * 60_000).toISOString();
  const daysAgo = (d: number) => new Date(nowMs - d * 86_400_000).toISOString();
  const created = daysAgo(8);

  db.community = {
    ...defaultCommunity('Blue Hour'),
    subtitle: '해가 진 뒤의 학교',
    sceneText: '제3장 · 해가 진 뒤의 교실 · 2일차 저녁',
    theme: { ...DEFAULT_THEME, logoUrl: LOGO, bgUrl: BG },
  };

  db.users.push({ id: uid('gm'), username: DEMO_OWNER_USERNAME, nickname: '진행', role: 'owner', prefs: { ...DEFAULT_PREFS }, createdAt: created, password: DEMO_PASSWORD });
  for (const [key, nick] of PLAYERS) {
    db.users.push({ id: uid(key), username: key, nickname: nick, role: 'player', prefs: { ...DEFAULT_PREFS }, createdAt: created, password: DEMO_PASSWORD });
  }

  const img = (key: string) => (ART[key] ? { src: ART[key]!, card: { x: 50, y: 50, z: 1 }, face: { x: 50, y: 40, z: 1.8 } } : null);
  const mkChar = (id: string, c: CharSeed, extra: Partial<Character>): Character => ({
    id,
    ownerUserId: uid(id),
    kind: 'pc',
    status: 'approved',
    customValues: {},
    image: img(id),
    createdAt: created,
    updatedAt: created,
    ...c,
    ...extra,
  });
  for (const [id, c] of Object.entries(CHARS)) db.characters.push(mkChar(id, c, {}));
  db.characters.push(
    mkChar('guard', { name: '수위 아저씨', aff: '본관 수위실', age: '50대', sex: '남', height: '', keys: ['과묵함', '규칙적'], quote: '일곱 시에 정문 잠근다.' }, { ownerUserId: null, kind: 'npc' }),
  );
  db.characters.push(mkChar('eunho', APPS.eunho!, { status: 'pending', image: null, createdAt: at(T(17, 12)), updatedAt: at(T(17, 12)) }));
  db.characters.push(mkChar('sol', APPS.sol!, { status: 'pending', image: null, createdAt: daysAgo(1), updatedAt: daysAgo(1) }));

  /* ----- 타임라인 ----- */
  const both = ['seoha', 'ihyun'];
  const post = (p: Partial<Post> & { id: string; by: string; ts: number }): Post => {
    const gmPost = p.type === 'narr' || p.type === 'note' || p.type === 'npc';
    const { by, ts, ...rest } = p;
    return {
      parentId: null,
      type: 'post',
      authorUserId: gmPost ? uid('gm') : uid(by),
      authorCharId: p.type === 'narr' || p.type === 'note' ? null : by,
      text: '',
      images: [],
      link: null,
      opts: [],
      privCharIds: [],
      createdAt: at(ts),
      updatedAt: at(ts),
      deletedAt: null,
      ...rest,
    };
  };
  const reply = (parentId: string, id: string, by: string, ts: number, text: string, priv: string[] = []) =>
    post({ id, by, ts, text, parentId, privCharIds: priv });
  db.posts.push(
    post({ id: 'p1', type: 'narr', by: 'gm', ts: T(18, 52), text: '마지막 하교 종이 울린 지 한참이 지났지만, 본관 3층 복도의 불은 꺼지지 않았다.\n방송실 문틈으로 희미한 빛이 새어 나온다. 안쪽에서 무언가 바닥에 끌리는 소리가 한 번, 그리고 멎는다.', images: [SHOT.scene], opts: ['방송실 문', '복도 끝 창문', '3층 게시판'] }),
    post({ id: 'p2', type: 'npc', by: 'guard', ts: T(18, 50), text: '거기, 아직 안 간 학생들. 일곱 시에 정문 잠근다.\n……방송실 쪽은 볼일 없으면 가지 마라.' }),
    post({ id: 'p3', by: 'ihyun', ts: T(18, 49), text: '가지 말라는 말을 들으면 더 가고 싶어지는 게 사람 마음이지.\n@윤서하 같이 갈래? 혼자 가긴 좀 그렇고.' }),
    reply('p3', 'r1', 'seoha', T(18, 51), '혼자 가기 싫으면 그렇다고 말해. ……손전등은 내가 챙길게.'),
    reply('p3', 'r2', 'ihyun', T(18, 53), '역시. 그럼 3층 계단 앞에서 봐.'),
    reply('p3', 'r3', 'seoha', T(18, 55), '아까 수위 아저씨 표정 봤어? 방송실 얘기할 때 문 쪽을 한 번도 안 보더라.', both),
    reply('p3', 'r4', 'ihyun', T(18, 58), '봤지. 열쇠 꾸러미도 평소보다 하나 적었고.', both),
    post({ id: 'p4', by: 'seoha', ts: T(18, 44), text: '복도 끝 창문에서 찍었어. 운동장엔 아무도 없는데, 발자국이 한 줄 더 있어.', images: [SHOT.tall] }),
    reply('p4', 'r5', 'yujin', T(18, 46), '잠깐… 발자국이 운동장 한가운데서 끊겨 있어.'),
    reply('p4', 'r6', 'siu', T(18, 47), '체육 창고 방향이네. 내일 아침에 확인해 보자.'),
    post({ id: 'p6', by: 'siu', ts: T(18, 38), text: '방송부 기록부를 찍어 왔어. 2019년 가을 이후로는 한 장도 없어.', images: [SHOT.r1, SHOT.r2, SHOT.r3, SHOT.r4] }),
    post({ id: 'p5', by: 'yujin', ts: T(18, 31), text: LONG }),
    post({ id: 'p7', by: 'yujin', ts: T(18, 12), text: '@윤서하 이거 봤어? 누가 학교 괴담을 정리해 둔 글인데, 방송실 얘기가 맨 위에 있어.', link: { title: '우리 학교 일곱 가지 이야기 — 1. 방송실', url: 'https://archive.bluehour.example' } }),
    post({ id: 'd1', by: 'siu', ts: -200, text: '당번 일지 말인데, 10월 마지막 주만 비어 있어.', privCharIds: ['seoha', 'siu'] }),
    reply('d1', 'r7', 'seoha', -190, '비어 있는 거야, 뜯긴 거야?', ['seoha', 'siu']),
    reply('d1', 'r8', 'siu', -180, '뜯겼어. 그 페이지만.', ['seoha', 'siu']),
    post({ id: 'd2', by: 'yujin', ts: T(17, 2), text: '선배, 옥상 열쇠 아직 갖고 계세요?', privCharIds: ['yujin', 'siu'] }),
    reply('d2', 'r9', 'siu', T(17, 12), '갖고 있어. 그건 아직 다른 애들한텐 말하지 마.', ['yujin', 'siu']),
  );
  // 읽음: 모두 지금까지 읽음. 단, 서하는 p3 새 답글 2개, p4 새 답글 1개 (목업 배지와 같게)
  const nowIso = now.toISOString();
  for (const u of db.users) {
    for (const p of db.posts) if (!p.parentId) db.postReads.push({ userId: u.id, threadId: p.id, lastReadAt: nowIso });
  }
  const setRead = (userKey: string, threadId: string, iso: string) => {
    const r = db.postReads.find((x) => x.userId === uid(userKey) && x.threadId === threadId);
    if (r) r.lastReadAt = iso;
  };
  setRead('seoha', 'p3', at(T(18, 52)));
  setRead('seoha', 'p4', at(T(18, 46)));

  db.memos.push(
    { ownerUserId: uid('seoha'), targetCharId: 'ihyun', content: '농담으로 넘기지만 눈은 계속 문 쪽을 본다.\n열쇠 개수를 센 건 이 사람이 먼저.', updatedAt: at(T(18, 40)) },
    { ownerUserId: uid('seoha'), targetCharId: 'yujin', content: '날짜·숫자 기억은 믿어도 됨.', updatedAt: at(T(18, 35)) },
    { ownerUserId: uid('seoha'), targetCharId: 'siu', content: '당번 일지 뜯긴 페이지 — 직접 봤다고 함.', updatedAt: at(-170) },
  );

  /* ----- 오너 대화 ----- */
  const room = (id: string, isAllRoom: boolean, members: string[]) => {
    db.dmRooms.push({ id, isAllRoom, createdAt: created });
    for (const m of members) db.dmParticipants.push({ roomId: id, userId: uid(m) });
  };
  room('dm-all', true, ['gm', ...PLAYERS.map(([k]) => k)]);
  room('dm-seoha-ihyun', false, ['seoha', 'ihyun']);
  room('dm-seoha-yujin', false, ['seoha', 'yujin']);
  room('dm-gm-serin', false, ['gm', 'serin']);
  let mid = 0;
  const msg = (roomId: string, by: string, ts: number, text: string) =>
    db.dmMessages.push({ id: `m${++mid}`, roomId, senderUserId: uid(by), text, images: [], createdAt: at(ts) });
  msg('dm-all', 'siu', T(17, 40), '오늘 9시에 3장 조사 열린대요');
  msg('dm-all', 'yujin', T(17, 42), '헉 저 9시 반쯤 들어갈 수 있어요 ㅠㅠ');
  msg('dm-all', 'gm', T(17, 45), '늦게 오셔도 괜찮아요. 조사는 10시까지 열어 둡니다.');
  msg('dm-seoha-ihyun', 'ihyun', T(18, 20), '서하 오너님! 방송실 같이 가는 거 괜찮으세요?\n답글이 좀 길어질 것 같아서요');
  msg('dm-seoha-ihyun', 'seoha', T(18, 24), '네네 좋아요 ㅋㅋ 저 오늘 11시까지는 있어요');
  msg('dm-seoha-ihyun', 'ihyun', T(18, 57), '그럼 열쇠 얘기는 둘만 보기로 조금 더 이어가요!');
  msg('dm-seoha-yujin', 'seoha', -300, '유진이 기억력 설정 너무 좋아요');
  msg('dm-seoha-yujin', 'yujin', -290, '감사합니다 ㅎㅎ 서하랑 같은 반이라 든든해요');
  msg('dm-gm-serin', 'serin', T(18, 30), '진행님, 세린이 비밀 설정 조금 고쳐도 될까요?');
  for (const r of db.dmRooms) {
    for (const p of db.dmParticipants.filter((x) => x.roomId === r.id)) {
      db.dmReads.push({ roomId: r.id, userId: p.userId, lastReadAt: nowIso });
    }
  }
  const dmRead = db.dmReads.find((x) => x.roomId === 'dm-seoha-ihyun' && x.userId === uid('seoha'));
  if (dmRead) dmRead.lastReadAt = at(T(18, 30));
  const gmRead = db.dmReads.find((x) => x.roomId === 'dm-gm-serin' && x.userId === uid('gm'));
  if (gmRead) gmRead.lastReadAt = at(T(18, 0));

  /* ----- 공지 ----- */
  db.notices.push(
    { id: 'n3', pinned: true, title: '제3장 조사 안내 — 오늘 밤 9시', text: '오늘 밤 9시부터 10시까지 제3장 조사를 엽니다.\n\n· 조사 메뉴에서 초대를 확인하고 들어와 주세요.\n· 행동권은 한 사람에 5번입니다. 방을 옮기는 데는 들지 않습니다.\n· 늦게 오셔도 괜찮습니다. 10시에 한꺼번에 끝납니다.', authorUserId: uid('gm'), createdAt: at(T(12, 0)), updatedAt: at(T(12, 0)) },
    { id: 'n2', pinned: false, title: '둘만 보기 대화 이용 안내', text: '답글을 쓸 때 ‘둘만 보기’를 켜면 상대와 나, 운영자만 볼 수 있습니다.\n이야기 진행에 필요할 때 운영자가 내용을 참고할 수 있습니다.', authorUserId: uid('gm'), createdAt: daysAgo(2), updatedAt: daysAgo(2) },
    { id: 'n1', pinned: false, title: 'Blue Hour를 시작합니다', text: '가입 코드를 받은 분부터 캐릭터를 등록해 주세요.\n등록 신청은 운영자가 확인한 뒤 승인합니다.', authorUserId: uid('gm'), createdAt: daysAgo(8), updatedAt: daysAgo(8) },
  );

  /* ----- 가입 코드 ----- */
  db.inviteCodes.push(
    { id: 'ic1', code: 'BLUE-7F3K', usedCount: 2, maxUses: 5, expiresAt: new Date(nowMs + 9 * 86_400_000).toISOString(), revoked: false, createdBy: uid('gm'), createdAt: created },
    { id: 'ic2', code: 'BLUE-Q2MD', usedCount: 1, maxUses: 1, expiresAt: null, revoked: false, createdBy: uid('gm'), createdAt: created },
    { id: 'ic3', code: 'BLUE-0A9X', usedCount: 0, maxUses: 3, expiresAt: null, revoked: true, createdBy: uid('gm'), createdAt: created },
  );

  /* ----- 평면도 ----- */
  const t = (roomId: string, i: number, name: string, text: string, rewardItem: string | null = null, password: string | null = null) => ({
    id: `${roomId}-t${i}`,
    name,
    text,
    rewardItem,
    password,
  });
  db.maps.push({
    id: 'map-main',
    name: '본관 · 밤',
    gridW: 24,
    gridH: 14,
    ready: true,
    createdAt: created,
    updatedAt: created,
    floors: [
      {
        id: 'f3',
        name: '3층',
        needItem: null,
        bgImageUrl: null,
        rooms: [
          { id: 'bc', name: '방송실', x: 1, y: 1, w: 6, h: 5, needItem: null, targets: [
            t('bc', 0, '믹싱 콘솔', '전원은 꺼져 있는데 마이크 페이더 하나만 끝까지 올라가 있다.\n손잡이에만 먼지가 없다.'),
            t('bc', 1, '원고함', '2019년 10월 원고 묶음. 마지막 장이 찢겨 나갔고, 남은 귀퉁이에 ‘일곱 시’라는 글자만 보인다.', '찢어진 원고'),
            t('bc', 2, '캐비닛', '네 자리 숫자가 맞아떨어지며 문이 열린다.\n안쪽 고리에 열쇠가 하나 걸려 있다. 꼬리표에는 ‘옥상’.', '옥상 열쇠', '1031'),
          ] },
          { id: 'music', name: '음악실', x: 7, y: 1, w: 7, h: 5, needItem: null, targets: [
            t('music', 0, '피아노', '건반 덮개 위, 손바닥만 한 자리에만 먼지가 없다.'),
            t('music', 1, '보면대', '악보 대신 원고 용지가 꽂혀 있던 자국. 클립만 남아 있다.'),
          ] },
          { id: 'c23', name: '2-3 교실', x: 14, y: 1, w: 9, h: 5, needItem: null, targets: [t('c23', 0, '칠판', '당번 이름은 지워져 있고 날짜만 남았다. 10월 31일.')] },
          { id: 'hall', name: '복도', x: 1, y: 6, w: 22, h: 2, needItem: null, targets: [
            t('hall', 0, '게시판', '방송부 부원 모집 공고. 2019년 것인데 아직 붙어 있다.'),
            t('hall', 1, '복도 끝 창문', '운동장에 발자국이 한 줄. 한가운데서 끊겨 있다.'),
          ] },
          { id: 'stair', name: '계단', x: 1, y: 8, w: 4, h: 5, needItem: null, targets: [] },
          { id: 'store', name: '자료실', x: 5, y: 8, w: 8, h: 5, needItem: '자료실 열쇠', targets: [t('store', 0, '당번 일지', '10월 마지막 주 페이지만 뜯겨 있다.')] },
          { id: 'wc', name: '화장실', x: 13, y: 8, w: 5, h: 5, needItem: null, targets: [t('wc', 0, '거울', '김이 서린 자리에 손가락으로 쓴 숫자가 남아 있다. 7.')] },
          { id: 'c21', name: '2-1 교실', x: 18, y: 8, w: 5, h: 5, needItem: null, targets: [] },
        ],
      },
      {
        id: 'roof',
        name: '옥상',
        needItem: '옥상 열쇠',
        bgImageUrl: null,
        rooms: [
          { id: 'top', name: '옥상', x: 4, y: 2, w: 16, h: 10, needItem: null, targets: [t('top', 0, '물탱크', '사다리 아래에 방송부 명찰이 떨어져 있다. 이름은 긁혀서 읽을 수 없다.', '긁힌 명찰')] },
        ],
      },
    ],
  });

  /* ----- 조사 ----- */
  const party = ['seoha', 'ihyun', 'yujin', 'siu'];
  db.sessions.push(
    { id: 's3', name: '제3장 조사 · 본관의 밤', mapId: 'map-main', phase: 'live', defaultAp: 5, startsAt: invAt(T(21, 0)), endsAt: new Date(nowMs + 42 * 60_000).toISOString(), lockTimeline: false, participantCharIds: party, createdAt: daysAgo(1) },
    { id: 's4', name: '제4장 조사 · 옥상', mapId: 'map-main', phase: 'scheduled', defaultAp: 5, startsAt: new Date(nowMs + 2 * 86_400_000).toISOString(), endsAt: new Date(nowMs + 2 * 86_400_000 + 3_600_000).toISOString(), lockTimeline: true, participantCharIds: party, createdAt: daysAgo(1) },
    { id: 's2', name: '제2장 조사 · 운동장', mapId: 'map-main', phase: 'ended', defaultAp: 4, startsAt: daysAgo(4), endsAt: new Date(Date.parse(daysAgo(4)) + 3_600_000).toISOString(), lockTimeline: false, participantCharIds: party, createdAt: daysAgo(5) },
  );
  const st = (sessionId: string, charId: string, ap: number, maxAp: number, roomId: string, bag: [string, string][], done: string[] = []): InvestigationState => ({
    sessionId,
    charId,
    ap,
    maxAp,
    floorId: roomId === 'top' ? 'roof' : 'f3',
    roomId,
    bag: bag.map(([name, desc]) => ({ name, desc })),
    doneTargetKeys: done,
  });
  db.states.push(
    st('s3', 'seoha', 3, 5, 'bc', [['손전등', '집에서 챙겨 온 것. 건전지는 넉넉하다.']], ['hall:1', 'bc:0']),
    st('s3', 'ihyun', 2, 5, 'bc', [['자료실 열쇠', '복도 · 게시판 뒤에서 찾았다']]),
    st('s3', 'yujin', 4, 5, 'music', []),
    st('s3', 'siu', 5, 5, 'hall', [['당번표 사본', '직접 챙겨 온 것']]),
    ...party.map((c) => st('s4', c, 5, 5, 'bc', [])),
    st('s2', 'seoha', 0, 4, 'hall', [['체육 창고 열쇠', '복도 · 게시판에서 찾았다']], ['hall:0']),
    st('s2', 'ihyun', 1, 4, 'c23', []),
    st('s2', 'yujin', 2, 4, 'music', []),
    st('s2', 'siu', 0, 4, 'hall', []),
  );
  let lid = 0;
  const log = (sessionId: string, l: Partial<InvestigationLog> & { kind: InvestigationLog['kind']; text: string; createdAt: string }) =>
    db.logs.push({ id: `l${++lid}`, sessionId, authorUserId: null, authorCharId: null, label: null, images: [], shared: false, targetCharIds: [], ...l });
  log('s3', { kind: 'narr', authorUserId: uid('gm'), createdAt: invAt(T(21, 0)), text: '조사가 시작되었다.\n본관 3층의 불은 복도 끝 하나만 켜져 있다.' });
  log('s3', { kind: 'find', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: invAt(T(21, 3)), label: '복도 · 복도 끝 창문', text: '운동장에 발자국이 한 줄. 한가운데서 끊겨 있다.', shared: true });
  log('s3', { kind: 'sys', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: invAt(T(21, 4)), text: '윤서하 → 방송실' });
  log('s3', { kind: 'chat', authorUserId: uid('ihyun'), authorCharId: 'ihyun', createdAt: invAt(T(21, 6)), text: '캐비닛, 번호 자물쇠야. 네 자리.' });
  log('s3', { kind: 'find', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: invAt(T(21, 8)), label: '방송실 · 믹싱 콘솔', text: '전원은 꺼져 있는데 마이크 페이더 하나만 끝까지 올라가 있다.\n손잡이에만 먼지가 없다.' });
  log('s3', { kind: 'chat', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: invAt(T(21, 9)), text: '네 자리면… 날짜일 수도 있어.' });
  const s2at = (min: number) => new Date(Date.parse(daysAgo(4)) + min * 60_000).toISOString();
  log('s2', { kind: 'narr', authorUserId: uid('gm'), createdAt: s2at(0), text: '조사가 시작되었다.\n운동장 조명이 하나씩 켜진다.' });
  log('s2', { kind: 'find', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: s2at(12), label: '복도 · 게시판', text: '게시판 뒤에 체육 창고 열쇠가 테이프로 붙어 있다.', shared: true });
  log('s2', { kind: 'sys', authorUserId: uid('seoha'), authorCharId: 'seoha', createdAt: s2at(12), text: '체육 창고 열쇠 획득', targetCharIds: ['seoha'] });
  log('s2', { kind: 'find', authorUserId: uid('yujin'), authorCharId: 'yujin', createdAt: s2at(20), label: '음악실 · 피아노', text: '건반 하나가 눌린 채로 올라오지 않는다.' });
  log('s2', { kind: 'sys', authorUserId: uid('gm'), createdAt: s2at(60), text: '조사가 끝났다.' });

  return db;
}
