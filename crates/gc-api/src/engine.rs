//! A whole simulation session behind the same `/api/...` URLs the UI already speaks, with no network involved.
//! The in-browser (WebAssembly) engine is this type; the server keeps its own session bookkeeping but uses the
//! same [`ops`](crate::ops) underneath.

use crate::ops::{self, Bat, Control, DevAction, EvReq, ExpStatus, OpLimits, OpResult, RiskQ, Share, Thermo};
use crate::{report, snapshot};
use gc_core::consensus::ExperimentResult;
use gc_core::sim::Sim;
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

pub struct Reply {
    pub status: u16,
    pub content_type: &'static str,
    pub body: Vec<u8>,
}

impl Reply {
    fn json(status: u16, v: &Value) -> Reply {
        Reply { status, content_type: "application/json", body: serde_json::to_vec(v).unwrap_or_default() }
    }
    fn from(r: OpResult) -> Reply {
        match r {
            Ok(v) => Reply::json(200, &v),
            Err((code, msg)) => Reply::json(code, &json!({ "error": msg })),
        }
    }
}

pub struct Engine {
    pub sim: Sim,
    pub exp: ExpStatus,
    pub limits: OpLimits,
}

fn body_of<T: DeserializeOwned>(body: &str) -> Result<T, (u16, String)> {
    serde_json::from_str(if body.trim().is_empty() { "{}" } else { body }).map_err(|e| (400, format!("geçersiz istek gövdesi: {e}")))
}

fn query_get<'a>(q: &'a str, key: &str) -> Option<&'a str> {
    q.split('&').find_map(|kv| kv.strip_prefix(key).and_then(|r| r.strip_prefix('=')))
}

impl Engine {
    pub fn new() -> Engine {
        Engine { sim: ops::new_sim(), exp: ExpStatus::default(), limits: OpLimits::default() }
    }

    /// Advances the simulation by `wall_ms` of real time (scaled by the session's speed) unless paused.
    pub fn tick(&mut self, wall_ms: f64) {
        if !self.sim.paused && self.sim.speed > 0.0 {
            self.sim.advance(wall_ms / 1000.0 * self.sim.speed);
        }
    }

    pub fn snapshot_json(&self) -> String {
        serde_json::to_string(&snapshot::snapshot(&self.sim)).unwrap_or_default()
    }

    /// Experiment bookkeeping driven by the host (the experiment itself runs elsewhere, off the main thread).
    pub fn exp_progress(&mut self, p: f64) {
        self.exp.progress = p;
    }
    pub fn exp_finish(&mut self, res: ExperimentResult) {
        ops::exp_finish(&mut self.exp, res);
    }
    pub fn exp_abort(&mut self) {
        self.exp.running = false;
    }

