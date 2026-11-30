/* ============================================================
   navermap.js 브라우저 테스트

   실행: node tests/navermap.spec.mjs
   (미리 python3 -m http.server 8080 이 떠 있어야 합니다.
    tests/run-browser.sh 가 알아서 띄우고 내립니다)

   가짜 네이버 SDK 를 넣고 돌립니다 — 열쇠도 카드도 필요 없습니다.

   ★ 이 검사의 중심은 "먼 카드를 눌렀을 때" 입니다.
     카카오에서 바로 그걸로 당했습니다 — panTo 로 옮기는 중에
     setLevel 이 끼어들어 이동이 끊기고, 가다 만 자리가 확대됐습니다.
     네이버에는 morph 가 있어서 그 구조가 아예 없지만, "없다"는 것도
     확인해야 믿을 수 있습니다. 그리고 가짜 SDK 의 panTo 는 진짜처럼
     한 박자 뒤에 도착하므로, 누가 나중에 flyTo 를 panTo + setZoom 으로
     되돌리면 이 검사가 빨개집니다. (실제로 되돌려서 확인했습니다)
   ============================================================ */

import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || "http://localhost:8080";
const STUB = readFileSync(join(HERE, "naver-stub.js"), "utf8");

let fails = 0;
const ok = (cond, what) => {
  if (cond) console.log("  OK    " + what);
  else { console.log("  실패  " + what); fails++; }
};
const eq = (got, want, what) =>
  ok(got === want, `${what}  (받음 ${JSON.stringify(got)})`);

/* 강릉 — 숙소는 시내, l1 은 사천면으로 한참 북쪽.
   테라로사(f1)는 구정면으로 남쪽 한참. "먼 카드" 로 쓸 좌표입니다. */
const CENTER = [37.7519, 128.8761];
const LODGINGS = [
  { id: "l1", name: "오붓한강릉", lat: 37.8250, lng: 128.8780, approx: true, address: "사천면" },
  { id: "l2", name: "경포대 호텔", lat: 37.7925, lng: 128.8966 },
  { id: "l3", name: "좌표없음", lat: null, lng: null },
];
const SPOTS = [
  { name: "경포해변", lat: 37.7955, lng: 128.9105, tag: "해변" },
  { name: "오죽헌", lat: 37.7792, lng: 128.8780, tag: "관광" },
];
const FOODS = [
  { id: "f1", name: "테라로사", lat: 37.6878, lng: 128.8686, kind: "cafe" },
  { id: "f2", name: "초당순두부", lat: 37.7900, lng: 128.9110, kind: "food", note: "웨이팅 김" },
];

const browser = await chromium.launch();

/* ============================================================
   1. 확대 단계 환산 — 카카오 level ↔ 네이버 zoom
   ============================================================ */
{
  console.log("── 확대 단계 환산");
  const ctx = await browser.newContext();
  await ctx.addInitScript({ content: STUB });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  /* 축척 막대를 맞춰 보면 두 지도가 19 차이입니다.
     이 숫자가 틀리면 지역을 열었을 때 엉뚱한 배율로 보입니다. */
  eq(await page.evaluate(() => window.__zoomOf(8)), 11, "카카오 level 8 → 네이버 zoom 11 (2km)");
  eq(await page.evaluate(() => window.__zoomOf(3)), 16, "카카오 level 3 → 네이버 zoom 16 (50m)");
  eq(await page.evaluate(() => window.__zoomOf(5)), 14, "카카오 level 5 → 네이버 zoom 14");

  ok(await page.evaluate(() => window.__zoomOf(1)) >= 18, "가장 가까운 level 1 은 깊게 들어감");
  ok(await page.evaluate(() => window.__zoomOf(14)) <= 7, "가장 먼 level 14 는 멀리 빠짐");

  /* 왕복이 맞아야 room.js 와 테스트가 같은 숫자를 봅니다 */
  for (const L of [3, 5, 8, 11]) {
    eq(await page.evaluate((l) => window.__levelOf(window.__zoomOf(l)), L), L,
      `level ${L} → zoom → level 왕복이 제자리`);
  }

  /* 범위를 벗어난 값이 그대로 흘러나가면 지도가 깨집니다 */
  ok(await page.evaluate(() => window.__zoomOf(-99)) <= 19, "말도 안 되는 level 도 상한 안");
  ok(await page.evaluate(() => window.__zoomOf(999)) >= 6, "말도 안 되는 level 도 하한 안");

  await ctx.close();
}

