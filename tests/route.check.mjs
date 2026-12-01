/* ============================================================
   일정 자동 생성 — 순수 함수 검사

   실행: node tests/route.check.mjs

   ★ 여기서 막으려는 두 가지 실패

   1) 3일 이상에서 한 날에 전부 몰림
      2일이면 각 날의 끝점이 달라(1일차는 숙소에서 끝) 이동시간만
      줄여도 저절로 균형이 맞습니다. 그런데 3일 이상은 중간 날이
      "숙소 → … → 숙소" 라, 순수 이동 최소화가 한 날에 다 몰고
      나머지를 비우려 합니다. 숙소 왕복이 날마다 생기니까요.
      그 결과는 일정표로서 아무 쓸모가 없습니다.

   2) 횟집이 아침 10시 반에
      투표는 "무엇"의 순위이지 "언제"가 아닙니다. 이동시간만 보는
      최적화기는 회를 10:30 에, 카페를 21:00 에 아무렇지 않게
      배치합니다. 그러면 사용자는 기능이 고장났다고 결론 내리고
      전부 손으로 고칩니다. 일정 자동 생성의 가장 큰 제품 리스크입니다.
   ============================================================ */

import {
  buildItinerary, enumerateDays, toMin, OPTIONS, ANCHORS,
  estimateSec, TRANSPORT, WALK_FAR_KM,
} from "../app/assets/route.js";

let fails = 0;
const ok = (cond, what) => {
  if (cond) console.log("  OK    " + what);
  else { console.log("  실패  " + what); fails++; }
};
const eq = (got, want, what) =>
  ok(JSON.stringify(got) === JSON.stringify(want), `${what}  (받음 ${JSON.stringify(got)})`);

const HUB = { name: "강릉역", lat: 37.7639, lng: 128.8990 };
const LODGING = { name: "오붓한강릉", lat: 37.8250, lng: 128.8780 };
const PLACES = [
  { id: "a", name: "초당순두부",   lat: 37.7956, lng: 128.9142, kind: "food" },
  { id: "b", name: "안목해변 카페", lat: 37.7733, lng: 128.9471, kind: "cafe" },
  { id: "c", name: "경포대",       lat: 37.7955, lng: 128.8963, kind: "spot" },
  { id: "d", name: "오죽헌",       lat: 37.7792, lng: 128.8783, kind: "spot" },
  { id: "e", name: "주문진 회센터", lat: 37.8960, lng: 128.8295, kind: "food" },
  { id: "f", name: "정동진",       lat: 37.6908, lng: 129.0335, kind: "spot" },
];

const build = (start, end, over = {}) => buildItinerary({
  days: enumerateDays(start, end),
  hub: HUB, lodging: LODGING, places: PLACES, ...over,
});
const placeSlots = (day) => day.slots.filter((s) => s.placeId);

/* ============================================================
   1. 날짜 펼치기
   ============================================================ */
console.log("── 날짜 펼치기");
eq(enumerateDays("2027-01-23", "2027-01-23").length, 1, "같은 날이면 하루 (0박)");
eq(enumerateDays("2027-01-23", "2027-01-24").length, 2, "1박이면 이틀");
eq(enumerateDays("2027-01-23", "2027-01-26").length, 4, "3박이면 나흘");
eq(enumerateDays("2027-01-24", "2027-01-23").length, 0, "끝이 시작보다 빠르면 빈 배열");
eq(enumerateDays("", "").length, 0, "빈 값이면 빈 배열");
ok(enumerateDays("2027-01-01", "2027-12-31").length <= 16, "아무리 길어도 상한이 있다");
eq(enumerateDays("2027-02-28", "2027-03-01").map((d) => d.date),
   ["2027-02-28", "2027-03-01"], "달을 넘어가도 맞다");
eq(enumerateDays("2028-02-28", "2028-03-01").map((d) => d.date),
   ["2028-02-28", "2028-02-29", "2028-03-01"], "윤년 2월 29일을 빠뜨리지 않는다");
