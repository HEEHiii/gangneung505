/* ══════════════════════════════════════════════════════════════
   아직 안 올린 SQL 을 하나로 합친 파일입니다.

   쓰는 법
     Supabase → SQL Editor → New query → 이 파일 전체 붙여넣기 → Run

   여러 번 돌려도 안전합니다. 이미 올라가 있는 부분은 그냥 넘어갑니다.
   그래서 "전에 올렸던가?" 가 헷갈리면 그냥 한 번 더 돌리시면 됩니다.

   들어 있는 것
     0010  탭 통계 — 어느 탭을 얼마나 쓰는지
     0011  머문 시간 + 통계를 볼 사람 명단
     0012  사진을 지우면 파일도 진짜로 지우기
     0013  숙소·맛집 카드 수정
     0014  수정할 때 분류(식당/카페/관광)도 바꾸기
     0015  네이버 장소 검색 허가
     0016  길찾기(실제 주행시간) 허가                ← 2026-12-01 새로 추가

   ⚠ 통계는 이것만으로는 아무에게도 안 보입니다. 명단이 비어 있으니까요.
     사장님을 명단에 넣는 것은 supabase/make-me-admin.sql 로 따로 합니다.

   ⚠ 0015·0016 만으로는 아무 일도 안 일어납니다. 각각 Edge Function
     (naver-search / naver-route) 을 올리고 열쇠를 넣어야 동작합니다.
     안 올려도 지금 되는 것은 그대로 됩니다 — 검색은 쉬고, 일정은
     추정 시간으로 나옵니다. 화면에 그렇게 적힙니다.
   ══════════════════════════════════════════════════════════════ */




/* ─────────── 0010_tabstats.sql ─────────── */

-- ============================================================
--  0010 — 어느 탭을 많이 쓰는지
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  0001 ~ 0009 를 먼저 올린 뒤에 실행하세요.
--
--  안 돌려도 사이트는 그대로 돕니다. 이 함수가 없으면 세는 쪽이
--  조용히 포기하도록 만들어 두었습니다 (app/assets/store.js 의
--  tabSeen 주석 참고). 다만 돌리지 않으면 "오늘부터의 기록"이
--  쌓이지 않습니다 — 지난 일은 나중에 되살릴 수 없습니다.
-- ============================================================

-- ------------------------------------------------------------
--  탭 사용 수
--
--  ★ 여기에 "누가" 와 "어느 방" 이 없는 것은 실수가 아닙니다.
--
--    알고 싶은 것은 "정산 탭이 쓰이긴 하는가" 한 가지입니다.
--    그 답에는 방도 사람도 필요 없습니다. 반대로 room_id 를
--    하나 넣는 순간, 이 표는 "그 방 사람들이 언제 접속했는지"를
--    말해주는 접속 기록이 되고, 개인정보로 다뤄야 합니다.
--
--    그래서 날짜와 탭 이름, 숫자 하나만 둡니다. 이 표를 통째로
--    누가 가져가도 알 수 있는 것은 "11월 20일에 지도 탭이
--    40번 열렸다" 뿐입니다.
--
--  ★ 한 사람이 탭을 백 번 눌러도 하루 한 번만 셉니다.
--    세는 단위를 "눌린 횟수"로 두면 지도처럼 왔다 갔다 하게 되는
--    탭이 무조건 이깁니다. 궁금한 것은 "몇 명이 보긴 하는가"
--    이므로, 브라우저가 하루에 탭마다 한 번만 보냅니다.
-- ------------------------------------------------------------
create table if not exists app.tab_views (
  the_date date not null default current_date,
  tab      text not null,
  views    integer not null default 0,
  primary key (the_date, tab)
);

alter table app.tab_views enable row level security;
-- 정책은 하나도 만들지 않습니다 → anon·authenticated 는 직접 못 봅니다.


