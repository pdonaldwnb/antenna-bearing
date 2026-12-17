import { test, equal, near, assert } from "./harness.js";
import { destination, sectorPolygon, coneRadius, siteSectors, DEFAULT_BEAMWIDTH } from "../js/sectors.js";
import { inverse } from "../js/geodesic.js";

// Made-up site.
const C = { lat: -37.6, lon: 145.2 };

test("destination goes the right distance and direction", () => {
  const p = destination(C.lat, C.lon, 90, 2000);
  const r = inverse(C.lat, C.lon, p.lat, p.lon);
  near(r.distance, 2000, 6, "distance m");
  near(r.azi1, 90, 0.2, "bearing");
});

test("sector polygon is closed at the centre and spans the beam", () => {
  const poly = sectorPolygon(C.lat, C.lon, 240, 65, 1500);
  equal(poly[0], poly[poly.length - 1], "starts and ends at the centre");
  near(poly[0].lat, C.lat, 1e-12);
  const first = inverse(C.lat, C.lon, poly[1].lat, poly[1].lon);
  const last = inverse(C.lat, C.lon, poly[poly.length - 2].lat, poly[poly.length - 2].lon);
  near(first.azi1, 240 - 32.5, 0.2, "first edge");
  near(last.azi1, 240 + 32.5, 0.2, "last edge");
  near(first.distance, 1500, 5, "radius");
});

test("sector across north wraps cleanly", () => {
  const poly = sectorPolygon(C.lat, C.lon, 0, 40, 1000);
  const a = inverse(C.lat, C.lon, poly[1].lat, poly[1].lon).azi1;
  near((a + 360) % 360, 340, 0.2, "first edge at 340°");
});

test("cone reaches past you, between 500 m and 5 km", () => {
  equal(coneRadius(100), 500);
  equal(coneRadius(2000), 2400);
  equal(coneRadius(9000), 5000);
});

test("site sectors: merged per carrier, facing ones first, beam widths kept", () => {
  const cell = { layer: "cell", sectors: [
    { who: "T", az: 0, bw: 65 }, { who: "T", az: 120, bw: 65 }, { who: "T", az: 238, bw: 35 }, { who: "T", az: 242, bw: 65 },
    { who: "O", az: 210, bw: null }, { who: "O", az: 90, bw: null },
  ] };
  const { sectors, omni } = siteSectors([cell], 223);
  equal(omni, false);
  equal(sectors.length, 5, "238° and 242° merged");
  const t = sectors.find((s) => s.who === "T" && s.facing);
  equal(t.az, 240, "merged direction");
  equal(t.bw, 65, "widest of the merged beams");
  equal(sectors[0].who, "O", "nearest first");
  equal(sectors[0].bw, DEFAULT_BEAMWIDTH, "no width listed: default");
  equal(sectors[0].inBeam, true);
  equal(sectors.filter((s) => s.facing).length, 2);
});

test("site sectors: merging works across north", () => {
  const { sectors } = siteSectors([{ layer: "cell", sectors: [{ who: "V", az: 358, bw: 60 }, { who: "V", az: 2, bw: 60 }] }], 0);
  equal(sectors.length, 1);
  assert(sectors[0].az === 0, `merged at 0°, got ${sectors[0].az}`);
});

test("400–520 MHz: directional and omni antennas", () => {
  const lmr = { layer: "lmr", systems: [
    { az: null, bw: null }, { az: 45, bw: 35 }, { az: 45, bw: 35 },
  ] };
  const { sectors, omni } = siteSectors([lmr], 200);
  equal(omni, true, "has an omni antenna");
  equal(sectors.length, 1);
  equal(sectors[0].who, "L");
  equal(sectors[0].facing, false, "points away");
});

test("a narrow beam can face you yet miss you", () => {
  const { sectors } = siteSectors([{ layer: "lmr", systems: [{ az: 100, bw: 15 }] }], 120);
  equal(sectors[0].facing, true, "within 35°");
  equal(sectors[0].inBeam, false, "but outside a 15° beam");
});
