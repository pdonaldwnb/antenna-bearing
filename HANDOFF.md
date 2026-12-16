# Handoff: Antenna Bearing page (16 Dec 2026)

## Current Goal
A phone web page for lining up antennas: distance, plus true and magnetic bearing (and back bearing), from your GPS position to a far end, with a map. It's live and confirmed working on the user's iPhone.

## Completed
- Page built: GPS position (or typed in by hand), far end by paste, Google Maps link, saved site, or **Pick on map** (drag a satellite map under a crosshair).
- Calculations: WGS84 ellipsoid (Vincenty), matching Geoscience Australia's example to 1 mm. Magnetic from NOAA WMM2025, matching all 100 NOAA test points.
- Accuracy warning (±° from GPS accuracy, warning above 1°), back bearing using the far end's own declination, and same-point handling.
- Map with the straight path, Satellite/Street, Open in Google Maps. Works offline (service worker), except the map.
- New look: Teal daylight and dark "instrument" themes with a ☾/☀ switch (remembered), and a compass dial.
- Published on GitHub Pages: https://pdonaldwnb.github.io/antenna-bearing/ (repo github.com/pdonaldwnb/antenna-bearing). 36 browser checks pass, locally and live.

## Files/State
- Folder `C:\Projects\Antenna Bearing`, its own git repo, all work committed and pushed (last commit 250db92).
- Code: `index.html`, `css/style.css`, `js/` (`app.js` wiring, `geodesic.js`, `wmm.js` + `wmm2025.js`, `parse.js`, `calc.js`, `format.js`, `sites.js`, `map.js`, `picker.js`), `sw.js` (offline copy, cache `ab-v3`).
- Checks: serve the folder (`python -m http.server 8765`) and open `/tests/`.
- Design and plan: `docs/superpowers/specs/` and `docs/superpowers/plans/`. Mockups in `.mockups/` (not in git).
- This handoff note isn't committed.

## Key Constraints/Decisions
- Compass bearing only: no tilt or heights. The user sets the bearing with their own compass, so there's no live phone compass.
- Plain HTML/CSS/JS with no libraries or build step. Map tiles come from OpenStreetMap and Esri, with no account.
- Nothing the user enters leaves the device. Use made-up coordinates and site names in tests and examples.
- Commits use GitHub's no-reply email (set in the repo's local git config), never the user's real email.
- After any page change, bump `CACHE` in `sw.js` (and add new files to its list), or phones keep the old copy.
- Ask before committing and before publishing.

## Immediate Next Step
Nothing outstanding. The user will use it on jobs and ask for changes. **Before 2030:** replace `js/wmm2025.js` and its test values with NOAA's next magnetic model (WMM2030).
