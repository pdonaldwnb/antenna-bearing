// "Nearby" ACMA sites: the list (in the To card or full screen, switched by a
// slider), the "Site antennas" card, and site pins on the results map.
// The site files load only when first needed. Nothing is sent anywhere.

import {
  LAYERS, CARRIER_NAMES, loadLayer, nearby, matches, alignment, alignmentText, fmtMHz, quickDistance, loadDetail, bandsFor
} from "./acma.js";
import { fmtDistance, fmtBearing } from "./format.js";
import { MAX_ZOOM, SOURCES, project, drawTiles, offlineNotice, redrawMap } from "./map.js";
import { siteSectors, sectorPolygon, coneRadius } from "./sectors.js";

// Sector colours: the carrier badges' colours, purple for 400–520 MHz.
const SECTOR_COLOURS = { T: "#1565c0", O: "#0b8f6a", V: "#d32f2f", L: "#7b4fc9" };
const SECTOR_NAMES = { T: "Telstra", O: "Optus", V: "Vodafone", L: "400–520 MHz" };
const TICK_PX = 42;          // length of a direction tick for sectors not facing you
const OMNI_PX = 56;          // radius of the dashed ring for antennas with no direction

const PREFS_KEY = "antennaBearing.acma";
const NEARBY_M = 50000;
const PAGE = 25;
const PIN_LIMIT = 300;
const PIN_GAP = 34;          // px: at most one pin per square this size

let prefs = readPrefs();
let hooks = null;           // {getFrom, setTo, getMapStyle}
const data = {};            // layer -> {built, sites} once loaded
let query = "";
let shown = PAGE;
let sheet = null;           // the open full-screen view, if any
let lastCard = null;        // last showSiteCard() arguments
const tried = new Set();    // layers the card has already asked for

function readPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}; } catch { /* start fresh */ }
  return {
    layout: p.layout === "full" ? "full" : "card",
    layer: p.layer === "lmr" ? "lmr" : "cell",
    carrier: ["T", "O", "V"].includes(p.carrier) ? p.carrier : "",
    mapLayers: { cell: !!p.mapLayers?.cell, lmr: !!p.mapLayers?.lmr },
    sectors: p.sectors !== false,           // sector cones on the map (on unless turned off)
    site: p.site && Number.isFinite(p.site.lat) ? p.site : null,
  };
}
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

