/* ============================================================
   navermap.js — 네이버 지도

   ★ 바깥에 보이는 함수 이름과 모양을 kakaomap.js 와 똑같이 맞췄습니다.
     room.js 와 landing.js 는 어느 지도를 쓰는지 모릅니다.
     고르는 일은 mapapi.js 가 합니다.

   ── 왜 네이버를 넣었나 ────────────────────────────────────
   사장님이 "네이버 지도로 하면 최단 이동 경로가 나올 것 같다" 고
   하셔서 알아봤습니다. 지도와 길찾기는 서로 다른 제품이라
   지도를 바꾸는 것만으로 경로가 좋아지지는 않습니다. 그 말씀을
   드렸고, 그래도 네이버를 쓰고 싶다고 하셔서 넣었습니다.

   ── 카카오를 지우지 않은 이유 ──────────────────────────
   ① 네이버 열쇠를 받기 전에도 사이트가 돌아가야 합니다.
   ② 이미 만들어진 방에는 kakao_place_id 가 저장돼 있습니다.
   ③ 네이버 무료량이 바뀌면 config.js 한 줄로 돌아올 수 있어야
      합니다. (네이버는 신용카드 등록이 필수입니다)

   ── 아래 숫자와 이름은 전부 공식 문서에서 확인한 것입니다 ──
   https://navermaps.github.io/maps.js.ncp/docs/
     · SDK 주소의 파라미터는 ncpKeyId 입니다 (옛 이름 ncpClientId 아님)
     · Marker 는 icon:{content,size,anchor} 로 HTML 을 받습니다
     · 지도 click 은 "오버레이를 클릭했을 때는 발생하지 않습니다"
     · 클릭 좌표는 e.coord 입니다
     · morph(좌표, 줌) 은 중심과 확대를 한 번에 옮깁니다
   ============================================================ */

import { bboxOf } from "./geo.js";
import { esc } from "./dom.js";

/* ============================================================
   확대 단계 환산 — 카카오 level ↔ 네이버 zoom

   ★ 방향이 반대입니다.
     카카오 level 은 작을수록 가깝고(1=가장 가까움, 14=가장 멂),
     네이버 zoom 은 클수록 가깝습니다.

   ★ 왜 19 를 빼는가
     두 지도의 축척 막대를 맞춰 보면 거의 일정하게 19 차이입니다.
       카카오 level 3 (50m)  ↔ 네이버 zoom 16 (50m)
       카카오 level 7 (1km)  ↔ 네이버 zoom 12 (1km)
       카카오 level 8 (2km)  ↔ 네이버 zoom 11 (2km)
       카카오 level 11(16km) ↔ 네이버 zoom 8 (20km)

   ★ 이 숫자는 저장된 값을 건드리지 않기 위한 것입니다.
     regions.js 의 지역별 level 과 데이터베이스의 map_level 이
     전부 카카오 기준으로 들어 있습니다. 그걸 다 고치는 대신
     여기 한 곳에서 환산합니다. 나중에 네이버만 남기기로 하면
     이 함수만 지우면 됩니다.
   ============================================================ */
const ZOOM_OFFSET = 19;
const ZOOM_MIN = 6;
const ZOOM_MAX = 19;

export function zoomOf(level) {
  const z = ZOOM_OFFSET - (Number(level) || 8);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}
export function levelOf(zoom) {
  return ZOOM_OFFSET - (Number(zoom) || 11);
}

/* 카드를 눌렀을 때 들어갈 확대 — 카카오 level 5 에 해당합니다 */
const ZOOM_NEAR = zoomOf(5);          // 14

/* 전체 보기에서 너무 깊게 들어가지 않게 하는 상한.
   장소가 두 곳뿐이고 둘이 붙어 있으면 골목까지 확대돼 버립니다. */
const ZOOM_FIT_MAX = 16;


/* ============================================================
   SDK 불러오기

   키가 없으면 지도를 못 띄우지만, 그렇다고 페이지 전체가 죽으면
   안 됩니다. kakaomap.js 와 같은 규칙입니다 — 실패하면 false 를
   돌려주고 createMap 이 안내판으로 대체합니다.
   ============================================================ */
let sdkPromise = null;

