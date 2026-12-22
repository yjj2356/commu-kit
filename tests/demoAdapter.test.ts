import { describe, expect, it } from 'vitest';
import { createDemoAdapter, MemoryStorage } from '../src/api/demoAdapter';
import { detectBackendMode, resolveBackendEnv } from '../src/api/backend';
import { usernameToEmail, emailToUsername } from '../src/api/rules';
import type { CommuEvent } from '../src/types';
import { expectCode, setup } from './helpers';

describe('backend 선택', () => {
  it('환경변수가 모두 있을 때만 supabase', () => {
    expect(detectBackendMode({})).toBe('demo');
    expect(detectBackendMode({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBe('demo');
    expect(detectBackendMode({ VITE_SUPABASE_URL: ' ', VITE_SUPABASE_ANON_KEY: 'k' })).toBe('demo');
    expect(detectBackendMode({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'k' })).toBe('supabase');
  });

  it('빌드 환경변수가 없으면 config.js 값을 쓴다', () => {
    const build = { VITE_SUPABASE_URL: 'https://build.supabase.co', VITE_SUPABASE_ANON_KEY: 'b' };
    const runtime = { supabaseUrl: 'https://file.supabase.co', supabaseAnonKey: 'f' };
    expect(resolveBackendEnv(build, runtime)).toBe(build);
    expect(resolveBackendEnv({}, runtime)).toEqual({ VITE_SUPABASE_URL: 'https://file.supabase.co', VITE_SUPABASE_ANON_KEY: 'f' });
    expect(detectBackendMode(resolveBackendEnv({}, { supabaseUrl: '', supabaseAnonKey: '' }))).toBe('demo');
    expect(detectBackendMode(resolveBackendEnv({}, null))).toBe('demo');
  });

  it('아이디 ↔ 내부 이메일 매핑', () => {
    expect(usernameToEmail(' Seoha ')).toBe('seoha@commu.local');
    expect(usernameToEmail('me@example.com')).toBe('me@example.com');
    expect(emailToUsername('seoha@commu.local')).toBe('seoha');
    expect(emailToUsername('me@example.com')).toBeNull();
  });
});

describe('초기 설정 · 가입 · 계정', () => {
  it('대표 운영자 부트스트랩은 한 번만', async () => {
    const { api } = setup('empty');
    expect(await api.hasAnyOwner()).toBe(false);
    expect(await api.getSession()).toBeNull();
    const s = await api.bootstrapOwner({ username: 'boss', password: 'password1', nickname: '총괄', communityName: 'Night Owl' });
    expect(s.user.role).toBe('owner');
    expect(await api.hasAnyOwner()).toBe(true);
    expect((await api.getCommunity()).name).toBe('Night Owl');
    const rooms = await api.listDmRooms();
    expect(rooms.filter((r) => r.room.isAllRoom)).toHaveLength(1);
    await api.logout();
    await expectCode(api.bootstrapOwner({ username: 'boss2', password: 'password1', nickname: '둘째', communityName: 'X' }), 'ALREADY_BOOTSTRAPPED');
  });

  it('가입 코드 검증 · 가입 · 사용 횟수 증가 · 아이디 중복', async () => {
    const h = setup();
    const { api } = h;
    const base = { username: 'newbie', password: 'password1', nickname: '새싹' };
    await expectCode(api.register({ ...base, code: 'NOPE-0000' }), 'INVALID_INVITE');
    await expectCode(api.register({ ...base, code: 'BLUE-0A9X' }), 'INVALID_INVITE'); // 폐기
    await expectCode(api.register({ ...base, code: 'BLUE-Q2MD' }), 'INVALID_INVITE'); // 한도 1/1
    await expectCode(api.register({ ...base, code: 'BLUE-7F3K', password: 'short' }), 'VALIDATION');
    await expectCode(api.register({ ...base, code: 'BLUE-7F3K', nickname: '열한글자가넘는별명이다' }), 'VALIDATION');
    await expectCode(api.register({ ...base, username: 'seoha', code: 'BLUE-7F3K' }), 'USERNAME_TAKEN');

    const s = await api.register({ ...base, code: ' blue-7f3k ' });
    expect(s.user.role).toBe('player');
    expect(s.activeCharId).toBeNull();
    expect((await api.listDmRooms()).some((r) => r.room.isAllRoom)).toBe(true);

    await h.as('gm');
    const codes = await api.listInviteCodes();
    expect(codes.find((c) => c.code === 'BLUE-7F3K')!.usedCount).toBe(3);

    // 만료된 코드
    const expiring = await api.createInviteCode({ maxUses: 5, expiresAt: new Date(h.clock.now.getTime() + 60_000).toISOString() });
    expect(expiring.code).toMatch(/^BLUE-[A-Z0-9]{4}$/);
    h.advance(2);
    await api.logout();
    await expectCode(api.register({ username: 'late', password: 'password1', nickname: '지각', code: expiring.code }), 'INVALID_INVITE');

    // 폐기
    await h.as('gm');
    const fresh = await api.createInviteCode({ maxUses: 2 });
    await api.revokeInviteCode(fresh.id);
    await api.logout();
    await expectCode(api.register({ username: 'late', password: 'password1', nickname: '지각', code: fresh.code }), 'INVALID_INVITE');

    // 플레이어는 코드 목록 접근 불가
    await h.as('seoha');
    await expectCode(api.listInviteCodes(), 'FORBIDDEN');
  });

  it('로그인 · 비밀번호 변경 · 별명 · 탈퇴', async () => {
    const h = setup();
    const { api } = h;
    await expectCode(api.login('seoha', 'wrongpass'), 'INVALID_CREDENTIALS');
    await h.as('seoha');
    await expectCode(api.changePassword('wrongpass', 'newpassword1'), 'INVALID_CREDENTIALS');
    await expectCode(api.changePassword('demo1234', 'short'), 'VALIDATION');
    await api.changePassword('demo1234', 'newpassword1');
    await api.logout();
    await expectCode(api.login('seoha', 'demo1234'), 'INVALID_CREDENTIALS');
    await api.login('seoha@commu.local', 'newpassword1');

    const p = await api.updateNickname('  모래알 ');
    expect(p.nickname).toBe('모래알');
    await expectCode(api.updateNickname(''), 'VALIDATION');
    expect((await api.updatePrefs({ fold: false })).prefs.fold).toBe(false);

    // 대표 운영자는 탈퇴 불가
    await h.as('gm');
    await expectCode(api.withdrawAccount(), 'OWNER_CANNOT_WITHDRAW');

    // 플레이어 탈퇴: 계정·캐릭터·메모 삭제, 글은 지움 처리
    await h.as('seoha', 'newpassword1');
    await api.withdrawAccount();
    expect(await api.getSession()).toBeNull();
    await expectCode(api.login('seoha', 'newpassword1'), 'INVALID_CREDENTIALS');
    await h.as('ihyun');
    expect((await api.listCharacters()).some((c) => c.id === 'seoha')).toBe(false);
    await expectCode(api.getThread('p4'), 'NOT_FOUND');
  });
});

describe('캐릭터 등록 승인제', () => {
  it('미승인 상태에서는 목록 미노출 · 글쓰기 차단, 승인 후 활동', async () => {
    const h = setup();
    const { api } = h;
    await api.register({ code: 'BLUE-7F3K', username: 'minho', password: 'password1', nickname: '민트' });
    await expectCode(api.createPost({ text: '안녕하세요' }), 'NOT_APPROVED');
    await expectCode(api.applyCharacter({ name: '' }), 'VALIDATION');
    await expectCode(api.applyCharacter({ name: '열세글자가넘는캐릭터이름입니다' }), 'VALIDATION');
    await expectCode(api.applyCharacter({ name: '민호', keys: ['a', 'b', 'c', 'd'] }), 'VALIDATION');
    const c = await api.applyCharacter({ name: '정민호', aff: '2학년 2반', age: '17', keys: ['조용함'], quote: '응.' });
    expect(c.status).toBe('pending');
    await expectCode(api.applyCharacter({ name: '두번째' }), 'ALREADY_HAS_CHARACTER');
    await expectCode(api.createPost({ text: '아직?' }), 'NOT_APPROVED');
    // 내 캐릭터 목록에는 보이지만 다른 사람에게는 안 보인다
    expect((await api.listCharacters()).some((x) => x.id === c.id)).toBe(true);

    await h.as('yujin');
    expect((await api.listCharacters()).some((x) => x.id === c.id)).toBe(false);
    await expectCode(api.approveApplication(c.id), 'FORBIDDEN');

    await h.as('gm');
    const apps = await api.listApplications();
    expect(apps.map((a) => a.character.id)).toContain(c.id);
    expect(apps.find((a) => a.character.id === c.id)!.ownerNickname).toBe('민트');
    await api.approveApplication(c.id);

    await h.as('minho', 'password1');
    const s = await api.getSession();
    expect(s!.activeCharId).toBe(c.id);
    const post = await api.createPost({ text: '처음 인사드립니다.' });
    expect(post.authorCharId).toBe(c.id);

    await h.as('yujin');
    expect((await api.listCharacters()).some((x) => x.id === c.id)).toBe(true);
    expect((await api.listPosts('all'))[0]!.post.id).toBe(post.id);
  });

  it('반려 → 수정하면 다시 승인 대기, NPC 관리는 운영자만', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    await api.rejectApplication('eunho');
    await h.as('eunho');
    const c = await api.updateCharacter('eunho', { quote: '다시 써 봤어.' });
    expect(c.status).toBe('pending');
    await expectCode(api.updateCharacter('seoha', { quote: '해킹' }), 'FORBIDDEN');
    await expectCode(api.createNpc({ name: '교감' }), 'FORBIDDEN');

    await h.as('gm');
    const npc = await api.createNpc({ name: '교감 선생님', aff: '교무실' });
    expect(npc.kind).toBe('npc');
    expect((await api.updateNpc(npc.id, { quote: '복도에서 뛰지 마라.' })).quote).toBe('복도에서 뛰지 마라.');
    const p = await api.createPost({ type: 'npc', charId: npc.id, text: '다들 집에 가라.' });
    expect(p.authorCharId).toBe(npc.id);
    await api.deleteNpc(npc.id);
    expect((await api.listCharacters()).some((x) => x.id === npc.id)).toBe(false);
  });
});

describe('개인 메모 (작성자 본인만)', () => {
  it('운영자는 타인의 개인 메모를 볼 수 없다', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const mine = await api.listMyMemos();
    expect(mine).toHaveLength(3);
    expect(mine.every((m) => m.ownerUserId === 'u-seoha')).toBe(true);

    await h.as('gm');
    expect(await api.listMyMemos()).toHaveLength(0);
    await api.saveMemo('ihyun', '운영자 메모');
    const gmMemos = await api.listMyMemos();
    expect(gmMemos).toHaveLength(1);
    expect(gmMemos[0]!.content).toBe('운영자 메모');
    // 기록 내보내기에도 메모는 없다
    const rec = await api.exportRecord({ scope: 'all', format: 'txt', showTime: false, includePrivate: true });
    expect(rec.content).not.toContain('열쇠 개수를 센 건');

    await h.as('ihyun');
    expect(await api.listMyMemos()).toHaveLength(0);

    await h.as('seoha');
    expect((await api.listMyMemos()).find((m) => m.targetCharId === 'ihyun')!.content).toContain('열쇠 개수');
    expect(await api.saveMemo('ihyun', '')).toBeNull();
    expect(await api.listMyMemos()).toHaveLength(2);
  });
});

describe('둘만 보기', () => {
  it('참여자 2인 + 운영자만 열람, 제3자 차단', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const priv = await api.createPost({ text: '우리끼리 얘기', privCharIds: ['seoha', 'ihyun'] });
    expect((await api.listPosts('all')).some((s) => s.post.id === priv.id)).toBe(false); // 전체 탭에는 비공개 없음
    expect((await api.listPosts('mine')).some((s) => s.post.id === priv.id)).toBe(true);
    // 공개 글에 둘만 보기 답글
    const reply = await api.createPost({ parentId: 'p6', text: '이 사진 이상해', privCharIds: ['seoha', 'siu'] });
    // 나를 빼고 둘만 보기는 불가
    await expectCode(api.createPost({ text: 'x', privCharIds: ['ihyun', 'yujin'] }), 'FORBIDDEN');

    await h.as('ihyun');
    expect((await api.getThread(priv.id)).root.text).toBe('우리끼리 얘기');
    const r = await api.createPost({ parentId: priv.id, text: '응' });
    expect(r.privCharIds).toEqual(['seoha', 'ihyun']); // 비공개 루트의 답글은 자동 상속

    await h.as('gm');
    expect((await api.getThread(priv.id)).replies).toHaveLength(1);
    expect((await api.listPosts('mine')).some((s) => s.post.id === priv.id)).toBe(true);
    expect((await api.getThread('p6')).replies.map((x) => x.id)).toContain(reply.id);

    await h.as('yujin');
    await expectCode(api.getThread(priv.id), 'NOT_FOUND');
    await expectCode(api.createPost({ parentId: priv.id, text: '끼어들기' }), 'NOT_FOUND');
    expect((await api.listPosts('mine')).some((s) => s.post.id === priv.id)).toBe(false);
    expect((await api.getThread('p6')).replies.map((x) => x.id)).not.toContain(reply.id);
    // 시드: 서하↔시우 비공개 d1 은 유진에게 안 보이고, 유진↔시우 d2 는 보인다
    await expectCode(api.getThread('d1'), 'NOT_FOUND');
    expect((await api.getThread('d2')).replies).toHaveLength(1);
  });

  it('내 대화 탭: 멘션 · 답글 · 비공개 포함, 미읽음 계산', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const mine = await api.listPosts('mine');
    const ids = mine.map((s) => s.post.id);
    expect(ids).toEqual(expect.arrayContaining(['p3', 'p4', 'p7', 'd1']));
    expect(ids).not.toContain('d2');
    expect(mine.find((s) => s.post.id === 'p3')!.unreadCount).toBe(2);
    expect(mine.find((s) => s.post.id === 'p4')!.unreadCount).toBe(1);
    await api.markThreadRead('p3');
    expect((await api.listPosts('mine')).find((s) => s.post.id === 'p3')!.unreadCount).toBe(0);
    // 전체 탭은 최신순
    const all = await api.listPosts('all');
    expect(all[0]!.post.id).toBe('p1');
    expect(all.every((s) => s.post.privCharIds.length === 0)).toBe(true);
  });
});

