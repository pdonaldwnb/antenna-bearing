// Antenna sectors at a chosen ACMA site, for drawing on the map:
// which way each antenna points, how wide its beam is, and whether it faces you.

import { angleBetween, alignment } from "./acma.js";

export const DEFAULT_BEAMWIDTH = 65;   // a typical panel antenna, when ACMA lists no width
const MERGE_DEG = 5;                   // directions this close (same carrier) are one sector
const R = 6371008.8;                   // mean Earth radius, m

/** Point reached going distM metres from (lat, lon) on bearingDeg (sphere; fine for drawing). */
export function destination(lat, lon, bearingDeg, distM) {
  const r = Math.PI / 180, d = distM / R, b = bearingDeg * r, p1 = lat * r;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = lon * r + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 / r, lon: ((l2 / r + 540) % 360) - 180 };
}

/**
 * A closed wedge: [centre, ...points along the arc, centre], each {lat, lon}.
 * az: true bearing of the beam's centre. bw: beam width (az ± bw/2).
 */
export function sectorPolygon(lat, lon, az, bw = DEFAULT_BEAMWIDTH, radiusM = 1000, stepDeg = 2) {
  const centre = { lat, lon };
  const n = Math.max(2, Math.ceil(bw / stepDeg));
  const arc = [];
  for (let i = 0; i <= n; i++) arc.push(destination(lat, lon, az - bw / 2 + (bw * i) / n, radiusM));
  return [centre, ...arc, centre];
}

/** Cone length: a little past you (1.2 × the distance), kept between 500 m and 5 km. */
export function coneRadius(distanceM) {
  return Math.min(5000, Math.max(500, 1.2 * distanceM));
}

/**
 * Sectors at a site, from its site records (both files may list it).
 * backTrue: true bearing from the site to you.
 * @returns {{sectors: {who, az, bw, off, facing, inBeam}[], omni: boolean}}
 *   who: "T" | "O" | "V" for mobile carriers, "L" for 400–520 MHz.
 *   bw: beam width (ACMA's, or DEFAULT_BEAMWIDTH). facing: "toward you" as in the
 *   Site antennas card (within 35°). inBeam: you are inside the beam width.
 */
export function siteSectors(records, backTrue) {
  const raw = [];
  let omni = false;
  for (const rec of records) {
    if (rec.layer === "cell") {
      if (!rec.sectors.length) omni = true;
      for (const s of rec.sectors) raw.push({ who: s.who, az: s.az, bw: s.bw });
    } else {
      for (const x of rec.systems) {
        if (x.az == null) omni = true;
        else raw.push({ who: "L", az: x.az, bw: x.bw });
      }
    }
  }
  // Merge directions a few degrees apart (e.g. two bands on one panel).
  const groups = [];
  for (const s of raw.sort((a, b) => a.az - b.az)) {
    const g = groups.find((g) => g.who === s.who && angleBetween(g.az, s.az) <= MERGE_DEG);
    if (g) {
      g.sum += ((s.az - g.first + 540) % 360) - 180;   // offset from the group's first direction
      g.n++;
      g.az = (g.first + g.sum / g.n + 360) % 360;
      if (s.bw) g.bw = Math.max(g.bw || 0, s.bw);
    } else {
      groups.push({ who: s.who, first: s.az, az: s.az, sum: 0, n: 1, bw: s.bw || null });
    }
  }
  const sectors = groups.map(({ who, az, bw }) => {
    const width = bw || DEFAULT_BEAMWIDTH;
    const { status, off } = alignment(backTrue, az);
    return { who, az: Math.round(az) % 360, bw: width, off, facing: status === "toward", inBeam: off <= width / 2 };
  });
  sectors.sort((a, b) => a.off - b.off);
  return { sectors, omni };
}
