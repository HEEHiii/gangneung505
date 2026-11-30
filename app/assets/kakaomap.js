/* ============================================================
   kakaomap.js — 카카오 지도

   원래 Leaflet(OpenStreetMap) 이었습니다. 카카오로 바꾼 이유는
   지도 자체보다 "장소를 이름으로 검색해서 추가"가 되기 때문입니다.
   (OSM 은 한국 장소 검색이 약해서 링크 긁기에 계속 의존해야 했습니다)

   ★ 바깥에 보이는 함수 이름과 모양을 Leaflet 판과 똑같이 맞췄습니다.
     app.js 의 호출부를 거의 고치지 않아도 됩니다.

   ★ 핀이 HTML 이라 전환이 쌉니다.
     Leaflet 의 divIcon 과 카카오의 CustomOverlay 가 둘 다 HTML 문자열을
     받으므로 style.css 의 .pin-lodging / .pin-food / .pin-spot 가 그대로
     살아 있습니다.

   ★ 확대 단계가 거꾸로입니다.
     Leaflet zoom 은 클수록 가깝고, 카카오 level 은 작을수록 가깝습니다.
     (Leaflet zoom 11 ≈ 카카오 level 8)
   ============================================================ */

import { bboxOf } from "./geo.js";
import { esc } from "./dom.js";

/* ============================================================
   SDK 불러오기

   키가 없으면 지도를 못 띄우지만, 그렇다고 페이지 전체가 죽으면
   안 됩니다. 키를 받기 전에도 나머지 화면을 눌러볼 수 있어야 하고,
   테스트에서도 지도 없이 돌려야 합니다.
   그래서 실패하면 false 를 돌려주고, createMap 이 알아서
   "지도를 띄울 수 없다"는 안내판으로 대체합니다.
   ============================================================ */
let sdkPromise = null;