describe('글 수정 · 삭제 · 제한', () => {
  it('작성자 · 운영자만 수정/삭제, 루트 삭제 시 답글도 삭제', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const edited = await api.updatePost('p4', { text: '수정한 글', link: { title: '사진 원본', url: 'https://example.com/a' } });
    expect(edited.text).toBe('수정한 글');
    expect(edited.link).toEqual({ title: '사진 원본', url: 'https://example.com/a' });
    expect(edited.images).toHaveLength(1);
    await expectCode(api.updatePost('p3', { text: '남의 글' }), 'FORBIDDEN');
    await expectCode(api.deletePost('p3'), 'FORBIDDEN');
    await expectCode(api.updatePost('p4', { link: { title: 'x', url: 'javascript:alert(1)' } }), 'VALIDATION');

    await h.as('gm');
    expect((await api.updatePost('p3', { text: '운영자가 고침' })).text).toBe('운영자가 고침');

    await h.as('seoha');
    await api.deletePost('p4');
    await expectCode(api.getThread('p4'), 'NOT_FOUND');
    await expectCode(api.getThread('r5'), 'NOT_FOUND');
    expect((await api.listPosts('all')).some((s) => s.post.id === 'p4')).toBe(false);
  });

  it('20,000자 · 이미지 4장 · 빈 글 제한', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    await expectCode(api.createPost({ text: '가'.repeat(20001) }), 'VALIDATION');
    expect((await api.createPost({ text: '가'.repeat(20000) })).text).toHaveLength(20000);
    await expectCode(api.createPost({ text: '사진', images: ['a', 'b', 'c', 'd', 'e'] }), 'VALIDATION');
    await expectCode(api.createPost({ text: '   ' }), 'VALIDATION');
    expect((await api.createPost({ text: '', images: ['data:image/png;base64,AA=='] })).images).toHaveLength(1);
    await expectCode(api.createPost({ type: 'narr', text: '플레이어 지문' }), 'FORBIDDEN');
  });
});