eq(enumerateDays("2027-01-23", "2027-01-23")[0].dow, "토", "요일이 맞다");

/* ============================================================
   2. 장소가 하나도 빠지거나 겹치지 않는가
   ============================================================ */
console.log("── 장소가 정확히 한 번씩");
for (const [s, e, label] of [
  ["2027-01-23", "2027-01-23", "0박"],
  ["2027-01-23", "2027-01-24", "1박"],
  ["2027-01-23", "2027-01-25", "2박"],
  ["2027-01-23", "2027-01-27", "4박"],
]) {
  const r = build(s, e);
  const ids = r.itinerary.flatMap((d) => placeSlots(d).map((x) => x.placeId)).sort();
  eq(ids, PLACES.map((p) => p.id).sort(), `${label} — 6곳이 정확히 한 번씩 들어감`);
}

/* ============================================================
   3. ★ 한 날에 몰리지 않는가
   ============================================================ */
console.log("── 한 날에 몰리지 않는가");
{
  for (const [s, e, D] of [["2027-01-23","2027-01-25",3], ["2027-01-23","2027-01-26",4]]) {
    const r = build(s, e);
    const counts = r.itinerary.map((d) => placeSlots(d).length);
    const spread = Math.max(...counts) - Math.min(...counts);
    ok(spread <= 1, `${D}일 — 날마다 장소 수 차이가 1 이내  (${counts.join("/")})`);
    ok(!counts.includes(0), `${D}일 — 빈 날이 없다  (${counts.join("/")})`);
    ok(Math.max(...counts) <= OPTIONS.maxPerDay,
      `${D}일 — 하루 ${OPTIONS.maxPerDay}곳 상한을 지킴  (최대 ${Math.max(...counts)})`);
  }
}
{
  /* 장소가 많을 때도 (2-opt 경로) */
  const many = Array.from({ length: 12 }, (_, i) => ({
    id: `m${i}`, name: `곳${i}`, kind: ["spot", "food", "cafe"][i % 3],
    lat: 37.70 + (i % 4) * 0.05, lng: 128.85 + Math.floor(i / 4) * 0.06,
  }));
  const r = buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-26"), hub: HUB, lodging: LODGING, places: many,
  });
  const counts = r.itinerary.map((d) => placeSlots(d).length);
  eq(counts.reduce((a, b) => a + b, 0), 12, "12곳이 전부 들어감");
  ok(Math.max(...counts) - Math.min(...counts) <= 1,
    `12곳도 고르게 나뉨  (${counts.join("/")})`);
}

/* ============================================================
   4. ★ 밥은 밥때에
   ============================================================ */
console.log("── 밥은 밥때에");
{
  const [lunchS, lunchE] = ANCHORS.lunch.map(toMin);
  const [dinS, dinE] = ANCHORS.dinner.map(toMin);
  let foods = 0, inWindow = 0, cafes = 0, cafeOk = 0;

  for (const [s, e] of [["2027-01-23","2027-01-24"], ["2027-01-23","2027-01-25"],
                        ["2027-01-23","2027-01-26"], ["2027-01-23","2027-01-23"]]) {
    for (const day of build(s, e).itinerary) {
      for (const slot of placeSlots(day)) {
        const t = toMin(slot.time);
        if (slot.kind === "food") {
          foods++;
          if ((t >= lunchS && t <= lunchE) || (t >= dinS && t <= dinE)) inWindow++;
        }
        if (slot.kind === "cafe") {
          cafes++;
          if (t >= toMin(ANCHORS.cafeFrom)) cafeOk++;
        }
      }
    }
  }
  ok(foods > 0 && inWindow === foods,
    `식당 ${foods}곳이 전부 점심(11:30~13:30) 또는 저녁(17:30~19:30) 시간대  (${inWindow}/${foods})`);
  ok(cafes > 0 && cafeOk === cafes, `카페 ${cafes}곳이 전부 오후  (${cafeOk}/${cafes})`);
}
{
  /* 하루에 식당 셋이 몰리면 안 됩니다 — 끼니가 셋일 수 없으니까요 */
  const threeFood = [
    { id:"f1", name:"횟집",   lat:37.80, lng:128.90, kind:"food" },
    { id:"f2", name:"순두부", lat:37.79, lng:128.91, kind:"food" },
    { id:"f3", name:"막국수", lat:37.78, lng:128.89, kind:"food" },
    { id:"s1", name:"경포대", lat:37.795, lng:128.896, kind:"spot" },
  ];
  const r = buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-24"),
    hub: HUB, lodging: LODGING, places: threeFood,
  });
  const perDay = r.itinerary.map((d) => placeSlots(d).filter((s) => s.kind === "food").length);
  ok(Math.max(...perDay) <= OPTIONS.maxFoodPerDay,
    `하루 식사는 ${OPTIONS.maxFoodPerDay}끼까지  (${perDay.join("/")})`);
}