function el(tag, cls = "", text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function button(cls, text, onClick) {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = onClick;
  return b;
}

function getLayer(layer) {
  return loadLayer(layer).then((d) => {
    const fresh = !data[layer];
    data[layer] = d;
    if (fresh) {
      document.dispatchEvent(new Event("acmaloaded"));
      redrawMap();            // sector cones need the site's records
    }
    return d;
  });
}

/**
 * The ACMA site last chosen from Nearby or a pin, if it is at (lat, lon) and
 * its file has loaded: {name, prec} (prec: ACMA's accuracy in metres, 0 = unknown).
 */
export function chosenSite(lat, lon) {
  const s = prefs.site;
  if (!s || quickDistance(s.lat, s.lon, lat, lon) > 2) return null;
  const rec = data[s.layer]?.sites.find((x) => x.id === s.id);
  return rec ? { name: rec.name, prec: rec.prec } : null;
}

const siteKey = (s) => `${s.layer}:${s.id}`;

// ---------------------------------------------------------------- start

/** Wire up the "Nearby" button. hooks: {getFrom(), setTo(lat, lon), getMapStyle()} */
export function initNearby(h) {
  hooks = h;
  document.getElementById("nearbyBtn").onclick = () => {
    if (prefs.layout === "full") openSheet();
    else togglePanel();
  };
  const sw = document.getElementById("sectorSwitch");
  sw.checked = prefs.sectors;
  sw.onchange = () => {
    prefs.sectors = sw.checked;
    savePrefs();
    showSectorLine();
    redrawMap();
  };
  // Load what a remembered site or map layer needs, quietly.
  if (prefs.site) getLayer(prefs.site.layer).then(() => lastCard && showSiteCard(...lastCard)).catch(() => {});
  for (const l of Object.keys(LAYERS)) if (prefs.mapLayers[l]) getLayer(l).then(redrawMap).catch(() => {});
}

function choose(site) {
  prefs.site = { layer: site.layer, id: site.id, lat: site.lat, lon: site.lon };
  prefs.mapLayers[site.layer] = true;
  savePrefs();
  closeSheet();
  document.getElementById("nearbyPanel").hidden = true;
  document.getElementById("nearbyBtn").classList.remove("on");
  hooks.setTo(site.lat, site.lon);
}

// ---------------------------------------------------------------- the list (shared by both layouts)

function layoutSwitch() {
  const label = el("label", "switch");
  const input = el("input");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = prefs.layout === "full";
  input.onchange = () => {
    prefs.layout = input.checked ? "full" : "card";
    savePrefs();
    if (input.checked) {
      document.getElementById("nearbyPanel").hidden = true;
      openSheet();
    } else {
      closeSheet();
      openPanel();
    }
  };
  label.append(input, el("span", "track"), el("span", "switch-text", "Full screen"));
  return label;
}

/**
 * Build the controls and list into `host`.
 * onPick(site): what tapping a row does. selectedKey(): the highlighted row, if any.
 * onList(sites): told the sites shown, so the full-screen map can pin them.
 */
function buildBrowser(host, { onPick, selectedKey = () => null, onList = () => {} }) {
  host.replaceChildren();

  const seg = el("div", "seg full");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Site type");
  for (const [layer, { label }] of Object.entries(LAYERS)) {
    const b = button(layer === prefs.layer ? "on" : "", label, () => {
      prefs.layer = layer; savePrefs(); shown = PAGE;
      for (const x of seg.children) x.classList.toggle("on", x === b);
      chips.hidden = layer !== "cell";
      search.placeholder = placeholder();
      refresh();
    });
    seg.appendChild(b);
  }

  const chips = el("div", "chiprow");
  chips.hidden = prefs.layer !== "cell";
  for (const [code, name] of [["", "All"], ...Object.entries(CARRIER_NAMES)]) {
    const b = button(`chip${prefs.carrier === code ? " on" : ""}`, name.replace(" (TPG)", ""), () => {
      prefs.carrier = code; savePrefs(); shown = PAGE;
      for (const x of chips.children) x.classList.toggle("on", x === b);
      refresh();
    });
    chips.appendChild(b);
  }

  const placeholder = () => (prefs.layer === "cell" ? "Search name, carrier or MHz" : "Search name, licensee or MHz");
  const search = el("input", "search");
  search.type = "search";
  search.value = query;
  search.placeholder = placeholder();
  search.setAttribute("aria-label", "Search sites");
  search.autocomplete = "off";
  search.spellcheck = false;
  let timer = 0;
  search.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = search.value; shown = PAGE; refresh(); }, 150);
  };

  const list = el("div", "site-list");
  const note = el("div", "small");
  host.append(seg, chips, search, list, note);

  let token = 0;
  async function refresh() {
    const mine = ++token;
    const layer = prefs.layer;
    if (!data[layer]) {
      list.replaceChildren(el("div", "list-msg", "Loading sites…"));
      try { await getLayer(layer); } catch {
        if (mine === token) {
          list.replaceChildren(el("div", "list-msg", "Couldn't load the site list. It needs signal the first time."),
            button("link more", "Try again", () => refresh()));
        }
        return;
      }
      if (mine !== token) return;
    }
    const from = hooks.getFrom();
    const carriers = prefs.carrier ? new Set([prefs.carrier]) : null;
    let pool = data[layer].sites.filter((s) => matches(s, query, carriers));
    if (from) pool = nearby(pool, from, query.trim() ? Infinity : NEARBY_M, 400);
    else pool = pool.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 400);

    const rows = pool.slice(0, shown).map((s) => siteRow(s, s.dist, onPick, siteKey(s) === selectedKey()));
    if (!rows.length) rows.push(el("div", "list-msg", query.trim() ? "No sites match." : "No sites within 50 km. Try a search."));
    if (pool.length > shown) rows.push(button("link more", `Show more (${pool.length - shown} left)`, () => { shown += PAGE; refresh(); }));
    list.replaceChildren(...rows);

    const where = !from ? "Waiting for your position: sorted by name"
      : query.trim() ? "All of Victoria, nearest first" : "Within 50 km of you, nearest first";
    note.textContent = `${where} · ACMA data ${fmtDate(data[layer].built)}`;
    onList(pool.slice(0, shown));
  }

  refresh();
  return { refresh };
}

function fmtDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d) ? iso : d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

function tag(code) {
  return el("span", `tag t${code}`, code);
}

/** One-line summary of what is at a site. */
function siteSummary(s, q = query) {
  if (s.layer === "cell") return s.bands.join(" · ") + " MHz";
  const names = [...new Set(s.systems.map((x) => x.who))];
  const ql = q.trim().toLowerCase();
  if (ql) names.sort((a, b) => b.toLowerCase().includes(ql) - a.toLowerCase().includes(ql));
  const who = names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "");
  if (/^\d+(\.\d*)?$/.test(ql)) {
    const hits = [...new Set(s.systems.filter((x) => String(x.mhz).startsWith(ql.replace(/\.$/, ""))).map((x) => x.mhz))];
    if (hits.length) return `${who} · ${hits.slice(0, 3).map((m) => fmtMHz(m).replace(" MHz", "")).join(", ")}${hits.length > 3 ? "…" : ""} MHz`;
  }
  const n = new Set(s.systems.map((x) => x.mhz)).size;
  return `${who} · ${n} frequenc${n === 1 ? "y" : "ies"}`;
}

function siteRow(s, dist, onPick, selected) {
  const row = button(`site-row${selected ? " sel" : ""}`, "", () => onPick(s));
  row.dataset.key = siteKey(s);
  const left = el("div");
  left.appendChild(el("div", "nm", s.name));
  const meta = el("div", "meta");
  if (s.layer === "cell") meta.append(...s.carriers.map(tag), " ");
  meta.append(siteSummary(s));
  left.appendChild(meta);
  row.append(left, el("div", "d", dist != null ? fmtDistance(dist) : ""));
  return row;
}

// ---------------------------------------------------------------- layout A: in the To card

function togglePanel() {
  const panel = document.getElementById("nearbyPanel");
  if (panel.hidden) openPanel();
  else { panel.hidden = true; document.getElementById("nearbyBtn").classList.remove("on"); }
}

function openPanel() {
  const panel = document.getElementById("nearbyPanel");
  panel.replaceChildren();
  const head = el("div", "row-head nearby-head");
  head.append(el("h2", "", "Nearby ACMA sites"), layoutSwitch());
  const body = el("div");
  panel.append(head, body);
  buildBrowser(body, { onPick: choose });
  panel.hidden = false;
  document.getElementById("nearbyBtn").classList.add("on");
}

// ---------------------------------------------------------------- layout B: full screen with a map

