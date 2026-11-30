/* ============================================================
   네이버 지도 SDK 흉내내기 — 테스트용

   kakao-stub.js 와 같은 규율을 지킵니다. 가짜가 진짜보다 친절하면
   검사가 헛돌기 때문입니다 — 지난번에 바로 그걸로 당했습니다.
   panTo 를 "순간이동"으로 만들어 뒀더니, 이동을 끊어먹는 진짜
   버그를 검사가 통째로 못 봤습니다.

   그래서 이 가짜도 다음을 지킵니다.
     · panTo 는 한 박자 뒤에 도착합니다 (끊길 수 있습니다)
     · setZoom 은 가는 중인 이동을 끊습니다
     · morph 는 중심과 확대를 한 번에 바꿉니다 (끊길 틈이 없음)
     · fitBounds 는 확대를 실제로 풀어버립니다
   세 번째가 네이버를 쓰는 이유이고, 두 번째가 있어야 세 번째가
   진짜로 다른 일을 한다는 걸 검사가 구분할 수 있습니다.

   ★ 이 가짜는 마커 내용을 실제로 DOM 에 붙입니다.
     그래야 "핀이 그려졌나 / 번호가 맞나 / 강조가 걸렸나" 를
     진짜 화면처럼 확인할 수 있습니다.
   ============================================================ */