describe('조사 중 타임라인 제한 (lockTimeline)', () => {
  it('lockTimeline=true 면 참여자 글쓰기 차단, false 면 허용', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    const now = h.clock.now.getTime();
    const session = await api.createInvestigation({
      name: '잠금 테스트',
      mapId: 'map-main',
      participantCharIds: ['seoha'],
      lockTimeline: true,
      startsAt: new Date(now - 60_000).toISOString(),
      endsAt: new Date(now + 3_600_000).toISOString(),
    });
    expect((await api.listInvestigations()).find((s) => s.session.id === session.id)!.effectivePhase).toBe('live');

    await h.as('seoha');
    await expectCode(api.createPost({ text: '조사 중 잡담' }), 'TIMELINE_LOCKED');
    await expectCode(api.createPost({ parentId: 'p3', text: '답글도' }), 'TIMELINE_LOCKED');

    await h.as('yujin'); // 참여하지 않은 사람은 영향 없음
    expect((await api.createPost({ text: '나는 조사 안 함' })).text).toBe('나는 조사 안 함');

    await h.as('gm');
    await api.updateInvestigation(session.id, { lockTimeline: false });
    await h.as('seoha');
    expect((await api.createPost({ text: '이제 써도 됨' })).text).toBe('이제 써도 됨');

    // 다시 켠 뒤 조사가 끝나면 풀린다
    await h.as('gm');
    await api.updateInvestigation(session.id, { lockTimeline: true });
    await h.as('seoha');
    await expectCode(api.createPost({ text: '또 막힘' }), 'TIMELINE_LOCKED');
    await h.as('gm');
    await api.endInvestigation(session.id);
    await h.as('seoha');
    expect((await api.createPost({ text: '끝났다' })).text).toBe('끝났다');
  });

  it('예약 상태의 잠금 조사는 시작 시각 전에는 막지 않는다', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    // 시드 s4: 이틀 뒤 시작, lockTimeline=true
    expect((await api.createPost({ text: '아직 예약' })).text).toBe('아직 예약');
    h.advance(2 * 24 * 60 + 1);
    await expectCode(api.createPost({ text: '시작됨' }), 'TIMELINE_LOCKED');
  });
});

