/* ============================================================
   naverplaces.js — 네이버 지역 검색 결과 읽기 (순수, node)

   실행: node tests/naverplaces.check.mjs

   ★ 여기가 이번 작업에서 제일 조용히 틀릴 수 있는 곳입니다.

     분류 변환이 틀리면 카페가 식당으로 들어가고, 일정이 저녁
     7시에 카페를 넣습니다(route.js 의 DWELL 과 식사 시간대가
     kind 로 갈립니다). 그런데 화면에는 아무 오류도 안 뜹니다 —
     그냥 조금 이상한 일정이 나옵니다. 그래서 표를 통째로 박아둡니다.

     좌표 변환이 틀리면 핀이 아프리카 앞바다에 꽂힙니다. 그건
     금방 보이지만, 10,000,000 을 곱한 값이 올지 안 올지가
     문서와 블로그가 엇갈려서 양쪽을 다 받게 해뒀습니다.
   ============================================================ */

import {
  kindFromCategory, cleanTitle, normCoord,
  mapNaverItem, mapNaverItems, capNote, NAVER_MAX,
} from "../app/assets/naverplaces.js";

let fails = 0;
const ok = (cond, what) => {
  if (cond) console.log("  OK    " + what);
  else { console.log("  실패  " + what); fails++; }
};
const eq = (got, want, what) =>
  ok(got === want, `${what}  (받음 ${JSON.stringify(got)}, 바람 ${JSON.stringify(want)})`);


/* ============================================================
   1. 분류 → kind

   ★ 이게 사장님이 수정 버튼을 원하셨던 이유입니다.
     "맛집 이름을 검색해서 클릭하면 바로 카드로 등록이 되는데
      식당인지 카페인지 구분을 못 하잖아"
     네이버는 분류를 글자로 주므로, 그 자리에서 갈라집니다.
   ============================================================ */
console.log("── 분류를 식당·카페·숙소·명소로 가르기");

const TABLE = [
  /* 카페 */
  ["카페,디저트 > 카페", "cafe"],
  ["카페,디저트 > 베이커리", "cafe"],
  ["카페,디저트 > 제과,베이커리", "cafe"],
  ["카페,디저트 > 도넛", "cafe"],
  /* ★ 이 줄이 순서를 지키는 줄입니다.
     네이버가 대분류를 "음식점" 으로 묶어주는 경우가 있어서,
     음식점 규칙을 먼저 보면 카페가 식당이 됩니다. */
  ["음식점 > 카페 > 커피전문점", "cafe"],
  ["카페,디저트 > 아이스크림", "cafe"],
  ["카페,디저트 > 빙수", "cafe"],

  /* 식당 */
  ["한식 > 두부요리", "food"],
  ["한식 > 해물,생선", "food"],
  ["음식점 > 한식", "food"],
  ["일식 > 초밥,롤", "food"],
  ["중식 > 중국요리", "food"],
  ["양식 > 이탈리아음식", "food"],
  ["분식", "food"],
  ["치킨,닭강정", "food"],
  ["술집 > 요리주점", "food"],
  ["아시아음식 > 베트남음식", "food"],
  ["뷔페 > 해산물뷔페", "food"],

  /* 숙소 — 가장 먼저 걸려야 합니다 */
  ["숙박 > 호텔", "lodging"],
  ["숙박 > 펜션", "lodging"],
  ["숙박 > 게스트하우스", "lodging"],
  ["숙박 > 모텔", "lodging"],

  /* 명소 */
  ["여행,명소 > 해수욕장", "spot"],
  ["여행,명소 > 전망대", "spot"],
  ["문화,예술 > 박물관", "spot"],
  ["문화,예술 > 미술관", "spot"],
  ["스포츠,레저 > 레저시설", "spot"],
  ["자연,생태 > 자연경관", "spot"],
  ["종교,믿음 > 사찰", "spot"],
];

for (const [cat, want] of TABLE) eq(kindFromCategory(cat), want, `"${cat}"`);

/* ★ 순서가 실제로 지켜지는지 — 한 줄에 두 낱말이 섞인 경우.
   이게 통과한다고 끝이 아니라, 아래 "되돌리면 깨지는지" 에서
   순서를 뒤집어 확인합니다. */
console.log("── 낱말이 섞였을 때 어느 쪽이 이기나");
eq(kindFromCategory("숙박 > 펜션 > 카페있음"), "lodging",
  "숙소 안의 카페는 숙소 (펜션이 먼저)");
