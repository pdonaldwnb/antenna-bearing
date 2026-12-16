# Handoff: Antenna Bearing page (17 Dec 2026)

## Current Goal
A phone web page for lining up antennas: distance, plus true and magnetic bearing (and back bearing), from your GPS position to a far end, with a map. It's live and confirmed working on the user's iPhone.

## Completed
- Page built: GPS position (or typed in by hand), far end by paste, Google Maps link, saved site, **Pick on map**, or **Nearby** ACMA site.
- Calculations: WGS84 ellipsoid (Vincenty), matching Geoscience Australia's example to 1 mm. Magnetic from NOAA WMM2025, matching all 100 NOAA test points.
- Accuracy warning, back bearing using the far end's own declination, same-point handling.
- Map with the straight path, Satellite/Street, Open in Google Maps. Works offline (service worker), except the map.
- Teal daylight and dark "instrument" themes with a ☾/☀ switch, and a compass dial.
- **ACMA sites in Victoria (17 Dec 2026):** Nearby list of mobile towers (Telstra/Optus/Vodafone) and 400–520 MHz sites, searchable by name, licensee, carrier or MHz. A "Full screen" slider moves the list between the To card and a full-screen view with a site map. A Site antennas card shows whether each antenna faces you. Site pins on the results map with Set as To. ACMA credit in the footer. Data rebuilt monthly by a GitHub Action (first scheduled run 2 Jan 2027; a manual run on 17 Dec worked).
- Published on GitHub Pages: https://pdonaldwnb.github.io/antenna-bearing/ (repo github.com/pdonaldwnb/antenna-bearing). 47 browser checks pass. Tested by the user on their iPhone.

## Files/State
- Folder `C:\Projects\Claude Code Projects\Antenna Bearing`, its own git repo, on `main`, pushed.
- Code: `index.html`, `css/style.css`, `js/` (`app.js` wiring, `geodesic.js`, `wmm.js` + `wmm2025.js`, `parse.js`, `calc.js`, `format.js`, `sites.js`, `map.js`, `picker.js`, `acma.js`, `acma-ui.js`), `sw.js` (offline copy, cache `ab-v4`).
- ACMA data: `data/*.json`, built by `scripts/build-acma-vic.py`, updated by `.github/workflows/update-acma-data.yml`.
- Checks: serve the folder and open `/tests/`.
- Design and plan: `docs/superpowers/`. Mockups in `.mockups/` (not in git), including `acma-sites.html`.

## Key Constraints/Decisions
- Compass bearing only: no tilt or heights, no live phone compass.
- Plain HTML/CSS/JS with no libraries or build step.
- Nothing the user enters leaves the device. Made-up coordinates and names in tests and examples.
- ACMA data is under ACMA's own licence: keep the footer credit and keep private people's names out ("Private licensee").
- Commits use GitHub's no-reply email. Ask before committing and before publishing.
- After any page change, bump `CACHE` in `sw.js`. On the iPhone shortcut, a new version shows after opening it with signal, then fully closing and reopening it. Deleting the shortcut also deletes its saved sites.

## Possible Next Steps (none requested)
- Confirm offline use (flight mode) with the site lists.
- Page reloads itself when an update arrives (offered, not done).
- Weekly instead of monthly data checks; amateur repeaters (left out on purpose).
- **Before 2030:** replace `js/wmm2025.js` and its test values with NOAA's next magnetic model.
