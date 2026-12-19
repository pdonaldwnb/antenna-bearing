// Page wiring: GPS, inputs, saved sites, results and map.

import { parseCoords } from "./parse.js";
import { computeLink } from "./calc.js";
import { inverse } from "./geodesic.js";
import { fmtBearing, fmtDistance, fmtDecl, fmtUncertainty } from "./format.js";
import { listSites, saveSite, deleteSite } from "./sites.js";
import { renderMap, moveFarEnd } from "./map.js";
import { openPicker } from "./picker.js";
import { initNearby, mapOverlay, showSiteCard, chosenSite } from "./acma-ui.js";
import { VERSION, UPDATED, NOTICE_VERSION } from "./version.js";
import { askConfirm, askText } from "./ask.js";

const $ = (id) => document.getElementById(id);
const SETTLED_ACCURACY_M = 10;
const SETTLED_READINGS = 3;
const LAST_TO_KEY = "antennaBearing.lastTo";
const MAP_STYLE_KEY = "antennaBearing.mapStyle";
const NUDGE_KEY = "antennaBearing.nudge";

let gps = null;               // {lat, lon, accuracy}
let recentAccuracies = [];
let manualFrom = false;
let mapStyle = localStorage.getItem(MAP_STYLE_KEY) || "satellite";
let lastMap = null;           // {from, to, style} last drawn
let nudge = null;             // far end moved on the map: {orig: {lat, lon}, origText, text}

// ---- From: GPS ----
function startGps() {
  if (!("geolocation" in navigator)) {
    setGpsStatus("This device can't share its location. Tap “Type instead”.", "err");
    return;
  }
  navigator.geolocation.watchPosition(onPosition, onGpsError, {
    enableHighAccuracy: true, maximumAge: 0, timeout: 30000,
  });
}

function onPosition(pos) {
  const { latitude: lat, longitude: lon, accuracy } = pos.coords;
  gps = { lat, lon, accuracy };
  recentAccuracies = [...recentAccuracies, accuracy].slice(-SETTLED_READINGS);
  const settled = recentAccuracies.length === SETTLED_READINGS &&
    recentAccuracies.every((a) => a <= SETTLED_ACCURACY_M);
  const acc = `±${Math.round(accuracy)} m`;
  if (settled) setGpsStatus(`My location ${acc} ✓ settled`, "ok");
  else if (accuracy > SETTLED_ACCURACY_M) setGpsStatus(`My location ${acc}: poor fix, waiting…`, "warn");
  else setGpsStatus(`My location ${acc}: settling…`, "warn");
  $("gpsCoords").textContent = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  update();
}

function onGpsError(err) {
  const msg = {
    1: "Location is turned off for this page. Allow it in Settings › Privacy & Security › Location Services › Safari Websites, or tap “Type instead”.",
    2: "Can't get a location here. Move into the open, or tap “Type instead”.",
    3: "Still waiting for a location fix… or tap “Type instead”.",
  }[err.code] || "Can't get a location. Tap “Type instead”.";
  setGpsStatus(msg, err.code === 3 ? "warn" : "err");
}

function setGpsStatus(text, cls) {
  const el = $("gpsStatus");
  el.textContent = text;
  el.className = `status ${cls}`;
}

$("fromToggle").onclick = () => {
  manualFrom = !manualFrom;
  $("fromGps").hidden = manualFrom;
  $("fromManual").hidden = !manualFrom;
  $("fromToggle").textContent = manualFrom ? "Use my location" : "Type instead";
  if (manualFrom) $("fromInput").focus();
  update();
};

// ---- To ----
$("toInput").value = localStorage.getItem(LAST_TO_KEY) || "";
$("toInput").addEventListener("input", () => {
  localStorage.setItem(LAST_TO_KEY, $("toInput").value);
  $("siteSelect").value = "";
  setNudge(null);
  update();
});
$("fromInput").addEventListener("input", update);

