// @vitest-environment jsdom
/**
 * 화면 통합 테스트 — 로컬 데모 어댑터(메모리 저장소)를 꽂아 실제 App 을 그려 본다.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CommuBackend } from '../src/api/backend';
import { createDemoAdapter, MemoryStorage, type DemoBackend } from '../src/api/demoAdapter';
import { App } from '../src/ui/App';

beforeAll(() => {
  // jsdom 에 없는 것들
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!URL.createObjectURL) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
});
afterEach(() => cleanup());

function demo(seed: 'blueHour' | 'empty' = 'blueHour'): DemoBackend {
  return createDemoAdapter({ storage: new MemoryStorage(), seed, fetcher: undefined });
}

async function loginAs(api: CommuBackend, username: string) {
  await api.login(username, 'demo1234');
  render(<App backend={api} />);
}

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

describe('로그인 · 초기 설정', () => {
  it('데모 모드에서만 데모 계정 안내가 보이고, 채우기 버튼으로 로그인할 수 있다', async () => {
    const api = demo();
    render(<App backend={api} />);
    expect(await screen.findByText(/로컬 데모 모드/)).toBeTruthy();
    await click(screen.getByText('플레이어로 채우기'));
    await click(document.querySelector('button[type=submit]')!);
    expect(await screen.findByText(/가지 말라는 말을 들으면/)).toBeTruthy();
    expect(screen.getByText('제3장 · 해가 진 뒤의 교실 · 2일차 저녁')).toBeTruthy();
  });

  it('Supabase 모드에서는 데모 안내를 숨긴다', async () => {
    const base = demo();
    const api = new Proxy(base, { get: (t, k) => (k === 'mode' ? 'supabase' : Reflect.get(t, k, t)) }) as CommuBackend;
    render(<App backend={api} />);
    await screen.findByText('비밀번호를 잊었다면 운영자에게 알려 주세요.');
    expect(screen.queryByText(/로컬 데모 모드/)).toBeNull();
  });

  it('대표 운영자가 없으면 초기 설정 폼으로 첫 운영자를 만든다', async () => {
    const api = demo('empty');
    const { container } = render(<App backend={api} />);
    expect(await screen.findByText('초기 설정 — 대표 운영자 만들기')).toBeTruthy();
    const inputs = container.querySelectorAll('input');
    fireEvent.change(inputs[0]!, { target: { value: 'Night Owl' } });
    fireEvent.change(inputs[1]!, { target: { value: 'boss' } });
    fireEvent.change(inputs[2]!, { target: { value: 'short' } });
    fireEvent.change(inputs[3]!, { target: { value: '총괄' } });
    await click(screen.getByRole('button', { name: '대표 운영자 만들기' }));
    expect(await screen.findByText(/8자 이상이어야/)).toBeTruthy();
    fireEvent.change(inputs[2]!, { target: { value: 'password1' } });
    await click(screen.getByRole('button', { name: '대표 운영자 만들기' }));
    expect(await screen.findByText('운영실', { selector: '.menu button' })).toBeTruthy();
    expect((await api.getSession())?.user.role).toBe('owner');
  });

  it('틀린 가입 코드는 한국어 오류로 안내한다', async () => {
    const api = demo();
    const { container } = render(<App backend={api} />);
    await click(await screen.findByRole('button', { name: '가입' }));
    const inputs = container.querySelectorAll('input');
    fireEvent.change(inputs[0]!, { target: { value: 'NOPE-0000' } });
    fireEvent.change(inputs[1]!, { target: { value: 'newbie' } });
    fireEvent.change(inputs[2]!, { target: { value: 'password1' } });
    fireEvent.change(inputs[3]!, { target: { value: '새싹' } });
    await click(screen.getByRole('button', { name: '가입하고 캐릭터 만들기' }));
    expect(await screen.findByText(/가입 코드가 맞지 않거나 만료/)).toBeTruthy();
  });
});

describe('타임라인 · 스레드', () => {
  it('글을 쓰면 타임라인 맨 위에 올라간다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    const ta = (await screen.findByPlaceholderText(/윤서하\(으\)로 이야기하기/)) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '테스트로 남기는 새 글 @한유진' } });
    expect(screen.getByText('17 / 20,000')).toBeTruthy();
    await click(screen.getByRole('button', { name: '게시' }));
    expect(await screen.findByText('@한유진')).toBeTruthy();
    const first = document.querySelector('.scroll .post');
    expect(first?.textContent).toContain('테스트로 남기는 새 글');
  });

  it('링크 첨부는 http(s) 주소만 받는다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    await screen.findByPlaceholderText(/이야기하기/);
    await click(screen.getByRole('button', { name: '링크' }));
    fireEvent.change(screen.getByPlaceholderText('https://'), { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByText(/http:\/\/ 또는 https:\/\//)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/이야기하기/), { target: { value: '링크 글' } });
    expect((screen.getByRole('button', { name: '게시' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('https://'), { target: { value: 'https://example.com/a' } });
    await click(screen.getByRole('button', { name: '게시' }));
    const link = (await screen.findAllByText('example.com'))[0]!.closest('a')!;
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('1:1 스레드에 들어가면 상대 프로필이 오른쪽에 자동으로 뜨고, 나오면 목록으로 돌아간다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    const post = (await screen.findByText(/가지 말라는 말을 들으면/)).closest('article')!;
    await click(within(post).getByRole('button', { name: /답글/ }));
    expect(await screen.findByText('대화 상대')).toBeTruthy();
    expect(screen.getByText('스레드')).toBeTruthy();
    expect(screen.getByText(/개인 메모/)).toBeTruthy();
    await click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(screen.queryByText('대화 상대')).toBeNull());
    expect(screen.getByPlaceholderText('이름 · 소속 · 키워드로 찾기')).toBeTruthy();
  });

  it('내 글은 수정 · 삭제할 수 있다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    const post = (await screen.findByText(/복도 끝 창문에서 찍었어/)).closest('article')!;
    await click(within(post).getByRole('button', { name: '수정' }));
    const ta = post.querySelector('.editbox textarea') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '고친 글입니다' } });
    await click(within(post).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('고친 글입니다')).toBeTruthy();
    const edited = screen.getByText('고친 글입니다').closest('article')!;
    await click(within(edited).getByRole('button', { name: '삭제' }));
    await click(await screen.findByRole('button', { name: '지우기' }));
    await waitFor(() => expect(screen.queryByText('고친 글입니다')).toBeNull());
  });

  it('승인 전 플레이어는 작성란 대신 상태 안내를 본다', async () => {
    const api = demo();
    // 가입 → 캐릭터 신청(승인 대기)
    await api.register({ code: 'BLUE-7F3K', username: 'rookie', password: 'password1', nickname: '새싹' });
    await api.applyCharacter({ name: '신입' });
    render(<App backend={api} />);
    expect(await screen.findByText('승인 대기 중입니다')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/이야기하기/)).toBeNull();
  });
});

describe('운영자 화면', () => {
  it('운영실에서 등록 신청을 승인한다', async () => {
    const api = demo();
    await loginAs(api, 'gm');
    await click(await screen.findByText('운영실', { selector: '.menu button' }));
    expect(await screen.findByText('차은호')).toBeTruthy();
    const card = screen.getByText('차은호').closest('.acard') as HTMLElement;
    await click(within(card).getByRole('button', { name: '승인' }));
    await waitFor(() => expect([...document.querySelectorAll('.acard')].some((x) => x.textContent?.includes('차은호'))).toBe(false));
    const chars = await api.listCharacters();
    expect(chars.find((c) => c.name === '차은호')?.status).toBe('approved');
  });

  it('가입 코드를 발급하고, 설정의 가입 코드 관리가 운영실 오너 탭으로 이어진다', async () => {
    const api = demo();
    await loginAs(api, 'gm');
    await click(await screen.findByText('설정', { selector: '.menu button' }));
    const row = (await screen.findByText('가입 코드')).closest('.srow') as HTMLElement;
    await click(within(row).getByRole('button', { name: '관리' }));
    expect(await screen.findByText('BLUE-7F3K')).toBeTruthy();
    const before = (await api.listInviteCodes()).length;
    await click(screen.getByRole('button', { name: /코드 발급/ }));
    await waitFor(async () => expect((await api.listInviteCodes()).length).toBe(before + 1));
  });

  it('지문 모드에서 조사 가능 항목과 함께 올린다', async () => {
    const api = demo();
    await loginAs(api, 'gm');
    const ta = await screen.findByPlaceholderText(/지문 — 장면/);
    fireEvent.change(ta, { target: { value: '새 지문입니다' } });
    fireEvent.change(screen.getByPlaceholderText(/조사 가능/), { target: { value: '문, 창문' } });
    await click(screen.getByRole('button', { name: '올리기' }));
    const art = (await screen.findByText('새 지문입니다')).closest('article')!;
    expect(within(art).getByText('창문')).toBeTruthy();
  });

  it('평면도 제작 화면이 열린다', async () => {
    const api = demo();
    await loginAs(api, 'gm');
    await click((await screen.findAllByText('평면도 제작'))[0]!);
    expect(await screen.findByText('선택 · 이동')).toBeTruthy();
    expect(document.querySelector('svg.plan.ed')).toBeTruthy();
    expect(screen.getByText('파일에서 가져오기')).toBeTruthy();
  });
});

describe('조사 · 오너 대화 · 설정', () => {
  it('진행 중 조사에 들어가 도크와 행동권을 본다 · 끝난 조사는 기록만 본다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    await click(await screen.findByText('조사', { selector: '.menu button' }));
    await click(await screen.findByRole('button', { name: '들어가기' }));
    expect(await screen.findByText(/지금 있는 곳/)).toBeTruthy();
    expect(document.querySelector('.ap')).toBeTruthy();
    expect(screen.getByPlaceholderText('같이 조사하는 사람들에게 말하기')).toBeTruthy();
    await click(screen.getByRole('button', { name: '뒤로' }));
    await click(await screen.findByRole('button', { name: '기록 보기' }));
    expect(await screen.findByText('끝난 조사입니다.')).toBeTruthy();
    expect(screen.queryByPlaceholderText('같이 조사하는 사람들에게 말하기')).toBeNull();
  });

  it('오너 대화방에서 Enter 로 보낸다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    await click(await screen.findByText(/오너 대화/, { selector: '.menu button' }));
    await click(await screen.findByText('오너 전체방'));
    const ta = await screen.findByPlaceholderText('메시지 보내기');
    fireEvent.change(ta, { target: { value: '안녕하세요' } });
    await act(async () => {
      fireEvent.keyDown(ta, { key: 'Enter' });
    });
    expect(await screen.findByText('안녕하세요')).toBeTruthy();
  });

  it('설정에서 비밀번호를 바꾼다 · 대표 운영자는 탈퇴 버튼이 막혀 있다', async () => {
    const api = demo();
    await loginAs(api, 'gm');
    await click(await screen.findByText('설정', { selector: '.menu button' }));
    const withdraw = (await screen.findByText('대표 운영자는 탈퇴할 수 없습니다')).closest('.srow') as HTMLElement;
    expect((within(withdraw).getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('데모 초기화')).toBeTruthy();
    await click(screen.getByRole('button', { name: '바꾸기' }));
    const dlg = (await screen.findByText('비밀번호 바꾸기')).closest('form')!;
    const pw = dlg.querySelectorAll('input');
    fireEvent.change(pw[0]!, { target: { value: 'demo1234' } });
    fireEvent.change(pw[1]!, { target: { value: 'newpass99' } });
    fireEvent.change(pw[2]!, { target: { value: 'newpass99' } });
    await click(within(dlg).getByRole('button', { name: '바꾸기' }));
    await waitFor(() => expect(screen.queryByText('비밀번호 바꾸기')).toBeNull());
    await api.logout();
    await expect(api.login('gm', 'newpass99')).resolves.toBeTruthy();
  });

  it('기록 저장 창은 미리보기와 파일 이름을 보여 준다', async () => {
    const api = demo();
    await loginAs(api, 'seoha');
    await click(await screen.findByText('설정', { selector: '.menu button' }));
    const row = (await screen.findByText('내 기록 저장')).closest('.srow') as HTMLElement;
    await click(within(row).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('기록 저장')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.dlg-b small')?.textContent).toMatch(/\.txt$/));
    await click(screen.getByRole('button', { name: 'HTML' }));
    await waitFor(() => expect(document.querySelector('.dlg-b small')?.textContent).toMatch(/\.html$/));
    expect(document.querySelector('.pv')?.textContent?.length).toBeGreaterThan(0);
  });
});