/* ============================================================
   2. 가짜 SDK 가 있을 때 — 핀, 클릭, 강조, 필터
   ============================================================ */
{
  console.log("── 지도가 있을 때");
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  await ctx.addInitScript({ content: STUB });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  ok(await page.evaluate(() => window.__naverReady()), "가짜 SDK 를 인식함");

  await page.evaluate(({ C, L, S, F }) => {
    window.m = window.__createMap("map", { center: C, level: 8 });
    window.__picks = [];
    window.m.setLodgings(L, (id) => window.__picks.push(id));
    window.m.setSpots(S);
    window.__L = L; window.__S = S; window.__F = F;
  }, { C: CENTER, L: LODGINGS, S: SPOTS, F: FOODS });

  ok(await page.evaluate(() => window.m.ok === true), "ok 플래그가 true");

  /* 저장된 값은 카카오 level 입니다. 그대로 넘겨도 맞게 열려야 합니다. */
  eq(await page.evaluate(() => window.m.level()), 8, "level 8 로 열면 level() 도 8 (카카오 기준으로 답함)");

  // 좌표 없는 숙소는 핀을 만들지 않아야 합니다
  eq(await page.evaluate(() => window.m.setLodgings(window.__L, null)), 2,
    "좌표 없는 숙소는 세지 않음 (3개 중 2개)");

  eq(await page.locator("#map .pin-lodging").count(), 2, "숙소 핀 2개");
  eq(await page.locator("#map .pin-spot").count(), 2, "관광지 핀 2개");
  eq((await page.locator("#map .pin-lodging span").allTextContents()).join(","), "1,2", "번호가 1,2");

  const labels = await page.locator("#map .pin-label").allTextContents();
  ok(labels.includes("경포해변"), "관광지 이름 라벨이 보임");

  /* ---------- 핀 클릭 → 콜백 + 말풍선 ----------
     ★ 네이버는 마커에 click 이벤트가 있습니다. 카카오에서는
       오버레이에 없어서 DOM 에 직접 달아야 했습니다. */
  await page.evaluate(() => {
    window.__picks = [];
    window.m.setLodgings(window.__L, (id) => window.__picks.push(id));
  });
  await page.locator("#map .pin-lodging").first().click();
  eq(await page.evaluate(() => window.__picks[0]), "l1", "숙소 핀 클릭 → 콜백에 id 전달");
  ok(await page.locator("#map .map-bubble").count() > 0, "핀 클릭에 말풍선이 뜸");
  ok((await page.locator("#map .map-bubble").textContent()).includes("오붓한강릉"), "말풍선에 이름");
  ok((await page.locator("#map .map-bubble").textContent()).includes("대략 위치"), "approx 면 '대략 위치' 표시");

  /* ---------- 선택 강조 ---------- */
  await page.evaluate(() => window.m.select("l2", false));
  eq(await page.locator("#map .pin-lodging.sel").count(), 1, "선택된 핀만 강조");
  eq(await page.locator("#map .pin-lodging.sel span").textContent(), "2", "강조된 핀이 2번");

  await page.evaluate(() => window.m.clearSelect());
  eq(await page.locator("#map .pin-lodging.sel").count(), 0, "clearSelect 로 강조 해제");
  eq(await page.locator("#map .map-bubble").count(), 0, "clearSelect 로 말풍선 닫힘");

  /* ---------- 필터 ---------- */
  await page.evaluate(() => window.m.filter("lodging"));
  eq(await page.locator("#map .pin-lodging").count(), 2, "숙소만: 숙소 핀 유지");
  eq(await page.locator("#map .pin-spot").count(), 0, "숙소만: 관광지 핀 숨김");

  await page.evaluate(() => window.m.filter("spot"));
  eq(await page.locator("#map .pin-lodging").count(), 0, "관광지만: 숙소 핀 숨김");
  eq(await page.locator("#map .pin-spot").count(), 2, "관광지만: 관광지 핀 유지");

  await page.evaluate(() => window.m.filter("all"));
  eq(await page.locator("#map .pin-lodging").count(), 2, "전부: 숙소 핀 복귀");
  eq(await page.locator("#map .pin-spot").count(), 2, "전부: 관광지 핀 복귀");

  /* ---------- 맛집 핀 ---------- */
  await page.evaluate(() => window.m.setPoints(window.__F));
  eq(await page.locator("#map .pin-food").count(), 2, "맛집 핀 2개");
  eq(await page.locator("#map .pin-food.cafe").count(), 1, "그중 카페 1개 (속 빈 핀)");
  eq(await page.locator("#map .pin-food:not(.cafe)").count(), 1, "그중 식당 1개 (꽉 찬 핀)");

  /* 깔아준 관광지(seeded)는 조용하게 — 맛집에 묻히지 않게 */
  await page.evaluate(() => window.m.setPoints([
    ...window.__F,
    { id: "s1", name: "안목해변", lat: 37.7700, lng: 128.9470, kind: "spot", seeded: true },
  ]));
  eq(await page.locator("#map .pin-spot").count(), 1, "seeded 관광지는 작은 점으로 (맛집 탭)");
  eq(await page.locator("#map .pin-food").count(), 2, "맛집 핀은 그대로 2개");

  ok(errors.length === 0, `콘솔 에러 없음  (${errors.slice(0, 2).join(" / ")})`);
  await ctx.close();
}

