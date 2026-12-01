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
