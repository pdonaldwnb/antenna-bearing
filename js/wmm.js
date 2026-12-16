// Magnetic declination from the World Magnetic Model (WMM2025), following
// the method in NOAA's WMM technical report. Coefficients are in wmm2025.js.

import { EPOCH, COEFFS } from "./wmm2025.js";

export const WMM_VALID_FROM = 2025.0;
export const WMM_VALID_UNTIL = 2030.0;

const N = 12;            // model degree
const RE = 6371.2;       // geomagnetic reference radius, km
const A = 6378.137;      // WGS84 semi-major axis, km
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

// Schmidt semi-normalisation factors, applied once to the coefficients.
const S = [];
for (let n = 0; n <= N; n++) {
  S[n] = [];
  for (let m = 0; m <= n; m++) {
    if (n === 0) S[n][m] = 1;
    else if (m === 0) S[n][m] = (S[n - 1][0] * (2 * n - 1)) / n;
    else S[n][m] = S[n][m - 1] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
  }
}

/** Decimal year, e.g. 1 July 2027 ≈ 2027.5. */
export function decimalYear(date) {
  const y = date.getUTCFullYear();
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return y + (date.getTime() - start) / (end - start);
}

/** Declination in degrees, east positive. heightKm above the ellipsoid. */
export function declination(lat, lon, year, heightKm = 0) {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lon * Math.PI) / 180;
  const dt = year - EPOCH;

  // Geodetic to geocentric (spherical) coordinates.
  const sinPhi = Math.sin(phi);
  const rc = A / Math.sqrt(1 - E2 * sinPhi * sinPhi);
  const p = (rc + heightKm) * Math.cos(phi);
  const z = (rc * (1 - E2) + heightKm) * sinPhi;
  const r = Math.hypot(p, z);
  const phiC = Math.asin(z / r);

  // Legendre functions in colatitude (Gauss normalised; S converts them).
  const ct = Math.sin(phiC);     // cos(colatitude)
  const st = Math.cos(phiC);     // sin(colatitude)
  const P = [[1]], dP = [[0]];
  for (let n = 1; n <= N; n++) {
    P[n] = []; dP[n] = [];
    for (let m = 0; m <= n; m++) {
      if (m === n) {
        P[n][m] = st * P[n - 1][m - 1];
        dP[n][m] = st * dP[n - 1][m - 1] + ct * P[n - 1][m - 1];
      } else {
        const k = n === 1 ? 0 : ((n - 1) ** 2 - m * m) / ((2 * n - 1) * (2 * n - 3));
        const p2 = n >= 2 && m <= n - 2 ? P[n - 2][m] : 0;
        const d2 = n >= 2 && m <= n - 2 ? dP[n - 2][m] : 0;
        P[n][m] = ct * P[n - 1][m] - k * p2;
        dP[n][m] = ct * dP[n - 1][m] - st * P[n - 1][m] - k * d2;
      }
    }
  }

  let X = 0, Y = 0, Z = 0;
  for (const [n, m, g0, h0, gd, hd] of COEFFS) {
    const g = (g0 + gd * dt) * S[n][m];
    const h = (h0 + hd * dt) * S[n][m];
    const ar = (RE / r) ** (n + 2);
    const cm = Math.cos(m * lambda), sm = Math.sin(m * lambda);
    X += ar * (g * cm + h * sm) * dP[n][m];
    Y += ar * m * (g * sm - h * cm) * P[n][m];
    Z -= ar * (n + 1) * (g * cm + h * sm) * P[n][m];
  }
  Y = st !== 0 ? Y / st : 0;

  // Rotate from geocentric back to geodetic north.
  const psi = phiC - phi;
  const Xg = X * Math.cos(psi) - Z * Math.sin(psi);
  return (Math.atan2(Y, Xg) * 180) / Math.PI;
}
