// A simple map: both points and the straight line between them, drawn over
// map tiles fetched live (so it needs signal). No third-party library.

export const TILE = 256;
export const MAX_ZOOM = 21;   // past each source's own detail the last tiles are enlarged
const FIT_MAX_ZOOM = 19;      // an automatic fit never goes closer than this
const MARGIN = 48;

export const SOURCES = {
  street: {
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    attrib: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxNative: 19,
  },
  satellite: {
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
    attrib: "Imagery © Esri, Maxar, Earthstar Geographics",
    maxNative: 19,
  },
};

/** Latitude/longitude to world pixel position at zoom z (Web Mercator). */
export function project(lat, lon, z) {
  const scale = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale,
  };
}

/** World pixel position at zoom z back to latitude/longitude. */
export function unproject(x, y, z) {
  const scale = TILE * 2 ** z;
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI * (1 - (2 * y) / scale);
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI;
  return { lat, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

/**
 * Lay map tiles into `layer` so that world pixel (left, top) is at its top-left
 * corner. Past the source's own detail (maxNative) the closest tiles are
 * enlarged. Calls onFail() once if most tiles can't load (no signal).
 */
export function drawTiles(layer, style, zoom, left, top, w, h, onFail) {
  const src = SOURCES[style];
  const nz = Math.min(zoom, src.maxNative);
  const size = TILE * 2 ** (zoom - nz);     // on-screen size of one tile
  const n = 2 ** nz;
  let total = 0, failed = 0, told = false;
  const fail = () => { if (!told) { told = true; onFail(); } };
  for (let ty = Math.floor(top / size); ty <= Math.floor((top + h) / size); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / size); tx <= Math.floor((left + w) / size); tx++) {
      const img = document.createElement("img");
      img.className = "tile";
      img.alt = "";
      img.draggable = false;
      img.style.left = `${tx * size - left}px`;
      img.style.top = `${ty * size - top}px`;
      img.style.width = img.style.height = `${size}px`;
      img.onerror = () => { img.remove(); if (++failed * 2 >= total) fail(); };
      img.src = src.url(nz, ((tx % n) + n) % n, ty);
      layer.appendChild(img);
      total++;
    }
  }
  if (!navigator.onLine) fail();
}

export function offlineNotice(text) {
  const o = document.createElement("div");
  o.className = "offline";
  o.textContent = text;
  return o;
}

/** Closest zoom (up to FIT_MAX_ZOOM) that shows both points in a w × h box. */
export function fitZoom(from, to, w, h) {
  for (let z = FIT_MAX_ZOOM; z > 0; z--) {
    const a = project(from.lat, from.lon, z), b = project(to.lat, to.lon, z);
    if (Math.abs(a.x - b.x) + 2 * MARGIN <= w && Math.abs(a.y - b.y) + 2 * MARGIN <= h) return z;
  }
  return 1;
}

// The one results map. The view (zoom and centre) is kept between redraws,
// so GPS updates don't undo panning or zooming. It is fitted to both points
// only when first drawn, when the far end changes, or when Fit is tapped.
let state = null;   // {container, from, to, style, overlay, onFarEnd, zoom, cx, cy}  cx, cy: world px of the centre
const HOLD_MS = 450;          // press this long on the Far end pin to pick it up
const HOLD_RADIUS = 30;       // px around the pin that count as pressing it
let pinMoving = false;        // the Far end pin is being dragged: hold off redraws

/**
 * Draw (or redraw) the map in `container`. style: "satellite" | "street".
 * overlay(layer, view), if given, adds extra marks under the two points;
 * view has toXY(lat, lon), the visible bounds {north, south, east, west},
 * width, height, and `controls` for anything that must not move with the map.
 * onFarEnd(lat, lon, done), if given, lets you press and hold the Far end pin
 * and drag it: it is called as the pin moves (done = false) and when it is
 * dropped (done = true), and may return a short text to show while dragging.
 */
export function renderMap(container, from, to, style = "satellite", overlay = null, onFarEnd = null) {
  // Draw across the 180° line the short way.
  let toLon = to.lon;
  if (toLon - from.lon > 180) toLon -= 360;
  if (toLon - from.lon < -180) toLon += 360;
  const target = { lat: to.lat, lon: toLon };
  if (pinMoving && state && state.container === container) {
    state.from = from;          // a GPS update mid-drag: drawn when the pin is dropped
    return;
  }

  const refit = !state || state.container !== container || !samePlace(state.to, target);
  const keep = state && !refit ? { zoom: state.zoom, cx: state.cx, cy: state.cy } : null;
  state = { container, from, to: target, style, overlay, onFarEnd, ...keep };
  if (refit) fit();
  setupGestures(container);
  draw();
}