describe('아카이브 모드', () => {
  it('플레이어 쓰기 · 조사 차단, 전환은 대표 운영자만', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    await api.setOwnerRole('u-taeo', 'admin');
    await h.as('taeo');
    await expectCode(api.updateCommunity({ archived: true }), 'FORBIDDEN');
    expect((await api.updateCommunity({ sceneText: '부운영자도 꾸미기는 가능' })).sceneText).toBe('부운영자도 꾸미기는 가능');

    await h.as('gm');
    expect((await api.updateCommunity({ archived: true })).archived).toBe(true);

    await h.as('seoha');
    await expectCode(api.createPost({ text: '쓰기' }), 'ARCHIVED');
    await expectCode(api.updatePost('p4', { text: '수정' }), 'ARCHIVED');
    await expectCode(api.deletePost('p4'), 'ARCHIVED');
    await expectCode(api.moveRoom('s3', 'f3', 'music'), 'ARCHIVED');
    await expectCode(api.lookTarget('s3', 0), 'ARCHIVED');
    await expectCode(api.sendInvestigationChat('s3', { text: '안녕' }), 'ARCHIVED');
    await expectCode(api.sendDmMessage('dm-all', { text: '안녕' }), 'ARCHIVED');
    await expectCode(api.updateCharacter('seoha', { quote: '바꿈' }), 'ARCHIVED');
    // 읽기는 된다
    expect((await api.listPosts('all')).length).toBeGreaterThan(0);
    expect((await api.getInvestigation('s3')).logs.length).toBeGreaterThan(0);

    await api.logout();
    await expectCode(api.register({ code: 'BLUE-7F3K', username: 'late', password: 'password1', nickname: '늦음' }), 'ARCHIVED');

    await h.as('gm');
    expect((await api.createPost({ type: 'narr', text: '— 막 —' })).type).toBe('narr');
    await api.updateCommunity({ archived: false });
    await h.as('seoha');
    expect((await api.createPost({ text: '다시 열림' })).text).toBe('다시 열림');
  });
});

