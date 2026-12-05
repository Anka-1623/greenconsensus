//! City layer around the Çamlık microgrid: apartment districts, office towers, mall + EV hub, school, mosque,
//! an industrial zone (OSB), a city solar field (GES-2), a wind farm (RES-2), a gas power plant (DGKÇS-1)
//! and the 154/34.5 kV substation (TM-1). Buildings use aggregate load profiles; Çamlık stays detailed.
//!
//! The layout (positions, sizes, floors) is defined here once and sent to the UI, so the 3D city and the
//! simulation describe the same buildings.

use crate::weather::{pv_kw_per_kwp, smooth_noise, turbine_kw, Weather};
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const GES2_KWP: f64 = 4000.0;
pub const RES2_UNITS: usize = 4;
pub const RES2_UNIT_KW: f64 = 2500.0;
pub const PLANT_KW: f64 = 24000.0;
pub const TM_MVA: f64 = 50.0;
/// Emission factors, kg CO2e per kWh of electricity, adapted to the EU-27 (see `sources.rs`, K1–K3).
/// A unit test keeps these equal to the sourced values.
/// Gas combined cycle, direct emissions: IPCC AR5 Annex III Table A.III.2 median, 370 g/kWh (K2, cross-checked with K3).
pub const EF_GAS: f64 = 0.370;
/// Grid electricity: EEA, EU-27 greenhouse gas intensity of electricity generation, 2024: 183.4 g CO2e/kWh (K1).
pub const EF_GRID: f64 = 0.1834;

#[derive(Clone, Debug, Serialize)]
pub struct Building {
    pub id: String,
    pub kind: &'static str,
    pub sub: &'static str,
    pub district: &'static str,
    pub name: String,
    pub x: f64,
    pub z: f64,
    pub w: f64,
    pub d: f64,
    pub floors: u32,
    pub roof: &'static str,
    pub shops: bool,
    pub pv_kwp: f64,
    pub flats: u32,
    pub color: u32,
    /// Peak electrical demand used by the profile (kW).
    pub peak_kw: f64,
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct BuildingState {
    pub load_kw: f64,
    pub pv_kw: f64,
    pub today_kwh: f64,
    pub running: bool,
    /// Fraction of demand cut by load shedding (0 = fully served).
    pub shed: f64,
}

/// Operator controls for the city layer.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CityCtl {
    pub plant_enabled: bool,
    pub plant_max_kw: f64,
    pub ges2_enabled: bool,
    pub res2_enabled: bool,
    pub grid_connected: bool,
    pub demand_response: bool,
    pub smart_ev: bool,
}

impl Default for CityCtl {
    fn default() -> Self {
        CityCtl { plant_enabled: true, plant_max_kw: PLANT_KW, ges2_enabled: true, res2_enabled: true, grid_connected: true, demand_response: false, smart_ev: false }
    }
}

/// Partial update sent by the UI.
#[derive(Clone, Debug, Deserialize, Default)]
pub struct CityCtlReq {
    pub plant_enabled: Option<bool>,
    pub plant_max_kw: Option<f64>,
    pub ges2_enabled: Option<bool>,
    pub res2_enabled: Option<bool>,
    pub grid_connected: Option<bool>,
    pub demand_response: Option<bool>,
    pub smart_ev: Option<bool>,
    pub building: Option<String>,
    pub running: Option<bool>,
}

/// Districts shed in this order when the city is islanded and short of supply.
pub const SHED_ORDER: [&str; 6] = ["osb", "plaza", "avm", "merkez", "yeni", "toki"];

