# Antenna Bearing page — design (short)

Date: 16 Dec 2026. Status: approved by the user, 16 Dec 2026.

## Intent
A web page for lining up antennas on site. The user stands at the antenna, gets their position from the phone's GPS, pastes the far end's coordinates from Google Maps, and reads the distance and the compass bearing to point at, both true and magnetic.

## Goals
- Runs in Safari on iPhone and iPad and can be added to the Home Screen like an app.
- "From" position: the device's location, taken with one tap, with its accuracy shown (for example ±5 m).
- "To" position: coordinates pasted from Google Maps (`-27.4698, 153.0251`).
- Results: distance, true bearing, magnetic bearing. Large text, readable outdoors.
- Works with no mobile signal once it has been opened once.

## Non-goals
- No up/down tilt, heights or terrain. Compass bearing only.
- No live phone compass. The user reads the bearing and uses their own compass (phone compasses are thrown off by steel towers and vehicles).
- No coordinate formats other than Google Maps' decimal degrees.
- No Google-hosted map inside the page (it would need a Google Cloud billing account and API key).
- No App Store app.
- No accounts and no server. Nothing the user enters leaves the device.

## Anti-goals (a failure even if it works)
- A wrong magnetic bearing given without warning, for example from an out-of-date magnetic model.
- Hiding a poor GPS fix. Accuracy must always be visible.
- Needing signal on site.

## Constraints
- iOS only shares location with pages on a secure (https) address.
- Wi-Fi-only iPads have no GPS. Their location can be poor or missing away from Wi-Fi.
- The magnetic model (WMM2025) is valid from 2025 to 2030 and then needs replacing.

## Approaches considered
1. **Self-contained web page (chosen).** All maths runs on the device, including the World Magnetic Model, and it works offline after the first load. It is free to host. Trade-off: the model needs refreshing in 2030.
2. Web page calling an online declination service. Needs signal every time, and the official service needs an API key. Rejected for remote sites.
3. Native iOS app. Needs a Mac, an Apple developer membership (about A$150 a year) and App Store review. Too much overhead for one screen.

## Decisions
- User's: after calculating, show both points on a map: (a) a map inside the page with both points and the straight-line path between them, switchable between satellite and street view, using free map sources with no account (OpenStreetMap, free satellite imagery); (b) an "Open in Google Maps" button. Both need signal; when offline the map says so and the results still work.
- User's: self-contained web page, hosted (iOS needs it); current location from the device; destination from Google Maps coordinates; compass bearing only, read off the page and set with the user's own compass; iPhone and iPad.
- **Claude's proposed additions (please check):**
  - Back bearing from the far end (true and magnetic, using the far end's own declination), for the crew there.
  - Bearing uncertainty from GPS accuracy and link length, for example "±0.3°", with a warning when it exceeds 1°.
  - Position keeps updating and shows when the fix has settled.
  - Saved far-end sites, named and stored on the device only.
- **Claude's calls (please check):**
  - Hosting on GitHub Pages (free, https).
  - Distance and bearing measured on the true shape of the Earth (WGS84 ellipsoid), not a perfect sphere.
  - Magnetic bearing = true bearing − magnetic declination (east positive). The declination itself is also shown.
  - Bearings shown to 0.1° as three digits (047.3°). Distance in km, or in metres under 1 km.
  - The "To" box also accepts a Google Maps link containing coordinates.
  - A fallback: "From" coordinates can be typed in by hand when GPS is poor (for example on a Wi-Fi-only iPad).
  - The page warns once the magnetic model is past its valid date.
  - Lives in its own folder, `C:\Projects\Antenna Bearing`, separate from the DNP3 Translator. Examples and tests use made-up coordinates.

## Look (Claude's calls, the user to adjust after trying it)
High contrast for sunlight (dark text on light), bearings as the largest text, large tap targets, a dark version that follows the device's dark mode, and colour only for status (amber for poor GPS, green for a settled fix).

## Look update (user's choice, from mockups)
Light "Teal" look (teal-to-blue gradient panel for the bearing, soft cards) and dark "instrument" look (dark navy, amber bearing), switched by a round ☾/☀ button. The choice is remembered, and the default follows the phone's setting. A compass dial with a needle along the magnetic bearing sits in the main panel, with the magnetic bearing as the big number.

## Left to the builder
Exact layout, how offline caching is done, and test cases (checked against published geodesic and NOAA declination values).
