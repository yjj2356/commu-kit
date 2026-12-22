/**
 * supabase/schema.sql 정적 감사: RLS 누락, 메모 운영자 우회, RPC 보안 속성을 확인한다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(fileURLToPath(new URL('../supabase/schema.sql', import.meta.url)), 'utf8');
/** 주석 제거 + 소문자 */
const code = sql
  .split('\n')
  .map((l) => l.replace(/--.*$/, ''))
  .join('\n')
  .toLowerCase();

const EXPECTED_TABLES = [
  'community_settings',
  'profiles',
  'invite_codes',
  'characters',
  'posts',
  'post_reads',
  'memos',
  'dm_rooms',
  'dm_participants',
  'dm_messages',
  'dm_reads',
  'notices',
  'floor_maps',
  'investigation_sessions',
  'investigation_states',
  'investigation_logs',
];

const REQUIRED_RPCS = [
  'has_any_owner',
  'bootstrap_owner',
  'register_with_invite_code',
  'withdraw_my_account',
  'investigation_move',
  'investigation_look',
  'investigation_share_log',
  'admin_adjust_ap',
  'admin_narrate',
  'admin_end_investigation',
];

function tables(): string[] {
  return [...code.matchAll(/create table if not exists public\.([a-z_]+)/g)].map((m) => m[1]!);
}

function policiesOn(table: string): { name: string; body: string }[] {
  return [...code.matchAll(/create policy\s+([a-z_]+)\s+on\s+public\.([a-z_]+)([\s\S]*?);/g)]
    .filter((m) => m[2] === table)
    .map((m) => ({ name: m[1]!, body: m[3]! }));
}

/** create or replace function public.name(...) ... $$ body $$; 전체 정의 */
function functionDef(name: string): string | null {
  const re = new RegExp(`create or replace function public\\.${name}\\s*\\(([\\s\\S]*?)\\$\\$([\\s\\S]*?)\\$\\$;`);
  const m = re.exec(code);
  return m ? m[0] : null;
}

