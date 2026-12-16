# Antenna Bearing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single offline-capable web page for iPhone/iPad giving distance, true and magnetic bearing (and back bearing) from the device's GPS position to pasted Google Maps coordinates, with a map of the path.

**Architecture:** Plain HTML/CSS/JavaScript ES modules, no build step and no third-party libraries. Pure calculation modules (geodesic, WMM, parsing, formatting) are separate from the page wiring so they can be tested alone. A service worker caches the page for offline use; map tiles are fetched live and the map degrades gracefully offline.

**Tech Stack:** HTML, CSS, JavaScript (ES2020 modules), Service Worker, Web App Manifest. Tests run in a browser page (`tests/index.html`) with a tiny in-repo assert harness (no Node on this machine). Local server: `python -m http.server`.

**Spec:** `docs/superpowers/specs/2026-12-16-antenna-bearing-design.md`

## Global Constraints
- Runs in iOS Safari (iPhone and iPad); installable to the Home Screen.
- Works offline after first load, except the map.
- Nothing the user enters leaves the device (only map tile requests go out).
- Distances/bearings on the WGS84 ellipsoid. Magnetic = true − declination (east positive), WMM2025, valid 2025.0–2030.0.
- Bearings shown as three digits to 0.1° (`047.3°`); distance in km, or metres under 1 km.
- Warning when bearing uncertainty exceeds 1°.
- Made-up coordinates and site names only in examples and tests.
- Look: high contrast, bearings largest text, large tap targets, dark version via `prefers-color-scheme`, amber = poor GPS, green = settled.

## Review Focus
1. Coordinates pasted with degree signs and N/S/E/W letters (`27.4698° S, 153.0251° E`) → parsed correctly (Task 2 test).
2. Latitude/longitude out of range, e.g. swapped values with |lat| > 90 → rejected with a message, never a wrong bearing (Task 2 test).
3. Both points the same or under 1 m apart → no bearing shown, "points are the same" (Task 3 test).
4. Magnetic bearing wraps past 0°/360° (true 003°, declination +10.5° E) → 352.5°, never negative (Task 3 test).
5. GPS refused or unavailable → clear message, manual entry offered; offline → map says "Map needs signal", results unaffected (Task 6 check).

---

### Task 1: Geodesic and magnetic model

**Files:**
- Create: `js/geodesic.js`, `js/wmm.js`, `js/wmm2025.js` (coefficients from NOAA `WMM.COF`)
- Create: `tests/index.html`, `tests/harness.js`, `tests/geodesic.test.js`, `tests/wmm.test.js`
- Create: `.claude/launch.json` (static server on port 8765)

**Interfaces:**
- Produces: `inverse(lat1, lon1, lat2, lon2) -> {distance: metres, azi1: deg 0–360, azi2: deg 0–360 (back bearing, i.e. far end to start)}` (Vincenty on WGS84).
- Produces: `declination(lat, lon, decimalYear, heightKm = 0) -> degrees east positive`; `WMM_VALID_FROM = 2025.0`, `WMM_VALID_UNTIL = 2030.0`; `decimalYear(date: Date) -> number`.

