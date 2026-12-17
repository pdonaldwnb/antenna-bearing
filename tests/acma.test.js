import { test, equal, near, assert } from "./harness.js";
import { normalise, nearby, matches, alignment, angleBetween, quickDistance, fmtMHz, loadLayer, bandsFor, loadDetail } from "../js/acma.js";

// Made-up sites and licensees.
const CELL = {
  built: "2026-01-01",
  sites: [
    { id: 1, lat: -37.80, lon: 145.00, n: "Example Hill Tower", c: ["T", "O"], b: [700, 1800], s: { T: [0, 120, 240], O: [90] },
      w: { T: [65, 65, 33], O: [null] }, h: { T: [30, 30, 31], O: [null] } },
    { id: 2, lat: -37.90, lon: 145.10, n: "Sample Rooftop", c: ["V"], b: [850, 2100], s: {}, p: 100 },
    { id: 3, lat: -36.00, lon: 147.00, n: "Far Away Mast", c: ["T"], b: [3500], s: { T: [180] } },
  ],
};
const LMR = {
  built: "2026-01-01",
  licensees: ["Acme Water Pty Ltd", "Private licensee"],
  kinds: ["Land mobile", "Point to point"],
  models: ["", "Acme Yagi 9"],
  sites: [
    { id: 10, lat: -37.81, lon: 145.01, n: "Reservoir Site", x: [[0, 450.5125, "T", null, 0], [0, 460.5125, "R", 200, 1, 35, 18, 1]] },
    { id: 11, lat: -37.85, lon: 145.05, n: "Farm Shed", x: [[1, 477.0, "T", null, 0]], p: 0 },
  ],
};
const cell = normalise("cell", CELL);
const lmr = normalise("lmr", LMR);
const from = { lat: -37.80, lon: 145.00 };
const same = (a, b, msg) => equal(JSON.stringify(a), JSON.stringify(b), msg);

test("mobile tower sites have carriers, bands and one sector per direction", () => {
  equal(cell[0].name, "Example Hill Tower");
  equal(cell[0].sectors.length, 4);
  equal(cell[0].sectors[3].who, "O");
  equal(cell[1].sectors.length, 0);
});

test("beam width and antenna height per sector, null when not listed", () => {
  same(cell[0].sectors[2], { who: "T", az: 240, bw: 33, h: 31 });
  same(cell[0].sectors[3], { who: "O", az: 90, bw: null, h: null });
  equal(cell[2].sectors[0].h, null, "older files without heights");
  equal(lmr[0].systems[1].h, 18);
  equal(lmr[0].systems[1].model, "Acme Yagi 9");
  equal(lmr[0].systems[0].h, null);
  equal(lmr[0].systems[0].model, "");
});

test("bands for one sector, and for antennas with no direction", () => {
  const D = { models: ["Make A Panel", "Make B Panel"], sites: { 1: { T: [
    [778, 20, 30, 0, 0, 120], [1825, 40, 31, 1, 240], [2100, 10, null, 0], [3500, 60, 30, 1, 0, 120, 240],
  ] } } };
  same(bandsFor(D, 1, "T", 0).map((b) => b.mhz), [778, 3500]);
  same(bandsFor(D, 1, "T", 240), [{ mhz: 1825, width: 40, h: 31, model: "Make B Panel" }, { mhz: 3500, width: 60, h: 30, model: "Make B Panel" }]);
  same(bandsFor(D, 1, "T", null), [{ mhz: 2100, width: 10, h: null, model: "Make A Panel" }]);
  same(bandsFor(D, 1, "O", 0), [], "carrier not there");
  same(bandsFor(D, 99, "T", 0), [], "site not there");
});

test("band file is fetched once", async () => {
  let n = 0;
  const fake = () => { n++; return Promise.resolve({ ok: true, json: () => Promise.resolve({ models: [], sites: {} }) }); };
  await loadDetail(fake, 1);
  await loadDetail(fake, 1);
  equal(n, 1);
});

test("400–520 MHz sites carry licensee names and kinds", () => {
  equal(lmr[0].systems[0].who, "Acme Water Pty Ltd");
  equal(lmr[0].systems[1].kind, "Point to point");
  equal(lmr[0].systems[1].az, 200);
});

test("nearby keeps sites in range, nearest first", () => {
  const n = nearby(cell, from, 30000);
  equal(n.length, 2);
  equal(n[0].id, 1);
  near(n[1].dist, quickDistance(-37.8, 145.0, -37.9, 145.1), 1);
});

test("quick distance is close to the ellipsoid figure", () => {
  // ~14.1 km on WGS84 between these made-up points.
  near(quickDistance(-37.8, 145.0, -37.9, 145.1) / 1000, 14.1, 0.2, "km");
});

test("search by site name, carrier, band and licensee", () => {
  assert(matches(cell[0], "hill"), "site name");
  assert(matches(cell[0], "optus"), "carrier");
  assert(matches(cell[0], "700"), "band");
  assert(!matches(cell[1], "700"), "band not there");
  assert(matches(lmr[0], "acme"), "licensee");
  assert(!matches(lmr[1], "acme"), "other licensee");
});

test("search by frequency in MHz", () => {
  assert(matches(lmr[0], "450.51"), "start of a frequency");
  assert(matches(lmr[0], "460"), "receive frequency");
  assert(!matches(lmr[0], "451"), "different frequency");
  assert(matches(lmr[1], "477."), "trailing point");
});

test("carrier filter applies to mobile towers only", () => {
  const onlyV = new Set(["V"]);
  assert(!matches(cell[0], "", onlyV), "T/O tower hidden");
  assert(matches(cell[1], "", onlyV), "V tower shown");
  assert(matches(lmr[0], "", onlyV), "400–520 site not affected");
});

test("angle between bearings wraps around north", () => {
  equal(angleBetween(350, 10), 20);
  equal(angleBetween(10, 350), 20);
  equal(angleBetween(90, 270), 180);
});

test("antenna alignment", () => {
  equal(alignment(100, 120).status, "toward");
  equal(alignment(100, 170).status, "side");
  equal(alignment(100, 300).status, "away");
  equal(alignment(5, 355).status, "toward");
  equal(alignment(100, null).status, "omni");
});

test("frequencies shown without trailing zeros", () => {
  equal(fmtMHz(450.5125), "450.5125 MHz");
  equal(fmtMHz(477), "477 MHz");
});

test("a layer is fetched once, and again after a failure", async () => {
  let calls = 0;
  const bad = () => { calls++; return Promise.resolve({ ok: false, status: 404 }); };
  let failed = false;
  try { await loadLayer("cell", bad, 0); } catch { failed = true; }
  assert(failed, "first load fails");
  equal(calls, 2, "tried twice");
  const good = () => { calls++; return Promise.resolve({ ok: true, json: () => Promise.resolve(CELL) }); };
  const a = await loadLayer("cell", good);
  const b = await loadLayer("cell", good);
  equal(calls, 3);
  equal(a, b);
  equal(a.sites.length, 3);
});

test("ACMA position accuracy: within 10 m unless the file says 100 m or unknown", () => {
  equal(cell[0].prec, 10);
  equal(cell[1].prec, 100);
  equal(lmr[0].prec, 10);
  equal(lmr[1].prec, 0);
});
