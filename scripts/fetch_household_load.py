#!/usr/bin/env python3
"""Fetch measured household load data and write a small derived summary for validating the simulated home loads.

Source: Open Power System Data, "Household Data" (version 2020-04-15), CC-BY 4.0,
https://data.open-power-system-data.org/household_data/  (data of the CoSSMic project, ISC Konstanz).
Six residential buildings in Konstanz, Germany, metered per hour as cumulative kWh: grid import/export, rooftop PV and some
single loads (heat pump, electric car charging, washing machine, dishwasher, fridge/freezer).

We keep the same 30-day window as the PV validation (12 Nov - 12 Dec, local time) and write per-building daily means and
24-hour mean profiles, not the raw series. Run from the repository root:
    python3 scripts/fetch_household_load.py            # downloads the 60-minute CSV (~16 MB) into a temp file
    python3 scripts/fetch_household_load.py path.csv   # or uses a local copy

How household consumption is reconstructed (checked on the data, see the notes written into the summary):
* residential1 has PV but no export meter; its grid import does not dip at noon even with 5-6 kW of PV in summer, so its PV is
  fed in through a separate meter and its consumption is the grid import.
* residential3, residential4 and residential6 self-consume their PV (import falls to ~0 at noon): consumption =
  import - export + PV. Only hours where all three meters are present are used (residential6 has no export meter before
  May 2016, so its 2015 window is skipped).
* residential2 and residential5 have no PV: consumption = import.
* Heat pumps: residential1's heat pump is on its own meter (its hourly energy exceeds the household import in ~79 % of winter
  hours and barely correlates with it, r = 0.07), so its household load is the import and the heat pump is added on top;
  residential4's heat pump is behind the main meter (r = 0.64, never above the consumption), so it is subtracted.
"""
import csv
import json
import sys
import tempfile
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

URL = "https://data.open-power-system-data.org/household_data/2020-04-15/household_data_60min_singleindex.csv"
UTC_OFFSET_H = 1  # Konstanz in November-December: CET = UTC+1
OUT = "data/household-load-summary.json"

BUILDINGS = {
    # id: (description, how consumption is built, heat pump?, electric car?)
    "residential1": ("müstakil ev, banliyö; GES ve ısı pompası ayrı sayaçta", "import", True, False),
    "residential2": ("müstakil ev, banliyö; GES yok", "import", False, False),
    "residential3": ("ev, şehir içi; GES öz tüketim", "import-export+pv", False, False),
    "residential4": ("ev, şehir içi; GES öz tüketim, ısı pompası, elektrikli araç", "import-export+pv", True, True),
    "residential5": ("daire, şehir içi; GES yok", "import", False, False),
    "residential6": ("ev, şehir içi; GES öz tüketim", "import-export+pv", False, False),
}
APPLIANCES = ("washing_machine", "dishwasher", "refrigerator", "freezer")
HP_SEPARATE = {"residential1"}  # heat pump on its own meter: not part of the household import


def in_window(d: date) -> bool:
    return (d.month == 11 and d.day >= 12) or (d.month == 12 and d.day <= 12)


