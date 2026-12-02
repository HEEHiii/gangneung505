/* ============================================================
   places.js — 장소 찾기

   두 가지 길을 제공합니다.

     이름으로 검색   "초당순두부" 라고 치면 목록에서 고릅니다. 기본입니다.
     링크 붙여넣기   네이버 지도에서 공유한 링크를 그대로 붙입니다.

   ★ 왜 이름 검색을 기본으로 두는가
     505 판은 링크 붙여넣기만 있었고, 그 구현이 네이버·에어비앤비
     페이지의 HTML 을 정규식으로 긁는 것이었습니다. 사이트가 조금만
     바뀌어도 전원이 고장나고, 모두가 하나의 호출 할당량을 나눠 써서
     한 명이 많이 쓰면 전원이 먹통이 됩니다.
     이름 검색은 카카오가 정식으로 제공하는 길이라 깨지지 않습니다.

   ★ 링크도 계속 됩니다 — 다만 HTML 을 긁지 않습니다.
     1단계  주소 자체에 좌표가 들어 있으면 그대로 씁니다 (네트워크 0)
     2단계  단축주소는 Edge Function 이 Location 헤더만 따라갑니다
     3단계  좌표를 못 찾으면 주소에서 이름을 뽑아 카카오로 검색합니다
     4단계  그래도 안 되면 "지도에서 찍기"
     1·3·4 단계는 서버 없이 됩니다.
   ============================================================ */

import { inKorea, inBbox } from "./geo.js";
import { mapChoice } from "./config.js";
import { mapNaverItems, capNote } from "./naverplaces.js";

/* ============================================================
   어느 지도의 검색을 쓸까

   ★ 카카오는 지도 SDK 안에 검색이 들어 있어서 여기서 바로
     부를 수 있었습니다(libraries=services). 네이버 지도 SDK 에는
     상호명 검색이 없고, 지역 검색은 Client Secret 이 필요해서
     브라우저에서 부를 수 없습니다. 그래서 작은 서버를 거칩니다.

     그 "작은 서버를 부르는 함수" 를 여기서 들고 있습니다.
     store.js 가 한 번 꽂아줍니다 — 이 파일이 Supabase 를
     직접 알게 하면, 지도 검색과 저장소가 서로 묶여버립니다.
   ============================================================ */
/* ============================================================
   "지도에서 보기" 주소 만들기

   ★ 왜 저장된 주소를 그대로 쓰면 안 되나

   카드의 "보러가기" 는 장소를 넣을 때 저장된 url 을 그대로 열었습니다.
   그런데 그 값이 넣은 방법마다 다릅니다.

     카카오로 검색해 추가  →  place_url     (카카오맵 페이지)
     네이버로 검색해 추가  →  link          (가게 홈페이지)
     링크 붙여넣기        →  붙여넣은 주소

   그래서 두 가지가 어긋났습니다.
     ① 지도를 네이버로 바꿔도 **옛 장소는 카카오맵으로** 갑니다.
        저장된 값은 안 바뀌니까요.
     ② 네이버로 넣은 가게에 **홈페이지가 없으면 빈 값**이라
        보러가기 버튼이 아예 사라집니다. (네이버 지역 검색에는
        장소 id 가 없어서 상세 페이지 주소를 만들 수도 없습니다)

   그래서 "지도에서 보기" 는 저장된 값을 쓰지 않고 **이름으로
   그때그때 만듭니다.** 어느 지도를 쓰든 그 지도로 열리고,
   이미 들어 있던 장소도 저절로 고쳐집니다.

   ★ 주소 형식은 실제로 열어보고 확인했습니다 (2026-12-02)
       map.naver.com/p/search/{이름}   → 200
       map.naver.com/v5/search/{이름}  → 302 (옛 형식)
       m.map.naver.com/search2/...     → 500 (죽음)
   ============================================================ */
export function mapSearchUrl(name, hint = "") {
  /* ★ 이름이 없으면 만들지 않습니다.
     처음에는 이름과 지역을 합쳐 놓고 "둘 다 비면" 포기했는데,
     이름이 빈 채로 지역만 있으면 지역이 열립니다 — 장소를 보려고
     누른 사람에게 강릉 전체를 보여주는 셈입니다. */
  const who = String(name || "").trim();
  if (!who) return "";

  const q = [who, String(hint || "").trim()].filter(Boolean).join(" ");
  const e = encodeURIComponent(q);
  return useNaver()
    ? `https://map.naver.com/p/search/${e}`
    : `https://map.kakao.com/?q=${e}`;
}

