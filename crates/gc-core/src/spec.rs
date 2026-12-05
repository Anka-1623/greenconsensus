//! Home equipment profiles, generated from a seed with 2026-market ranges.

use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::Serialize;

pub const PANEL_W: f64 = 435.0;

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Heating {
    HeatPump,
    Combi,
    AirCon,
}

impl Heating {
    pub fn label(self) -> &'static str {
        match self {
            Heating::HeatPump => "Isı pompası",
            Heating::Combi => "Doğalgaz kombi",
            Heating::AirCon => "Klima",
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct EvSpec {
    pub model: String,
    pub capacity_kwh: f64,
    pub charger_kw: f64,
    /// Hours of the day the car is away (None = stays home).
    pub away_from: Option<f64>,
    pub away_to: Option<f64>,
    /// Energy used by the daily trip, deducted on arrival.
    pub trip_kwh: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct HomeSpec {
    pub id: String,
    pub idx: usize,
    pub feeder: char,
    pub occupants: u8,
    pub panels: u32,
    pub pv_kwp: f64,
    pub battery_kwh: f64,
    pub battery_kw: f64,
    pub ev: Option<EvSpec>,
    pub heating: Heating,
    pub heating_label: String,
    /// Design thermal capacity of the heating system (kW thermal).
    pub heating_kw_th: f64,
    pub load_scale: f64,
}

const EVS: [(&str, f64); 5] = [
    ("Togg T10X Standart Menzil", 52.4),
    ("Togg T10X Uzun Menzil", 88.5),
    ("Tesla Model Y", 62.5),
    ("BYD Atto 3", 60.5),
    ("Renault Megane E-Tech", 60.0),
];

pub fn generate_homes(seed: u64) -> Vec<HomeSpec> {
    let mut r = ChaCha8Rng::seed_from_u64(seed);
    (0..20)
        .map(|i| {
            // about 30 % of homes have no usable roof (tenants, shading): they rely on neighbours and GES-1
            let panels: u32 = if r.gen_bool(0.3) { 0 } else { r.gen_range(7..=23) };
            let battery_kwh = if panels == 0 { 0.0 } else { [0.0, 0.0, 5.0, 10.0, 10.0, 15.0][crate::random_index(&mut r, 0..6)] };
            let ev = if r.gen_bool(0.4) {
                let (m, c) = EVS[crate::random_index(&mut r, 0..EVS.len())];
                let charger_kw = if r.gen_bool(0.6) { 7.4 } else { 11.0 };
                let (away_from, away_to) = match r.gen_range(0..3) {
                    0 => (None, None),
                    1 => (Some(8.0), Some(18.0)),
                    _ => (Some(9.0), Some(17.5)),
                };
                Some(EvSpec { model: m.into(), capacity_kwh: c, charger_kw, away_from, away_to, trip_kwh: r.gen_range(5.0..12.0) })
            } else {
                None
            };
            let heating = match r.gen_range(0..10) {
                0..=3 => Heating::HeatPump,
                4..=7 => Heating::Combi,
                _ => Heating::AirCon,
            };
            let heating_kw_th = match heating {
                Heating::HeatPump => {
                    if r.gen_bool(0.5) { 6.0 } else { 8.0 }
                }
                Heating::Combi => 24.0,
                Heating::AirCon => 7.0,
            };
            let occupants: u8 = r.gen_range(1..=5);
            let mut h = HomeSpec {
                id: format!("E{:02}", i + 1),
                idx: i,
                feeder: if i < 10 { 'A' } else { 'B' },
                occupants,
                panels,
                pv_kwp: panels as f64 * PANEL_W / 1000.0,
                battery_kwh,
                battery_kw: (battery_kwh * 0.5).min(5.0),
                ev,
                heating,
                heating_label: String::new(),
                heating_kw_th,
                load_scale: 0.55 + 0.18 * occupants as f64,
            };
            if i == 10 {
                // E11: no rooftop PV, the typical receiving home in the demo
                h.panels = 0;
                h.pv_kwp = 0.0;
                h.battery_kwh = 0.0;
                h.battery_kw = 0.0;
            }
            if i == 6 {
                // E07 is the home shown on the phone; its profile is fixed.
                h.panels = 19;
                h.pv_kwp = 19.0 * PANEL_W / 1000.0;
                h.battery_kwh = 10.0;
                h.battery_kw = 5.0;
                h.ev = Some(EvSpec {
                    model: "Togg T10X Standart Menzil".into(),
                    capacity_kwh: 52.4,
                    charger_kw: 7.4,
                    away_from: Some(8.0),
                    away_to: Some(17.0),
                    trip_kwh: 7.0,
                });
                h.heating = Heating::HeatPump;
                h.heating_kw_th = 8.0;
                h.occupants = 3;
                h.load_scale = 0.55 + 0.18 * 3.0;
            }
            h.heating_label = match h.heating {
                Heating::Combi => h.heating.label().to_string(),
                _ => format!("{} {} kW", h.heating.label(), h.heating_kw_th),
            };
            h
        })
        .collect()
}
