/* ============================================================
   지도 SDK 가 늦게 도착할 때 — 어느 탭으로 들어와도 지도가 뜨는가

   실행: node tests/maprace.spec.mjs

   ★ 실제로 사장님이 겪은 버그입니다.

     "지도를 띄울 수 없어요 … 서비스 URL / Dynamic Map 확인해주세요"
     어제는 나왔는데 오늘은 안 나온다고 하셨습니다. 콘솔 설정은
     멀쩡했고, 배포된 파일도 멀쩡했습니다. 원인은 코드였습니다.

         initStay();                                 // async 인데 안 기다림
         showTab((location.hash || "#stay")...);     // 바로 다음 줄

     SDK 를 불러오는 await 가 숙소 탭 안에만 있어서, 주소 끝에
     #food 가 붙어 있으면(브라우저가 지난번 탭을 주소에 남깁니다)
     맛집 탭이 SDK 가 도착하기 전에 지도를 만들려 했습니다.

   ★ 왜 기존 검사가 이걸 못 봤나 — 이게 더 중요합니다.

     room.spec.mjs 는 가짜 SDK 를 addInitScript 로 **미리** 꽂습니다.
     그러면 loadKakao 가 즉시 true 를 돌려주고, 기다릴 일이 없어서
     경합이 아예 생기지 않습니다. 가짜가 진짜보다 빨라서 버그를
     가린 것입니다 — panTo 를 순간이동으로 만들어 뒀다가 당한 것과
     같은 종류입니다.

     그래서 이 검사는 가짜를 미리 꽂지 않고, **스크립트 주소를
     가로채서 늦게** 돌려줍니다. 진짜 브라우저가 하는 일과 같습니다.
   ============================================================ */

import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { stubConfig } from "./stub-config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || "http://localhost:8080";
const KAKAO_STUB = readFileSync(join(HERE, "kakao-stub.js"), "utf8");
const NAVER_STUB = readFileSync(join(HERE, "naver-stub.js"), "utf8");

/* SDK 가 도착하는 데 걸리는 시간. 실제로 새 도메인에 처음 붙을 때는
   이 정도 걸립니다. 0 으로 두면 경합이 안 생겨서 검사가 헛돕니다. */
const SDK_DELAY_MS = 600;

let fails = 0;
const ok = (cond, what) => {
  if (cond) console.log("  OK    " + what);
  else { console.log("  실패  " + what); fails++; }
};
const eq = (got, want, what) =>
  ok(got === want, `${what}  (받음 ${JSON.stringify(got)})`);

const browser = await chromium.launch();

/* ------------------------------------------------------------
   SDK 주소를 가로채서 늦게 돌려줍니다

   카카오: https://dapi.kakao.com/v2/maps/sdk.js?...
   네이버: https://oapi.map.naver.com/openapi/v3/maps.js?...
   ------------------------------------------------------------ */
async function slowSdk(ctx, which) {
  const pattern = which === "naver"
    ? "**/oapi.map.naver.com/**"
    : "**/dapi.kakao.com/**";
  const body = which === "naver" ? NAVER_STUB : KAKAO_STUB;
  let served = 0;
  await ctx.route(pattern, async (route) => {
    served++;
    await new Promise((r) => setTimeout(r, SDK_DELAY_MS));
    await route.fulfill({
      status: 200,
      contentType: "text/javascript; charset=utf-8",
      headers: { "cache-control": "no-store" },
      body,
    });
  });
  return { count: () => served, reset: () => { served = 0; } };
}

async function roomAt(which, hash) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  /* ★ Supabase 는 비웁니다 — "이 브라우저에만 저장" 모드.
     여기서 보려는 건 지도 SDK 가 늦게 올 때의 경합이고, 서버는
     그것과 아무 상관이 없습니다. 가짜 서버 주소를 넣으면 방
     만들기가 네트워크를 타다 멈춥니다(실제로 그랬습니다). */
  await stubConfig(ctx, {
    KAKAO_JS_KEY: which === "kakao" ? "0000000000000000000000000000000a" : "",
    NAVER_KEY_ID: which === "naver" ? "testkeyid" : "",
    MAP_PROVIDER: which,
  });
  const sdk = await slowSdk(ctx, which);

  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/ERR_TUNNEL|net::|supabase\.invalid/.test(m.text())) {
      errors.push(m.text());
    }
  });

  /* 방을 하나 만들고 그 주소 끝에 탭을 붙여 들어갑니다 */
  await page.goto(`${BASE}/app/index.html`);
  await page.waitForFunction(() => window.__landingReady === true, { timeout: 15000 });
  await page.fill("#f-title", "경합 시험");
  await page.fill("#f-start", "2027-01-23");
  await page.fill("#f-end", "2027-01-24");
  await page.fill("#f-people", "4");
  await page.fill("#f-pw", "0505");
  await page.fill("#f-pw2", "0505");
  await page.click("#btn-make");
  await page.waitForSelector("#done:not([hidden])", { timeout: 12000 });
  const url = await page.locator("#share-url").inputValue();

  /* ★ 여기서 셈을 0 으로 돌립니다.
     첫 화면(방 만들기)에서도 SDK 를 한 번 부릅니다 — 거점 역을
     찾느라고요. 그건 다른 페이지 로드라 모듈 상태가 초기화되므로
     "두 번 불렀다" 가 아닙니다. 방 페이지 안에서만 세야 맞습니다.
     (처음에 이걸 안 하고 2 를 받아 제 단정이 틀렸습니다) */
  sdk.reset();

  await page.goto(url + hash);
  await page.waitForFunction(() => window.__roomReady === true, { timeout: 15000 });
  await page.fill("#gate-input", "0505");
  await page.click("#gate-go");
  await page.waitForSelector("#app:not([hidden])", { timeout: 12000 });

  /* SDK 가 도착할 시간을 충분히 줍니다 — 늦게 와도 떠야 맞습니다 */
  await page.waitForTimeout(SDK_DELAY_MS + 900);

  return { ctx, page, errors, sdk, url };
}

