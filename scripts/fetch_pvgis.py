#!/usr/bin/env python3
"""Fetch hourly PV data for Ankara from PVGIS (EU Joint Research Centre) and write a small derived summary.

Source: PVGIS seriescalc API, https://re.jrc.ec.europa.eu/api/v5_2/seriescalc (radiation database SARAH2, meteo ERA5).
We keep only the 30 days around the simulated date (12 Nov - 12 Dec), 2015-2020, and write per-day aggregates plus a few
hourly mean profiles, not the raw hourly series. Run from the repository root:  python3 scripts/fetch_pvgis.py
"""
import json
import statistics
import sys
import urllib.request
from collections import defaultdict
from datetime import date

LAT, LON = 39.93, 32.86  # Ankara
YEARS = (2015, 2020)
URL = (
    "https://re.jrc.ec.europa.eu/api/v5_2/seriescalc?lat={lat}&lon={lon}&startyear={y0}&endyear={y1}"
    "&pvcalculation=1&peakpower=1&loss=14&angle=30&aspect=0&outputformat=json"
).format(lat=LAT, lon=LON, y0=YEARS[0], y1=YEARS[1])


def turbine_cf(ws10, hub_factor):
    """Capacity factor of the small turbine used in the simulation (cut-in 3, rated 11.5, cut-out 25 m/s), applied to the
    10 m wind with a hub-height factor (1.15 is the one the simulation uses; 1.4 is an optimistic ridge-site factor)."""
    v = ws10 * hub_factor
    vin, vr, vout = 3.0, 11.5, 25.0
    if v < vin or v >= vout:
        return 0.0
    if v >= vr:
        return 1.0
    return (v**3 - vin**3) / (vr**3 - vin**3)


def in_window(d: date) -> bool:
    return (d.month == 11 and d.day >= 12) or (d.month == 12 and d.day <= 12)


def main() -> None:
    with urllib.request.urlopen(URL, timeout=120) as r:
        raw = json.load(r)
    rows = raw["outputs"]["hourly"]
    days = defaultdict(list)
    for r in rows:
        ymd, hm = r["time"].split(":")
        d = date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:8]))
        if in_window(d):
            days[d].append((int(hm[:2]), r))
    out_days = []
    for d, hrs in sorted(days.items()):
        if len(hrs) != 24:
            continue
        p = [r["P"] for _, r in hrs]  # W per kWp, hourly mean
        g = [r["G(i)"] for _, r in hrs]
        t = [r["T2m"] for _, r in hrs]
        w = [r["WS10m"] for _, r in hrs]
        out_days.append(
            {
                "date": d.isoformat(),
                "yield_kwh_per_kwp": round(sum(p) / 1000.0, 3),
                "poa_kwh_m2": round(sum(g) / 1000.0, 3),
                "t_mean_c": round(statistics.mean(t), 2),
                "t_min_c": round(min(t), 2),
                "t_max_c": round(max(t), 2),
                "ws10_mean_ms": round(statistics.mean(w), 2),
                "ws10_max_ms": round(max(w), 2),
                "wind_cf_hub115": round(statistics.mean(turbine_cf(x, 1.15) for x in w), 4),
                "wind_cf_hub140": round(statistics.mean(turbine_cf(x, 1.4) for x in w), 4),
                "p_hourly_w": [round(x, 1) for x in p],
            }
        )
    out = {
        "source": "PVGIS seriescalc (EU JRC), radiation database " + raw["inputs"]["meteo_data"]["radiation_db"] + ", meteo " + raw["inputs"]["meteo_data"]["meteo_db"],
        "url": URL,
        "location": {"lat": LAT, "lon": LON, "elevation_m": raw["inputs"]["location"]["elevation"]},
        "system": {"peak_kw": 1.0, "loss_pct": 14.0, "tilt_deg": 30, "azimuth_deg": 0, "azimuth_note": "0 = south"},
        "window": "12 Nov - 12 Dec",
        "years": list(YEARS),
        "hour_note": "PVGIS stamps hour h at minute 10 and the value is the mean over that hour (local solar-ish time as UTC)",
        "retrieved": date.today().isoformat(),
        "days": out_days,
    }
    with open("data/pvgis-ankara-summary.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out_days)} days written, yield mean {statistics.mean(d['yield_kwh_per_kwp'] for d in out_days):.3f} kWh/kWp/day", file=sys.stderr)


if __name__ == "__main__":
    main()
