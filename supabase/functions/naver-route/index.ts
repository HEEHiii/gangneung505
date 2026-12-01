/* ============================================================
   naver-route — 하루 경로의 "진짜" 주행시간을 받아옵니다

   ★ 왜 필요한가

   일정 탭은 지금까지 직선거리에 우회 계수를 곱해 시간을 짐작했습니다.
   사장님이 "직선거리로 짜면 안 되지 않아?" 하신 그 부분입니다.
   네이버 Directions 는 실시간 교통을 반영한 실제 주행시간과,
   거리·예상 유류비·통행료까지 줍니다.

   ★ 순서는 정해주지 않습니다

   Directions 는 **준 순서대로** 돌 뿐입니다(공식 문서 확인).
   "어느 순서가 가장 빠른가" 는 여전히 우리가 풉니다. 그래서
   흐름이 이렇습니다.
     ① 추정으로 한 번 짜서 하루 순서를 정하고
     ② 그 순서를 여기에 물어 진짜 시간을 받고
     ③ 받은 값으로 다시 짭니다 (순서가 조금 바뀔 수 있습니다)

   ★ 자동차만 됩니다

   대중교통·도보는 API 가 아예 없습니다. 네이버는 앱을 띄우는
   주소 방식만 제공합니다. 그래서 자차를 고른 일정만 진짜 시간이
   되고, 나머지는 추정 그대로입니다. 화면이 어느 쪽인지 적습니다.

   ★ 넣어야 하는 비밀 (Supabase → Edge Functions → Secrets)

     NAVER_MAP_ID       NCP Maps 의 Client ID
     NAVER_MAP_SECRET   같은 화면의 Client Secret

     ⚠️ 지도(브라우저)는 Client ID 만 씁니다. Directions 는 서버
        API 라 Secret 도 필요합니다. 그래서 Secret 이 여기 들어갑니다.
     ⚠️ 장소 검색 열쇠(NAVER_SEARCH_*)와 **다른 값**입니다.
        검색은 NAVER API HUB, 길찾기는 Maps — 다른 상품입니다.

   ★ 공개 무료 길찾기 서버가 되지 않게

     주소만 알면 누구나 부를 수 있는 함수이고, 이건 **부를 때마다
     돈이 나갑니다**. 그래서 다른 함수보다 더 조입니다.
       · 방 토큰이 있어야 함 (DB 가 확인, 한 방에 시간당 60번)
       · 하루당 지점 17개까지 (출발 + 경유 15 + 끝)
       · 한 번에 14일까지
       · 좌표가 한국 안인지 확인
       · 8초 넘으면 포기

   https://api.ncloud-docs.com/docs/application-maps-directions15
   ============================================================ */

const DIRECTIONS = "https://maps.apigw.ntruss.com/map-direction-15/v1/driving";
const TIMEOUT_MS = 8000;

/* Directions 15 는 경유지 15개까지. 출발·끝을 더해 17지점입니다. */
const MAX_POINTS = 17;
const MAX_DAYS = 14;

/* 한국 밖 좌표는 보내지 않습니다 — 보내봐야 길이 없고, 그래도
   호출은 과금됩니다. */
const KR = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 };
const inKorea = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= KR.minLat && lat <= KR.maxLat && lng >= KR.minLng && lng <= KR.maxLng;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...CORS, "content-type": "application/json" },
  });

