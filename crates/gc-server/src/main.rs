//! GreenConsensus local server.
//! Runs the Rust simulation on a 250 ms tick, streams snapshots over SSE and exposes control endpoints.
//! The Vite dev server proxies /api to this process; a built UI in web/dist is served directly too.

mod report;
mod snapshot;

use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use gc_core::consensus::{run_experiment, ConsensusConfig, ExperimentResult};
use gc_core::sim::{EvMode, Sim};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    convert::Infallible,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::sync::broadcast;
use tokio_stream::{wrappers::BroadcastStream, Stream, StreamExt};
use tower_http::{cors::CorsLayer, services::ServeDir};

const SEED: u64 = 7;
const START_H: f64 = 13.0 + 40.0 / 60.0;
const TICK_MS: u64 = 250;

#[derive(Default, Clone, Serialize)]
struct ExpStatus {
    running: bool,
    progress: f64,
    blocks: usize,
    started_at: Option<String>,
    result: Option<ExperimentResult>,
}

struct App {
    sim: Mutex<Sim>,
    tx: broadcast::Sender<String>,
    exp: Mutex<ExpStatus>,
}

type S = State<Arc<App>>;

fn err(code: StatusCode, msg: impl Into<String>) -> Response {
    (code, Json(json!({ "error": msg.into() }))).into_response()
}

async fn state(State(app): S) -> Json<Value> {
    Json(snapshot::snapshot(&app.sim.lock().unwrap()))
}

async fn city_control(State(app): S, Json(r): Json<gc_core::city::CityCtlReq>) -> Response {
    match app.sim.lock().unwrap().city_control(&r) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn city_layout(State(app): S) -> Json<Value> {
    Json(snapshot::city_layout(&app.sim.lock().unwrap()))
}

async fn history(State(app): S) -> Json<Value> {
    Json(snapshot::history(&app.sim.lock().unwrap()))
}

async fn stream(State(app): S) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let first = serde_json::to_string(&snapshot::snapshot(&app.sim.lock().unwrap())).unwrap_or_default();
    let rx = BroadcastStream::new(app.tx.subscribe()).filter_map(|m| m.ok());
    let s = tokio_stream::once(first).chain(rx).map(|j| Ok(Event::default().data(j)));
    Sse::new(s).keep_alive(KeepAlive::default())
}

#[derive(Deserialize)]
struct Control {
    speed: Option<f64>,
    paused: Option<bool>,
    scenario: Option<String>,
    reset: Option<bool>,
}

async fn control(State(app): S, Json(c): Json<Control>) -> Response {
    let mut s = app.sim.lock().unwrap();
    if c.reset == Some(true) {
        let (speed, scen) = (s.speed, s.scenarios[s.scenario].id);
        *s = Sim::new(SEED, START_H);
        s.speed = speed;
        let _ = s.set_scenario(scen);
    }
    if let Some(v) = c.speed {
        s.speed = v.clamp(0.0, 3600.0);
    }
    if let Some(p) = c.paused {
        s.paused = p;
    }
    if let Some(id) = c.scenario {
        if let Err(e) = s.set_scenario(&id) {
            return err(StatusCode::BAD_REQUEST, e);
        }
    }
    Json(json!({ "ok": true, "speed": s.speed, "paused": s.paused })).into_response()
}

#[derive(Deserialize)]
struct DevAction {
    action: String,
    deadline: Option<f64>,
}

