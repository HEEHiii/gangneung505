/* ============================================================
   지도 공급자 스위치 — mapapi.js

   실행: node tests/mapswitch.spec.mjs

   ★ 이 검사가 지키는 것
     room.js 와 landing.js 는 어느 지도를 쓰는지 몰라야 합니다.
     그 약속이 깨지면, 네이버로 바꿨을 때 지도만 바뀌고
     나머지가 카카오를 찾다가 조용히 멈춥니다. 조용한 고장이
     제일 나쁩니다 — 사장님은 "지도가 안 보인다"만 보게 됩니다.

   ★ 주소의 ?map= 으로 시험합니다.
     config.js 를 고쳐서 확인하면, 검사가 저장소를 더럽히고
     중간에 죽으면 바뀐 설정이 남습니다. 그래서 config.js 에
     ?login= 과 같은 통로를 하나 뚫어뒀습니다. 사장님도 같은
     통로로 휴대폰에서 네이버를 한 번 시험해 볼 수 있습니다.
   ============================================================ */

import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || "http://localhost:8080";
const KAKAO_STUB = readFileSync(join(HERE, "kakao-stub.js"), "utf8");
const NAVER_STUB = readFileSync(join(HERE, "naver-stub.js"), "utf8");

let fails = 0;
const ok = (cond, what) => {
  if (cond) console.log("  OK    " + what);
  else { console.log("  실패  " + what); fails++; }
};
const eq = (got, want, what) =>
  ok(got === want, `${what}  (받음 ${JSON.stringify(got)})`);

const LODGING = [{ id: "a", name: "숙소", lat: 37.7925, lng: 128.8966 }];

const browser = await chromium.launch();

/* 한 공급자를 열어 보고 상태를 돌려줍니다 */
async function open(query, stub) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
  if (stub) await ctx.addInitScript({ content: stub });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  await page.goto(`${BASE}/tests/fixtures/mapswitch.html${query}`);
  await page.waitForFunction(() => window.__ready === true);

  const info = await page.evaluate(() => ({
    provider: window.__p.mapProvider(),
    name: window.__p.mapName(),
    ready: window.__p.mapReady(),
    search: window.__p.searchReady(),
    hasKey: !!window.__p.mapKey(),
    hasSearchFn: !!window.__p.searchFn(),
  }));

  await page.evaluate((L) => {
    window.m = window.__p.createMap("map", { center: [37.7519, 128.8761], level: 8 });
    window.m.setLodgings(L, null);
  }, LODGING);

  return {
    ...info,
    ok: await page.evaluate(() => window.m.ok),
    pins: await page.locator("#map .pin-lodging").count(),
    level: await page.evaluate(() => window.m.level()),
    offNote: await page.locator("#map .map-off-note").count(),
    errors,
    ctx,
    page,
  };
}

/* ============================================================
   1. 기본값 — config.js 의 MAP_PROVIDER
   ============================================================ */
{
  console.log("── 기본값 (설정 그대로)");
  const r = await open("", KAKAO_STUB);
  ok(["kakao", "naver"].includes(r.provider),
    `아는 공급자를 고름  (${r.provider})`);
  ok(!!r.name, `사람이 읽을 이름이 있음  (${r.name})`);
  await r.ctx.close();
}

/* ============================================================
   2. ?map=kakao — 카카오를 골랐을 때
   ============================================================ */
{
  console.log("── ?map=kakao");
  const r = await open("?map=kakao", KAKAO_STUB);
  eq(r.provider, "kakao", "카카오를 고름");
  eq(r.name, "카카오맵", "이름이 카카오맵");
  ok(r.ready, "카카오 SDK 를 인식함");
  ok(r.ok, "지도가 떴음 (안내판 아님)");
  eq(r.pins, 1, "핀이 그려졌음");
  eq(r.level, 8, "level 8 그대로");
  eq(r.offNote, 0, "안내판이 없음");

  /* ★ 카카오는 지도 SDK 에 검색이 같이 들어 있습니다 */
  ok(r.search, "카카오에서는 이름 검색이 된다");
  eq(r.errors.length, 0, `콘솔 에러 없음  (${r.errors.slice(0, 2).join(" / ")})`);
  await r.ctx.close();
}