#[derive(Clone, Debug, Serialize, Default)]
pub struct CityDay {
    pub load_kwh: f64,
    pub rooftop_kwh: f64,
    pub ges2_kwh: f64,
    pub res2_kwh: f64,
    pub plant_kwh: f64,
    pub import_kwh: f64,
    pub export_kwh: f64,
    pub co2_kg: f64,
    /// Upper bound: local renewables are assumed to displace the marginal gas plant.
    pub co2_avoided_kg: f64,
    /// Lower bound: local renewables are assumed to displace average EU grid electricity.
    pub co2_avoided_avg_kg: f64,
    pub ev_hub_kwh: f64,
    pub unserved_kwh: f64,
    pub curtailed_kwh: f64,
    pub shifted_kwh: f64,
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct District {
    pub id: &'static str,
    pub name: &'static str,
    pub load_kw: f64,
    pub pv_kw: f64,
    pub buildings: usize,
    pub flats: u32,
    pub shed: f64,
}

pub struct City {
    pub buildings: Vec<Building>,
    pub st: Vec<BuildingState>,
    pub ges2_kw: f64,
    pub res2_kw: f64,
    pub plant_kw: f64,
    pub import_kw: f64,
    pub export_kw: f64,
    pub load_kw: f64,
    pub rooftop_kw: f64,
    pub street_kw: f64,
    pub ev_hub_kw: f64,
    /// road traffic intensity 0..1 ([`traffic_level`])
    pub traffic: f64,
    pub camlik_kw: f64,
    pub day: CityDay,
    pub co2_rate_kg_h: f64,
    pub ctl: CityCtl,
    pub unserved_kw: f64,
    pub curtailed_kw: f64,
    pub shift_kw: f64,
    pub backlog_kwh: f64,
    pub shed: BTreeMap<&'static str, f64>,
    seed: u64,
}

const PASTEL: [u32; 9] = [0xefe3c8, 0xf2c9a5, 0xf3e2a0, 0xdcdad3, 0xe9b4a0, 0xcfe3d2, 0xf6f3ec, 0xe7d3b8, 0xd8c7dd];

fn gauss(h: f64, mu: f64, s: f64) -> f64 {
    (-0.5 * ((h - mu) / s).powi(2)).exp()
}
fn window(h: f64, a: f64, b: f64, ramp: f64) -> f64 {
    let up = ((h - a) / ramp + 0.5).clamp(0.0, 1.0);
    let down = ((b - h) / ramp + 0.5).clamp(0.0, 1.0);
    up.min(down)
}
/// Road traffic intensity from 0 (an empty street) to 1 (rush hour). A **model, not a measurement**: weekdays have commuter
/// peaks around 08:00 and 18:00 (Fridays a little heavier in the evening) and a lunchtime shoulder; weekends have one broad
/// leisure hump in the afternoon and evening; nights are quiet. It only drives the animated traffic in the 3D city and the
/// "Trafik" figure in the console; it never enters the energy balance.
pub fn traffic_level(h: f64, workday: bool, friday: bool) -> f64 {
    let v = if workday {
        0.06 + 0.88 * gauss(h, 8.0, 1.0) + if friday { 1.0 } else { 0.94 } * gauss(h, 18.0, 1.4) + 0.5 * gauss(h, 12.8, 2.0)
    } else {
        0.05 + 0.6 * gauss(h, 14.0, 3.2) + 0.45 * gauss(h, 20.5, 1.8)
    };
    v.clamp(0.04, 1.0)
}

/// Weekday index (Mon = 0) for 2026; 1 Jan 2026 is a Thursday.
pub fn weekday(doy: u32) -> u32 {
    (3 + doy - 1) % 7
}

pub fn layout(seed: u64) -> Vec<Building> {
    let mut r = ChaCha8Rng::seed_from_u64(seed ^ 0xC17);
    let mut v: Vec<Building> = vec![];
    let mut n = 0;
    let mut add = |r: &mut ChaCha8Rng, kind: &'static str, sub: &'static str, district: &'static str, name: String, x: f64, z: f64, w: f64, d: f64, floors: u32, roof: &'static str, shops: bool, pv: f64, peak: f64| {
        n += 1;
        let flats = if kind == "apartment" { floors * ((w * d / 6.5).round() as u32).clamp(2, 4) } else { 0 };
        v.push(Building {
            id: format!("B{n:02}"),
            kind,
            sub,
            district,
            name,
            x,
            z,
            w,
            d,
            floors,
            roof,
            shops,
            pv_kwp: pv,
            flats,
            color: PASTEL[crate::random_index(r, 0..PASTEL.len())],
            peak_kw: peak,
        });
    };
    let roof = |r: &mut ChaCha8Rng| if r.gen_bool(0.5) { "hip" } else { "flat" };
    // Merkez mahallesi (west of centre)
    for i in 0..4 {
        let f = r.gen_range(7..=8);
        let rf = roof(&mut r);
        add(&mut r, "apartment", "", "merkez", "Apartman".into(), -60.0 + i as f64 * 7.5, -3.0, 5.2, 3.6, f, rf, true, 0.0, 0.0);
    }
    for i in 0..4 {
        let f = r.gen_range(5..=6);
        add(&mut r, "apartment", "", "merkez", "Apartman".into(), -60.0 + i as f64 * 7.5, 3.5, 5.2, 3.2, f, "hip", false, 0.0, 0.0);
    }
    // Yeni Mahalle (centre, around the mosque)
    for i in 0..3 {
        let f = r.gen_range(6..=8);
        let rf = if i == 1 { "flat" } else { roof(&mut r) };
        add(&mut r, "apartment", "", "yeni", "Apartman".into(), -20.0 + i as f64 * 6.0, -4.0, 4.8, 3.6, f, rf, true, if i == 1 { 30.0 } else { 0.0 }, 0.0);
    }
    for i in 0..3 {
        add(&mut r, "apartment", "", "yeni", "Apartman".into(), -20.0 + i as f64 * 6.0, 3.0, 4.8, 3.2, 5, "hip", false, 0.0, 0.0);
    }
    add(&mut r, "apartment", "", "yeni", "Apartman".into(), -6.0, -4.0, 3.6, 3.4, 7, "flat", true, 0.0, 0.0);
    add(&mut r, "apartment", "", "yeni", "Apartman".into(), -6.0, 3.0, 3.6, 3.4, 7, "flat", false, 0.0, 0.0);
    for i in 0..3 {
        let f = r.gen_range(5..=7);
        add(&mut r, "apartment", "", "yeni", "Apartman".into(), 28.0 + i as f64 * 6.5, -3.5, 4.4, 3.4, f, "hip", true, 0.0, 0.0);
    }
    for i in 0..3 {
        let rf = roof(&mut r);
        let pv = if rf == "flat" && r.gen_bool(0.6) { 25.0 } else { 0.0 };
        add(&mut r, "apartment", "", "yeni", "Apartman".into(), 28.0 + i as f64 * 6.5, 3.0, 4.4, 3.2, 5, rf, false, pv, 0.0);
    }
    for i in 0..2 {
        for j in 0..2 {
            let rf = roof(&mut r);
            add(&mut r, "apartment", "", "yeni", "Apartman".into(), -20.0 + i as f64 * 5.0, 14.0 + j as f64 * 6.0, 4.0, 3.2, 5, rf, false, 0.0, 0.0);
        }
    }
    // Toplu konut (14-storey blocks)
    for i in 0..3 {
        add(&mut r, "apartment", "toki", "toki", "Toplu konut bloğu".into(), 28.0 + i as f64 * 7.0, 15.5, 4.6, 4.6, 14, "flat", false, 40.0, 0.0);
    }
    // Plazalar (CBD, back left)
    let towers: [(&str, f64, f64, u32, u32); 6] = [("stepped", -48.0, -24.0, 38, 0x9ec6dc), ("round", -37.0, -25.0, 30, 0xb7d3c9), ("slab", -58.0, -23.0, 26, 0xc4d0dc), ("crown", -40.0, -15.0, 22, 0xa9bfd6), ("stepped", -54.0, -14.5, 18, 0xd6dfe6), ("slab", -28.0, -16.0, 16, 0xb9c9d3)];
    for (k, (sub, x, z, f, tint)) in towers.into_iter().enumerate() {
        let _ = tint;
        add(&mut r, "tower", sub, "plaza", format!("Plaza {}", k + 1), x, z, 7.0, 7.0, f, "flat", false, 0.0, f as f64 * 18.0);
    }
    add(&mut r, "mosque", "", "yeni", "Merkez Camii".into(), 8.0, -2.0, 12.0, 13.0, 1, "dome", false, 0.0, 55.0);
    add(&mut r, "mall", "", "avm", "AVM + şarj istasyonu".into(), 4.0, 15.5, 15.0, 9.0, 1, "flat", false, 150.0, 700.0);
    add(&mut r, "school", "", "toki", "Ortaokul".into(), 47.0, 14.0, 10.0, 3.2, 3, "flat", false, 40.0, 150.0);
    // OSB: industrial zone (front left)
    add(&mut r, "factory", "sawtooth", "osb", "Tekstil fabrikası".into(), -55.0, 19.0, 15.0, 9.0, 1, "sawtooth", false, 0.0, 1600.0);
    add(&mut r, "factory", "silo", "osb", "Gıda fabrikası".into(), -36.0, 19.0, 13.0, 8.0, 1, "flat", false, 0.0, 1200.0);
    add(&mut r, "factory", "warehouse", "osb", "Lojistik deposu".into(), -55.0, 36.0, 16.0, 8.0, 1, "flat", false, 600.0, 400.0);
    add(&mut r, "factory", "metal", "osb", "Metal işleme".into(), -36.0, 36.0, 13.0, 8.0, 1, "flat", false, 0.0, 2500.0);
    for (b, (_, _, _, _, tint)) in v.iter_mut().filter(|b| b.kind == "tower").zip(towers) {
        b.color = tint;
    }
    v
}

pub const DISTRICTS: [(&str, &str); 6] = [("plaza", "Merkez · plazalar"), ("merkez", "Merkez mahallesi"), ("yeni", "Yeni Mahalle"), ("toki", "Toplu konut + okul"), ("avm", "AVM + şarj"), ("osb", "OSB · sanayi")];

impl City {
    pub fn new(seed: u64) -> City {
        let buildings = layout(seed);
        let st = vec![BuildingState { running: true, ..Default::default() }; buildings.len()];
        City {
            buildings,
            st,
            ges2_kw: 0.0,
            res2_kw: 0.0,
            plant_kw: 0.0,
            import_kw: 0.0,
            export_kw: 0.0,
            load_kw: 0.0,
            rooftop_kw: 0.0,
            street_kw: 0.0,
            ev_hub_kw: 0.0,
            traffic: 0.0,
            camlik_kw: 0.0,
            day: CityDay::default(),
            co2_rate_kg_h: 0.0,
            ctl: CityCtl::default(),
            unserved_kw: 0.0,
            curtailed_kw: 0.0,
            shift_kw: 0.0,
            backlog_kwh: 0.0,
            shed: BTreeMap::new(),
            seed,
        }
    }