function openSheet() {
  if (sheet) return;
  const root = el("div", "picker sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Nearby ACMA sites");
  const bar = el("div", "picker-bar");
  bar.append(button("link", "Cancel", () => closeSheet()), el("b", "sheet-title", "Nearby sites"), layoutSwitch());
  const mapEl = el("div", "sheet-map");
  const body = el("div", "sheet-body");
  const foot = el("div", "picker-foot");
  const use = button("primary", "Use this site", () => sheet.selected && choose(sheet.selected));
  use.disabled = true;
  foot.appendChild(use);
  root.append(bar, mapEl, body, foot);
  document.body.appendChild(root);
  document.body.classList.add("picking");

  const from = hooks.getFrom();
  sheet = { root, mapEl, use, selected: null, pins: [], zoom: null, centre: from, from };

  const select = (s, fromMap) => {
    sheet.selected = s;
    use.disabled = false;
    use.textContent = `Use ${s.name.length > 28 ? s.name.slice(0, 27) + "…" : s.name}`;
    for (const r of body.querySelectorAll(".site-row")) r.classList.toggle("sel", r.dataset.key === siteKey(s));
    if (fromMap) body.querySelector(`.site-row.sel`)?.scrollIntoView({ block: "nearest" });
    else sheet.centre = { lat: s.lat, lon: s.lon };
    drawSheetMap();
  };
  sheet.select = select;

  buildBrowser(body, {
    onPick: (s) => select(s, false),
    selectedKey: () => (sheet?.selected ? siteKey(sheet.selected) : null),
    onList: (sites) => {
      if (!sheet) return;
      sheet.pins = sites;
      if (sheet.selected && !sites.some((s) => siteKey(s) === siteKey(sheet.selected))) {
        sheet.selected = null; use.disabled = true; use.textContent = "Use this site";
      }
      fitSheetMap();
      drawSheetMap();
    },
  });

  sheet.onKey = (e) => { if (e.key === "Escape") closeSheet(); };
  sheet.onResize = () => drawSheetMap();
  document.addEventListener("keydown", sheet.onKey);
  window.addEventListener("resize", sheet.onResize);
}

function closeSheet() {
  if (!sheet) return;
  document.removeEventListener("keydown", sheet.onKey);
  window.removeEventListener("resize", sheet.onResize);
  sheet.root.remove();
  document.body.classList.remove("picking");
  sheet = null;
}

/** Zoom and centre the full-screen map so you and the listed sites fit. */
function fitSheetMap() {
  const pts = sheet.pins.slice(0, 12).map((s) => ({ lat: s.lat, lon: s.lon }));
  if (sheet.from) pts.push(sheet.from);
  if (!pts.length) { sheet.centre = { lat: -37.0, lon: 145.0 }; sheet.zoom = 6; return; }
  const w = sheet.mapEl.clientWidth || 360, h = sheet.mapEl.clientHeight || 260;
  let z = 15;
  for (; z > 5; z--) {
    const ps = pts.map((p) => project(p.lat, p.lon, z));
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) + 60 <= w && Math.max(...ys) - Math.min(...ys) + 60 <= h) break;
  }
  const lat = pts.map((p) => p.lat), lon = pts.map((p) => p.lon);
  sheet.centre = { lat: (Math.max(...lat) + Math.min(...lat)) / 2, lon: (Math.max(...lon) + Math.min(...lon)) / 2 };
  sheet.zoom = z;
}

function drawSheetMap() {
  if (!sheet || sheet.zoom == null) return;
  const { mapEl, centre, zoom } = sheet;
  const style = hooks.getMapStyle();
  const w = mapEl.clientWidth, h = mapEl.clientHeight;
  const c = project(centre.lat, centre.lon, zoom);
  const left = c.x - w / 2, top = c.y - h / 2;
  mapEl.replaceChildren();
  drawTiles(mapEl, style, zoom, left, top, w, h,
    () => mapEl.appendChild(offlineNotice("Map needs signal. The list still works.")));

  const selKey = sheet.selected ? siteKey(sheet.selected) : null;
  const pins = [...sheet.pins];
  if (sheet.selected && !pins.some((s) => siteKey(s) === selKey)) pins.push(sheet.selected);
  for (const s of pins) {
    const p = project(s.lat, s.lon, zoom);
    const b = pin(s, p.x - left, p.y - top, siteKey(s) === selKey);
    b.onclick = () => sheet.select(s, true);
    mapEl.appendChild(b);
  }
  if (sheet.from) {
    const p = project(sheet.from.lat, sheet.from.lon, zoom);
    const dot = el("div", "you-dot");
    dot.style.left = `${p.x - left}px`;
    dot.style.top = `${p.y - top}px`;
    dot.title = "You";
    mapEl.appendChild(dot);
  }
  const zoomBox = el("div", "zoom");
  for (const [text, d] of [["+", 1], ["−", -1]]) {
    const b = button("", text, () => { sheet.zoom = Math.max(5, Math.min(MAX_ZOOM, sheet.zoom + d)); drawSheetMap(); });
    b.setAttribute("aria-label", d > 0 ? "Zoom in" : "Zoom out");
    zoomBox.appendChild(b);
  }
  const at = el("div", "attrib");
  at.innerHTML = SOURCES[style].attrib;
  mapEl.append(zoomBox, at);
}

