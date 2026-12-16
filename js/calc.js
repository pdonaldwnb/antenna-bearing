// Everything shown for one link: distance, bearings both ways, and how far
// the bearing could be out given the GPS accuracy.

import { inverse } from "./geodesic.js";
import { declination, decimalYear, WMM_VALID_UNTIL } from "./wmm.js";

/** True bearing to magnetic, declination east positive. Result 0–360. */
export function toMagnetic(trueDeg, decl) {
  return (((trueDeg - decl) % 360) + 360) % 360;
}

export function computeLink(from, to, accuracyM, date = new Date()) {
  const year = decimalYear(date);
  const modelExpired = year >= WMM_VALID_UNTIL;
  const g = inverse(from.lat, from.lon, to.lat, to.lon);
  if (g.distance < 1) return { samePoint: true, distance: g.distance, modelExpired };

  const declFrom = declination(from.lat, from.lon, year);
  const declTo = declination(to.lat, to.lon, year);
  return {
    samePoint: false,
    distance: g.distance,
    trueBearing: g.azi1,
    magBearing: toMagnetic(g.azi1, declFrom),
    declFrom,
    backTrue: g.azi2,
    backMag: toMagnetic(g.azi2, declTo),
    declTo,
    uncertaintyDeg: (Math.atan2(accuracyM || 0, g.distance) * 180) / Math.PI,
    modelExpired,
  };
}
