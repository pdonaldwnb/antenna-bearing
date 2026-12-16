import { test, near } from "./harness.js";
import { project, unproject } from "../js/map.js";

test("map position round trip at street level", () => {
  const p = project(-27.4698, 153.0251, 18);
  const q = unproject(p.x, p.y, 18);
  near(q.lat, -27.4698, 1e-9, "lat");
  near(q.lon, 153.0251, 1e-9, "lon");
});

test("map position round trip near the date line", () => {
  const q = unproject(...Object.values(project(-45.1, 179.9, 10)), 10);
  near(q.lat, -45.1, 1e-9, "lat");
  near(q.lon, 179.9, 1e-9, "lon");
});

test("one pixel at zoom 19 is well under a metre", () => {
  const p = project(-27.4698, 153.0251, 19);
  const q = unproject(p.x + 1, p.y, 19);
  near((q.lon - 153.0251) * 111320 * Math.cos(-27.4698 * Math.PI / 180), 0.26, 0.02, "metres per pixel");
});