describe('실시간 조사', () => {
  it('이동: 잠금 아이템 확인, 행동권 소모 없음', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const before = (await api.getInvestigation('s3')).myState!;
    expect(before.ap).toBe(3);
    await expectCode(api.moveRoom('s3', 'f3', 'store'), 'LOCKED'); // 자료실 열쇠 필요
    await expectCode(api.moveRoom('s3', 'roof', 'top'), 'LOCKED'); // 옥상 열쇠 필요
    await expectCode(api.moveRoom('s3', 'f3', 'nowhere'), 'NOT_FOUND');
    const moved = await api.moveRoom('s3', 'f3', 'music');
    expect(moved.roomId).toBe('music');
    expect(moved.ap).toBe(3);

    // 다른 참여자에게 위치가 보이고, 가방은 안 보인다
    await h.as('ihyun');
    const inv = await api.getInvestigation('s3');
    expect(inv.positions.find((p) => p.charId === 'seoha')!.roomId).toBe('music');
    expect(inv.states.map((s) => s.charId)).toEqual(['ihyun']);
    expect(inv.logs.some((l) => l.kind === 'sys' && l.text === '윤서하 → 음악실')).toBe(true);
    // 플레이어용 평면도에는 지문 · 비밀번호 · 보상이 없다
    const json = JSON.stringify(inv.map);
    expect(json).not.toContain('1031');
    expect(json).not.toContain('rewardItem');
    expect(json).not.toContain('찢어진 원고');
    expect(json).not.toContain('마이크 페이더');
    expect(inv.map.floors[0]!.rooms[0]!.targets[2]).toEqual({ index: 2, name: '캐비닛', hasPassword: true });
  });

  it('조사: 오답은 행동권 그대로, 정답은 소모 · 아이템 획득 · 공유', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    await expectCode(api.lookTarget('s3', 0), 'ALREADY_DONE'); // 시드: 믹싱 콘솔 완료
    await expectCode(api.lookTarget('s3', 2, '0000'), 'WRONG_PASSWORD');
    await expectCode(api.lookTarget('s3', 2), 'WRONG_PASSWORD');
    expect((await api.getInvestigation('s3')).myState!.ap).toBe(3);

    const res = await api.lookTarget('s3', 2, '1031');
    expect(res.state.ap).toBe(2);
    expect(res.item).toEqual({ name: '옥상 열쇠', desc: '방송실 · 캐비닛에서 찾았다' });
    expect(res.state.bag.map((b) => b.name)).toContain('옥상 열쇠');
    expect(res.state.doneTargetKeys).toContain('bc:2');
    expect(res.log.kind).toBe('find');
    expect(res.log.shared).toBe(false);
    await expectCode(api.lookTarget('s3', 2, '1031'), 'ALREADY_DONE');

    // 이제 옥상에 갈 수 있다
    expect((await api.moveRoom('s3', 'roof', 'top')).roomId).toBe('top');

    // 공유 전: 다른 참여자에게 안 보임 / 운영자는 보임
    await h.as('ihyun');
    let logs = (await api.getInvestigation('s3')).logs;
    expect(logs.some((l) => l.id === res.log.id)).toBe(false);
    expect(logs.some((l) => l.text === '옥상 열쇠 획득')).toBe(false);
    await expectCode(api.shareFindLog('s3', res.log.id), 'NOT_FOUND'); // 남의 발견은 공유 불가
    await h.as('gm');
    expect((await api.getInvestigation('s3')).logs.some((l) => l.id === res.log.id)).toBe(true);

    await h.as('seoha');
    expect((await api.shareFindLog('s3', res.log.id)).shared).toBe(true);
    await h.as('ihyun');
    logs = (await api.getInvestigation('s3')).logs;
    expect(logs.find((l) => l.id === res.log.id)!.shared).toBe(true);
  });

  it('행동권 0이면 조사 불가, 운영자 조정(0~9, 최대치 확장) · 지문 대상 지정', async () => {
    const h = setup();
    const { api } = h;
    await h.as('ihyun'); // ap 2, 방송실
    await api.lookTarget('s3', 1);
    await api.lookTarget('s3', 2, '1031');
    await expectCode(api.lookTarget('s3', 0), 'NO_AP');
    await expectCode(api.adjustParticipantAp('s3', 'ihyun', 3), 'FORBIDDEN');

    await h.as('gm');
    let st = await api.adjustParticipantAp('s3', 'ihyun', 7);
    expect(st.ap).toBe(7);
    expect(st.maxAp).toBe(7);
    st = await api.adjustParticipantAp('s3', 'ihyun', 5);
    expect(st.ap).toBe(9);
    expect(st.maxAp).toBe(9);
    st = await api.adjustParticipantAp('s3', 'ihyun', -20);
    expect(st.ap).toBe(0);
    await api.adjustParticipantAp('s3', 'ihyun', 1);
    const whisper = await api.sendInvestigationNarration('s3', '이현에게만 들리는 소리.', 'ihyun');
    const all = await api.sendInvestigationNarration('s3', '복도 불이 꺼진다.');
    await expectCode(api.sendInvestigationNarration('s3', '남', 'taeo'), 'VALIDATION');

    await h.as('ihyun');
    expect((await api.lookTarget('s3', 0)).state.ap).toBe(0);
    let logs = (await api.getInvestigation('s3')).logs.map((l) => l.id);
    expect(logs).toEqual(expect.arrayContaining([whisper.id, all.id]));
    await h.as('seoha');
    logs = (await api.getInvestigation('s3')).logs.map((l) => l.id);
    expect(logs).toContain(all.id);
    expect(logs).not.toContain(whisper.id);

    // 채팅
    const chat = await api.sendInvestigationChat('s3', { text: '캐비닛 열었어?' });
    expect(chat.authorCharId).toBe('seoha');
    await h.as('taeo');
    await expectCode(api.getInvestigation('s3'), 'NOT_FOUND');
    await expectCode(api.moveRoom('s3', 'f3', 'music'), 'FORBIDDEN');
  });

  it('종료된 조사: 기록 · 가방 조회 가능, 행동 불가', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const list = await api.listInvestigations();
    expect(list.map((s) => [s.session.id, s.effectivePhase])).toEqual([
      ['s3', 'live'],
      ['s4', 'scheduled'],
      ['s2', 'ended'],
    ]);
    const s2 = await api.getInvestigation('s2');
    expect(s2.effectivePhase).toBe('ended');
    expect(s2.myState!.bag.map((b) => b.name)).toEqual(['체육 창고 열쇠']);
    expect(s2.logs.some((l) => l.label === '복도 · 게시판' && l.shared)).toBe(true);
    expect(s2.logs.some((l) => l.label === '음악실 · 피아노')).toBe(false); // 유진의 비공유 발견
    await expectCode(api.moveRoom('s2', 'f3', 'music'), 'SESSION_CLOSED');
    await expectCode(api.lookTarget('s2', 0), 'SESSION_CLOSED');
    await expectCode(api.moveRoom('s4', 'f3', 'music'), 'SESSION_CLOSED'); // 예약

    await h.as('yujin');
    expect((await api.getInvestigation('s2')).logs.some((l) => l.label === '음악실 · 피아노')).toBe(true);

    await h.as('gm');
    const g = await api.getInvestigation('s2');
    expect(g.states).toHaveLength(4);
    expect(g.logs.some((l) => l.label === '음악실 · 피아노')).toBe(true);

    // 운영자가 진행 중 조사를 끝내면 플레이어 행동이 막힌다
    await api.endInvestigation('s3');
    await h.as('seoha');
    await expectCode(api.moveRoom('s3', 'f3', 'music'), 'SESSION_CLOSED');
    expect((await api.getInvestigation('s3')).effectivePhase).toBe('ended');
  });

  it('조사 열기는 확정된 평면도만, 참여자 상태 자동 생성', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    const draft = await api.createMap({ name: '초안' });
    expect(draft.ready).toBe(false);
    await expectCode(api.createInvestigation({ name: 'x', mapId: draft.id, participantCharIds: ['seoha'] }), 'MAP_NOT_READY');
    await expectCode(api.updateMap(draft.id, { ready: true }), 'VALIDATION'); // 방이 없으면 확정 불가
    await expectCode(api.createInvestigation({ name: 'x', mapId: 'map-main', participantCharIds: ['eunho'] }), 'VALIDATION'); // 미승인
    const s = await api.createInvestigation({ name: '새 조사', mapId: 'map-main', participantCharIds: ['taeo', 'jian'], defaultAp: 4, phase: 'live' });
    const d = await api.getInvestigation(s.id);
    expect(d.states.map((x) => [x.charId, x.ap, x.maxAp, x.floorId, x.roomId])).toEqual([
      ['taeo', 4, 4, 'f3', 'bc'],
      ['jian', 4, 4, 'f3', 'bc'],
    ]);
    await api.updateInvestigation(s.id, { participantCharIds: ['taeo', 'jian', 'haram'] });
    expect((await api.getInvestigation(s.id)).states).toHaveLength(3);
    await expectCode(api.deleteMap('map-main'), 'MAP_IN_USE');
    await api.deleteInvestigation(s.id);
    await expectCode(api.getInvestigation(s.id), 'NOT_FOUND');
  });
});