/* ============================================================
   3. ★ 먼 카드를 누르면 그 카드가 확대된다

   사장님이 영상으로 잡아주신 증상입니다 — 숙소 근처 카드를
   누르면 잘 되는데, 먼 곳을 누르면 엉뚱한 데가 확대됐습니다.
   원인은 panTo 가 가는 중에 setLevel 이 끼어들어 이동이 끊긴 것.

   그래서 두 가지를 다 확인합니다.
     ① 중심이 **누른 카드** 가 됐는가 (가다 만 자리가 아니라)
     ② 확대가 실제로 들어갔는가
   둘 중 하나만 보면 반쪽입니다. 중심만 보면 확대를 안 해도
   통과하고, 확대만 보면 엉뚱한 데를 확대해도 통과합니다.
   ============================================================ */
{
  console.log("── 먼 카드를 눌렀을 때 (카카오에서 터졌던 그 버그)");
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  await ctx.addInitScript({ content: STUB });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  await page.evaluate(({ C, F }) => {
    window.m = window.__createMap("map", { center: C, level: 8 });
    window.m.setPoints(F, { keepView: true });
    window.__F = F;
  }, { C: CENTER, F: FOODS });

  const before = await page.evaluate(() => window.__nmaps["map"].__center());
  ok(Math.abs(before[0] - CENTER[0]) < 1e-6, "처음에는 지역 중심을 보고 있음");

  /* f1 = 테라로사. 지역 중심에서 북으로 7km 쯤 떨어진 "먼 카드" 입니다. */
  await page.evaluate(() => window.m.goTo("f1"));
  /* 가짜 panTo 는 한 박자 뒤에 도착합니다. 혹시 누가 flyTo 를
     panTo 로 되돌렸다면 이 기다림 뒤에 "가다 만 자리" 가 남습니다. */
  await page.waitForTimeout(30);

  const after = await page.evaluate(() => window.__nmaps["map"].__center());
  const far = FOODS[0];
  const dLat = Math.abs(after[0] - far.lat);
  const dLng = Math.abs(after[1] - far.lng);

  ok(dLat < 1e-4 && dLng < 1e-4,
    `먼 카드를 누르면 그 카드가 중심  (받음 ${after.map((v) => v.toFixed(4)).join(",")}, ` +
    `바라는 값 ${far.lat},${far.lng})`);

  const lv = await page.evaluate(() => window.m.level());
  ok(lv <= 5, `같이 확대됨 — 카카오 level 기준 5 이하  (받음 ${lv})`);

  /* 이미 충분히 가까우면 더 끌어당기지 않습니다.
     (카카오판의 "level > 5 일 때만 확대" 와 같은 뜻) */
  await page.evaluate(() => {
    window.__nmaps["map"].morph(new window.naver.maps.LatLng(37.75, 128.87), 17);
    window.m.goTo("f2");
  });
  await page.waitForTimeout(30);
  const lv2 = await page.evaluate(() => window.m.level());
  ok(lv2 <= 2, `이미 가까우면 확대를 풀지 않음  (받음 level ${lv2})`);

  /* ---------- 보던 데를 지키는가 ----------
     카드를 눌러 확대해 둔 사람이 다른 탭에 갔다 오면 지도가
     처음으로 돌아가 있었습니다. refresh() 는 다시 그리기만
     해야 하고 범위를 다시 씌우면 안 됩니다. */
  await page.evaluate(() => window.m.goTo("f1"));
  await page.waitForTimeout(30);
  const kept = await page.evaluate(async () => {
    window.m.refresh();
    await new Promise((r) => setTimeout(r, 120));
    return window.__nmaps["map"].__center();
  });
  ok(Math.abs(kept[0] - far.lat) < 1e-4,
    `한 곳을 보고 있을 때 refresh() 는 그 자리를 지킴  (받음 ${kept.map((v) => v.toFixed(4)).join(",")})`);

  /* 반대로 전체 보기 상태에서는 범위를 다시 씌워야 합니다 */
  const refit = await page.evaluate(async () => {
    window.m.fitPoints();
    window.m.refresh();
    await new Promise((r) => setTimeout(r, 120));
    return window.m.level();
  });
  ok(refit >= 6, `전체 보기에서는 refresh() 가 범위를 다시 씌움  (받음 level ${refit})`);

  await ctx.close();
}