/* 저장된 주소가 "지도 페이지" 인가.

   ★ 지도 링크면 홈페이지 버튼으로 내놓지 않습니다 — "홈페이지"
     라고 적어두고 지도로 보내면 거짓말입니다. 그리고 그건 이미
     "지도에서 보기" 가 하는 일이라 버튼만 두 개가 됩니다.

   ★ 호스트를 정규식으로 느슨하게 맞추면 안 됩니다.
     "map.naver.com.evil.com" 같은 주소가 통과합니다. 그래서
     URL 로 파싱해 호스트를 정확히 비교합니다. */
/* 호스트만 봐도 지도인 곳 */
const MAP_HOSTS = [
  "map.naver.com", "m.map.naver.com", "place.map.naver.com", "m.place.naver.com",
  "map.kakao.com", "place.map.kakao.com", "m.map.kakao.com",
  "maps.google.com", "maps.app.goo.gl",
];

/* ★ 구글은 호스트만으로 못 가립니다.
   www.google.com 은 /maps 면 지도고 /search 면 검색입니다.
   처음에 이걸 위 목록에 같이 넣고 경로 검사를 그 뒤에 뒀더니,
   목록에서 먼저 걸려 경로 검사가 죽은 코드가 됐습니다 —
   구글 검색 링크까지 "지도" 로 봤습니다. (검사가 잡아줬습니다) */
const PATH_HOSTS = { "www.google.com": "/maps" };

export function isMapUrl(raw) {
  const url = String(raw || "");
  const h = hostOf(url);
  if (!h) return false;

  const needPath = PATH_HOSTS[h];
  if (needPath) {
    try { return new URL(url).pathname.startsWith(needPath); } catch (_) { return false; }
  }
  return MAP_HOSTS.includes(h);
}


let searchProxy = null;

export function setSearchProxy(fn) {
  searchProxy = typeof fn === "function" ? fn : null;
}

const useNaver = () => mapChoice() === "naver";

/* 마지막 검색에서 "5곳까지만 보여준다" 안내가 필요했는지.
   화면이 물어봅니다 — 결과가 꽉 찼을 때만 띄우려고요. */
let lastNote = "";
export function searchNote() { return lastNote; }

/* 카카오 카테고리 그룹 코드 → 우리 kind
   kind 값은 route.js 의 DWELL 키와 같아야 합니다 */
const CAT_TO_KIND = {
  FD6: "food",     // 음식점
  CE7: "cafe",     // 카페
  AD5: "lodging",  // 숙박
  AT4: "spot",     // 관광명소
  CT1: "spot",     // 문화시설
};

export const CATEGORY = { FOOD: "FD6", CAFE: "CE7", LODGING: "AD5", SIGHT: "AT4", CULTURE: "CT1" };

function places() {
  const K = window.kakao && window.kakao.maps && window.kakao.maps.services;
  if (!K || !K.Places) return null;
  return new K.Places();
}

function geocoder() {
  const K = window.kakao && window.kakao.maps && window.kakao.maps.services;
  if (!K || !K.Geocoder) return null;
  return new K.Geocoder();
}

function kakaoBounds(bbox) {
  const K = window.kakao && window.kakao.maps;
  if (!K || !bbox) return null;
  const [[swLat, swLng], [neLat, neLng]] = bbox;
  return new K.LatLngBounds(new K.LatLng(swLat, swLng), new K.LatLng(neLat, neLng));
}

/* 카카오 결과 한 줄 → 우리 장소 모양 */
function mapResult(r, fallbackKind) {
  const lat = parseFloat(r.y), lng = parseFloat(r.x);
  if (!inKorea(lat, lng)) return null;
  return {
    name: r.place_name,
    lat, lng,
    address: r.road_address_name || r.address_name || "",
    url: r.place_url || "",
    kind: CAT_TO_KIND[r.category_group_code] || fallbackKind || "spot",
    kakao_place_id: r.id ? String(r.id) : null,
    category: r.category_name || "",
    phone: r.phone || "",
    source: "search",
  };
}