// Within about a metre: rounding the far end to 6 decimals isn't a new far end.
const samePlace = (a, b) => Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;

/** Put the far end somewhere else without changing the view (used by Undo). */
export function moveFarEnd(lat, lon) {
  if (!state) return;
  let l = lon;
  if (l - state.from.lon > 180) l -= 360;
  if (l - state.from.lon < -180) l += 360;
  state.to = { lat, lon: l };
  draw();
}

/** Draw the current map again, for example after the overlay's data has loaded. */
export function redrawMap() {
  if (state) draw();
}

function fit() {
  const { container, from, to } = state;
  const w = container.clientWidth, h = container.clientHeight;
  state.zoom = fitZoom(from, to, w, h);
  const a = project(from.lat, from.lon, state.zoom), b = project(to.lat, to.lon, state.zoom);
  state.cx = (a.x + b.x) / 2;
  state.cy = (a.y + b.y) / 2;
}

/** Zoom by dz steps, keeping the point at screen (px, py) still (default: the middle). */
function zoomBy(dz, px, py) {
  const { container } = state;
  const w = container.clientWidth, h = container.clientHeight;
  const z = Math.max(1, Math.min(MAX_ZOOM, state.zoom + dz));
  if (z === state.zoom) return;
  px ??= w / 2; py ??= h / 2;
  const f = 2 ** (z - state.zoom);
  const wx = state.cx - w / 2 + px, wy = state.cy - h / 2 + py;   // world point under the finger
  state.cx = wx * f - (px - w / 2);
  state.cy = wy * f - (py - h / 2);
  state.zoom = z;
  draw();
}

function draw() {
  const { container, from, to, style, zoom, cx, cy } = state;
  const w = container.clientWidth, h = container.clientHeight;
  const src = SOURCES[style];
  const left = cx - w / 2, top = cy - h / 2;
  const a = project(from.lat, from.lon, zoom), b = project(to.lat, to.lon, zoom);

  // Everything that moves with the map goes in `layer`; buttons stay put.
  const layer = document.createElement("div");
  layer.className = "map-layer";
  const controls = document.createElement("div");
  controls.className = "map-controls";
  container.replaceChildren(layer, controls);

  drawTiles(layer, style, zoom, left, top, w, h,
    () => controls.appendChild(offlineNotice("Map needs signal. The bearings above still work.")));

  if (state.overlay) {
    const nw = unproject(left, top, zoom), se = unproject(left + w, top + h, zoom);
    state.overlay(layer, {
      toXY: (lat, lon) => { const p = project(lat, lon, zoom); return { x: p.x - left, y: p.y - top }; },
      bounds: { north: nw.lat, south: se.lat, west: nw.lon, east: se.lon },
      width: w, height: h, controls,
    });
  }

  const ax = a.x - left, ay = a.y - top, bx = b.x - left, by = b.y - top;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML = `
    <circle class="ghost" r="8" fill="rgba(229,56,59,.25)" stroke="#fff" stroke-width="2" stroke-dasharray="3 3" display="none"/>
    <line class="ln" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <line class="ln" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#e5383b" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${ax}" cy="${ay}" r="9" fill="#0a58ca" stroke="#fff" stroke-width="3"/>
    <circle class="ring" cx="${bx}" cy="${by}" r="24" fill="rgba(229,56,59,.25)" display="none"/>
    <circle class="far" cx="${bx}" cy="${by}" r="9" fill="#e5383b" stroke="#fff" stroke-width="3"/>
    ${label(ax, ay, "You")}
    ${label(bx, by, "Far end", "far-l")}`;
  layer.appendChild(svg);

  const zoomBox = document.createElement("div");
  zoomBox.className = "zoom";
  for (const [text, d, name] of [["+", 1, "Zoom in"], ["−", -1, "Zoom out"]]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = text;
    btn.setAttribute("aria-label", name);
    btn.disabled = d > 0 ? zoom >= MAX_ZOOM : zoom <= 1;
    btn.onclick = () => zoomBy(d);
    zoomBox.appendChild(btn);
  }
  const fitBtn = document.createElement("button");
  fitBtn.type = "button";
  fitBtn.className = "fit";
  fitBtn.textContent = "Fit";
  fitBtn.setAttribute("aria-label", "Show both points");
  fitBtn.onclick = () => { fit(); draw(); };
  zoomBox.appendChild(fitBtn);
  controls.appendChild(zoomBox);

  const at = document.createElement("div");
  at.className = "attrib";
  at.innerHTML = src.attrib;
  controls.appendChild(at);
}