export function loadKakao(appkey) {
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve) => {
    if (window.kakao && window.kakao.maps && window.kakao.maps.Map) {
      return resolve(true);            // 테스트에서 미리 넣어둔 경우
    }
    if (!appkey) {
      console.warn("[지도] 카카오 JavaScript 키가 없습니다. 지도 없이 동작합니다.");
      return resolve(false);
    }

    const s = document.createElement("script");
    // libraries=services 가 없으면 장소 검색(Places)이 없습니다 — 반드시 필요합니다
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appkey)}` +
            `&libraries=services&autoload=false`;
    s.async = true;
    s.onload = () => {
      try {
        window.kakao.maps.load(() => resolve(true));
      } catch (e) {
        console.warn("[지도] SDK 초기화 실패", e);
        resolve(false);
      }
    };
    s.onerror = () => {
      // 거의 항상 도메인 등록 누락입니다
      console.warn("[지도] SDK 를 불러오지 못했습니다. 카카오 개발자 콘솔의 " +
                   "플랫폼 > Web 사이트 도메인에 지금 주소가 등록돼 있는지 확인하세요.");
      resolve(false);
    };
    document.head.appendChild(s);
  });

  return sdkPromise;
}

export function kakaoReady() {
  return !!(window.kakao && window.kakao.maps && window.kakao.maps.Map);
}


/* ============================================================
   지도 없이도 앱이 돌게 하는 대체 구현

   메서드 이름은 전부 같고 아무것도 하지 않습니다.
   호출하는 쪽에 "지도가 있나?" 분기를 뿌리지 않기 위한 것입니다.
   ============================================================ */
function stubMap(elId, reason) {
  const el = document.getElementById(elId);
  if (el) {
    el.classList.add("map-off");
    el.innerHTML =
      `<div class="map-off-note">` +
      `<strong>지도를 띄울 수 없어요</strong>` +
      `<span>${esc(reason)}</span>` +
      `<span class="muted">목록과 투표는 그대로 쓸 수 있어요.</span>` +
      `</div>`;
  }
  const noop = () => {};
  return {
    map: null, ok: false,
    container: () => el,
    setLodgings: (list) => (list || []).filter((d) => d.lat != null).length,
    setSpots: noop, setPoints: noop,
    goTo: noop, select: noop, filter: noop,
    fit: noop, fitPoints: noop, clearSelect: noop, level: () => null,
    startPick: (cb) => { if (cb) cb(null); },   // 찍기를 즉시 포기 → 좌표 직접 입력으로
    cancelPick: noop, showPick: noop, refresh: noop,
  };
}


/* ============================================================
   createMap
   opts: { center: [lat,lng], level: 1~14 }
   ============================================================ */
export function createMap(elId, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) throw new Error(`지도를 넣을 요소가 없습니다: #${elId}`);
  if (!kakaoReady()) {
    /* 왜 못 띄웠는지를 나눠서 말합니다 — 고칠 곳이 다릅니다.
       (네이버 쪽에서 같은 문구로 헛걸음한 적이 있어 여기도 나눴습니다) */
    return stubMap(elId, opts.noKey
      ? "카카오 지도 키를 아직 넣지 않았어요. " +
        "config.js 의 KAKAO_JS_KEY 에 JavaScript 키를 넣어주세요."
      : "카카오 지도를 불러오지 못했어요. 카카오 개발자 콘솔에서 " +
        "① 지금 주소가 JavaScript 키 카드의 도메인에 등록돼 있는지 " +
        "② 제품 설정 → 카카오맵 사용 설정이 켜져 있는지 확인해주세요.");
  }

  const K = window.kakao.maps;
  const center = opts.center || [37.5665, 126.9780];
  const ll = (lat, lng) => new K.LatLng(lat, lng);

  el.classList.remove("map-off");
  el.innerHTML = "";

  const map = new K.Map(el, {
    center: ll(center[0], center[1]),
    level: opts.level || 8,
  });

  // 모바일에서 페이지 스크롤을 가로채지 않도록 꺼두고, 한 번 누르면 켭니다
  map.setZoomable(false);
  K.event.addListener(map, "click", () => map.setZoomable(true));
  el.addEventListener("mouseleave", () => map.setZoomable(false));

  /* ---------- 상태 ---------- */
  const markers = {};        // id -> { ov, el, no, lat, lng, kind }
  let lodgingOvs = [];       // filter() 로 켜고 끄기 위해 따로 들고 있습니다
  let spotOvs = [];
  let bounds = null;         // 숙소 전체 범위
  let pointBounds = null;    // 맛집 전체 범위

  /* 사용자가 한 곳을 골라 들여다보는 중인가.
     켜져 있으면 refresh() 가 전체 범위를 다시 씌우지 않습니다. */
  let focused = false;
  let picking = null;
  let pickOv = null;
  let visible = { lodging: true, spot: true };

  /* ---------- 말풍선 ----------
     카카오 InfoWindow 는 Marker 를 요구하는데 우리는 CustomOverlay 를
     쓰므로, 말풍선도 CustomOverlay 하나를 재사용합니다. */
  const bubbleEl = document.createElement("div");
  bubbleEl.className = "map-bubble";
  const bubble = new K.CustomOverlay({
    content: bubbleEl, yAnchor: 1.45, zIndex: 5, clickable: true,
  });
  let bubbleOpen = false;

  function openBubble(lat, lng, html) {
    bubbleEl.innerHTML = `<div class="map-bubble-in">${html}</div>`;
    bubble.setPosition(ll(lat, lng));
    bubble.setMap(map);
    bubbleOpen = true;
  }
  function closeBubble() {
    if (bubbleOpen) { bubble.setMap(null); bubbleOpen = false; }
  }

  /* ---------- 핀 만들기 ----------
     Leaflet divIcon 과 달리 CustomOverlay 에는 click 이벤트가 없습니다.
     그래서 내용을 DOM 으로 만들어 직접 listener 를 답니다. */
  function pinEl(html, onClick) {
    const wrap = document.createElement("div");
    wrap.className = "pin-wrap";
    wrap.innerHTML = html;
    if (onClick) {
      wrap.addEventListener("click", (e) => {
        e.stopPropagation();   // 지도 click(=찍기 모드) 으로 번지지 않게
        onClick();
      });
    }
    return wrap;
  }

  function lodgingHtml(no, selected) {
    return `<div class="pin-lodging${selected ? " sel" : ""}"><span>${no}</span></div>`;
  }
  function foodHtml(cat, name) {
    const cls = cat === "cafe" ? "pin-food cafe" : cat === "spot" ? "pin-spot big" : "pin-food";
    return `<div class="${cls}"></div><span class="pin-label">${esc(name)}</span>`;
  }
  function spotHtml(name) {
    return `<div class="pin-spot"></div><span class="pin-label sm">${esc(name)}</span>`;
  }

  function clearOvs(arr) { arr.forEach((o) => o.setMap(null)); arr.length = 0; }

  /* ---------- 지도 클릭 = 위치 찍기 ---------- */
  K.event.addListener(map, "click", (e) => {
    if (!picking) { closeBubble(); return; }
    const lat = +e.latLng.getLat().toFixed(6);
    const lng = +e.latLng.getLng().toFixed(6);
    api.showPick(lat, lng);
    const cb = picking;
    picking = null;
    el.classList.remove("picking");
    cb({ lat, lng });
  });

  /* ============================================================
     바깥에 보이는 부분 — Leaflet 판과 같은 모양
     ============================================================ */
  const api = {
    map,
    ok: true,
    container: () => el,

    /* 숙소 핀 (번호 달린 파란 핀) */
    setLodgings(list, onPick) {
      clearOvs(lodgingOvs);
      Object.keys(markers).forEach((k) => {
        if (markers[k].kind === "lodging") delete markers[k];
      });

      const pts = [];
      (list || []).forEach((d, i) => {
        if (d.lat == null || d.lng == null) return;
        const no = i + 1;
        const node = pinEl(lodgingHtml(no, false), () => {
          openBubble(d.lat, d.lng,
            `<strong>${esc(d.name)}</strong>` +
            (d.address ? `<br><span class="sub">${esc(d.address)}</span>` : "") +
            (d.approx ? `<br><span class="sub">※ 대략 위치</span>` : ""));
          if (onPick) onPick(d.id);
        });
        const ov = new K.CustomOverlay({
          position: ll(d.lat, d.lng), content: node,
          yAnchor: 1, zIndex: 3, clickable: true,
        });
        if (visible.lodging) ov.setMap(map);
        lodgingOvs.push(ov);
        markers[d.id] = { ov, el: node, no, lat: d.lat, lng: d.lng, kind: "lodging" };
        pts.push({ lat: d.lat, lng: d.lng });
      });

      bounds = bboxOf(pts, 0.02);
      return pts.length;
    },

    /* 관광지 핀 (작은 회색 점) — 숙소 탭의 배경 역할 */
    setSpots(list) {
      clearOvs(spotOvs);
      (list || []).forEach((s) => {
        if (s.lat == null || s.lng == null) return;
        const node = pinEl(spotHtml(s.name), () => {
          openBubble(s.lat, s.lng, `<strong>${esc(s.name)}</strong>` +
            (s.tag ? `<br><span class="sub">${esc(s.tag)}</span>` : ""));
        });
        const ov = new K.CustomOverlay({
          position: ll(s.lat, s.lng), content: node,
          yAnchor: 0.5, zIndex: 1, clickable: true,
        });
        if (visible.spot) ov.setMap(map);
        spotOvs.push(ov);
      });
    },

    /* 맛집 핀 — 이 탭에서는 주인공이라 또렷하게

       opts.keepView: 지금 보고 있는 화면을 건드리지 않습니다.
       ★ 왜 필요한가: 이 함수는 새로고침마다 다시 불립니다. 끝에서
         늘 fitPoints() 를 했더니, 사용자가 맛집 카드를 눌러 확대해
         놓아도 몇 초 뒤 폴링이 돌면 전체 보기로 튕겨 나갔습니다.
         사용자 눈에는 "엉뚱한 곳이 확대된다"로 보입니다. */
    setPoints(list, opts = {}) {
      clearOvs(spotOvs);
      Object.keys(markers).forEach((k) => {
        if (markers[k].kind !== "lodging") delete markers[k];
      });

      const pts = [];
      (list || []).forEach((s) => {
        if (s.lat == null || s.lng == null) return;

        /* ★ 우리가 깔아준 지역 관광지는 조용하게 그립니다.

           전에는 관광지도 식당과 똑같은 크기·이름표로 그렸습니다.
           강릉이면 관광지만 열댓 개라, 직접 추가한 식당 두세 곳이
           그 사이에 묻혀 보이지 않았습니다. 주인공은 "친구들이 모은
           곳"이고 관광지는 배경입니다. */
        const quiet = !!s.seeded;
        const node = pinEl(
          quiet ? spotHtml(s.name) : foodHtml(s.kind || s.cat, s.name),
          () => {
            openBubble(s.lat, s.lng,
              `<strong>${esc(s.name)}</strong>` +
              (s.note ? `<br><span class="sub">${esc(s.note)}</span>` : "") +
              (s.approx ? `<br><span class="sub">※ 대략 위치</span>` : ""));
          });
        const ov = new K.CustomOverlay({
          position: ll(s.lat, s.lng), content: node,
          yAnchor: quiet ? 0.5 : 1, zIndex: quiet ? 1 : 3, clickable: true,
        });
        ov.setMap(map);
        spotOvs.push(ov);
        markers[s.id] = { ov, el: node, no: 0, lat: s.lat, lng: s.lng, kind: s.kind || s.cat };

        /* ★ 지도 범위는 직접 추가한 곳에만 맞춥니다.
           관광지까지 넣으면 지역 전체로 확 줄어들어, 정작 보고 싶은
           식당들이 깨알만 해집니다. */
        if (!quiet) pts.push({ lat: s.lat, lng: s.lng });
      });

      pointBounds = bboxOf(pts, 0.01);
      if (pointBounds && !opts.keepView) api.fitPoints();
    },

    /* 카드 클릭 → 지도 이동 */
    goTo(id) {
      const hit = markers[id];
      if (!hit) return;
      focused = true;
      flyTo(hit.lat, hit.lng);
    },

    /* 숙소 카드 선택 → 핀 강조 + 이동 */
    select(id, fly = true) {
      Object.entries(markers).forEach(([mid, m]) => {
        if (m.kind !== "lodging") return;
        const inner = m.el.firstElementChild;
        if (inner) inner.classList.toggle("sel", mid === id);
      });
      const hit = markers[id];
      if (!hit) return;
      if (fly) {
        focused = true;
        flyTo(hit.lat, hit.lng);
      }
    },

    /* 전부 / 숙소만 / 관광지만 */
    filter(mode) {
      visible.lodging = mode !== "spot";
      visible.spot = mode !== "lodging";
      lodgingOvs.forEach((o) => o.setMap(visible.lodging ? map : null));
      spotOvs.forEach((o) => o.setMap(visible.spot ? map : null));
    },

    /* 전체 보기로 되돌리기 */
    /* 지금 확대 단계 — 테스트가 "확대가 유지되는가" 를 확인할 때 씁니다 */
    level() { return map.getLevel(); },

    fit() { focused = false; setBounds(bounds); },
    fitPoints() { focused = false; setBounds(pointBounds); },

    clearSelect() {
      focused = false;
      Object.values(markers).forEach((m) => {
        const inner = m.el && m.el.firstElementChild;
        if (inner) inner.classList.remove("sel");
      });
      closeBubble();
    },

    /* ---------- 지도에서 위치 찍기 ----------
       좌표를 모르는 친구도 지도를 눌러 위치를 정할 수 있게. */
    startPick(onPick) {
      api.cancelPick();
      closeBubble();
      picking = onPick;
      el.classList.add("picking");
    },

    cancelPick() {
      picking = null;
      el.classList.remove("picking");
      if (pickOv) { pickOv.setMap(null); pickOv = null; }
    },

    showPick(lat, lng) {
      if (pickOv) pickOv.setMap(null);
      pickOv = new K.CustomOverlay({
        position: ll(lat, lng),
        content: pinEl('<div class="pin-pick"></div>'),
        yAnchor: 1, zIndex: 9,
        clickable: false,   // 지도 클릭을 삼켜서 찍기 모드를 깨뜨리지 않게
      });
      pickOv.setMap(map);
      map.panTo(ll(lat, lng));
    },

    /* 숨어 있던 탭이 보일 때 반드시 불러야 지도가 제대로 그려집니다
       (Leaflet 의 invalidateSize 와 같은 역할) */
    refresh() {
      setTimeout(() => {
        map.relayout();

        /* ★ 한 곳을 골라 들여다보고 있으면 범위를 다시 씌우지 않습니다.

           relayout 은 탭이 보일 때마다 필요하지만, 뒤이어 setBounds 를
           하면 "전체가 다 보이게" 가 되어 확대가 풀립니다. 카드를 눌러
           확대해 둔 사람이 다른 탭에 갔다 오면 지도가 처음으로 돌아가
           있었습니다. 되돌릴 이유가 없습니다 — 보던 데를 그대로 둡니다. */
        if (focused) return;
        if (bounds || pointBounds) setBounds(bounds || pointBounds);
      }, 60);
    },
  };

  /* ★ 중심을 먼저 정확히 놓고, 그 다음에 확대합니다.

     전에는 카드를 누르면 이렇게 했습니다.

         map.panTo(목적지);
         if (map.getLevel() > 5) map.setLevel(5, { animate: true });

     panTo 는 중심을 부드럽게 "옮겨 가는" 동작입니다. 그 움직임이
     끝나기 전에 setLevel 이 들어오면 이동이 중간에서 끊기고,
     지도는 목적지가 아니라 가다 만 자리를 중심으로 확대합니다.

     증상이 묘하게 나타납니다 — 이미 확대돼 있으면 setLevel 이
     아예 안 불려서 멀쩡하고(가까운 카드를 연달아 누를 때), 멀리
     떨어진 곳을 처음 누를 때만 엉뚱한 데가 확대됩니다.

     setCenter 는 그 자리에서 끝나는 동작이라 끊길 것이 없습니다.
     부드럽게 미끄러지는 맛은 잃지만, 누른 곳이 아닌 데가 나오는
     것보다는 낫습니다. 중심을 먼저 맞춰야 확대도 그 점을 기준으로
     일어납니다. */
  function flyTo(lat, lng) {
    map.setCenter(ll(lat, lng));
    if (map.getLevel() > 5) map.setLevel(5);
  }

  function setBounds(bb) {
    if (!bb) return;
    const [[swLat, swLng], [neLat, neLng]] = bb;
    const b = new K.LatLngBounds(ll(swLat, swLng), ll(neLat, neLng));
    map.setBounds(b, 40, 40, 40, 40);   // 카카오는 여백을 px 로 받습니다
  }

  return api;
}