/* ============================================================
   이름으로 검색

   지역 범위를 넘겨 그 안에서 먼저 찾습니다. 안 그러면 "횟집" 으로
   검색했을 때 부산 가게가 강릉 여행 목록에 섞입니다.
   범위 안에 없으면 전국으로 다시 찾고 "지역 밖" 표시를 붙입니다.
   ============================================================ */
export function searchByKeyword(query, opts = {}) {
  const q = String(query || "").trim();
  lastNote = "";
  if (!q) return Promise.resolve([]);

  if (useNaver()) return naverKeyword(q, opts);

  const svc = places();
  if (!svc) return Promise.reject(new Error("지도 검색을 쓸 수 없어요. 카카오 키를 확인해주세요."));

  const { bbox = null, size = 15, kind = null } = opts;

  const run = (useBounds) => new Promise((resolve) => {
    const options = { size: Math.min(size, 15) };
    const b = useBounds ? kakaoBounds(bbox) : null;
    if (b) options.bounds = b;

    svc.keywordSearch(q, (data, status) => {
      const OK = window.kakao.maps.services.Status.OK;
      if (status !== OK || !Array.isArray(data)) return resolve([]);
      resolve(data.map((r) => mapResult(r, kind)).filter(Boolean));
    }, options);
  });

  return (async () => {
    let hits = bbox ? await run(true) : [];
    if (hits.length) return hits.map((h) => ({ ...h, nearby: true }));

    hits = await run(false);
    // 범위 밖이면 표시해 둡니다 — 고르는 사람이 알아야 합니다
    return hits.map((h) => ({ ...h, nearby: bbox ? inBbox(h.lat, h.lng, bbox) : true }));
  })();
}


/* ------------------------------------------------------------
   네이버로 이름 검색

   ★ 카카오와 다른 점 둘
     ① 지역 범위를 넘길 수 없습니다. 네이버 지역 검색에는 bounds 가
        없습니다. 그래서 "횟집" 으로 찾으면 부산 가게가 섞일 수
        있습니다. 범위 안인지 밖인지는 받은 뒤에 우리가 표시합니다
        (nearby). 카카오는 "지역 안에서 먼저 찾고 없으면 전국" 이
        가능했는데, 여기서는 한 번에 전국입니다.
     ② 한 번에 5곳까지입니다. 더 넘겨볼 수도 없습니다.
        그래서 결과가 꽉 차면 "더 정확한 이름으로" 를 권합니다.
   ------------------------------------------------------------ */
async function naverKeyword(q, opts = {}) {
  const { bbox = null, size = 5, kind = null } = opts;

  if (!searchProxy) {
    throw new Error("장소 검색을 쓸 수 없어요. 네이버 검색 함수를 올려주세요.");
  }

  const got = await searchProxy(q, { size });
  if (!got || !Array.isArray(got.items)) {
    /* 왜 안 됐는지는 store 가 알고 있습니다. 여기서 추측해 적으면
       화면에 두 가지 다른 설명이 돌아다니게 됩니다. */
    return [];
  }

  const hits = mapNaverItems(got, kind);
  lastNote = capNote(hits, q);

  /* 범위 밖이면 표시해 둡니다 — 고르는 사람이 알아야 합니다 */
  return hits.map((h) => ({
    ...h,
    nearby: bbox ? inBbox(h.lat, h.lng, bbox) : true,
  }));
}


/* ============================================================
   카테고리로 주변 채우기 — 큐레이션 파일이 없는 지역용

   ★ 결과를 우리 DB 에 저장하지 않습니다.
     카카오 운영 정책이 "필요할 때 실시간 호출, 배치로 받아 저장은
     금지" 이기 때문입니다. 화면에 그릴 때마다 다시 부릅니다.
     사용자가 직접 고른 장소를 저장하는 것은 별개로 괜찮습니다.
   ============================================================ */
