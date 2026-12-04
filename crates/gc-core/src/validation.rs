//! Validation of the simulated weather and generation against real data.
//!
//! The simulation is built from models (clear-sky irradiance, a cloud factor, a PV efficiency model, a wind power curve),
//! none of it fitted to measurements. This module compares it with **PVGIS** (EU Joint Research Centre): hourly PV output
//! (a 1 kWp, 30 degree, south-facing system with 14 % losses), air temperature and 10 m wind for Ankara, the 12 Nov - 12 Dec
//! window of 2015-2020 (satellite radiation, SARAH2; ERA5 meteorology). The data file is a small derived summary written by
//! `scripts/fetch_pvgis.py`; nothing is fetched at run time.
//!
//! What is compared, and what is not:
//! * PV: the daily yield and hourly shape of our "clear" scenario against PVGIS's clearest days; where each scenario's mean
//!   yield falls in PVGIS's distribution of real days.
//! * Temperature and wind: scenario means and ranges against the reanalysis; wind through the same turbine curve.
//! * Household loads (since Dec 2026): the simulated homes' base + appliance load, heat pump and car charging against measured
//!   data of six homes in Konstanz, Germany (Open Power System Data, household data, CC-BY 4.0; `data/household-load-summary.json`
//!   written by `scripts/fetch_household_load.py`), same 12 Nov - 12 Dec window; and the size of the load against the Turkish
//!   distribution of residential consumption (share of subscribers above the EPDK tariff limits). German homes are not Turkish
//!   homes: the shape comparison is evidence, not a verdict on Turkish habits.
//! * **Not validated: the city's building loads** (offices, mall, factories, apartment blocks). No open data was found.
//!
//! The scenarios are synthetic climates (a clear day, a cloudy day ...), not forecasts of a given date, so means and
//! distributions are compared, not individual days.

use crate::weather::{pv_kw_per_kwp, turbine_kw, weather_at, TZ};
use serde::{Deserialize, Serialize};

const DATA: &str = include_str!("../../../data/pvgis-ankara-summary.json");
const LOAD_DATA: &str = include_str!("../../../data/household-load-summary.json");

/// Türkiye, residential subscribers above the annual limit of the subsidised tariff (EPDK, K13): 2026 limit 4 000 kWh,
/// about 2.5 million of about 43 million; 2027 limit 3 000 kWh, 14.7 % of 44.2 million.
pub const TR_OVER_4000_PCT: f64 = 2.5 / 43.0 * 100.0;
pub const TR_OVER_3000_PCT: f64 = 14.7;

#[derive(Deserialize)]
struct RealDay {
    yield_kwh_per_kwp: f64,
    t_mean_c: f64,
    t_min_c: f64,
    t_max_c: f64,
    ws10_mean_ms: f64,
    ws10_max_ms: f64,
    wind_cf_hub115: f64,
    wind_cf_hub140: f64,
    p_hourly_w: Vec<f64>,
}

#[derive(Deserialize)]
struct Real {
    source: String,
    url: String,
    retrieved: String,
    window: String,
    years: Vec<u32>,
    days: Vec<RealDay>,
}

#[derive(Deserialize)]
struct RealHome {
    id: String,
    description: String,
    years: Vec<u32>,
    days: usize,
    interpolated_share_pct: f64,
    has_heat_pump: bool,
    has_ev: bool,
    consumption_kwh_day: f64,
    heat_pump_kwh_day: f64,
    ev_kwh_day: f64,
    base_plus_appliances_kwh_day: f64,
    profile_base_kw: Vec<f64>,
}

#[derive(Deserialize)]
struct RealLoad {
    source: String,
    url: String,
    retrieved: String,
    place: String,
    window: String,
    buildings: Vec<RealHome>,
}

#[derive(Clone, Debug, Serialize)]
pub struct LoadHome {
    pub id: String,
    pub description: String,
    pub years: Vec<u32>,
    pub days: usize,
    pub interpolated_share_pct: f64,
    pub total_kwh_day: f64,
    /// Base + appliances: everything but the heat pump and the car.
    pub base_kwh_day: f64,
    pub heat_pump_kwh_day: f64,
    pub ev_kwh_day: f64,
    pub peak_hour: usize,
}

