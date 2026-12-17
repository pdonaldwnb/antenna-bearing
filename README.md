# Antenna Bearing

A web page for lining up antennas. It takes your position from the phone's GPS (or typed in), and the far end's coordinates pasted from Google Maps. It shows:

- the distance
- the true and magnetic bearing to point along
- the back bearing from the far end (true and magnetic, using the magnetic correction at that end)
- how far out the bearing could be, given the GPS accuracy, with a warning above ±1°
- a map with both points and the straight path between them, plus an "Open in Google Maps" button

It runs on iPhone and iPad and works with no signal once it has been opened once. Only the map needs signal. Nothing you enter leaves the device.

## Using it

1. Open the page's address in Safari.
2. Tap **Share › Add to Home Screen**. It then opens like an app.
   When the page has been changed, it updates itself the next time you open it with signal. If you're part-way through typing, a **New version ready** button appears instead: tap it when you're ready.
3. Allow location when asked. Wait for **✓ settled** next to your position.
4. Set the far end, either way:
   - **Pick on map:** drag and zoom the satellite map (pinch, double-tap, or the + and − buttons) until the crosshair is on the far end, then tap **Use this spot**. This needs signal.
   - **Type or paste:** copy the coordinates from Google Maps (press and hold the spot, for example `-27.4698, 153.0251`) and tap **Paste**. A full Google Maps link works too, but the short `maps.app.goo.gl` share links don't, because they don't contain the coordinates.
5. Read off the magnetic bearing and set it on your compass.

- **Notice:** on first open a short "Before you aim" notice appears: tap **I understand**. It comes back only if its wording changes. The full notice is also under **Notice** in the footer, with the page's version and date.
- **Light / dark:** the round ☾ / ☀ button at the top switches between the light (teal) look for daytime and the dark look for dawn, dusk and night. The page remembers your choice. On first use it follows the phone's own setting.
- **Compass dial:** the needle points along the magnetic bearing, and the big number under it is what you set on your compass.
- **Type instead:** enter your own position by hand when GPS is poor. A Wi-Fi-only iPad has no GPS.
- **Saved sites:** keep far-end sites by name on this device.
- **Nearby (Victoria):** pick the far end from ACMA's list of radio sites near you. Choose **Mobile towers** (filter by Telstra, Optus or Vodafone) or **400–520 MHz** (land mobile and fixed links), or search by site name, licensee, carrier or frequency (e.g. `450.51`). Tap a site to use it. The **Full screen** switch shows the list full screen with a map of the sites instead of inside the To card; the page remembers your choice.
- **Site antennas:** after choosing a site, a card lists its antennas and says whether each points toward you, to the side, or away, from the direction in the ACMA licence. Antennas with no direction show as *Omni / unspecified*. Each row also shows the antenna's height above ground and beam width. Tap a row to open it: for mobile towers, every band on that antenna with its channel width and the antenna make and model (loaded the first time you tap, then kept for offline use); for 400–520 MHz sites, the antenna model and beam width. Check on site: licence records can be out of date.
- **The map:** drag it around, and zoom with pinch, double-tap, the mouse wheel or + and −, down to rooftop level (zoom 21; beyond the imagery's own detail the picture is enlarged, so it gets softer). Your GPS updating doesn't move the map. **Fit** shows both points again; choosing a new far end fits automatically.
- **Fine-tune the far end:** if the red Far end pin isn't quite on the mast, press and hold it, then drag it there. The bearing updates as you move it (shown on the map while you drag). A note under the map says how far you moved it, with **Undo**; **Save** keeps the corrected spot. For ACMA sites the note under the map also says when ACMA only knows the position to within 100 m, or not at all.
- **Antenna sectors:** when the far end is an ACMA site, the map shows which way its antennas point. Antennas facing you (within 35°) are drawn as coloured cones reaching just past you, using each antenna's beam width from the licence (65° if none is listed). The others are short coloured ticks, and antennas with no direction get a dashed purple ring. Colours: Telstra blue, Optus green, Vodafone red, 400–520 MHz purple. The line under the map names the facing sectors and says whether you are inside the beam. An "Antenna sectors · Show" slider turns them off and on; the page remembers your choice.
- **Sites on the map:** the **● Mobile** and **■ 400–520** buttons on the map show nearby sites as pins. Tap a pin, then **Set as To**.

## How it works

- Distance and bearings are calculated on the WGS84 ellipsoid (Vincenty's method). They match Geoscience Australia's Flinders Peak–Buninyong example to 1 mm.
- Magnetic declination comes from NOAA's World Magnetic Model 2025 (`js/wmm2025.js`). It matches all 100 of NOAA's test points.
- Magnetic bearing = true bearing − declination (east positive).
- `sw.js` keeps a copy of the page on the device for offline use. The site lists are kept too, once used.
- The site lists (`data/vic-cellular.json`, `data/vic-lmr-400.json`, and the mobile tower band list `data/vic-cellular-detail.json`) are made from ACMA's Register of Radiocommunications Licences by `scripts/build-acma-vic.py`. A GitHub Action (`.github/workflows/update-acma-data.yml`) rebuilds them every Monday, or when run by hand from the repository's **Actions** tab. Only granted licences at real Victorian sites are kept; portable (ambulatory) and amateur licences are left out. Names of licensees who are private people are shown as "Private licensee", as ACMA's licence requires. Tower and licence data: Based on Australian Communications and Media Authority information.

## Updating

- **Any change to the page:** raise `VERSION` (and the `UPDATED` date) in `js/version.js` and `CACHE` in `sw.js` to match (`ab-v` + the version), so phones pick up the new version. A check in `tests/` fails if they differ. To show the notice to everyone again after changing its wording, raise `NOTICE_VERSION`.
- **Before 2030:** the magnetic model expires at the start of 2030, and from then on the page shows a warning. Replace `js/wmm2025.js` with the next model from NOAA (https://www.ncei.noaa.gov/products/world-magnetic-model), and update the test values.

## Checks

Serve the folder (`python -m http.server 8765`) and open `http://127.0.0.1:8765/tests/` in a browser. All checks should pass.
