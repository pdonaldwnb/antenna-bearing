# Antenna Bearing page

A phone web page (iPhone/iPad, offline-capable) giving distance, true and magnetic bearing, and back bearing for lining up antennas. It's live at https://pdonaldwnb.github.io/antenna-bearing/ (GitHub Pages from `main`). `README.md` describes the features and how it works.

## Who I am working with
- The user is not a programmer. Use plain language and short replies. They use the page on site and ask Claude only to change it.
- Show looks as mockups before changing appearance. They choose from side-by-side options.

## Rules and decisions
- **Compass bearing only.** No tilt or heights. The user sets bearings with their own compass, so don't add a live phone compass.
- **No libraries and no build step.** Plain HTML/CSS/JS modules. The map is our own code over OpenStreetMap and Esri tiles.
- **Privacy:** nothing the user enters leaves the device. Tests and examples use made-up coordinates and site names.
- **Calculations are tested:** `geodesic.js` (Vincenty, WGS84) and `wmm.js` (WMM2025). Don't change them unless the task is about them.
- **Offline:** after any page change, bump `CACHE` in `sw.js` and `VERSION`/`UPDATED` in `js/version.js` together (`ab-v` + VERSION; a test checks), and list any new file in `sw.js`. The page switches to a new version by itself (or shows a "New version ready" button if you're typing); `sw.js` installs with `cache: "reload"` so it never stores GitHub Pages' cached old files.
- **Look:** Wireless Network Ballarat house style (since v13, 19 Dec 2026): navy #282261 header with the "WNB" lockup, lime #8CBE5A card heading bars with navy text (never white on lime), slate #62626F secondary text, pale lavender #EEEDF5 fields. Lime is for bars and symbols only; any green text uses dark green #4A7A26. Day look and dark-navy night look, switched by the ☾/☀ button. Colours are CSS variables at the top of `css/style.css`. System font only (no web fonts, so it works offline). Map pins stay blue (you) and red (far end), as the how-to guide says.
- **Git:** commits use GitHub's no-reply email (local git config). Ask before committing and before publishing (pushing to `main` publishes).
- **ACMA site data (Victoria):** `data/vic-cellular.json`, `data/vic-lmr-400.json` and `data/vic-cellular-detail.json` are made by `scripts/build-acma-vic.py` (Python standard library only) from ACMA's bulk register `https://cdn.acma.gov.au/rrl/spectra_rrl.zip`. The GitHub Action `.github/workflows/update-acma-data.yml` rebuilds them every Monday (or by hand) and commits only real changes. Don't hand-edit the JSON.
  - The register is under ACMA's own licence, **not CC BY**. Keep the credit "Based on Australian Communications and Media Authority information" in the footer, and never publish names of licensees who are people (client type 7): the script writes "Private licensee".
  - ACMA frequencies are in Hz. Real towers are often named "X km NNW of Town", so don't filter on "km of".
  - Left out on purpose: expired licences, ambulatory (portable) and amateur licences.
  - Page code: `js/acma.js` (loading, search, alignment; tested in `tests/acma.test.js`) and `js/acma-ui.js` (Nearby list in the To card or full screen via the slider, Site antennas card, map pins). The site files load only when first used.
- **Map:** `js/map.js` keeps the results map's view between redraws (GPS updates don't move it); it fits both points only on first draw, a new far end, or **Fit**. Zoom goes to 21: tiles are enlarged past each source's `maxNative` (satellite 19, street 19), as the user chose. Press and hold the Far end pin to drag it (`onFarEnd` in `renderMap`); `app.js` keeps a "Moved … m" note with Undo in localStorage `antennaBearing.nudge`. Site records carry ACMA's position accuracy (`p`: 100 = within 100 m, 0 = unknown, left out = within 10 m).
- **Sector cones (option C, chosen by the user):** for the chosen ACMA site, `js/sectors.js` (tested) works out sectors (same-carrier directions within 5° merged; facing = within 35°, as in the Site antennas card) and `acma-ui.js` draws them under the pins: full cones for facing sectors (1.2 × distance, 0.5–5 km), short ticks for others, a dashed ring for antennas with no direction. Beam widths come from ACMA's `antenna.csv` `H_BEAMWIDTH` (cell `w`, parallel to `s`; 6th LMR field), default 65°. The user chose a "Show" slider under the map (option A) to turn them off; saved as `sectors` in localStorage `antennaBearing.acma`, on by default.
- **Site antennas card (option B, chosen by the user):** each row shows antenna height (cell `h`, parallel to `s`; 7th LMR field) and beam width; tap a row to open it. Mobile tower bands (MHz, channel width, height, antenna model) come from `data/vic-cellular-detail.json` (`{site: {carrier: [[MHz, width, height, model index, az…]]}}`), loaded by `loadDetail` on first tap. 400–520 MHz rows show the antenna model (8th LMR field) and beam width. No 4G/5G, speed or capacity: ACMA doesn't list them.
- **Notice:** a "Before you aim" sheet shows once on first open (localStorage `antennaBearing.noticeSeen` = `NOTICE_VERSION`); the full notice is under **Notice** in the footer. The wording was agreed with the user: guide only, check coordinates, magnetic bearing on the compass (declination already applied), confirm by signal level, provided as is (Wireless Network Ballarat). Don't claim "internal only" or elevation angles: the page is public and compass-only.
- **2030:** WMM2025 expires on 1 Jan 2030. Replace `js/wmm2025.js` and `tests/wmm2025_test_values.js` from NOAA's next model.

## Commands
- Checks: `python -m http.server 8765` in this folder, then open `http://127.0.0.1:8765/tests/` (all must pass). On this PC that server sometimes cuts off the large `data/` files; if the Nearby list sticks on "Loading", test with a server that sends whole files instead.
- Rebuild the site data locally: `python scripts/build-acma-vic.py` (downloads ~70 MB), or `--zip FILE` for a copy already downloaded.
- GitHub: `C:\Program Files\GitHub CLI\gh.exe` (signed in as pdonaldwnb).
- The built-in browser pane can't store offline copies. Test offline use in headless Edge (Node isn't installed: drive Edge over its DevTools port from Python). Check the page still opens and Nearby lists load with the server off, and that a new `CACHE` version is picked up.