describe('schema.sql — 테이블과 RLS', () => {
  it('필요한 테이블이 모두 있다', () => {
    expect(tables().sort()).toEqual([...EXPECTED_TABLES].sort());
  });

  it('모든 테이블에 RLS 가 켜져 있다', () => {
    for (const t of tables()) {
      expect(code, `RLS 누락: ${t}`).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`));
    }
  });

  it('RLS 를 끄거나 강제 해제하는 구문이 없다', () => {
    expect(code).not.toMatch(/disable row level security/);
    expect(code).not.toMatch(/no force row level security/);
  });

  it('모든 테이블에 최소 하나의 정책이 있다', () => {
    for (const t of tables()) {
      expect(policiesOn(t).length, `정책 없음: ${t}`).toBeGreaterThan(0);
    }
  });

  it('정책 생성은 drop policy if exists 와 짝을 이뤄 멱등이다', () => {
    const created = [...code.matchAll(/create policy\s+([a-z_]+)\s+on\s+([a-z_.]+)/g)].map((m) => `${m[1]} ${m[2]}`);
    for (const c of created) {
      const [name, table] = c.split(' ');
      expect(code, `drop 누락: ${c}`).toContain(`drop policy if exists ${name} on ${table};`);
    }
  });
});

describe('schema.sql — 개인 메모 (운영자 우회 금지)', () => {
  const memo = policiesOn('memos');

  it('select / insert / update / delete 정책이 각각 있고 for all 은 없다', () => {
    const cmds = memo.map((p) => /for\s+(select|insert|update|delete|all)/.exec(p.body)![1]);
    expect(cmds.sort()).toEqual(['delete', 'insert', 'select', 'update']);
  });

  it('모든 메모 정책은 auth.uid() = owner_user_id 만 조건으로 쓴다', () => {
    for (const p of memo) {
      const conds = [...p.body.matchAll(/(?:using|with check)\s*\(([^;]*?)\)\s*(?=with check|$)/g)].map((m) => m[1]!.trim());
      expect(conds.length, p.name).toBeGreaterThan(0);
      for (const c of conds) expect(c, p.name).toBe('auth.uid() = owner_user_id');
    }
  });

  it('메모 정책에 운영자 예외(is_staff / is_owner / role / admin)가 없다', () => {
    for (const p of memo) {
      expect(p.body, p.name).not.toMatch(/is_staff|is_owner|my_role|role|'admin'|'owner'|service_role|true\)/);
      expect(p.body, p.name).toMatch(/to authenticated/);
    }
  });

  it('메모를 다른 경로로 돌려주는 security definer 함수가 없다', () => {
    const defs = [...code.matchAll(/create or replace function public\.([a-z_]+)[\s\S]*?\$\$([\s\S]*?)\$\$;/g)];
    for (const d of defs) {
      if (/security definer/.test(d[0])) {
        expect(d[2], `memos 접근: ${d[1]}`).not.toMatch(/from\s+public\.memos|join\s+public\.memos/);
      }
    }
  });
});

describe('schema.sql — 다른 핵심 정책', () => {
  it('posts: 지움 처리 · 비공개 · 승인/아카이브/타임라인 제한', () => {
    const posts = policiesOn('posts');
    const select = posts.find((p) => /for select/.test(p.body))!.body;
    expect(select).toContain('deleted_at is null');
    expect(select).toContain('priv_char_ids && public.my_char_ids()');
    const insert = posts.find((p) => /for insert/.test(p.body))!.body;
    expect(insert).toContain('public.timeline_block_reason() is null');
    expect(insert).toContain('author_char_id = any(public.my_char_ids())');
    const fn = functionDef('timeline_block_reason')!;
    expect(fn).toMatch(/is_archived\(\)[\s\S]*archived/);
    expect(fn).toContain('not_approved');
    expect(fn).toContain('timeline_locked');
    expect(functionDef('timeline_locked_for_me')!).toMatch(/lock_timeline[\s\S]*session_open/);
  });

  it('dm: 전체방 또는 참여자만, 운영자 예외 없음', () => {
    for (const t of ['dm_rooms', 'dm_messages', 'dm_participants']) {
      for (const p of policiesOn(t)) {
        expect(p.body, `${t}.${p.name}`).toMatch(/can_access_dm_room/);
        if (!/for insert/.test(p.body)) expect(p.body, `${t}.${p.name}`).not.toMatch(/is_staff/);
      }
    }
    expect(functionDef('can_access_dm_room')!).toMatch(/is_all_room[\s\S]*dm_participants[\s\S]*auth\.uid\(\)/);
  });

  it('investigation_logs: 비공유 발견은 발견자 + 운영자만', () => {
    const select = policiesOn('investigation_logs').find((p) => /for select/.test(p.body))!.body;
    expect(select).toContain("kind <> 'find' or shared or author_user_id = auth.uid()");
    expect(select).toContain('public.is_session_participant(session_id)');
  });

  it('characters: 미승인은 본인 · 운영자만 조회', () => {
    const select = policiesOn('characters').find((p) => /for select/.test(p.body))!.body;
    expect(select).toContain("status = 'approved' or owner_user_id = auth.uid() or public.is_staff()");
  });

  it('investigation_sessions: 확정된 평면도만', () => {
    const insert = policiesOn('investigation_sessions').find((p) => /for insert/.test(p.body))!.body;
    expect(insert).toContain('public.map_is_ready(map_id)');
  });
});

describe('schema.sql — RPC 보안', () => {
  it.each(REQUIRED_RPCS)('%s: 존재 + SECURITY DEFINER + search_path = public', (name) => {
    const def = functionDef(name);
    expect(def, `함수 없음: ${name}`).not.toBeNull();
    expect(def).toMatch(/security definer/);
    expect(def).toMatch(/set search_path = public/);
  });

  it('모든 security definer 함수는 search_path 를 고정한다', () => {
    const defs = [...code.matchAll(/create or replace function public\.([a-z_]+)\s*\([\s\S]*?\$\$/g)];
    expect(defs.length).toBeGreaterThan(20);
    for (const d of defs) {
      if (/security definer/.test(d[0])) expect(d[0], d[1]).toMatch(/set search_path = public/);
    }
  });

  it('has_any_owner 만 anon 실행 허용, 나머지는 public/anon 회수', () => {
    expect(code).toMatch(/grant execute on function public\.has_any_owner\(\) to anon, authenticated;/);
    expect(code).toMatch(/revoke execute on function public\.%s from public, anon/);
    for (const name of REQUIRED_RPCS.filter((n) => n !== 'has_any_owner')) {
      expect(code, name).toMatch(new RegExp(`'${name}\\(`));
    }
  });

  it('운영자 RPC 는 is_staff() 를 확인한다', () => {
    for (const name of ['admin_adjust_ap', 'admin_narrate', 'admin_end_investigation']) {
      expect(functionDef(name)!, name).toMatch(/if not public\.is_staff\(\) then raise exception 'forbidden'/);
    }
  });

  it('bootstrap / 가입 / 탈퇴 / 조사 규칙', () => {
    expect(functionDef('bootstrap_owner')!).toMatch(/exists \(select 1 from public\.profiles\)[\s\S]*already_bootstrapped/);
    const reg = functionDef('register_with_invite_code')!;
    expect(reg).toMatch(/for update/);
    expect(reg).toMatch(/revoked[\s\S]*expires_at[\s\S]*used_count >= v_code\.max_uses/);
    expect(reg).toMatch(/used_count = used_count \+ 1/);
    expect(reg).toMatch(/'player'/);
    expect(functionDef('withdraw_my_account')!).toMatch(/owner_cannot_withdraw/);
    const look = functionDef('investigation_look')!;
    expect(look).toMatch(/v_state\.ap < 1[\s\S]*no_ap/);
    expect(look).toMatch(/wrong_password/);
    // 비밀번호 확인은 행동권 차감보다 먼저
    expect(look.indexOf('wrong_password')).toBeLessThan(look.indexOf('ap = ap - 1'));
    const move = functionDef('investigation_move')!;
    expect(move).toMatch(/locked/);
    expect(move).not.toMatch(/ap = ap -/);
    expect(functionDef('admin_adjust_ap')!).toMatch(/least\(9, greatest\(0/);
  });
});

describe('schema.sql — Storage · Realtime', () => {
  it('commu-media 버킷과 업로드/읽기 정책', () => {
    expect(code).toMatch(/insert into storage\.buckets[\s\S]*'commu-media'/);
    const storage = [...code.matchAll(/create policy\s+([a-z_]+)\s+on\s+storage\.objects([\s\S]*?);/g)];
    const cmds = storage.map((m) => /for\s+(select|insert|update|delete)/.exec(m[2]!)![1]);
    expect(cmds).toEqual(expect.arrayContaining(['select', 'insert']));
    for (const m of storage) expect(m[2]).toMatch(/to authenticated/);
  });

  it('supabase_realtime publication 에 주요 테이블 추가', () => {
    expect(code).toMatch(/alter publication supabase_realtime add table/);
    for (const t of ['posts', 'dm_messages', 'notices', 'investigation_logs', 'investigation_states']) {
      expect(code).toMatch(new RegExp(`'${t}'`));
    }
  });
});