def load_rows(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def hourly(rows, col):
    """Hourly energy (kWh) from a cumulative meter column, keyed by UTC hour start; gaps and resets are dropped."""
    out, prev = {}, None
    for r in rows:
        v = r.get(col, "")
        if v in ("", None):
            prev = None
            continue
        v = float(v)
        if prev is not None:
            dv = v - prev
            if 0 <= dv < 50:  # a meter reset or a glitch would show as negative or huge
                # the row stamp is the start of the hour; the difference to the previous row is the energy of the previous hour
                out[r["utc_timestamp"]] = dv
        prev = v
    return out


def main() -> None:
    if len(sys.argv) > 1:
        path = sys.argv[1]
    else:
        tmp = tempfile.NamedTemporaryFile(suffix=".csv", delete=False)
        with urllib.request.urlopen(URL, timeout=300) as r:
            tmp.write(r.read())
        tmp.close()
        path = tmp.name
    rows = load_rows(path)
    cols = rows[0].keys()
    interp = {r["utc_timestamp"]: r.get("interpolated", "") or "" for r in rows}

    buildings = []
    for b, (desc, how, has_hp, has_ev) in BUILDINGS.items():
        pre = f"DE_KN_{b}_"
        need = ["grid_import"] + (["grid_export", "pv"] if how == "import-export+pv" else [])
        series = {c: hourly(rows, pre + c) for c in need}
        parts = {c: hourly(rows, pre + c) for c in ("heat_pump", "ev") + APPLIANCES if pre + c in cols}
        # group by local day
        days = defaultdict(dict)
        for ts in series["grid_import"]:
            if not all(ts in series[c] for c in need):
                continue
            t_utc = datetime.fromisoformat(ts.replace("Z", "+00:00")) - timedelta(hours=1)  # energy of the hour before the stamp
            t_loc = t_utc + timedelta(hours=UTC_OFFSET_H)
            if not in_window(t_loc.date()):
                continue
            imp = series["grid_import"][ts]
            cons = imp - series["grid_export"][ts] + series["pv"][ts] if how == "import-export+pv" else imp
            if cons < 0:
                continue
            flagged = any(pre + c in interp.get(ts, "") for c in need)
            days[t_loc.date()][t_loc.hour] = (cons, {c: parts[c].get(ts) for c in parts}, flagged)
        full = {d: h for d, h in days.items() if len(h) == 24}
        if not full:
            continue
        n = len(full)
        prof_total = [0.0] * 24
        prof_base = [0.0] * 24
        prof_hp = [0.0] * 24
        prof_ev = [0.0] * 24
        daily = defaultdict(list)
        flagged_h = 0
        for d, hrs in full.items():
            tot = {k: 0.0 for k in ("cons", "heat_pump", "ev") + APPLIANCES}
            for h, (cons, p, fl) in hrs.items():
                if b in HP_SEPARATE:
                    cons_tot = cons + (p.get("heat_pump") or 0.0)
                else:
                    cons_tot = cons
                hp = p.get("heat_pump") or 0.0
                ev = p.get("ev") or 0.0
                sep = b in HP_SEPARATE
                prof_total[h] += (cons + hp if sep else cons) / n
                prof_base[h] += max(cons - ev if sep else cons - hp - ev, 0.0) / n
                prof_hp[h] += hp / n
                prof_ev[h] += ev / n
                tot["cons"] += cons_tot
                for c in ("heat_pump", "ev") + APPLIANCES:
                    tot[c] += p.get(c) or 0.0
                flagged_h += 1 if fl else 0
            for k, v in tot.items():
                daily[k].append(v)
        mean = lambda v: sum(v) / len(v)
        cons = mean(daily["cons"])
        hp = mean(daily["heat_pump"]) if has_hp else 0.0
        ev = mean(daily["ev"]) if has_ev else 0.0
        b_out = {
            "id": b,
            "description": desc,
            "consumption_rule": how + ("; ısı pompası ayrı sayaç, toplama eklendi" if b in HP_SEPARATE else ""),
            "years": sorted({d.year for d in full}),
            "days": n,
            "interpolated_share_pct": round(flagged_h / (24 * n) * 100, 1),
            "has_heat_pump": has_hp,
            "has_ev": has_ev,
            "consumption_kwh_day": round(cons, 2),
            "heat_pump_kwh_day": round(hp, 2),
            "ev_kwh_day": round(ev, 2),
            "base_plus_appliances_kwh_day": round(cons - hp - ev, 2),
            "appliances_kwh_day": {c: round(mean(daily[c]), 3) for c in APPLIANCES if pre + c in cols},
            "consumption_daily_p10_p50_p90": [round(sorted(daily["cons"])[int(q * (n - 1))], 2) for q in (0.1, 0.5, 0.9)],
            "profile_total_kw": [round(x, 3) for x in prof_total],
            "profile_base_kw": [round(x, 3) for x in prof_base],
            "profile_heat_pump_kw": [round(x, 3) for x in prof_hp] if has_hp else [],
            "profile_ev_kw": [round(x, 3) for x in prof_ev] if has_ev else [],
        }
        buildings.append(b_out)
        print(f"{b}: {n} gün {b_out['years']}  tüketim {cons:.1f} kWh/gün  taban+cihaz {cons - hp - ev:.1f}  ısı pompası {hp:.1f}  araç {ev:.1f}")

    summary = {
        "source": "Open Power System Data, Household Data (2020-04-15), CoSSMic projesi / ISC Konstanz; CC-BY 4.0",
        "url": "https://data.open-power-system-data.org/household_data/2020-04-15/",
        "retrieved": datetime.now(timezone.utc).date().isoformat(),
        "place": "Konstanz, Almanya (6 konut)",
        "window": "12 Kasım - 12 Aralık, yerel saat (CET = UTC+1)",
        "notes": [
            "Sayaçlar kümülatif kWh'dir; saatlik enerji ardışık okumaların farkıdır. Eksik saati olan günler atlanır.",
            "residential1: GES ayrı sayaçla şebekeye verilir (yazın öğlen 5-6 kW GES'e rağmen şebekeden çekiş düşmez); tüketim = şebekeden çekilen.",
            "residential3/4/6: GES öz tüketilir (öğlen çekiş ~0'a iner); tüketim = çekilen - verilen + GES. residential6'nın Mayıs 2016 öncesi verilen sayacı yoktur, 2015 penceresi atlanır.",
            "Taban + cihaz = tüketim - ısı pompası - elektrikli araç (simülasyonun base + dev bileşeniyle karşılaştırılır).",
            "Isı pompası: residential1'de ayrı sayaçtadır (kış saatlerinin ~%79'unda ev çekişinden büyük, korelasyon 0,07); toplam = ev çekişi + ısı pompası. residential4'te ana sayacın arkasındadır (korelasyon 0,64), tüketimden çıkarılır.",
        ],
        "buildings": buildings,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    print("yazıldı:", OUT)


if __name__ == "__main__":
    main()
