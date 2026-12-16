// Read coordinates as Google Maps gives them: "-27.4698, 153.0251",
// "27.4698° S, 153.0251° E", or a Google Maps link.

const NUM = String.raw`[-+]?\d+(?:\.\d+)?`;

/** @returns {{lat: number, lon: number} | {error: string}} */
export function parseCoords(text) {
  const s = (text || "").trim();
  if (!s) return { error: "Enter coordinates, e.g. -27.4698, 153.0251" };

  // Google Maps links. The !3d…!4d… pair is the place itself; @ is the map view.
  const pin = s.match(new RegExp(`!3d(${NUM})!4d(${NUM})`));
  if (pin) return check(+pin[1], +pin[2]);
  const q = s.match(new RegExp(`[?&](?:q|query|ll|destination)=(${NUM}),\\s*(${NUM})`));
  if (q) return check(+q[1], +q[2]);
  const at = s.match(new RegExp(`@(${NUM}),(${NUM})`));
  if (at) return check(+at[1], +at[2]);

  // "27.4698° S, 153.0251° E" or "27.4698 S 153.0251 E"
  const hemi = s.match(new RegExp(`^(${NUM})\\s*°?\\s*([NS])[\\s,]+(${NUM})\\s*°?\\s*([EW])$`, "i"));
  if (hemi) {
    const lat = Math.abs(+hemi[1]) * (/s/i.test(hemi[2]) ? -1 : 1);
    const lon = Math.abs(+hemi[3]) * (/w/i.test(hemi[4]) ? -1 : 1);
    return check(lat, lon);
  }

  // "-27.4698, 153.0251"
  const pair = s.match(new RegExp(`^(${NUM})\\s*°?\\s*[,\\s]\\s*(${NUM})\\s*°?$`));
  if (pair) return check(+pair[1], +pair[2]);

  return { error: "Couldn't read those coordinates. Copy them from Google Maps, e.g. -27.4698, 153.0251" };
}

function check(lat, lon) {
  if (!(Math.abs(lat) <= 90)) {
    return { error: "Latitude must be between -90 and 90. Latitude comes first, e.g. -27.4698, 153.0251" };
  }
  if (!(Math.abs(lon) <= 180)) {
    return { error: "Longitude must be between -180 and 180." };
  }
  return { lat, lon };
}
