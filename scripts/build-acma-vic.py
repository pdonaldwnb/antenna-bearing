#!/usr/bin/env python3
"""Build the Victorian ACMA site files the page uses.

Reads the ACMA Register of Radiocommunications Licences bulk download
(spectra_rrl.zip) and writes two small files:

  data/vic-cellular.json   mobile phone towers (Telstra, Optus, Vodafone/TPG)
  data/vic-lmr-400.json    400-520 MHz land mobile and fixed sites

Usage:
  python scripts/build-acma-vic.py                 # download the zip from ACMA
  python scripts/build-acma-vic.py --zip FILE.zip  # use a zip you already have

Only the Python standard library is used.

Licence: the ACMA register is used under ACMA's "Licence to use the Register of
Radiocommunications Licences" (LICENCE.TXT in the zip). It requires the words
"Based on Australian Communications and Media Authority information", and does
not allow the names of licensees who are private people to be passed on, so
those are written as "Private licensee".
"""

import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import tempfile
import urllib.request
import zipfile
from collections import Counter

RRL_URL = "https://cdn.acma.gov.au/rrl/spectra_rrl.zip"
ATTRIBUTION = "Based on Australian Communications and Media Authority information"

# Victoria, with a little margin past the border.
LAT_MIN, LAT_MAX = -39.2, -33.9
LON_MIN, LON_MAX = 140.9, 150.1

# Site names that describe an area, not a physical tower.
AREA_NAME = re.compile(
    r"\b(?:state|australia|victoria|vic)[\s-]*wide\b|^\s*within\b|\bwithin\s+\d+(?:\.\d+)?\s*km\b|\bitinerant\b",
    re.IGNORECASE,
)

PERSON_CLIENT_TYPE = "7"  # client_type.csv: 7 = Person
PRIVATE = "Private licensee"

# ---- Mobile phone towers ----
# (label, low MHz, high MHz). Checked in order; the first match wins.
CELL_BANDS = [
    (700, 703, 803),
    (850, 824, 890),
    (900, 890, 960),
    (1800, 1710, 1880),
    (2100, 1920, 2170),
    (2300, 2300, 2400),
    (2600, 2500, 2690),
    (3500, 3300, 3800),
]
CELL_LICENCE_TYPES = {"Spectrum", "PTS"}
CARRIERS = [  # (code, pattern on the licensee name)
    ("T", re.compile(r"\btelstra\b", re.I)),
    ("O", re.compile(r"\boptus\b", re.I)),
    ("V", re.compile(r"\b(?:vodafone|tpg)\b", re.I)),
]

# ---- 400-520 MHz ----
LMR_MIN_MHZ, LMR_MAX_MHZ = 400.0, 520.0
# (licence type, category) -> short kind shown on the page. Ambulatory
# (portable, roaming) licences and amateur stations are left out.
def lmr_kind(lic_type, category):
    cat = (category or "").lower()
    if lic_type == "Land Mobile":
        if cat.startswith("ambulatory"):
            return None
        if "cbrs" in cat:
            return "CB repeater"
        if "paging" in cat:
            return "Paging"
        return "Land mobile"
    if lic_type == "Fixed":
        if "multipoint" in cat:
            return "Point to multipoint"
        if "point to point" in cat:
            return "Point to point"
        return "Fixed"
    return None


def read_csv(zf, name):
    with zf.open(name) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline=""))


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def cell_band(mhz):
    for label, lo, hi in CELL_BANDS:
        if lo <= mhz <= hi:
            return label
    return None


def carrier_code(licensee):
    for code, pat in CARRIERS:
        if pat.search(licensee or ""):
            return code
    return None


def beamwidth(text):
    """Horizontal beam width in whole degrees, or None if not given."""
    b = number(text)
    return round(b) if b and 0 < b < 360 else None


def height(text):
    """Antenna height above ground in whole metres, or None if not given (ACMA often uses 0)."""
    h = number(text)
    return max(1, round(h)) if h and 0 < h < 1000 else None


def tidy(x):
    """778.0 -> 778, so the file stays small."""
    return int(x) if isinstance(x, float) and x.is_integer() else x


def model_name(row):
    """ "Make Model" of an antenna, or "" if unknown."""
    if not row:
        return ""
    make, model = " ".join(row["MANUFACTURER"].split()), " ".join(row["MODEL"].split())
    if make.upper() in ("NOTIONAL", "UNKNOWN", ""):
        make = ""
    return f"{make} {model}".strip()


def azimuth(text):
    a = number(text)
    if a is None:
        return None
    return round(a) % 360