-- ------------------------------------------------------------
--  세기
--
--  방 토큰을 확인하는 이유는 방 때문이 아니라, 아무나 바깥에서
--  숫자를 부풀리지 못하게 하기 위해서입니다. 어느 방인지는
--  확인만 하고 버립니다.
--
--  ★ stable 을 붙이면 안 됩니다. app.room_from_token 이
--    last_used_at 을 갱신하는데, PostgREST 는 stable 함수를
--    읽기 전용 트랜잭션에서 돌려서 통째로 실패합니다.
--    (0008 에서 실제로 겪은 일입니다. tests/sql/test.sql 9.11 이 지킵니다.)
-- ------------------------------------------------------------
create or replace function public.tab_seen(p_token text, p_tab text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 토큰이 유효한지만 봅니다. 틀리면 여기서 예외가 납니다.
  perform app.room_from_token(p_token);

  -- 모르는 이름은 조용히 버립니다. 표가 쓰레기로 차지 않게.
  if p_tab is null or p_tab not in ('stay', 'food', 'plan', 'money', 'photo') then
    return;
  end if;

  insert into app.tab_views as t (the_date, tab, views)
  values (current_date, p_tab, 1)
  on conflict (the_date, tab) do update
    set views = t.views + 1;
end
$$;


-- ------------------------------------------------------------
--  보기 — 로그인한 사람만
--
--  숫자 자체는 비밀이 아니지만, 서비스 상태를 아무나 들여다볼
--  이유도 없어서 로그인 뒤에 둡니다.
-- ------------------------------------------------------------
-- 0011 이 돌려주는 칸을 늘립니다. 이 파일을 다시 Run 해도 부딪히지
-- 않도록 먼저 지웁니다 (Postgres 는 반환 모양이 달라지면 거부합니다).
drop function if exists public.tab_report(integer);

create or replace function public.tab_report(p_days integer default 30)
returns table (tab text, views bigint, first_day date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if auth.uid() is null then
    raise exception 'login required' using errcode = '42501';
  end if;

  return query
    select t.tab, sum(t.views)::bigint, min(t.the_date)
      from app.tab_views t
     where t.the_date > current_date - v_days
     group by t.tab
     order by 2 desc;
end
$$;


-- ------------------------------------------------------------
--  권한
-- ------------------------------------------------------------
revoke execute on function public.tab_seen(text, text) from public;
revoke execute on function public.tab_report(integer)  from public;

grant execute on function public.tab_seen(text, text) to anon, authenticated;
grant execute on function public.tab_report(integer)  to authenticated;



/* ─────────── 0011_tabtime.sql ─────────── */

-- ============================================================
--  0011 — 탭에 얼마나 머무는지, 그리고 통계는 나만 보기
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  0010 을 먼저 올린 뒤에 실행하세요.
-- ============================================================

-- ------------------------------------------------------------
--  통계를 볼 수 있는 사람
--
--  0010 에서는 "로그인한 사람이면 누구나" 였습니다. 지금은 방장이
--  한 명뿐이라 같은 말이었지만, 다른 사람이 방을 만들기 시작하면
--  그 사람도 서비스 전체 숫자를 보게 됩니다. 그래서 명단을 둡니다.
--
--  ★ 이 표에 자기를 넣는 방법은 SQL Editor 뿐입니다. 사이트에서
--    자기를 관리자로 만드는 길은 열어두지 않았습니다.
-- ------------------------------------------------------------
create table if not exists app.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note    text,
  added_at timestamptz not null default now()
);

alter table app.admins enable row level security;

-- ★ 이 파일은 명단을 "비워둔 채로" 끝납니다. 아무도 넣지 않습니다.
--
--   전에는 여기서 auth.users 를 통째로 넣었습니다. "어차피 방장은
--   한 명뿐"이라고 보고 짠 건데, 카카오 로그인을 한 번이라도 한
--   사람은 전부 관리자가 됩니다. 친구 한 명이 호기심에 로그인해도
--   그렇게 됩니다. 조건이 하나도 없는 insert 였습니다.
--
--   명단이 비면 app.is_admin() 은 모두에게 false 이고,
--   tab_report 는 아무에게도 숫자를 주지 않습니다. 즉 기본값이
--   "아무도 못 봄" 입니다. 잠긴 쪽이 기본이어야 안전합니다.
--
--   자기를 넣는 것은 supabase/make-me-admin.sql 로 따로 합니다.
--   사이트 화면에서 자기를 관리자로 만드는 길은 없습니다.

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.admins a where a.user_id = auth.uid());
$$;