/* ============================================================
   5. 시각이 거꾸로 가지 않는가
   ============================================================ */
console.log("── 시각이 앞으로만 가는가");
{
  let bad = 0, checked = 0;
  for (const [s, e] of [["2027-01-23","2027-01-23"], ["2027-01-23","2027-01-24"],
                        ["2027-01-23","2027-01-25"], ["2027-01-23","2027-01-27"]]) {
    for (const day of build(s, e).itinerary) {
      let last = -1;
      for (const slot of day.slots) {
        const t = toMin(slot.time);
        checked++;
        if (t < last) bad++;
        last = t;
      }
    }
  }
  eq(bad, 0, `모든 칸(${checked}개)의 시각이 앞으로만 간다`);
}

/* ============================================================
   6. 날 모양 — 체크인·체크아웃이 제자리에
   ============================================================ */
console.log("── 날 모양");
{
  const r = build("2027-01-23", "2027-01-25");
  const txt = (d) => d.slots.map((x) => x.title).join(" | ");

  ok(txt(r.itinerary[0]).includes("강릉역 도착"), "첫날은 도착으로 시작");
  ok(txt(r.itinerary[0]).includes("체크인"), "첫날은 체크인으로 끝");
  ok(!txt(r.itinerary[1]).includes("체크인"), "중간 날에는 체크인이 없다");
  ok(!txt(r.itinerary[1]).includes("체크아웃"), "중간 날에는 체크아웃이 없다");
  ok(txt(r.itinerary[2]).includes("체크아웃"), "마지막 날은 체크아웃");
  ok(txt(r.itinerary[2]).includes("귀가"), "마지막 날은 귀가로 끝");

  /* 마지막 날에 "출발"과 "체크아웃"이 같이 있으면 앞뒤가 안 맞습니다 */
  ok(!/출발[^|]*\|[^|]*체크아웃/.test(txt(r.itinerary[2])),
    "마지막 날에 '출발' 다음 '체크아웃'이 오지 않는다");

  /* 중간 날의 첫 칸은 실제로 나서는 시각이어야 합니다 */
  const mid = r.itinerary[1];
  const lead = mid.slots[0], firstPlace = placeSlots(mid)[0];
  ok(toMin(lead.time) <= toMin(firstPlace.time), "중간 날 '출발'이 첫 장소보다 이르다");
  ok(toMin(firstPlace.time) - toMin(lead.time) <= 60,
    `중간 날 '출발'이 첫 장소 직전이다 (${toMin(firstPlace.time) - toMin(lead.time)}분 전)`);
}
{
  const r = build("2027-01-23", "2027-01-23");
  const txt = r.itinerary[0].slots.map((x) => x.title).join(" | ");
  eq(r.itinerary.length, 1, "0박은 하루");
  ok(!txt.includes("체크인") && !txt.includes("체크아웃"), "0박에는 체크인·체크아웃이 없다");
  ok(txt.includes("도착") && txt.includes("귀가"), "0박도 도착과 귀가는 있다");
}

/* ============================================================
   7. 없을 수도 있는 것들 — 터지지 않고 degrade 하는가
   ============================================================ */
