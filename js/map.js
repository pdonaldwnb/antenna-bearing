// A simple map: both points and the straight line between them, drawn over
// map tiles fetched live (so it needs signal). No third-party library.

export const TILE = 256;
export const MAX_ZOOM = 19;
const MARGIN = 48;

export const SOURCES = {
  street: {
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    attrib: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  },
  satellite: {
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
    attrib: "Imagery © Esri, Maxar, Earthstar Geographics",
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
 * corner. Calls onFail() once if most tiles can't load (no signal).
 */
export function drawTiles(layer, style, zoom, left, top, w, h, onFail) {
  const src = SOURCES[style];
  const n = 2 ** zoom;
  let total = 0, failed = 0, told = false;
  const fail = () => { if (!told) { told = true; onFail(); } };
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w) / TILE); tx++) {
      const img = document.createElement("img");
      img.className = "tile";
      img.alt = "";
      img.draggable = false;
      img.style.left = `${tx * TILE - left}px`;
      img.style.top = `${ty * TILE - top}px`;
      img.onerror = () => { img.remove(); if (++failed * 2 >= total) fail(); };
      img.src = src.url(zoom, ((tx % n) + n) % n, ty);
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

function fitZoom(from, to, w, h) {
  for (let z = MAX_ZOOM; z > 0; z--) {
    const a = project(from.lat, from.lon, z), b = project(to.lat, to.lon, z);
    if (Math.abs(a.x - b.x) + 2 * MARGIN <= w && Math.abs(a.y - b.y) + 2 * MARGIN <= h) return z;
  }
  return 1;
}

let state = null;

/**
 * Draw (or redraw) the map in `container`. style: "satellite" | "street".
 * overlay(container, view), if given, adds extra marks under the two points;
 * view has toXY(lat, lon) and the visible bounds {north, south, east, west}.
 */
export function renderMap(container, from, to, style = "satellite", overlay = null) {
  // Draw across the 180° line the short way.
  let toLon = to.lon;
  if (toLon - from.lon > 180) toLon -= 360;
  if (toLon - from.lon < -180) toLon += 360;
  const target = { lat: to.lat, lon: toLon };

  const w = container.clientWidth, h = container.clientHeight;
  const same = state && state.container === container &&
    state.from.lat === from.lat && state.from.lon === from.lon &&
    state.to.lat === target.lat && state.to.lon === target.lon;
  const zoom = same ? state.zoom : fitZoom(from, target, w, h);
  state = { container, from, to: target, style, zoom, overlay };
  draw();
}

/** Draw the current map again, for example after the overlay's data has loaded. */
export function redrawMap() {
  if (state) draw();
}

function draw() {
  const { container, from, to, style, zoom } = state;
  const w = container.clientWidth, h = container.clientHeight;
  const src = SOURCES[style];
  const a = project(from.lat, from.lon, zoom), b = project(to.lat, to.lon, zoom);
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const left = cx - w / 2, top = cy - h / 2;

  container.replaceChildren();
  drawTiles(container, style, zoom, left, top, w, h,
    () => container.appendChild(offlineNotice("Map needs signal. The bearings above still work.")));

  if (state.overlay) {
    const nw = unproject(left, top, zoom), se = unproject(left + w, top + h, zoom);
    state.overlay(container, {
      toXY: (lat, lon) => { const p = project(lat, lon, zoom); return { x: p.x - left, y: p.y - top }; },
      bounds: { north: nw.lat, south: se.lat, west: nw.lon, east: se.lon },
      width: w, height: h,
    });
  }

  const ax = a.x - left, ay = a.y - top, bx = b.x - left, by = b.y - top;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML = `
    <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#e5383b" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${ax}" cy="${ay}" r="9" fill="#0a58ca" stroke="#fff" stroke-width="3"/>
    <circle cx="${bx}" cy="${by}" r="9" fill="#e5383b" stroke="#fff" stroke-width="3"/>
    ${label(ax, ay, "You")}
    ${label(bx, by, "Far end")}`;
  container.appendChild(svg);

  const zoomBox = document.createElement("div");
  zoomBox.className = "zoom";
  for (const [text, d] of [["+", 1], ["−", -1]]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = text;
    btn.setAttribute("aria-label", d > 0 ? "Zoom in" : "Zoom out");
    btn.onclick = () => { state.zoom = Math.max(1, Math.min(MAX_ZOOM, state.zoom + d)); draw(); };
    zoomBox.appendChild(btn);
  }
  container.appendChild(zoomBox);

  const at = document.createElement("div");
  at.className = "attrib";
  at.innerHTML = src.attrib;
  container.appendChild(at);
}

function label(x, y, text) {
  return `<text x="${x + 14}" y="${y + 5}" font-size="14" font-weight="700" fill="#fff"
    stroke="#000" stroke-width="3" paint-order="stroke">${text}</text>`;
}