(function () {
  const listeners = new WeakMap();

  function on(target, type, fn) {
    const arr = listeners.get(target) || [];
    arr.push({ type, fn });
    listeners.set(target, arr);
  }
  function fire(target, type, ev) {
    (listeners.get(target) || []).filter((l) => l.type === type)
      .forEach((l) => l.fn(ev));
  }

  /* ★ 네이버는 lat() / lng() 입니다. 카카오는 getLat() / getLng().
     헷갈리면 조용히 undefined 가 되므로 메서드 이름을 정확히 맞춥니다. */
  function LatLng(lat, lng) { this._lat = lat; this._lng = lng; }
  LatLng.prototype.lat = function () { return this._lat; };
  LatLng.prototype.lng = function () { return this._lng; };
  LatLng.prototype.toString = function () { return `(${this._lat}, ${this._lng})`; };

  function LatLngBounds(sw, ne) { this._sw = sw; this._ne = ne; }
  LatLngBounds.prototype.getSW = function () { return this._sw; };
  LatLngBounds.prototype.getNE = function () { return this._ne; };
  LatLngBounds.prototype.extend = function (ll) {
    if (!this._sw) { this._sw = ll; this._ne = ll; return this; }
    this._sw = new LatLng(Math.min(this._sw.lat(), ll.lat()), Math.min(this._sw.lng(), ll.lng()));
    this._ne = new LatLng(Math.max(this._ne.lat(), ll.lat()), Math.max(this._ne.lng(), ll.lng()));
    return this;
  };
  LatLngBounds.bounds = function (a, b) { return new LatLngBounds(a, b); };

  function Point(x, y) { this.x = x; this.y = y; }
  function Size(w, h) { this.width = w; this.height = h; }

  function NMap(el, opts) {
    if (typeof el === "string") el = document.getElementById(el);
    opts = opts || {};
    this._el = el;
    this._center = opts.center;
    this._zoom = opts.zoom || 11;
    this._opts = {
      scrollWheel: opts.scrollWheel !== false,
      pinchZoom: opts.pinchZoom !== false,
    };
    this._refreshes = 0;
    this._bounds = null;
    this._panTarget = null;
    this._panTimer = null;

    // 마커가 붙을 층
    this._layer = document.createElement("div");
    this._layer.className = "stub-layer";
    el.appendChild(this._layer);

    window.__nmaps = window.__nmaps || {};
    if (el && el.id) window.__nmaps[el.id] = this;

    /* 테스트가 지도 클릭을 흉내 낼 수 있게.
       ★ 네이버 문서: 지도 click 은 "오버레이를 클릭했을 때는
         발생하지 않습니다". 그 성질을 그대로 흉내 냅니다 —
         안 그러면 "핀을 눌렀는데 찍기 모드가 발동"하는 종류의
         버그를 검사가 못 봅니다. */
    el.addEventListener("click", (e) => {
      if (e.__stubPin) return;
      const ll = e.__stubLatLng || new LatLng(37.5, 127.0);
      fire(this, "click", { coord: ll });
    });
  }

  NMap.prototype.getZoom = function () { return this._zoom; };
  NMap.prototype.getCenter = function () { return this._center; };
  NMap.prototype.getElement = function () { return this._el; };
  NMap.prototype.getOptions = function (k) { return k ? this._opts[k] : this._opts; };
  NMap.prototype.setOptions = function (o, v) {
    if (typeof o === "string") this._opts[o] = v;
    else Object.assign(this._opts, o || {});
  };

  NMap.prototype._cancelPan = function () {
    if (this._panTimer) clearTimeout(this._panTimer);
    this._panTimer = null;
    this._panTarget = null;
  };

  /* ★ panTo 는 순간이동이 아닙니다 — 한 박자 뒤에 도착합니다 */
  NMap.prototype.panTo = function (ll) {
    const self = this;
    this._panTarget = ll;
    if (this._panTimer) clearTimeout(this._panTimer);
    this._panTimer = setTimeout(function () {
      if (self._panTarget) { self._center = self._panTarget; self._panTarget = null; }
      self._panTimer = null;
    }, 0);
  };

  /* ★ 가는 중에 확대하면 이동이 끊깁니다 (카카오 setLevel 과 같은 함정) */
  NMap.prototype.setZoom = function (z) {
    this._cancelPan();
    this._zoom = z;
  };

  NMap.prototype.setCenter = function (ll) {
    this._cancelPan();
    this._center = ll;
  };

  /* ★ 네이버를 쓰는 이유 — 중심과 확대를 한 번에 옮기므로
     끊길 틈이 없습니다. 가는 중이던 이동은 버립니다. */
  NMap.prototype.morph = function (ll, zoom) {
    this._cancelPan();
    this._center = ll;
    if (zoom != null) this._zoom = zoom;
  };

  /* ★ fitBounds 는 "이 범위가 다 보이게" 이므로 확대가 풀립니다.
     _bounds 만 적고 _zoom 을 그대로 두면 "카드를 눌러 확대한 것이
     유지되는가" 같은 검사가 되돌려놓고도 통과해버립니다. */
  NMap.prototype.fitBounds = function (b, opt) {
    this._cancelPan();
    this._bounds = b;
    this._fitOpt = opt || null;
    this._zoom = 11;                       // 카카오 level 8 에 해당
    if (b && b.getSW && b.getNE) {
      const sw = b.getSW(), ne = b.getNE();
      this._center = new LatLng((sw.lat() + ne.lat()) / 2, (sw.lng() + ne.lng()) / 2);
    }
  };

  NMap.prototype.refresh = function () { this._refreshes++; };
  NMap.prototype.autoResize = function () { this._refreshes++; };
  NMap.prototype.destroy = function () {};
  NMap.prototype.getPanes = function () {
    return { floatPane: this._layer, overlayLayer: this._layer };
  };

  /* 테스트가 "지도가 어디를 보고 있나"를 잴 수 있게 꺼내 둡니다.
     실제 SDK 에는 없는, 이 스텁만의 통로입니다. */
  NMap.prototype.__center = function () {
    return this._center ? [this._center.lat(), this._center.lng()] : null;
  };

  function Marker(opts) {
    opts = opts || {};
    this._pos = opts.position;
    this._icon = opts.icon || null;
    this._z = opts.zIndex || 0;
    this._clickable = opts.clickable !== false;
    this._visible = opts.visible !== false;
    this._map = null;
    this._node = null;
    if (opts.map) this.setMap(opts.map);
  }
  Marker.prototype.getPosition = function () { return this._pos; };
  Marker.prototype.getIcon = function () { return this._icon; };
  Marker.prototype.getMap = function () { return this._map; };
  Marker.prototype.getClickable = function () { return this._clickable; };
  Marker.prototype.setClickable = function (v) { this._clickable = !!v; };
  Marker.prototype.setZIndex = function (v) { this._z = v; };
  Marker.prototype.setPosition = function (ll) {
    this._pos = ll;
    if (this._node) {
      this._node.dataset.lat = ll.lat();
      this._node.dataset.lng = ll.lng();
    }
  };
  Marker.prototype.setIcon = function (icon) {
    this._icon = icon;
    this._paint();
  };
  Marker.prototype.getElement = function () { return this._node; };
  Marker.prototype._paint = function () {
    if (!this._node) return;
    this._node.innerHTML = "";
    const c = this._icon && this._icon.content;
    if (typeof c === "string") this._node.innerHTML = c;
    else if (c) this._node.appendChild(c);
  };
  Marker.prototype.setMap = function (map) {
    if (!map) {
      if (this._node && this._node.parentNode) this._node.parentNode.removeChild(this._node);
      this._node = null; this._map = null;
      return;
    }
    /* ★ 이미 이 지도에 붙어 있으면 아무것도 하지 않습니다.

       진짜 SDK 는 같은 지도에 다시 붙여도 마커가 하나입니다.
       처음에는 여기서 holder 를 매번 새로 만들어 붙였는데,
       filter("all") 처럼 "이미 보이는 걸 다시 보이게" 하는
       호출에서 핀이 두 배로 늘었습니다. 가짜가 진짜에 없는
       버그를 만들어내면, 그걸 피하려고 멀쩡한 코드를 고치게
       됩니다 — 가짜가 친절한 것만큼 해롭습니다. */
    if (this._map === map && this._node) return;
    this._map = map;
    const holder = document.createElement("div");
    holder.className = "stub-ov";
    holder.dataset.lat = this._pos ? this._pos.lat() : "";
    holder.dataset.lng = this._pos ? this._pos.lng() : "";
    /* 핀 클릭이 지도 클릭으로 번지지 않게 — 진짜 네이버도 그렇습니다 */
    holder.addEventListener("click", (e) => {
      e.__stubPin = true;
      if (this._clickable) fire(this, "click", { coord: this._pos });
    }, true);
    map._layer.appendChild(holder);
    this._node = holder;
    this._paint();
  };

  function InfoWindow(opts) {
    opts = opts || {};
    this._content = opts.content || "";
    this._map = null;
    this._node = null;
    this._pos = null;
  }
  InfoWindow.prototype.getMap = function () { return this._map; };
  InfoWindow.prototype.getPosition = function () { return this._pos; };
  InfoWindow.prototype.setContent = function (c) {
    this._content = c;
    if (this._node) this._node.innerHTML = typeof c === "string" ? c : "";
  };
  InfoWindow.prototype.getContent = function () { return this._content; };
  InfoWindow.prototype.open = function (map, anchor) {
    this._map = map;
    this._pos = anchor && anchor.lat ? anchor
              : (anchor && anchor.getPosition ? anchor.getPosition() : null);
    if (!this._node) {
      this._node = document.createElement("div");
      this._node.className = "stub-iw";
      map._layer.appendChild(this._node);
    }
    this._node.innerHTML = typeof this._content === "string" ? this._content : "";
  };
  InfoWindow.prototype.close = function () {
    this._map = null;
    if (this._node && this._node.parentNode) this._node.parentNode.removeChild(this._node);
    this._node = null;
  };

  /* ---------- 주소 → 좌표 ----------
     네이버 지도 SDK 에 있는 건 이것뿐입니다. 상호명 검색은 없습니다
     (Service 에 geocode / reverseGeocode 뿐 — 공식 문서 확인).
     그래서 이 가짜도 그것만 흉내 냅니다. 없는 기능을 가짜에만
     넣어두면, 진짜로 바꿨을 때 그 자리에서 터집니다. */
  const Service = {
    Status: { OK: "OK", ERROR: "ERROR" },
    geocode(opts, cb) {
      const all = (window.__stubNaver && window.__stubNaver.geocode) || {};
      const hit = all[opts && opts.query] || [];
      setTimeout(() => cb(hit.length ? "OK" : "ERROR", {
        v2: { addresses: hit, meta: { totalCount: hit.length } },
      }), 0);
    },
    reverseGeocode(opts, cb) {
      setTimeout(() => cb("ERROR", { v2: { results: [] } }), 0);
    },
  };

  window.naver = {
    maps: {
      Map: NMap,
      LatLng,
      LatLngBounds,
      Point,
      Size,
      Marker,
      InfoWindow,
      Service,
      Position: { BOTTOM_CENTER: "BOTTOM_CENTER", CENTER: "CENTER" },
      Event: {
        addListener: on,
        addDOMListener: (el, type, fn) => el.addEventListener(type, fn),
        removeListener() {},
        clearListeners(t) { listeners.delete(t); },
        trigger: fire,
        once: on,
        hasListener: (t, type) =>
          (listeners.get(t) || []).some((l) => l.type === type),
      },
      __stub: true,
    },
  };
})();