/// The simulated homes' loads against measured homes (OPSD, Konstanz) and against the Turkish consumption distribution.
#[derive(Clone, Debug, Serialize)]
pub struct LoadCompare {
    pub source: String,
    pub url: String,
    pub retrieved: String,
    pub place: String,
    pub window: String,
    pub real_homes: Vec<LoadHome>,
    /// 24-hour shape of the base + appliance load by local clock hour; each home divided by its own daily mean (so 1 = an
    /// average hour), then averaged over homes (and, for the simulation, over the four scenario days).
    pub sim_shape: Vec<f64>,
    pub real_shape: Vec<f64>,
    pub corr: f64,
    pub peak_hour_sim: usize,
    pub peak_hour_real: usize,
    /// Mean of the shape over 17:00-23:00 divided by its mean over 09:00-17:00.
    pub evening_to_day_sim: f64,
    pub evening_to_day_real: f64,
    /// Share of the daily base + appliance energy used between 00:00 and 06:00.
    pub night_share_sim_pct: f64,
    pub night_share_real_pct: f64,
    /// Base + appliances, kWh per home per day.
    pub sim_base_mean: f64,
    pub sim_base_min: f64,
    pub sim_base_max: f64,
    pub real_base_mean: f64,
    pub real_base_min: f64,
    pub real_base_max: f64,
    /// Simulated homes whose base + appliance load, times 365, is above 3 000 / 4 000 kWh a year (a November day, so an
    /// upper-side annualisation), next to the share of Turkish residential subscribers above those limits.
    pub sim_over_3000_pct: f64,
    pub sim_over_4000_pct: f64,
    pub tr_over_3000_pct: f64,
    pub tr_over_4000_pct: f64,
    pub sim_hp_homes: usize,
    pub sim_hp_kwh_day_cold: f64,
    pub sim_hp_kwh_day_mean: f64,
    pub real_hp_kwh_day: Vec<f64>,
    pub sim_ev_homes: usize,
    pub sim_ev_kwh_day: f64,
    pub real_ev_kwh_day: f64,
    pub sim_days: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct RealStats {
    pub source: String,
    pub url: String,
    pub retrieved: String,
    pub window: String,
    pub years: Vec<u32>,
    pub days: usize,
    /// Daily PV yield of 1 kWp (kWh/kWp/day): mean, 10th / 50th / 90th percentile, mean of the clearest 10 % of days, maximum.
    pub yield_mean: f64,
    pub yield_p10: f64,
    pub yield_p50: f64,
    pub yield_p90: f64,
    pub yield_top_decile_mean: f64,
    pub yield_max: f64,
    pub t_mean_c: f64,
    /// Mean daily temperature range (max - min).
    pub t_range_c: f64,
    pub ws10_mean_ms: f64,
    pub ws10_max_ms: f64,
    /// Capacity factor of the simulation's turbine on the 10 m wind, with the simulation's hub factor (1.15) and an
    /// optimistic ridge-site factor (1.4).
    pub wind_cf_115: f64,
    pub wind_cf_140: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ScenarioRow {
    pub id: String,
    pub name: String,
    pub yield_mean: f64,
    pub yield_sd: f64,
    /// Share of PVGIS's real days whose yield is at or below this scenario's mean yield (0-100).
    pub real_percentile: f64,
    pub t_mean_c: f64,
    pub t_range_c: f64,
    pub wind_mean_ms: f64,
    /// Capacity factor of the turbine on this scenario's wind.
    pub wind_cf: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ProfileCompare {
    /// Local clock hour 0..23: mean hourly PV power (W per kWp) of the "clear" scenario and of PVGIS's clearest days.
    pub sim_w: Vec<f64>,
    pub real_w: Vec<f64>,
    pub corr: f64,
    /// RMS difference as a share of the real peak.
    pub nrmse_pct: f64,
    pub peak_w_sim: f64,
    pub peak_w_real: f64,
    pub peak_hour_sim: usize,
    pub peak_hour_real: usize,
    pub yield_sim: f64,
    pub yield_real: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct Finding {
    pub id: &'static str,
    pub text: String,
    /// ok | partial | fail | unvalidated
    pub status: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct Validation {
    pub real: RealStats,
    pub scenarios: Vec<ScenarioRow>,
    pub clear_profile: ProfileCompare,
    pub loads: LoadCompare,
    pub findings: Vec<Finding>,
    pub notes: Vec<&'static str>,
}

fn pct(sorted: &[f64], p: f64) -> f64 {
    let i = ((sorted.len() as f64 - 1.0) * p).round() as usize;
    sorted[i.min(sorted.len() - 1)]
}

fn mean(v: &[f64]) -> f64 {
    v.iter().sum::<f64>() / v.len().max(1) as f64
}

fn sd(v: &[f64]) -> f64 {
    let m = mean(v);
    (v.iter().map(|x| (x - m).powi(2)).sum::<f64>() / v.len().max(1) as f64).sqrt()
}

fn corr(a: &[f64], b: &[f64]) -> f64 {
    let (ma, mb) = (mean(a), mean(b));
    let (mut sab, mut saa, mut sbb) = (0.0, 0.0, 0.0);
    for (x, y) in a.iter().zip(b) {
        sab += (x - ma) * (y - mb);
        saa += (x - ma).powi(2);
        sbb += (y - mb).powi(2);
    }
    if saa <= 0.0 || sbb <= 0.0 {
        0.0
    } else {
        sab / (saa * sbb).sqrt()
    }
}

fn argmax(v: &[f64]) -> usize {
    v.iter().enumerate().max_by(|a, b| a.1.partial_cmp(b.1).unwrap()).map(|x| x.0).unwrap_or(0)
}

/// Days of the year of the PVGIS window (12 Nov = day 316 ... 12 Dec = day 346 in a non-leap year).
const DOYS: std::ops::RangeInclusive<u32> = 316..=346;

fn real_stats(r: &Real) -> RealStats {
    let mut y: Vec<f64> = r.days.iter().map(|d| d.yield_kwh_per_kwp).collect();
    y.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let top = &y[(y.len() as f64 * 0.9) as usize..];
    RealStats {
        source: r.source.clone(),
        url: r.url.clone(),
        retrieved: r.retrieved.clone(),
        window: r.window.clone(),
        years: r.years.clone(),
        days: r.days.len(),
        yield_mean: mean(&y),
        yield_p10: pct(&y, 0.1),
        yield_p50: pct(&y, 0.5),
        yield_p90: pct(&y, 0.9),
        yield_top_decile_mean: mean(top),
        yield_max: *y.last().unwrap(),
        t_mean_c: mean(&r.days.iter().map(|d| d.t_mean_c).collect::<Vec<_>>()),
        t_range_c: mean(&r.days.iter().map(|d| d.t_max_c - d.t_min_c).collect::<Vec<_>>()),
        ws10_mean_ms: mean(&r.days.iter().map(|d| d.ws10_mean_ms).collect::<Vec<_>>()),
        ws10_max_ms: r.days.iter().map(|d| d.ws10_max_ms).fold(0.0, f64::max),
        wind_cf_115: mean(&r.days.iter().map(|d| d.wind_cf_hub115).collect::<Vec<_>>()),
        wind_cf_140: mean(&r.days.iter().map(|d| d.wind_cf_hub140).collect::<Vec<_>>()),
    }
}

/// Mean hourly PV power (W/kWp) of one scenario over the window, by local clock hour (10-minute sampling inside each hour).
fn sim_profile(sc: &crate::weather::Scenario, seed: u64) -> Vec<f64> {
    let mut acc = vec![0.0; 24];
    let mut cnt = 0.0;
    for doy in DOYS {
        for hh in 0..24 {
            let mut s = 0.0;
            for k in 0..6 {
                let w = weather_at(sc, doy, hh as f64 + (k as f64 + 0.5) / 6.0, seed);
                s += pv_kw_per_kwp(&w) * 1000.0;
            }
            acc[hh] += s / 6.0;
        }
        cnt += 1.0;
    }
    acc.iter().map(|x| x / cnt).collect()
}

struct SimDay {
    prof: Vec<[f64; 24]>,
    base: Vec<f64>,
    hp: Vec<f64>,
    ev: Vec<f64>,
}

/// One simulated day (00:00 to just before midnight, 5-minute steps): per home, the base + appliance energy by local hour and
/// the day's base + appliance, heating and car-charging energy (kWh).
fn sim_day(seed: u64, scenario: &str) -> SimDay {
    let mut s = crate::sim::Sim::new(seed, 0.0);
    let _ = s.set_scenario(scenario);
    let n = s.homes.len();
    let mut d = SimDay { prof: vec![[0.0; 24]; n], base: vec![0.0; n], hp: vec![0.0; n], ev: vec![0.0; n] };
    let steps = 288;
    for k in 0..steps {
        // stop 30 s early so nothing rolls over to the next day
        let dt = if k == steps - 1 { 270.0 } else { 300.0 };
        s.advance(dt);
        let hh = (k * 300 / 3600) % 24;
        let e = dt / 3600.0;
        for i in 0..n {
            let st = &s.st[i];
            let b = (st.base_kw + st.dev_kw) * e;
            d.prof[i][hh] += b;
            d.base[i] += b;
            d.hp[i] += st.heat_kw * e;
            d.ev[i] += st.ev_kw * e;
        }
    }
    d
}

fn shape(p: &[f64]) -> Vec<f64> {
    let m = mean(p);
    p.iter().map(|x| if m > 0.0 { x / m } else { 0.0 }).collect()
}

fn evening_to_day(s: &[f64]) -> f64 {
    mean(&s[17..23]) / mean(&s[9..17]).max(1e-9)
}

fn load_compare(seed: u64) -> LoadCompare {
    let real: RealLoad = serde_json::from_str(LOAD_DATA).expect("data/household-load-summary.json is valid");
    let homes = crate::spec::generate_homes(seed);
    let ids: Vec<&'static str> = crate::weather::scenarios().iter().map(|s| s.id).collect();
    let days: Vec<SimDay> = ids.iter().map(|id| sim_day(seed, id)).collect();
    let n = homes.len();

    // shape: per home and day, normalised, then averaged
    let mut sim_shape = vec![0.0; 24];
    let mut cnt = 0.0;
    for d in &days {
        for i in 0..n {
            for (h, v) in shape(&d.prof[i]).iter().enumerate() {
                sim_shape[h] += v;
            }
            cnt += 1.0;
        }
    }
    sim_shape.iter_mut().for_each(|x| *x /= cnt);
    let mut real_shape = vec![0.0; 24];
    for b in &real.buildings {
        for (h, v) in shape(&b.profile_base_kw).iter().enumerate() {
            real_shape[h] += v / real.buildings.len() as f64;
        }
    }

    // size: base + appliances per home, mean of the four scenario days
    let base: Vec<f64> = (0..n).map(|i| mean(&days.iter().map(|d| d.base[i]).collect::<Vec<_>>())).collect();
    let over = |lim: f64| base.iter().filter(|&&b| b * 365.0 > lim).count() as f64 / n as f64 * 100.0;
    let real_base: Vec<f64> = real.buildings.iter().map(|b| b.base_plus_appliances_kwh_day).collect();

    // heat pumps and cars
    let hp_idx: Vec<usize> = (0..n).filter(|&i| homes[i].heating == crate::spec::Heating::HeatPump).collect();
    let ev_idx: Vec<usize> = (0..n).filter(|&i| homes[i].ev.is_some()).collect();
    let cold = ids.iter().position(|&id| id == "cold").unwrap_or(0);
    let hp_mean_on = |d: &SimDay| mean(&hp_idx.iter().map(|&i| d.hp[i]).collect::<Vec<_>>());
    let sim_hp_kwh_day_cold = hp_mean_on(&days[cold]);
    let sim_hp_kwh_day_mean = mean(&days.iter().map(hp_mean_on).collect::<Vec<_>>());
    let sim_ev_kwh_day = mean(&days.iter().map(|d| mean(&ev_idx.iter().map(|&i| d.ev[i]).collect::<Vec<_>>())).collect::<Vec<_>>());

    let real_homes: Vec<LoadHome> = real
        .buildings
        .iter()
        .map(|b| LoadHome {
            id: b.id.clone(),
            description: b.description.clone(),
            years: b.years.clone(),
            days: b.days,
            interpolated_share_pct: b.interpolated_share_pct,
            total_kwh_day: b.consumption_kwh_day,
            base_kwh_day: b.base_plus_appliances_kwh_day,
            heat_pump_kwh_day: b.heat_pump_kwh_day,
            ev_kwh_day: b.ev_kwh_day,
            peak_hour: argmax(&b.profile_base_kw),
        })
        .collect();
    let night = |s: &[f64]| s[0..6].iter().sum::<f64>() / s.iter().sum::<f64>().max(1e-9) * 100.0;
    LoadCompare {
        source: real.source,
        url: real.url,
        retrieved: real.retrieved,
        place: real.place,
        window: real.window,
        corr: corr(&sim_shape, &real_shape),
        peak_hour_sim: argmax(&sim_shape),
        peak_hour_real: argmax(&real_shape),
        evening_to_day_sim: evening_to_day(&sim_shape),
        evening_to_day_real: evening_to_day(&real_shape),
        night_share_sim_pct: night(&sim_shape),
        night_share_real_pct: night(&real_shape),
        sim_base_mean: mean(&base),
        sim_base_min: base.iter().cloned().fold(f64::MAX, f64::min),
        sim_base_max: base.iter().cloned().fold(0.0, f64::max),
        real_base_mean: mean(&real_base),
        real_base_min: real_base.iter().cloned().fold(f64::MAX, f64::min),
        real_base_max: real_base.iter().cloned().fold(0.0, f64::max),
        sim_over_3000_pct: over(3000.0),
        sim_over_4000_pct: over(4000.0),
        tr_over_3000_pct: TR_OVER_3000_PCT,
        tr_over_4000_pct: TR_OVER_4000_PCT,
        sim_hp_homes: hp_idx.len(),
        sim_hp_kwh_day_cold,
        sim_hp_kwh_day_mean,
        real_hp_kwh_day: real.buildings.iter().filter(|b| b.has_heat_pump).map(|b| b.heat_pump_kwh_day).collect(),
        sim_ev_homes: ev_idx.len(),
        sim_ev_kwh_day,
        real_ev_kwh_day: mean(&real.buildings.iter().filter(|b| b.has_ev).map(|b| b.ev_kwh_day).collect::<Vec<_>>()),
        sim_days: days.len(),
        real_homes,
        sim_shape,
        real_shape,
    }
}

pub fn validate(seed: u64) -> Validation {
    let real: Real = serde_json::from_str(DATA).expect("data/pvgis-ankara-summary.json is valid");
    let rs = real_stats(&real);
    let mut real_y: Vec<f64> = real.days.iter().map(|d| d.yield_kwh_per_kwp).collect();
    real_y.sort_by(|a, b| a.partial_cmp(b).unwrap());

    let scenarios = crate::weather::scenarios();
    let mut rows = Vec::new();
    for sc in &scenarios {
        let (mut ys, mut tm, mut tr, mut wm, mut cf) = (vec![], vec![], vec![], vec![], vec![]);
        for doy in DOYS {
            let (mut y, mut tmin, mut tmax, mut wsum, mut csum) = (0.0, f64::MAX, f64::MIN, 0.0, 0.0);
            let mut tsum = 0.0;
            let steps = 144; // 10-minute steps
            for k in 0..steps {
                let w = weather_at(sc, doy, (k as f64 + 0.5) / 6.0, seed);
                y += pv_kw_per_kwp(&w) / 6.0;
                tsum += w.temp_c;
                tmin = tmin.min(w.temp_c);
                tmax = tmax.max(w.temp_c);
                wsum += w.wind_ms;
                csum += turbine_kw(w.wind_ms, 1.0);
            }
            ys.push(y);
            tm.push(tsum / steps as f64);
            tr.push(tmax - tmin);
            wm.push(wsum / steps as f64);
            cf.push(csum / steps as f64);
        }
        let ym = mean(&ys);
        rows.push(ScenarioRow {
            id: sc.id.to_string(),
            name: sc.name.to_string(),
            yield_mean: ym,
            yield_sd: sd(&ys),
            real_percentile: real_y.iter().filter(|&&r| r <= ym).count() as f64 / real_y.len() as f64 * 100.0,
            t_mean_c: mean(&tm),
            t_range_c: mean(&tr),
            wind_mean_ms: mean(&wm),
            wind_cf: mean(&cf),
        });
    }

    // clear scenario profile vs the clearest real days, both by LOCAL clock hour (PVGIS stamps are UTC; Turkey is UTC+3)
    let clear = scenarios.iter().find(|s| s.id == "clear").unwrap();
    let sim_w = sim_profile(clear, seed);
    let mut order: Vec<usize> = (0..real.days.len()).collect();
    order.sort_by(|&a, &b| real.days[b].yield_kwh_per_kwp.partial_cmp(&real.days[a].yield_kwh_per_kwp).unwrap());
    let top_n = (real.days.len() / 10).max(1);
    let mut real_w = vec![0.0; 24];
    for &i in order.iter().take(top_n) {
        for (u, p) in real.days[i].p_hourly_w.iter().enumerate() {
            real_w[(u + TZ as usize) % 24] += p / top_n as f64;
        }
    }
    let rmse = (sim_w.iter().zip(&real_w).map(|(a, b)| (a - b).powi(2)).sum::<f64>() / 24.0).sqrt();
    let peak_real = real_w.iter().cloned().fold(0.0, f64::max);
    let profile = ProfileCompare {
        corr: corr(&sim_w, &real_w),
        nrmse_pct: rmse / peak_real.max(1e-9) * 100.0,
        peak_w_sim: sim_w.iter().cloned().fold(0.0, f64::max),
        peak_w_real: peak_real,
        peak_hour_sim: argmax(&sim_w),
        peak_hour_real: argmax(&real_w),
        yield_sim: sim_w.iter().sum::<f64>() / 1000.0,
        yield_real: real_w.iter().sum::<f64>() / 1000.0,
        sim_w,
        real_w,
    };

    let ld = load_compare(seed);
    let by = |id: &str| rows.iter().find(|r| r.id == id).unwrap().clone();
    let (c, cl, wy, cold) = (by("clear"), by("cloudy"), by("windy"), by("cold"));
    let d = |a: f64, b: f64| (a / b - 1.0) * 100.0;
    let mut findings = vec![
        Finding {
            id: "D1",
            status: if d(profile.yield_sim, profile.yield_real).abs() <= 10.0 && profile.corr > 0.97 { "ok" } else { "partial" },
            text: format!(
                "PV, açık gün: senaryonun günlük verimi {:.2} kWh/kWp, PVGIS'in en açık %10 günlerinin ortalaması {:.2} ({:+.0}%). Saatlik profil korelasyonu {:.3}, tepe {:.0} W/kWp (saat {}) karşısında gerçek {:.0} (saat {}); RMS fark tepenin %{:.0}'i. Model PV biçimini ve büyüklüğünü iyi yakalıyor; sistematik sapma {} yönünde.",
                profile.yield_sim,
                profile.yield_real,
                d(profile.yield_sim, profile.yield_real),
                profile.corr,
                profile.peak_w_sim,
                profile.peak_hour_sim,
                profile.peak_w_real,
                profile.peak_hour_real,
                profile.nrmse_pct,
                if profile.yield_sim > profile.yield_real { "iyimser (fazla üretim)" } else { "ihtiyatlı (az üretim)" }
            ),
        },
        Finding {
            id: "D2",
            status: "partial",
            text: format!(
                "PV, iklim kapsamı: gerçek Kasım günlerinin ortalaması {:.2} kWh/kWp/gün (%10 / %50 / %90: {:.2} / {:.2} / {:.2}). Senaryo ortalamaları gerçek gün dağılımında: açık %{:.0}, parçalı bulutlu %{:.0}, kapalı %{:.0}, soğuk-açık %{:.0}. Yani {}.",
                rs.yield_mean,
                rs.yield_p10,
                rs.yield_p50,
                rs.yield_p90,
                c.real_percentile,
                cl.real_percentile,
                wy.real_percentile,
                cold.real_percentile,
                if c.real_percentile > 85.0 { "açık senaryo gerçek Kasım'ın en güneşli günleri gibidir; demo, tipik bir günden daha cömert bir güneşle çalışır" } else { "senaryolar gerçek dağılımı makul kapsar" }
            ),
        },
        Finding {
            id: "D3",
            status: {
                let worst = [&c, &cl, &wy].iter().map(|r| (r.t_mean_c - rs.t_mean_c).abs()).fold(0.0, f64::max);
                if worst <= 2.0 {
                    "ok"
                } else if worst <= 5.0 {
                    "partial"
                } else {
                    "fail"
                }
            },
            text: format!(
                "Sıcaklık: gerçek ortalama {:.1} °C, günlük aralık {:.1} K. Senaryolar: açık {:.1} °C ({:.1} K), parçalı bulutlu {:.1} °C, kapalı {:.1} °C, soğuk {:.1} °C. Açık/bulutlu/kapalı senaryolar gerçek ortalamadan {:+.0} ile {:+.0} K arasında sıcaktır; bu yüzden ısıtma yükü (ısı pompası) olduğundan az çıkmış olabilir. Soğuk senaryo gerçeğe en yakınıdır.",
                rs.t_mean_c, rs.t_range_c, c.t_mean_c, c.t_range_c, cl.t_mean_c, wy.t_mean_c, cold.t_mean_c + 0.0, // + 0.0: no "-0.0"
                [&c, &cl, &wy].iter().map(|r| r.t_mean_c - rs.t_mean_c).fold(f64::MAX, f64::min),
                [&c, &cl, &wy].iter().map(|r| r.t_mean_c - rs.t_mean_c).fold(f64::MIN, f64::max)
            ),
        },
        Finding {
            id: "D4",
            status: "fail",
            text: format!(
                "Rüzgâr: bu konumda ERA5 10 m rüzgârı ortalama {:.1} m/s (en çok {:.1} m/s). Simülasyonun türbin eğrisiyle (aynı 1,15 yükseklik çarpanı) gerçek kapasite faktörü {:.1}% (en iyimser 1,4 çarpanıyla {:.1}%). Senaryolar ise ortalama {:.1} / {:.1} / {:.1} / {:.1} m/s rüzgâr varsayar, kapasite faktörleri %{:.0} / %{:.0} / %{:.0} / %{:.0}. Rüzgâr üretimi bu konum ve mevsim için kat kat fazladır; RES-1 ve RES-2 çıktıları gerçekçi değildir (tepe sırtı daha rüzgârlı olabilir, ama bu bir ölçüm değil varsayımdır).",
                rs.ws10_mean_ms, rs.ws10_max_ms, rs.wind_cf_115 * 100.0, rs.wind_cf_140 * 100.0,
                c.wind_mean_ms, cl.wind_mean_ms, wy.wind_mean_ms, cold.wind_mean_ms,
                c.wind_cf * 100.0, cl.wind_cf * 100.0, wy.wind_cf * 100.0, cold.wind_cf * 100.0
            ),
        },
        Finding {
            id: "D5",
            status: if ld.corr >= 0.9 && (ld.peak_hour_sim as i32 - ld.peak_hour_real as i32).abs() <= 1 {
                "ok"
            } else if ld.corr >= 0.6 {
                "partial"
            } else {
                "fail"
            },
            text: format!(
                "Ev yükü biçimi (taban + cihaz, ısıtma ve araç hariç): simülasyonun saatlik biçimi gerçek ölçümle (Konstanz, {} konut, Kasım-Aralık) korelasyon {:.2}. Simülasyon tepesi saat {}, gerçekte saat {}; akşamın (17-23) gündüze (09-17) oranı simülasyonda {:.2}, gerçekte {:.2}; gecenin (00-06) payı %{:.0} ↔ %{:.0}. {} Gerçek evler Alman haneleridir; Türk hanelerinin akşam alışkanlığı farklı olabilir, bu bir kanıttır, kesin hüküm değildir.",
                ld.real_homes.len(), ld.corr, ld.peak_hour_sim, ld.peak_hour_real, ld.evening_to_day_sim, ld.evening_to_day_real,
                ld.night_share_sim_pct, ld.night_share_real_pct,
                if ld.evening_to_day_sim > 1.3 * ld.evening_to_day_real { "Simülasyon akşam tepesini gerçekteki ölçülmüş evlerden belirgin biçimde fazla vurgular; gündüz tüketimi az, akşam fazla kalır (paylaşım için güneş saatlerinde daha az yük)." } else { "Akşam/gündüz dengesi gerçeğe yakındır." }
            ),
        },
        Finding {
            id: "D6",
            status: if ld.sim_base_mean >= ld.real_base_min && ld.sim_base_mean <= ld.real_base_max && ld.sim_over_4000_pct <= 3.0 * ld.tr_over_4000_pct {
                "ok"
            } else if ld.sim_base_mean >= ld.real_base_min && ld.sim_base_mean <= ld.real_base_max {
                "partial"
            } else {
                "fail"
            },
            text: format!(
                "Ev yükü büyüklüğü: simüle evlerin taban + cihaz tüketimi günde ortalama {:.1} kWh ({:.1}-{:.1}); ölçülen Alman konutlarında {:.1} ({:.1}-{:.1}). Bir Kasım gününü 365 ile çarpınca simüle evlerin %{:.0}'ı yılda 4 000 kWh'yi, %{:.0}'ı 3 000 kWh'yi aşar; Türkiye'de mesken abonelerinin yalnızca ≈%{:.0}'ı 4 000, %{:.1}'i 3 000 kWh'nin üstündedir (EPDK limitleri). {}",
                ld.sim_base_mean, ld.sim_base_min, ld.sim_base_max, ld.real_base_mean, ld.real_base_min, ld.real_base_max,
                ld.sim_over_4000_pct, ld.sim_over_3000_pct, ld.tr_over_4000_pct, ld.tr_over_3000_pct,
                if ld.sim_over_4000_pct > 3.0 * ld.tr_over_4000_pct { "Simüle evler ortalama bir Türk hanesinden belirgin biçimde çok tüketir. Bunun bir kısmı tasarımdan gelir (müstakil, çatı GES'li evler; Kasım günü yıllık ortalamadan yüksektir; Türk hanelerinin çoğu doğalgazla ısınır), ama taban yük ölçülen Alman evlerinden de yüksektir. Paylaşım sonuçları (kendine yeterlilik, şebekeyle alışveriş) bu sapmaya duyarlıdır; etkinin yönü ayrıca ölçülmedi." } else { "Büyüklük Türkiye dağılımıyla uyumludur." }
            ),
        },
        Finding {
            id: "D7",
            status: {
                let (lo, hi) = (ld.real_hp_kwh_day.iter().cloned().fold(f64::MAX, f64::min), ld.real_hp_kwh_day.iter().cloned().fold(0.0, f64::max));
                if ld.sim_hp_kwh_day_cold >= lo && ld.sim_hp_kwh_day_cold <= hi {
                    "ok"
                } else if ld.sim_hp_kwh_day_cold >= 0.5 * lo && ld.sim_hp_kwh_day_cold <= 1.5 * hi {
                    "partial"
                } else {
                    "fail"
                }
            },
            text: format!(
                "Isı pompası: simülasyondaki {} ısı pompalı ev, sıcaklığı gerçek Kasım'a en yakın olan soğuk senaryoda günde ortalama {:.1} kWh, dört senaryonun ortalamasında {:.1} kWh elektrik çeker (ılık senaryolar ısıtmayı azaltır, bkz. D3); ölçülen iki Alman evinde {} kWh/gün. Konstanz'ın Kasım-Aralık sıcaklığı Ankara'ya yakındır, ama ev büyüklüğü ve yalıtım bilinmiyor. 20 evden çoğunun ısı pompalı olması da bir tasarım varsayımıdır.",
                ld.sim_hp_homes, ld.sim_hp_kwh_day_cold, ld.sim_hp_kwh_day_mean,
                ld.real_hp_kwh_day.iter().map(|x| format!("{:.1}", x)).collect::<Vec<_>>().join(" ve ")
            ),
        },
        Finding {
            id: "D8",
            status: if ld.real_ev_kwh_day > 0.0 && ld.sim_ev_kwh_day >= 0.5 * ld.real_ev_kwh_day && ld.sim_ev_kwh_day <= 2.0 * ld.real_ev_kwh_day { "ok" } else { "partial" },
            text: format!(
                "Elektrikli araç: simülasyondaki {} araçlı ev evde günde ortalama {:.1} kWh şarj eder; ölçülen tek araçlı Alman evinde {:.1} kWh/gün. Gerçek tarafta tek bir ev olduğu için bu yalnızca bir büyüklük kontrolüdür.",
                ld.sim_ev_homes, ld.sim_ev_kwh_day, ld.real_ev_kwh_day
            ),
        },
        Finding {
            id: "D9",
            status: "unvalidated",
            text: "Şehir binalarının yükleri (apartman blokları, ofis, AVM, fabrika vardiyaları, cami, okul) hâlâ model varsayımıdır; açık veya Türkiye'ye ait bina yük verisi bulunamadı. İşletmeci verisi (sayaç profilleri) gelirse aynı karşılaştırma yapılabilir.".to_string(),
        },
    ];
    // keep ids stable even if a finding is dropped later
    findings.sort_by_key(|f| f.id);

    Validation {
        real: rs,
        scenarios: rows,
        clear_profile: profile,
        loads: ld,
        findings,
        notes: vec![
            "PVGIS saatleri UTC'dir (hh:10 damgası, saatlik ortalama); Türkiye UTC+3 olduğundan yerel saate çevrildi. Damganın saatin başını mı ortasını mı gösterdiği kesin değildir (≈ ±20 dk kayma); karşılaştırma saatlik çözünürlüktedir.",
            "Senaryolar sentetik iklimlerdir (açık gün, bulutlu gün ...), belirli bir tarihin tahmini değildir; ortalama ve dağılım karşılaştırılır, tek tek günler değil.",
            "Gerçek veri: 2015-2020, 12 Kasım - 12 Aralık, Ankara. Daha uzun/başka bir pencere farklı çıkabilir.",
            "Model parametreleri bu karşılaştırmaya göre ayarlanmadı (kalibrasyon yapılmadı); sapmalar olduğu gibi raporlanır.",
            "Ev yükleri: gerçek taraf Open Power System Data'nın Konstanz'daki 6 konutudur (2015-2018, 12 Kasım - 12 Aralık); Türkiye için yalnız yıllık tüketim dağılımı (EPDK tarife limitlerini aşan abone payı) vardır, saatlik Türk hane profili bulunamadı.",
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_embedded_summary_parses_and_has_a_full_window() {
        let v = validate(7);
        assert!(v.real.days >= 180, "{}", v.real.days);
        assert!(v.real.yield_p10 < v.real.yield_p50 && v.real.yield_p50 < v.real.yield_p90 && v.real.yield_p90 <= v.real.yield_max);
        assert_eq!(v.scenarios.len(), 4);
        assert_eq!(v.clear_profile.sim_w.len(), 24);
        assert_eq!(v.clear_profile.real_w.len(), 24);
    }

    #[test]
    fn the_pv_shape_matches_real_data_in_time_of_day_and_the_clear_scenario_is_the_sunniest() {
        let v = validate(7);
        // both peak around local solar noon (12:30 in Ankara in November)
        assert!((11..=13).contains(&v.clear_profile.peak_hour_sim), "{}", v.clear_profile.peak_hour_sim);
        assert!((11..=13).contains(&v.clear_profile.peak_hour_real), "{}", v.clear_profile.peak_hour_real);
        assert!(v.clear_profile.corr > 0.95, "profile correlation {}", v.clear_profile.corr);
        // nothing at night, in both
        assert!(v.clear_profile.sim_w[..5].iter().all(|&x| x == 0.0) && v.clear_profile.real_w[..5].iter().all(|&x| x == 0.0));
        let y = |id: &str| v.scenarios.iter().find(|s| s.id == id).unwrap().yield_mean;
        assert!(y("clear") > y("cloudy") && y("cloudy") > y("windy"));
    }

    #[test]
    fn the_known_gaps_are_reported_not_hidden() {
        let v = validate(7);
        let f = |id: &str| v.findings.iter().find(|f| f.id == id).unwrap();
        assert_eq!(f("D9").status, "unvalidated", "city building loads are not validated");
        assert_ne!(f("D5").status, "unvalidated", "household loads are compared with measured homes");
        // wind: the scenarios assume far more wind than the reanalysis shows (this is the finding, so a regression guard)
        let clear = v.scenarios.iter().find(|s| s.id == "clear").unwrap();
        assert!(clear.wind_cf > 10.0 * v.real.wind_cf_115, "scenario CF {} vs real {}", clear.wind_cf, v.real.wind_cf_115);
        assert_eq!(f("D4").status, "fail");
    }

    #[test]
    fn the_household_load_comparison_is_complete_and_consistent() {
        let v = validate(7);
        let l = &v.loads;
        assert!(l.real_homes.len() >= 5, "{}", l.real_homes.len());
        assert!(l.real_homes.iter().all(|h| h.days >= 20 && h.base_kwh_day > 2.0 && h.base_kwh_day < 40.0));
        assert_eq!(l.sim_shape.len(), 24);
        assert_eq!(l.real_shape.len(), 24);
        // shapes are normalised: an average hour is 1
        assert!((l.sim_shape.iter().sum::<f64>() / 24.0 - 1.0).abs() < 1e-6);
        assert!((l.real_shape.iter().sum::<f64>() / 24.0 - 1.0).abs() < 1e-6);
        assert!(l.sim_base_min <= l.sim_base_mean && l.sim_base_mean <= l.sim_base_max);
        assert!(l.sim_hp_homes > 0 && l.sim_ev_homes > 0 && l.real_hp_kwh_day.len() == 2);
        assert!(l.sim_over_4000_pct <= l.sim_over_3000_pct);
        // the residential evening peak the model assumes is in the evening
        assert!((18..=21).contains(&l.peak_hour_sim), "{}", l.peak_hour_sim);
    }

    #[test]
    fn the_validation_is_deterministic() {
        let (a, b) = (validate(7), validate(7));
        assert_eq!(serde_json::to_string(&a).unwrap(), serde_json::to_string(&b).unwrap());
    }
}