/* ============================================================
   3. ?map=naver — 네이버를 골랐을 때

   ★ 열쇠(NAVER_KEY_ID)가 아직 비어 있어도 이 검사는 돕니다.
     가짜 SDK 를 미리 넣어두면 navermap.js 가 그걸 씁니다.
     실제 열쇠 확인은 사장님이 휴대폰에서 한 번 하는 일입니다.
   ============================================================ */
{
  console.log("── ?map=naver");
  const r = await open("?map=naver", NAVER_STUB);
  eq(r.provider, "naver", "네이버를 고름");
  eq(r.name, "네이버 지도", "이름이 네이버 지도");
  ok(r.ready, "네이버 SDK 를 인식함");
  ok(r.ok, "지도가 떴음 (안내판 아님)");
  eq(r.pins, 1, "핀이 그려졌음 — 핀 CSS 가 그대로 산다");
  eq(r.level, 8, "level 8 → zoom 11 → 다시 level 8 (바깥은 카카오 기준으로 말한다)");
  eq(r.offNote, 0, "안내판이 없음");

  /* ★ 네이버 지도 SDK 에는 상호명 검색이 없습니다 — Service 에
     geocode / reverseGeocode 뿐입니다(공식 문서 확인). 그래서
     검색은 지도가 아니라 지역 검색 Edge Function 이 합니다.

     ★ "지금 켜져 있나" 를 단정하지 않습니다.
       처음에는 "네이버면 검색은 꺼져 있다" 로 적었는데, 사장님이
       검색 함수를 올리시자 깨졌습니다. 설정 상태에 매달린 검사는
       쓸모가 없습니다 — 지금 설정을 읽어서, **그 설정과 코드의
       대답이 맞는지**만 봅니다.

     지키려는 성질: 검색이 안 되는 상태면 코드가 안 된다고 정직하게
     말해야 합니다. 조용히 아무 일도 안 하는 화면이 제일 나쁩니다. */
  eq(r.search, r.hasSearchFn,
    "네이버 검색은 지역 검색 함수가 있을 때만 켜진다고 답한다");
  eq(r.errors.length, 0, `콘솔 에러 없음  (${r.errors.slice(0, 2).join(" / ")})`);
  await r.ctx.close();
}

/* ============================================================
   4. 두 지도가 같은 창구 모양을 내놓는가

   ★ 이게 깨지면 room.js 가 어느 한쪽에서만 돕니다.
     그런 고장은 "숙소 탭은 되는데 맛집 탭이 안 된다" 처럼
     엉뚱한 모습으로 나타나서 찾는 데 오래 걸립니다.
   ============================================================ */
{
  console.log("── 두 지도의 창구 모양이 같은가");
  const KEYS = ["map", "ok", "container", "setLodgings", "setSpots", "setPoints",
                "goTo", "select", "filter", "fit", "fitPoints", "clearSelect",
                "level", "startPick", "cancelPick", "showPick", "refresh"];

  const shapeOf = async (q, stub) => {
    const r = await open(q, stub);
    const shape = await r.page.evaluate((keys) =>
      keys.map((k) => `${k}:${typeof window.m[k]}`).join(","), KEYS);
    await r.ctx.close();
    return shape;
  };

  const k = await shapeOf("?map=kakao", KAKAO_STUB);
  const n = await shapeOf("?map=naver", NAVER_STUB);
  eq(n, k, "카카오와 네이버가 같은 이름·같은 종류를 내놓는다");

  /* 열쇠도 SDK 도 없을 때의 안내판까지 같은 모양이어야 합니다 */
  const ko = await shapeOf("?map=kakao", null);
  const no = await shapeOf("?map=naver", null);
  eq(no, ko, "SDK 가 없을 때의 안내판도 같은 모양이다");
  await Promise.resolve();
}