def load_sites(zf):
    sites, dropped = {}, {"bounds": 0, "area": 0}
    for r in read_csv(zf, "site.csv"):
        if r["STATE"] != "VIC":
            continue
        lat, lon = number(r["LATITUDE"]), number(r["LONGITUDE"])
        if not lat or not lon or not (LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX):
            dropped["bounds"] += 1
            continue
        name = " ".join((r["NAME"] or "").split())
        if AREA_NAME.search(name):
            dropped["area"] += 1
            continue
        site = {"id": int(r["SITE_ID"]), "lat": round(lat, 5), "lon": round(lon, 5), "n": name}
        # ACMA's own position accuracy. "Within 10 metres" (most sites) is left out to keep files small.
        prec = (r.get("SITE_PRECISION") or "").lower()
        if "100" in prec:
            site["p"] = 100
        elif "10" not in prec:
            site["p"] = 0                               # unknown
        sites[r["SITE_ID"]] = site
    return sites, dropped


def build(zf):
    sites, dropped = load_sites(zf)
    licences = {}
    for r in read_csv(zf, "licence.csv"):
        if r["STATUS_TEXT"] == "Granted":
            licences[r["LICENCE_NO"]] = (r["CLIENT_NO"], r["LICENCE_TYPE_NAME"], r["LICENCE_CATEGORY_NAME"])
    clients = {}
    for r in read_csv(zf, "client.csv"):
        name = " ".join((r["LICENCEE"] or "").split())
        clients[r["CLIENT_NO"]] = PRIVATE if r["CLIENT_TYPE_ID"] == PERSON_CLIENT_TYPE else (name or "Unknown")

    antennas = {r["ANTENNA_ID"]: r for r in read_csv(zf, "antenna.csv")}
    widths = {k: beamwidth(r["H_BEAMWIDTH"]) for k, r in antennas.items()}
    models = {k: model_name(r) for k, r in antennas.items()}

    # site id -> {"c": set, "b": set, "s": {code: {az: Counter of beam widths}},
    #             "h": {code: {az: Counter of heights}}, "d": {code: {az or None: set of band details}}}
    cell = {}
    lmr = {}    # site id -> set of (licensee, MHz, T/R, az, kind, beam width, height, antenna model)
    for r in read_csv(zf, "device_details.csv"):
        site = sites.get(r["SITE_ID"])
        lic = licences.get(r["LICENCE_NO"])
        hz = number(r["FREQUENCY"])
        if not site or not lic or not hz:
            continue
        mhz = hz / 1e6
        client_no, lic_type, category = lic
        licensee = clients.get(client_no, "Unknown")

        if lic_type in CELL_LICENCE_TYPES and r["DEVICE_TYPE"] == "T":
            band, code = cell_band(mhz), carrier_code(licensee)
            if band and code:
                c = cell.setdefault(r["SITE_ID"], {"c": set(), "b": set(), "s": {}, "h": {}, "d": {}})
                c["c"].add(code)
                c["b"].add(band)
                az = azimuth(r["AZIMUTH"])
                h = height(r["HEIGHT"])
                if az is not None:
                    bw = widths.get(r["ANTENNA_ID"])
                    counts = c["s"].setdefault(code, {}).setdefault(az, Counter())
                    if bw:
                        counts[bw] += 1
                    hc = c["h"].setdefault(code, {}).setdefault(az, Counter())
                    if h:
                        hc[h] += 1
                # One line per band: (MHz, channel width MHz, height m, antenna model)
                band_line = (tidy(round(mhz, 3)), tidy(round((number(r["BANDWIDTH"]) or 0) / 1e6, 2)), h, models.get(r["ANTENNA_ID"], ""))
                c["d"].setdefault(code, {}).setdefault(band_line, set()).add(az)
                continue

        if LMR_MIN_MHZ <= mhz <= LMR_MAX_MHZ:
            kind = lmr_kind(lic_type, category)
            if kind:
                tr = r["DEVICE_TYPE"] if r["DEVICE_TYPE"] in ("T", "R") else ""
                az = azimuth(r["AZIMUTH"])
                lmr.setdefault(r["SITE_ID"], set()).add(
                    (licensee, round(mhz, 5), tr, az, kind, widths.get(r["ANTENNA_ID"]) if az is not None else None,
                     height(r["HEIGHT"]), models.get(r["ANTENNA_ID"], "")))

    return sites, dropped, cell, lmr


def typical(counts):
    """Most common beam width (the narrower one on a tie), or None."""
    if not counts:
        return None
    return min(counts, key=lambda b: (-counts[b], b))


def cellular_json(sites, cell, built):
    out = []
    order = {code: i for i, (code, _) in enumerate(CARRIERS)}
    for sid, c in cell.items():
        s = dict(sites[sid])
        s["c"] = sorted(c["c"], key=order.get)
        s["b"] = sorted(c["b"])
        carriers = sorted(c["s"].items(), key=lambda kv: order[kv[0]])
        s["s"] = {k: sorted(v) for k, v in carriers}
        # Beam width per azimuth, in the same order as "s" (the most common one; null if none listed).
        w = {k: [typical(v[az]) for az in sorted(v)] for k, v in carriers}
        if any(x is not None for ws in w.values() for x in ws):
            s["w"] = w
        # Antenna height per azimuth, same order (most common; null if none listed).
        hs = {k: [typical(c["h"].get(k, {}).get(az)) for az in sorted(v)] for k, v in carriers}
        if any(x is not None for xs in hs.values() for x in xs):
            s["h"] = hs
        out.append(s)
    out.sort(key=lambda s: s["id"])
    return {
        "v": 1, "built": built, "attribution": ATTRIBUTION, "source": RRL_URL,
        "carriers": {"T": "Telstra", "O": "Optus", "V": "Vodafone (TPG)"},
        "sites": out,
    }