- [ ] Step 1: Tests. Geoscience Australia's Flinders Peak (−37°57′03.72030″, 144°25′29.52440″) → Buninyong (−37°39′10.15610″, 143°55′35.38390″): distance 54 972.271 m ±0.001, azi1 306°52′05.37″ ±0.0001°, azi2 127°10′25.07″ ±0.0001°. Zero-distance input returns distance 0. WMM: every row of NOAA's `WMM2025_TestValues.txt` declination within 0.01°.
- [ ] Step 2: Open `tests/index.html` in the browser; tests fail (modules missing).
- [ ] Step 3: Implement both modules (spherical-harmonic sum to degree 12 with Schmidt semi-normalised Legendre functions, geodetic → geocentric conversion, as in NOAA's WMM report).
- [ ] Step 4: Tests pass.

### Task 2: Coordinate parsing

**Files:** Create `js/parse.js`, `tests/parse.test.js`

**Interfaces:**
- Produces: `parseCoords(text) -> {lat, lon} | {error: string}`

- [ ] Step 1: Tests: `"-27.4698, 153.0251"`; `"-27.4698,153.0251"`; `"27.4698° S, 153.0251° E"`; a link `https://www.google.com/maps/place/.../@-27.4698,153.0251,17z/...`; a link with `!3d-27.4698!4d153.0251` (preferred over `@` when both present); `?q=-27.4698,153.0251` all give lat −27.4698, lon 153.0251. `"153.0251, -27.4698"` → error mentioning latitude. `""` and `"hello"` → error.
- [ ] Step 2: Run, fail. Step 3: Implement. Step 4: Run, pass.

### Task 3: Link calculation and formatting

**Files:** Create `js/calc.js`, `js/format.js`, `tests/calc.test.js`

**Interfaces:**
- Consumes: `inverse`, `declination`, `decimalYear`.
- Produces: `computeLink(from {lat,lon}, to {lat,lon}, accuracyM, date) -> {samePoint: bool, distance, trueBearing, magBearing, declFrom, backTrue, backMag, declTo, uncertaintyDeg, modelExpired: bool}`. `uncertaintyDeg = atan2(accuracyM, distance)` in degrees; `samePoint` when distance < 1 m.
- Produces: `fmtBearing(deg) -> "047.3°"` (360.0 shows as `000.0°`), `fmtDistance(m) -> "850 m" | "12.4 km" | "1.23 km"` (2 decimals under 10 km), `fmtDecl(deg) -> "10.5° E" | "3.2° W"`, `fmtUncertainty(deg) -> "±0.3°"`.

- [ ] Step 1: Tests: magnetic wrap (true 3.0, decl +10.5 → 352.5) via a `toMagnetic(trueDeg, decl)` helper exported from `calc.js`; samePoint case; uncertainty 5 m over 200 m ≈ 1.43°; `modelExpired` true for 1 Jan 2030; format cases above.
- [ ] Step 2: Run, fail. Step 3: Implement. Step 4: Run, pass.

### Task 4: Page, GPS and saved sites

**Files:** Create `index.html`, `css/style.css`, `js/app.js`, `js/sites.js`, `tests/sites.test.js`

**Interfaces:**
- Produces: `sites.js`: `listSites() -> [{name, lat, lon}]`, `saveSite(name, lat, lon)` (same name replaces), `deleteSite(name)`; storage key `antennaBearing.sites` in `localStorage`.
- `app.js` uses `navigator.geolocation.watchPosition` with `enableHighAccuracy: true`. "Settled" = last 3 readings each ≤ 10 m accuracy. Shows accuracy, amber above 10 m, green when settled. "Type instead" switches From to a text box parsed with `parseCoords`. Results recompute on every reading or input change. Warning line when `uncertaintyDeg > 1` or `modelExpired`.

- [ ] Step 1: `sites` tests (save, replace, delete, survives reload of module).
- [ ] Step 2–4: Fail, implement, pass. Build the page to the layout in the design; check by eye in the browser with a faked position.

### Task 5: Map

**Files:** Create `js/map.js`

**Interfaces:**
- Produces: `renderMap(container, from, to, style: "satellite" | "street")` — a static fitted map: picks the largest zoom where both points fit with a margin, lays out 256 px tiles (street: OpenStreetMap; satellite: Esri World Imagery), draws both markers and the straight line in SVG, shows attribution. `+`/`−` buttons change zoom about the midpoint. On tile load failure shows "Map needs signal".
- Google Maps button: `https://www.google.com/maps/search/?api=1&query=<lat>,<lon>` for the far end.

- [ ] Step 1: Check in browser: both markers visible at sensible zoom for a 200 m and a 50 km link; switch styles; offline (block network) shows the message.

### Task 6: Offline and Home Screen

**Files:** Create `sw.js`, `manifest.webmanifest`, `icons/icon-180.png`, `icons/icon-512.png`; modify `index.html` (manifest link, `apple-touch-icon`, `apple-mobile-web-app-capable`, service-worker registration).

- [ ] Step 1: Service worker precaches every page file (versioned cache name `ab-v1`), serves cache-first, never caches map tiles.
- [ ] Step 2: Check: load once, go offline, reload; page and results work, map shows the message. GPS refused → message and manual entry visible.

### Task 7: Hosting

- [ ] Step 1: With the user's OK and their GitHub account, create a public repo and enable GitHub Pages; confirm the https address loads on the iPhone and location works.
- [ ] Step 2: `README.md` with the address, how to add to the Home Screen, and the 2030 model update note.