/* ============================================================
   5. 모르는 값을 넣으면 — 조용히 사라지지 않는다

   ?map=googlemaps 처럼 없는 값은 무시하고 설정값으로 갑니다.
   (config.js 의 mapChoice 가 아는 이름만 받습니다)
   ============================================================ */
{
  console.log("── 모르는 값을 넣었을 때");
  const r = await open("?map=googlemaps", KAKAO_STUB);
  ok(["kakao", "naver"].includes(r.provider),
    `모르는 값은 무시하고 설정값으로  (${r.provider})`);
  ok(r.ok || r.offNote === 1, "어느 쪽이든 화면이 비지 않는다");
  await r.ctx.close();
}

/* ============================================================
   6. SDK 가 없을 때 — 안내판이 어느 지도인지 말해주는가

   ★ 안내판에 "카카오" 라고 적혀 있는데 사실은 네이버를 쓰는
     중이면, 사장님이 카카오 콘솔을 한참 들여다보게 됩니다.
   ============================================================ */
{
  console.log("── SDK 가 없을 때 안내판 문구");
  const rk = await open("?map=kakao", null);
  const tk = await rk.page.locator("#map .map-off-note").textContent();
  ok(tk.includes("카카오"), `카카오일 때는 카카오라고 적힌다  (${tk.slice(0, 40)}…)`);
  await rk.ctx.close();

  const rn = await open("?map=naver", null);
  const tn = await rn.page.locator("#map .map-off-note").textContent();
  ok(tn.includes("네이버"), `네이버일 때는 네이버라고 적힌다  (${tn.slice(0, 40)}…)`);
  ok(!tn.includes("카카오"), "네이버 안내판에 카카오가 섞여 있지 않다");

  /* ★ mapapi.js 가 "열쇠가 있나"를 제대로 넘기는지.

     지도 모듈은 config.js 를 보지 않으므로(공급자를 모르는 게 그
     파일들의 일입니다) mapapi.js 가 noKey 를 넣어줍니다. 그 배선이
     끊기면 문구가 늘 한쪽으로 쏠리는데, 화면만 봐서는 알 수 없습니다.

     ★ 어느 열쇠가 채워져 있는지를 단정하지 않습니다.
       처음에는 "카카오는 있고 네이버는 비었다" 를 전제로 적었는데,
       사장님이 네이버 Client ID 를 넣으시자 검사가 깨졌습니다.
       사장님 설정 상태에 매달린 검사는 쓸모가 없습니다 —
       지금 설정을 읽어서, 그 상태에 맞는 문구가 나오는지만 봅니다. */
  const check = (tag, r, text) => {
    if (r.hasKey) {
      ok(!text.includes("config.js"),
        `${tag}: 열쇠가 있으면 config.js 를 다시 보라고 하지 않는다`);
      ok(/콘솔|등록|설정/.test(text),
        `${tag}: 열쇠가 있으면 콘솔에서 고칠 것을 짚어준다  (${text.slice(0, 40)}…)`);
    } else {
      ok(text.includes("config.js"),
        `${tag}: 열쇠가 없으면 어느 칸에 넣어야 하는지 말해준다  (${text.slice(0, 40)}…)`);
    }
  };
  check("카카오", rk, tk);
  check("네이버", rn, tn);

  /* 두 지도가 서로 다른 말을 해야 합니다 — 적어도 어느 지도인지는 */
  ok(tk !== tn, "두 경우의 문구가 서로 다르다");
  await rn.ctx.close();
}

await browser.close();

console.log(fails === 0 ? "\n전부 통과" : `\n${fails}개 실패`);
process.exit(fails === 0 ? 0 : 1);