/* ============================================================
   3-1. 핀 이름표가 핀 아래에, 가운데로

   ★ 여기서 재는 것과 못 재는 것을 분명히 해둡니다.

     잴 수 있는 것: 이름표가 핀 **아래**에 있고 **가로로
       가운데** 맞춰졌는지. 이건 순수 CSS 라 가짜 SDK 로도
       정확히 나옵니다.

     못 재는 것: 핀의 뾰족한 끝이 **지도 좌표**에 정확히
       놓이는지. 그건 네이버가 아이콘 상자를 어디에 놓는지에
       달려 있어서 진짜 SDK 가 있어야 합니다. 사장님이 열쇠를
       받으신 뒤 눈으로 한 번 보셔야 하는 유일한 항목입니다.

   왜 재두는가: 카카오에서 이름표는 flex 로 쌓여서 자동으로
   가운데였습니다. 네이버에서는 상자 밖으로 띄우느라 직접
   자리를 잡아야 했고, 그런 코드는 조용히 틀어집니다.
   ============================================================ */
{
  console.log("── 핀 이름표 자리 (CSS)");
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  await ctx.addInitScript({ content: STUB });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  /* 돌아간 핀(맛집)과 안 돌아간 핀(관광지 점) 둘 다 띄웁니다.
     규칙을 종류별로 나눠 뒀으니 둘 다 봐야 합니다 — 한쪽만 보면
     다른 쪽이 겹쳐도 통과합니다. */
  await page.evaluate(({ C, F }) => {
    window.m = window.__createMap("map", { center: C, level: 8 });
    window.m.setPoints([
      ...F,
      { id: "s1", name: "안목해변", lat: 37.7700, lng: 128.9470, kind: "spot", seeded: true },
    ], { keepView: true });
  }, { C: CENTER, F: FOODS });

  const boxes = await page.evaluate(() => {
    const out = {};
    for (const [tag, sel] of [["맛집", ".pin-food"], ["관광지 점", ".pin-spot"]]) {
      const pin = document.querySelector(`#map .pin-nv ${sel}`);
      if (!pin) { out[tag] = null; continue; }
      const wrap = pin.closest(".pin-nv");
      const label = wrap.querySelector(".pin-nv-label");
      if (!label) { out[tag] = null; continue; }
      const p = pin.getBoundingClientRect();
      const l = label.getBoundingClientRect();
      out[tag] = {
        wrapPos: getComputedStyle(wrap).position,
        labelPos: getComputedStyle(label).position,
        gap: l.top - p.bottom,
        dx: (l.left + l.width / 2) - (p.left + p.width / 2),
        labelW: l.width,
      };
    }
    return out;
  });

  for (const tag of ["맛집", "관광지 점"]) {
    const b = boxes[tag];
    ok(b !== null, `${tag}: 핀과 이름표를 둘 다 찾았음`);
    if (!b) continue;
    eq(b.wrapPos, "relative", `${tag}: 감쌈이 relative — 이름표 자리의 기준`);
    eq(b.labelPos, "absolute", `${tag}: 이름표가 absolute — 아이콘 상자를 안 늘린다`);
    /* 아래에 있고, 겹치지도 않고, 너무 멀지도 않아야 합니다.
       상한이 없으면 "margin-top:40px" 같은 것도 통과합니다. */
    ok(b.gap >= 0.5, `${tag}: 핀에 안 겹친다  (틈 ${b.gap.toFixed(1)}px)`);
    ok(b.gap <= 8, `${tag}: 너무 멀지도 않다  (틈 ${b.gap.toFixed(1)}px)`);
    ok(Math.abs(b.dx) < 1.5, `${tag}: 핀 가운데에 맞춰졌다  (어긋남 ${b.dx.toFixed(1)}px)`);
    ok(b.labelW > 10, `${tag}: 이름표에 글자가 들어 있다  (너비 ${b.labelW.toFixed(0)}px)`);
  }

  await ctx.close();
}

