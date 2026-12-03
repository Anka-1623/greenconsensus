//! Operations on a simulation, shared by the HTTP server and the in-browser engine.
//! Every function returns JSON or `(http status, message)`, so a transport only has to relay it.

use crate::snapshot;
use gc_core::city::CityCtlReq;
use gc_core::consensus::{run_experiment, ConsensusConfig, ExperimentResult, Pool};
use gc_core::sim::{clock, date_label, EvMode, Sim};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const SEED: u64 = 7;
/// A session starts at 13:40 on 27 Nov, after a pre-simulation of the morning.
pub const START_H: f64 = 13.0 + 40.0 / 60.0;

pub type OpResult = Result<Value, (u16, String)>;

pub fn new_sim() -> Sim {
    Sim::new(SEED, START_H)
}

/// Caps that keep one visitor (or one device) from asking for an unreasonable amount of work.
#[derive(Clone, Copy, Debug)]
pub struct OpLimits {
    pub max_speed: f64,
    pub max_validators: usize,
    pub max_exp_blocks: usize,
}

impl Default for OpLimits {
    fn default() -> Self {
        OpLimits { max_speed: 600.0, max_validators: 200, max_exp_blocks: 50 }
    }
}

fn ok() -> Value {
    json!({ "ok": true })
}
fn bad(m: impl Into<String>) -> (u16, String) {
    (400, m.into())
}
fn home_idx(sim: &Sim, id: &str) -> Result<usize, (u16, String)> {
    sim.home_index(id).ok_or((404, "ev yok".to_string()))
}

#[derive(Deserialize)]
pub struct Control {
    pub speed: Option<f64>,
    pub paused: Option<bool>,
    pub scenario: Option<String>,
    pub reset: Option<bool>,
}

pub fn control(sim: &mut Sim, c: Control, lim: &OpLimits) -> OpResult {
    if c.reset == Some(true) {
        let (speed, scen) = (sim.speed, sim.scenarios[sim.scenario].id);
        *sim = new_sim();
        sim.speed = speed;
        let _ = sim.set_scenario(scen);
    }
    if let Some(v) = c.speed {
        sim.speed = v.clamp(0.0, lim.max_speed);
    }
    if let Some(p) = c.paused {
        sim.paused = p;
    }
    if let Some(id) = c.scenario {
        sim.set_scenario(&id).map_err(bad)?;
    }
    Ok(json!({ "ok": true, "speed": sim.speed, "paused": sim.paused }))
}

pub fn city_control(sim: &mut Sim, r: &CityCtlReq) -> OpResult {
    sim.city_control(r).map_err(bad)?;
    Ok(ok())
}

#[derive(Deserialize)]
pub struct DevAction {
    pub action: String,
    pub deadline: Option<f64>,
}

pub fn device(sim: &mut Sim, id: &str, dev: &str, a: &DevAction) -> OpResult {
    let i = home_idx(sim, id)?;
    sim.device_action_at(i, dev, &a.action, a.deadline).map_err(bad)?;
    Ok(ok())
}

#[derive(Deserialize)]
pub struct EvReq {
    pub mode: Option<String>,
    pub target: Option<f64>,
    pub action: Option<String>,
    pub depart: Option<f64>,
    #[serde(rename = "return")]
    pub ret: Option<f64>,
}

pub fn ev(sim: &mut Sim, id: &str, r: &EvReq) -> OpResult {
    let i = home_idx(sim, id)?;
    if let Some(a) = &r.action {
        sim.ev_plan(i, a, r.depart, r.ret).map_err(bad)?;
        return Ok(ok());
    }
    let cur = sim.st[i].ev_mode;
    let mode = match &r.mode {
        Some(m) => EvMode::parse(m).ok_or_else(|| bad("geçersiz mod"))?,
        None => cur,
    };
    sim.set_ev_mode(i, mode, r.target).map_err(bad)?;
    Ok(ok())
}

#[derive(Deserialize)]
pub struct Thermo {
    pub day: Option<f64>,
    pub night: Option<f64>,
}

pub fn thermostat(sim: &mut Sim, id: &str, r: &Thermo) -> OpResult {
    let i = home_idx(sim, id)?;
    sim.set_thermostat(i, r.day, r.night).map_err(bad)?;
    Ok(ok())
}

#[derive(Deserialize)]
pub struct Bat {
    pub reserve: f64,
}

pub fn battery(sim: &mut Sim, id: &str, r: &Bat) -> OpResult {
    let i = home_idx(sim, id)?;
    sim.set_battery(i, r.reserve).map_err(bad)?;
    Ok(ok())
}

#[derive(Deserialize)]
pub struct Share {
    pub enabled: bool,
}

pub fn share(sim: &mut Sim, id: &str, r: &Share) -> OpResult {
    let i = home_idx(sim, id)?;
    sim.set_share(i, r.enabled).map_err(bad)?;
    Ok(ok())
}

pub fn home_history(sim: &Sim, id: &str) -> OpResult {
    let i = home_idx(sim, id)?;
    Ok(json!({ "samples": sim.home_hist[i], "events": sim.home_events[i] }))
}

#[derive(Deserialize)]
pub struct RiskQ {
    pub n: Option<usize>,
    pub m: Option<usize>,
}

pub fn risk(sim: &Sim, q: &RiskQ, lim: &OpLimits) -> Value {
    let (n0, m0) = (sim.pool.cfg.n, sim.pool.m);
    let n = q.n.unwrap_or(n0).clamp(4, lim.max_validators);
    snapshot::risk_curve(n, q.m.unwrap_or(m0).min(n))
}

