import { test, near, equal, assert } from "./harness.js";
import { computeLink, toMagnetic } from "../js/calc.js";
import { fmtBearing, fmtDistance, fmtDecl, fmtUncertainty } from "../js/format.js";

test("magnetic bearing wraps below zero", () => near(toMagnetic(3.0, 10.5), 352.5, 1e-9));
test("magnetic bearing wraps above 360", () => near(toMagnetic(355.0, -10.0), 5.0, 1e-9));
test("magnetic bearing with east declination", () => near(toMagnetic(47.3, 10.5), 36.8, 1e-9));

const when = new Date(Date.UTC(2027, 0, 1));

test("same point is flagged and has no bearing", () => {
  const r = computeLink({ lat: -27.4698, lon: 153.0251 }, { lat: -27.4698, lon: 153.0251 }, 5, when);
  equal(r.samePoint, true, "samePoint");
});

test("uncertainty from GPS accuracy and distance", () => {
  // About 200 m due north.
  const r = computeLink({ lat: -27.5, lon: 153.0 }, { lat: -27.4982, lon: 153.0 }, 5, when);
  equal(r.samePoint, false, "samePoint");
  near(r.uncertaintyDeg, Math.atan2(5, r.distance) * 180 / Math.PI, 1e-9, "uncertainty");
  assert(r.uncertaintyDeg > 1, "should exceed 1° for 5 m over 200 m");
});

test("magnetic results use each end's own declination", () => {
  const r = computeLink({ lat: -27.5, lon: 153.0 }, { lat: -27.0, lon: 152.0 }, 5, when);
  near(r.magBearing, toMagnetic(r.trueBearing, r.declFrom), 1e-9, "forward");
  near(r.backMag, toMagnetic(r.backTrue, r.declTo), 1e-9, "back");
  equal(r.modelExpired, false, "modelExpired");
});

test("model flagged as expired from 2030", () => {
  const r = computeLink({ lat: -27.5, lon: 153.0 }, { lat: -27.0, lon: 152.0 }, 5, new Date(Date.UTC(2030, 0, 1)));
  equal(r.modelExpired, true, "modelExpired");
});

test("bearing format", () => {
  equal(fmtBearing(47.3), "047.3°");
  equal(fmtBearing(5), "005.0°");
  equal(fmtBearing(359.96), "000.0°");
  equal(fmtBearing(306.868), "306.9°");
});
test("distance format", () => {
  equal(fmtDistance(850.4), "850 m");
  equal(fmtDistance(1234), "1.23 km");
  equal(fmtDistance(12400), "12.4 km");
});
test("declination format", () => {
  equal(fmtDecl(10.53), "10.5° E");
  equal(fmtDecl(-3.2), "3.2° W");
});
test("uncertainty format", () => equal(fmtUncertainty(0.27), "±0.3°"));