console.log("── 빠진 값이 있어도 버티는가");
{
  const days = enumerateDays("2027-01-23", "2027-01-24");

  const noLodge = buildItinerary({ days, hub: HUB, lodging: null, places: PLACES });
  eq(noLodge.itinerary.length, 2, "숙소가 없어도 이틀치가 나온다");
  ok(noLodge.warnings.some((w) => w.includes("숙소")), "숙소가 없다고 알려준다");
  ok(!JSON.stringify(noLodge.itinerary).includes("체크인"), "숙소가 없으면 체크인도 없다");

  const noHub = buildItinerary({ days, hub: null, lodging: LODGING, places: PLACES });
  eq(noHub.itinerary.length, 2, "출발 지점이 없어도 나온다");
  ok(noHub.warnings.some((w) => w.includes("출발")), "출발 지점이 없다고 알려준다");

  const nothing = buildItinerary({ days, hub: null, lodging: null, places: [] });
  eq(nothing.itinerary.length, 2, "아무것도 없어도 빈 이틀치는 나온다");
  eq(nothing.totalMin, 0, "아무것도 없으면 이동시간 0");

  const noPlaces = buildItinerary({ days, hub: HUB, lodging: LODGING, places: [] });
  eq(noPlaces.itinerary.length, 2, "장소가 없어도 틀은 나온다");

  const noDays = buildItinerary({ days: [], hub: HUB, lodging: LODGING, places: PLACES });
  ok(noDays.itinerary.length >= 0, "날짜가 없어도 터지지 않는다");
}

/* ============================================================
   8. 같은 입력이면 같은 결과
   ============================================================ */
console.log("── 결과가 매번 같은가");
{
  const a = JSON.stringify(build("2027-01-23", "2027-01-25"));
  const b = JSON.stringify(build("2027-01-23", "2027-01-25"));
  ok(a === b, "두 번 불러도 똑같다 (새로고침할 때마다 바뀌면 안 됩니다)");

  const shuffled = buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-25"),
    hub: HUB, lodging: LODGING, places: [...PLACES].reverse(),
  });
  const ids = (r) => r.itinerary.flatMap((d) => placeSlots(d).map((x) => x.placeId)).sort().join();
  ok(ids(shuffled) === ids(build("2027-01-23", "2027-01-25")),
    "장소 순서를 뒤집어도 같은 곳들이 들어간다");
}

/* ============================================================
   9. 이동시간이 말이 되는가
   ============================================================ */
console.log("── 이동시간");
{
  const r = build("2027-01-23", "2027-01-24");
  ok(r.estimated === true, "추정값임을 표시한다 (실제 주행시간이 아님)");
  ok(r.totalMin > 0 && r.totalMin < 600, `총 이동시간이 말이 되는 범위  (${r.totalMin}분)`);

  /* 날이 늘면 숙소 왕복이 늘어 이동시간은 보통 늘어납니다 */
  const two = build("2027-01-23", "2027-01-24").totalMin;
  const four = build("2027-01-23", "2027-01-26").totalMin;
  ok(four >= two, `날이 늘면 이동시간이 줄지 않는다  (${two}분 → ${four}분)`);
}

/* ============================================================
   10. 이동 수단

   ★ 전에는 수단과 무관하게 35km/h 하나였습니다. 걸어가도 차로
     가도 같은 시간이 나왔습니다.

   ★ 더 크게 틀리는 쪽은 시간이 아니라 하루 장소 수입니다.
     뚜벅이 여행에 하루 5곳을 넣어주면, 시간 숫자가 맞든 틀리든
     그 일정은 못 씁니다.
   ============================================================ */