-- ------------------------------------------------------------
--  머문 시간
--
--  ★ 왜 "본 사람 수"와 따로 세는가: 숙소 탭은 누구나 한 번은
--    열어봅니다. 그 숫자만 보면 전부 비슷해 보입니다. 정작
--    궁금한 것은 "열고 나서 뭘 하다 가는가" 이고, 그건 머문
--    시간으로 드러납니다.
--
--  ★ 여기도 사람과 방은 기록하지 않습니다. 날짜·탭별 합계뿐입니다.
--
--  seconds 는 합계, visits 는 들어온 횟수입니다. 둘을 나누면
--  "한 번 들어와서 평균 얼마나 머무는가" 가 나옵니다. 합계만
--  두면 사람이 많은 탭이 무조건 이겨서 비교가 안 됩니다.
-- ------------------------------------------------------------
alter table app.tab_views add column if not exists visits  integer not null default 0;
alter table app.tab_views add column if not exists seconds bigint  not null default 0;

create or replace function public.tab_time(p_token text, p_tab text, p_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sec integer;
begin
  -- 토큰 확인은 숫자를 바깥에서 부풀리지 못하게 하려는 것입니다.
  -- 어느 방인지는 확인만 하고 버립니다.
  -- ★ stable 을 붙이면 안 됩니다 (0010 주석과 tests/sql/test.sql 9.11 참고)
  perform app.room_from_token(p_token);

  if p_tab is null or p_tab not in ('stay', 'food', 'plan', 'money', 'photo') then
    return;
  end if;

  -- ★ 30분에서 자릅니다. 창을 켜 둔 채 자리를 비우면 몇 시간이
  --   찍히고, 그 한 번이 평균을 통째로 망칩니다. 브라우저도
  --   화면이 가려지면 세는 것을 멈추지만, 믿을 수 있는 쪽은 여기입니다.
  v_sec := least(greatest(coalesce(p_seconds, 0), 0), 1800);

  -- 스쳐 지나간 것은 버립니다
  if v_sec < 2 then
    return;
  end if;

  -- views 를 0 으로 넣는 것은 일부러입니다. "몇 명이 봤나"는
  -- tab_seen 이 하루 한 번만 세고, 머문 시간과는 단위가 다릅니다.
  insert into app.tab_views as t (the_date, tab, views, visits, seconds)
  values (current_date, p_tab, 0, 1, v_sec)
  on conflict (the_date, tab) do update
    set visits  = t.visits + 1,
        seconds = t.seconds + v_sec;
end
$$;


-- ------------------------------------------------------------
--  보기 — 명단에 있는 사람만
--
--  돌려주는 칸이 늘어서 create or replace 로는 안 바뀝니다.
--  (Postgres 는 반환 모양이 달라지면 거부합니다.)
-- ------------------------------------------------------------
drop function if exists public.tab_report(integer);

create or replace function public.tab_report(p_days integer default 30)
returns table (tab text, views bigint, visits bigint, seconds bigint, first_day date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if auth.uid() is null then
    raise exception 'login required' using errcode = '42501';
  end if;

  if not app.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;

  return query
    select t.tab,
           sum(t.views)::bigint,
           sum(t.visits)::bigint,
           sum(t.seconds)::bigint,
           min(t.the_date)
      from app.tab_views t
     where t.the_date > current_date - v_days
     group by t.tab
     order by 2 desc, 4 desc;
end
$$;


-- ------------------------------------------------------------
--  권한
-- ------------------------------------------------------------
revoke execute on function public.tab_time(text, text, integer) from public;
revoke execute on function public.tab_report(integer)           from public;

grant execute on function public.tab_time(text, text, integer) to anon, authenticated;
grant execute on function public.tab_report(integer)           to authenticated;



/* ─────────── 0012_photo_trash.sql ─────────── */

-- ============================================================
--  0012 — 지운 사진의 파일을 진짜로 지우기
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  0008 ~ 0011 을 먼저 올린 뒤에 실행하세요.
--  특히 0011 이 필요합니다 — 휴지통을 비울 수 있는 사람을
--  가리는 app.is_admin() 이 거기 있습니다.
--
--  0012 를 올린 뒤에는 photo-upload-url 함수도 다시 배포해야
--  합니다 (app/SETUP.md 참고). 표만 바꾸고 함수를 그대로 두면
--  파일이 계속 남습니다.
-- ============================================================

-- ------------------------------------------------------------
--  왜 필요했나
--
--  지금까지는 사진을 지우면 app.photos 의 줄에 "지웠음" 표시만
--  남기고, 보관함의 파일은 그대로 뒀습니다. 목록에서 사라지고
--  아무도 볼 수 없으니 괜찮아 보이지만, 얼굴이 담긴 파일이
--  남아 있는 것은 "지웠다"고 말할 수 있는 상태가 아닙니다.
--
--  ★ 어려운 쪽은 따로 있습니다.
--
--  방을 지우거나 카카오 계정을 탈퇴하면 app.photos 의 줄이
--  cascade 로 사라집니다. 그 순간 파일 이름도 같이 사라져서,
--  나중에는 보관함의 어떤 파일이 버려진 것인지 알 방법이
--  없어집니다. 우리 코드가 끼어들 자리도 없습니다 — 탈퇴는
--  Supabase 가 처리하니까요.
--
--  그래서 줄이 사라지는 순간 파일 이름을 휴지통에 적어둡니다.
--  트리거는 cascade 로 지워질 때도 실행되므로, 방 삭제와 탈퇴가
--  공짜로 함께 처리됩니다.
-- ------------------------------------------------------------
create table if not exists app.photo_trash (
  key      text primary key,
  added_at timestamptz not null default now()
);

alter table app.photo_trash enable row level security;

create index if not exists photo_trash_age_idx on app.photo_trash (added_at);


create or replace function app.photos_to_trash()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.photo_trash (key)
  values (old.r2_key), (old.thumb_key)
  on conflict (key) do nothing;
  return old;
end
$$;

drop trigger if exists photos_to_trash on app.photos;
create trigger photos_to_trash
  after delete on app.photos
  for each row execute function app.photos_to_trash();


-- ------------------------------------------------------------
--  사진 지우기 — 이제 줄을 진짜로 지웁니다
--
--  전에는 deleted_at 만 찍었습니다. 그러면 위 트리거가 안 돌고,
--  파일 이름이 휴지통에 들어가지 않습니다. 사진은 파일을 지우면
--  어차피 되돌릴 수 없으므로, 줄을 남겨둘 이유도 없습니다.
--
--  돌려주는 값에 파일 이름을 담습니다. 부르는 쪽(Edge Function)이
--  그 자리에서 보관함의 파일까지 지웁니다. 혹시 그게 실패해도
--  이름은 휴지통에 있으니 나중에 정리됩니다.
-- ------------------------------------------------------------
create or replace function public.photo_remove(p_token text, p_voter text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room  uuid := app.room_from_token(p_token);
  v_by    text;
  v_key   text;
  v_thumb text;
begin
  select voter_key, r2_key, thumb_key into v_by, v_key, v_thumb
    from app.photos where id = p_id and room_id = v_room and deleted_at is null;

  if v_by is null then
    raise exception '[denied] 없는 사진이에요';
  end if;

  if v_by <> coalesce(p_voter, '') and not app.is_owner(v_room) then
    raise exception '[denied] 직접 올린 사진만 지울 수 있어요';
  end if;

  delete from app.photos where id = p_id;      -- 트리거가 휴지통에 적습니다
  update app.rooms set last_seen_at = now() where id = v_room;

  return jsonb_build_object('ok', true, 'keys', jsonb_build_array(v_key, v_thumb));
end
$$;


-- ------------------------------------------------------------
--  휴지통 비우기 — 명단에 있는 사람만
--
--  take 가 이름을 꺼내주면, 부르는 쪽이 보관함에서 파일을 지우고
--  clear 로 그 이름을 지웁니다. 두 단계로 나눈 이유는, 파일
--  삭제가 실패했을 때 이름이 사라지면 안 되기 때문입니다.
-- ------------------------------------------------------------
create or replace function public.photo_trash_take(p_limit integer default 100)
returns table (key text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not app.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;

  return query
    select t.key from app.photo_trash t
     order by t.added_at
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;


create or replace function public.photo_trash_clear(p_keys text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if auth.uid() is null or not app.is_admin() then
    raise exception 'not an admin' using errcode = '42501';
  end if;

  delete from app.photo_trash where key = any(coalesce(p_keys, array[]::text[]));
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'cleared', v_n);
end
$$;


-- ------------------------------------------------------------
--  권한
-- ------------------------------------------------------------
revoke execute on function public.photo_remove(text, text, uuid)  from public;
revoke execute on function public.photo_trash_take(integer)       from public;
revoke execute on function public.photo_trash_clear(text[])       from public;

grant execute on function public.photo_remove(text, text, uuid)  to anon, authenticated;
grant execute on function public.photo_trash_take(integer)       to authenticated;
grant execute on function public.photo_trash_clear(text[])       to authenticated;



/* ─────────── 0013_place_edit.sql ─────────── */

-- ============================================================
--  0013 — 숙소·맛집 카드 고치기
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  여러 번 돌려도 안전합니다.
--
--  지금까지는 추가와 삭제만 됐습니다. 이름에 오타가 나거나 가격이
--  바뀌면 지우고 다시 넣어야 했는데, 그러면 그 카드에 모인 투표와
--  댓글이 같이 사라집니다. 고치기가 없으면 "오타 하나 = 투표 초기화"
--  입니다.
--
--  ★ 위치(lat/lng)는 일부러 못 고치게 뒀습니다.
--    좌표를 손으로 바꾸게 하면 지도 핀과 카드가 어긋나기 쉽고,
--    제대로 하려면 지도에서 찍는 화면이 따로 있어야 합니다.
--    장소 자체가 틀렸다면 지우고 다시 넣는 것이 맞습니다.
--    (그때는 투표가 사라지는 게 오히려 맞습니다 — 다른 곳이니까요)
--
--  ★ kind 도 못 바꿉니다. 숙소를 맛집으로 바꾸면 투표의 뜻이
--    달라집니다. 그것도 다시 넣는 쪽이 정직합니다.
-- ============================================================

create or replace function public.place_edit(
  p_token text,
  p_voter text,
  p_id    uuid,
  p_data  jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room uuid := app.room_from_token(p_token);
  v_by   text;
  v_name text;
begin
  select created_by into v_by
    from app.places
   where id = p_id and room_id = v_room and deleted_at is null;

  if v_by is null then
    raise exception '[denied] 없는 장소예요';
  end if;

  -- 지우기와 같은 규칙입니다: 직접 올린 사람, 또는 방장.
  if v_by <> coalesce(p_voter, '') and not app.is_owner(v_room) then
    raise exception '[denied] 직접 추가한 곳만 고칠 수 있어요';
  end if;

  -- 이름은 비울 수 없습니다. 카드에서 유일하게 꼭 있어야 하는 값입니다.
  if p_data ? 'name' then
    v_name := trim(coalesce(p_data ->> 'name', ''));
    if v_name = '' then
      raise exception '[invalid] 이름은 비울 수 없어요';
    end if;
    if char_length(v_name) > 80 then
      raise exception '[invalid] 이름이 너무 길어요 (80자까지)';
    end if;
  end if;

  /* ★ 보낸 칸만 고칩니다 (p_data ? 'key').

     coalesce 로 "없으면 원래 값" 을 쓰면, 메모를 일부러 지우려고
     빈 값을 보내도 지워지지 않습니다. 칸이 왔는지 자체를 봐야
     "비우기" 와 "안 건드림" 이 구별됩니다. */
  update app.places set
    name = case when p_data ? 'name'
                then trim(p_data ->> 'name') else name end,
    note = case when p_data ? 'note'
                then nullif(trim(coalesce(p_data ->> 'note', '')), '') else note end,
    url  = case when p_data ? 'url'
                then nullif(trim(coalesce(p_data ->> 'url', '')), '') else url end,
    capacity = case when p_data ? 'capacity'
                then nullif(trim(coalesce(p_data ->> 'capacity', '')), '') else capacity end,
    price = case when p_data ? 'price'
                then nullif(p_data ->> 'price', '')::integer else price end
  where id = p_id;

  update app.rooms set last_seen_at = now() where id = v_room;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;


-- ------------------------------------------------------------
--  권한 — 추가·삭제와 같습니다 (친구들도 씁니다)
-- ------------------------------------------------------------
revoke execute on function public.place_edit(text, text, uuid, jsonb) from public;
grant  execute on function public.place_edit(text, text, uuid, jsonb) to anon, authenticated;



/* ─────────── 0014_place_kind.sql ─────────── */

-- ============================================================
--  0014 — 수정할 때 분류도 바꿀 수 있게
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  여러 번 돌려도 안전합니다. 0013 을 안 돌렸어도 이 파일만으로
--  됩니다 (함수를 통째로 다시 만듭니다).
--
--  ── 왜 0013 을 고치나
--
--  0013 에서 kind 를 일부러 못 바꾸게 막았습니다. 이유는
--  "숙소를 맛집으로 바꾸면 그 카드에 모인 표의 뜻이 달라진다"
--  였습니다. 그 자체는 맞습니다. 그런데 규칙을 너무 넓게 잡았습니다.
--
--  맛집 탭 안에는 식당·카페·관광이 같이 있습니다. 이름으로 검색해
--  추가하면 그 셋 중 뭔지 알 수 없는 채로 들어갑니다. 카페를
--  식당으로 고치는 건 "같은 장소를 제대로 분류하는 것" 이지
--  다른 장소로 바꾸는 게 아닙니다. 표의 뜻도 그대로입니다.
--
--  그래서 넘지 못하는 선은 하나만 남깁니다 — 숙소와 그 나머지.
--  탭을 넘어가는 이동만 막고, 탭 안에서는 자유롭게 바꿉니다.
-- ============================================================

create or replace function public.place_edit(
  p_token text,
  p_voter text,
  p_id    uuid,
  p_data  jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room     uuid := app.room_from_token(p_token);
  v_by       text;
  v_old_kind text;
  v_name     text;
  v_kind     text;
begin
  select created_by, kind into v_by, v_old_kind
    from app.places
   where id = p_id and room_id = v_room and deleted_at is null;

  if v_by is null then
    raise exception '[denied] 없는 장소예요';
  end if;

  -- 지우기와 같은 규칙입니다: 직접 올린 사람, 또는 방장.
  if v_by <> coalesce(p_voter, '') and not app.is_owner(v_room) then
    raise exception '[denied] 직접 추가한 곳만 고칠 수 있어요';
  end if;

  -- 이름은 비울 수 없습니다. 카드에서 유일하게 꼭 있어야 하는 값입니다.
  if p_data ? 'name' then
    v_name := trim(coalesce(p_data ->> 'name', ''));
    if v_name = '' then
      raise exception '[invalid] 이름은 비울 수 없어요';
    end if;
    if char_length(v_name) > 80 then
      raise exception '[invalid] 이름이 너무 길어요 (80자까지)';
    end if;
  end if;

  /* ★ 분류는 같은 탭 안에서만 바꿉니다.

     넘지 못하는 선은 숙소 ↔ 나머지 하나뿐입니다. 숙소 탭과 맛집
     탭은 서로 다른 것을 고르는 자리라, 표가 뜻하는 바가 다릅니다.
     식당·카페·관광 사이는 같은 목록 안의 꼬리표일 뿐이라
     자유롭게 바꿔도 표의 뜻이 그대로입니다. */
  if p_data ? 'kind' then
    v_kind := trim(coalesce(p_data ->> 'kind', ''));
    if v_kind not in ('lodging', 'food', 'cafe', 'spot') then
      raise exception '[invalid] 모르는 분류예요';
    end if;
    if (v_old_kind = 'lodging') <> (v_kind = 'lodging') then
      raise exception '[denied] 숙소와 맛집 사이로는 못 옮겨요. 지우고 다시 넣어주세요';
    end if;
  end if;

  /* ★ 보낸 칸만 고칩니다 (p_data ? 'key').

     coalesce 로 "없으면 원래 값" 을 쓰면, 메모를 일부러 지우려고
     빈 값을 보내도 지워지지 않습니다. 칸이 왔는지 자체를 봐야
     "비우기" 와 "안 건드림" 이 구별됩니다. */
  update app.places set
    kind = case when p_data ? 'kind'
                then trim(p_data ->> 'kind') else kind end,
    name = case when p_data ? 'name'
                then trim(p_data ->> 'name') else name end,
    note = case when p_data ? 'note'
                then nullif(trim(coalesce(p_data ->> 'note', '')), '') else note end,
    url  = case when p_data ? 'url'
                then nullif(trim(coalesce(p_data ->> 'url', '')), '') else url end,
    capacity = case when p_data ? 'capacity'
                then nullif(trim(coalesce(p_data ->> 'capacity', '')), '') else capacity end,
    price = case when p_data ? 'price'
                then nullif(p_data ->> 'price', '')::integer else price end
  where id = p_id;

  update app.rooms set last_seen_at = now() where id = v_room;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;


-- ------------------------------------------------------------
--  권한 — 추가·삭제와 같습니다 (친구들도 씁니다)
-- ------------------------------------------------------------
revoke execute on function public.place_edit(text, text, uuid, jsonb) from public;
grant  execute on function public.place_edit(text, text, uuid, jsonb) to anon, authenticated;



/* ─────────── 0015_naver_search.sql ─────────── */

-- ============================================================
--  0015 — 네이버 장소 검색 허가
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  0001 ~ 0014 을 먼저 올린 뒤에 실행하세요.
--
--  이 파일만으로는 아무 일도 안 일어납니다. Edge Function
--  (supabase/functions/naver-search) 을 배포하고, 그 함수에
--  네이버 Client ID / Secret 을 넣어야 실제로 동작합니다.
--
--  ★ 왜 필요한가
--
--  네이버 지역 검색은 Client Secret 을 헤더에 넣어야 합니다.
--  Secret 을 브라우저에 두면 누구나 사장님 할당량을 쓸 수 있으므로
--  작은 서버(Edge Function)가 대신 부릅니다. 그런데 그 함수는
--  주소만 알면 누구나 부를 수 있어서, 그대로 두면 "아무나 쓰는
--  무료 검색 서버" 가 됩니다. 그래서 0007 의 resolve_allow 와
--  똑같이 방 토큰과 횟수를 확인합니다.
--
--  카카오는 이 장치가 필요 없었습니다 — 지도 키 하나로 검색까지
--  되고, 도메인 잠금이 보호 장치였습니다.
-- ============================================================

-- ------------------------------------------------------------
--  Edge Function 이 "이 검색을 처리해도 되는가" 를 묻는 함수
--
--  ★ resolve_allow 를 그냥 쓰면 안 됩니다.
--    그쪽은 한 시간에 20번입니다. 링크 풀기는 어쩌다 한 번이지만
--    검색은 사람이 글자를 고쳐가며 계속 누르는 동작입니다.
--    같은 통을 쓰면 링크 풀기가 검색 때문에 막히고, 20번이면
--    한 사람이 저녁 한 번 정하다가 다 씁니다. 통을 따로 둡니다.
--
--  ★ 숫자를 왜 120 으로 두는가
--    한 방에 한 시간 120번입니다. 친구 넷이 각자 30번 검색하는
--    셈이라 평범하게 쓰면 닿지 않습니다. 닿는다면 사람이 아니라
--    프로그램이 부르고 있다는 뜻입니다.
--    네이버 쪽 한도(하루 25,000번)보다 한참 아래이므로, 방 하나가
--    사장님 할당량을 다 태워버릴 수 없습니다.
--
--  ★ 예외를 던지지 않고 값으로 돌려줍니다.
--    raise exception 은 같은 트랜잭션의 INSERT 를 되돌립니다.
--    room_join 에서 그것 때문에 잠금 카운터가 영영 0 이었습니다.
--    여기서 그러면 횟수가 영원히 안 쌓입니다.
-- ------------------------------------------------------------
create or replace function public.search_allow(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room uuid;
  v_key  text;
  v_n    int;
  v_cap  constant int := 120;
begin
  begin
    v_room := app.room_from_token(p_token);
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'expired',
                              'message', '다시 입장해주세요');
  end;

  v_key := v_room::text;

  select count(*) into v_n
    from app.rate_events
   where bucket = 'search' and key_hash = v_key and at > now() - interval '1 hour';

  if v_n >= v_cap then
    return jsonb_build_object('ok', false, 'code', 'rate',
                              'message', '검색을 너무 자주 했어요. 잠시 뒤에 다시 해주세요');
  end if;

  insert into app.rate_events (bucket, key_hash) values ('search', v_key);

  -- 오래된 기록은 그때그때 치웁니다 (따로 청소할 일이 없게)
  delete from app.rate_events
   where bucket = 'search' and at < now() - interval '2 hours';

  return jsonb_build_object('ok', true, 'left', v_cap - 1 - v_n);
end;
$$;

revoke execute on function public.search_allow(text) from public;
grant execute on function public.search_allow(text) to anon, authenticated;



/* ─────────── 0016_route.sql ─────────── */

-- ============================================================
--  0016 — 길찾기(실제 주행시간) 허가
--
--  Supabase → SQL Editor → New query 에 붙여넣고 Run.
--  0001 ~ 0015 를 먼저 올린 뒤에 실행하세요.
--
--  이 파일만으로는 아무 일도 안 일어납니다. Edge Function
--  (supabase/functions/naver-route) 을 배포하고, NCP 콘솔에서
--  Directions 를 켜야 실제로 동작합니다.
--
--  ★ 안 올려도 일정은 지금처럼 나옵니다 — 추정 시간으로요.
--    화면에 "추정" 이라고 적힙니다.
-- ============================================================

-- ------------------------------------------------------------
--  "이 길찾기를 처리해도 되는가"
--
--  ★ 통(bucket)을 또 따로 둡니다.
--
--    이미 resolve(링크 풀기, 20/시간)와 search(장소 검색, 120/시간)가
--    있습니다. 길찾기를 그중 하나에 얹으면 서로를 막습니다.
--    세 기능은 쓰는 리듬이 완전히 다릅니다 —
--      · 링크 풀기 : 어쩌다 한 번
--      · 장소 검색 : 글자 고쳐가며 연달아
--      · 길찾기    : 일정 한 번 짤 때 날짜 수만큼 몰아서
--
--  ★ 숫자를 왜 60 으로 두는가
--
--    일정을 한 번 짜면 날짜 수만큼 부릅니다(최대 14일). 60이면
--    4일 일정을 한 시간에 열다섯 번 다시 짤 수 있습니다. 사람이
--    그보다 자주 누르지는 않습니다.
--
--    이게 돈이라서 더 조입니다. 지도와 장소 검색은 무료 구간이
--    넉넉한데, Directions 는 부를 때마다 과금됩니다. 방 하나가
--    사장님 카드를 태우는 일이 없어야 합니다.
--
--  ★ 예외를 던지지 않고 값으로 돌려줍니다.
--    raise exception 은 같은 트랜잭션의 INSERT 를 되돌립니다.
--    그러면 횟수가 영원히 안 쌓입니다 (room_join 에서 겪은 일).
-- ------------------------------------------------------------
create or replace function public.route_allow(p_token text, p_calls int default 1)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room uuid;
  v_key  text;
  v_n    int;
  v_want int;
  v_cap  constant int := 60;
begin
  begin
    v_room := app.room_from_token(p_token);
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'expired',
                              'message', '다시 입장해주세요');
  end;

  -- 한 번에 며칠치를 묻는지. 여행은 최대 14일이라 그 위는 받지 않습니다.
  v_want := greatest(1, least(coalesce(p_calls, 1), 14));
  v_key  := v_room::text;

  select count(*) into v_n
    from app.rate_events
   where bucket = 'route' and key_hash = v_key and at > now() - interval '1 hour';

  -- ★ 날짜 수만큼 미리 셉니다.
  --   한 번씩 세면 4일 일정의 마지막 날만 막혀서, 일정이 반만
  --   진짜 시간이 되는 이상한 상태가 됩니다. 될 거면 다 되고
  --   안 될 거면 다 안 되는 쪽이 낫습니다.
  if v_n + v_want > v_cap then
    return jsonb_build_object('ok', false, 'code', 'rate',
                              'message', '길찾기를 너무 자주 했어요. 잠시 뒤에 다시 해주세요');
  end if;

  insert into app.rate_events (bucket, key_hash)
  select 'route', v_key from generate_series(1, v_want);

  delete from app.rate_events
   where bucket = 'route' and at < now() - interval '2 hours';

  return jsonb_build_object('ok', true, 'left', v_cap - v_n - v_want);
end;
$$;

revoke execute on function public.route_allow(text, int) from public;
grant execute on function public.route_allow(text, int) to anon, authenticated;
