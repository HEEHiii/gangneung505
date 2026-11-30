/* ============================================================
   naverplaces.js — 네이버 지역 검색 결과를 우리 장소 모양으로

   ★ 이 파일에는 네트워크가 없습니다. 전부 순수 함수입니다.
     실제 호출은 Edge Function 이 합니다(Client Secret 을 브라우저에
     둘 수 없어서요). 여기는 "받은 것을 어떻게 읽을까" 만 담습니다.
     그래서 node 로 바로 검사할 수 있습니다.

   ── 왜 Edge Function 을 거치나 ────────────────────────────
   네이버 지역 검색은 Client ID 와 **Client Secret** 두 개를 헤더에
   넣어야 합니다. Secret 을 브라우저에 두면 누구나 사장님 할당량을
   쓸 수 있습니다. 카카오는 지도 키 하나로 검색까지 됐는데
   (도메인 잠금이 보호 장치였습니다) 네이버는 그렇지 않습니다.

   ── 쓰는 곳 ──────────────────────────────────────────────
   공식 문서 (2026-11 확인):
     GET https://naverapihub.apigw.ntruss.com/search/v1/local
       ?query=초당순두부&display=5&sort=random
       X-NCP-APIGW-API-KEY-ID: {Client ID}
       X-NCP-APIGW-API-KEY:    {Client Secret}
   https://api.ncloud-docs.com/docs/en/naver-api-hub-search-local

   ★ 한 번에 5건이 천장입니다.
     display 가 1~5 이고 start 는 1 고정이라 더 넘겨볼 수도 없습니다.
     (카카오는 15건이었습니다) 그래서 화면에서 "더 정확한 이름으로"
     를 권해야 합니다 — 코드가 해결할 수 있는 문제가 아닙니다.

   ★ 옛 창구가 아닙니다.
     developers.naver.com 의 검색 API 는 2026-07-31 로 신규 발급이
     끝났고 기존 키도 2027-06-30 까지입니다. 지금 받는 곳은 NCP 의
     NAVER API HUB 이고, 호스트와 인증 헤더가 다릅니다.
     (openapi.naver.com + X-Naver-Client-Id 를 쓰는 블로그 글이
      아직 많습니다 — 그건 옛 것입니다)
   ============================================================ */

import { inKorea } from "./geo.js";

/* ============================================================
   분류 → 우리 kind

   ★ 이게 이번 전환에서 공짜로 얻은 것입니다.

   사장님이 수정 버튼을 원하셨던 이유가 이거였습니다 — "맛집 이름을
   검색해서 클릭하면 바로 카드로 등록이 되는데, 식당인지 카페인지
   구분을 못 하잖아." 카카오는 category_group_code(FD6/CE7)를 주는데
   keywordSearch 결과에는 비어 있을 때가 많았습니다.
   네이버는 "카페,디저트 > 카페" 처럼 글자로 줍니다.

   ★ 순서가 중요합니다 — 한 분류에 두 낱말이 같이 있을 때.

     "음식점 > 카페 > 커피전문점" 처럼 네이버가 대분류를 음식점으로
     묶어주는 경우가 있습니다. 음식점 규칙을 먼저 보면 이게 food 가
     되어, 카페가 저녁 7시 밥 자리에 들어갑니다(route.js 가 kind 로
     식사 시간대를 가립니다). 화면에는 아무 오류도 안 뜨고,
     그냥 조금 이상한 일정이 나옵니다.

     같은 이유로 숙박을 가장 먼저 봅니다 — "숙박 > 펜션 > 카페있음".

     그래서 숙박 → 카페 → 음식점 → 명소 순입니다.
     (검사에서 순서를 뒤집어 보면 실제로 깨집니다)

   ★ kind 값은 route.js 의 DWELL 키와 같아야 합니다
     (food 70분, cafe 50분, spot 60분, lodging 0).
   ============================================================ */
const RULES = [
  /* 숙박을 가장 먼저 — 펜션 안의 카페 때문에 엉뚱한 데로 가지 않게 */
  [/숙박|호텔|모텔|펜션|게스트하우스|리조트|민박|여관|한옥스테이|콘도/, "lodging"],

  /* 카페를 음식점보다 먼저 — 베이커리·제과가 빵(food)으로 가지 않게 */
  [/카페|커피|디저트|베이커리|제과|도넛|아이스크림|빙수|요거트|차전문/, "cafe"],

  /* 음식점 — 네이버 대분류가 요리 종류로 바로 나옵니다 */
  [/음식점|한식|중식|일식|양식|분식|치킨|피자|패스트푸드|뷔페|술집|주점|호프|이자카야|포차|고기|해물|해산물|국수|족발|보쌈|곱창|샐러드|아시아음식|퓨전|도시락|간식|요리/, "food"],

  /* 명소 — 나머지 중에 "가서 보는 곳" */
  [/여행|명소|관광|문화|예술|박물관|미술관|전시|공원|해수욕장|해변|자연|생태|전망대|테마파크|레저|스포츠|사찰|종교|시장|서점|체험/, "spot"],
];