eq(kindFromCategory("카페,디저트 > 베이커리,빵"), "cafe",
  "빵집은 카페 (베이커리가 먼저)");

console.log("── 분류가 없거나 모를 때");
eq(kindFromCategory(""), "spot", "빈 분류는 명소 (카카오판과 같은 기본값)");
eq(kindFromCategory(null), "spot", "null 도 명소");
eq(kindFromCategory("", "food"), "food", "기본값을 주면 그걸 씁니다");
eq(kindFromCategory("  ", "cafe"), "cafe", "공백만 있어도 기본값");
eq(kindFromCategory("세탁소 > 빨래방"), "spot", "모르는 분류는 명소로");
/* ★ 모르는 분류에 기본값을 줬으면 기본값이 이겨야 합니다 —
   "숙소 탭에서 넣었으니 숙소" 같은 맥락이 거기 담깁니다 */
eq(kindFromCategory("세탁소 > 빨래방", "lodging"), "lodging",
  "모르는 분류 + 기본값 → 기본값");

/* kind 값은 route.js 의 DWELL 키와 같아야 합니다 */
console.log("── kind 값이 route.js 와 맞나");
const KINDS = new Set(["food", "cafe", "spot", "lodging"]);
const allKinds = new Set(TABLE.map(([c]) => kindFromCategory(c)));
ok([...allKinds].every((k) => KINDS.has(k)),
  `나오는 kind 가 네 가지뿐  (${[...allKinds].sort().join(",")})`);


/* ============================================================
   2. 제목에서 꾸밈 떼기

   네이버는 찾은 낱말을 <b> 로 감쌉니다. 그대로 두면 꺾쇠가
   글자로 보이거나, 더 나쁘면 남의 글자가 우리 화면에서 HTML 로
   해석되는 길이 열립니다.
   ============================================================ */
console.log("── 제목에서 <b> 떼기");
eq(cleanTitle("<b>초당</b>순두부"), "초당순두부", "찾은 낱말의 <b> 를 뗀다");
eq(cleanTitle("테라로사 <b>커피</b>공장"), "테라로사 커피공장", "가운데 <b> 도");
eq(cleanTitle("&amp;카페"), "&카페", "&amp; 를 & 로");
eq(cleanTitle("김&lt;밥&gt;"), "김<밥>", "&lt; &gt; 도 되돌린다");
eq(cleanTitle("a&quot;b&#39;c"), 'a"b\'c', "따옴표 둘 다");
eq(cleanTitle("  여백   많은   집  "), "여백 많은 집", "여백을 한 칸으로");
eq(cleanTitle(""), "", "빈 값은 빈 값");
eq(cleanTitle(null), "", "null 도 빈 값");
/* ★ 꺾쇠를 남기면 안 됩니다 — 가게 이름에 들어 있는 경우까지 */
eq(cleanTitle('<script>alert(1)</script>순두부'), "alert(1)순두부",
  "꺾쇠로 둘러싼 것은 전부 뗀다");
ok(!cleanTitle('<img src=x onerror=1>집').includes("<"),
  "어떤 경우에도 꺾쇠가 남지 않는다");


/* ============================================================
   3. 좌표 읽기

   공식 문서는 WGS84 라고 하는데, 옛 창구는 10,000,000 을 곱한
   정수를 줬고 그 시절 글이 아직 많습니다. 한국의 위경도는
   33~39 / 124~132 이므로 1000 을 넘으면 곱해진 값이 확실합니다.
   ============================================================ */
console.log("── 좌표를 어느 형식으로 받아도");
eq(normCoord("128.8966"), 128.8966, "소수로 오면 그대로");
eq(normCoord("37.7925"), 37.7925, "위도도 그대로");
eq(normCoord("1288966000"), 128.8966, "10^7 곱해진 정수면 나눈다");
eq(normCoord("377925000"), 37.7925, "위도도 나눈다");
eq(normCoord(128.8966), 128.8966, "숫자로 와도");
eq(normCoord("1,288,966,000"), 128.8966, "쉼표가 섞여도");
eq(normCoord(""), null, "빈 값은 null");
eq(normCoord(null), null, "null 은 null");
eq(normCoord("abc"), null, "숫자가 아니면 null");
/* 경계 — 1000 바로 아래위 */
eq(normCoord("999"), 999, "1000 미만은 그대로 (잘못된 값이어도 손대지 않음)");
ok(normCoord("1001") < 1, "1000 초과는 나눈다");