describe('평면도 내보내기 · 가져오기', () => {
  it('내보낸 JSON 을 그대로 가져오면 같은 도면(초안)으로 생성', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    const json = await api.exportMapJson('map-main');
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe('commu-kit/floor-map');
    const imported = await api.importMapJson(json);
    expect(imported.id).not.toBe('map-main');
    expect(imported.ready).toBe(false);
    const original = (await api.listMaps()).find((m) => m.id === 'map-main')!;
    expect(imported.floors).toEqual(original.floors);
    expect(imported.name).toBe('본관 · 밤');

    await h.as('seoha');
    await expectCode(api.exportMapJson('map-main'), 'FORBIDDEN');
    await expectCode(api.importMapJson(json), 'FORBIDDEN');
  });

  it('잘못된 JSON 은 검증 오류', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    const good = JSON.parse(await api.exportMapJson('map-main'));
    const variant = (fn: (d: any) => void) => {
      const d = structuredClone(good);
      fn(d);
      return JSON.stringify(d);
    };
    await expectCode(api.importMapJson('{not json'), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.format = 'other'))), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.version = 99))), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.map.floors = []))), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.map.floors[0].rooms[0].x = 23))), 'VALIDATION'); // 격자 밖
    await expectCode(api.importMapJson(variant((d) => (d.map.floors[0].rooms[1].id = 'bc'))), 'VALIDATION'); // id 중복
    await expectCode(api.importMapJson(variant((d) => (d.map.floors[0].rooms[0].name = '열세글자가넘는방이름입니다'))), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.map.floors[0].rooms[0].targets[0].text = 3))), 'VALIDATION');
    await expectCode(api.importMapJson(variant((d) => (d.map.name = ''))), 'VALIDATION');
  });
});