function pin(s, x, y, selected) {
  const b = el("button", `pin pin-${s.layer}${selected ? " sel" : ""}`);
  b.type = "button";
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
  b.title = s.name;
  b.setAttribute("aria-label", s.name);
  return b;
}

// ---------------------------------------------------------------- pins on the results map

/** Passed to renderMap: draws the layer switches and site pins. */
export function mapOverlay(container, view) {
  drawSectors(container, view);
  const toggles = el("div", "map-layers");
  for (const [layer, label] of [["cell", "● Mobile"], ["lmr", "■ 400–520"]]) {
    const b = button(`${prefs.mapLayers[layer] ? "on" : ""} ml-${layer}`, label, () => {
      prefs.mapLayers[layer] = !prefs.mapLayers[layer];
      savePrefs();
      if (prefs.mapLayers[layer] && !data[layer]) {
        b.textContent = "Loading…";
        getLayer(layer).then(redrawMap, () => { b.textContent = "No signal"; });
      } else redrawMap();
    });
    b.setAttribute("aria-pressed", String(prefs.mapLayers[layer]));
    toggles.appendChild(b);
  }

  const { north, south, east, west } = view.bounds;
  const midLat = (north + south) / 2, midLon = (east + west) / 2;
  const carriers = prefs.carrier ? new Set([prefs.carrier]) : null;
  for (const layer of ["lmr", "cell"]) {
    if (!prefs.mapLayers[layer] || !data[layer]) continue;
    // Where sites crowd together, show one pin per small square of map,
    // so pins spread over the whole view instead of piling up.
    const taken = new Set();
    const inView = data[layer].sites
      .filter((s) => s.lat <= north && s.lat >= south && s.lon >= west && s.lon <= east && matches(s, "", carriers))
      .map((s) => ({ s, p: view.toXY(s.lat, s.lon), d: quickDistance(midLat, midLon, s.lat, s.lon) }))
      .sort((a, b) => a.d - b.d)
      .filter(({ p }) => {
        const cell = `${Math.floor(p.x / PIN_GAP)},${Math.floor(p.y / PIN_GAP)}`;
        return !taken.has(cell) && taken.add(cell);
      })
      .slice(0, PIN_LIMIT);
    for (const { s, p } of inView) {
      const b = pin(s, p.x, p.y, false);
      b.onclick = (e) => { e.stopPropagation(); popup(container, s, p, view); };
      container.appendChild(b);
    }
  }
  (view.controls || container).appendChild(toggles);
}

// ---------------------------------------------------------------- sector cones

/** The chosen ACMA site's records, if it is the far end now in use, with that far end and its results. */
function chosenSiteNow() {
  if (!lastCard) return null;
  const [to, r, at] = lastCard;
  const s = prefs.site;
  if (!s || !to || !r || r.samePoint || !at || quickDistance(s.lat, s.lon, at.lat, at.lon) > 2) return null;
  const records = Object.keys(LAYERS).map((l) => data[l]?.sites.find((x) => x.id === s.id)).filter(Boolean);
  return records.length ? { to, r, records } : null;
}

/**
 * Under the pins: a full cone for each antenna facing you, a short tick for
 * each other direction, and a dashed ring if some antennas list no direction.
 */