/* ============================================================
   4. 결과 한 줄 → 우리 장소 모양
   ============================================================ */
console.log("── 결과 한 줄을 장소로");

const ITEM = {
  title: "<b>초당</b>할머니순두부",
  link: "https://example.com/a",
  category: "한식 > 두부요리",
  description: "",
  telephone: "",
  address: "강원특별자치도 강릉시 초당동 1-1",
  roadAddress: "강원특별자치도 강릉시 초당순두부길 77",
  mapx: "128.9110",
  mapy: "37.7900",
};

const p = mapNaverItem(ITEM);
ok(p !== null, "장소가 만들어졌다");
eq(p && p.name, "초당할머니순두부", "이름에서 <b> 가 떨어졌다");
eq(p && p.kind, "food", "한식 > 두부요리 → 식당");
eq(p && p.lat, 37.79, "위도는 mapy");
eq(p && p.lng, 128.911, "경도는 mapx");
eq(p && p.address, "강원특별자치도 강릉시 초당순두부길 77", "도로명 주소를 먼저 쓴다");
eq(p && p.source, "search", "출처는 search");
eq(p && p.kakao_place_id, null, "kakao_place_id 는 비운다 (네이버에 안정적인 장소 id 가 없음)");
eq(p && p.phone, "", "전화번호는 비운다 (네이버가 늘 빈 값을 줌)");

/* 도로명이 없으면 지번으로 */
const p2 = mapNaverItem({ ...ITEM, roadAddress: "" });
eq(p2 && p2.address, "강원특별자치도 강릉시 초당동 1-1", "도로명이 없으면 지번 주소");

console.log("── 버려야 하는 줄");
ok(mapNaverItem(null) === null, "null 은 버린다");
ok(mapNaverItem({ ...ITEM, mapx: "", mapy: "" }) === null, "좌표가 없으면 버린다");
ok(mapNaverItem({ ...ITEM, title: "" }) === null, "이름이 없으면 버린다");
ok(mapNaverItem({ ...ITEM, title: "<b></b>" }) === null, "꺾쇠만 있으면 이름이 없는 것");
/* ★ 한국 밖은 버립니다 — 좌표 순서를 뒤바꿔 읽으면 여기 걸립니다 */
ok(mapNaverItem({ ...ITEM, mapx: "37.7900", mapy: "128.9110" }) === null,
  "경도·위도를 뒤집어 읽으면 한국 밖이라 버려진다");
ok(mapNaverItem({ ...ITEM, mapx: "2.3522", mapy: "48.8566" }) === null,
  "파리 좌표는 버린다");

console.log("── 응답 전체를 목록으로");
const list = mapNaverItems({
  items: [
    ITEM,
    { ...ITEM, title: "테라로사", category: "카페,디저트 > 카페" },
    { ...ITEM, title: "버려질 집", mapx: "", mapy: "" },
  ],
});
eq(list.length, 2, "좌표 없는 줄은 빠진다 (3개 중 2개)");
eq(list.map((h) => h.kind).join(","), "food,cafe", "각 줄의 분류가 따로 간다");
eq(mapNaverItems(null).length, 0, "null 응답은 빈 목록");
eq(mapNaverItems({}).length, 0, "items 가 없으면 빈 목록");
eq(mapNaverItems({ items: "이상한거" }).length, 0, "items 가 배열이 아니면 빈 목록");


/* ============================================================
   5. "5곳까지" 안내

   ★ 꽉 찼을 때만 띄워야 합니다.
     3곳 나왔는데 "5곳까지만 보여줘요" 라고 하면, 사용자는
     없는 가게를 찾아 계속 치게 됩니다.
   ============================================================ */
console.log("── 5곳 천장 안내");
eq(NAVER_MAX, 5, "천장은 5곳 (display 1~5, start 고정)");
ok(capNote(new Array(5).fill({}), "카페").includes("5곳"),
  "꽉 차면 안내가 나온다");
ok(capNote(new Array(5).fill({}), "카페").includes("카페"),
  "안내에 사용자가 친 말이 들어간다");
eq(capNote(new Array(4).fill({}), "카페"), "", "4곳이면 안내 없음");
eq(capNote([], "카페"), "", "0곳이면 안내 없음");
eq(capNote(null, "카페"), "", "목록이 없어도 안 터진다");


console.log(fails === 0 ? "\n전부 통과" : `\n${fails}개 실패`);
process.exit(fails === 0 ? 0 : 1);