export function loadNaver(keyId) {
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve) => {
    if (naverReady()) return resolve(true);      // 테스트에서 미리 넣어둔 경우
    if (!keyId) {
      console.warn("[지도] 네이버 Client ID 가 없습니다. 지도 없이 동작합니다.");
      return resolve(false);
    }

    const s = document.createElement("script");
    /* ★ 파라미터 이름이 ncpKeyId 입니다.
       옛 문서와 블로그에는 ncpClientId 로 나와 있는데, 지금
       공식 예제가 쓰는 이름은 ncpKeyId 입니다. 틀리면 인증이
       조용히 실패합니다. */
    s.src = "https://oapi.map.naver.com/openapi/v3/maps.js" +
            `?ncpKeyId=${encodeURIComponent(keyId)}&submodules=geocoder`;
    s.async = true;
    s.onload = () => {
      /* 네이버는 카카오의 maps.load(cb) 같은 2단계 초기화가 없습니다.
         스크립트가 로드되면 바로 쓸 수 있습니다. */
      if (naverReady()) return resolve(true);
      console.warn("[지도] SDK 를 불러왔지만 naver.maps 가 없습니다.");
      resolve(false);
    };
    s.onerror = () => {
      // 거의 항상 서비스 URL 등록 누락이거나 Dynamic Map 미선택입니다
      console.warn("[지도] SDK 를 불러오지 못했습니다. 네이버 클라우드 콘솔의 " +
                   "Maps > Application 에서 ① 지금 주소가 서비스 URL 에 " +
                   "등록돼 있는지 ② Dynamic Map 이 선택돼 있는지 확인하세요. " +
                   "(Dynamic Map 이 빠지면 429 Quota Exceed 가 납니다)");
      resolve(false);
    };
    document.head.appendChild(s);
  });

  return sdkPromise;
}

export function naverReady() {
  return !!(window.naver && window.naver.maps && window.naver.maps.Map);
}


/* ============================================================
   지도 없이도 앱이 돌게 하는 대체 구현
   (kakaomap.js 의 stubMap 과 같은 모양 — 호출하는 쪽에
    "지도가 있나?" 분기를 뿌리지 않기 위한 것입니다)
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
    startPick: (cb) => { if (cb) cb(null); },
    cancelPick: noop, showPick: noop, refresh: noop,
  };
}


/* ============================================================
   핀의 크기와 기준점

   ★ 카카오는 기준점을 비율로 받았습니다 (yAnchor: 1 = 아래끝).
     네이버는 픽셀로 받습니다 (anchor: Point(x, y)).
     그래서 핀 크기를 여기 적어둬야 합니다 — style.css 의 값과
     같아야 하므로, 한쪽을 고치면 다른 쪽도 고쳐야 합니다.

   ★ 이름표는 크기에서 뺐습니다.
     이름 길이에 따라 너비가 변해서 픽셀로 적을 수가 없습니다.
     그래서 핀만 기준으로 잡고 이름표는 그 아래에 띄웁니다.
     카카오에서는 이름표까지 포함한 아래끝이 기준이었는데,
     그때는 이름표가 핀을 위로 밀어 올리고 있었습니다.
     뾰족한 끝이 좌표를 가리키는 지금이 더 맞습니다.
   ============================================================ */
const PIN = {
  lodging: { w: 28, h: 28, bottom: true },
  food:    { w: 20, h: 20, bottom: true },
  cafe:    { w: 20, h: 20, bottom: true },
  spot:    { w: 11, h: 11, bottom: false },   // 작은 점 — 가운데가 기준
  spotbig: { w: 14, h: 14, bottom: false },
  pick:    { w: 26, h: 26, bottom: true },
};


/* ============================================================
   createMap
   opts: { center: [lat,lng], level: 1~14 }   ← 카카오 기준 level 그대로
   ============================================================ */
