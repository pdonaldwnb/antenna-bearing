// "Pick on map": a full-screen map with a crosshair in the middle. Drag and
// zoom until the crosshair sits on the far end, then tap "Use this spot".

import { MAX_ZOOM, SOURCES, project, unproject, drawTiles, offlineNotice } from "./map.js";

const MIN_ZOOM = 3;

/**
 * @param {{start?: {lat,lon}, you?: {lat,lon}, style?: "satellite"|"street"}} opts
 * @returns {Promise<{lat: number, lon: number} | null>} null if cancelled
 */
export function openPicker({ start = null, you = null, style = "satellite" } = {}) {
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.className = "picker";
    root.innerHTML = `
      <div class="picker-bar">
        <button type="button" class="link" data-act="cancel">Cancel</button>
        <div class="seg" role="group" aria-label="Map style">
          <button type="button" data-style="satellite">Satellite</button>
          <button type="button" data-style="street">Street</button>
        </div>
      </div>
      <div class="picker-map">
        <div class="picker-layer"></div>
        <div class="crosshair" aria-hidden="true"></div>
        <div class="zoom">
          <button type="button" data-zoom="1" aria-label="Zoom in">+</button>
          <button type="button" data-zoom="-1" aria-label="Zoom out">−</button>
        </div>
        <div class="attrib"></div>
      </div>
      <div class="picker-foot">
        <div class="picker-hint">Move the map until the crosshair is on the far end.</div>
        <div class="picker-coords"></div>
        <button type="button" class="primary" data-act="use">Use this spot</button>
      </div>`;
    document.body.appendChild(root);
    document.body.classList.add("picking");

    const mapEl = root.querySelector(".picker-map");
    const layer = root.querySelector(".picker-layer");
    const coordsEl = root.querySelector(".picker-coords");

    const centre0 = start || you || { lat: -26, lon: 134 };
    let zoom = start ? 17 : you ? 16 : 4;
    let { x: cx, y: cy } = project(centre0.lat, centre0.lon, zoom);

    const size = () => ({ w: mapEl.clientWidth, h: mapEl.clientHeight });

    function centre() {
      return unproject(cx, cy, zoom);
    }

    function showCoords() {
      const c = centre();
      coordsEl.textContent = `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`;
    }

    function render() {
      const { w, h } = size();
      const left = cx - w / 2, top = cy - h / 2;
      layer.style.transform = "";
      layer.replaceChildren();
      drawTiles(layer, style, zoom, left, top, w, h,
        () => layer.appendChild(offlineNotice("Map needs signal to pick a spot. You can still type or paste coordinates.")));
      if (you) {
        const p = project(you.lat, you.lon, zoom);
        const dot = document.createElement("div");
        dot.className = "you-dot";
        dot.style.left = `${p.x - left}px`;
        dot.style.top = `${p.y - top}px`;
        dot.title = "You";
        layer.appendChild(dot);
      }
      root.querySelector(".attrib").innerHTML = SOURCES[style].attrib;
      for (const b of root.querySelectorAll(".seg button")) b.classList.toggle("on", b.dataset.style === style);
      showCoords();
    }

    function setZoom(z) {
      z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
      const f = 2 ** (z - zoom);
      cx *= f; cy *= f; zoom = z;
      render();
    }

    // ---- Dragging and pinching (pointer events cover touch and mouse) ----
    const pointers = new Map();
    let drag = null;    // {x, y, dx, dy}
    let pinch = null;   // {d0, s}
    let lastTap = 0;

    const dist = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    mapEl.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      mapEl.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        const now = Date.now();
        if (now - lastTap < 300) { drag = null; setZoom(zoom + 1); }
        lastTap = now;
      } else if (pointers.size === 2) {
        finishDrag();
        pinch = { d0: dist(), s: 1 };
      }
    });

    mapEl.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        pinch.s = dist() / pinch.d0;
        layer.style.transform = `scale(${pinch.s})`;
      } else if (drag) {
        drag.dx = e.clientX - drag.x;
        drag.dy = e.clientY - drag.y;
        layer.style.transform = `translate(${drag.dx}px, ${drag.dy}px)`;
        const c = unproject(cx - drag.dx, cy - drag.dy, zoom);
        coordsEl.textContent = `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`;
      }
    });

    function finishDrag() {
      if (drag && (drag.dx || drag.dy)) {
        cx -= drag.dx; cy -= drag.dy;
        render();
      }
      drag = null;
    }

    const up = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) {
          const dz = Math.round(Math.log2(pinch.s));
          pinch = null;
          pointers.clear();
          if (dz) setZoom(zoom + dz); else render();
        }
      } else if (pointers.size === 0) {
        finishDrag();
      }
    };
    mapEl.addEventListener("pointerup", up);
    mapEl.addEventListener("pointercancel", up);

    mapEl.addEventListener("wheel", (e) => {
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 1 : -1));
    }, { passive: false });

    // ---- Buttons ----
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.zoom) setZoom(zoom + Number(b.dataset.zoom));
      else if (b.dataset.style) { style = b.dataset.style; render(); }
      else if (b.dataset.act === "cancel") close(null);
      else if (b.dataset.act === "use") close(centre());
    });

    const onKey = (e) => { if (e.key === "Escape") close(null); };
    const onResize = () => render();
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);

    function close(result) {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.classList.remove("picking");
      root.remove();
      resolve(result);
    }

    render();
  });
}
