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
