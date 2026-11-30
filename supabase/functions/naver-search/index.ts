/* ============================================================
   naver-search — 네이버 지역 검색을 대신 불러줍니다

   네이버 지역 검색은 Client ID 와 **Client Secret** 두 개를 헤더에
   넣어야 합니다. Secret 을 브라우저에 두면 누구나 사장님 할당량을
   쓸 수 있으므로, 이 작은 서버가 대신 부릅니다.

   카카오는 이게 필요 없었습니다 — 지도 키 하나로 검색까지 되고,
   도메인 잠금이 보호 장치였습니다. 네이버는 그렇지 않습니다.

   ★ 넣어야 하는 비밀 (Supabase → Edge Functions → Secrets)

     NAVER_SEARCH_ID      NCP 의 NAVER API HUB Client ID
     NAVER_SEARCH_SECRET  같은 화면의 Client Secret

     ⚠️ 지도용 Client ID(NAVER_KEY_ID)와 **다른 값**입니다.
        지도는 Maps, 검색은 NAVER API HUB — 다른 상품입니다.

   ★ 공개 무료 검색 서버가 되지 않게

     주소만 알면 누구나 부를 수 있는 함수입니다. 그래서:
       · 방 토큰이 있어야 함 (DB 가 확인, 한 방에 시간당 120번)
       · 검색어 길이 제한 (1~60자)
       · 5초 넘으면 포기
       · 돌려주는 건 장소 목록뿐 — 비밀은 절대 안 나감
       · Secret 은 응답에도, 오류 메시지에도 넣지 않음

   ★ 옛 창구가 아닙니다

     developers.naver.com 의 검색 API 는 2026-07-31 로 신규 발급이
     끝났습니다. 지금은 NCP 의 NAVER API HUB 를 씁니다.
       옛: openapi.naver.com      + X-Naver-Client-Id / -Secret
       새: naverapihub.apigw...   + X-NCP-APIGW-API-KEY-ID / -KEY
     블로그에 옛 방식 글이 아직 많으니 헷갈리지 마세요.
     https://api.ncloud-docs.com/docs/en/naver-api-hub-search-local
   ============================================================ */

const HUB = "https://naverapihub.apigw.ntruss.com/search/v1/local";
const TIMEOUT_MS = 5000;

/* 네이버가 한 번에 주는 최대치입니다. display 는 1~5 이고
   start 는 1 고정이라 더 넘겨볼 수도 없습니다. */
const MAX_DISPLAY = 5;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...CORS, "content-type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);

  let body: { token?: string; query?: string; display?: number; sort?: string };
  try { body = await req.json(); } catch { return json({ ok: false, code: "bad" }, 400); }

  const token = String(body.token || "");
  const query = String(body.query || "").trim();

  /* 길이를 먼저 봅니다 — 빈 검색어로 할당량을 태우지 않게 */
  if (query.length < 1 || query.length > 60) {
    return json({ ok: false, code: "query", message: "찾을 이름을 1~60자로 넣어주세요" }, 400);
  }

  /* sort 는 네이버가 아는 두 값만. 오타가 그대로 넘어가면
     400 SE04 가 나는데, 그걸 "검색 실패"로 보여주면 원인을
     찾을 수 없습니다. */
  const sort = body.sort === "comment" ? "comment" : "random";
  const display = Math.min(Math.max(Number(body.display) || MAX_DISPLAY, 1), MAX_DISPLAY);

  /* ---- 비밀이 들어와 있나 ----
     없는데 네이버를 부르면 401 이 오고, 그걸 "검색 실패"로 보여주면
     사장님이 검색어를 바꿔보며 한참 헤매게 됩니다. 먼저 말합니다. */
  const ID = Deno.env.get("NAVER_SEARCH_ID") ?? "";
  const SECRET = Deno.env.get("NAVER_SEARCH_SECRET") ?? "";
  if (!ID || !SECRET) {
    return json({ ok: false, code: "nokey",
                  message: "네이버 검색 열쇠가 서버에 없어요 " +
                           "(Edge Functions → Secrets 에 NAVER_SEARCH_ID 와 " +
                           "NAVER_SEARCH_SECRET 을 넣어주세요)" }, 503);
  }

  /* ---- 방 토큰 확인 + 횟수 제한 (판단은 DB 가 합니다) ---- */
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/search_allow`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: ANON,
                 authorization: `Bearer ${ANON}` },
      body: JSON.stringify({ p_token: token }),
    });
    const ok = await r.json();
    if (!r.ok || !ok || ok.ok !== true) {
      return json({ ok: false, code: ok?.code || "denied",
                    message: ok?.message || "허용되지 않았어요" }, 403);
    }
  } catch {
    return json({ ok: false, code: "denied" }, 403);
  }

  /* ---- 네이버에 물어봅니다 ---- */
  const url = `${HUB}?query=${encodeURIComponent(query)}` +
              `&display=${display}&start=1&sort=${sort}&format=json`;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      signal: ctl.signal,
      headers: {
        "X-NCP-APIGW-API-KEY-ID": ID,
        "X-NCP-APIGW-API-KEY": SECRET,
        accept: "application/json",
      },
    });
  } catch (e) {
    clearTimeout(timer);
    return json({ ok: false, code: "net",
                  message: (e as Error)?.name === "AbortError"
                    ? "네이버 검색이 너무 오래 걸려요"
                    : "네이버 검색 서버에 닿지 못했어요" });
  }
  clearTimeout(timer);

  /* ★ 네이버의 오류를 그대로 흘리지 않습니다.
     응답 본문에 우리 헤더가 되비치는 경우가 있고, 무엇보다
     "SE01" 같은 코드를 사장님께 보여드려야 할 이유가 없습니다.
     대신 상태 코드별로 고칠 곳을 말해줍니다. */
  if (res.status === 401 || res.status === 403) {
    return json({ ok: false, code: "nokey",
                  message: "네이버가 열쇠를 받아주지 않았어요 " +
                           "(NCP 콘솔에서 NAVER API HUB 의 지역 검색이 " +
                           "켜져 있는지, Client ID/Secret 이 맞는지 확인해주세요)" }, 502);
  }
  if (res.status === 429) {
    return json({ ok: false, code: "quota",
                  message: "네이버 검색 하루 한도를 다 썼어요. 내일 다시 돼요" }, 502);
  }
  if (!res.ok) {
    return json({ ok: false, code: "upstream",
                  message: `네이버 검색이 응답하지 않았어요 (${res.status})` }, 502);
  }

  let got: { items?: unknown[] } | null = null;
  try { got = await res.json(); } catch { got = null; }
  if (!got || !Array.isArray(got.items)) {
    return json({ ok: false, code: "shape", message: "네이버 응답을 읽지 못했어요" }, 502);
  }

  /* 모양 바꾸기는 브라우저(naverplaces.js)가 합니다 — 순수 함수라
     검사하기 쉽고, 여기서 두 번 하면 두 곳이 어긋납니다. */
  return json({ ok: true, items: got.items, max: MAX_DISPLAY });
});