describe('기록 저장', () => {
  it('HTML 기록에 첨부 이미지가 <img> 로 실제 포함된다', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const html = await api.exportRecord({ scope: 'thread', id: 'p6', format: 'html', showTime: true, includePrivate: false });
    expect(html.mimeType).toContain('text/html');
    expect(html.filename).toBe('BlueHour_백시우의_글과_답글.html');
    expect(html.imageCount).toBe(4);
    const imgs = html.content.match(/<img src="data:image\/svg\+xml[^"]+"/g) ?? [];
    expect(imgs).toHaveLength(4);
    expect(html.content).toContain('방송부 기록부를 찍어 왔어');

    const txt = await api.exportRecord({ scope: 'thread', id: 'p6', format: 'txt', showTime: false, includePrivate: false });
    expect(txt.content.startsWith('\ufeff')).toBe(true);
    expect(txt.content).toContain('(이미지 4장)');
    expect(txt.preview.length).toBeLessThanOrEqual(6);
  });

  it('외부 이미지 URL 은 data URI 로 내려받아 넣는다', async () => {
    const storage = new MemoryStorage();
    const png = new Uint8Array([137, 80, 78, 71]);
    const fetcher = (async () => new Response(png, { headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch;
    const api = createDemoAdapter({ storage, fetcher });
    await api.login('seoha', 'demo1234');
    const p = await api.createPost({ text: '외부 사진', images: ['https://cdn.example.com/a.png'] });
    const rec = await api.exportRecord({ scope: 'thread', id: p.id, format: 'html', showTime: false, includePrivate: false });
    expect(rec.content).toContain('<img src="data:image/png;base64,iVBORw=="');
    const raw = await api.exportRecord({ scope: 'thread', id: p.id, format: 'html', showTime: false, includePrivate: false, inlineImages: false });
    expect(raw.content).toContain('<img src="https://cdn.example.com/a.png"');
  });

  it('둘만 보기 답글 넣기 옵션 · 조사 기록 · 오너 대화', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const without = await api.exportRecord({ scope: 'thread', id: 'p3', format: 'txt', showTime: false, includePrivate: false });
    expect(without.content).not.toContain('열쇠 꾸러미');
    const withPriv = await api.exportRecord({ scope: 'thread', id: 'p3', format: 'txt', showTime: false, includePrivate: true });
    expect(withPriv.content).toContain('열쇠 꾸러미도 평소보다 하나 적었고.  (둘만 보기)');

    const inv = await api.exportRecord({ scope: 'inv', id: 's3', format: 'txt', showTime: false, includePrivate: false });
    expect(inv.content).not.toContain('마이크 페이더');
    const invAll = await api.exportRecord({ scope: 'inv', id: 's3', format: 'txt', showTime: false, includePrivate: true });
    expect(invAll.content).toContain('[조사 · 방송실 · 믹싱 콘솔 · 나만 봄]');
    expect(invAll.content).toContain('[가방] 손전등');

    const dm = await api.exportRecord({ scope: 'dm', id: 'dm-seoha-ihyun', format: 'html', showTime: true, includePrivate: false });
    expect(dm.title).toBe('오너 대화 · 귤 · 도이현 오너');
    expect(dm.content).toContain('<b>귤:</b>');
    await expectCode(api.exportRecord({ scope: 'dm', id: 'dm-gm-serin', format: 'txt', showTime: false, includePrivate: false }), 'NOT_FOUND');
  });
});

describe('오너 대화', () => {
  it('본인 참여방 + 전체방만, 운영자도 타인 1:1 열람 불가, 운영자 문의 DM', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    const rooms = await api.listDmRooms();
    expect(rooms[0]!.room.isAllRoom).toBe(true);
    expect(rooms.map((r) => r.title)).toEqual(expect.arrayContaining(['오너 전체방', '귤 · 도이현 오너', '단풍 · 한유진 오너']));
    expect(rooms.some((r) => r.room.id === 'dm-gm-serin')).toBe(false);
    expect(rooms.find((r) => r.room.id === 'dm-seoha-ihyun')!.unreadCount).toBe(1);
    await api.markDmRead('dm-seoha-ihyun');
    expect((await api.listDmRooms()).find((r) => r.room.id === 'dm-seoha-ihyun')!.unreadCount).toBe(0);

    // 플레이어 → 운영자 1:1
    const room = await api.openDirectDm('u-gm');
    expect(room.participantUserIds.sort()).toEqual(['u-gm', 'u-seoha']);
    expect((await api.openDirectDm('u-gm')).id).toBe(room.id);
    await api.sendDmMessage(room.id, { text: '진행님 질문 있어요' });
    await expectCode(api.sendDmMessage(room.id, { text: '' }), 'VALIDATION');
    await expectCode(api.openDirectDm('u-seoha'), 'VALIDATION');

    await h.as('gm');
    const gmRooms = await api.listDmRooms();
    const inquiry = gmRooms.find((r) => r.room.id === room.id)!;
    expect(inquiry.title).toBe('모래 · 윤서하 오너');
    expect(inquiry.unreadCount).toBe(1);
    expect(gmRooms.some((r) => r.room.id === 'dm-seoha-ihyun')).toBe(false);
    await expectCode(api.listDmMessages('dm-seoha-ihyun'), 'NOT_FOUND');
    await expectCode(api.sendDmMessage('dm-seoha-ihyun', { text: '엿보기' }), 'NOT_FOUND');
    expect((await api.listDmMessages('dm-all')).length).toBe(3);
  });
});