    /// `method` is GET or POST, `url` the path with an optional query (`/api/consensus/risk?n=100`), `body` JSON text.
    pub fn handle(&mut self, method: &str, url: &str, body: &str) -> Reply {
        let (path, query) = url.split_once('?').unwrap_or((url, ""));
        let seg: Vec<&str> = path.trim_matches('/').split('/').collect();
        let lim = self.limits;
        match (method, seg.as_slice()) {
            ("GET", ["api", "state"]) => Reply::json(200, &snapshot::snapshot(&self.sim)),
            ("GET", ["api", "session"]) => Reply::json(200, &json!({ "ok": true })),
            ("GET", ["api", "history"]) => Reply::json(200, &snapshot::history(&self.sim)),
            ("GET", ["api", "city"]) => Reply::json(200, &snapshot::city_layout(&self.sim)),
            ("POST", ["api", "city", "control"]) => Reply::from(body_of(body).and_then(|r| ops::city_control(&mut self.sim, &r))),
            ("POST", ["api", "control"]) => Reply::from(body_of::<Control>(body).and_then(|c| ops::control(&mut self.sim, c, &lim))),
            ("POST", ["api", "home", id, "device", dev]) => Reply::from(body_of::<DevAction>(body).and_then(|a| ops::device(&mut self.sim, id, dev, &a))),
            ("POST", ["api", "home", id, "ev"]) => Reply::from(body_of::<EvReq>(body).and_then(|r| ops::ev(&mut self.sim, id, &r))),
            ("POST", ["api", "home", id, "thermostat"]) => Reply::from(body_of::<Thermo>(body).and_then(|r| ops::thermostat(&mut self.sim, id, &r))),
            ("POST", ["api", "home", id, "battery"]) => Reply::from(body_of::<Bat>(body).and_then(|r| ops::battery(&mut self.sim, id, &r))),
            ("POST", ["api", "home", id, "share"]) => Reply::from(body_of::<Share>(body).and_then(|r| ops::share(&mut self.sim, id, &r))),
            ("GET", ["api", "home", id, "history"]) => Reply::from(ops::home_history(&self.sim, id)),
            ("GET", ["api", "consensus", "risk"]) => {
                let q = RiskQ { n: query_get(query, "n").and_then(|v| v.parse().ok()), m: query_get(query, "m").and_then(|v| v.parse().ok()) };
                Reply::json(200, &ops::risk(&self.sim, &q, &lim))
            }
            ("GET", ["api", "security"]) => Reply::json(200, &ops::security(&self.sim.pool.cfg, self.sim.seed, query_get(query, "mc") != Some("0"))),
            ("GET", ["api", "analysis", "sharing"]) => {
                let sc = query_get(query, "scenario").map(str::to_string).unwrap_or_else(|| self.sim.scenarios[self.sim.scenario].id.to_string());
                Reply::json(200, &ops::sharing_impact(self.sim.seed, &sc))
            }
            ("GET", ["api", "analysis", "validation"]) => Reply::json(200, &ops::validation(self.sim.seed)),
            ("GET", ["api", "analysis", "scale"]) => match ops::scale(&self.sim, &self.exp) {
                Ok(v) => Reply::json(200, &v),
                Err((code, msg)) => Reply::json(code, &json!({ "error": msg })),
            },
            ("POST", ["api", "consensus", "config"]) => Reply::from(body_of(body).and_then(|c| ops::consensus_config(&mut self.sim, c, &lim))),
            ("GET", ["api", "consensus", "experiment"]) => Reply::json(200, &serde_json::to_value(&self.exp).unwrap_or(Value::Null)),
            ("POST", ["api", "consensus", "experiment"]) => {
                let blocks = body_of::<Value>(body).ok().and_then(|v| v["blocks"].as_u64()).map(|b| b as usize);
                match ops::exp_begin(&self.sim, &mut self.exp, blocks, &lim) {
                    // the host starts the experiment (a Web Worker) with these parameters
                    Ok(p) => Reply::json(200, &json!({ "ok": true, "params": p })),
                    Err((code, msg)) => Reply::json(code, &json!({ "error": msg })),
                }
            }
            ("GET", ["api", "project"]) => Reply::json(200, &ops::project(&self.sim, &self.exp)),
            ("GET", ["api", "ledger"]) => Reply::json(200, &ops::ledger(&self.sim)),
            ("GET", ["api", "ledger", "verify"]) => Reply::json(200, &ops::ledger_verify(&self.sim)),
            ("GET", ["api", "report", kind]) => match report::build(&self.sim, kind.trim_end_matches(".pdf"), self.exp.result.as_ref()) {
                Ok(bytes) => Reply { status: 200, content_type: "application/pdf", body: bytes },
                Err(e) => Reply::json(400, &json!({ "error": e })),
            },
            _ => Reply::json(404, &json!({ "error": format!("bilinmeyen uç: {method} {path}") })),
        }
    }
}

