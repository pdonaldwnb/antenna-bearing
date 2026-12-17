import { test, near, equal, assert } from "./harness.js";
import { project, unproject, drawTiles, fitZoom, renderMap, MAX_ZOOM } from "../js/map.js";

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

// Made-up point; tiles are only laid out, then removed before they load.
function tilesAt(style, zoom) {
  const div = document.createElement("div");
  const p = project(-37.5, 145.5, zoom);
  drawTiles(div, style, zoom, p.x - 150, p.y - 150, 300, 300, () => {});
  const imgs = [...div.querySelectorAll("img")];
  const out = { count: imgs.length, size: imgs[0].style.width, src: imgs[0].src };
  for (const i of imgs) i.removeAttribute("src");
  return out;
}

test("map zooms to 21", () => equal(MAX_ZOOM, 21));

test("satellite past zoom 19 enlarges zoom-19 tiles", () => {
  const t = tilesAt("satellite", 21);
  equal(t.size, "1024px", "tile size");
  assert(t.src.includes("/tile/19/"), `uses zoom 19 tiles: ${t.src}`);
  assert(t.count <= 4, "only a few tiles");
});

test("street past zoom 19 enlarges zoom-19 tiles", () => {
  const t = tilesAt("street", 20);
  equal(t.size, "512px", "tile size");
  assert(t.src.includes("org/19/"), `uses zoom 19 tiles: ${t.src}`);
});

test("tiles are normal size up to each source's own detail", () => {
  equal(tilesAt("satellite", 19).size, "256px");
  equal(tilesAt("street", 19).size, "256px");
});

test("automatic fit never zooms closer than 19", () => {
  equal(fitZoom({ lat: -37.5, lon: 145.5 }, { lat: -37.50001, lon: 145.50001 }, 400, 340), 19);
  assert(fitZoom({ lat: -37.5, lon: 145.5 }, { lat: -37.6, lon: 145.7 }, 400, 340) < 14, "a 20 km link fits further out");
});

// Made-up points. A real map on the page, driven with pointer events.
async function farEndMap() {
  const box = document.createElement("div");
  box.className = "map";
  box.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;overflow:hidden;touch-action:none";
  document.body.appendChild(box);
  const calls = [];
  const from = { lat: -37.80, lon: 145.00 }, to = { lat: -37.79, lon: 145.01 };
  renderMap(box, from, to, "street", null, (lat, lon, done) => { calls.push({ lat, lon, done }); return "live"; });
  const r = box.getBoundingClientRect();
  const far = box.querySelector("circle.far");
  const fx = r.left + +far.getAttribute("cx"), fy = r.top + +far.getAttribute("cy");
  const ev = (type, x, y) => box.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", clientX: x, clientY: y, bubbles: true, isPrimary: true }));
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const done = () => { for (const i of box.querySelectorAll("img")) i.removeAttribute("src"); box.remove(); };
  return { box, calls, to, fx, fy, ev, wait, done };
}

test("press and hold the Far end pin, then drag: the far end moves", async () => {
  const m = await farEndMap();
  try {
    m.ev("pointerdown", m.fx + 5, m.fy);
    await m.wait(550);
    assert(m.box.classList.contains("moving-far"), "pin picked up");
    equal(m.box.querySelector(".drag-pill")?.textContent.length > 0, true, "drag pill shown");
    m.ev("pointermove", m.fx + 45, m.fy - 30);
    await m.wait(50);
    equal(m.box.querySelector(".drag-pill").textContent, "live", "live text from the page");
    m.ev("pointerup", m.fx + 45, m.fy - 30);
    const last = m.calls[m.calls.length - 1];
    equal(last.done, true, "dropped");
    assert(last.lon > m.to.lon && last.lat > m.to.lat, "moved east and north");
    equal(m.box.classList.contains("moving-far"), false, "put down");
  } finally { m.done(); }
});

test("a quick drag from the Far end pin moves the map, not the pin", async () => {
  const m = await farEndMap();
  try {
    m.ev("pointerdown", m.fx, m.fy);
    m.ev("pointermove", m.fx + 60, m.fy);
    await m.wait(550);
    m.ev("pointerup", m.fx + 60, m.fy);
    equal(m.calls.length, 0, "far end unchanged");
    const far = m.box.querySelector("circle.far");
    near(+far.getAttribute("cx") + m.box.getBoundingClientRect().left, m.fx + 60, 1, "map panned with the finger");
  } finally { m.done(); }
});