function drawSectors(layer, view) {
  if (!prefs.sectors) return;
  const now = chosenSiteNow();
  if (!now) return;
  const { to, r, records } = now;
  const { sectors, omni } = siteSectors(records, r.backTrue);
  const c = view.toXY(to.lat, to.lon);
  const radius = coneRadius(r.distance);
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "sectors");
  const add = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    svg.appendChild(e);
  };
  if (omni) {
    add("circle", { cx: c.x, cy: c.y, r: OMNI_PX, fill: SECTOR_COLOURS.L, "fill-opacity": 0.08,
      stroke: SECTOR_COLOURS.L, "stroke-width": 2, "stroke-dasharray": "6 5" });
  }
  // Facing cones, the best-aimed drawn last (on top).
  for (const s of sectors.filter((x) => x.facing).reverse()) {
    const pts = sectorPolygon(to.lat, to.lon, s.az, s.bw, radius)
      .map((p) => { const q = view.toXY(p.lat, p.lon); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; });
    add("path", { d: `M${pts.join("L")}Z`, fill: SECTOR_COLOURS[s.who], "fill-opacity": 0.28,
      stroke: SECTOR_COLOURS[s.who], "stroke-width": 2, "stroke-linejoin": "round" });
  }
  for (const s of sectors.filter((x) => !x.facing)) {
    const a = (s.az * Math.PI) / 180;
    const x2 = c.x + TICK_PX * Math.sin(a), y2 = c.y - TICK_PX * Math.cos(a);
    add("line", { x1: c.x, y1: c.y, x2, y2, stroke: "#fff", "stroke-width": 6, "stroke-linecap": "round" });
    add("line", { x1: c.x, y1: c.y, x2, y2, stroke: SECTOR_COLOURS[s.who], "stroke-width": 3.5, "stroke-linecap": "round" });
  }
  layer.appendChild(svg);
}

/** The line under the map: which sectors face you. */
function showSectorLine() {
  const box = document.getElementById("sectorBox"), line = document.getElementById("sectorLine");
  if (!box) return;
  const now = chosenSiteNow();
  box.hidden = !now;
  if (!now) return;
  document.getElementById("sectorSwitch").checked = prefs.sectors;
  line.classList.toggle("off", !prefs.sectors);
  if (!prefs.sectors) {
    line.textContent = "Sectors hidden. Turn on to see which antennas face you.";
    return;
  }
  const { sectors, omni } = siteSectors(now.records, now.r.backTrue);
  const swatch = (who) => { const s = el("span", "sw"); s.style.background = SECTOR_COLOURS[who]; return s; };
  const describe = (s) => `${SECTOR_NAMES[s.who]} ${s.az}° (${Math.round(s.off)}° off, ${s.inBeam ? "inside" : "outside"} its ${s.bw}° beam)`;
  const parts = [];
  const facing = sectors.filter((s) => s.facing);
  if (facing.length) {
    parts.push(el("b", "", "Facing you: "));
    facing.forEach((s, i) => parts.push(...(i ? [" · "] : []), swatch(s.who), describe(s)));
  } else if (sectors.length) {
    parts.push(el("b", "", "No sector faces you. "), "Nearest: ", swatch(sectors[0].who), describe(sectors[0]));
  }
  if (omni) {
    if (parts.length) parts.push(el("br"));
    parts.push(swatch("L"), sectors.length ? "Some antennas have no direction on the licence (dashed ring)." :
      "No antenna directions on the licence (omni / unspecified): check on site.");
  }
  line.replaceChildren(...parts);
}

function popup(container, s, p, view) {
  container.querySelector(".pop")?.remove();
  const box = el("div", "pop");
  const head = el("div", "pop-head");
  head.append(el("b", "", s.name), button("pop-x", "×", () => box.remove()));
  box.appendChild(head);
  if (s.layer === "cell") {
    box.appendChild(el("div", "", s.carriers.map((c) => CARRIER_NAMES[c]).join(", ")));
  }
  box.appendChild(el("div", "pop-sub", siteSummary(s, "")));
  const from = hooks.getFrom();
  if (from) box.appendChild(el("div", "pop-sub", `${fmtDistance(quickDistance(from.lat, from.lon, s.lat, s.lon))} from you`));
  box.appendChild(button("primary", "Set as To", () => choose(s)));
  // Keep the box inside the map: above the pin if it fits, else below.
  box.style.left = `${Math.max(6, Math.min(view.width - 216, p.x - 105))}px`;
  box.style.visibility = "hidden";
  container.appendChild(box);
  const h = box.offsetHeight;
  const top = p.y - h - 14 >= 6 ? p.y - h - 14 : p.y + 14;
  box.style.top = `${Math.max(6, Math.min(view.height - h - 6, top))}px`;
  box.style.visibility = "";
}