export function searchByCategory(code, opts = {}) {
  /* ★ 네이버에는 카테고리 검색이 없습니다.
     지역 검색은 글자로만 찾고, 분류로 훑는 기능이 없습니다.
     억지로 "강릉 관광명소" 처럼 글자를 만들어 넣을 수도 있지만
     5곳밖에 안 나오고 품질이 들쭉날쭉해서, 지역 배경으로 깔기엔
     없는 것보다 나쁩니다. 그래서 비웁니다.

     대신 큐레이션 파일(app/assets/pois/<지역>.json)은 그대로
     쓰입니다 — 강릉·제주·부산처럼 파일이 있는 지역은 배경
     관광지가 똑같이 보입니다. 파일이 없는 지역만 비는데, 그건
     지도에 핀이 좀 적은 것일 뿐 기능이 막히는 게 아닙니다. */
  if (useNaver()) return Promise.resolve([]);

  const svc = places();
  if (!svc) return Promise.resolve([]);

  const { bbox = null, center = null, radius = 10000, size = 15 } = opts;

  return new Promise((resolve) => {
    const options = { size: Math.min(size, 15) };
    const b = kakaoBounds(bbox);
    if (b) options.bounds = b;
    else if (center) {
      options.location = new window.kakao.maps.LatLng(center[0], center[1]);
      options.radius = radius;
    }

    svc.categorySearch(code, (data, status) => {
      const OK = window.kakao.maps.services.Status.OK;
      if (status !== OK || !Array.isArray(data)) return resolve([]);
      resolve(data.map((r) => mapResult(r)).filter(Boolean));
    }, options);
  });
}

/* 지역의 대표 관광지 — 큐레이션 파일이 없을 때 */
export async function seedSpots(region, limit = 12) {
  if (!region) return [];
  const got = await searchByCategory(CATEGORY.SIGHT, {
    bbox: region.bbox, center: region.center, size: 15,
  });
  return got.slice(0, limit).map((s) => ({ ...s, kind: "spot", seeded: true }));
}

/* ============================================================
   주소로 찾기

   ★ 왜 따로 필요한가

   네이버 숙소 페이지나 에어비앤비 링크에는 좌표가 없습니다. 브라우저는
   남의 사이트 페이지를 읽을 수 없으니(CORS) 링크만으로는 위치를 알 수가
   없습니다. 그런데 그 페이지에 적힌 "주소 한 줄"은 사용자가 복사할 수
   있습니다. 그걸 받아서 좌표로 바꿔주면, 서버 없이도 지도에 뜹니다.

   이름 검색(keywordSearch)과는 다른 API 입니다. "강원특별자치도 강릉시
   사천면 가둔지길 24" 같은 도로명 주소는 이름 검색으로는 잘 안 나옵니다.
   ============================================================ */
export function looksLikeAddress(v) {
  const t = String(v || "").trim();
  if (t.length < 6) return false;
  /* 도로명(…로/…길 + 번호) 또는 지번(…동/…리 + 번지) 꼴 */
  return /(로|길)\s*\d/.test(t) || /(동|리|가)\s*\d+(-\d+)?\s*$/.test(t)
      || /(특별자치도|광역시|특별시|[가-힣]+시|[가-힣]+군|[가-힣]+구)\s/.test(t);
}

export function searchByAddress(addr, opts = {}) {
  const { kind = null } = opts;

  /* ★ 이건 네이버도 지도 SDK 로 됩니다 — 서버가 필요 없습니다.
     naver.maps.Service.geocode 가 주소→좌표를 해줍니다.
     (없는 건 상호명 검색뿐입니다) */
  if (useNaver()) return naverAddress(addr, kind);

  return new Promise((resolve) => {
    const geo = geocoder();
    if (!geo) return resolve([]);
    geo.addressSearch(String(addr || "").trim(), (res, status) => {
      if (status !== window.kakao.maps.services.Status.OK || !Array.isArray(res)) {
        return resolve([]);
      }
      const out = [];
      for (const r of res) {
        const lat = parseFloat(r.y), lng = parseFloat(r.x);
        if (!inKorea(lat, lng)) continue;
        out.push({
          name: r.road_address ? r.road_address.building_name || "" : "",
          lat, lng,
          address: (r.road_address && r.road_address.address_name)
                || (r.address && r.address.address_name) || String(addr),
          url: "", kind: kind || "spot", kakao_place_id: null,
          source: "address",
        });
      }
      resolve(out);
    });
  });
}


