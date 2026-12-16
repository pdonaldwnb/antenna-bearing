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
- **Offline:** after any page change, bump `CACHE` in `sw.js` and list any new file there.
- **Look:** Teal light theme and dark "instrument" theme, switched by the ☾/☀ button. Colours are CSS variables at the top of `css/style.css`.
- **Git:** commits use GitHub's no-reply email (local git config). Ask before committing and before publishing (pushing to `main` publishes).
- **2030:** WMM2025 expires on 1 Jan 2030. Replace `js/wmm2025.js` and `tests/wmm2025_test_values.js` from NOAA's next model.

## Commands
- Checks: `python -m http.server 8765` in this folder, then open `http://127.0.0.1:8765/tests/` (all must pass).
- GitHub: `C:\Program Files\GitHub CLI\gh.exe` (signed in as pdonaldwnb).
- The built-in browser pane can't store offline copies. Test offline use in headless Edge.