$("pasteBtn").onclick = async () => {
  try {
    const text = await navigator.clipboard.readText();
    $("toInput").value = text.trim();
    $("toInput").dispatchEvent(new Event("input"));
  } catch {
    $("toInput").focus();
    $("toError").textContent = "Couldn't paste automatically. Press and hold in the box, then tap Paste.";
  }
};

$("pickBtn").onclick = async () => {
  const to = parseCoords($("toInput").value);
  const from = currentFrom();
  const spot = await openPicker({
    start: to.error ? null : to,
    you: from ? { lat: from.lat, lon: from.lon } : null,
    style: mapStyle,
  });
  if (!spot) return;
  $("toInput").value = `${spot.lat.toFixed(6)}, ${spot.lon.toFixed(6)}`;
  $("toInput").dispatchEvent(new Event("input"));
};

// ---- Saved sites ----
function refreshSites(selectName = "") {
  const sel = $("siteSelect");
  sel.replaceChildren(new Option("Saved sites…", ""));
  for (const s of listSites()) sel.add(new Option(s.name, s.name));
  sel.value = selectName;
  $("deleteSiteBtn").hidden = !selectName;
}

$("siteSelect").onchange = () => {
  const s = listSites().find((x) => x.name === $("siteSelect").value);
  $("deleteSiteBtn").hidden = !s;
  if (!s) return;
  $("toInput").value = `${s.lat}, ${s.lon}`;
  localStorage.setItem(LAST_TO_KEY, $("toInput").value);
  setNudge(null);
  update();
};

$("saveSiteBtn").onclick = async () => {
  const to = parseCoords($("toInput").value);
  if (to.error) { $("toError").textContent = "Enter the far end's coordinates first, then Save."; return; }
  const name = ((await askText("Name for this site", $("siteSelect").value)) || "").trim();
  if (!name) return;
  saveSite(name, to.lat, to.lon);
  refreshSites(name);
};

$("deleteSiteBtn").onclick = async () => {
  const name = $("siteSelect").value;
  if (!name) return;
  if (await askConfirm(`Delete “${name}”?`, "This saved site is removed from this phone. It can't be undone.")) { deleteSite(name); refreshSites(); }
};

// ---- Results ----
function currentFrom() {
  if (!manualFrom) return gps ? { lat: gps.lat, lon: gps.lon, accuracy: gps.accuracy } : null;
  const text = $("fromInput").value;
  if (!text.trim()) { $("fromError").textContent = ""; return null; }
  const p = parseCoords(text);
  $("fromError").textContent = p.error || "";
  return p.error ? null : { ...p, accuracy: null };
}

function currentTo() {
  const text = $("toInput").value;
  if (!text.trim()) { $("toError").textContent = ""; return null; }
  const p = parseCoords(text);
  $("toError").textContent = p.error || "";
  return p.error ? null : p;
}

function update() {
  const from = currentFrom(), to = currentTo();
  const ready = from && to;
  $("results").hidden = !ready;
  $("mapCard").hidden = !ready;
  if (!ready) { showSiteCard(to, null); showMapHint(null); return; }

  const r = computeLink(from, to, from.accuracy || 0);
  const warnings = [];
  if (r.modelExpired) {
    warnings.push("The magnetic data in this page is out of date (valid to 2030). Magnetic bearings may be wrong: get the page updated.");
  }

  if (r.samePoint) {
    warnings.push("The two points are the same (under 1 m apart), so there is no bearing.");
    showWarnings(warnings);
    $("resultBody").hidden = true;
    $("mapCard").hidden = true;
    showSiteCard(to, null);
    showMapHint(null);
    return;
  }
  $("resultBody").hidden = false;

  if (from.accuracy != null && r.uncertaintyDeg > 1) {
    warnings.push(`GPS accuracy (±${Math.round(from.accuracy)} m) is large for this ${fmtDistance(r.distance)} link: ` +
      `the bearing could be out by ${fmtUncertainty(r.uncertaintyDeg)}. Wait for a better fix or move into the open.`);
  }
  showWarnings(warnings);

  $("rDistance").textContent = fmtDistance(r.distance);
  $("rTrue").textContent = fmtBearing(r.trueBearing);
  $("rMag").textContent = fmtBearing(r.magBearing);
  $("rDecl").textContent = fmtDecl(r.declFrom);
  $("rUnc").textContent = from.accuracy != null ? fmtUncertainty(r.uncertaintyDeg) : "";
  $("needle").style.transform = `rotate(${r.magBearing}deg)`;
  $("rBackTrue").textContent = fmtBearing(r.backTrue);
  $("rBackMag").textContent = fmtBearing(r.backMag);
  $("rBackDecl").textContent = fmtDecl(r.declTo);
  showSiteCard(to, r, nudge ? nudge.orig : to);
  showMapHint(to);

  $("gmapsLink").href = `https://www.google.com/maps/search/?api=1&query=${to.lat},${to.lon}`;
  drawMap(from, to);
}