async fn device(State(app): S, Path((id, dev)): Path<(String, String)>, Json(a): Json<DevAction>) -> Response {
    let mut s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    match s.device_action_at(i, &dev, &a.action, a.deadline) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

#[derive(Deserialize)]
struct EvReq {
    mode: Option<String>,
    target: Option<f64>,
    action: Option<String>,
    depart: Option<f64>,
    #[serde(rename = "return")]
    ret: Option<f64>,
}

fn done(r: Result<(), String>) -> Response {
    match r {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn ev(State(app): S, Path(id): Path<String>, Json(r): Json<EvReq>) -> Response {
    let mut s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    if let Some(a) = &r.action {
        return done(s.ev_plan(i, a, r.depart, r.ret));
    }
    let cur = s.st[i].ev_mode;
    let mode = match &r.mode {
        Some(m) => match EvMode::parse(m) {
            Some(m) => m,
            None => return err(StatusCode::BAD_REQUEST, "geçersiz mod"),
        },
        None => cur,
    };
    done(s.set_ev_mode(i, mode, r.target))
}

#[derive(Deserialize)]
struct Thermo {
    day: Option<f64>,
    night: Option<f64>,
}
async fn thermostat(State(app): S, Path(id): Path<String>, Json(r): Json<Thermo>) -> Response {
    let mut s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_thermostat(i, r.day, r.night))
}

#[derive(Deserialize)]
struct Bat {
    reserve: f64,
}
async fn battery(State(app): S, Path(id): Path<String>, Json(r): Json<Bat>) -> Response {
    let mut s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_battery(i, r.reserve))
}

#[derive(Deserialize)]
struct Share {
    enabled: bool,
}
async fn share(State(app): S, Path(id): Path<String>, Json(r): Json<Share>) -> Response {
    let mut s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_share(i, r.enabled))
}

async fn home_history(State(app): S, Path(id): Path<String>) -> Response {
    let s = app.sim.lock().unwrap();
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    Json(json!({ "samples": s.home_hist[i], "events": s.home_events[i] })).into_response()
}

#[derive(Deserialize)]
struct RiskQ {
    n: Option<usize>,
    m: Option<usize>,
}

async fn risk(State(app): S, Query(q): Query<RiskQ>) -> Json<Value> {
    let (n0, m0) = {
        let s = app.sim.lock().unwrap();
        (s.pool.cfg.n, s.pool.m)
    };
    let n = q.n.unwrap_or(n0).clamp(4, 1000);
    Json(snapshot::risk_curve(n, q.m.unwrap_or(m0).min(n)))
}

async fn cons_config(State(app): S, Json(c): Json<ConsensusConfig>) -> Response {
    if c.n < 4 || c.n > 400 || !(0.0..0.34).contains(&c.malicious_frac) || c.target_risk <= 0.0 || c.delay_min_ms >= c.delay_max_ms {
        return err(StatusCode::BAD_REQUEST, "geçersiz parametre (4 ≤ N ≤ 400, f < 0,34, gecikme min < max)");
    }
    app.sim.lock().unwrap().set_consensus(c);
    Json(json!({ "ok": true })).into_response()
}

#[derive(Deserialize)]
struct ExpReq {
    blocks: Option<usize>,
}

async fn exp_status(State(app): S) -> Json<ExpStatus> {
    Json(app.exp.lock().unwrap().clone())
}

async fn exp_start(State(app): S, Json(r): Json<ExpReq>) -> Response {
    {
        let mut e = app.exp.lock().unwrap();
        if e.running {
            return err(StatusCode::CONFLICT, "deney zaten çalışıyor");
        }
        let blocks = r.blocks.unwrap_or(10).clamp(2, 200);
        *e = ExpStatus { running: true, progress: 0.0, blocks, started_at: None, result: e.result.take() };
        let s = app.sim.lock().unwrap();
        e.started_at = Some(format!("{} {}", gc_core::sim::date_label(s.day), gc_core::sim::clock(s.hour())));
    }
    let app2 = app.clone();
    tokio::task::spawn_blocking(move || {
        let (cfg, seed, homes, blocks) = {
            let s = app2.sim.lock().unwrap();
            (s.pool.cfg.clone(), s.seed, s.homes.len(), app2.exp.lock().unwrap().blocks)
        };
        // separate pool copy so the live simulation keeps running
        let pool = gc_core::consensus::Pool::new(cfg, seed, homes);
        let a3 = app2.clone();
        let res = run_experiment(&pool, blocks, seed, &move |p| a3.exp.lock().unwrap().progress = p);
        let mut e = app2.exp.lock().unwrap();
        e.running = false;
        e.progress = 1.0;
        e.result = Some(res);
    });
    Json(json!({ "ok": true })).into_response()
}