/* ============================================================
   4. 지도에서 찍기
   ============================================================ */
{
  console.log("── 지도에서 위치 찍기");
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  await ctx.addInitScript({ content: STUB });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  await page.evaluate(({ C, L }) => {
    window.m = window.__createMap("map", { center: C, level: 8 });
    window.m.setLodgings(L, null);
    window.__picked = null;
    window.m.startPick((p) => { window.__picked = p; });
  }, { C: CENTER, L: LODGINGS });

  ok(await page.locator("#map.picking").count() === 1, "찍기 모드에 class 가 붙음");

  /* ★ 핀을 눌러도 찍기가 발동하면 안 됩니다.
     네이버 문서: 지도 click 은 "오버레이를 클릭했을 때는
     발생하지 않습니다". 그 성질에 기대고 있으니 확인합니다. */
  await page.locator("#map .pin-lodging").first().click();
  eq(await page.evaluate(() => window.__picked), null, "핀 클릭은 찍기를 발동시키지 않음");
  ok(await page.locator("#map.picking").count() === 1, "핀을 눌러도 찍기 모드가 유지됨");

  /* 지도 빈 곳 클릭 */
  await page.evaluate(() => {
    const el = document.getElementById("map");
    const ev = new MouseEvent("click", { bubbles: true });
    ev.__stubLatLng = new window.naver.maps.LatLng(37.7612345678, 128.8723456789);
    el.dispatchEvent(ev);
  });

  const picked = await page.evaluate(() => window.__picked);
  ok(picked !== null, "지도를 누르면 콜백이 옴");
  eq(picked && picked.lat, 37.761235, "좌표를 소수 6자리로 반올림 (lat)");
  eq(picked && picked.lng, 128.872346, "좌표를 소수 6자리로 반올림 (lng)");
  eq(await page.locator("#map .pin-pick").count(), 1, "찍은 자리에 핀 1개");
  ok(await page.locator("#map.picking").count() === 0, "찍고 나면 찍기 모드 해제");

  await page.evaluate(() => window.m.cancelPick());
  eq(await page.locator("#map .pin-pick").count(), 0, "cancelPick 으로 찍은 핀 제거");

  await ctx.close();
}

