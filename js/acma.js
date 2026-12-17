// ACMA radio sites in Victoria: loads the two data files only when asked,
// then finds, filters and describes sites near a point. Everything runs on
// the device: no coordinates are sent anywhere.
//
// Data: Based on Australian Communications and Media Authority information.

export const LAYERS = {
  cell: { file: "data/vic-cellular.json", label: "Mobile towers" },
  lmr: { file: "data/vic-lmr-400.json", label: "400–520 MHz" },
};

export const DETAIL_FILE = "data/vic-cellular-detail.json";   // mobile tower bands, loaded on first tap

export const CARRIER_NAMES = { T: "Telstra", O: "Optus", V: "Vodafone (TPG)" };

const cache = new Map();   // layer -> Promise<{built, sites}>

/** Load a layer once and keep it. Sites come back in one shape for both layers. */
export function loadLayer(layer, fetchFn = fetch, retryMs = 1500) {
  if (!cache.has(layer)) {
    const get = () => fetchFn(LAYERS[layer].file)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    // One more try after a moment: weak signal often drops the first.
    const p = get()
      .catch(() => new Promise((ok) => setTimeout(ok, retryMs)).then(get))
      .then((json) => ({ built: json.built, sites: normalise(layer, json) }));
    p.catch(() => cache.delete(layer));   // let a later try fetch again
    cache.set(layer, p);
  }
  return cache.get(layer);
}

let detail = null;   // Promise of the band file, once asked for

/** Load the mobile tower band file once (one retry, like the site files). */
export function loadDetail(fetchFn = fetch, retryMs = 1500) {
  if (!detail) {
    const get = () => fetchFn(DETAIL_FILE)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    detail = get().catch(() => new Promise((ok) => setTimeout(ok, retryMs)).then(get));
    detail.catch(() => { detail = null; });
  }
  return detail;
}

/**
 * The bands one mobile carrier has on one antenna direction at a site.
 * az: the sector's direction, or null for antennas listed with no direction.
 * @returns {{mhz, width, h, model}[]} lowest frequency first (width in MHz, h in metres or null)
 */
export function bandsFor(json, siteId, who, az) {
  const rows = json?.sites?.[siteId]?.[who] || [];
  return rows
    .filter(([, , , , ...azs]) => (az == null ? azs.length === 0 : azs.includes(az)))
    .map(([mhz, width, h, m]) => ({ mhz, width, h: h ?? null, model: json.models[m] || "" }));
}

/** Turn a data file into site records: {layer, id, lat, lon, name, ...}. */
export function normalise(layer, json) {
  if (layer === "cell") {
    return json.sites.map((s) => ({
      layer, id: s.id, lat: s.lat, lon: s.lon, name: s.n, prec: s.p ?? 10,
      carriers: s.c, bands: s.b,
      // One entry per antenna direction: {who: "T", az, bw, h}
      // (bw: beam width in degrees, h: antenna height above ground in metres; null if not listed)
      sectors: Object.entries(s.s || {}).flatMap(([who, azs]) =>
        azs.map((az, i) => ({ who, az, bw: s.w?.[who]?.[i] ?? null, h: s.h?.[who]?.[i] ?? null }))),
    }));
  }
  return json.sites.map((s) => ({
    layer, id: s.id, lat: s.lat, lon: s.lon, name: s.n, prec: s.p ?? 10,   // prec: metres, 0 = unknown
    // {who: "Licensee name", mhz, tr: "T"|"R"|"", az: number|null, kind, bw: beam width or null,
    //  h: height above ground in metres or null, model: antenna make and model or ""}
    systems: s.x.map(([w, mhz, tr, az, k, bw, h, m]) => ({
      who: json.licensees[w], mhz, tr, az, kind: json.kinds[k], bw: bw ?? null, h: h ?? null, model: json.models?.[m] ?? "",
    })),
  }));
}

/** Rough distance in metres (spherical, good to ~0.5%): only for sorting and radius. */
export function quickDistance(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Sites within radiusM of `from`, nearest first, each with a `dist` in metres. */
export function nearby(sites, from, radiusM = 50000, limit = 200) {
  const dLat = radiusM / 111000;
  const dLon = radiusM / (111000 * Math.max(0.1, Math.cos((from.lat * Math.PI) / 180)));
  const out = [];
  for (const s of sites) {
    if (Math.abs(s.lat - from.lat) > dLat || Math.abs(s.lon - from.lon) > dLon) continue;
    const dist = quickDistance(from.lat, from.lon, s.lat, s.lon);
    if (dist <= radiusM) out.push({ ...s, dist });
  }
  out.sort((a, b) => a.dist - b.dist);
  return out.slice(0, limit);
}

/**
 * Does a site match the search text and carrier choice?
 * Text matches the site name, licensee or carrier name, or a frequency in MHz
 * ("450.5" matches 450.5125; "700" matches the 700 MHz band).
 * carriers: a Set of "T"/"O"/"V", or null for all (mobile towers only).
 */
export function matches(site, text = "", carriers = null) {
  if (site.layer === "cell" && carriers && !site.carriers.some((c) => carriers.has(c))) return false;
  const q = text.trim().toLowerCase();
  if (!q) return true;
  if (site.name.toLowerCase().includes(q)) return true;
  const freq = /^\d+(\.\d*)?$/.test(q) ? q.replace(/\.$/, "") : null;
  if (site.layer === "cell") {
    if (site.carriers.some((c) => CARRIER_NAMES[c].toLowerCase().includes(q))) return true;
    return !!freq && site.bands.some((b) => String(b).startsWith(freq));
  }
  return site.systems.some((x) =>
    x.who.toLowerCase().includes(q) || (freq && String(x.mhz).startsWith(freq)));
}

/** Smallest angle between two bearings, 0–180°. */
export function angleBetween(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/**
 * Is an antenna at the far end pointing at you?
 * backTrue: true bearing from the far end to you. az: the antenna's azimuth, or null.
 * @returns {{status: "toward"|"side"|"away"|"omni", off: number|null}}
 */
export function alignment(backTrue, az) {
  if (az == null) return { status: "omni", off: null };
  const off = angleBetween(backTrue, az);
  return { status: off <= 35 ? "toward" : off <= 90 ? "side" : "away", off };
}

/** Short words for an alignment. */
export function alignmentText({ status, off }) {
  if (status === "omni") return "Omni / unspecified";
  const deg = `${Math.round(off)}° off`;
  return status === "toward" ? `Toward you (${deg})` : status === "side" ? `To the side (${deg})` : `Away from you (${deg})`;
}

/** "450.5125 MHz" with no trailing zeros. */
export function fmtMHz(mhz) {
  return `${Number(mhz.toFixed(5))} MHz`;
}