export function kindFromCategory(cat, fallback = null) {
  const s = String(cat || "");
  if (!s.trim()) return fallback || "spot";
  for (const [re, kind] of RULES) if (re.test(s)) return kind;
  return fallback || "spot";
}


/* ============================================================
   제목에서 꾸밈 떼기

   네이버 검색은 찾은 낱말을 <b> 로 감싸서 돌려줍니다.
     "<b>초당</b>순두부"
   그대로 카드에 넣으면 꺾쇠가 글자로 보이거나(esc 를 거치면)
   굵게 나옵니다(안 거치면 — 그쪽이 더 나쁩니다. 남이 쓴 글자가
   우리 화면에서 HTML 로 해석되는 길을 열어두는 셈이니까요).
   그래서 받자마자 떼어냅니다.
   ============================================================ */
const ENTITIES = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"',
  "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
};

export function cleanTitle(s) {
  return String(s || "")
    .replace(/<[^>]*>/g, "")                                  // 모든 꺾쇠 떼기
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] || m)
    .replace(/\s+/g, " ")
    .trim();
}


/* ============================================================
   좌표 읽기

   공식 문서는 mapx = 경도, mapy = 위도, WGS84 라고 합니다.
   그런데 옛 창구(developers.naver.com)는 10,000,000 을 곱한
   정수로 줬고, 그 시절 글이 아직 많습니다. 실제로 어느 쪽이 올지
   확실치 않으니 양쪽을 다 받습니다.

   가르는 기준: 한국의 위경도는 33~39 / 124~132 입니다. 1000 을
   넘으면 곱해진 값이 확실합니다. 어림짐작이 아니라 범위로
   갈라지므로 틀릴 여지가 없습니다.
   ============================================================ */
export function normCoord(v) {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.abs(n) > 1000 ? n / 1e7 : n;
}


/* ============================================================
   결과 한 줄 → 우리 장소 모양

   카카오판 mapResult 와 같은 키를 내놓습니다. 그래야 카드와
   투표가 어느 지도에서 넣은 장소인지 몰라도 됩니다.

   ★ kakao_place_id 는 null 입니다.
     중복 추가를 막던 그 열이 네이버 장소에는 안 걸립니다.
     네이버 지역 검색에는 안정적인 장소 id 가 없습니다 — link 가
     업체 홈페이지라 바뀌고, 없기도 합니다. 없는 걸 있는 척
     채워 넣으면 "다른 가게인데 같은 것으로 묶이는" 사고가 납니다.
     그래서 비웁니다. 같은 집을 두 번 넣는 쪽이 덜 나쁩니다.
   ============================================================ */
export function mapNaverItem(item, fallbackKind = null) {
  if (!item) return null;
  const lat = normCoord(item.mapy);
  const lng = normCoord(item.mapx);
  if (lat == null || lng == null || !inKorea(lat, lng)) return null;

  const name = cleanTitle(item.title);
  if (!name) return null;

  return {
    name,
    lat, lng,
    address: cleanTitle(item.roadAddress || item.address || ""),
    url: String(item.link || ""),
    kind: kindFromCategory(item.category, fallbackKind),
    kakao_place_id: null,
    category: cleanTitle(item.category || ""),
    phone: "",                 // 네이버는 telephone 을 늘 빈 값으로 줍니다
    source: "search",
  };
}

/* 응답 전체 → 장소 배열 */
export function mapNaverItems(body, fallbackKind = null) {
  const items = body && Array.isArray(body.items) ? body.items : [];
  return items.map((it) => mapNaverItem(it, fallbackKind)).filter(Boolean);
}


/* ============================================================
   한 번에 5건이라는 천장을 사람 말로

   검색창 아래에 띄울 안내입니다. 결과가 5개 꽉 차 있으면
   "더 있을 수 있다" 는 뜻이므로 그때만 말해줍니다.
   ============================================================ */
export const NAVER_MAX = 5;

export function capNote(hits, query) {
  if (!Array.isArray(hits) || hits.length < NAVER_MAX) return "";
  return `네이버 검색은 한 번에 ${NAVER_MAX}곳까지 보여줘요. ` +
         `찾는 곳이 없으면 "${String(query || "").trim()}" 보다 ` +
         "더 정확한 이름으로 찾아보세요.";
}
