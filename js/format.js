// How numbers are shown on the page.

export function fmtBearing(deg) {
  let r = Math.round(deg * 10) / 10;
  if (r >= 360) r -= 360;
  return r.toFixed(1).padStart(5, "0") + "°";
}

export function fmtDistance(m) {
  if (m < 1000) return `${Math.round(m)} m`;
  if (m < 10000) return `${(m / 1000).toFixed(2)} km`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function fmtDecl(deg) {
  return `${Math.abs(deg).toFixed(1)}° ${deg >= 0 ? "E" : "W"}`;
}

export function fmtUncertainty(deg) {
  return `±${deg.toFixed(1)}°`;
}