const look = async (page, id) => ({
  off: await page.locator(`#${id}.map-off`).count(),
  note: await page.locator(`#${id} .map-off-note`).count(),
  layer: await page.locator(`#${id} .stub-layer`).count(),
});


/* ============================================================
   1. 주소 끝에 #food 가 붙어 있을 때

   ★ 이게 사장님이 겪은 그 경우입니다.
     브라우저는 지난번에 보던 탭을 주소에 남깁니다. 그 주소를
     다시 열면 맛집 탭부터 시작합니다.
   ============================================================ */
for (const which of ["kakao", "naver"]) {
  console.log(`── ${which}: 주소 끝에 #food 로 들어오기`);
  const { ctx, page, errors, sdk } = await roomAt(which, "#food");

  ok(sdk.count() > 0, "SDK 를 실제로 불러왔다 (가짜를 미리 꽂지 않았다)");

  const food = await look(page, "map-food");
  eq(food.note, 0, "★ 맛집 지도에 '띄울 수 없어요' 안내판이 없다");
  eq(food.off, 0, "맛집 지도가 꺼진 상태가 아니다");
  eq(food.layer, 1, "맛집 지도가 실제로 만들어졌다");

  /* 숙소 탭으로 가도 멀쩡해야 합니다 */
  await page.click('#tabs a[data-tab="stay"]');
  await page.waitForTimeout(300);
  const stay = await look(page, "map-stay");
  eq(stay.note, 0, "숙소 지도에도 안내판이 없다");
  eq(stay.layer, 1, "숙소 지도도 만들어졌다");

  eq(errors.length, 0, `콘솔 오류 없음  (${errors.slice(0, 2).join(" / ")})`);
  await ctx.close();
}


/* ============================================================
   2. 평소처럼 #stay 로 들어올 때 — 되돌아가지 않았는지

   ★ 고치면서 숙소 탭을 깨뜨리지 않았는지 봅니다.
     이쪽은 원래 잘 되던 길입니다.
   ============================================================ */
for (const which of ["kakao", "naver"]) {
  console.log(`── ${which}: 평소처럼 #stay 로 들어오기`);
  const { ctx, page, errors } = await roomAt(which, "#stay");

  const stay = await look(page, "map-stay");
  eq(stay.note, 0, "숙소 지도에 안내판이 없다");
  eq(stay.layer, 1, "숙소 지도가 만들어졌다");

  /* 맛집으로 넘어가도 */
  await page.click('#tabs a[data-tab="food"]');
  await page.waitForTimeout(400);
  const food = await look(page, "map-food");
  eq(food.note, 0, "맛집으로 넘어가도 안내판이 없다");
  eq(food.layer, 1, "맛집 지도도 만들어졌다");

  eq(errors.length, 0, `콘솔 오류 없음  (${errors.slice(0, 2).join(" / ")})`);
  await ctx.close();
}


/* ============================================================
   3. SDK 를 한 번만 불러오는가

   ★ 탭마다 따로 부르면 할당량이 두 배로 나가고, 네이버는
     건당 과금이라 그게 그대로 돈입니다.
   ============================================================ */
{
  console.log("── SDK 를 두 번 부르지 않는가");
  const { ctx, page, sdk } = await roomAt("naver", "#food");
  await page.click('#tabs a[data-tab="stay"]');
  await page.waitForTimeout(300);
  await page.click('#tabs a[data-tab="food"]');
  await page.waitForTimeout(300);
  eq(sdk.count(), 1, "방 안에서 탭을 오가도 SDK 는 한 번만 불러온다");
  await ctx.close();
}


/* ============================================================
   4. 열쇠가 없으면 — 안내판이 뜨고, 그래도 멈추지 않는가
   ============================================================ */
{
  console.log("── 열쇠가 없을 때는 안내판 (이건 맞는 동작)");
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await stubConfig(ctx, { KAKAO_JS_KEY: "", NAVER_KEY_ID: "" });
  const page = await ctx.newPage();

  await page.goto(`${BASE}/app/index.html`);
  await page.waitForFunction(() => window.__landingReady === true, { timeout: 15000 });
  await page.fill("#f-title", "열쇠 없음");
  await page.fill("#f-start", "2027-01-23");
  await page.fill("#f-end", "2027-01-24");
  await page.fill("#f-people", "4");
  await page.fill("#f-pw", "0505");
  await page.fill("#f-pw2", "0505");
  await page.click("#btn-make");
  await page.waitForSelector("#done:not([hidden])", { timeout: 12000 });
  const url = await page.locator("#share-url").inputValue();

  await page.goto(url + "#food");
  await page.waitForFunction(() => window.__roomReady === true, { timeout: 15000 });
  await page.fill("#gate-input", "0505");
  await page.click("#gate-go");
  await page.waitForSelector("#app:not([hidden])", { timeout: 12000 });
  await page.waitForTimeout(900);

  const food = await look(page, "map-food");
  eq(food.note, 1, "열쇠가 없으면 안내판이 뜬다");
  /* ★ 지도가 없어도 목록은 살아 있어야 합니다 */
  eq(await page.locator("#adder-food").count(), 1, "지도가 없어도 장소 추가 칸은 있다");
  await ctx.close();
}

await browser.close();

console.log(fails === 0 ? "\n전부 통과" : `\n${fails}개 실패`);
process.exit(fails === 0 ? 0 : 1);