console.log("── 이동 수단");
{
  const A = { lat: 37.7639, lng: 128.8990 };   // 강릉역
  const B = { lat: 37.7955, lng: 128.8963 };   // 경포대 (약 3.5km)

  const car = estimateSec(A, B, "car");
  const transit = estimateSec(A, B, "transit");
  const walk = estimateSec(A, B, "walk");

  ok(walk > transit && transit > car,
    `같은 구간이 도보 > 대중교통 > 자차  (${Math.round(walk / 60)}분 / ` +
    `${Math.round(transit / 60)}분 / ${Math.round(car / 60)}분)`);

  /* ★ 걸어서 3.5km 면 40분쯤이어야 말이 됩니다. 전에는 6분이었습니다 */
  ok(walk / 60 > 30 && walk / 60 < 90,
    `★ 3.5km 를 걷는 시간이 말이 된다  (${Math.round(walk / 60)}분)`);

  /* ★ 아주 가까우면 수단을 무시하고 걷습니다.
     이게 없으면 대중교통에서 바로 옆 가게로 가는 데도 기다리는
     15분이 그대로 붙습니다. */
  const next = { lat: 37.7639, lng: 128.9010 };   // 약 170m
  eq(estimateSec(A, next, "transit"), estimateSec(A, next, "walk"),
    "바로 옆이면 대중교통이어도 걷기로 친다");
  ok(estimateSec(A, next, "transit") < 5 * 60,
    `   그래서 170m 가 5분 안쪽  (${Math.round(estimateSec(A, next, "transit") / 60)}분)`);

  /* ★★ 같은 자리끼리는 0 이 아니라 최소값이어야 합니다.

     행렬의 대각선은 **빈 날의 비용**으로도 쓰입니다. 0 으로
     바꿨더니 빈 날이 공짜가 돼서 4일 일정의 한 날이 통째로
     비었습니다 (2/0/2/2). 위의 "빈 날이 없다" 검사가 그걸
     잡아줬습니다. */
  ok(estimateSec(A, A, "transit") > 0, "같은 자리끼리도 0 은 아니다 (빈 날 벌점)");

  /* 모르는 수단은 자차로 떨어집니다 (화면이 깨지지 않게) */
  eq(estimateSec(A, B, "비행기"), car, "모르는 수단이면 자차 기준");
  eq(estimateSec(A, B), car, "안 적으면 자차 기준");

  /* ★★ 하루에 넣는 장소 수가 수단을 따른다

     ★ 처음에는 3일짜리로 쟀는데 그게 틀렸습니다. 6곳을 3일에
       나누면 하루 2곳씩이라 자차 상한(5곳)이 애초에 안 걸립니다.
       상한이 실제로 일하는지 보려면 하루에 다 몰아야 합니다.

     그리고 걸어 다닐 수 있을 만큼 모아 둡니다. 멀리 흩어져 있으면
     상한이 아니라 시간이 먼저 막아서, 무엇이 막았는지 알 수 없습니다. */
  const TIGHT_HUB = { name: "강릉역", lat: 37.7639, lng: 128.8990 };
  const TIGHT = [
    { id: "t1", name: "가까운 밥집", lat: 37.7650, lng: 128.9000, kind: "food" },
    { id: "t2", name: "가까운 카페", lat: 37.7660, lng: 128.9010, kind: "cafe" },
    { id: "t3", name: "가까운 공원", lat: 37.7645, lng: 128.9020, kind: "spot" },
    { id: "t4", name: "가까운 전시", lat: 37.7630, lng: 128.8980, kind: "spot" },
    { id: "t5", name: "가까운 저녁", lat: 37.7655, lng: 128.8975, kind: "food" },
    { id: "t6", name: "가까운 서점", lat: 37.7625, lng: 128.9005, kind: "spot" },
  ];
  const oneDay = (transport, places) => buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-23"),   // 당일치기
    hub: TIGHT_HUB, lodging: null, places, transport,
  });
  const placed = (r) => r.itinerary.reduce((n, d) => n + placeSlots(d).length, 0);
  const overflowed = (r) => r.warnings.some((w) => w.includes("규칙을 넘겼"));

  /* ★ 상한은 무른 규칙입니다.

     처음에 6곳을 하루에 넣고 "상한이 안 걸린다" 고 빨개졌는데,
     그건 제 검사가 틀린 것이었습니다. route.js 는 상한 때문에 다
     못 담으면 상한을 풀고 전부 넣은 뒤 경고합니다 — 투표로 뽑힌
     곳을 말없이 버리는 것보다 낫다는 판단이고, 맞는 판단입니다.

     그래서 재야 할 성질은 "넘지 않는다" 가 아니라
     "같은 장소 수에서 수단에 따라 경고가 갈린다" 입니다.
     4곳이면 자차(5)는 넉넉하고 도보(3)는 넘칩니다. */
  const FOUR = TIGHT.slice(0, 4);

  const car4 = oneDay("car", FOUR);
  const walk4 = oneDay("walk", FOUR);

  eq(placed(car4), 4, "자차로 4곳은 하루에 들어간다");
  ok(!overflowed(car4), `   자차(하루 ${TRANSPORT.car.maxPerDay}곳)는 넉넉해서 말이 없다`);
  ok(overflowed(walk4),
    `★★ 같은 4곳이 도보(하루 ${TRANSPORT.walk.maxPerDay}곳)에서는 무리라고 말해준다` +
    `  (${walk4.warnings.join(" / ")})`);

  /* 넘쳐도 장소를 버리지는 않습니다 — 버리면 투표가 사라집니다 */
  eq(placed(walk4), 4, "   무리라고 말하되 장소를 버리지는 않는다");

  /* 상한 안쪽이면 도보도 조용합니다 */
  ok(!overflowed(oneDay("walk", TIGHT.slice(0, 3))),
    `   도보도 ${TRANSPORT.walk.maxPerDay}곳까지는 조용하다`);

  /* ★ 걸어서 가기엔 먼 구간은 숫자 말고 말로 알려줍니다.
     "2시간 10분" 이라고만 적힌 멀쩡해 보이는 일정을 보고 진짜
     걸으면 여행을 망칩니다. */
  const far = buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-25"),
    hub: HUB, lodging: LODGING, places: PLACES, transport: "walk",
  });
  ok(far.warnings.some((w) => w.includes("걸어서")),
    `★ 먼 구간이 있으면 걸어가지 말라고 말해준다  (${far.warnings.join(" / ")})`);

  /* 모아 둔 곳끼리면 그 말은 안 나와야 합니다.
     ★ 숙소와 출발지도 거리 계산에 들어갑니다 — 걸어 다니는데
       숙소가 5km 밖이면 그것부터 문제니까요. 그래서 이 묶음은
       숙소 없이(당일치기) 둡니다. */
  ok(!oneDay("walk", TIGHT).warnings.some((w) => w.includes("걸어서")),
    `   모여 있으면 그 말은 안 한다  (가장 먼 곳도 ${WALK_FAR_KM}km 안)`);
}