    /// Applies an operator command; returns a log line describing it.
    pub fn control(&mut self, r: &CityCtlReq) -> Result<String, String> {
        let mut msg = vec![];
        let on = |b: bool| if b { "devrede" } else { "devre dışı" };
        if let Some(v) = r.plant_enabled {
            self.ctl.plant_enabled = v;
            msg.push(format!("DGKÇS-1 {}", on(v)));
        }
        if let Some(v) = r.plant_max_kw {
            self.ctl.plant_max_kw = v.clamp(0.0, PLANT_KW);
            msg.push(format!("DGKÇS-1 üst sınır {} MW", format!("{:.1}", self.ctl.plant_max_kw / 1000.0).replace('.', ",")));
        }
        if let Some(v) = r.ges2_enabled {
            self.ctl.ges2_enabled = v;
            msg.push(format!("GES-2 {}", on(v)));
        }
        if let Some(v) = r.res2_enabled {
            self.ctl.res2_enabled = v;
            msg.push(format!("RES-2 {}", on(v)));
        }
        if let Some(v) = r.grid_connected {
            self.ctl.grid_connected = v;
            msg.push(if v { "Ulusal şebeke bağlantısı geri geldi".into() } else { "Ulusal şebeke bağlantısı kesildi: ada modu".to_string() });
        }
        if let Some(v) = r.demand_response {
            self.ctl.demand_response = v;
            msg.push(format!("OSB talep yönetimi {}", if v { "açık" } else { "kapalı" }));
        }
        if let Some(v) = r.smart_ev {
            self.ctl.smart_ev = v;
            msg.push(format!("AVM akıllı şarj {}", if v { "açık" } else { "kapalı" }));
        }
        if let (Some(id), Some(run)) = (&r.building, r.running) {
            let i = self.buildings.iter().position(|b| &b.id == id).ok_or("bina yok")?;
            self.st[i].running = run;
            msg.push(format!("{} {}", self.buildings[i].name, if run { "çalışıyor" } else { "durduruldu" }));
        }
        if msg.is_empty() {
            return Err("değişiklik yok".into());
        }
        Ok(msg.join(" · "))
    }