type Pt = { lat: number; lng: number };
type Day = { points: Pt[] };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);

  let body: { token?: string; days?: Day[]; option?: string };
  try { body = await req.json(); } catch { return json({ ok: false, code: "bad" }, 400); }

  const token = String(body.token || "");
  const days = Array.isArray(body.days) ? body.days : [];

  if (!days.length) return json({ ok: false, code: "empty", message: "물어볼 경로가 없어요" }, 400);
  if (days.length > MAX_DAYS) {
    return json({ ok: false, code: "toomany", message: "여행이 너무 길어요" }, 400);
  }

  /* 모양을 먼저 다 보고, 하나라도 이상하면 네이버를 안 부릅니다.
     절반만 부르고 실패하면 그만큼은 돈만 나갑니다. */
  for (const d of days) {
    const pts = Array.isArray(d?.points) ? d.points : [];
    if (pts.length && pts.length < 2) {
      return json({ ok: false, code: "shape", message: "경로에 지점이 모자라요" }, 400);
    }
    if (pts.length > MAX_POINTS) {
      return json({ ok: false, code: "shape",
                    message: `하루에 들를 곳이 너무 많아요 (최대 ${MAX_POINTS - 2}곳)` }, 400);
    }
    for (const p of pts) {
      if (!inKorea(Number(p?.lat), Number(p?.lng))) {
        return json({ ok: false, code: "shape", message: "한국 밖 좌표가 섞여 있어요" }, 400);
      }
    }
  }

  const ID = Deno.env.get("NAVER_MAP_ID") ?? "";
  const SECRET = Deno.env.get("NAVER_MAP_SECRET") ?? "";
  if (!ID || !SECRET) {
    return json({ ok: false, code: "nokey",
                  message: "길찾기 열쇠가 서버에 없어요 " +
                           "(Edge Functions → Secrets 에 NAVER_MAP_ID 와 " +
                           "NAVER_MAP_SECRET 을 넣어주세요)" }, 503);
  }

  /* ---- 방 토큰 확인 + 횟수 제한 (판단은 DB 가 합니다) ----
     ★ 날짜 수를 미리 알려줍니다. 한 번씩 세면 마지막 날만 막혀서
       일정이 반만 진짜 시간이 되는 이상한 상태가 됩니다. */
  const need = days.filter((d) => (d?.points || []).length >= 2).length;
  if (!need) return json({ ok: true, days: days.map(() => null) });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/route_allow`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: ANON,
                 authorization: `Bearer ${ANON}` },
      body: JSON.stringify({ p_token: token, p_calls: need }),
    });
    const ok = await r.json();
    if (!r.ok || !ok || ok.ok !== true) {
      return json({ ok: false, code: ok?.code || "denied",
                    message: ok?.message || "허용되지 않았어요" }, 403);
    }
  } catch {
    return json({ ok: false, code: "denied" }, 403);
  }

  /* 경로 조회 옵션. 아는 값만 받습니다 — 오타가 네이버까지 가서
     엉뚱한 오류로 나타나지 않도록. */
  const OPTIONS = ["trafast", "tracomfort", "traoptimal", "traavoidtoll", "traavoidcaronly"];
  const option = OPTIONS.includes(String(body.option)) ? String(body.option) : "traoptimal";

  const xy = (p: Pt) => `${p.lng},${p.lat}`;

  async function askOne(pts: Pt[]) {
    const start = xy(pts[0]);
    const goal = xy(pts[pts.length - 1]);
    const mid = pts.slice(1, -1).map(xy).join("|");

    const url = `${DIRECTIONS}?start=${start}&goal=${goal}` +
                (mid ? `&waypoints=${encodeURIComponent(mid)}` : "") +
                `&option=${option}`;

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        headers: {
          "x-ncp-apigw-api-key-id": ID,
          "x-ncp-apigw-api-key": SECRET,
          accept: "application/json",
        },
      });
      if (res.status === 401 || res.status === 403) return { err: "nokey", status: res.status };
      if (res.status === 429) return { err: "quota", status: res.status };
      if (!res.ok) return { err: "upstream", status: res.status };

      const got = await res.json();
      /* 응답은 route.<option>[0] 안에 있습니다. option 이름이 키가
         되므로 어느 쪽이 왔든 첫 번째를 집습니다. */
      const routes = got?.route && typeof got.route === "object"
        ? (Object.values(got.route)[0] as unknown[]) : null;
      const r0 = Array.isArray(routes) ? routes[0] as Record<string, unknown> : null;
      if (!r0) return { err: "noroute", code: got?.code, msg: got?.message };

      const summary = r0.summary as Record<string, number> | undefined;
      const totalSec = Math.round(Number(summary?.duration || 0) / 1000);
      if (!totalSec) return { err: "noroute" };

      /* ★ 지점 사이 시간은 안 옵니다 — 하루 전체 시간만 옵니다.

         처음에는 응답의 section 을 "지점 사이 구간" 으로 읽었는데,
         문서를 다시 보니 그건 **도로 이름 기준**으로 묶은 "주요 도로
         정보" 이고 duration 자체가 없습니다. pointIndex·거리·혼잡도·
         평균속도만 있습니다.

         구간별로 진짜 시간을 받으려면 구간마다 따로 불러야 하는데,
         하루 5구간이면 호출이 5배가 되고 Directions 는 부를 때마다
         과금됩니다. 그래서 하루 한 번만 묻고, 받은 전체 시간에 맞춰
         추정 구간들을 비례로 늘리거나 줄입니다(route.js 의 scaleLegs).

         그러면 **하루 총 이동시간은 정확**해지고 각 칸의 시각도 그에
         맞게 밀립니다. 다만 "어느 순서가 빠른가" 는 여전히 추정이
         정합니다 — 어차피 Directions 는 순서를 정해주지 않으므로
         잃는 것이 없습니다.

         유류비·통행료·택시요금은 정산 탭에 그대로 쓸 수 있습니다. */
      return {
        totalSec,
        meters: Number(summary?.distance || 0),
        fuel: Number(summary?.fuelPrice || 0),
        toll: Number(summary?.tollFare || 0),
        taxi: Number(summary?.taxiFare || 0),
      };
    } catch (e) {
      return { err: (e as Error)?.name === "AbortError" ? "timeout" : "net" };
    } finally {
      clearTimeout(timer);
    }
  }

  /* 날짜를 한꺼번에 묻습니다. 2~3일이면 순서대로 해도 되지만
     14일이면 눈에 띄게 느려집니다. */
  const results = await Promise.all(
    days.map((d) => {
      const pts = (d?.points || []) as Pt[];
      return pts.length >= 2 ? askOne(pts) : Promise.resolve(null);
    })
  );

  /* 열쇠 문제는 날짜마다 똑같이 날 테니, 하나라도 그러면 전체를
     그 이유로 돌려줍니다 — 날짜별로 흩어 보여주면 원인을 못 찾습니다. */
  const bad = results.find((r) => r && (r as { err?: string }).err === "nokey");
  if (bad) {
    return json({ ok: false, code: "nokey",
                  message: "네이버가 길찾기 열쇠를 받아주지 않았어요 " +
                           "(NCP 콘솔 Maps → Application 에서 Directions 15 가 " +
                           "켜져 있는지, Client ID/Secret 이 맞는지 확인해주세요)" }, 502);
  }
  const over = results.find((r) => r && (r as { err?: string }).err === "quota");
  if (over) {
    return json({ ok: false, code: "quota",
                  message: "네이버 길찾기 한도를 다 썼어요" }, 502);
  }

  /* 날짜 하나가 실패해도 나머지는 살립니다 — 그 날만 추정으로
     남고 화면이 그렇게 적습니다. */
  return json({
    ok: true,
    days: results.map((r) =>
      !r || (r as { err?: string }).err ? null : r),
  });
});