/* ============================================================
   진짜 주행시간 받아 넣기

   ★ 네이버 Directions 는 순서를 정해주지 않습니다 — 준 순서대로
     돌 뿐입니다. 그래서 순서는 추정으로 정하고, 그 순서의 진짜
     시간만 받아 다시 짭니다. 여기서 보는 것:

       ① 길찾기에 넘길 재료(pts, legs)가 제대로 나오는가
       ② 받은 시간이 실제로 반영되는가
       ③ "진짜냐 추정이냐"를 정직하게 말하는가
   ============================================================ */
console.log("── 진짜 주행시간 받아 넣기");
{
  const days = enumerateDays("2027-01-23", "2027-01-24");
  const base = buildItinerary({ days, hub: HUB, lodging: LODGING, places: PLACES });

  /* ---- ① 길찾기에 넘길 재료 ---- */
  ok(base.estimated === true, "행렬을 안 주면 추정이라고 말한다");
  ok(Array.isArray(base.pts) && base.pts.length === PLACES.length + 2,
    `pts 가 출발·숙소·장소를 다 담는다  (${base.pts && base.pts.length}개)`);
  ok(base.pts.every((p) => typeof p.lat === "number" && typeof p.lng === "number"),
    "pts 에 좌표가 다 있다 (길찾기에 바로 넘길 수 있다)");
  eq(base.legs.length, days.length, "legs 가 날짜 수만큼 나온다");

  /* 하루 경로는 [출발, 장소…, 끝] 이어야 합니다 */
  const day0 = base.legs[0];
  ok(day0.length >= 3, `첫날 경로에 출발·장소·끝이 들어 있다  (${day0.length}개 지점)`);
  const slotIds0 = placeSlots(base.itinerary[0]).map((s) => s.placeId);
  const legIds0 = day0.slice(1, -1).map((i) => PLACES[i - 2] && PLACES[i - 2].id);
  eq(legIds0, slotIds0, "★ legs 의 가운데가 그날 실제로 도는 순서와 같다");

  /* ---- ② 받은 시간이 반영되는가 ---- */
  const { patchMatrix, durationMatrix } = await import("../app/assets/route.js");
  const pts = base.pts;
  const M0 = durationMatrix(pts, "car");

  /* 첫날 첫 구간을 "실제로는 훨씬 오래 걸렸다"고 해봅니다 */
  const [from, to] = [day0[0], day0[1]];
  const before = M0[from][to];
  const M1 = patchMatrix(M0, [{ from, to, sec: before + 40 * 60 }]);

  ok(M1[from][to] === before + 40 * 60, "덮어쓴 칸이 바뀐다");
  ok(M0[from][to] === before, "★ 원래 행렬은 안 건드린다 (사본을 만든다)");
  ok(M1[to][from] === before + 40 * 60, "반대 방향도 같이 덮는다");

  /* 잰 적 없는 칸은 그대로여야 합니다 */
  const other = day0[day0.length - 1];
  ok(M1[to][other] === M0[to][other], "안 잰 칸은 추정값 그대로");

  const real = buildItinerary({
    days, hub: HUB, lodging: LODGING, places: PLACES, matrix: M1,
  });
  ok(real.estimated === false, "★ 행렬을 주면 '추정 아님'이라고 말한다");
  ok(real.totalMin > base.totalMin,
    `40분 더 걸린다고 하면 총 이동시간이 늘어난다  (${base.totalMin}분 → ${real.totalMin}분)`);

  /* ★ 숫자만 바뀌는 게 아니라 **순서도 다시 짭니다.**

     위에서 한 구간에 40분을 얹었는데 총합은 5분만 늘었습니다.
     최적화기가 비싸진 구간을 피해 돌아간 것입니다 — 이게 두 번
     짜는 진짜 이유입니다. 숫자만 갈아끼울 거면 다시 짤 필요가
     없습니다.

     그래서 "늘었다" 만 보면 안 됩니다. 40분을 통째로 뒤집어쓰지
     않았다는 것까지 봐야 다시 짰다는 증거가 됩니다. */
  ok(real.totalMin < base.totalMin + 40,
    `★ 비싸진 구간을 피해 순서를 다시 짠다 (40분을 그대로 뒤집어쓰지 않음: ` +
    `+${real.totalMin - base.totalMin}분)`);

  const orderBefore = placeSlots(base.itinerary[0]).map((s) => s.placeId).join(",");
  const orderAfter = placeSlots(real.itinerary[0]).map((s) => s.placeId).join(",");
  console.log(`         첫날 순서  ${orderBefore}  →  ${orderAfter}`);

  /* ---- ③ 크기가 안 맞는 행렬은 무시 ----
     친구가 그 사이에 장소를 하나 더 넣으면 크기가 어긋납니다.
     그대로 쓰면 엉뚱한 곳의 시간이 붙습니다. */
  const tooSmall = buildItinerary({
    days, hub: HUB, lodging: LODGING, places: PLACES,
    matrix: [[0, 1], [1, 0]],
  });
  ok(tooSmall.estimated === true,
    "★ 크기가 안 맞는 행렬은 쓰지 않고 추정으로 되돌아간다");
  ok(tooSmall.itinerary.length === days.length, "그래도 일정은 제대로 나온다");

  /* ---- 이상한 값은 흘려보냅니다 ---- */
  const M2 = patchMatrix(M0, [
    { from: 0, to: 1, sec: 0 },          // 0초짜리 구간은 없습니다
    { from: 0, to: 1, sec: -5 },         // 음수도
    { from: 0, to: 1, sec: NaN },        // 숫자가 아닌 것도
    { from: 999, to: 1, sec: 600 },      // 없는 번호도
    null,
  ]);
  eq(M2[0][1], M0[0][1], "0·음수·NaN·없는 번호는 무시한다");
  ok(patchMatrix(M0, null)[0][1] === M0[0][1], "legs 가 없어도 안 터진다");

  /* ---- 하루 전체 시간을 비례로 나눠 담기 ----
     ★ Directions 는 하루 전체 시간만 줍니다. 지점 사이 시간은
       안 줍니다 (section 은 도로 이름 기준이라 duration 이 없습니다).
       그래서 전체를 받아 추정 비율대로 나눕니다. */
  const { scaleLegs } = await import("../app/assets/route.js");
  {
    const seq = base.legs[0];
    const estTotal = seq.slice(0, -1)
      .reduce((s, f, i) => s + M0[f][seq[i + 1]], 0);

    /* 실제로는 추정의 1.5배 걸렸다고 해봅니다 */
    const want = estTotal * 1.5;
    const patches = scaleLegs(M0, seq, want);

    eq(patches.length, seq.length - 1, "구간 수만큼 나온다");
    const sum = patches.reduce((s, p) => s + p.sec, 0);
    ok(Math.abs(sum - want) < 1,
      `★ 나눠 담은 합이 받은 전체 시간과 같다  (${Math.round(sum)}초 vs ${Math.round(want)}초)`);

    /* 비율이 지켜져야 합니다 — 긴 구간이 더 많이 늘어나야죠 */
    const ratios = patches.map((p) => p.sec / M0[p.from][p.to]);
    ok(Math.max(...ratios) - Math.min(...ratios) < 1e-9,
      `모든 구간이 같은 비율로 늘어난다  (×${ratios[0].toFixed(2)})`);

    /* 그 패치를 넣고 다시 짜면 하루 이동시간이 실제로 늘어야 합니다 */
    const scaled = buildItinerary({
      days, hub: HUB, lodging: LODGING, places: PLACES,
      matrix: patchMatrix(M0, patches),
    });
    ok(scaled.totalMin > base.totalMin,
      `1.5배 걸렸다고 하면 총 이동시간이 늘어난다  (${base.totalMin}분 → ${scaled.totalMin}분)`);
    ok(scaled.estimated === false, "추정이 아니라고 말한다");

    /* ---- 못 쓰는 입력은 조용히 비웁니다 ---- */
    eq(scaleLegs(M0, seq, 0), [], "전체 시간이 0 이면 손대지 않는다");
    eq(scaleLegs(M0, seq, -10), [], "음수도");
    eq(scaleLegs(M0, seq, NaN), [], "숫자가 아닌 것도");
    eq(scaleLegs(M0, [], 600), [], "경로가 비면 빈 목록");
    eq(scaleLegs(M0, [1], 600), [], "지점이 하나뿐이면 구간이 없다");
    eq(scaleLegs(M0, [0, 999], 600), [], "행렬에 없는 번호면 손대지 않는다");
    eq(scaleLegs(M0, null, 600), [], "경로가 없어도 안 터진다");
  }

  /* ---- 빈 날은 빈 경로 ---- */
  const oneDay = buildItinerary({
    days: enumerateDays("2027-01-23", "2027-01-23"),
    hub: HUB, lodging: LODGING, places: [],
  });
  eq(oneDay.legs, [[]], "장소가 없는 날은 길찾기에 물어볼 것도 없다");
}

console.log("");
if (fails === 0) console.log("전부 통과");
else { console.log(`실패 ${fails}건`); process.exit(1); }
