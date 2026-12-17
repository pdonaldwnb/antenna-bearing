# Handoff: Antenna Bearing page (17 Dec 2026)

## Current Goal
A phone web page for lining up antennas: distance, plus true and magnetic bearing (and back bearing), from your GPS position to a far end, with a map. It's live and confirmed working on the user's iPhone.

## Completed
- Page built: GPS position (or typed in by hand), far end by paste, Google Maps link, saved site, **Pick on map**, or **Nearby** ACMA site.
- Calculations: WGS84 ellipsoid (Vincenty), matching Geoscience Australia's example to 1 mm. Magnetic from NOAA WMM2025, matching all 100 NOAA test points.
- Accuracy warning, back bearing using the far end's own declination, same-point handling.
- Map with the straight path, Satellite/Street, Open in Google Maps. Works offline (service worker), except the map.
- Teal daylight and dark "instrument" themes with a ☾/☀ switch, and a compass dial.
- **ACMA sites in Victoria (17 Dec 2026):** Nearby list of mobile towers (Telstra/Optus/Vodafone) and 400–520 MHz sites, searchable by name, licensee, carrier or MHz. A "Full screen" slider moves the list between the To card and a full-screen view with a site map. A Site antennas card shows whether each antenna faces you. Site pins on the results map with Set as To. ACMA credit in the footer. Data rebuilt weekly (Mondays) by a GitHub Action; a manual run on 17 Dec worked.
- **Updates and offline (17 Dec 2026):** the page switches to a new version by itself when one has downloaded, or shows a "New version ready" button if you're typing. It also checks for updates when brought back from the background. Offline copy installs fresh files (`cache: "reload"`). Tested in headless Edge: offline page, bearings and both Nearby lists work with the server off; new versions are picked up.
- Published on GitHub Pages: https://pdonaldwnb.github.io/antenna-bearing/ (repo github.com/pdonaldwnb/antenna-bearing). 47 browser checks pass. Tested by the user on their iPhone.

- **Map (17 Dec 2026):** the results map can be dragged and zoomed (pinch, double-tap, wheel, + −) to zoom 21, with tiles enlarged past zoom 19 (satellite and street). GPS updates keep your view; **Fit** button, and it refits when the far end changes.
- **Fine-tune far end (17 Dec 2026):** press and hold the red Far end pin and drag; live bearing in a pill on the map, "Moved … m" note with Undo (kept across reloads), and an ACMA accuracy line under the map.
- **Notice (17 Dec 2026):** "Before you aim" sheet once on first open, full notice under **Notice** in the footer, version line from `js/version.js` (kept equal to `CACHE` by a test).
- **Sector cones (18 Dec 2026):** for a chosen ACMA site, cones for antennas facing you (real beam widths from ACMA), ticks for the rest, dashed ring for no direction, and a "Facing you" line under the map, with a Show slider to turn them off (remembered).
- **Site antennas detail (18 Dec 2026):** antenna height and beam width on each row; tap a row for its bands (mobile: separate band file loaded on first tap) or antenna model (400–520 MHz).

## Files/State
- Folder `C:\Projects\Claude Code Projects\Antenna Bearing`, its own git repo, on `main`, pushed.
- Code: `index.html`, `css/style.css`, `js/` (`app.js` wiring, `geodesic.js`, `wmm.js` + `wmm2025.js`, `parse.js`, `calc.js`, `format.js`, `sites.js`, `map.js`, `picker.js`, `acma.js`, `acma-ui.js`), `sw.js` (offline copy, cache `ab-v12`).
- ACMA data: `data/*.json`, built by `scripts/build-acma-vic.py`, updated by `.github/workflows/update-acma-data.yml`.
- Checks: serve the folder and open `/tests/`.
- Design and plan: `docs/superpowers/`. Mockups in `.mockups/` (not in git), including `acma-sites.html`.

## Key Constraints/Decisions
- Compass bearing only: no tilt or heights, no live phone compass.
- Plain HTML/CSS/JS with no libraries or build step.
- Nothing the user enters leaves the device. Made-up coordinates and names in tests and examples.
- ACMA data is under ACMA's own licence: keep the footer credit and keep private people's names out ("Private licensee").
- Commits use GitHub's no-reply email. Ask before committing and before publishing.
- After any page change, bump `CACHE` in `sw.js`. On the iPhone shortcut, a new version now shows on the next open with signal (before ab-v5 it needed a full close and reopen). Deleting the shortcut also deletes its saved sites.

## Possible Next Steps (none requested)
- (Amateur repeaters: not wanted, decided 17 Dec 2026. Keep them out.)
- **Before 2030:** replace `js/wmm2025.js` and its test values with NOAA's next magnetic model.
