import { test, near } from "./harness.js";
import { declination } from "../js/wmm.js";
import { TEST_VALUES } from "./wmm2025_test_values.js";

// NOAA's published WMM2025 test points: [year, heightKm, lat, lon, declination].
test(`declination matches all NOAA test points (${TEST_VALUES.length})`, () => {
  for (const [year, h, lat, lon, decl] of TEST_VALUES) {
    // NOAA rounds to 0.01°, so a correct answer is within 0.005° (plus a hair).
    near(declination(lat, lon, year, h), decl, 0.0051,`at ${lat},${lon} h=${h} ${year}:`);
  }
});