async fn project(State(app): S) -> Json<gc_core::sources::Project> {
    let exp = app.exp.lock().unwrap().result.clone();
    let s = app.sim.lock().unwrap();
    Json(gc_core::sources::project(&s, exp.as_ref()))
}

async fn ledger(State(app): S) -> Json<Value> {
    let s = app.sim.lock().unwrap();
    let blocks: Vec<Value> = s
        .ledger
        .blocks
        .iter()
        .rev()
        .take(200)
        .map(|b| json!({ "height": b.height, "time": b.time, "hash": b.hash, "prev_hash": b.prev_hash, "kwh_total": b.kwh_total, "txs": b.txs, "consensus": b.consensus }))
        .collect();
    Json(json!({ "height": s.ledger.height(), "blocks": blocks }))
}

async fn ledger_verify(State(app): S) -> Json<Value> {
    let s = app.sim.lock().unwrap();
    let (ok, bad) = s.ledger.verify();
    Json(json!({ "ok": ok, "first_bad": bad, "blocks": s.ledger.blocks.len(), "tip": s.ledger.tip_hash() }))
}

async fn report_pdf(State(app): S, Path(kind): Path<String>) -> Response {
    let kind = kind.trim_end_matches(".pdf").to_string();
    let exp = app.exp.lock().unwrap().result.clone();
    let bytes = {
        let s = app.sim.lock().unwrap();
        report::build(&s, &kind, exp.as_ref())
    };
    match bytes {
        Ok(b) => (
            [(header::CONTENT_TYPE, "application/pdf".to_string()), (header::CONTENT_DISPOSITION, format!("inline; filename=\"greenconsensus-{kind}.pdf\""))],
            b,
        )
            .into_response(),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8787);
    let web_dist = std::env::var("WEB_DIST").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/dist").to_string());
    eprintln!("GreenConsensus motoru başlatılıyor (00:00 → 13:40 ön simülasyon)…");
    let sim = Sim::new(SEED, START_H);
    let (tx, _) = broadcast::channel(16);
    let app = Arc::new(App { sim: Mutex::new(sim), tx, exp: Mutex::new(ExpStatus::default()) });

    let ticker = app.clone();
    tokio::spawn(async move {
        let mut iv = tokio::time::interval(Duration::from_millis(TICK_MS));
        loop {
            iv.tick().await;
            let json = {
                let mut s = ticker.sim.lock().unwrap();
                if !s.paused && s.speed > 0.0 {
                    let dt = TICK_MS as f64 / 1000.0 * s.speed;
                    s.advance(dt);
                }
                serde_json::to_string(&snapshot::snapshot(&s)).unwrap_or_default()
            };
            let _ = ticker.tx.send(json);
        }
    });

    let router = Router::new()
        .route("/api/state", get(state))
        .route("/api/stream", get(stream))
        .route("/api/history", get(history))
        .route("/api/city", get(city_layout))
        .route("/api/city/control", post(city_control))
        .route("/api/control", post(control))
        .route("/api/home/{id}/device/{dev}", post(device))
        .route("/api/home/{id}/ev", post(ev))
        .route("/api/home/{id}/thermostat", post(thermostat))
        .route("/api/home/{id}/battery", post(battery))
        .route("/api/home/{id}/share", post(share))
        .route("/api/home/{id}/history", get(home_history))
        .route("/api/consensus/risk", get(risk))
        .route("/api/consensus/config", post(cons_config))
        .route("/api/consensus/experiment", get(exp_status).post(exp_start))
        .route("/api/project", get(project))
        .route("/api/ledger", get(ledger))
        .route("/api/ledger/verify", get(ledger_verify))
        .route("/api/report/{kind}", get(report_pdf))
        .fallback_service(ServeDir::new(&web_dist))
        .layer(CorsLayer::permissive())
        .with_state(app);

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("port açılamadı");
    eprintln!("GreenConsensus API: http://127.0.0.1:{port}  (arayüz derlemesi: {web_dist})");
    axum::serve(listener, router).await.unwrap();
}
