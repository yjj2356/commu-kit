/** Supabase 어댑터: 네트워크 없이 확인할 수 있는 행 매핑 · 오류 변환 */
import { describe, expect, it } from 'vitest';
import { createSupabaseAdapter, mapCommunity, mapPost, mapState, toCommuError } from '../src/api/supabaseAdapter';

describe('supabaseAdapter 매핑', () => {
  it('posts 행 → Post', () => {
    const p = mapPost({
      id: 'x',
      parent_id: null,
      type: 'post',
      author_user_id: 'u',
      author_char_id: 'c',
      text: 'hi',
      images: null,
      link: { title: 't', url: 'https://a.b' },
      opts: ['a'],
      priv_char_ids: ['c', 'd'],
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
    });
    expect(p).toMatchObject({ parentId: null, authorCharId: 'c', images: [], privCharIds: ['c', 'd'], link: { title: 't', url: 'https://a.b' } });
  });

  it('community_settings 가 비어 있으면 기본값', () => {
    const c = mapCommunity(null);
    expect(c.theme.boxRadius).toBe(12);
    expect(c.profileFields.map((f) => f.key)).toEqual(['age', 'sex', 'height']);
    expect(mapCommunity({ name: 'A', archived: true, theme: { ink: '#000' } }).theme).toMatchObject({ ink: '#000', sub: '#5c5c5c' });
  });

  it('investigation_states 행 → InvestigationState', () => {
    expect(mapState({ session_id: 's', char_id: 'c', ap: 2, max_ap: 5, floor_id: 'f', room_id: 'r', bag: [{ name: 'k', desc: '' }], done_target_keys: ['r:0'] })).toEqual({
      sessionId: 's',
      charId: 'c',
      ap: 2,
      maxAp: 5,
      floorId: 'f',
      roomId: 'r',
      bag: [{ name: 'k', desc: '' }],
      doneTargetKeys: ['r:0'],
    });
  });
});

describe('supabaseAdapter 오류 변환', () => {
  it('RPC 예외 코드 → CommuError', () => {
    expect(toCommuError({ message: 'WRONG_PASSWORD' }).code).toBe('WRONG_PASSWORD');
    const e = toCommuError({ message: 'LOCKED: 옥상 열쇠' });
    expect(e.code).toBe('LOCKED');
    expect(e.detail).toBe('옥상 열쇠');
  });

  it('Postgres 오류 코드 → CommuError', () => {
    expect(toCommuError({ message: 'new row violates row-level security policy', code: '42501' }).code).toBe('FORBIDDEN');
    expect(toCommuError({ message: 'violates check constraint', code: '23514' }).code).toBe('VALIDATION');
    expect(toCommuError({ message: 'TypeError: Failed to fetch' }).code).toBe('NETWORK');
    expect(toCommuError({ message: '???' }).code).toBe('UNKNOWN');
  });

  it('환경변수로 어댑터를 만들 수 있다 (네트워크 호출 없음)', () => {
    const api = createSupabaseAdapter({ url: 'https://example.supabase.co', anonKey: 'anon-key' });
    expect(api.mode).toBe('supabase');
  });
});
