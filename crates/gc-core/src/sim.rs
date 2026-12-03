//! Microgrid simulation: 20 homes, GES-1 solar field, RES-1 wind turbine, community battery, TR-1 transformer.
//! Allocation order per step: own PV → own EV → own battery → neighbours and community plants (proportional)
//! → community battery → upstream grid through TR-1.

use crate::city::{weekday, City, CityCtlReq};
use crate::consensus::{ConsensusConfig, Mode, Pool, RoundResult};
use crate::ledger::{Block, Ledger};
use crate::spec::{generate_homes, Heating, HomeSpec};
use crate::weather::{pv_kw_per_kwp, scenarios, smooth_noise, sun_times, turbine_kw, weather_at, Scenario, Weather};
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::Serialize;
use std::collections::{BTreeMap, VecDeque};

pub const START_DOY: u32 = 331; // 27 Kasım 2026
pub const GES_KWP: f64 = 60.0;
pub const RES_KW: f64 = 30.0;
pub const CBAT_KWH: f64 = 200.0;
pub const CBAT_KW: f64 = 100.0;
pub const TR_KVA: f64 = 400.0;
const WINDOW_S: f64 = 900.0;
const HIST_S: f64 = 300.0;
const SUBSTEP_S: f64 = 30.0;
const ETA_SAME: f64 = 0.97;
const ETA_CROSS: f64 = 0.95;
const ETA_PLANT: f64 = 0.96;

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum DevKind {
    Heating,
    Washer,
    Dishwasher,
    Oven,
    Boiler,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum DevState {
    Off,
    On,
    Waiting { deadline_h: f64 },
    Running { remaining_min: f64 },
}

#[derive(Clone, Debug, Serialize)]
pub struct Device {
    pub id: &'static str,
    pub name: String,
    pub kind: DevKind,
    pub rated_kw: f64,
    pub program_min: f64,
    pub state: DevState,
    pub kw: f64,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum EvMode {
    Solar,
    Night,
    Now,
    Off,
}

impl EvMode {
    pub fn parse(s: &str) -> Option<EvMode> {
        Some(match s {
            "solar" => EvMode::Solar,
            "night" => EvMode::Night,
            "now" => EvMode::Now,
            "off" => EvMode::Off,
            _ => return None,
        })
    }
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct Today {
    pub pv_kwh: f64,
    pub load_kwh: f64,
    pub shared_out_kwh: f64,
    pub shared_in_kwh: f64,
    pub import_kwh: f64,
    pub export_kwh: f64,
    pub ev_kwh: f64,
    pub self_kwh: f64,
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct SolarSplit {
    pub house: f64,
    pub ev: f64,
    pub battery: f64,
    pub neighbors: f64,
    pub grid: f64,
    pub top_neighbor: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Trip {
    pub depart_h: f64,
    pub return_h: f64,
    pub kwh: f64,
    pub kind: &'static str,
    pub started: bool,
    pub done: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct HomeSample {
    pub t_abs: f64,
    pub pv_kw: f32,
    pub load_kw: f32,
    pub bat_pct: f32,
    pub ev_pct: f32,
    pub grid_kw: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct HomeState {
    pub soc_kwh: f64,
    pub ev_soc_kwh: f64,
    pub ev_mode: EvMode,
    pub ev_home: bool,
    pub ev_target: f64,
    pub ev_trips: Vec<Trip>,
    pub ev_depart_h: f64,
    pub ev_return_h: f64,
    pub ev_stay_home: bool,
    pub setpoint_day: f64,
    pub setpoint_night: f64,
    pub bat_reserve: f64,
    pub share: bool,
    pub devices: Vec<Device>,
    pub indoor_c: f64,
    pub pv_kw: f64,
    pub base_kw: f64,
    pub heat_kw: f64,
    pub dev_kw: f64,
    pub ev_kw: f64,
    pub house_kw: f64,
    pub load_kw: f64,
    pub bat_kw: f64,
    pub residual_kw: f64,
    pub shared_out_kw: f64,
    pub shared_in_kw: f64,
    pub grid_kw: f64,
    pub solar: SolarSplit,
    pub today: Today,
}

#[derive(Clone, Debug, Serialize)]
pub struct Event {
    pub t_abs: f64,
    pub time: String,
    pub kind: &'static str,
    pub home: Option<String>,
    pub text: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct Sample {
    pub t_abs: f64,
    pub h: f64,
    pub rooftop_kw: f64,
    pub ges_kw: f64,
    pub res_kw: f64,
    pub load_kw: f64,
    pub shared_kw: f64,
    pub tr_kw: f64,
    pub cbat_pct: f64,
    pub e07_pv: f64,
    pub e07_load: f64,
    pub city_load_kw: f64,
    pub city_renew_kw: f64,
    pub plant_kw: f64,
    pub city_import_kw: f64,
    pub co2_kg_h: f64,
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct DayTotals {
    pub rooftop_kwh: f64,
    pub ges_kwh: f64,
    pub res_kwh: f64,
    pub load_kwh: f64,
    pub shared_kwh: f64,
    pub import_kwh: f64,
    pub export_kwh: f64,
    pub loss_kwh: f64,
    pub ev_kwh: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct Flow {
    pub from: String,
    pub to: String,
    pub kw: f64,
    pub eta: f64,
}

struct Plan {
    h: f64,
    home: usize,
    dev: &'static str,
    action: &'static str,
}

pub struct Sim {
    pub seed: u64,
    /// Community sharing on (the product) or off (counterfactual: every home and plant trades only with the grid; no community
    /// battery). Only the paired analysis in `counterfactual.rs` turns it off.
    pub community_sharing: bool,
    pub homes: Vec<HomeSpec>,
    pub st: Vec<HomeState>,
    pub t: f64,
    pub day: u32,
    pub speed: f64,
    pub paused: bool,
    pub scenario: usize,
    pub scenarios: Vec<Scenario>,
    pub weather: Weather,
    pub sun: (f64, f64),
    pub ges_kw: f64,
    pub res_kw: f64,
    pub cbat_kwh: f64,
    pub cbat_kw: f64,
    pub import_kw: f64,
    pub export_kw: f64,
    pub tr_loss_kw: f64,
    pub line_loss_kw: f64,
    pub flows: Vec<Flow>,
    pub history: VecDeque<Sample>,
    pub ledger: Ledger,
    pub pool: Pool,
    pub last_round: Option<RoundResult>,
    pub events: VecDeque<Event>,
    pub day_totals: DayTotals,
    pub tick: u64,
    pub city: City,
    alarm: bool,
    pub home_hist: Vec<VecDeque<HomeSample>>,
    pub home_events: Vec<VecDeque<Event>>,
    window: BTreeMap<(String, String), (f64, f64)>,
    window_end: f64,
    hist_next: f64,
    plans: Vec<Plan>,
    plan_idx: usize,
    rng: ChaCha8Rng,
}

fn gauss(h: f64, mu: f64, s: f64) -> f64 {
    (-0.5 * ((h - mu) / s).powi(2)).exp()
}

/// Typical Turkish household base load (lighting, fridge, cooking, electronics) in kW for load_scale 1.
fn base_profile(h: f64) -> f64 {
    0.22 + 0.45 * gauss(h, 7.5, 1.0) + 0.22 * gauss(h, 13.0, 1.6) + 0.95 * gauss(h, 20.0, 1.7)
}

pub fn clock(h: f64) -> String {
    let m = (h * 60.0).floor() as i64;
    format!("{:02}:{:02}", (m / 60).rem_euclid(24), m.rem_euclid(60))
}

const MONTHS: [&str; 12] = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

pub fn date_label(doy: u32) -> String {
    let lens = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let (mut d, mut y) = (doy, 2026);
    loop {
        let ylen = 365;
        if d <= ylen {
            break;
        }
        d -= ylen;
        y += 1;
    }
    let mut m = 0;
    while d > lens[m] {
        d -= lens[m];
        m += 1;
    }
    format!("{} {} {}", d, MONTHS[m], y)
}

fn devices_for(spec: &HomeSpec) -> Vec<Device> {
    vec![
        Device { id: "heat", name: spec.heating.label().to_string(), kind: DevKind::Heating, rated_kw: 0.0, program_min: 0.0, state: DevState::On, kw: 0.0 },
        Device { id: "washer", name: "Çamaşır makinesi".into(), kind: DevKind::Washer, rated_kw: 2.0, program_min: 90.0, state: DevState::Off, kw: 0.0 },
        Device { id: "dish", name: "Bulaşık makinesi".into(), kind: DevKind::Dishwasher, rated_kw: 1.8, program_min: 120.0, state: DevState::Off, kw: 0.0 },
        Device { id: "oven", name: "Fırın".into(), kind: DevKind::Oven, rated_kw: 2.2, program_min: 0.0, state: DevState::Off, kw: 0.0 },
        Device { id: "boiler", name: "Termosifon".into(), kind: DevKind::Boiler, rated_kw: 2.0, program_min: 75.0, state: DevState::Off, kw: 0.0 },
    ]
}

impl Sim {
    pub fn new(seed: u64, start_h: f64) -> Sim {
        let homes = generate_homes(seed);
        let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x5EED);
        let st = homes
            .iter()
            .map(|h| {
                let ev_soc = h.ev.as_ref().map(|e| e.capacity_kwh * if h.idx == 6 { 0.42 } else { rng.gen_range(0.35..0.75) }).unwrap_or(0.0);
                HomeState {
                    soc_kwh: h.battery_kwh * if h.idx == 6 { 0.35 } else { rng.gen_range(0.2..0.5) },
                    ev_soc_kwh: ev_soc,
                    ev_mode: match &h.ev {
                        Some(e) if e.away_from.is_none() && h.pv_kwp > 0.0 => EvMode::Solar,
                        _ => EvMode::Night,
                    },
                    ev_home: true,
                    ev_target: 0.8,
                    ev_trips: vec![],
                    ev_depart_h: h.ev.as_ref().and_then(|e| e.away_from).unwrap_or(8.0),
                    ev_return_h: h.ev.as_ref().and_then(|e| e.away_to).unwrap_or(17.0),
                    ev_stay_home: false,
                    setpoint_day: 21.0,
                    setpoint_night: 18.0,
                    bat_reserve: 0.1,
                    share: true,
                    devices: devices_for(h),
                    indoor_c: 21.0,
                    pv_kw: 0.0,
                    base_kw: 0.0,
                    heat_kw: 0.0,
                    dev_kw: 0.0,
                    ev_kw: 0.0,
                    house_kw: 0.0,
                    load_kw: 0.0,
                    bat_kw: 0.0,
                    residual_kw: 0.0,
                    shared_out_kw: 0.0,
                    shared_in_kw: 0.0,
                    grid_kw: 0.0,
                    solar: SolarSplit::default(),
                    today: Today::default(),
                }
            })
            .collect();
        let n_homes = homes.len();
        let mut s = Sim {
            seed,
            community_sharing: true,
            homes,
            st,
            t: 0.0,
            day: START_DOY,
            speed: 60.0,
            paused: false,
            scenario: 0,
            scenarios: scenarios(),
            weather: Weather::default(),
            sun: sun_times(START_DOY),
            ges_kw: 0.0,
            res_kw: 0.0,
            cbat_kwh: CBAT_KWH * 0.3,
            cbat_kw: 0.0,
            import_kw: 0.0,
            export_kw: 0.0,
            tr_loss_kw: 0.0,
            line_loss_kw: 0.0,
            flows: vec![],
            history: VecDeque::new(),
            ledger: Ledger::default(),
            pool: Pool::new(ConsensusConfig::default(), seed, n_homes),
            last_round: None,
            events: VecDeque::new(),
            day_totals: DayTotals::default(),
            tick: 0,
            city: City::new(seed),
            alarm: false,
            home_hist: vec![VecDeque::new(); n_homes],
            home_events: vec![VecDeque::new(); n_homes],
            window: BTreeMap::new(),
            window_end: WINDOW_S,
            hist_next: 0.0,
            plans: vec![],
            plan_idx: 0,
            rng,
        };
        s.plan_day();
        s.advance(start_h * 3600.0);
        s
    }

    pub fn t_abs(&self) -> f64 {
        (self.day - START_DOY) as f64 * 86400.0 + self.t
    }

    pub fn hour(&self) -> f64 {
        self.t / 3600.0
    }

    fn log(&mut self, kind: &'static str, home: Option<usize>, text: String) {
        let e = Event { t_abs: self.t_abs(), time: clock(self.hour()), kind, home: home.map(|i| self.homes[i].id.clone()), text };
        if let Some(i) = home {
            self.home_events[i].push_front(e.clone());
            self.home_events[i].truncate(30);
        }
        self.events.push_front(e);
        self.events.truncate(60);
    }

    /// Today's car trips: commute on most workdays, random days off, outings on some weekends.
    fn plan_trips(&mut self, i: usize) {
        let wd = weekday(self.day);
        let Some(ev) = &self.homes[i].ev else { return };
        let commute = ev.away_from.is_some();
        let r = &mut self.rng;
        let st = &mut self.st[i];
        st.ev_trips.clear();
        st.ev_stay_home = false;
        let kpk = 0.165;
        let trip = |dep: f64, ret: f64, km: f64, kind: &'static str| Trip { depart_h: dep, return_h: ret, kwh: km * kpk, kind, started: false, done: false };
        if wd < 5 {
            if commute && r.gen_bool(0.88) {
                let dep = st.ev_depart_h + r.gen_range(-0.2..0.2);
                let ret = st.ev_return_h + r.gen_range(-0.2..0.6);
                st.ev_trips.push(trip(dep, ret, r.gen_range(30.0..70.0), "iş"));
            } else if !commute && r.gen_bool(0.3) {
                let dep = r.gen_range(10.0..12.0);
                st.ev_trips.push(trip(dep, dep + r.gen_range(1.5..3.0), r.gen_range(15.0..40.0), "alışveriş"));
            }
        } else if r.gen_bool(if wd == 5 { 0.5 } else { 0.35 }) {
            let dep = r.gen_range(10.0..13.0);
            st.ev_trips.push(trip(dep, dep + r.gen_range(3.0..7.0), r.gen_range(60.0..180.0), "gezi"));
        }
    }

    fn plan_day(&mut self) {
        let mut plans = vec![];
        for i in 0..self.homes.len() {
            self.plan_trips(i);
            if i == 6 {
                plans.push(Plan { h: 9.8, home: i, dev: "boiler", action: "start_solar" });
                plans.push(Plan { h: 10.5, home: i, dev: "washer", action: "start_solar" });
                plans.push(Plan { h: 21.0, home: i, dev: "dish", action: "start_now" });
                plans.push(Plan { h: 18.9, home: i, dev: "oven", action: "on" });
                plans.push(Plan { h: 19.6, home: i, dev: "oven", action: "off" });
                continue;
            }
            let r = &mut self.rng;
            if r.gen_bool(0.6) {
                if self.homes[i].pv_kwp >= 4.5 && r.gen_bool(0.6) {
                    plans.push(Plan { h: r.gen_range(9.0..12.0), home: i, dev: "washer", action: "start_solar" });
                } else {
                    plans.push(Plan { h: r.gen_range(18.0..21.5), home: i, dev: "washer", action: "start_now" });
                }
            }
            if r.gen_bool(0.7) {
                plans.push(Plan { h: r.gen_range(20.0..22.5), home: i, dev: "dish", action: "start_now" });
            }
            if r.gen_bool(0.5) {
                if self.homes[i].pv_kwp > 0.0 {
                    plans.push(Plan { h: r.gen_range(9.0..11.0), home: i, dev: "boiler", action: "start_solar" });
                } else {
                    plans.push(Plan { h: r.gen_range(6.0..7.0), home: i, dev: "boiler", action: "start_now" });
                }
            }
            if r.gen_bool(0.5) {
                let h0 = r.gen_range(18.0..19.5);
                plans.push(Plan { h: h0, home: i, dev: "oven", action: "on" });
                plans.push(Plan { h: h0 + r.gen_range(0.5..1.0), home: i, dev: "oven", action: "off" });
            }
        }
        plans.sort_by(|a, b| a.h.partial_cmp(&b.h).unwrap());
        self.plans = plans;
        self.plan_idx = 0;
    }

    pub fn home_index(&self, id: &str) -> Option<usize> {
        self.homes.iter().position(|h| h.id.eq_ignore_ascii_case(id))
    }

    /// Device control used by the phone app, the operator console and the daily plans.
    pub fn device_action(&mut self, i: usize, dev: &str, action: &str) -> Result<(), String> {
        self.device_action_at(i, dev, action, None)
    }

    pub fn device_action_at(&mut self, i: usize, dev: &str, action: &str, deadline: Option<f64>) -> Result<(), String> {
        let h = self.hour();
        let dl = deadline.map(|d| d.max(h + 0.25)).unwrap_or((h + 4.0).min(16.0).max(h + 0.25));
        let di = self.st[i].devices.iter().position(|d| d.id == dev).ok_or("cihaz yok")?;
        let (kind, name, prog) = {
            let d = &self.st[i].devices[di];
            (d.kind, d.name.clone(), d.program_min)
        };
        let cur = self.st[i].devices[di].state.clone();
        let next = match (kind, action) {
            (DevKind::Heating | DevKind::Oven, "toggle") => if cur == DevState::Off { DevState::On } else { DevState::Off },
            (DevKind::Heating | DevKind::Oven, "on") => DevState::On,
            (_, "off") | (_, "cancel") => DevState::Off,
            (DevKind::Washer | DevKind::Dishwasher | DevKind::Boiler, "toggle") => {
                if cur == DevState::Off { DevState::Waiting { deadline_h: dl } } else { DevState::Off }
            }
            (DevKind::Washer | DevKind::Dishwasher | DevKind::Boiler, "start_now") => DevState::Running { remaining_min: prog },
            (DevKind::Washer | DevKind::Dishwasher | DevKind::Boiler, "start_solar") => DevState::Waiting { deadline_h: dl },
            _ => return Err(format!("geçersiz işlem: {action}")),
        };
        self.st[i].devices[di].state = next.clone();
        if let DevState::Waiting { deadline_h } = next {
            self.log("PLAN", Some(i), format!("{} {} güneş fazlasını bekliyor (en geç {})", self.homes[i].id, name.to_lowercase(), clock(deadline_h)));
        }
        Ok(())
    }

    pub fn set_ev_mode(&mut self, i: usize, mode: EvMode, target: Option<f64>) -> Result<(), String> {
        if self.homes[i].ev.is_none() {
            return Err("bu evde araç yok".into());
        }
        self.st[i].ev_mode = mode;
        if let Some(t) = target {
            self.st[i].ev_target = t.clamp(0.2, 1.0);
        }
        let label = match mode {
            EvMode::Solar => "güneşle şarj",
            EvMode::Night => "gece tarifesi + güneş",
            EvMode::Now => "hemen şarj",
            EvMode::Off => "şarj kapalı",
        };
        self.log("ARAÇ", Some(i), format!("{} araç şarj modu: {label} (hedef %{:.0})", self.homes[i].id, self.st[i].ev_target * 100.0));
        Ok(())
    }

    /// Car plan from the phone: change usual departure/return, keep the car home today, leave now or come back now.
    pub fn ev_plan(&mut self, i: usize, action: &str, depart: Option<f64>, ret: Option<f64>) -> Result<(), String> {
        let h = self.hour();
        let id = self.homes[i].id.clone();
        let cap = self.homes[i].ev.as_ref().ok_or("bu evde araç yok")?.capacity_kwh;
        let st = &mut self.st[i];
        let msg = match action {
            "times" => {
                if let Some(d) = depart {
                    st.ev_depart_h = d.clamp(5.0, 12.0);
                }
                if let Some(r) = ret {
                    st.ev_return_h = r.clamp(12.0, 23.0);
                }
                for t in st.ev_trips.iter_mut().filter(|t| t.kind == "iş") {
                    if !t.started {
                        t.depart_h = st.ev_depart_h;
                    }
                    if !t.done {
                        t.return_h = st.ev_return_h.max(h + 0.1);
                    }
                }
                format!("{id} araç planı: kalkış {} · dönüş {}", clock(st.ev_depart_h), clock(st.ev_return_h))
            }
            "stay" => {
                st.ev_trips.retain(|t| t.started);
                st.ev_stay_home = true;
                format!("{id} aracı bugün evde kalacak")
            }
            "go" => {
                st.ev_trips.retain(|t| t.started);
                st.ev_trips.push(Trip { depart_h: h, return_h: (h + 2.0).min(23.9), kwh: 25.0 * 0.165, kind: "kısa yol", started: false, done: false });
                st.ev_stay_home = false;
                format!("{id} aracı kısa bir yola çıkıyor (~2 saat)")
            }
            "return" => {
                for t in st.ev_trips.iter_mut().filter(|t| t.started && !t.done) {
                    let used = t.kwh * ((h - t.depart_h) / (t.return_h - t.depart_h)).clamp(0.0, 1.0);
                    t.kwh = used;
                    t.return_h = h;
                }
                format!("{id} aracı eve dönüyor (%{:.0})", st.ev_soc_kwh / cap * 100.0)
            }
            _ => return Err("geçersiz işlem".into()),
        };
        self.log("ARAÇ", Some(i), msg);
        Ok(())
    }

    pub fn set_thermostat(&mut self, i: usize, day: Option<f64>, night: Option<f64>) -> Result<(), String> {
        let st = &mut self.st[i];
        if let Some(d) = day {
            st.setpoint_day = d.clamp(16.0, 26.0);
        }
        if let Some(n) = night {
            st.setpoint_night = n.clamp(14.0, 24.0);
        }
        let m = format!("{} termostat: gündüz {:.1} °C · gece {:.1} °C", self.homes[i].id, st.setpoint_day, st.setpoint_night).replace('.', ",");
        self.log("EV", Some(i), m);
        Ok(())
    }

    pub fn set_battery(&mut self, i: usize, reserve: f64) -> Result<(), String> {
        if self.homes[i].battery_kwh <= 0.0 {
            return Err("bu evde batarya yok".into());
        }
        self.st[i].bat_reserve = reserve.clamp(0.1, 0.9);
        let m = format!("{} batarya yedek seviyesi %{:.0}", self.homes[i].id, self.st[i].bat_reserve * 100.0);
        self.log("EV", Some(i), m);
        Ok(())
    }

    pub fn set_share(&mut self, i: usize, on: bool) -> Result<(), String> {
        self.st[i].share = on;
        let m = format!("{} komşularla paylaşım {}", self.homes[i].id, if on { "açık" } else { "kapalı (fazla şebekeye gider)" });
        self.log("EV", Some(i), m);
        Ok(())
    }

    pub fn set_scenario(&mut self, id: &str) -> Result<(), String> {
        let i = self.scenarios.iter().position(|s| s.id == id).ok_or("senaryo yok")?;
        self.scenario = i;
        let name = self.scenarios[i].name;
        self.log("SENARYO", None, format!("Senaryo değişti: {name}"));
        Ok(())
    }

    pub fn city_control(&mut self, r: &CityCtlReq) -> Result<(), String> {
        let m = self.city.control(r)?;
        self.log("OPERATÖR", None, m);
        Ok(())
    }

    pub fn set_consensus(&mut self, cfg: ConsensusConfig) {
        let n = self.homes.len();
        self.pool = Pool::new(cfg, self.seed, n);
        let (k, nn, m) = (self.pool.k, self.pool.cfg.n, self.pool.m);
        self.log("KONSENSÜS", None, format!("Parametreler güncellendi: N={nn}, saldırgan={m}, komite k={k}"));
    }

    pub fn advance(&mut self, dt: f64) {
        let mut rem = dt;
        while rem > 1e-9 {
            let d = rem.min(SUBSTEP_S);
            self.substep(d);
            rem -= d;
        }
        self.tick += 1;
    }

    fn run_plans(&mut self, h: f64) {
        while self.plan_idx < self.plans.len() && self.plans[self.plan_idx].h <= h {
            let (home, dev, action) = (self.plans[self.plan_idx].home, self.plans[self.plan_idx].dev, self.plans[self.plan_idx].action);
            self.plan_idx += 1;
            // do not override a state the user set by hand
            let busy = self.st[home].devices.iter().any(|d| d.id == dev && !matches!(d.state, DevState::Off)) && action != "off";
            if !busy {
                let _ = self.device_action(home, dev, action);
            }
        }
    }

    fn substep(&mut self, dt: f64) {
        let h = self.hour();
        let dth = dt / 3600.0;
        self.run_plans(h);
        let sc = self.scenarios[self.scenario].clone();
        let w = weather_at(&sc, self.day, h, self.seed);
        self.weather = w;
        let pvf = pv_kw_per_kwp(&w);
        self.ges_kw = GES_KWP * pvf * 0.97;
        self.res_kw = turbine_kw(w.wind_ms, RES_KW);
        let tt = self.day as f64 * 24.0 + h;
        let n = self.homes.len();
        let mut residual = vec![0.0; n];
        let mut evs: Vec<(usize, &'static str, String)> = vec![];

        for i in 0..n {
            let spec = &self.homes[i];
            let s = &mut self.st[i];
            let pv = spec.pv_kwp * pvf;
            let base = base_profile(h) * spec.load_scale * (0.85 + 0.3 * smooth_noise(tt / 0.4, self.seed + 100 + i as u64));
            // heating
            let heat_on = s.devices[0].state != DevState::Off;
            let setpoint = if (6.0..23.0).contains(&h) { s.setpoint_day } else { s.setpoint_night };
            let ua = spec.heating_kw_th.min(9.0) / 33.0;
            let demand = (ua * (setpoint - w.temp_c) - 0.25).max(0.0);
            let heat = if !heat_on {
                0.0
            } else {
                match spec.heating {
                    Heating::HeatPump => demand / (3.0 + 0.08 * (w.temp_c - 7.0)).clamp(2.0, 4.5),
                    Heating::AirCon => demand / (2.7 + 0.06 * (w.temp_c - 7.0)).clamp(1.8, 3.8),
                    Heating::Combi => {
                        if demand > 0.0 { 0.09 } else { 0.0 }
                    }
                }
            };
            s.indoor_c = if heat_on { setpoint } else { (s.indoor_c - 0.6 * dth).max(w.temp_c + 4.0) };
            s.devices[0].kw = heat;
            // appliances
            let mut dev_kw = 0.0;
            let running_kw: f64 = s.devices.iter().filter(|d| matches!(d.state, DevState::Running { .. } | DevState::On) && d.kind != DevKind::Heating).map(|d| d.rated_kw).sum();
            for d in s.devices.iter_mut().skip(1) {
                match d.state.clone() {
                    DevState::Waiting { deadline_h } => {
                        let surplus = pv - base - heat - running_kw;
                        if surplus >= 0.7 * d.rated_kw || h >= deadline_h {
                            d.state = DevState::Running { remaining_min: d.program_min };
                            let why = if h >= deadline_h { "son saat geldi" } else { "güneş fazlası ile" };
                            evs.push((i, "BAŞLADI", format!("{} {} {} başladı", spec.id, d.name.to_lowercase(), why)));
                        }
                        d.kw = 0.0;
                    }
                    DevState::Running { remaining_min } => {
                        let r = remaining_min - dt / 60.0;
                        // heating element phase in the first third, motor afterwards
                        let frac = if d.kind == DevKind::Boiler || r > d.program_min * 0.66 { 1.0 } else { 0.25 };
                        d.kw = d.rated_kw * frac;
                        d.state = if r <= 0.0 { DevState::Off } else { DevState::Running { remaining_min: r } };
                    }
                    DevState::On => d.kw = d.rated_kw * 0.7,
                    DevState::Off => d.kw = 0.0,
                }
                dev_kw += d.kw;
            }
            let house = base + heat + dev_kw;
            // EV
            let mut ev_kw = 0.0;
            if let Some(ev) = &spec.ev {
                let mut away = false;
                for t in s.ev_trips.iter_mut() {
                    if h >= t.depart_h && h < t.return_h {
                        away = true;
                        if !t.started {
                            t.started = true;
                            evs.push((i, "ARAÇ", format!("{} aracı yola çıktı ({}, %{:.0})", spec.id, t.kind, s.ev_soc_kwh / ev.capacity_kwh * 100.0)));
                        }
                        let rate = t.kwh / (t.return_h - t.depart_h).max(0.1);
                        s.ev_soc_kwh = (s.ev_soc_kwh - rate * dth).max(ev.capacity_kwh * 0.05);
                    } else if h >= t.return_h && t.started && !t.done {
                        t.done = true;
                        evs.push((i, "ARAÇ", format!("{} aracı eve döndü (%{:.0}, {} kWh harcandı)", spec.id, s.ev_soc_kwh / ev.capacity_kwh * 100.0, format!("{:.1}", t.kwh).replace('.', ","))));
                    }
                }
                s.ev_home = !away;
                let target = s.ev_target * ev.capacity_kwh;
                if s.ev_home && s.ev_soc_kwh < target {
                    let surplus0 = pv - house;
                    let solar_p = if surplus0 >= 1.4 { surplus0.min(ev.charger_kw) } else { 0.0 };
                    let p = match s.ev_mode {
                        EvMode::Solar => {
                            if s.ev_soc_kwh < 0.2 * ev.capacity_kwh { ev.charger_kw } else { solar_p }
                        }
                        EvMode::Night => {
                            if h < 6.0 { ev.charger_kw } else { solar_p }
                        }
                        EvMode::Now => ev.charger_kw,
                        EvMode::Off => 0.0,
                    };
                    ev_kw = p.min((target - s.ev_soc_kwh) / 0.92 / dth).max(0.0);
                    s.ev_soc_kwh += ev_kw * 0.92 * dth;
                }
            }
            let load = house + ev_kw;
            let net = pv - load;
            let (mut ch, mut dis) = (0.0, 0.0);
            if spec.battery_kwh > 0.0 {
                if net > 0.0 {
                    ch = net.min(spec.battery_kw).min(((spec.battery_kwh - s.soc_kwh) / 0.95 / dth).max(0.0));
                    s.soc_kwh += ch * 0.95 * dth;
                } else {
                    dis = (-net).min(spec.battery_kw).min(((s.soc_kwh - s.bat_reserve * spec.battery_kwh) * 0.95 / dth).max(0.0));
                    s.soc_kwh -= dis / 0.95 * dth;
                }
            }
            residual[i] = net - ch + dis;
            let to_house = pv.min(house);
            let to_ev = (pv - to_house).min(ev_kw).max(0.0);
            s.solar = SolarSplit { house: to_house, ev: to_ev, battery: ch, neighbors: 0.0, grid: 0.0, top_neighbor: None };
            s.pv_kw = pv;
            s.base_kw = base;
            s.heat_kw = heat;
            s.dev_kw = dev_kw;
            s.ev_kw = ev_kw;
            s.house_kw = house;
            s.load_kw = load;
            s.bat_kw = ch - dis;
            s.residual_kw = residual[i];
            s.today.pv_kwh += pv * dth;
            s.today.load_kwh += load * dth;
            s.today.ev_kwh += ev_kw * dth;
            s.today.self_kwh += (pv - residual[i].max(0.0)).max(0.0) * dth;
        }
        for (i, k, t) in evs {
            self.log(k, Some(i), t);
        }

        // ---- community allocation
        struct Src {
            id: String,
            home: Option<usize>,
            feeder: char,
            kw: f64,
        }
        let mut src: Vec<Src> = vec![];
        let sharing_on = self.community_sharing;
        for i in 0..n {
            if sharing_on && residual[i] > 1e-6 && self.st[i].share {
                src.push(Src { id: self.homes[i].id.clone(), home: Some(i), feeder: self.homes[i].feeder, kw: residual[i] });
            }
        }
        if sharing_on && self.ges_kw > 1e-6 {
            src.push(Src { id: "GES-1".into(), home: None, feeder: 'S', kw: self.ges_kw });
        }
        if sharing_on && self.res_kw > 1e-6 {
            src.push(Src { id: "RES-1".into(), home: None, feeder: 'S', kw: self.res_kw });
        }
        let p_total: f64 = src.iter().map(|s| s.kw).sum();
        let sinks: Vec<usize> = (0..n).filter(|&i| residual[i] < -1e-6).collect();
        let g_total: f64 = sinks.iter().map(|&j| -residual[j] / ETA_PLANT).sum();
        let ratio = if g_total > 0.0 && p_total > 0.0 { (p_total / g_total).min(1.0) } else { 0.0 };
        let mut sent = vec![0.0; src.len()];
        let mut delivered = vec![0.0; n];
        let mut flows: BTreeMap<(String, String), (f64, f64)> = BTreeMap::new();
        let mut best_to: Vec<(f64, Option<String>)> = vec![(0.0, None); n];
        for &j in &sinks {
            let gross = ratio * (-residual[j]) / ETA_PLANT;
            for (si, s) in src.iter().enumerate() {
                let snt = gross * s.kw / p_total;
                let eta = if s.feeder == 'S' { ETA_PLANT } else if s.feeder == self.homes[j].feeder { ETA_SAME } else { ETA_CROSS };
                let del = snt * eta;
                sent[si] += snt;
                delivered[j] += del;
                let e = flows.entry((s.id.clone(), self.homes[j].id.clone())).or_insert((0.0, 0.0));
                e.0 += snt;
                e.1 += del;
                if let Some(hi) = s.home {
                    if snt > best_to[hi].0 {
                        best_to[hi] = (snt, Some(self.homes[j].id.clone()));
                    }
                }
            }
        }
        let used: f64 = sent.iter().sum();
        let private: f64 = (0..n).filter(|&i| residual[i] > 1e-6 && !self.st[i].share).map(|i| residual[i]).sum();
        // sharing off: nothing is traded inside the community, every surplus and both plants go to the grid
        let unshared: f64 = if sharing_on { 0.0 } else { (0..n).filter(|&i| residual[i] > 1e-6).map(|i| residual[i]).sum::<f64>() + self.ges_kw.max(0.0) + self.res_kw.max(0.0) };
        let mut leftover = (p_total - used).max(0.0) + private + unshared;
        let mut deficit: f64 = sinks.iter().map(|&j| (-residual[j] - delivered[j]).max(0.0)).sum();
        let room = if sharing_on { ((CBAT_KWH - self.cbat_kwh) / 0.95 / dth).max(0.0) } else { 0.0 };
        let avail = if sharing_on { ((self.cbat_kwh - 0.1 * CBAT_KWH) * 0.95 / dth).max(0.0) } else { 0.0 };
        let cb_ch = leftover.min(CBAT_KW).min(room);
        leftover -= cb_ch;
        let cb_dis = deficit.min(CBAT_KW).min(avail);
        deficit -= cb_dis;
        self.cbat_kwh += (cb_ch * 0.95 - cb_dis / 0.95) * dth;
        self.cbat_kw = cb_ch - cb_dis;
        self.export_kw = leftover;
        self.import_kw = deficit;
        let sva = (self.import_kw - self.export_kw).abs() / 0.95;
        self.tr_loss_kw = 0.65 + 4.6 * (sva / TR_KVA).powi(2);
        let del_total: f64 = delivered.iter().sum();
        self.line_loss_kw = used - del_total;

        // per-home sharing bookkeeping
        for (si, s) in src.iter().enumerate() {
            if let Some(i) = s.home {
                let st = &mut self.st[i];
                st.shared_out_kw = sent[si];
                let rest = (residual[i] - sent[si]).max(0.0);
                st.grid_kw = -rest;
                st.solar.neighbors = sent[si];
                st.solar.grid = rest;
                st.solar.top_neighbor = best_to[i].1.clone();
                st.today.shared_out_kwh += sent[si] * dth;
                st.today.export_kwh += rest * dth;
            }
        }
        for i in 0..n {
            let st = &mut self.st[i];
            if residual[i] > 1e-6 && (!st.share || !sharing_on) {
                st.shared_out_kw = 0.0;
                st.grid_kw = -residual[i];
                st.solar.neighbors = 0.0;
                st.solar.grid = residual[i];
                st.solar.top_neighbor = None;
                st.today.export_kwh += residual[i] * dth;
            }
            if residual[i] <= 1e-6 {
                st.shared_out_kw = 0.0;
                if residual[i] >= -1e-6 {
                    st.grid_kw = 0.0;
                }
                st.solar.neighbors = 0.0;
                st.solar.grid = 0.0;
            }
            st.shared_in_kw = delivered[i];
            if residual[i] < -1e-6 {
                let imp = -residual[i] - delivered[i];
                st.grid_kw = imp.max(0.0);
                st.today.shared_in_kwh += delivered[i] * dth;
                st.today.import_kwh += imp.max(0.0) * dth;
            }
        }

        // flows and settlement window
        let mut fl: Vec<Flow> = flows.iter().map(|((a, b), (s, d))| Flow { from: a.clone(), to: b.clone(), kw: *d, eta: if *s > 0.0 { d / s } else { 0.0 } }).collect();
        fl.sort_by(|a, b| b.kw.partial_cmp(&a.kw).unwrap());
        fl.truncate(16);
        self.flows = fl;
        for ((a, b), (s, d)) in flows {
            let e = self.window.entry((a, b)).or_insert((0.0, 0.0));
            e.0 += s * dth;
            e.1 += d * dth;
        }

        // day totals
        let rooftop: f64 = self.st.iter().map(|s| s.pv_kw).sum();
        let load: f64 = self.st.iter().map(|s| s.load_kw).sum();
        let dt_ = &mut self.day_totals;
        dt_.rooftop_kwh += rooftop * dth;
        dt_.ges_kwh += self.ges_kw * dth;
        dt_.res_kwh += self.res_kw * dth;
        dt_.load_kwh += load * dth;
        dt_.shared_kwh += del_total * dth;
        dt_.import_kwh += self.import_kw * dth;
        dt_.export_kwh += self.export_kw * dth;
        dt_.loss_kwh += (self.line_loss_kw + self.tr_loss_kw) * dth;
        dt_.ev_kwh += self.st.iter().map(|s| s.ev_kw).sum::<f64>() * dth;

        // city layer around Çamlık (TR-1 exchange: + import, − export)
        let camlik_kw = self.import_kw - self.export_kw;
        self.city.step(self.day, h, dth, &w, self.sun, camlik_kw);
        if self.city.unserved_kw > 1.0 && !self.alarm {
            self.alarm = true;
            let shed: Vec<String> = self.city.shed.iter().map(|(d, f)| format!("{d} %{:.0}", f * 100.0)).collect();
            self.log("UYARI", None, format!("Arz yetmiyor: {} MW karşılanamıyor, yük atıldı ({})", format!("{:.2}", self.city.unserved_kw / 1000.0).replace('.', ","), shed.join(", ")));
        } else if self.city.unserved_kw <= 1.0 && self.alarm {
            self.alarm = false;
            self.log("UYARI", None, "Kesinti sona erdi, tüm bölgeler besleniyor".into());
        }

        // advance clock
        self.t += dt;
        let ta = self.t_abs();
        if ta >= self.hist_next {
            self.hist_next = ta + HIST_S;
            let e07 = &self.st[6];
            self.history.push_back(Sample {
                t_abs: ta,
                h: self.hour(),
                rooftop_kw: rooftop,
                ges_kw: self.ges_kw,
                res_kw: self.res_kw,
                load_kw: load,
                shared_kw: del_total,
                tr_kw: self.import_kw - self.export_kw,
                cbat_pct: self.cbat_kwh / CBAT_KWH * 100.0,
                e07_pv: e07.pv_kw,
                e07_load: e07.load_kw,
                city_load_kw: self.city.load_kw,
                city_renew_kw: self.city.rooftop_kw + self.city.ges2_kw + self.city.res2_kw,
                plant_kw: self.city.plant_kw,
                city_import_kw: self.city.import_kw - self.city.export_kw,
                co2_kg_h: self.city.co2_rate_kg_h,
            });
            while self.history.len() > 288 {
                self.history.pop_front();
            }
            for (k, (hs, st)) in self.homes.iter().zip(&self.st).enumerate() {
                let q = &mut self.home_hist[k];
                q.push_back(HomeSample {
                    t_abs: ta,
                    pv_kw: st.pv_kw as f32,
                    load_kw: st.load_kw as f32,
                    bat_pct: if hs.battery_kwh > 0.0 { (st.soc_kwh / hs.battery_kwh * 100.0) as f32 } else { 0.0 },
                    ev_pct: hs.ev.as_ref().map(|e| (st.ev_soc_kwh / e.capacity_kwh * 100.0) as f32).unwrap_or(0.0),
                    grid_kw: st.grid_kw as f32,
                });
                while q.len() > 288 {
                    q.pop_front();
                }
            }
        }
        if ta >= self.window_end {
            self.window_end += WINDOW_S;
            self.close_block();
        }
        if self.t >= 86400.0 {
            self.t -= 86400.0;
            self.day += 1;
            self.sun = sun_times(self.day);
            self.day_totals = DayTotals::default();
            self.city.reset_day();
            for s in &mut self.st {
                s.today = Today::default();
            }
            self.plan_day();
            let d = date_label(self.day);
            self.log("GÜN", None, format!("Yeni gün: {d}"));
        }
    }

    fn close_block(&mut self) {
        let pairs: Vec<(String, String, f64, f64)> =
            std::mem::take(&mut self.window).into_iter().filter(|(_, (_, d))| *d >= 0.005).map(|((a, b), (s, d))| (a, b, s, d)).collect();
        let time = format!("{} {}", date_label(self.day), clock(self.hour()));
        let (mut block, raw): (Block, [u8; 32]) = self.ledger.make_block(self.t_abs(), time, pairs);
        let surplus: Vec<f64> = self.st.iter().map(|s| s.residual_kw).collect();
        let r = self.pool.run_round(Mode::Green, &raw, &surplus, &mut self.rng, false);
        let ntx = block.txs.len();
        let kwh = block.kwh_total;
        let h = block.height;
        let ok = r.finalized;
        let (k, nn, leader) = (r.k, self.pool.cfg.n, r.leader);
        block.consensus = Some(r.clone());
        self.ledger.blocks.push(block);
        self.last_round = Some(r);
        self.log(
            "BLOK",
            None,
            format!("Blok #{h}: {ntx} tahsis, {kwh:.2} kWh · komite {k}/{nn} · lider V{leader:03} · {}", if ok { "onaylandı" } else { "onaylanamadı" }),
        );
    }
}