impl Default for Engine {
    fn default() -> Self {
        Engine::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn get(e: &mut Engine, url: &str) -> (u16, Value) {
        let r = e.handle("GET", url, "");
        (r.status, serde_json::from_slice(&r.body).unwrap_or(Value::Null))
    }
    fn post(e: &mut Engine, url: &str, body: Value) -> (u16, Value) {
        let r = e.handle("POST", url, &body.to_string());
        (r.status, serde_json::from_slice(&r.body).unwrap_or(Value::Null))
    }

    #[test]
    fn controls_change_this_engine_and_the_snapshot_shows_it() {
        let mut e = Engine::new();
        assert_eq!(post(&mut e, "/api/control", json!({ "paused": true, "speed": 3600.0, "scenario": "windy" })).0, 200);
        assert_eq!(post(&mut e, "/api/home/E07/thermostat", json!({ "day": 25.0 })).0, 200);
        assert_eq!(post(&mut e, "/api/city/control", json!({ "grid_connected": false })).0, 200);
        let (st, s) = get(&mut e, "/api/state");
        assert_eq!(st, 200);
        assert_eq!(s["time"]["paused"], true);
        assert_eq!(s["time"]["speed"], 600.0, "speed is capped like on the server");
        assert_eq!(s["scenario"]["id"], "windy");
        assert_eq!(s["city"]["ctl"]["grid_connected"], false);
        // an independent engine is untouched: this is what makes every browser tab/device its own simulation
        let mut other = Engine::new();
        let (_, o) = get(&mut other, "/api/state");
        assert_eq!(o["time"]["paused"], false);
        assert_eq!(o["scenario"]["id"], "clear");
    }

    #[test]
    fn tick_advances_only_when_running_and_speed_scales_it() {
        let mut e = Engine::new();
        let t0 = e.sim.t;
        e.tick(250.0);
        assert!(e.sim.t > t0);
        e.sim.paused = true;
        let t1 = e.sim.t;
        e.tick(250.0);
        assert_eq!(e.sim.t, t1);
    }

    #[test]
    fn errors_use_the_same_status_codes_as_the_server() {
        let mut e = Engine::new();
        assert_eq!(post(&mut e, "/api/home/E99/thermostat", json!({ "day": 21.0 })).0, 404);
        assert_eq!(post(&mut e, "/api/home/E07/ev", json!({ "mode": "uçak" })).0, 400);
        assert_eq!(post(&mut e, "/api/control", json!({ "scenario": "yok" })).0, 400);
        assert_eq!(e.handle("POST", "/api/control", "{bozuk json").status, 400);
        assert_eq!(get(&mut e, "/api/yok").0, 404);
        let cfg = |n: u64| json!({ "n": n, "malicious_frac": 0.2, "target_risk": 1e-6, "delay_min_ms": 20.0, "delay_max_ms": 80.0, "txs_per_block": 50 });
        assert_eq!(post(&mut e, "/api/consensus/config", cfg(400)).0, 400);
        assert_eq!(post(&mut e, "/api/consensus/config", cfg(100)).0, 200);
    }

    #[test]
    fn experiment_flow_begin_run_finish_and_the_answer_updates() {
        let mut e = Engine::new();
        // a small pool keeps this test fast: Ed25519 is slow in unoptimised builds
        assert_eq!(post(&mut e, "/api/consensus/config", json!({ "n": 16, "malicious_frac": 0.2, "target_risk": 1e-3, "delay_min_ms": 20.0, "delay_max_ms": 80.0, "txs_per_block": 10 })).0, 200);
        let (_, before) = get(&mut e, "/api/project");
        assert_eq!(before["verdict"]["level"], "pending");
        let (st, r) = post(&mut e, "/api/consensus/experiment", json!({ "blocks": 4 }));
        assert_eq!(st, 200);
        // a second start while one is running is refused
        assert_eq!(post(&mut e, "/api/consensus/experiment", json!({ "blocks": 4 })).0, 409);
        let params: ops::ExpParams = serde_json::from_value(r["params"].clone()).unwrap();
        assert_eq!(params.blocks, 4);
        let res = ops::exp_run(&params, &|_| {});
        e.exp_finish(res);
        let (_, status) = get(&mut e, "/api/consensus/experiment");
        assert_eq!(status["running"], false);
        let (_, after) = get(&mut e, "/api/project");
        assert_ne!(after["verdict"]["level"], "pending", "the answer now reflects the measurement");
    }

    #[test]
    fn snapshot_carries_a_traffic_level_that_follows_the_time_of_day() {
        let mut e = Engine::new();
        let (_, a) = get(&mut e, "/api/state");
        let start = a["city"]["traffic"].as_f64().expect("city.traffic is a number");
        assert!((0.04..=1.0).contains(&start));
        // the session starts on a Friday at 13:40; run on to the evening rush (18:00) at 600x
        post(&mut e, "/api/control", json!({ "speed": 600.0 }));
        let mut peak: f64 = 0.0;
        for _ in 0..250 {
            e.tick(250.0);
            let v = serde_json::from_str::<Value>(&e.snapshot_json()).unwrap();
            let h = v["time"]["h"].as_f64().unwrap();
            if (17.5..18.5).contains(&h) {
                peak = peak.max(v["city"]["traffic"].as_f64().unwrap());
            }
            if h >= 18.6 {
                break;
            }
        }
        assert!(peak > 0.9, "evening rush reaches near full traffic, got {peak}");
        assert!(peak > start + 0.2, "and is clearly busier than the early afternoon start ({start})");
    }

    #[test]
    fn security_tables_are_served_exact_instantly_and_with_monte_carlo_on_request() {
        let mut e = Engine::new();
        let (st, v) = get(&mut e, "/api/security?mc=0");
        assert_eq!(st, 200);
        assert_eq!((v["n"].as_u64(), v["k"].as_u64()), (Some(100), Some(61)));
        assert_eq!(v["matrix"].as_array().unwrap().len(), 4);
        assert!(v["mc_check"].as_array().unwrap().is_empty() && v["stake"].as_array().unwrap().is_empty());
        let (st, full) = get(&mut e, "/api/security");
        assert_eq!(st, 200);
        assert_eq!(full["mc_check"].as_array().unwrap().len(), 6);
        assert_eq!(full["stake"].as_array().unwrap().len(), 5);
        assert!(full["mc_check"].as_array().unwrap().iter().all(|c| c["z"].as_f64().unwrap().abs() < 4.0));
    }

    #[test]
    fn the_sharing_counterfactual_is_served_for_any_scenario() {
        let mut e = Engine::new();
        let (st, v) = get(&mut e, "/api/analysis/sharing?scenario=cloudy");
        assert_eq!(st, 200);
        assert_eq!(v["scenario"], "cloudy");
        assert_eq!(v["paired_ok"], true);
        assert!(v["with"]["import_kwh"].as_f64().unwrap() < v["without"]["import_kwh"].as_f64().unwrap());
        assert_eq!(v["homes"].as_array().unwrap().len(), 20);
        // no scenario given: the live simulation's own
        let (_, d) = get(&mut e, "/api/analysis/sharing");
        assert_eq!(d["scenario"], "clear");
    }

    #[test]
    fn the_real_data_validation_is_served_with_its_gaps() {
        let mut e = Engine::new();
        let (st, v) = get(&mut e, "/api/analysis/validation");
        assert_eq!(st, 200);
        assert!(v["real"]["days"].as_u64().unwrap() >= 180);
        assert_eq!(v["scenarios"].as_array().unwrap().len(), 4);
        let f = v["findings"].as_array().unwrap();
        // the city's building loads stay unvalidated; the household loads are compared with measured homes
        assert!(f.iter().any(|x| x["id"] == "D9" && x["status"] == "unvalidated"));
        assert!(f.iter().any(|x| x["id"] == "D5" && x["status"] != "unvalidated"));
        assert_eq!(v["loads"]["sim_shape"].as_array().unwrap().len(), 24);
        assert!(v["loads"]["real_homes"].as_array().unwrap().len() >= 5);
    }

    #[test]
    fn the_scale_analysis_needs_a_measured_experiment_first() {
        let mut e = Engine::new();
        assert_eq!(get(&mut e, "/api/analysis/scale").0, 409, "no experiment yet: nothing measured to scale");
        // a small pool keeps this test fast: Ed25519 is slow in unoptimised builds
        post(&mut e, "/api/consensus/config", json!({ "n": 16, "malicious_frac": 0.2, "target_risk": 1e-3, "delay_min_ms": 20.0, "delay_max_ms": 80.0, "txs_per_block": 10 }));
        let (_, r) = post(&mut e, "/api/consensus/experiment", json!({ "blocks": 4 }));
        let params: ops::ExpParams = serde_json::from_value(r["params"].clone()).unwrap();
        e.exp_finish(ops::exp_run(&params, &|_| {}));
        let (st, v) = get(&mut e, "/api/analysis/scale");
        assert_eq!(st, 200);
        assert_eq!(v["rows"].as_array().unwrap().len(), 4);
        assert!(v["unit_us"].as_f64().unwrap() > 0.0);
        assert!(v["rows"][0]["managed_kwh_day"].as_f64().unwrap() > 100.0, "the community consumes hundreds of kWh a day");
    }

    #[test]
    fn reports_and_ledger_and_risk_are_served() {
        let mut e = Engine::new();
        for kind in ["gunluk", "konsensus", "ozet", "ev-E07"] {
            let r = e.handle("GET", &format!("/api/report/{kind}.pdf"), "");
            assert_eq!(r.status, 200, "{kind}");
            assert_eq!(r.content_type, "application/pdf");
            assert!(r.body.starts_with(b"%PDF"), "{kind}");
        }
        let (_, v) = get(&mut e, "/api/ledger/verify");
        assert_eq!(v["ok"], true);
        let (_, l) = get(&mut e, "/api/ledger");
        assert!(l["blocks"].as_array().is_some_and(|b| !b.is_empty()));
        let (st, risk) = get(&mut e, "/api/consensus/risk?n=100&m=20");
        assert_eq!(st, 200);
        assert!(risk["points"].is_array());
    }
}
