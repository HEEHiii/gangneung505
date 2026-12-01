/* ============================================================
   mapapi.js — 어느 지도를 쓸지 고르는 창구

   room.js 와 landing.js 는 이 파일만 봅니다. 카카오인지 네이버인지
   모릅니다. 고르는 기준은 config.js 의 MAP_PROVIDER 한 줄입니다.

   ── 왜 갈아끼우지 않고 스위치로 두는가 ────────────────────
   ① 네이버는 신용카드 등록이 필수입니다. 열쇠를 받기 전에도
      사이트가 돌아가야 합니다.
   ② 이미 만들어진 방에는 kakao_place_id 가 저장돼 있습니다.
   ③ 네이버 무료량이 바뀌면 한 줄로 돌아올 수 있어야 합니다.
      ("25.07.01 부터 지도 API 무료 이용량 종료" 공지가 한 번
       있었습니다 — 어느 상품에 적용되는지가 아직 흐릿합니다)

   ★ 바깥에 보이는 이름은 지도 회사 이름을 담지 않습니다.
     loadKakao / kakaoReady 를 그대로 쓰면, 네이버로 바꾼 뒤에
     코드를 읽는 사람이 거짓말을 읽게 됩니다.
   ============================================================ */

import {
  mapChoice, KAKAO_JS_KEY, NAVER_KEY_ID, NAVER_SEARCH_FN, hasBackend,
} from "./config.js";

import * as kakao from "./kakaomap.js";
import * as naver from "./navermap.js";

/* 설정값이 오타여도 지도가 조용히 사라지지 않게, 모르는 값은
   카카오로 떨어뜨리고 콘솔에 적습니다. */
const KNOWN = ["kakao", "naver"];

export function mapProvider() {
  /* mapChoice() 는 주소의 ?map=naver 를 먼저 봅니다 — 설정을
     건드리지 않고 한 번만 시험해 보기 위한 통로입니다. */
  const raw = mapChoice();
  const want = String(raw || "kakao").toLowerCase();
  if (KNOWN.includes(want)) return want;
  console.warn(`[지도] MAP_PROVIDER 를 모르겠습니다: "${raw}". ` +
               `쓸 수 있는 값은 ${KNOWN.join(" | ")} 입니다. 카카오로 띄웁니다.`);
  return "kakao";
}

/* 사람에게 보여줄 이름 — 안내 문구와 설정이 어긋나지 않게 한 곳에서 */
export function mapName() {
  return { kakao: "카카오맵", naver: "네이버 지도" }[mapProvider()];
}

/* 지금 공급자의 열쇠 — 없으면 빈 문자열 */
export function mapKey() {
  return (mapProvider() === "naver" ? NAVER_KEY_ID : KAKAO_JS_KEY) || "";
}

const impl = () => (mapProvider() === "naver" ? naver : kakao);

/* ------------------------------------------------------------
   SDK 불러오기

   ★ 열쇠를 인자로 받지 않습니다.
     부르는 쪽이 어느 공급자의 열쇠인지 알아야 한다면, 공급자를
     감춘 의미가 없습니다. 여기서 config.js 를 직접 봅니다.
   ------------------------------------------------------------ */
export async function loadMapSdk() {
  if (!mapKey()) return false;
  return mapProvider() === "naver" ? naver.loadNaver(NAVER_KEY_ID)
                                   : kakao.loadKakao(KAKAO_JS_KEY);
}

export function mapReady() {
  return mapProvider() === "naver" ? naver.naverReady() : kakao.kakaoReady();
}

/* ★ 지도를 못 띄웠을 때 "왜"를 정확히 알려주려고 noKey 를 넘깁니다.

   두 가지 이유를 뭉쳐서 "설정되지 않았거나 주소가 등록되지 않았어요"
   라고 적어뒀더니, 열쇠를 아직 안 넣은 상태에서도 그 문구가 떠서
   콘솔에서 있지도 않은 등록 문제를 찾게 됐습니다. 고칠 곳이 어디인지
   화면이 바로 말해줘야 합니다.

     · 열쇠가 비었다   → 넣으면 됩니다. 콘솔은 볼 필요 없습니다
     · 열쇠는 있는데
       SDK 가 안 떴다  → 서비스 URL 등록 / Dynamic Map 체크 문제

   지도 모듈은 config.js 를 보지 않으므로(공급자를 모르는 게 그
   파일들의 일입니다) 여기서 판단해 넘깁니다. */
export function createMap(elId, opts = {}) {
  return impl().createMap(elId, { ...opts, noKey: !mapKey() });
}

/* ------------------------------------------------------------
   이름으로 장소를 검색할 수 있는 상태인가

   ★ 지도와 장소 검색은 다른 제품입니다.
     카카오는 지도 SDK 에 검색이 같이 들어 있습니다
     (libraries=services → Places.keywordSearch).
     네이버 지도 SDK 에는 없습니다 — Service 에 geocode(주소→좌표)와
     reverseGeocode 뿐이고, 상호명 검색은 "검색 API 의 지역 검색"
     이라는 별도 제품이라 Client Secret 이 필요합니다. 그건
     브라우저에 둘 수 없으므로 Edge Function 을 거쳐야 합니다.
     (공식 문서 확인: navermaps.github.io/maps.js.ncp/docs/naver.maps.Service.html)

   그래서 네이버로 두면 검색이 Edge Function 을 올릴 때까지
   쉽니다. 그동안에도 "링크 붙여넣기" 와 "지도에서 찍기" 는
   그대로 되므로 장소를 못 넣는 것은 아닙니다.
   화면 문구는 room.js 가 이 값을 보고 바꿉니다.
   ------------------------------------------------------------ */
/* 지금 설정된 지역 검색 함수 이름 (없으면 빈 문자열).
   검사가 "설정과 코드의 대답이 맞는지" 를 보려면 설정도 볼 수
   있어야 합니다 — 검사가 값을 짐작하면 설정이 바뀔 때마다 깨집니다. */
export function searchFn() {
  return mapProvider() === "naver" ? (NAVER_SEARCH_FN || "") : (KAKAO_JS_KEY ? "kakao" : "");
}

export function searchReady() {
  if (mapProvider() === "kakao") return kakao.kakaoReady();

  /* 네이버: 지역 검색 Edge Function 이 있어야 열립니다.
     ★ 지도 SDK 가 떴는지는 보지 않습니다 — 상관이 없습니다.
       검색은 지도가 아니라 작은 서버를 거칩니다. 그리고 그 서버는
       Supabase 위에 있으니 hasBackend() 가 전제입니다. */
  return !!NAVER_SEARCH_FN && hasBackend();
}