function label(x, y, text, cls = "") {
  return `<text class="${cls}" x="${x + 14}" y="${y + 5}" font-size="14" font-weight="700" fill="#fff"
    stroke="#000" stroke-width="3" paint-order="stroke">${text}</text>`;
}

// ---- Dragging, pinching, double-tap and wheel zoom ----
// Pointer events cover touch, pen and mouse. During a gesture only the map
// layer is moved or scaled; the map is drawn properly when the gesture ends.

const wired = new WeakSet();

function setupGestures(container) {
  if (wired.has(container)) return;
  wired.add(container);

  const pointers = new Map();
  let drag = null;    // {x, y, dx, dy}
  let pinch = null;   // {d0, s, mx, my}
  let lastTap = { t: 0, x: 0, y: 0 };
  let lastWheel = 0;
  let hold = null;    // {id, x, y, timer}  waiting to see if a press on the Far end pin is held
  let moving = null;  // {id, offX, offY, lat, lon, frame}  the Far end pin is picked up
  let swallowClick = false;
  const layer = () => container.querySelector(".map-layer");
  const local = (e) => { const r = container.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pair = () => [...pointers.values()];

  container.addEventListener("pointerdown", (e) => {
    if (!state || state.container !== container) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = local(e);
    // The chosen site's own pin sits under the Far end pin, so a press there may still pick it up.
    const nearFar = state.onFarEnd && pointers.size === 0 && !moving &&
      Math.hypot(p.x - farXY().x, p.y - farXY().y) <= HOLD_RADIUS;
    const onWidget = e.target.closest("button, a, .pop");
    if (onWidget && (!nearFar || e.target.closest(".map-controls, .pop"))) return;   // buttons, pins, pop-ups keep their taps
    if (!onWidget) { try { container.setPointerCapture(e.pointerId); } catch { /* keep going without capture */ } }
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      const now = Date.now();
      if (now - lastTap.t < 300 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
        lastTap.t = 0;
        drag = null;
        zoomBy(1, p.x, p.y);                          // double-tap / double-click: closer, here
        return;
      }
      lastTap = { t: now, x: p.x, y: p.y };
      if (nearFar) hold = { id: e.pointerId, x: p.x, y: p.y, timer: setTimeout(() => lift(e.pointerId), HOLD_MS) };
      if (onWidget) return;                           // a press on a pin: only a hold, no map drag
      drag = { x: p.x, y: p.y, dx: 0, dy: 0 };
      container.classList.add("dragging");
    } else if (pointers.size === 2) {
      lastTap.t = 0;                                  // a pinch isn't half of a double-tap
      cancelHold();
      endDrag();
      const [a, b] = pair();
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
  });

  container.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (moving) { if (e.pointerId === moving.id) moveTo(p); return; }
    if (hold && Math.hypot(p.x - hold.x, p.y - hold.y) > 8) cancelHold();   // moved: it's a map drag
    const l = layer();
    if (pinch && pointers.size === 2) {
      const [a, b] = pair();
      pinch.s = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0;
      l.style.transformOrigin = `${pinch.mx}px ${pinch.my}px`;
      l.style.transform = `scale(${pinch.s})`;
    } else if (drag) {
      const p = pointers.get(e.pointerId);
      drag.dx = p.x - drag.x;
      drag.dy = p.y - drag.y;
      l.style.transform = `translate(${drag.dx}px, ${drag.dy}px)`;
    }
  });

  function endDrag() {
    container.classList.remove("dragging");
    if (drag && Math.hypot(drag.dx, drag.dy) > 3) {
      state.cx -= drag.dx;
      state.cy -= drag.dy;
      draw();
    } else if (drag) {
      const l = layer();
      if (l) l.style.transform = "";
    }
    drag = null;
  }

  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    cancelHold();
    if (moving) {
      if (e.pointerId === moving.id) drop();
      return;
    }
    if (pinch) {
      if (pointers.size < 2) {
        const { s, mx, my } = pinch;
        pinch = null;
        pointers.clear();
        const dz = Math.round(Math.log2(s));
        if (dz) zoomBy(dz, mx, my); else draw();
      }
    } else if (pointers.size === 0) {
      endDrag();
    }
  };
  container.addEventListener("pointerup", up);
  container.addEventListener("pointercancel", up);
  // After moving the pin, don't let the release also tap a site pin under it.
  container.addEventListener("click", (e) => {
    if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); }
  }, true);
  // iPhone: no "copy / look up" menu from a long press on the map.
  container.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---- Moving the Far end pin ----
  function farXY() {
    const w = container.clientWidth, h = container.clientHeight;
    const b = project(state.to.lat, state.to.lon, state.zoom);
    return { x: b.x - (state.cx - w / 2), y: b.y - (state.cy - h / 2) };
  }

  function cancelHold() {
    if (hold) { clearTimeout(hold.timer); hold = null; }
  }

  function lift(id) {
    hold = null;
    if (!state || state.container !== container || !pointers.has(id) || pinch) return;
    if (drag) {                                       // the press began a map drag: undo it
      drag = null;
      container.classList.remove("dragging");
      const l = layer();
      if (l) l.style.transform = "";
    }
    const p = pointers.get(id), f = farXY();
    moving = { id, offX: f.x - p.x, offY: f.y - p.y, lat: state.to.lat, lon: state.to.lon, frame: 0 };
    pinMoving = true;
    swallowClick = true;
    container.classList.add("moving-far");
    container.querySelector(".map-layer svg.sectors")?.setAttribute("display", "none");
    const svg = container.querySelector(".map-layer svg:not(.sectors)");
    const ghost = svg.querySelector(".ghost");
    ghost.setAttribute("cx", f.x); ghost.setAttribute("cy", f.y); ghost.removeAttribute("display");
    svg.querySelector(".ring").removeAttribute("display");
    svg.querySelector(".far").setAttribute("r", 13);
    const pill = document.createElement("div");
    pill.className = "drag-pill";
    pill.textContent = "Drag to the right spot · let go to drop";
    container.querySelector(".map-controls").appendChild(pill);
    if (navigator.vibrate) navigator.vibrate(15);
  }

  function moveTo(p) {
    const w = container.clientWidth, h = container.clientHeight;
    const x = p.x + moving.offX, y = p.y + moving.offY;
    const ll = unproject(state.cx - w / 2 + x, state.cy - h / 2 + y, state.zoom);
    moving.lat = ll.lat; moving.lon = ll.lon;
    const svg = container.querySelector(".map-layer svg:not(.sectors)");
    for (const ln of svg.querySelectorAll(".ln")) { ln.setAttribute("x2", x); ln.setAttribute("y2", y); }
    for (const c of svg.querySelectorAll(".far, .ring")) { c.setAttribute("cx", x); c.setAttribute("cy", y); }
    const t = svg.querySelector(".far-l");
    t.setAttribute("x", x + 14); t.setAttribute("y", y + 5);
    // Tell the page about 30 times a second at most.
    if (!moving.frame) {
      moving.frame = setTimeout(() => {
        if (!moving) return;
        moving.frame = 0;
        const text = state.onFarEnd(moving.lat, moving.lon, false);
        const pill = container.querySelector(".drag-pill");
        if (pill && text) pill.textContent = text;
      }, 30);
    }
  }

  function drop() {
    const m = moving;
    moving = null;
    pinMoving = false;
    clearTimeout(m.frame);
    container.classList.remove("moving-far");
    pointers.clear();
    if (!samePlace(m, state.to)) {                    // picked up and put back: nothing changes
      state.to = { lat: m.lat, lon: m.lon };
      state.onFarEnd(m.lat, m.lon, true);
    }
    draw();
  }

  container.addEventListener("wheel", (e) => {
    if (!state || state.container !== container) return;
    e.preventDefault();
    const now = Date.now();
    if (now - lastWheel < 120) return;    // trackpads send many small steps
    lastWheel = now;
    const p = local(e);
    zoomBy(e.deltaY < 0 ? 1 : -1, p.x, p.y);
  }, { passive: false });
}