/* ------------------------------------------------------------
   네이버로 주소 → 좌표

   naver.maps.Service.geocode({query}, cb) 를 씁니다.
   cb(status, response) 이고 response.v2.addresses 가 결과입니다.
   각 줄에 x(경도) / y(위도) 가 문자열로 들어 있습니다.

   ★ 지도 SDK 가 떠 있어야 합니다.
     상호명 검색과 달리 이건 지도 쪽 기능이라, 열쇠가 없거나
     SDK 가 안 떴으면 빈 배열입니다 — 던지지 않습니다. 부르는
     쪽(room.js)이 "주소로도 못 찾았다" 로 이어가면 됩니다.
   ------------------------------------------------------------ */
function naverAddress(addr, kind) {
  const q = String(addr || "").trim();
  return new Promise((resolve) => {
    const S = window.naver && window.naver.maps && window.naver.maps.Service;
    if (!S || typeof S.geocode !== "function" || !q) return resolve([]);

    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    /* 콜백이 안 오는 경우(열쇠 거부 등)에 영원히 매달리지 않게 */
    setTimeout(() => finish([]), 8000);

    try {
      S.geocode({ query: q }, (status, res) => {
        const rows = res && res.v2 && Array.isArray(res.v2.addresses)
          ? res.v2.addresses : [];
        if (status !== "OK" || !rows.length) return finish([]);

        const out = [];
        for (const r of rows) {
          const lat = parseFloat(r.y), lng = parseFloat(r.x);
          if (!inKorea(lat, lng)) continue;
          out.push({
            /* 건물 이름이 있으면 이름으로 씁니다 — 카카오판과 같은 규칙.
               네이버는 addressElements 안에 BUILDING_NAME 으로 줍니다. */
            name: buildingName(r),
            lat, lng,
            address: r.roadAddress || r.jibunAddress || q,
            url: "", kind: kind || "spot", kakao_place_id: null,
            source: "address",
          });
        }
        finish(out);
      });
    } catch (_) {
      finish([]);
    }
  });
}

function buildingName(row) {
  const els = row && Array.isArray(row.addressElements) ? row.addressElements : [];
  for (const e of els) {
    const types = Array.isArray(e.types) ? e.types : [];
    if (types.includes("BUILDING_NAME") && e.longName) return String(e.longName);
  }
  return "";
}


/* 지역의 출발·귀가 지점 (regions.js 의 hubQuery 로 찾습니다)
   좌표를 손으로 적지 않는 이유: 역이 이전해도 저절로 맞고,
   제가 기억으로 적은 좌표가 틀릴 일이 없습니다. */
export async function findHub(region) {
  if (!region || !region.hubQuery) return null;
  try {
    const hits = await searchByKeyword(region.hubQuery, { bbox: region.bbox, size: 5 });
    const best = hits.find((h) => h.nearby) || hits[0];
    if (!best) return null;
    return { name: best.name, lat: best.lat, lng: best.lng };
  } catch (_) {
    return null;
  }
}


/* ============================================================
   링크에서 좌표 뽑기 — 1단계 (네트워크 0)

   ★ 핵심 요령: 숫자 쌍을 찾은 뒤 "한국 안에 떨어지는 순서"를 고릅니다.
     네이버는 lng,lat 순서인데 형식이 자주 바뀌고, 구글은 lat,lng 입니다.
     순서를 외우는 대신 둘 다 시도해서 말이 되는 쪽을 씁니다.
     한국 밖은 어차피 받지 않으므로 애매할 일이 없습니다.
   ============================================================ */
function pick(a, b) {
  if (inKorea(a, b)) return { lat: a, lng: b };
  if (inKorea(b, a)) return { lat: b, lng: a };
  return null;
}

