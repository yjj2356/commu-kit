-- =====================================================================
-- 자캐커뮤 키트 — Supabase 스키마 (테이블 · RLS · RPC · Storage · Realtime)
--
-- 사용법: Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run.
--         여러 번 실행해도 안전합니다(멱등). 데이터는 지워지지 않습니다.
-- 추가 설정: Authentication > Providers > Email 에서 "Confirm email" 끄기
--           (아이디는 내부적으로 아이디@commu.local 이메일로 저장됩니다)
--
-- 권한 원칙
--  · 개인 메모(memos): 작성자 본인만. 운영자(owner/admin)도 열람 불가.
--  · 둘만 보기 글: 참여 캐릭터 2인의 오너 + 운영자만.
--  · 캐릭터 승인제: 승인 전에는 목록 미노출 · 글쓰기 불가.
--  · 아카이브: 플레이어의 모든 쓰기 · 조사 중단.
--  · 조사 중 타임라인 제한(lock_timeline): 진행 중 조사 참여자는 타임라인 글쓰기 불가.
--  · 오너 대화: 전체방 + 본인 참여방만 (운영자도 타인 간 1:1 열람 불가).
--  · 조사: 초대된 참여자 + 운영자만. 공유하지 않은 발견(find)은 발견자 + 운영자만.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------

create table if not exists public.community_settings (
  id            int primary key default 1 check (id = 1),
  name          text not null default '우리 커뮤' check (char_length(name) between 1 and 40),
  subtitle      text not null default '' check (char_length(subtitle) <= 80),
  scene_text    text not null default '' check (char_length(scene_text) <= 80),
  archived      boolean not null default false,
  theme         jsonb not null default '{"logoUrl":null,"bgUrl":null,"boxBg":"#ffffff","boxAlpha":1,"boxRadius":12,"boxLine":"#111111","ink":"#111111","sub":"#5c5c5c"}'::jsonb,
  profile_fields jsonb not null default '[{"key":"age","label":"나이","unit":"세","enabled":true,"custom":false,"order":0},{"key":"sex","label":"성별","unit":"","enabled":true,"custom":false,"order":1},{"key":"height","label":"키","unit":"cm","enabled":true,"custom":false,"order":2}]'::jsonb,
  profile_show  jsonb not null default '{"aff":true,"keys":true,"quote":true}'::jsonb,
  updated_at    timestamptz not null default now()
);
insert into public.community_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  nickname    text not null check (char_length(btrim(nickname)) between 1 and 10),
  role        text not null default 'player' check (role in ('owner','admin','player')),
  prefs       jsonb not null default '{"reply":true,"tag":true,"dm":true,"inv":true,"push":false,"fold":true}'::jsonb,
  created_at  timestamptz not null default now()
);
-- 대표 운영자는 한 명
create unique index if not exists profiles_single_owner on public.profiles (role) where role = 'owner';

