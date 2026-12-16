import { test, near, assert } from "./harness.js";
import { parseCoords } from "../js/parse.js";

const ok = (text) => () => {
  const r = parseCoords(text);
  assert(!r.error, `unexpected error: ${r.error}`);
  near(r.lat, -27.4698, 1e-9, "lat");
  near(r.lon, 153.0251, 1e-9, "lon");
};

test("plain pair with space", ok("-27.4698, 153.0251"));
test("plain pair without space", ok("-27.4698,153.0251"));
test("degree signs and hemisphere letters", ok("27.4698° S, 153.0251° E"));
test("hemisphere letters without degree signs", ok("27.4698 S 153.0251 E"));
test("Google Maps link with @", ok("https://www.google.com/maps/place/Example/@-27.4698,153.0251,17z/data=x"));
test("Google Maps link prefers !3d!4d over @", ok(
  "https://www.google.com/maps/place/Example/@-27.5000,153.1000,17z/data=!3m1!4b1!4m6!3m5!8m2!3d-27.4698!4d153.0251"));
test("Google Maps link with q=", ok("https://maps.google.com/?q=-27.4698,153.0251"));
test("surrounding whitespace", ok("  -27.4698 , 153.0251 \n"));

test("swapped values are rejected", () => {
  const r = parseCoords("153.0251, -27.4698");
  assert(r.error && /latitude/i.test(r.error), `expected latitude error, got ${JSON.stringify(r)}`);
});
test("longitude out of range is rejected", () => {
  const r = parseCoords("-27.4698, 193.0251");
  assert(r.error && /longitude/i.test(r.error), `expected longitude error, got ${JSON.stringify(r)}`);
});
test("empty text is rejected", () => assert(parseCoords("").error));
test("words are rejected", () => assert(parseCoords("hello").error));
test("a single number is rejected", () => assert(parseCoords("-27.4698").error));