function showWarnings(list) {
  const box = $("warnings");
  box.replaceChildren(...list.map((t) => Object.assign(document.createElement("div"), { className: "notice", textContent: t })));
}

// Redraw the map only when a point has really moved, not on every GPS jitter.
function drawMap(from, to, force = false) {
  const moved = (p, q) => !q || inverse(p.lat, p.lon, q.lat, q.lon).distance > 10;
  if (!force && lastMap && lastMap.style === mapStyle && !moved(from, lastMap.from) && !moved(to, lastMap.to)) return;
  lastMap = { from, to, style: mapStyle };
  renderMap($("map"), from, to, mapStyle, mapOverlay, onFarEnd);
}

// ---- Moving the far end on the map (press and hold the red pin) ----
const fmtCoord = (lat, lon) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

function setNudge(n) {
  nudge = n;
  if (n) localStorage.setItem(NUDGE_KEY, JSON.stringify(n));
  else localStorage.removeItem(NUDGE_KEY);
}

// Called by the map as the pin moves (done = false) and when it's dropped.
function onFarEnd(lat, lon, done) {
  const before = currentTo();
  if (!before) return "";
  const text = fmtCoord(lat, lon);
  const n = nudge || { orig: { lat: before.lat, lon: before.lon }, origText: $("toInput").value };
  n.text = text;
  $("toInput").value = text;
  $("siteSelect").value = "";
  $("deleteSiteBtn").hidden = true;
  localStorage.setItem(LAST_TO_KEY, text);
  if (done) {
    // Put back where it started: nothing to undo.
    setNudge(inverse(n.orig.lat, n.orig.lon, lat, lon).distance < 0.5 ? null : n);
    if (!nudge) $("toInput").value = n.origText;
  } else {
    nudge = n;            // saved when dropped
  }
  if (lastMap) lastMap = { ...lastMap, to: { lat, lon } };   // the map already shows it there
  update();
  const r = computeLink(currentFrom() || before, { lat, lon }, 0);
  return r.samePoint ? "" : `${fmtBearing(r.magBearing)} magnetic · ${fmtDistance(r.distance)}`;
}

$("undoMoveBtn").onclick = () => {
  if (!nudge) return;
  const { orig, origText } = nudge;
  setNudge(null);
  $("toInput").value = origText;
  localStorage.setItem(LAST_TO_KEY, origText);
  moveFarEnd(orig.lat, orig.lon);
  if (lastMap) lastMap = { ...lastMap, to: orig };
  update();
};

// Under the map: how far the far end was moved (with Undo), or a hint.
function showMapHint(to) {
  const hint = $("mapHint"), bar = $("movedBar");
  if (!to) { hint.textContent = ""; bar.hidden = true; return; }
  if (nudge) {
    const d = inverse(nudge.orig.lat, nudge.orig.lon, to.lat, to.lon).distance;
    const fromAcma = chosenSite(nudge.orig.lat, nudge.orig.lon);
    $("movedText").textContent = `Moved ${fmtDistance(d)} from ${fromAcma ? "the ACMA position" : "where it was"}`;
    bar.hidden = false;
    hint.hidden = true;
    return;
  }
  bar.hidden = true;
  hint.hidden = false;
  const site = chosenSite(to.lat, to.lon);
  if (site && site.prec !== 10) {
    hint.className = "map-hint warn";
    hint.textContent = `ACMA position: ${site.prec === 100 ? "within 100 m" : "accuracy unknown"} · press and hold the red pin to move it`;
  } else {
    hint.className = "map-hint";
    hint.textContent = "To fine-tune the far end, press and hold the red pin, then drag it.";
  }
}
document.addEventListener("acmaloaded", () => showMapHint(currentTo()));