export function coordsFromUrl(raw) {
  const url = String(raw || "");
  if (!url) return null;

  const num = "(-?\\d{1,3}\\.\\d{3,})";

  const patterns = [
    // 구글: @37.77,128.94,15z  /  !3d37.77!4d128.94
    new RegExp(`@${num},${num}`),
    new RegExp(`!3d${num}!4d${num}`),
    // 네이버 신형: ?c=128.94,37.77,15,0,0,0,dh  (lng,lat)
    new RegExp(`[?&]c=${num},${num}`),
    // 이름 있는 값들 — 순서를 믿지 않고 pick 이 판단합니다
    new RegExp(`[?&]lat=${num}[^]*?[?&](?:lng|lon|long)=${num}`),
    new RegExp(`[?&](?:lng|lon|long)=${num}[^]*?[?&]lat=${num}`),
    new RegExp(`[?&]y=${num}[^]*?[?&]x=${num}`),
    new RegExp(`[?&]x=${num}[^]*?[?&]y=${num}`),
    // 카카오 link/map/이름,위도,경도
    new RegExp(`/link/(?:map|to)/[^/]*,${num},${num}`),
    // 마지막 수단: 주소 어딘가의 숫자 쌍
    new RegExp(`${num}[,/\\s]+${num}`),
  ];

  for (const re of patterns) {
    const m = url.match(re);
    if (!m) continue;
    const hit = pick(parseFloat(m[1]), parseFloat(m[2]));
    if (hit) return { ...hit, source: "link" };
  }
  return null;
}

/* 주소에서 장소 이름처럼 보이는 것 뽑기 — 3단계(검색 폴백)용 */
export function nameFromUrl(raw) {
  const url = String(raw || "");
  if (!url) return "";

  let u;
  try { u = new URL(url); } catch (_) { return ""; }

  // 쿼리에 대놓고 들어 있는 경우
  for (const k of ["q", "query", "keyword", "name", "title", "search"]) {
    const v = u.searchParams.get(k);
    if (v && v.trim()) return decodeURIComponent(v).trim().slice(0, 40);
  }

  // 경로 조각 중 한글이 섞인 것 (대개 장소 이름입니다)
  const parts = u.pathname.split("/").filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch (_) { return p; }
  });
  for (const p of parts.reverse()) {
    if (!/[가-힣]/.test(p) || p.length > 60) continue;
    // 카카오 link/map/강릉역,37.7637,128.899 처럼 이름 뒤에 좌표가 붙는 경우
    const clean = p.replace(/,\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*$/, "")
                   .replace(/[+_]/g, " ")
                   .trim();
    if (clean) return clean.slice(0, 40);
  }
  return "";
}

/* 단축 주소인가 — 2단계(서버 거치기)가 필요한 호스트 */
const SHORTENERS = ["naver.me", "kko.to", "kakao.to", "maps.app.goo.gl", "goo.gl", "abnb.me"];
export function isShortUrl(raw) {
  try {
    const h = new URL(String(raw)).hostname.toLowerCase();
    return SHORTENERS.some((s) => h === s || h.endsWith("." + s));
  } catch (_) { return false; }
}


/* ============================================================
   위치를 못 찾았을 때, 사이트에 맞는 안내를 합니다

   ★ "못 찾았어요" 만 띄우면 사용자는 자기가 뭘 잘못했는지 찾습니다.
     실제로는 그 사이트가 좌표를 안 주는 것이고, 할 수 있는 일이
     따로 있습니다. 그걸 알려주는 게 맞습니다.
   ============================================================ */
function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ""; }
}

/* ★ 도메인을 정규식으로 느슨하게 맞추면 안 됩니다.

   처음에 /airbnb\.[a-z.]+$/ 라고 썼더니 "airbnb.com.evil.io" 가
   에어비앤비로 잡혔습니다. 여기서는 안내 문구만 바뀌는 정도지만,
   같은 버릇으로 허용 목록을 쓰면 그게 바로 뚫리는 방식입니다.
   (resolve-link 의 safe.js 도 같은 이유로 목록 비교를 씁니다)

   그래서 "정확히 그 도메인이거나, 그 도메인으로 끝나는 하위 도메인"
   만 인정합니다. */
const BOOKING_SITES = [
  "airbnb.co.kr", "airbnb.com", "abnb.me",
  "booking.com", "agoda.com", "yanolja.com", "goodchoice.kr",
  "expedia.co.kr", "expedia.com",
];

export function isBookingSite(url) {
  const h = hostOf(url);
  return BOOKING_SITES.some((d) => h === d || h.endsWith("." + d));
}