def cellular_detail_json(cell, built):
    """Band by band, for the Site antennas card.
    {site id: {carrier: [[MHz, width MHz, height m or null, model index, azimuth, azimuth, ...]]}}
    Each band is listed once with every direction it is aimed (none listed: no direction)."""
    order = {code: i for i, (code, _) in enumerate(CARRIERS)}
    models = sorted({d[3] for c in cell.values() for bands in c["d"].values() for d in bands})
    mi = {m: i for i, m in enumerate(models)}
    out = {}
    for sid in sorted(cell, key=lambda x: int(x) if x.isdigit() else x):
        out[sid] = {
            code: sorted(([d[0], d[1], d[2], mi[d[3]], *sorted(a for a in azs if a is not None)] for d, azs in bands.items()),
                         key=lambda x: (x[0], x[1], -1 if x[2] is None else x[2], x[3], x[4:]))
            for code, bands in sorted(cell[sid]["d"].items(), key=lambda kv: order[kv[0]])
        }
    return {"v": 1, "built": built, "attribution": ATTRIBUTION, "source": RRL_URL, "models": models, "sites": out}


def lmr_json(sites, lmr, built):
    names = sorted({e[0] for entries in lmr.values() for e in entries})
    kinds = sorted({e[4] for entries in lmr.values() for e in entries})
    models = sorted({e[7] for entries in lmr.values() for e in entries})
    ni = {n: i for i, n in enumerate(names)}
    ki = {k: i for i, k in enumerate(kinds)}
    mi = {m: i for i, m in enumerate(models)}
    out = []
    for sid, entries in lmr.items():
        s = dict(sites[sid])
        # [licensee index, MHz, "T"/"R", azimuth or null, kind index, beam width or null,
        #  height m or null, antenna model index]
        s["x"] = sorted(([ni[e[0]], e[1], e[2], e[3], ki[e[4]], e[5], e[6], mi[e[7]]] for e in entries),
                        # Sort on every field, so the order never changes between runs.
                        key=lambda x: (names[x[0]], x[1], x[2], -1 if x[3] is None else x[3], x[4],
                                       -1 if x[5] is None else x[5], -1 if x[6] is None else x[6], x[7]))
        out.append(s)
    out.sort(key=lambda s: s["id"])
    return {
        "v": 1, "built": built, "attribution": ATTRIBUTION, "source": RRL_URL,
        "licensees": names, "kinds": kinds, "models": models, "sites": out,
    }


def write(path, obj):
    """Write obj as compact JSON. If only the build date would change, keep the old file."""
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
        if {**old, "built": None} == {**obj, "built": None}:
            return os.path.getsize(path)
    except (OSError, ValueError):
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    return os.path.getsize(path)


def download(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "antenna-bearing-data-build"})
    with urllib.request.urlopen(req, timeout=600) as resp, open(dest, "wb") as f:
        while chunk := resp.read(1 << 20):
            f.write(chunk)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--zip", help="spectra_rrl.zip already downloaded (default: download from ACMA)")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"))
    args = ap.parse_args()

    tmp = None
    path = args.zip
    if not path:
        tmp = tempfile.TemporaryDirectory()
        path = os.path.join(tmp.name, "spectra_rrl.zip")
        print(f"Downloading {RRL_URL} …", flush=True)
        download(RRL_URL, path)

    built = dt.date.today().isoformat()
    with zipfile.ZipFile(path) as zf:
        sites, dropped, cell, lmr = build(zf)
    if tmp:
        tmp.cleanup()

    # A sanity check so a broken download never replaces good files.
    if len(cell) < 500 or len(lmr) < 200:
        sys.exit(f"Too few sites (cellular {len(cell)}, 400-520 MHz {len(lmr)}): not writing files.")

    n1 = write(os.path.join(args.out, "vic-cellular.json"), cellular_json(sites, cell, built))
    n2 = write(os.path.join(args.out, "vic-lmr-400.json"), lmr_json(sites, lmr, built))
    n3 = write(os.path.join(args.out, "vic-cellular-detail.json"), cellular_detail_json(cell, built))
    print(f"VIC sites kept {len(sites)}, dropped outside Victoria {dropped['bounds']}, area-wide {dropped['area']}")
    print(f"vic-cellular.json: {len(cell)} sites, {n1 // 1024} KB")
    print(f"vic-lmr-400.json: {len(lmr)} sites, {n2 // 1024} KB")
    print(f"vic-cellular-detail.json: {len(cell)} sites, {n3 // 1024} KB")


if __name__ == "__main__":
    main()