for (const btn of document.querySelectorAll(".seg button")) {
  btn.classList.toggle("on", btn.dataset.style === mapStyle);
  btn.onclick = () => {
    mapStyle = btn.dataset.style;
    localStorage.setItem(MAP_STYLE_KEY, mapStyle);
    for (const b of document.querySelectorAll(".seg button")) b.classList.toggle("on", b === btn);
    if (lastMap) drawMap(lastMap.from, lastMap.to, true);
  };
}

window.addEventListener("online", () => lastMap && drawMap(lastMap.from, lastMap.to, true));

// ---- Light / dark switch ----
const THEME_KEY = "antennaBearing.theme";
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $("themeBtn");
  btn.textContent = theme === "dark" ? "☀" : "☾";
  btn.setAttribute("aria-label", theme === "dark" ? "Switch to light" : "Switch to dark");
  $("themeColor").setAttribute("content", theme === "dark" ? "#1b1845" : "#282261");
}
$("themeBtn").onclick = () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
};
applyTheme(document.documentElement.dataset.theme || "light");

// ---- Nearby ACMA sites ----
function setTo(lat, lon) {
  $("toInput").value = `${lat}, ${lon}`;
  $("toInput").dispatchEvent(new Event("input"));
}
initNearby({ getFrom: currentFrom, setTo, getMapStyle: () => mapStyle });

// ---- Notice: shown once on first open (and again if its wording changes) ----
const NOTICE_KEY = "antennaBearing.noticeSeen";
if (localStorage.getItem(NOTICE_KEY) !== String(NOTICE_VERSION)) {
  $("noticeSheet").hidden = false;
  $("noticeOk").focus();
}
$("noticeOk").onclick = () => {
  localStorage.setItem(NOTICE_KEY, String(NOTICE_VERSION));
  $("noticeSheet").hidden = true;
};
$("noticeToggle").onclick = () => {
  const open = $("noticeFull").hidden;
  $("noticeFull").hidden = !open;
  $("noticeToggle").textContent = open ? "Notice ▴" : "Notice ▾";
  $("noticeToggle").setAttribute("aria-expanded", String(open));
};
$("versionLine").textContent = `Antenna Bearing · version ${VERSION} · updated ${
  new Date(`${UPDATED}T12:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`;

// ---- Start ----
try {
  const n = JSON.parse(localStorage.getItem(NUDGE_KEY) || "null");
  // Still the far end in use (e.g. after the page updated itself): keep its Undo.
  if (n && n.text === $("toInput").value && Number.isFinite(n.orig?.lat)) nudge = n;
  else localStorage.removeItem(NUDGE_KEY);
} catch { localStorage.removeItem(NUDGE_KEY); }
refreshSites();
startGps();
update();

// ---- Offline copy and updates ----
// When a new version has downloaded, switch to it straight away, unless
// you're part-way through typing or picking: then offer a button instead.
if ("serviceWorker" in navigator) {
  const hadCopy = !!navigator.serviceWorker.controller;   // false on the very first visit
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadCopy || reloading) return;
    const busy = document.activeElement?.matches("input, select, textarea") ||
      document.body.classList.contains("picking") ||
      (manualFrom && $("fromInput").value.trim());
    if (busy) { $("updateBar").hidden = false; return; }
    reloading = true;
    location.reload();
  });
  $("updateBtn").onclick = () => { reloading = true; location.reload(); };
  navigator.serviceWorker.register("sw.js").then((reg) => {
    // A Home Screen app is often brought back rather than reopened: check then too.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  }).catch(() => {});
}