/// Security tables for the current consensus settings. The exact tables are instant; `with_mc` adds the two Monte Carlo
/// tables (formula check, unequal stake), which take a fraction of a second natively and a second or two in WebAssembly.
/// Takes the settings by value so a server can run it without holding the simulation lock.
pub fn security(cfg: &ConsensusConfig, seed: u64, with_mc: bool) -> Value {
    serde_json::to_value(gc_core::security::analyse(cfg, seed, with_mc)).unwrap_or(Value::Null)
}

/// The paired counterfactual of community sharing for one scenario (two simulated days; a fraction of a second).
pub fn sharing_impact(seed: u64, scenario: &str) -> Value {
    serde_json::to_value(gc_core::counterfactual::sharing_impact(seed, scenario)).unwrap_or(Value::Null)
}

/// Simulated weather and generation against real PVGIS data (a few milliseconds; the data is embedded).
pub fn validation(seed: u64) -> Value {
    serde_json::to_value(gc_core::validation::validate(seed)).unwrap_or(Value::Null)
}

/// Mean daily consumption of the simulated community, from the last 24 h of history (kWh per day).
pub fn community_kwh_day(sim: &Sim) -> f64 {
    let h = &sim.history;
    if h.is_empty() {
        return 0.0;
    }
    h.iter().map(|s| s.load_kw).sum::<f64>() / h.len() as f64 * 24.0
}

/// How big the consensus's energy is next to the energy it records, scaled up. Needs an experiment result (its measured CPU time).
pub fn scale(sim: &Sim, e: &ExpStatus) -> Result<Value, (u16, String)> {
    let r = e.result.as_ref().ok_or((409, "önce konsensüs deneyini çalıştırın (ölçülen CPU süresi gerekir)".to_string()))?;
    Ok(serde_json::to_value(gc_core::scale::scale_analysis(r, community_kwh_day(sim), sim.homes.len())).unwrap_or(Value::Null))
}

pub fn consensus_config(sim: &mut Sim, c: ConsensusConfig, lim: &OpLimits) -> OpResult {
    let max_n = lim.max_validators;
    if c.n < 4 || c.n > max_n || !(0.0..0.34).contains(&c.malicious_frac) || c.target_risk <= 0.0 || c.delay_min_ms >= c.delay_max_ms {
        return Err(bad(format!("geçersiz parametre (4 ≤ N ≤ {max_n}, f < 0,34, gecikme min < max)")));
    }
    sim.set_consensus(c);
    Ok(ok())
}

pub fn ledger(sim: &Sim) -> Value {
    let blocks: Vec<Value> = sim
        .ledger
        .blocks
        .iter()
        .rev()
        .take(200)
        .map(|b| json!({ "height": b.height, "time": b.time, "hash": b.hash, "prev_hash": b.prev_hash, "kwh_total": b.kwh_total, "txs": b.txs, "consensus": b.consensus }))
        .collect();
    json!({ "height": sim.ledger.height(), "blocks": blocks })
}

pub fn ledger_verify(sim: &Sim) -> Value {
    let (ok, bad) = sim.ledger.verify();
    json!({ "ok": ok, "first_bad": bad, "blocks": sim.ledger.blocks.len(), "tip": sim.ledger.tip_hash() })
}

// ---- consensus experiment ------------------------------------------------------------------------------

#[derive(Default, Clone, Serialize)]
pub struct ExpStatus {
    pub running: bool,
    pub progress: f64,
    pub blocks: usize,
    pub started_at: Option<String>,
    pub result: Option<ExperimentResult>,
}

/// Everything an experiment needs, independent of the live simulation (it works on its own copy of the pool,
/// so the live simulation keeps running). Serialisable so it can be handed to a Web Worker.
#[derive(Clone, Serialize, Deserialize)]
pub struct ExpParams {
    pub cfg: ConsensusConfig,
    pub seed: u64,
    pub homes: usize,
    pub blocks: usize,
    /// Scenario of the live simulation: the experiment's day of solar surplus is simulated under the same weather.
    pub scenario: String,
}

/// Marks the experiment as running and returns its parameters. Fails if one is already running.
pub fn exp_begin(sim: &Sim, e: &mut ExpStatus, blocks: Option<usize>, lim: &OpLimits) -> Result<ExpParams, (u16, String)> {
    if e.running {
        return Err((409, "deney zaten çalışıyor".into()));
    }
    let blocks = blocks.unwrap_or(10).clamp(2, lim.max_exp_blocks);
    *e = ExpStatus { running: true, progress: 0.0, blocks, started_at: None, result: e.result.take() };
    e.started_at = Some(format!("{} {}", date_label(sim.day), clock(sim.hour())));
    Ok(ExpParams { cfg: sim.pool.cfg.clone(), seed: sim.seed, homes: sim.homes.len(), blocks, scenario: sim.scenarios[sim.scenario].id.to_string() })
}

/// Runs the experiment (CPU-heavy: call it off the main thread).
pub fn exp_run(p: &ExpParams, progress: &dyn Fn(f64)) -> ExperimentResult {
    let pool = Pool::new(p.cfg.clone(), p.seed, p.homes);
    // a day of per-home solar surplus (48 half-hour readings) for the energy-aware leader rule
    let surplus_day = gc_core::surplus::surplus_day(p.seed, &p.scenario, 48);
    run_experiment(&pool, p.blocks, p.seed, &surplus_day, progress)
}

pub fn exp_finish(e: &mut ExpStatus, res: ExperimentResult) {
    e.running = false;
    e.progress = 1.0;
    e.result = Some(res);
}

/// The live project statement (problem, solution, evidence, limits, references).
pub fn project(sim: &Sim, e: &ExpStatus) -> Value {
    serde_json::to_value(gc_core::sources::project(sim, e.result.as_ref())).unwrap_or(Value::Null)
}
