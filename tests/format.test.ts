import { describe, expect, it } from 'vitest';
import { CommuError } from '../src/api/errors';
import {
  addKeyword,
  errorMessage,
  factParts,
  fromLocalInput,
  inkContrast,
  isHttpUrl,
  linkDomain,
  otherPcs,
  remaining,
  shouldFold,
  splitMentions,
  themeVars,
  toLocalInput,
  when,
} from '../src/ui/format';
import { clampRoom } from '../src/ui/screens/MapEditor';
import { DEFAULT_THEME } from '../src/api/defaults';

describe('화면 도우미', () => {
  it('메인 색 위 글자색은 YIQ 밝기 150 기준', () => {
    expect(inkContrast('#111111')).toBe('#fff');
    expect(inkContrast('#ffffff')).toBe('#111');
    expect(inkContrast('#ffd400')).toBe('#111');
    expect(inkContrast('#1f3a8a')).toBe('#fff');
    expect(themeVars(DEFAULT_THEME)).toMatchObject({ '--box-bg': '255,255,255', '--box-radius': '12px', '--inv': '#fff' });
  });

  it('@멘션 조각 나누기', () => {
    expect(splitMentions('@윤서하 같이 갈래? @도이현도')).toEqual([
      { text: '@윤서하', at: true },
      { text: ' 같이 갈래? ', at: false },
      { text: '@도이현도', at: true },
    ]);
    expect(splitMentions('멘션 없음')).toEqual([{ text: '멘션 없음', at: false }]);
  });

  it('긴 글 접기는 설정이 켜져 있고 280자를 넘을 때만', () => {
    expect(shouldFold('가'.repeat(281), true)).toBe(true);
    expect(shouldFold('가'.repeat(280), true)).toBe(false);
    expect(shouldFold('가'.repeat(500), false)).toBe(false);
  });

  it('링크는 http(s)만', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('http://a.b/c')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('example.com')).toBe(false);
    expect(linkDomain('https://archive.example.com/x?y')).toBe('archive.example.com');
  });

  it('시각 표시', () => {
    const now = new Date(2026, 11, 22, 18, 58);
    expect(when(new Date(2026, 11, 22, 18, 52).toISOString(), now)).toBe('오후 6:52');
    expect(when(new Date(2026, 11, 22, 0, 5).toISOString(), now)).toBe('오전 12:05');
    expect(when(new Date(2026, 11, 21, 9, 0).toISOString(), now)).toBe('어제');
    expect(when(new Date(2026, 11, 14, 9, 0).toISOString(), now)).toBe('12월 14일');
    expect(remaining(new Date(now.getTime() + 42 * 60_000).toISOString(), now)).toBe('42분');
    expect(remaining(new Date(now.getTime() + 65 * 60_000).toISOString(), now)).toBe('1시간 5분');
    expect(remaining(new Date(now.getTime() - 1).toISOString(), now)).toBe('끝남');
    expect(remaining(null, now)).toBeNull();
    const iso = new Date(2026, 11, 24, 21, 0).toISOString();
    expect(toLocalInput(iso)).toBe('2026-12-24T21:00');
    expect(fromLocalInput('2026-12-24T21:00')).toBe(iso);
    expect(fromLocalInput('')).toBeNull();
  });

  it('카드 정보 줄 값', () => {
    expect(factParts('17', '세')).toEqual({ value: '17', unit: '세' });
    expect(factParts('50대', '세')).toEqual({ value: '50대', unit: '' });
    expect(factParts('', 'cm')).toEqual({ value: '—', unit: '' });
  });

  it('성격 키워드 칩: 최대 3개 · 8자 · 중복 무시', () => {
    let k: string[] = [];
    k = addKeyword(k, ' 신중함 ');
    k = addKeyword(k, '신중함');
    k = addKeyword(k, '아주아주아주긴키워드');
    k = addKeyword(k, '고집');
    k = addKeyword(k, '넷째');
    expect(k).toEqual(['신중함', '아주아주아주긴키', '고집']);
  });

  it('스레드 상대 PC 고르기', () => {
    const pcs = new Set(['seoha', 'ihyun', 'yujin']);
    expect(otherPcs(['ihyun', 'seoha', 'ihyun', 'guard'], ['seoha'], pcs)).toEqual(['ihyun']);
    expect(otherPcs(['seoha'], ['seoha'], pcs)).toEqual([]);
  });

  it('오류 메시지는 한국어 안내로', () => {
    expect(errorMessage(new CommuError('NO_AP'))).toBe('행동권이 없습니다.');
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/네트워크/);
    expect(errorMessage(42)).toBe('알 수 없는 오류입니다.');
  });

  it('평면도 방은 격자 안으로 맞춰진다', () => {
    expect(clampRoom({ x: 22, y: 13, w: 5, h: 3 }, 24, 14)).toEqual({ x: 19, y: 11, w: 5, h: 3 });
    expect(clampRoom({ x: -3, y: 2.4, w: 0, h: 40 }, 24, 14)).toEqual({ x: 0, y: 0, w: 1, h: 14 });
  });
});