export function hintFor(url) {
  const h = hostOf(url);

  /* ★ 에어비앤비는 "못 하는" 게 아니라 "안 알려주는" 것입니다.

     예약 전까지 정확한 위치를 공개하지 않고 지도에 동그라미만
     보여줍니다. 그 동그라미는 페이지 안쪽 데이터라 브라우저가
     읽을 수 없고(CORS), 서버로 긁는 것은 차단되는 데다 남의
     데이터를 가져오는 일입니다.

     ★ 그런데 중요한 사실: 그 동그라미를 보고 사용자가 직접 찍으면
       정확도가 똑같습니다. 어차피 동그라미니까요. 그러니 "못
       해요"가 아니라 "그게 같은 결과예요"라고 말하는 게 맞습니다. */
  if (h.includes("airbnb") || h.includes("abnb.me")) {
    return "에어비앤비는 예약 전까지 정확한 위치를 안 알려주고 지도에 동그라미만 보여줘요. "
         + "그 동그라미 자리를 아래 지도에서 직접 찍으면 정확도가 같아요. "
         + "링크는 '예약 링크' 칸으로 옮겨뒀어요.";
  }
  if (h.includes("booking.com") || h.includes("agoda") || h.includes("yanolja")
      || h.includes("goodchoice") || h.includes("expedia")) {
    return "이 예약 사이트는 좌표를 알려주지 않아요. "
         + "숙소 이름이나 주소로 찾거나, 지도에서 직접 찍어주세요. "
         + "링크는 '예약 링크' 칸으로 옮겨뒀어요.";
  }
  if (isShortUrl(url)) {
    return "짧은 링크를 열어보지 못했어요. 이름이나 주소로 찾거나 지도에서 찍어주세요.";
  }
  return "이 링크에서는 위치를 못 찾았어요. 이름이나 주소로 찾거나 지도에서 찍어주세요.";
}


/* ============================================================
   링크 하나를 장소로 — 네 단계를 차례로

   돌려주는 모양:
     { ok:true,  place:{...} }                 바로 쓸 수 있음
     { ok:false, candidates:[...], reason }    골라야 함 (검색 결과)
     { ok:false, candidates:[],   reason }     지도에서 찍어야 함

   resolveShort 는 2단계를 해주는 함수입니다. 없으면 건너뜁니다
   (Edge Function 을 아직 배포하지 않아도 1·3·4 단계로 동작합니다).
   ============================================================ */
export async function resolveLink(raw, opts = {}) {
  const url = String(raw || "").trim();
  const { bbox = null, kind = null, resolveShort = null } = opts;

  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, candidates: [], reason: "주소가 아니에요. https:// 로 시작하는 링크를 붙여넣어주세요." };
  }

  /* 1단계 — 주소 자체에 좌표가 있나 */
  const direct = coordsFromUrl(url);
  if (direct) {
    return {
      ok: true,
      place: {
        name: nameFromUrl(url) || "이름 없는 장소",
        lat: direct.lat, lng: direct.lng,
        url, kind: kind || "spot", source: "link",
        address: "", kakao_place_id: null,
      },
    };
  }

  /* 2단계 — 단축 주소면 서버가 Location 헤더만 따라가 줍니다 */
  if (isShortUrl(url) && typeof resolveShort === "function") {
    try {
      const got = await resolveShort(url);
      if (got && inKorea(got.lat, got.lng)) {
        return {
          ok: true,
          place: {
            name: got.name || nameFromUrl(url) || "이름 없는 장소",
            lat: got.lat, lng: got.lng,
            url, kind: kind || "spot", source: "link",
            address: got.address || "", kakao_place_id: null,
          },
        };
      }
    } catch (_) { /* 3단계로 */ }
  }

  /* 3단계 — 이름을 뽑아 카카오로 검색 */
  const guess = nameFromUrl(url);
  if (guess) {
    try {
      const hits = await searchByKeyword(guess, { bbox, size: 8, kind });
      if (hits.length) {
        return {
          ok: false,
          candidates: hits.map((h) => ({ ...h, url })),
          reason: `"${guess}" 로 찾아봤어요. 맞는 곳을 골라주세요.`,
        };
      }
    } catch (_) { /* 4단계로 */ }
  }

  /* 4단계 — 직접 알려주기.
     예약 사이트면 "지도에서 찍기"로 바로 이어주라고 알려줍니다. */
  return {
    ok: false,
    candidates: [],
    reason: hintFor(url),
    pick: isBookingSite(url),
    bookingUrl: isBookingSite(url) ? url : null,
  };
}