    pub fn reset_day(&mut self) {
        self.day = CityDay::default();
        for s in &mut self.st {
            s.today_kwh = 0.0;
        }
    }

    /// One substep. `camlik_kw` is the Çamlık microgrid exchange through TR-1 (+ import, − export).
    pub fn step(&mut self, doy: u32, h: f64, dth: f64, w: &Weather, sun: (f64, f64), camlik_kw: f64) {
        let pvf = pv_kw_per_kwp(w);
        let wd = weekday(doy);
        let workday = wd < 5;
        let friday = wd == 4;
        self.traffic = traffic_level(h, workday, friday);
        let tt = doy as f64 * 24.0 + h;
        let noon = (sun.0 + sun.1) / 2.0;
        let prayers = [sun.0 - 1.3, noon + 0.1, noon + (sun.1 - noon) * 0.62, sun.1 + 0.05, sun.1 + 1.4];
        let res_profile = 0.22 + 0.45 * gauss(h, 7.5, 1.0) + 0.22 * gauss(h, 13.0, 1.6) + 0.95 * gauss(h, 20.0, 1.7);
        let mut load = 0.0;
        let mut roof = 0.0;
        let mut ev_hub = 0.0;
        let mut factory_kw = 0.0;
        for (i, b) in self.buildings.iter().enumerate() {
            let nz = 0.88 + 0.24 * smooth_noise(tt / 0.5, self.seed + 500 + i as u64);
            let mut kw = match b.kind {
                // flats: lighter than detached homes (mostly gas heating) + common areas (lift, stairs)
                "apartment" => b.flats as f64 * 0.72 * res_profile * nz + 2.5 + if b.shops { 6.0 * window(h, 9.0, 21.0, 0.5) } else { 0.0 },
                "tower" => {
                    let occ = if workday { window(h, 8.0, 19.0, 1.0) } else { 0.15 * window(h, 10.0, 17.0, 1.0) };
                    b.peak_kw * (0.22 + 0.78 * occ) * nz
                }
                "mall" => {
                    ev_hub = 6.0 * 22.0 * (0.15 + 0.6 * window(h, 10.0, 21.0, 1.0)) * (0.7 + 0.6 * smooth_noise(tt / 0.3, self.seed + 77));
                    b.peak_kw * (0.25 + 0.75 * window(h, 10.0, 22.0, 0.5)) * nz + ev_hub
                }
                "school" => b.peak_kw * if workday { 0.15 + 0.85 * window(h, 8.0, 16.0, 0.5) } else { 0.12 },
                "mosque" => {
                    let mut p = 0.0f64;
                    for (k, t) in prayers.iter().enumerate() {
                        let boost = if k == 1 && friday { 3.0 } else { 1.0 };
                        p = p.max(boost * window(h, *t - 0.1, *t + 0.5, 0.15));
                    }
                    12.0 + (b.peak_kw - 12.0) * p.min(1.0) + if friday { 20.0 * window(h, noon - 0.4, noon + 0.9, 0.2) } else { 0.0 }
                }
                "factory" => {
                    let shift = match b.sub {
                        "sawtooth" => if workday { window(h, 6.0, 22.0, 0.3) } else { 0.1 },
                        "silo" => 0.75 + 0.25 * window(h, 6.0, 18.0, 0.5),
                        "warehouse" => window(h, 6.0, 20.0, 0.5) * if wd == 6 { 0.3 } else { 1.0 },
                        _ => if workday { window(h, 7.0, 17.0, 0.3) } else { 0.05 },
                    };
                    b.peak_kw * (0.08 + 0.92 * shift) * nz
                }
                _ => 0.0,
            };
            if !self.st[i].running {
                kw = if b.kind == "factory" { b.peak_kw * 0.03 } else { kw * 0.1 };
                if b.kind == "mall" {
                    ev_hub = 0.0;
                }
            }
            if b.kind == "factory" {
                factory_kw += kw;
            }
            let pv = b.pv_kwp * pvf;
            self.st[i].load_kw = kw;
            self.st[i].pv_kw = pv;
            load += kw;
            roof += pv;
        }
        self.street_kw = if w.sun_elev < -2.0 { 150.0 } else if w.sun_elev < 2.0 { 75.0 } else { 0.0 };
        load += self.street_kw;
        self.ev_hub_kw = ev_hub;
        let ctl = self.ctl.clone();
        self.ges2_kw = if ctl.ges2_enabled { GES2_KWP * pvf * 0.97 } else { 0.0 };
        self.res2_kw = if ctl.res2_enabled { RES2_UNITS as f64 * turbine_kw(w.wind_ms * 1.12, RES2_UNIT_KW) } else { 0.0 };
        self.rooftop_kw = roof;
        self.camlik_kw = camlik_kw;
        let renew = roof + self.ges2_kw + self.res2_kw;
        // flexible demand: 25 % of factory load (demand response) and half of the EV hub (smart charging)
        // is postponed while fossil supply is needed and caught up when renewables are in surplus
        let net0 = load + camlik_kw - renew;
        let flex = if ctl.demand_response { factory_kw * 0.25 } else { 0.0 } + if ctl.smart_ev { ev_hub * 0.5 } else { 0.0 };
        let mut shift = 0.0;
        if flex > 0.0 {
            if net0 > 0.0 {
                shift = -flex.min(net0);
                self.backlog_kwh += -shift * dth;
            } else if self.backlog_kwh > 0.0 {
                shift = (-net0).min(flex.max(300.0)).min(self.backlog_kwh / dth);
                self.backlog_kwh -= shift * dth;
            }
        } else if self.backlog_kwh > 0.0 {
            shift = (self.backlog_kwh / dth).min(600.0);
            self.backlog_kwh -= shift * dth;
        }
        self.shift_kw = shift;
        load += shift;
        self.load_kw = load;
        // dispatch: renewables first, then the gas plant, then the national grid
        let net = load + camlik_kw - renew;
        let pmax = if ctl.plant_enabled { ctl.plant_max_kw.clamp(0.0, PLANT_KW) } else { 0.0 };
        self.plant_kw = net.clamp(0.0, pmax);
        if ctl.grid_connected {
            self.import_kw = (net - self.plant_kw).max(0.0);
            self.export_kw = (-net).max(0.0);
            self.unserved_kw = 0.0;
            self.curtailed_kw = 0.0;
        } else {
            // island mode: no exchange; shortfalls are shed by district, surpluses curtailed
            self.import_kw = 0.0;
            self.export_kw = 0.0;
            self.unserved_kw = (net - self.plant_kw).max(0.0);
            self.curtailed_kw = (-net).max(0.0);
        }
        self.shed.clear();
        if self.unserved_kw > 0.0 {
            let mut dl: BTreeMap<&str, f64> = BTreeMap::new();
            for (b, st) in self.buildings.iter().zip(&self.st) {
                *dl.entry(b.district).or_insert(0.0) += st.load_kw;
            }
            let mut rem = self.unserved_kw;
            for d in SHED_ORDER {
                let l = dl.get(d).copied().unwrap_or(0.0);
                if rem <= 0.0 || l <= 0.0 {
                    continue;
                }
                let cut = rem.min(l);
                self.shed.insert(d, cut / l);
                rem -= cut;
            }
        }
        for (b, st) in self.buildings.iter().zip(self.st.iter_mut()) {
            st.shed = self.shed.get(b.district).copied().unwrap_or(0.0);
            st.today_kwh += st.load_kw * (1.0 - st.shed) * dth;
        }
        let used_renew = (renew - self.export_kw - self.curtailed_kw).max(0.0);
        self.co2_rate_kg_h = self.plant_kw * EF_GAS + self.import_kw * EF_GRID;
        let d = &mut self.day;
        d.load_kwh += (load - self.unserved_kw) * dth;
        d.rooftop_kwh += roof * dth;
        d.ges2_kwh += self.ges2_kw * dth;
        d.res2_kwh += self.res2_kw * dth;
        d.plant_kwh += self.plant_kw * dth;
        d.import_kwh += self.import_kw * dth;
        d.export_kwh += self.export_kw * dth;
        d.co2_kg += self.co2_rate_kg_h * dth;
        d.co2_avoided_kg += used_renew * EF_GAS * dth;
        d.co2_avoided_avg_kg += used_renew * EF_GRID * dth;
        d.ev_hub_kwh += ev_hub * dth;
        d.unserved_kwh += self.unserved_kw * dth;
        d.curtailed_kwh += self.curtailed_kw * dth;
        d.shifted_kwh += shift.abs() * dth / 2.0;
    }