// ---------------------------------------------------------------- "Site antennas" card

/**
 * Show which antennas at the chosen site face you.
 * to: the far end now in use. r: computeLink() result, or null to hide.
 * at: where the site was before the far end was moved on the map (default: to).
 */
/** "30 m up · 65° beam", or "" when neither is listed. hs: heights (null = not listed). */
function heightBeam(hs, bw) {
  const known = [...new Set(hs.filter((h) => h != null))].sort((a, b) => a - b);
  const parts = [];
  if (known.length === 1) parts.push(`${known[0]} m up`);
  else if (known.length > 1) parts.push(`${known[0]}–${known[known.length - 1]} m up`);
  if (bw) parts.push(`${bw}° beam`);
  return parts.join(" · ");
}

/** Open or close a row's band list. Mobile tower bands come from a separate file, loaded on first use. */
function toggleBands(li, row) {
  const old = li.querySelector(".exp");
  const chev = li.querySelector(".chev");
  if (old) {
    old.remove();
    li.setAttribute("aria-expanded", "false");
    chev.textContent = "▸";
    return;
  }
  li.setAttribute("aria-expanded", "true");
  chev.textContent = "▾";
  const box = el("div", "exp");
  li.appendChild(box);
  if (row.lmr) {
    if (row.lmr.models.length) box.appendChild(el("div", "", `Antenna: ${row.lmr.models.join("; ")}`));
    if (row.lmr.bws.length) box.appendChild(el("div", "", `Beam width: ${row.lmr.bws.map((b) => `${b}°`).join(", ")}`));
    return;
  }
  box.textContent = "Loading bands…";
  loadDetail().then((json) => {
    if (!box.isConnected) return;
    const { id, who, az, h } = row.open;
    const lines = [], models = new Set();
    for (const w of who) {
      // One line per band: ACMA often lists a band once per antenna, or at heights a metre apart.
      const bands = new Map();
      for (const b of bandsFor(json, id, w, az)) {
        const k = `${b.mhz}|${b.width}`;
        if (!bands.has(k)) bands.set(k, { ...b, hs: new Set() });
        if (b.h != null) bands.get(k).hs.add(b.h);
        if (b.model) models.add(b.model);
      }
      for (const b of bands.values()) {
        const hs = [...b.hs].sort((x, y) => x - y);
        const other = hs.length && !(hs.length === 1 && hs[0] === h)
          ? ` · ${hs.length > 1 ? `${hs[0]}–${hs[hs.length - 1]}` : hs[0]} m up` : "";
        const d = el("div");
        if (who.length > 1) d.append(tag(w), " ");
        d.append(el("b", "", fmtMHz(b.mhz)), ` · ${fmtMHz(b.width).replace(" MHz", "")} MHz wide${other}`);
        lines.push(d);
      }
    }
    if (!lines.length) { box.textContent = "No bands listed for this antenna."; return; }
    box.replaceChildren(...lines);
    if (models.size) box.appendChild(el("div", "meta", `Antenna${models.size > 1 ? "s" : ""}: ${[...models].join("; ")}`));
  }, () => {
    if (box.isConnected) box.textContent = "Couldn't load the band list (no signal?). Tap again to retry.";
  });
}