describe('공지 · 커뮤 설정 · 실시간 이벤트', () => {
  it('공지: 고정 우선 정렬, 운영자만 작성/수정/삭제', async () => {
    const h = setup();
    const { api } = h;
    await h.as('seoha');
    expect((await api.listNotices()).map((n) => n.id)).toEqual(['n3', 'n2', 'n1']);
    await expectCode(api.createNotice({ title: '플레이어 공지', text: '' }), 'FORBIDDEN');
    await h.as('gm');
    await expectCode(api.createNotice({ title: '', text: '본문' }), 'VALIDATION');
    await expectCode(api.createNotice({ title: '가'.repeat(41), text: '' }), 'VALIDATION');
    const n = await api.createNotice({ title: '새 공지', text: '본문' });
    expect((await api.listNotices())[1]!.id).toBe(n.id); // 고정(n3) 다음, 최신순
    await api.updateNotice(n.id, { pinned: true });
    await api.deleteNotice('n3');
    expect((await api.listNotices())[0]!.id).toBe(n.id);
  });

  it('subscribe 로 변경 이벤트를 받는다', async () => {
    const h = setup();
    const { api } = h;
    const events: CommuEvent[] = [];
    const off = api.subscribe((e) => events.push(e));
    await h.as('seoha');
    await api.createPost({ text: '이벤트' });
    await api.sendDmMessage('dm-all', { text: '안녕' });
    await api.moveRoom('s3', 'f3', 'music');
    off();
    await api.createPost({ text: '해제 후' });
    expect(events.map((e) => e.kind)).toEqual(['posts', 'dm', 'investigations']);
    expect(events[1]!.parentId).toBe('dm-all');
  });

  it('커뮤 꾸미기 값 보정 · 프로필 항목 · 이미지 업로드', async () => {
    const h = setup();
    const { api } = h;
    await h.as('gm');
    const c = await api.updateCommunity({ theme: { boxAlpha: 3, boxRadius: 40, ink: '#222222' }, profileShow: { aff: false } });
    expect(c.theme.boxAlpha).toBe(1);
    expect(c.theme.boxRadius).toBe(28);
    expect(c.theme.ink).toBe('#222222');
    expect(c.profileShow).toEqual({ aff: false, keys: true, quote: true });
    await expectCode(api.updateCommunity({ profileFields: [{ key: 'mbti', label: '일곱글자넘는이름', unit: '', enabled: true, custom: true, order: 0 }] }), 'VALIDATION');
    const url = await api.uploadImage(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), 'community');
    expect(url).toBe('data:image/png;base64,AQID');
    await expectCode(api.uploadImage(new Blob(['x'], { type: 'text/plain' }), 'posts'), 'VALIDATION');
    await h.as('seoha');
    await expectCode(api.uploadImage(new Blob([new Uint8Array([1])], { type: 'image/png' }), 'community'), 'FORBIDDEN');
    await expectCode(api.updateCommunity({ name: '해킹' }), 'FORBIDDEN');
  });
});