create table if not exists public.invite_codes (
  id          text primary key default gen_random_uuid()::text,
  code        text not null unique check (code ~ '^[A-Z0-9-]{4,32}$'),
  used_count  int not null default 0 check (used_count >= 0),
  max_uses    int not null default 1 check (max_uses between 1 and 999),
  expires_at  timestamptz,
  revoked     boolean not null default false,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create or replace function public.text_items_max_len(arr text[], max_len int)
returns boolean language sql immutable as $$
  select coalesce(bool_and(char_length(x) between 1 and max_len), true) from unnest(arr) as x;
$$;

create table if not exists public.characters (
  id             text primary key default gen_random_uuid()::text,
  owner_user_id  uuid references public.profiles(id) on delete cascade,
  kind           text not null default 'pc' check (kind in ('pc','npc')),
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  name           text not null check (char_length(btrim(name)) between 1 and 12),
  aff            text not null default '' check (char_length(aff) <= 16),
  age            text not null default '' check (char_length(age) <= 4),
  sex            text not null default '' check (char_length(sex) <= 8),
  height         text not null default '' check (char_length(height) <= 4),
  custom_values  jsonb not null default '{}'::jsonb,
  keys           text[] not null default '{}' check (cardinality(keys) <= 3 and public.text_items_max_len(keys, 8)),
  quote          text not null default '' check (char_length(quote) <= 40),
  image          jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint characters_owner_kind check ((kind = 'npc' and owner_user_id is null) or (kind = 'pc' and owner_user_id is not null))
);
-- 오너 한 명당 활동(승인/대기) PC 하나
create unique index if not exists characters_one_pc_per_owner on public.characters (owner_user_id)
  where kind = 'pc' and status <> 'rejected';

create table if not exists public.posts (
  id              text primary key default gen_random_uuid()::text,
  parent_id       text references public.posts(id) on delete cascade,
  type            text not null default 'post' check (type in ('post','narr','npc','note')),
  author_user_id  uuid references public.profiles(id) on delete set null,
  author_char_id  text references public.characters(id) on delete set null,
  text            text not null default '' check (char_length(text) <= 20000),
  images          text[] not null default '{}' check (cardinality(images) <= 4),
  link            jsonb,
  opts            text[] not null default '{}' check (cardinality(opts) <= 12),
  priv_char_ids   text[] not null default '{}' check (cardinality(priv_char_ids) in (0, 2)),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  constraint posts_not_empty check (char_length(btrim(text)) > 0 or cardinality(images) > 0)
);
create index if not exists posts_parent_idx on public.posts (parent_id);
create index if not exists posts_created_idx on public.posts (created_at desc);

create table if not exists public.post_reads (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  thread_id     text not null references public.posts(id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (user_id, thread_id)
);

create table if not exists public.memos (
  owner_user_id   uuid not null references public.profiles(id) on delete cascade,
  target_char_id  text not null references public.characters(id) on delete cascade,
  content         text not null default '' check (char_length(content) <= 2000),
  updated_at      timestamptz not null default now(),
  primary key (owner_user_id, target_char_id)
);

create table if not exists public.dm_rooms (
  id           text primary key default gen_random_uuid()::text,
  is_all_room  boolean not null default false,
  created_at   timestamptz not null default now()
);
create unique index if not exists dm_rooms_single_all on public.dm_rooms (is_all_room) where is_all_room;

create table if not exists public.dm_participants (
  room_id  text not null references public.dm_rooms(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (room_id, user_id)
);

create table if not exists public.dm_messages (
  id              text primary key default gen_random_uuid()::text,
  room_id         text not null references public.dm_rooms(id) on delete cascade,
  sender_user_id  uuid references public.profiles(id) on delete set null,
  text            text not null default '' check (char_length(text) <= 5000),
  images          text[] not null default '{}' check (cardinality(images) <= 4),
  created_at      timestamptz not null default now(),
  constraint dm_messages_not_empty check (char_length(btrim(text)) > 0 or cardinality(images) > 0)
);
create index if not exists dm_messages_room_idx on public.dm_messages (room_id, created_at);

create table if not exists public.dm_reads (
  room_id       text not null references public.dm_rooms(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.notices (
  id              text primary key default gen_random_uuid()::text,
  pinned          boolean not null default false,
  title           text not null check (char_length(btrim(title)) between 1 and 40),
  text            text not null default '',
  author_user_id  uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.floor_maps (
  id          text primary key default gen_random_uuid()::text,
  name        text not null check (char_length(btrim(name)) between 1 and 20),
  grid_w      int not null default 24 check (grid_w between 4 and 60),
  grid_h      int not null default 14 check (grid_h between 4 and 60),
  ready       boolean not null default false,
  floors      jsonb not null default '[]'::jsonb check (jsonb_typeof(floors) = 'array'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.investigation_sessions (
  id                    text primary key default gen_random_uuid()::text,
  name                  text not null check (char_length(btrim(name)) between 1 and 40),
  map_id                text not null references public.floor_maps(id) on delete restrict,
  phase                 text not null default 'scheduled' check (phase in ('scheduled','live','ended')),
  default_ap            int not null default 5 check (default_ap between 0 and 9),
  starts_at             timestamptz,
  ends_at               timestamptz,
  lock_timeline         boolean not null default false,
  participant_char_ids  text[] not null default '{}',
  created_at            timestamptz not null default now(),
  constraint investigation_sessions_time check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create table if not exists public.investigation_states (
  session_id        text not null references public.investigation_sessions(id) on delete cascade,
  char_id           text not null references public.characters(id) on delete cascade,
  ap                int not null default 0 check (ap between 0 and 9),
  max_ap            int not null default 0 check (max_ap between 0 and 9),
  floor_id          text,
  room_id           text,
  bag               jsonb not null default '[]'::jsonb,
  done_target_keys  text[] not null default '{}',
  primary key (session_id, char_id)
);

create table if not exists public.investigation_logs (
  id               text primary key default gen_random_uuid()::text,
  session_id       text not null references public.investigation_sessions(id) on delete cascade,
  kind             text not null check (kind in ('narr','find','sys','chat')),
  author_user_id   uuid references public.profiles(id) on delete set null,
  author_char_id   text,
  label            text,
  text             text not null default '' check (char_length(text) <= 5000),
  images           text[] not null default '{}' check (cardinality(images) <= 4),
  shared           boolean not null default false,
  target_char_ids  text[] not null default '{}',
  created_at       timestamptz not null default now()
);
create index if not exists investigation_logs_session_idx on public.investigation_logs (session_id, created_at);

-- ---------------------------------------------------------------------
-- 2. 도우미 함수 (RLS 안에서 쓰므로 SECURITY DEFINER — 재귀 없이 판정)
-- ---------------------------------------------------------------------

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','admin') from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_archived()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select archived from public.community_settings where id = 1), false);
$$;

-- 승인된 내 PC id 목록
create or replace function public.my_char_ids()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.characters
  where owner_user_id = auth.uid() and kind = 'pc' and status = 'approved';
$$;

-- 진행 중(시각 반영) 조사인가 — 프론트 effectivePhase() 와 같은 판정
create or replace function public.session_open(p_session_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select phase <> 'ended'
       and (ends_at is null or now() < ends_at)
       and (phase = 'live' or (starts_at is not null and starts_at <= now()))
    from public.investigation_sessions where id = p_session_id
  ), false);
$$;

create or replace function public.is_session_participant(p_session_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.investigation_sessions
    where id = p_session_id and participant_char_ids && public.my_char_ids()
  );
$$;

create or replace function public.can_view_session(p_session_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff() or public.is_session_participant(p_session_id);
$$;

-- 진행 중이며 타임라인 제한이 켜진 조사에 내가 참여 중인가
create or replace function public.timeline_locked_for_me()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.investigation_sessions s
    where s.lock_timeline
      and s.participant_char_ids && public.my_char_ids()
      and public.session_open(s.id)
  );
$$;

-- 타임라인 글쓰기를 막는 이유 (없으면 null): ARCHIVED | NOT_APPROVED | TIMELINE_LOCKED
create or replace function public.timeline_block_reason()
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return 'NOT_AUTHENTICATED'; end if;
  if public.is_staff() then return null; end if;
  if public.is_archived() then return 'ARCHIVED'; end if;
  if cardinality(public.my_char_ids()) = 0 then return 'NOT_APPROVED'; end if;
  if public.timeline_locked_for_me() then return 'TIMELINE_LOCKED'; end if;
  return null;
end $$;

create or replace function public.can_access_dm_room(p_room_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dm_rooms where id = p_room_id and is_all_room)
      or exists (select 1 from public.dm_participants where room_id = p_room_id and user_id = auth.uid());
$$;

create or replace function public.map_is_ready(p_map_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ready from public.floor_maps where id = p_map_id), false);
$$;

-- ---------------------------------------------------------------------
-- 3. 트리거
-- ---------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['community_settings','characters','posts','notices','floor_maps'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- 커뮤 설정: 아카이브 전환은 대표 운영자만
create or replace function public.guard_community_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.archived is distinct from old.archived and not public.is_owner() and auth.uid() is not null then
    raise exception 'FORBIDDEN: 아카이브 전환은 대표 운영자만';
  end if;
  return new;
end $$;
drop trigger if exists community_settings_guard on public.community_settings;
create trigger community_settings_guard before update on public.community_settings
  for each row execute function public.guard_community_settings();

-- 프로필: 본인 수정 시 아이디 · 역할 · 생성일은 바꿀 수 없음 (역할은 set_member_role RPC 로만)
create or replace function public.guard_profiles()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and current_user = 'authenticated' then
    new.id := old.id;
    new.username := old.username;
    new.role := old.role;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profiles();

-- 캐릭터: 플레이어는 상태 · 종류 · 오너를 바꿀 수 없고, 반려된 캐릭터를 고치면 다시 승인 대기
create or replace function public.guard_characters()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    new.kind := old.kind;
    new.owner_user_id := old.owner_user_id;
    new.status := case when old.status = 'rejected' then 'pending' else old.status end;
  end if;
  new.created_at := old.created_at;
  return new;
end $$;
drop trigger if exists characters_guard on public.characters;
create trigger characters_guard before update on public.characters
  for each row execute function public.guard_characters();

-- 글 작성: 답글은 한 단계만, 비공개 루트의 답글은 비공개 참여자 상속, 작성자 형식 검증
create or replace function public.prepare_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_parent public.posts;
begin
  if new.parent_id is not null then
    select * into v_parent from public.posts where id = new.parent_id and deleted_at is null;
    if not found then raise exception 'NOT_FOUND: 원글'; end if;
    if v_parent.parent_id is not null then raise exception 'VALIDATION: 답글에는 답글을 달 수 없습니다'; end if;
    if cardinality(v_parent.priv_char_ids) > 0 then new.priv_char_ids := v_parent.priv_char_ids; end if;
  end if;
  if new.type in ('narr','note') then
    new.author_char_id := null;
  elsif new.type = 'npc' then
    if not exists (select 1 from public.characters where id = new.author_char_id and kind = 'npc') then
      raise exception 'VALIDATION: NPC를 골라 주세요';
    end if;
  elsif new.author_char_id is null then
    raise exception 'VALIDATION: 캐릭터를 골라 주세요';
  end if;
  if cardinality(new.priv_char_ids) > 0 and exists (
    select 1 from unnest(new.priv_char_ids) x where not exists (select 1 from public.characters c where c.id = x and c.kind = 'pc')
  ) then
    raise exception 'VALIDATION: 둘만 보기 상대';
  end if;
  new.deleted_at := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists posts_prepare on public.posts;
create trigger posts_prepare before insert on public.posts
  for each row execute function public.prepare_post();

-- 글 수정: 본문 · 이미지 · 링크 · 선택지만 바꿀 수 있음 (삭제는 soft_delete_post RPC)
-- 클라이언트(authenticated)의 직접 수정에만 적용 — FK on delete set null · RPC 내부 갱신은 통과
create or replace function public.guard_post_update()
returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' then
    new.id := old.id;
    new.parent_id := old.parent_id;
    new.type := old.type;
    new.author_user_id := old.author_user_id;
    new.author_char_id := old.author_char_id;
    new.priv_char_ids := old.priv_char_ids;
    new.created_at := old.created_at;
    new.deleted_at := old.deleted_at;
  end if;
  return new;
end $$;
drop trigger if exists posts_guard_update on public.posts;
create trigger posts_guard_update before update on public.posts
  for each row execute function public.guard_post_update();

-- 조사 세션: 참여자 상태 행 자동 생성 (첫 방, 기본 행동권)
create or replace function public.sync_investigation_states()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_floors jsonb;
  v_floor text;
  v_room text;
begin
  select floors into v_floors from public.floor_maps where id = new.map_id;
  select f.val->>'id', f.val->'rooms'->0->>'id' into v_floor, v_room
  from jsonb_array_elements(coalesce(v_floors, '[]'::jsonb)) with ordinality as f(val, ord)
  where jsonb_array_length(coalesce(f.val->'rooms', '[]'::jsonb)) > 0
  order by f.ord limit 1;
  if v_floor is null then
    select f.val->>'id' into v_floor from jsonb_array_elements(coalesce(v_floors, '[]'::jsonb)) with ordinality as f(val, ord) order by f.ord limit 1;
  end if;
  insert into public.investigation_states (session_id, char_id, ap, max_ap, floor_id, room_id)
  select new.id, c, new.default_ap, new.default_ap, v_floor, v_room
  from unnest(new.participant_char_ids) as c
  where exists (select 1 from public.characters where id = c)
  on conflict (session_id, char_id) do nothing;
  return new;
end $$;
drop trigger if exists investigation_sessions_sync on public.investigation_sessions;
create trigger investigation_sessions_sync after insert or update of participant_char_ids, map_id on public.investigation_sessions
  for each row execute function public.sync_investigation_states();

-- ---------------------------------------------------------------------
-- 4. RLS (모든 테이블 활성화)
-- ---------------------------------------------------------------------

alter table public.community_settings     enable row level security;
alter table public.profiles               enable row level security;
alter table public.invite_codes           enable row level security;
alter table public.characters             enable row level security;
alter table public.posts                  enable row level security;
alter table public.post_reads             enable row level security;
alter table public.memos                  enable row level security;
alter table public.dm_rooms               enable row level security;
alter table public.dm_participants        enable row level security;
alter table public.dm_messages            enable row level security;
alter table public.dm_reads               enable row level security;
alter table public.notices                enable row level security;
alter table public.floor_maps             enable row level security;
alter table public.investigation_sessions enable row level security;
alter table public.investigation_states   enable row level security;
alter table public.investigation_logs     enable row level security;

-- 테이블 접근 권한을 직접 준다. 프로젝트 만들 때 "Grant API access to new tables
-- automatically" 를 껐어도 동작하게 하기 위함. 실제로 누가 무엇을 보는지는 위 RLS 정책이 막는다.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- community_settings: 누구나 읽기(로그인 화면 로고·테마), 운영자 수정
drop policy if exists community_settings_select on public.community_settings;
create policy community_settings_select on public.community_settings for select to anon, authenticated using (true);
drop policy if exists community_settings_update on public.community_settings;
create policy community_settings_update on public.community_settings for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- profiles: 로그인 사용자 읽기, 본인만 수정(별명·알림 설정). 생성은 RPC 로만.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (true);
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- invite_codes: 운영자만
drop policy if exists invite_codes_staff on public.invite_codes;
create policy invite_codes_staff on public.invite_codes for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- characters
drop policy if exists characters_select on public.characters;
create policy characters_select on public.characters for select to authenticated
  using (status = 'approved' or owner_user_id = auth.uid() or public.is_staff());
drop policy if exists characters_insert on public.characters;
create policy characters_insert on public.characters for insert to authenticated
  with check (
    public.is_staff()
    or (owner_user_id = auth.uid() and kind = 'pc' and status = 'pending' and not public.is_archived())
  );
drop policy if exists characters_update on public.characters;
create policy characters_update on public.characters for update to authenticated
  using (public.is_staff() or (owner_user_id = auth.uid() and kind = 'pc' and not public.is_archived()))
  with check (public.is_staff() or (owner_user_id = auth.uid() and kind = 'pc' and not public.is_archived()));
drop policy if exists characters_delete on public.characters;
create policy characters_delete on public.characters for delete to authenticated
  using (public.is_staff() or (owner_user_id = auth.uid() and status <> 'approved'));

-- posts
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts for select to authenticated
  using (
    deleted_at is null
    and (
      cardinality(priv_char_ids) = 0
      or public.is_staff()
      or priv_char_ids && public.my_char_ids()
    )
  );
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated
  with check (
    author_user_id = auth.uid()
    and (
      public.is_staff()
      or (
        type = 'post'
        and public.timeline_block_reason() is null
        and author_char_id = any(public.my_char_ids())
        and (cardinality(priv_char_ids) = 0 or author_char_id = any(priv_char_ids))
      )
    )
  );
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update to authenticated
  using (public.is_staff() or (author_user_id = auth.uid() and not public.is_archived()))
  with check (public.is_staff() or (author_user_id = auth.uid() and not public.is_archived()));
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated
  using (public.is_staff() or (author_user_id = auth.uid() and not public.is_archived()));

-- post_reads: 본인 것만
drop policy if exists post_reads_own on public.post_reads;
create policy post_reads_own on public.post_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- memos: 작성자 본인만 (운영자 예외 없음 — 확정 정책)
drop policy if exists memos_select_own on public.memos;
create policy memos_select_own on public.memos for select to authenticated
  using (auth.uid() = owner_user_id);
drop policy if exists memos_insert_own on public.memos;
create policy memos_insert_own on public.memos for insert to authenticated
  with check (auth.uid() = owner_user_id);
drop policy if exists memos_update_own on public.memos;
create policy memos_update_own on public.memos for update to authenticated
  using (auth.uid() = owner_user_id) with check (auth.uid() = owner_user_id);
drop policy if exists memos_delete_own on public.memos;
create policy memos_delete_own on public.memos for delete to authenticated
  using (auth.uid() = owner_user_id);

-- dm_rooms / dm_participants / dm_messages / dm_reads: 전체방 또는 내가 참여한 방만 (운영자 예외 없음)
drop policy if exists dm_rooms_select on public.dm_rooms;
create policy dm_rooms_select on public.dm_rooms for select to authenticated
  using (public.can_access_dm_room(id));
drop policy if exists dm_participants_select on public.dm_participants;
create policy dm_participants_select on public.dm_participants for select to authenticated
  using (public.can_access_dm_room(room_id));
drop policy if exists dm_messages_select on public.dm_messages;
create policy dm_messages_select on public.dm_messages for select to authenticated
  using (public.can_access_dm_room(room_id));
drop policy if exists dm_messages_insert on public.dm_messages;
create policy dm_messages_insert on public.dm_messages for insert to authenticated
  with check (
    sender_user_id = auth.uid()
    and public.can_access_dm_room(room_id)
    and (public.is_staff() or not public.is_archived())
  );
drop policy if exists dm_reads_own on public.dm_reads;
create policy dm_reads_own on public.dm_reads for all to authenticated
  using (user_id = auth.uid() and public.can_access_dm_room(room_id))
  with check (user_id = auth.uid() and public.can_access_dm_room(room_id));

-- notices: 로그인 사용자 읽기, 운영자 쓰기
drop policy if exists notices_select on public.notices;
create policy notices_select on public.notices for select to authenticated using (true);
drop policy if exists notices_write on public.notices;
create policy notices_write on public.notices for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- floor_maps: 운영자만 (플레이어는 investigation_map RPC 로 지문·비밀번호가 빠진 도면만 받음)
drop policy if exists floor_maps_staff on public.floor_maps;
create policy floor_maps_staff on public.floor_maps for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- investigation_sessions: 초대된 참여자 + 운영자 읽기, 운영자 쓰기(확정된 평면도만)
drop policy if exists investigation_sessions_select on public.investigation_sessions;
create policy investigation_sessions_select on public.investigation_sessions for select to authenticated
  using (public.is_staff() or participant_char_ids && public.my_char_ids());
drop policy if exists investigation_sessions_insert on public.investigation_sessions;
create policy investigation_sessions_insert on public.investigation_sessions for insert to authenticated
  with check (public.is_staff() and public.map_is_ready(map_id));
drop policy if exists investigation_sessions_update on public.investigation_sessions;
create policy investigation_sessions_update on public.investigation_sessions for update to authenticated
  using (public.is_staff()) with check (public.is_staff() and public.map_is_ready(map_id));
drop policy if exists investigation_sessions_delete on public.investigation_sessions;
create policy investigation_sessions_delete on public.investigation_sessions for delete to authenticated
  using (public.is_staff());

-- investigation_states: 운영자 전체, 참여자는 자기 캐릭터 상태만 (다른 사람 위치는 investigation_positions RPC)
-- 변경은 RPC(investigation_move / investigation_look / admin_adjust_ap)로만
drop policy if exists investigation_states_select on public.investigation_states;
create policy investigation_states_select on public.investigation_states for select to authenticated
  using (public.is_staff() or (char_id = any(public.my_char_ids()) and public.is_session_participant(session_id)));

-- investigation_logs: 참여자 + 운영자. 공유 안 한 발견은 발견자 + 운영자만. 대상 지정 로그는 대상 + 작성자 + 운영자.
drop policy if exists investigation_logs_select on public.investigation_logs;
create policy investigation_logs_select on public.investigation_logs for select to authenticated
  using (
    public.is_staff()
    or (
      public.is_session_participant(session_id)
      and (kind <> 'find' or shared or author_user_id = auth.uid())
      and (cardinality(target_char_ids) = 0 or author_user_id = auth.uid() or target_char_ids && public.my_char_ids())
    )
  );
-- 채팅만 직접 쓰기 허용 (발견·이동·지문은 RPC)
drop policy if exists investigation_logs_insert_chat on public.investigation_logs;
create policy investigation_logs_insert_chat on public.investigation_logs for insert to authenticated
  with check (
    kind = 'chat'
    and author_user_id = auth.uid()
    and shared = false
    and cardinality(target_char_ids) = 0
    and (
      (public.is_staff() and author_char_id is null)
      or (
        not public.is_archived()
        and public.session_open(session_id)
        and author_char_id = any(public.my_char_ids())
        and exists (select 1 from public.investigation_sessions s where s.id = session_id and author_char_id = any(s.participant_char_ids))
      )
    )
  );

-- ---------------------------------------------------------------------
-- 5. RPC (모두 SECURITY DEFINER + search_path = public 고정)
-- ---------------------------------------------------------------------

-- 최초 셋업 여부 (로그인 전 호출 가능)
create or replace function public.has_any_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where role = 'owner');
$$;

create or replace function public.ensure_all_room()
returns text language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  select id into v_id from public.dm_rooms where is_all_room limit 1;
  if v_id is null then
    insert into public.dm_rooms (is_all_room) values (true) returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.check_signup_identity(p_username text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select email into v_email from auth.users where id = auth.uid();
  -- 내부 이메일(아이디@commu.local)로 만든 계정은 아이디가 이메일과 같아야 한다
  if v_email ilike '%@commu.local' and lower(split_part(v_email, '@', 1)) <> p_username then
    raise exception 'VALIDATION: 아이디가 로그인 계정과 다릅니다';
  end if;
end $$;

-- 대표 운영자 만들기: 프로필이 하나도 없을 때만
create or replace function public.bootstrap_owner(p_username text, p_nickname text, p_community_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_username text := lower(btrim(p_username));
  v_profile public.profiles;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtext('commu_bootstrap_owner'));
  if exists (select 1 from public.profiles) then raise exception 'ALREADY_BOOTSTRAPPED'; end if;
  if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'VALIDATION: 아이디'; end if;
  if char_length(btrim(coalesce(p_nickname, ''))) not between 1 and 10 then raise exception 'VALIDATION: 오너 별명'; end if;
  if char_length(btrim(coalesce(p_community_name, ''))) not between 1 and 40 then raise exception 'VALIDATION: 커뮤 이름'; end if;
  perform public.check_signup_identity(v_username);

  insert into public.profiles (id, username, nickname, role)
  values (v_uid, v_username, btrim(p_nickname), 'owner')
  returning * into v_profile;

  insert into public.community_settings (id, name) values (1, btrim(p_community_name))
  on conflict (id) do update set name = excluded.name;

  insert into public.dm_participants (room_id, user_id) values (public.ensure_all_room(), v_uid)
  on conflict do nothing;

  return to_jsonb(v_profile);
end $$;

-- 가입 코드로 가입: 코드 검증(미폐기·미만료·한도 미만) + 사용 횟수 원자적 증가 + 플레이어 프로필 + 전체방 참여
create or replace function public.register_with_invite_code(p_code text, p_username text, p_nickname text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_username text := lower(btrim(p_username));
  v_code public.invite_codes;
  v_profile public.profiles;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if exists (select 1 from public.profiles where id = v_uid) then raise exception 'ALREADY_REGISTERED'; end if;
  if public.is_archived() then raise exception 'ARCHIVED'; end if;
  if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'VALIDATION: 아이디'; end if;
  if char_length(btrim(coalesce(p_nickname, ''))) not between 1 and 10 then raise exception 'VALIDATION: 오너 별명'; end if;
  perform public.check_signup_identity(v_username);
  if exists (select 1 from public.profiles where username = v_username) then raise exception 'USERNAME_TAKEN'; end if;

  select * into v_code from public.invite_codes where code = upper(btrim(p_code)) for update;
  if not found
     or v_code.revoked
     or (v_code.expires_at is not null and v_code.expires_at <= now())
     or v_code.used_count >= v_code.max_uses then
    raise exception 'INVALID_INVITE';
  end if;
  update public.invite_codes set used_count = used_count + 1 where id = v_code.id;

  insert into public.profiles (id, username, nickname, role)
  values (v_uid, v_username, btrim(p_nickname), 'player')
  returning * into v_profile;

  insert into public.dm_participants (room_id, user_id) values (public.ensure_all_room(), v_uid)
  on conflict do nothing;

  return to_jsonb(v_profile);
end $$;

-- 탈퇴: 글은 지움 처리, 캐릭터 · 메모 · 읽음 · 대화 참여 삭제, Auth 계정 삭제. 대표 운영자는 불가.
create or replace function public.withdraw_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role = 'owner' then raise exception 'OWNER_CANNOT_WITHDRAW'; end if;
  update public.posts set deleted_at = now() where author_user_id = v_uid and deleted_at is null;
  delete from public.characters where owner_user_id = v_uid;
  delete from public.profiles where id = v_uid;   -- memos / reads / dm_participants 등은 cascade
  begin
    delete from auth.users where id = v_uid;
  exception when insufficient_privilege then
    null; -- 권한이 없으면 Auth 계정만 남는다(프로필이 없어 로그인해도 쓸 수 없음)
  end;
end $$;

-- 대표 운영자: 운영자 지정 / 해제
create or replace function public.set_member_role(p_user_id uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_profile public.profiles;
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if p_role not in ('admin','player') then raise exception 'VALIDATION: 역할'; end if;
  select * into v_profile from public.profiles where id = p_user_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_profile.role = 'owner' then raise exception 'FORBIDDEN: 대표 운영자'; end if;
  update public.profiles set role = p_role where id = p_user_id returning * into v_profile;
  return to_jsonb(v_profile);
end $$;

-- 1:1 오너 대화 열기 (없으면 만든다). 플레이어 → 운영자 문의도 이것으로.
create or replace function public.open_direct_dm(p_target uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_room text;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_target = v_uid or not exists (select 1 from public.profiles where id = p_target) then
    raise exception 'VALIDATION: 대화 상대';
  end if;
  if not public.is_staff() and public.is_archived() then raise exception 'ARCHIVED'; end if;
  select r.id into v_room
  from public.dm_rooms r
  where not r.is_all_room
    and exists (select 1 from public.dm_participants where room_id = r.id and user_id = v_uid)
    and exists (select 1 from public.dm_participants where room_id = r.id and user_id = p_target)
    and (select count(*) from public.dm_participants where room_id = r.id) = 2
  limit 1;
  if v_room is null then
    insert into public.dm_rooms (is_all_room) values (false) returning id into v_room;
    insert into public.dm_participants (room_id, user_id) values (v_room, v_uid), (v_room, p_target);
  end if;
  return v_room;
end $$;

-- 글 지우기 (루트를 지우면 답글도). 작성자 또는 운영자, 아카이브 중 플레이어 불가.
create or replace function public.soft_delete_post(p_post_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_post public.posts;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_post from public.posts where id = p_post_id and deleted_at is null;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.is_staff() then
    if cardinality(v_post.priv_char_ids) > 0 and not (v_post.priv_char_ids && public.my_char_ids()) then raise exception 'NOT_FOUND'; end if;
    if v_post.author_user_id is distinct from auth.uid() then raise exception 'FORBIDDEN'; end if;
    if public.is_archived() then raise exception 'ARCHIVED'; end if;
  end if;
  update public.posts set deleted_at = now()
  where (id = p_post_id or parent_id = p_post_id) and deleted_at is null;
end $$;

-- 플레이어용 평면도 (조사 결과 지문 · 비밀번호 · 보상 제외)
create or replace function public.investigation_map(p_session_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_map public.floor_maps;
begin
  if not public.can_view_session(p_session_id) then raise exception 'NOT_FOUND'; end if;
  select m.* into v_map from public.floor_maps m join public.investigation_sessions s on s.map_id = m.id where s.id = p_session_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object(
    'id', v_map.id, 'name', v_map.name, 'gridW', v_map.grid_w, 'gridH', v_map.grid_h,
    'floors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fl.val->>'id',
        'name', fl.val->>'name',
        'needItem', nullif(btrim(coalesce(fl.val->>'needItem', '')), ''),
        'bgImageUrl', fl.val->>'bgImageUrl',
        'rooms', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', rm.val->>'id',
            'name', rm.val->>'name',
            'x', (rm.val->>'x')::int, 'y', (rm.val->>'y')::int, 'w', (rm.val->>'w')::int, 'h', (rm.val->>'h')::int,
            'needItem', nullif(btrim(coalesce(rm.val->>'needItem', '')), ''),
            'targets', coalesce((
              select jsonb_agg(jsonb_build_object(
                'index', tg.ord - 1,
                'name', tg.val->>'name',
                'hasPassword', coalesce(btrim(tg.val->>'password'), '') <> ''
              ) order by tg.ord)
              from jsonb_array_elements(coalesce(rm.val->'targets', '[]'::jsonb)) with ordinality as tg(val, ord)
            ), '[]'::jsonb)
          ) order by rm.ord)
          from jsonb_array_elements(coalesce(fl.val->'rooms', '[]'::jsonb)) with ordinality as rm(val, ord)
        ), '[]'::jsonb)
      ) order by fl.ord)
      from jsonb_array_elements(v_map.floors) with ordinality as fl(val, ord)
    ), '[]'::jsonb)
  );
end $$;

-- 같이 조사하는 사람들의 현재 위치 (가방은 제외)
create or replace function public.investigation_positions(p_session_id text)
returns table (char_id text, floor_id text, room_id text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_session(p_session_id) then raise exception 'NOT_FOUND'; end if;
  return query
    select st.char_id, st.floor_id, st.room_id
    from public.investigation_states st
    join public.investigation_sessions s on s.id = st.session_id
    where st.session_id = p_session_id and st.char_id = any(s.participant_char_ids);
end $$;

-- 조사 RPC 공통: 진행 중 조사의 내 캐릭터 상태를 잠그고 가져온다
create or replace function public.investigation_my_state(p_session_id text)
returns public.investigation_states language plpgsql security definer set search_path = public as $$
declare
  v_session public.investigation_sessions;
  v_char text;
  v_state public.investigation_states;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if public.is_archived() then raise exception 'ARCHIVED'; end if;
  select * into v_session from public.investigation_sessions where id = p_session_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select c into v_char from unnest(v_session.participant_char_ids) as c where c = any(public.my_char_ids()) limit 1;
  if v_char is null then raise exception 'FORBIDDEN'; end if;
  if not public.session_open(p_session_id) then raise exception 'SESSION_CLOSED'; end if;
  select * into v_state from public.investigation_states where session_id = p_session_id and char_id = v_char for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_state;
end $$;

-- 방 이동: 층/방 잠금 아이템 확인, 행동권 소모 없음, 이동 기록
create or replace function public.investigation_move(p_session_id text, p_floor_id text, p_room_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_state public.investigation_states;
  v_floors jsonb;
  v_floor jsonb;
  v_room jsonb;
  v_items text[];
  v_need text;
  v_char_name text;
begin
  v_state := public.investigation_my_state(p_session_id);
  select m.floors into v_floors from public.floor_maps m join public.investigation_sessions s on s.map_id = m.id where s.id = p_session_id;
  select f.val into v_floor from jsonb_array_elements(coalesce(v_floors, '[]'::jsonb)) as f(val) where f.val->>'id' = p_floor_id;
  if v_floor is null then raise exception 'NOT_FOUND: 층'; end if;
  select r.val into v_room from jsonb_array_elements(coalesce(v_floor->'rooms', '[]'::jsonb)) as r(val) where r.val->>'id' = p_room_id;
  if v_room is null then raise exception 'NOT_FOUND: 방'; end if;

  select coalesce(array_agg(b.val->>'name'), '{}') into v_items from jsonb_array_elements(v_state.bag) as b(val);
  v_need := nullif(btrim(coalesce(v_floor->>'needItem', '')), '');
  if v_need is not null and not (v_need = any(v_items)) then raise exception 'LOCKED: %', v_need; end if;
  v_need := nullif(btrim(coalesce(v_room->>'needItem', '')), '');
  if v_need is not null and not (v_need = any(v_items)) then raise exception 'LOCKED: %', v_need; end if;

  update public.investigation_states
     set floor_id = p_floor_id, room_id = p_room_id
   where session_id = v_state.session_id and char_id = v_state.char_id
  returning * into v_state;

  select name into v_char_name from public.characters where id = v_state.char_id;
  insert into public.investigation_logs (session_id, kind, author_user_id, author_char_id, text)
  values (p_session_id, 'sys', auth.uid(), v_state.char_id, v_char_name || ' → ' || (v_room->>'name'));

  return to_jsonb(v_state);
end $$;

-- 조사하기: 행동권 1 이상 + 중복 확인, 비밀번호 오답은 예외(행동권 그대로),
-- 성공 시 행동권 -1 · 완료 표시 · 나만 보이는 발견 기록 · 보상 아이템 + 획득 기록
create or replace function public.investigation_look(p_session_id text, p_target_index int, p_password text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_state public.investigation_states;
  v_floors jsonb;
  v_room jsonb;
  v_target jsonb;
  v_key text;
  v_pw text;
  v_reward text;
  v_item jsonb := null;
  v_log public.investigation_logs;
begin
  v_state := public.investigation_my_state(p_session_id);
  select m.floors into v_floors from public.floor_maps m join public.investigation_sessions s on s.map_id = m.id where s.id = p_session_id;
  select r.val into v_room
  from jsonb_array_elements(coalesce(v_floors, '[]'::jsonb)) as f(val),
       jsonb_array_elements(coalesce(f.val->'rooms', '[]'::jsonb)) as r(val)
  where f.val->>'id' = v_state.floor_id and r.val->>'id' = v_state.room_id;
  if v_room is null then raise exception 'NOT_FOUND: 방'; end if;
  v_target := v_room->'targets'->p_target_index;
  if p_target_index < 0 or v_target is null then raise exception 'NOT_FOUND: 조사 대상'; end if;

  v_key := (v_room->>'id') || ':' || p_target_index;
  if v_key = any(v_state.done_target_keys) then raise exception 'ALREADY_DONE'; end if;
  if v_state.ap < 1 then raise exception 'NO_AP'; end if;
  v_pw := nullif(btrim(coalesce(v_target->>'password', '')), '');
  if v_pw is not null and btrim(coalesce(p_password, '')) <> v_pw then
    raise exception 'WRONG_PASSWORD';
  end if;

  v_reward := nullif(btrim(coalesce(v_target->>'rewardItem', '')), '');
  if v_reward is not null and not exists (select 1 from jsonb_array_elements(v_state.bag) as b(val) where b.val->>'name' = v_reward) then
    v_item := jsonb_build_object('name', v_reward, 'desc', (v_room->>'name') || ' · ' || (v_target->>'name') || '에서 찾았다');
  end if;

  update public.investigation_states
     set ap = ap - 1,
         done_target_keys = array_append(done_target_keys, v_key),
         bag = case when v_item is null then bag else bag || jsonb_build_array(v_item) end
   where session_id = v_state.session_id and char_id = v_state.char_id
  returning * into v_state;

  insert into public.investigation_logs (session_id, kind, author_user_id, author_char_id, label, text, shared)
  values (p_session_id, 'find', auth.uid(), v_state.char_id, (v_room->>'name') || ' · ' || (v_target->>'name'), coalesce(v_target->>'text', ''), false)
  returning * into v_log;

  if v_item is not null then
    insert into public.investigation_logs (session_id, kind, author_user_id, author_char_id, text, target_char_ids)
    values (p_session_id, 'sys', auth.uid(), v_state.char_id, v_reward || ' 획득', array[v_state.char_id]);
  end if;

  return jsonb_build_object('log', to_jsonb(v_log), 'state', to_jsonb(v_state), 'item', v_item);
end $$;

-- 내 발견을 모두에게 공유
create or replace function public.investigation_share_log(p_session_id text, p_log_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_log public.investigation_logs;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if public.is_archived() then raise exception 'ARCHIVED'; end if;
  if not public.is_session_participant(p_session_id) then raise exception 'NOT_FOUND'; end if;
  update public.investigation_logs set shared = true
   where id = p_log_id and session_id = p_session_id and kind = 'find' and author_user_id = auth.uid()
  returning * into v_log;
  if not found then raise exception 'NOT_FOUND'; end if;
  return to_jsonb(v_log);
end $$;

-- 운영자: 행동권 조정 (0~9, 최대치 자동 확장)
create or replace function public.admin_adjust_ap(p_session_id text, p_char_id text, p_delta int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_state public.investigation_states;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  update public.investigation_states
     set ap = least(9, greatest(0, ap + p_delta)),
         max_ap = greatest(max_ap, least(9, greatest(0, ap + p_delta)))
   where session_id = p_session_id and char_id = p_char_id
  returning * into v_state;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into public.investigation_logs (session_id, kind, author_user_id, text, target_char_ids)
  values (p_session_id, 'sys', auth.uid(),
          '행동권 ' || case when p_delta >= 0 then '+' else '' end || p_delta || ' (남은 ' || v_state.ap || ')',
          array[p_char_id]);
  return to_jsonb(v_state);
end $$;

-- 운영자: 실시간 지문 (대상 없으면 모두에게)
create or replace function public.admin_narrate(p_session_id text, p_target_char_id text, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_log public.investigation_logs;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  if btrim(coalesce(p_text, '')) = '' then raise exception 'VALIDATION: 지문을 입력해 주세요'; end if;
  if not exists (select 1 from public.investigation_sessions where id = p_session_id) then raise exception 'NOT_FOUND'; end if;
  if p_target_char_id is not null and not exists (
    select 1 from public.investigation_sessions where id = p_session_id and p_target_char_id = any(participant_char_ids)
  ) then
    raise exception 'VALIDATION: 참여자가 아닙니다';
  end if;
  insert into public.investigation_logs (session_id, kind, author_user_id, text, target_char_ids)
  values (p_session_id, 'narr', auth.uid(), p_text, case when p_target_char_id is null then '{}'::text[] else array[p_target_char_id] end)
  returning * into v_log;
  return to_jsonb(v_log);
end $$;

-- 운영자: 모두의 조사 끝내기
create or replace function public.admin_end_investigation(p_session_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_session public.investigation_sessions;
begin
  if not public.is_staff() then raise exception 'FORBIDDEN'; end if;
  update public.investigation_sessions
     set phase = 'ended',
         ends_at = case when ends_at is null or ends_at > now() then now() else ends_at end,
         starts_at = case when starts_at is not null and starts_at >= now() then now() - interval '1 second' else starts_at end
   where id = p_session_id
  returning * into v_session;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into public.investigation_logs (session_id, kind, author_user_id, text)
  values (p_session_id, 'sys', auth.uid(), '조사가 끝났다.');
  return to_jsonb(v_session);
end $$;

-- 실행 권한: 기본(PUBLIC) 회수 후 필요한 역할에만
do $$
declare f text;
begin
  foreach f in array array[
    'my_role()', 'is_staff()', 'is_owner()', 'is_archived()', 'my_char_ids()',
    'session_open(text)', 'is_session_participant(text)', 'can_view_session(text)',
    'timeline_locked_for_me()', 'timeline_block_reason()', 'can_access_dm_room(text)', 'map_is_ready(text)',
    'ensure_all_room()', 'check_signup_identity(text)',
    'bootstrap_owner(text, text, text)', 'register_with_invite_code(text, text, text)', 'withdraw_my_account()',
    'set_member_role(uuid, text)', 'open_direct_dm(uuid)', 'soft_delete_post(text)',
    'investigation_map(text)', 'investigation_positions(text)', 'investigation_my_state(text)',
    'investigation_move(text, text, text)', 'investigation_look(text, int, text)', 'investigation_share_log(text, text)',
    'admin_adjust_ap(text, text, int)', 'admin_narrate(text, text, text)', 'admin_end_investigation(text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- 내부 전용 (직접 호출 불가)
  revoke execute on function public.ensure_all_room() from authenticated;
  revoke execute on function public.check_signup_identity(text) from authenticated;
  revoke execute on function public.investigation_my_state(text) from authenticated;
end $$;
grant execute on function public.has_any_owner() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Storage: commu-media 버킷 (캐릭터 그림 · 첨부 · 로고 · 배경 · 밑그림)
--    경로 규칙: <folder>/<auth.uid()>/<파일> — folder: characters|posts|dm|investigations|community|maps
--    공개 버킷: 로그인 화면 로고/배경 표시를 위해 URL 로 읽을 수 있음 (경로는 추측 불가한 UUID)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('commu-media', 'commu-media', true, 10485760, array['image/png','image/jpeg','image/gif','image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists commu_media_read on storage.objects;
create policy commu_media_read on storage.objects for select to authenticated
  using (bucket_id = 'commu-media');

drop policy if exists commu_media_insert on storage.objects;
create policy commu_media_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'commu-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and (
      (storage.foldername(name))[1] in ('characters','posts','dm','investigations')
      or ((storage.foldername(name))[1] in ('community','maps') and public.is_staff())
    )
  );

drop policy if exists commu_media_update on storage.objects;
create policy commu_media_update on storage.objects for update to authenticated
  using (bucket_id = 'commu-media' and ((storage.foldername(name))[2] = auth.uid()::text or public.is_staff()));

drop policy if exists commu_media_delete on storage.objects;
create policy commu_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'commu-media' and ((storage.foldername(name))[2] = auth.uid()::text or public.is_staff()));

-- ---------------------------------------------------------------------
-- 7. Realtime: 변경 알림 (구독자에게는 RLS 가 그대로 적용됨)
-- ---------------------------------------------------------------------

do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array[
    'community_settings', 'profiles', 'characters', 'posts', 'dm_rooms', 'dm_messages', 'notices',
    'floor_maps', 'investigation_sessions', 'investigation_states', 'investigation_logs'
  ] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 끝. 이제 사이트에 처음 접속해 "초기 설정(대표 운영자 만들기)"을 진행하세요.