export function showSiteCard(to, r, at = to) {
  lastCard = [to, r, at];
  showSectorLine();
  const card = document.getElementById("siteCard");
  const s = prefs.site;
  if (!s || !to || !r || r.samePoint || !at || quickDistance(s.lat, s.lon, at.lat, at.lon) > 2) {
    card.hidden = true;
    return;
  }
  // Both files may list the same site: show what each knows.
  const records = [];
  for (const layer of Object.keys(LAYERS)) {
    if (!data[layer]) {
      if (layer === s.layer) {
        card.hidden = true;
        getLayer(layer).then(() => showSiteCard(...lastCard)).catch(() => {});
        return;
      }
      continue;
    }
    const rec = data[layer].sites.find((x) => x.id === s.id);
    if (rec) records.push(rec);
  }
  if (!records.length) { card.hidden = true; return; }
  // Load the other file too, once, then redraw.
  for (const layer of Object.keys(LAYERS)) {
    if (!data[layer] && !tried.has(layer)) {
      tried.add(layer);
      getLayer(layer).then(() => showSiteCard(...lastCard)).catch(() => {});
    }
  }

  const rows = [];
  for (const rec of records) {
    if (rec.layer === "cell") {
      for (const { who, az, bw, h } of rec.sectors) {
        rows.push({ who: [tag(who)], text: `${CARRIER_NAMES[who]} sector ${az}°`, sub: heightBeam([h], bw),
          al: alignment(r.backTrue, az), open: { id: rec.id, who: [who], az, h } });
      }
      if (!rec.sectors.length) {
        rows.push({ who: rec.carriers.map(tag), text: "Mobile antennas", al: alignment(r.backTrue, null),
          open: { id: rec.id, who: rec.carriers, az: null, h: null } });
      }
    } else {
      const groups = new Map();
      for (const x of rec.systems) {
        const k = `${x.who}|${x.az}|${x.kind}`;
        if (!groups.has(k)) groups.set(k, { ...x, freqs: [], hs: [], models: new Set(), bws: new Set() });
        const g = groups.get(k);
        g.freqs.push(`${fmtMHz(x.mhz).replace(" MHz", "")}${x.tr ? ` ${x.tr}` : ""}`);
        g.hs.push(x.h);
        if (x.model) g.models.add(x.model);
        if (x.bw) g.bws.add(x.bw);
      }
      for (const g of groups.values()) {
        const extra = heightBeam(g.hs, null);
        rows.push({ who: [], text: `${g.who} · ${g.kind}`,
          sub: `${g.freqs.join(", ")} MHz${g.az != null ? ` · aimed ${g.az}°` : ""}${extra ? ` · ${extra}` : ""}`,
          al: alignment(r.backTrue, g.az),
          lmr: g.models.size || g.bws.size ? { models: [...g.models], bws: [...g.bws].sort((a, b) => a - b) } : null });
      }
    }
  }
  rows.sort((a, b) => (a.al.off ?? 999) - (b.al.off ?? 999));

  const list = el("ul", "al");
  const draw = (n) => {
    list.replaceChildren(...rows.slice(0, n).map((row) => {
      const li = el("li");
      const top = el("div", "al-row");
      const left = el("div");
      const line = el("div");
      line.append(...row.who, row.who.length ? " " : "", row.text);
      const canOpen = row.open || row.lmr;
      if (canOpen) line.appendChild(el("span", "chev", "▸"));
      left.appendChild(line);
      if (row.sub) left.appendChild(el("div", "meta", row.sub));
      top.append(left, el("span", `al-${row.al.status}`, alignmentText(row.al)));
      li.appendChild(top);
      if (canOpen) {
        li.classList.add("can-open");
        li.tabIndex = 0;
        li.setAttribute("role", "button");
        li.setAttribute("aria-expanded", "false");
        const toggle = () => toggleBands(li, row);
        li.onclick = toggle;
        li.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
      }
      return li;
    }));
    if (rows.length > n) list.appendChild(Object.assign(el("li"), { className: "al-more" }))
      .appendChild(button("link", `Show all ${rows.length}`, () => draw(rows.length)));
  };
  draw(10);

  const head = el("div", "row-head");
  head.append(el("h2", "", "Site antennas"), el("span", "small site-name", records[0].name));
  card.replaceChildren(
    head,
    list,
    el("div", "small", `From the site to you is ${fmtBearing(r.backTrue)} true. Directions are from ACMA licence records: check on site.`),
  );
  card.hidden = false;
}