    pub fn districts(&self) -> Vec<District> {
        let mut m: BTreeMap<&str, District> = BTreeMap::new();
        for (id, name) in DISTRICTS {
            m.insert(id, District { id, name, ..Default::default() });
        }
        for (b, s) in self.buildings.iter().zip(&self.st) {
            if let Some(d) = m.get_mut(b.district) {
                d.load_kw += s.load_kw;
                d.pv_kw += s.pv_kw;
                d.buildings += 1;
                d.flats += b.flats;
                d.shed = s.shed;
            }
        }
        DISTRICTS.iter().map(|(id, _)| m.remove(id).unwrap()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::traffic_level;

    #[test]
    fn rush_hours_are_busier_than_nights_and_weekends_are_calmer() {
        let wk = |h| traffic_level(h, true, false);
        assert!(wk(8.0) > 0.85 && wk(18.0) > 0.85, "weekday commuter peaks");
        assert!(wk(3.0) < 0.1, "quiet night");
        assert!(wk(12.8) > wk(10.0) - 0.01 && wk(12.8) < wk(8.0), "lunchtime shoulder is below the peaks");
        assert!(traffic_level(8.0, false, false) < wk(8.0) - 0.4, "a Saturday morning is far calmer than a weekday morning");
        assert!(traffic_level(18.0, true, true) >= wk(18.0), "Friday evening is at least as busy");
    }

    #[test]
    fn traffic_level_stays_inside_zero_to_one_all_day() {
        for wd in [(true, false), (true, true), (false, false)] {
            for i in 0..=240 {
                let v = traffic_level(i as f64 / 10.0, wd.0, wd.1);
                assert!((0.04..=1.0).contains(&v), "{v} at {}", i as f64 / 10.0);
            }
        }
    }
}