/* ============================================================
   5. 열쇠가 없을 때 — 안내판으로 대체

   ★ 이게 없으면 사장님이 NCP 가입을 하기 전에 네이버로 바꿔봤을 때
     페이지가 통째로 하얘집니다.
   ============================================================ */
{
  console.log("── 지도가 없을 때 (SDK 없음)");
  const ctx = await browser.newContext();
  const page = await ctx.newPage();                 // 스텁을 넣지 않습니다
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(`${BASE}/tests/fixtures/navermap.html`);
  await page.waitForFunction(() => window.__ready === true);

  ok(!(await page.evaluate(() => window.__naverReady())), "SDK 가 없음을 안다");

  /* ---------- ① 열쇠를 아직 안 넣은 경우 ----------
     ★ 사장님이 실제로 겪은 상태입니다. 처음에는 두 이유를 뭉쳐서
       "설정되지 않았거나 주소가 등록되지 않았어요" 라고 적어뒀는데,
       그 문구를 보고 NCP 콘솔에서 있지도 않은 등록 문제를 찾으셨습니다.
       화면이 고칠 곳을 바로 말해줘야 합니다. */
  await page.evaluate(() => {
    window.m = window.__createMap("map", { center: [37.75, 128.87], level: 8, noKey: true });
  });

  ok(await page.evaluate(() => window.m.ok === false), "ok 플래그가 false");
  ok(await page.locator("#map.map-off").count() === 1, "지도 자리에 안내판 class");

  const noKeyText = await page.locator("#map .map-off-note").textContent();
  ok(noKeyText.includes("NAVER_KEY_ID"),
    `열쇠가 없을 때: 어느 칸에 넣어야 하는지 말해준다  (${noKeyText.slice(0, 45)}…)`);
  ok(!noKeyText.includes("Dynamic Map") && !noKeyText.includes("서비스 URL"),
    "열쇠가 없을 때: 콘솔 등록 얘기로 헛걸음시키지 않는다");
  ok(noKeyText.includes("목록과 투표"), "안내판이 '나머지는 된다'고 알려줌");

  /* ---------- ② 열쇠는 있는데 SDK 가 안 뜬 경우 ----------
     서비스 URL 등록 누락이나 Dynamic Map 미체크입니다 — 고칠 곳이
     콘솔이고, 그걸 짚어줘야 합니다. */
  await page.evaluate(() => {
    window.m = window.__createMap("map", { center: [37.75, 128.87], level: 8, noKey: false });
  });
  const loadFailText = await page.locator("#map .map-off-note").textContent();
  ok(loadFailText.includes("Dynamic Map"),
    `열쇠는 있을 때: Dynamic Map 체크를 짚어준다  (${loadFailText.slice(0, 45)}…)`);
  ok(loadFailText.includes("서비스 URL"), "열쇠는 있을 때: 서비스 URL 등록도 짚어준다");
  ok(!loadFailText.includes("NAVER_KEY_ID"),
    "열쇠는 있을 때: config.js 를 다시 보라고 하지 않는다");

  /* 두 문구가 실제로 달라야 의미가 있습니다 */
  ok(noKeyText !== loadFailText, "두 경우의 문구가 서로 다르다");

  /* 메서드 이름이 전부 있어야 호출부가 분기 없이 돕니다 */
  const missing = await page.evaluate(() => {
    const keys = ["container", "setLodgings", "setSpots", "setPoints", "goTo", "select",
                  "filter", "fit", "fitPoints", "clearSelect", "level",
                  "startPick", "cancelPick", "showPick", "refresh"];
    return keys.filter((k) => typeof window.m[k] !== "function");
  });
  eq(missing.join(",") || "없음", "없음", "안내판도 같은 메서드를 다 갖고 있음");

  /* 지도가 없어도 아무 메서드나 불러도 안 터져야 합니다 */
  await page.evaluate(() => {
    window.m.setLodgings([{ id: "x", name: "a", lat: 1, lng: 2 }], () => {});
    window.m.setSpots([]); window.m.setPoints([]);
    window.m.goTo("x"); window.m.select("x"); window.m.filter("all");
    window.m.fit(); window.m.fitPoints(); window.m.clearSelect();
    window.m.showPick(1, 2); window.m.cancelPick(); window.m.refresh();
  });
  ok(errors.length === 0, `지도 없이 전부 불러도 에러 없음  (${errors.slice(0, 2).join(" / ")})`);

  await ctx.close();
}

await browser.close();

console.log(fails === 0 ? "\n전부 통과" : `\n${fails}개 실패`);
process.exit(fails === 0 ? 0 : 1);
