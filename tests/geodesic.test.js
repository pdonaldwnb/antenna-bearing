import { test, near, equal } from "./harness.js";
import { inverse } from "../js/geodesic.js";

const dms = (d, m, s) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);

// Geoscience Australia's published example: Flinders Peak to Buninyong.
test("Flinders Peak to Buninyong matches published values", () => {
  const r = inverse(
    dms(-37, 57, 3.7203), dms(144, 25, 29.5244),
    dms(-37, 39, 10.1561), dms(143, 55, 35.3839),
  );
  near(r.distance, 54972.271, 0.001, "distance");
  near(r.azi1, dms(306, 52, 5.37), 0.0001, "forward azimuth");
  near(r.azi2, dms(127, 10, 25.07), 0.0001, "back azimuth");
});

test("same point gives zero distance", () => {
  const r = inverse(-27.4698, 153.0251, -27.4698, 153.0251);
  equal(r.distance, 0, "distance");
});

test("due north and back south", () => {
  const r = inverse(-27.5, 153.0, -27.4, 153.0);
  near(r.azi1, 0, 1e-9, "forward");
  near(r.azi2, 180, 1e-9, "back");
});

test("due east has back bearing near west", () => {
  const r = inverse(-27.5, 153.0, -27.5, 153.1);
  near(r.azi1, 90, 0.05, "forward");
  near(r.azi2, 270, 0.05, "back");
});