export function createMap(elId, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) throw new Error(`지도를 넣을 요소가 없습니다: #${elId}`);
  if (!naverReady()) {
    /* 왜 못 띄웠는지를 나눠서 말합니다 — 고칠 곳이 다릅니다 */
    return stubMap(elId, opts.noKey
      ? "네이버 지도 Client ID 를 아직 넣지 않았어요. " +
        "config.js 의 NAVER_KEY_ID 에 넣어주세요."
      : "네이버 지도를 불러오지 못했어요. 네이버 클라우드 콘솔의 " +
        "Maps → Application 에서 ① 지금 주소가 서비스 URL 에 등록돼 있는지 " +
        "② Dynamic Map 이 체크돼 있는지 확인해주세요.");
  }

  const N = window.naver.maps;
  const center = opts.center || [37.5665, 126.9780];
  const ll = (lat, lng) => new N.LatLng(lat, lng);

  el.classList.remove("map-off");
  el.innerHTML = "";

  const map = new N.Map(el, {
    center: ll(center[0], center[1]),
    zoom: zoomOf(opts.level || 8),
    /* 모바일에서 페이지 스크롤을 가로채지 않도록 꺼두고,
       한 번 누르면 켭니다 (카카오 setZoomable(false) 와 같은 뜻) */
    scrollWheel: false,
    pinchZoom: false,
    /* 우리 화면이 좁아서 기본 컨트롤이 지도를 많이 먹습니다.
       저작권 표시(mapDataControl)와 로고는 끄면 안 됩니다 — 약관입니다. */
    zoomControl: false,
    mapTypeControl: false,
    scaleControl: false,
  });

  const zoomOn = () => map.setOptions({ scrollWheel: true, pinchZoom: true });
  const zoomOff = () => map.setOptions({ scrollWheel: false, pinchZoom: false });
  N.Event.addListener(map, "click", zoomOn);
  el.addEventListener("mouseleave", zoomOff);

  /* ---------- 상태 ---------- */
  const markers = {};        // id -> { mk, pin, no, lat, lng, kind }
  let lodgingMks = [];       // filter() 로 켜고 끄기 위해 따로 들고 있습니다
  let spotMks = [];
  let bounds = null;         // 숙소 전체 범위
  let pointBounds = null;    // 맛집 전체 범위

  /* 사용자가 한 곳을 골라 들여다보는 중인가.
     켜져 있으면 refresh() 가 전체 범위를 다시 씌우지 않습니다. */
  let focused = false;
  let picking = null;
  let pickMk = null;
  let visible = { lodging: true, spot: true };

  /* ---------- 말풍선 ----------
     네이버 InfoWindow 는 Marker 든 좌표든 받습니다. 카카오에서는
     Marker 를 요구해서 직접 만들어야 했는데 여기서는 그대로 씁니다.
     모양은 style.css 의 .map-bubble-in 을 그대로 재사용합니다. */
  const bubble = new N.InfoWindow({
    content: "",
    borderWidth: 0,
    backgroundColor: "transparent",
    disableAnchor: true,
    pixelOffset: new N.Point(0, -6),
  });

  function openBubble(lat, lng, html) {
    bubble.setContent(`<div class="map-bubble"><div class="map-bubble-in">${html}</div></div>`);
    bubble.open(map, ll(lat, lng));
  }
  function closeBubble() {
    if (bubble.getMap()) bubble.close();
  }

  /* ---------- 핀 만들기 ----------
     ★ 카카오와 달리 마커에 click 이벤트가 있어서, 내용을 DOM 으로
       만들어 listener 를 달 필요가 없습니다. 게다가 지도 click 은
       "오버레이를 클릭했을 때는 발생하지 않는다"고 문서에 적혀
       있어서, stopPropagation 으로 번짐을 막을 일도 없습니다. */
  function addPin(key, spec, lat, lng, zIndex, onClick) {
    const p = PIN[spec] || PIN.spot;
    const mk = new N.Marker({
      position: ll(lat, lng),
      map: null,                 // 보일지 말지는 부르는 쪽이 정합니다
      zIndex,
      clickable: !!onClick,
      icon: {
        content: pinHtml(key),
        size: new N.Size(p.w, p.h),
        /* 뾰족한 끝이 좌표를 가리키게 — 아래끝 가운데.
           작은 점은 가운데가 기준입니다. */
        anchor: new N.Point(p.w / 2, p.bottom ? p.h : p.h / 2),
      },
    });
    if (onClick) N.Event.addListener(mk, "click", onClick);
    return mk;
  }

  /* 핀 안쪽 HTML — style.css 의 .pin-* 를 그대로 씁니다.
     이름표는 .pin-nv-label 로 핀 아래에 띄웁니다 (크기 밖으로 나갑니다). */
  function pinHtml(inner) { return `<div class="pin-nv">${inner}</div>`; }

  function lodgingHtml(no, selected) {
    return `<div class="pin-lodging${selected ? " sel" : ""}"><span>${no}</span></div>`;
  }
  function foodHtml(cat, name) {
    const cls = cat === "cafe" ? "pin-food cafe" : cat === "spot" ? "pin-spot big" : "pin-food";
    return `<div class="${cls}"></div><span class="pin-label pin-nv-label">${esc(name)}</span>`;
  }
  function spotHtml(name) {
    return `<div class="pin-spot"></div><span class="pin-label sm pin-nv-label">${esc(name)}</span>`;
  }

  function clearMks(arr) { arr.forEach((m) => m.setMap(null)); arr.length = 0; }

  /* 마커의 HTML 안쪽 요소 — .sel 를 토글할 대상입니다.
     네이버는 아이콘을 다시 그릴 때 DOM 을 갈아치울 수 있으므로,
     들고 있던 참조가 아니라 그때그때 찾습니다. */
  function pinNode(mk) {
    const icon = mk.getIcon();
    const host = icon && icon.content;
    if (host && host.nodeType === 1) return host.firstElementChild;
    // content 를 문자열로 준 경우 — 지도에 그려진 요소를 찾습니다
    const drawn = mk.getElement ? mk.getElement() : null;
    const wrap = drawn && drawn.querySelector(".pin-nv");
    return wrap ? wrap.firstElementChild : null;
  }

  /* ---------- 지도 클릭 = 위치 찍기 ---------- */
  N.Event.addListener(map, "click", (e) => {
    if (!picking) { closeBubble(); return; }
    const lat = +e.coord.lat().toFixed(6);
    const lng = +e.coord.lng().toFixed(6);
    api.showPick(lat, lng);
    const cb = picking;
    picking = null;
    el.classList.remove("picking");
    cb({ lat, lng });
  });

  /* ============================================================
     바깥에 보이는 부분 — kakaomap.js 와 같은 모양
     ============================================================ */
  const api = {
    map,
    ok: true,
    container: () => el,

    /* 숙소 핀 (번호 달린 핀) */
    setLodgings(list, onPick) {
      clearMks(lodgingMks);
      Object.keys(markers).forEach((k) => {
        if (markers[k].kind === "lodging") delete markers[k];
      });

      const pts = [];
      (list || []).forEach((d, i) => {
        if (d.lat == null || d.lng == null) return;
        const no = i + 1;
        const mk = addPin(lodgingHtml(no, false), "lodging", d.lat, d.lng, 3, () => {
          openBubble(d.lat, d.lng,
            `<strong>${esc(d.name)}</strong>` +
            (d.address ? `<br><span class="sub">${esc(d.address)}</span>` : "") +
            (d.approx ? `<br><span class="sub">※ 대략 위치</span>` : ""));
          if (onPick) onPick(d.id);
        });
        if (visible.lodging) mk.setMap(map);
        lodgingMks.push(mk);
        markers[d.id] = { mk, no, lat: d.lat, lng: d.lng, kind: "lodging" };
        pts.push({ lat: d.lat, lng: d.lng });
      });

      bounds = bboxOf(pts, 0.02);
      return pts.length;
    },

    /* 관광지 핀 (작은 회색 점) — 숙소 탭의 배경 역할 */
    setSpots(list) {
      clearMks(spotMks);
      (list || []).forEach((s) => {
        if (s.lat == null || s.lng == null) return;
        const mk = addPin(spotHtml(s.name), "spot", s.lat, s.lng, 1, () => {
          openBubble(s.lat, s.lng, `<strong>${esc(s.name)}</strong>` +
            (s.tag ? `<br><span class="sub">${esc(s.tag)}</span>` : ""));
        });
        if (visible.spot) mk.setMap(map);
        spotMks.push(mk);
      });
    },

    /* 맛집 핀 — 이 탭에서는 주인공이라 또렷하게

       opts.keepView: 지금 보고 있는 화면을 건드리지 않습니다.
       ★ 왜 필요한가: 이 함수는 새로고침마다 다시 불립니다. 끝에서
         늘 fitPoints() 를 했더니, 사용자가 맛집 카드를 눌러 확대해
         놓아도 몇 초 뒤 폴링이 돌면 전체 보기로 튕겨 나갔습니다. */
    setPoints(list, opts = {}) {
      clearMks(spotMks);
      Object.keys(markers).forEach((k) => {
        if (markers[k].kind !== "lodging") delete markers[k];
      });

      const pts = [];
      (list || []).forEach((s) => {
        if (s.lat == null || s.lng == null) return;

        /* ★ 우리가 깔아준 지역 관광지는 조용하게 그립니다.
           주인공은 "친구들이 모은 곳"이고 관광지는 배경입니다. */
        const quiet = !!s.seeded;
        const kind = s.kind || s.cat;
        const mk = addPin(
          quiet ? spotHtml(s.name) : foodHtml(kind, s.name),
          quiet ? "spotbig" : (kind === "spot" ? "spotbig" : "food"),
          s.lat, s.lng, quiet ? 1 : 3,
          () => {
            openBubble(s.lat, s.lng,
              `<strong>${esc(s.name)}</strong>` +
              (s.note ? `<br><span class="sub">${esc(s.note)}</span>` : "") +
              (s.approx ? `<br><span class="sub">※ 대략 위치</span>` : ""));
          });
        mk.setMap(map);
        spotMks.push(mk);
        markers[s.id] = { mk, no: 0, lat: s.lat, lng: s.lng, kind };

        /* ★ 지도 범위는 직접 추가한 곳에만 맞춥니다.
           관광지까지 넣으면 지역 전체로 확 줄어듭니다. */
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
        /* 아이콘 HTML 을 다시 넣어 강조를 바꿉니다.
           네이버 마커는 setIcon 으로 모양을 갈아끼웁니다. */
        const icon = m.mk.getIcon();
        m.mk.setIcon({
          ...icon,
          content: pinHtml(lodgingHtml(m.no, mid === id)),
        });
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
      lodgingMks.forEach((m) => m.setMap(visible.lodging ? map : null));
      spotMks.forEach((m) => m.setMap(visible.spot ? map : null));
    },

    /* 지금 확대 단계 — 카카오 level 로 돌려줍니다.
       ★ 바깥(테스트와 room.js)은 전부 카카오 기준으로 말합니다.
         여기서 환산해 주지 않으면 "확대가 유지되는가" 검사가
         지도마다 다른 숫자를 보게 됩니다. */
    level() { return levelOf(map.getZoom()); },

    fit() { focused = false; setBounds(bounds); },
    fitPoints() { focused = false; setBounds(pointBounds); },

    clearSelect() {
      focused = false;
      Object.entries(markers).forEach(([mid, m]) => {
        if (m.kind !== "lodging") return;
        const icon = m.mk.getIcon();
        m.mk.setIcon({ ...icon, content: pinHtml(lodgingHtml(m.no, false)) });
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
      if (pickMk) { pickMk.setMap(null); pickMk = null; }
    },

    showPick(lat, lng) {
      if (pickMk) pickMk.setMap(null);
      /* clickable:false — 지도 클릭을 삼켜서 찍기 모드를 깨뜨리지 않게 */
      pickMk = addPin('<div class="pin-pick"></div>', "pick", lat, lng, 9, null);
      pickMk.setMap(map);
      map.panTo(ll(lat, lng));
    },

    /* 숨어 있던 탭이 보일 때 반드시 불러야 지도가 제대로 그려집니다
       (카카오 relayout, Leaflet invalidateSize 와 같은 역할) */
    refresh() {
      setTimeout(() => {
        map.refresh(true);     // true = 효과 없이 바로

        /* ★ 한 곳을 골라 들여다보고 있으면 범위를 다시 씌우지 않습니다.
           카드를 눌러 확대해 둔 사람이 다른 탭에 갔다 오면 지도가
           처음으로 돌아가 있었습니다. 보던 데를 그대로 둡니다. */
        if (focused) return;
        if (bounds || pointBounds) setBounds(bounds || pointBounds);
      }, 60);
    },
  };

  /* ★ 중심과 확대를 한 번에 옮깁니다.

     카카오에서는 이게 함정이었습니다.

         map.panTo(목적지);
         if (map.getLevel() > 5) map.setLevel(5, { animate: true });

     panTo 는 "옮겨 가는" 동작이라, 끝나기 전에 setLevel 이 들어오면
     이동이 중간에서 끊기고 가다 만 자리가 확대됐습니다. 멀리 떨어진
     카드를 처음 누를 때만 나타나서 찾기도 어려웠습니다.

     네이버에는 morph 가 있습니다 — 중심과 확대를 한 호출로 옮기므로
     끊길 틈이 없습니다. 애초에 이 버그가 생기지 않는 구조입니다. */
  function flyTo(lat, lng) {
    const want = Math.max(map.getZoom(), ZOOM_NEAR);
    map.morph(ll(lat, lng), want);
  }

  function setBounds(bb) {
    if (!bb) return;
    const [[swLat, swLng], [neLat, neLng]] = bb;
    const b = new N.LatLngBounds(ll(swLat, swLng), ll(neLat, neLng));
    /* ★ 여백 값이 절반으로 들어갑니다.
       문서: "left 값이 10이면 왼쪽 여백이 5px 증가합니다"
       카카오에서 쓰던 40px 과 같게 하려면 80 을 넣어야 합니다.

       maxZoom: 장소가 두 곳뿐이고 둘이 붙어 있으면 골목까지
       확대돼 버리는 것을 막습니다. */
    map.fitBounds(b, {
      top: 80, right: 80, bottom: 80, left: 80,
      maxZoom: ZOOM_FIT_MAX,
    });
  }

  return api;
}
