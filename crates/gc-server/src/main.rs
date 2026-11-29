//! GreenConsensus server.
//! Every browser gets its own simulation session (see `sessions.rs`); a single 250 ms ticker advances and
//! streams the sessions that are being watched over SSE. A built UI in web/dist is served from the same port.

mod report;
mod sessions;
mod snapshot;

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderValue, Method, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use gc_core::consensus::{run_experiment, ConsensusConfig};
use gc_core::sim::{EvMode, Sim};
use serde::Deserialize;
use serde_json::{json, Value};
use sessions::{err, lock, App, AppState as S, ExpStatus, Limits, Sess, SEED, START_H, TICK_MS};
use std::{convert::Infallible, sync::Arc, time::Duration};
use tokio_stream::{wrappers::BroadcastStream, Stream, StreamExt};
use tower_http::{
    compression::{predicate::{NotForContentType, Predicate, SizeAbove}, CompressionLayer},
    cors::CorsLayer,
    services::ServeDir,
};

async fn state(Sess(s): Sess) -> Json<Value> {
    Json(snapshot::snapshot(&lock(&s.sim)))
}

/// Health probe for the host (no session needed) and a public, anonymous load figure.
async fn healthz(State(app): S) -> Json<Value> {
    Json(json!({
        "ok": true,
        "sessions": app.reg.len(),
        "watched": app.reg.watched(),
        "max_sessions": app.reg.limits.max_sessions,
        "experiment_running": app.gate.busy(),
        "uptime_s": app.started.elapsed().as_secs(),
    }))
}

/// The UI calls this to tell "server is full" (503) apart from "server is down".
async fn session_info(State(app): S, Sess(_s): Sess) -> Json<Value> {
    Json(json!({ "ok": true, "sessions": app.reg.len(), "max_sessions": app.reg.limits.max_sessions }))
}

async fn city_control(Sess(s): Sess, Json(r): Json<gc_core::city::CityCtlReq>) -> Response {
    match lock(&s.sim).city_control(&r) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn city_layout(Sess(s): Sess) -> Json<Value> {
    Json(snapshot::city_layout(&lock(&s.sim)))
}

async fn history(Sess(s): Sess) -> Json<Value> {
    Json(snapshot::history(&lock(&s.sim)))
}

async fn stream(Sess(s): Sess) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    // Subscribe first so no tick is missed between the first frame and the live ones.
    let rx = BroadcastStream::new(s.tx.subscribe()).filter_map(|m| m.ok());
    let first = serde_json::to_string(&snapshot::snapshot(&lock(&s.sim))).unwrap_or_default();
    let st = tokio_stream::once(first).chain(rx).map(|j| Ok(Event::default().data(j)));
    Sse::new(st).keep_alive(KeepAlive::default())
}

#[derive(Deserialize)]
struct Control {
    speed: Option<f64>,
    paused: Option<bool>,
    scenario: Option<String>,
    reset: Option<bool>,
}

async fn control(State(app): S, Sess(sess): Sess, Json(c): Json<Control>) -> Response {
    // Resets and changes only the caller's own session.
    let mut s = lock(&sess.sim);
    if c.reset == Some(true) {
        let (speed, scen) = (s.speed, s.scenarios[s.scenario].id);
        *s = Sim::new(SEED, START_H);
        s.speed = speed;
        let _ = s.set_scenario(scen);
    }
    if let Some(v) = c.speed {
        s.speed = v.clamp(0.0, app.reg.limits.max_speed);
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

async fn device(Sess(sess): Sess, Path((id, dev)): Path<(String, String)>, Json(a): Json<DevAction>) -> Response {
    let mut s = lock(&sess.sim);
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

async fn ev(Sess(sess): Sess, Path(id): Path<String>, Json(r): Json<EvReq>) -> Response {
    let mut s = lock(&sess.sim);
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
async fn thermostat(Sess(sess): Sess, Path(id): Path<String>, Json(r): Json<Thermo>) -> Response {
    let mut s = lock(&sess.sim);
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_thermostat(i, r.day, r.night))
}

#[derive(Deserialize)]
struct Bat {
    reserve: f64,
}
async fn battery(Sess(sess): Sess, Path(id): Path<String>, Json(r): Json<Bat>) -> Response {
    let mut s = lock(&sess.sim);
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_battery(i, r.reserve))
}

#[derive(Deserialize)]
struct Share {
    enabled: bool,
}
async fn share(Sess(sess): Sess, Path(id): Path<String>, Json(r): Json<Share>) -> Response {
    let mut s = lock(&sess.sim);
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    done(s.set_share(i, r.enabled))
}

async fn home_history(Sess(sess): Sess, Path(id): Path<String>) -> Response {
    let s = lock(&sess.sim);
    let Some(i) = s.home_index(&id) else { return err(StatusCode::NOT_FOUND, "ev yok") };
    Json(json!({ "samples": s.home_hist[i], "events": s.home_events[i] })).into_response()
}

#[derive(Deserialize)]
struct RiskQ {
    n: Option<usize>,
    m: Option<usize>,
}

async fn risk(State(app): S, Sess(sess): Sess, Query(q): Query<RiskQ>) -> Json<Value> {
    let (n0, m0) = {
        let s = lock(&sess.sim);
        (s.pool.cfg.n, s.pool.m)
    };
    let n = q.n.unwrap_or(n0).clamp(4, app.reg.limits.max_validators);
    Json(snapshot::risk_curve(n, q.m.unwrap_or(m0).min(n)))
}

async fn cons_config(State(app): S, Sess(sess): Sess, Json(c): Json<ConsensusConfig>) -> Response {
    let max_n = app.reg.limits.max_validators;
    if c.n < 4 || c.n > max_n || !(0.0..0.34).contains(&c.malicious_frac) || c.target_risk <= 0.0 || c.delay_min_ms >= c.delay_max_ms {
        return err(StatusCode::BAD_REQUEST, format!("geçersiz parametre (4 ≤ N ≤ {max_n}, f < 0,34, gecikme min < max)"));
    }
    lock(&sess.sim).set_consensus(c);
    Json(json!({ "ok": true })).into_response()
}

#[derive(Deserialize)]
struct ExpReq {
    blocks: Option<usize>,
}

async fn exp_status(Sess(sess): Sess) -> Json<ExpStatus> {
    Json(lock(&sess.exp).clone())
}

async fn exp_start(State(app): S, Sess(sess): Sess, Json(r): Json<ExpReq>) -> Response {
    // The experiment measures CPU time, so only one runs on the server at a time. Waiting is cheap, a
    // contaminated measurement is not; the UI shows this message.
    let Some(permit) = app.gate.try_acquire() else {
        return err(StatusCode::CONFLICT, "Şu an başka bir oturumda deney çalışıyor (ölçüm bozulmasın diye sunucuda aynı anda tek deney çalışır). Birkaç saniye sonra tekrar deneyin.");
    };
    {
        let mut e = lock(&sess.exp);
        if e.running {
            return err(StatusCode::CONFLICT, "deney zaten çalışıyor");
        }
        let blocks = r.blocks.unwrap_or(10).clamp(2, app.reg.limits.max_exp_blocks);
        *e = ExpStatus { running: true, progress: 0.0, blocks, started_at: None, result: e.result.take() };
        let s = lock(&sess.sim);
        e.started_at = Some(format!("{} {}", gc_core::sim::date_label(s.day), gc_core::sim::clock(s.hour())));
    }
    tokio::task::spawn_blocking(move || {
        let _permit = permit; // released when this thread ends, even on a panic
        let (cfg, seed, homes, blocks) = {
            let s = lock(&sess.sim);
            (s.pool.cfg.clone(), s.seed, s.homes.len(), lock(&sess.exp).blocks)
        };
        // separate pool copy so the live simulation keeps running
        let pool = gc_core::consensus::Pool::new(cfg, seed, homes);
        let s2 = sess.clone();
        let res = run_experiment(&pool, blocks, seed, &move |p| lock(&s2.exp).progress = p);
        let mut e = lock(&sess.exp);
        e.running = false;
        e.progress = 1.0;
        e.result = Some(res);
    });
    Json(json!({ "ok": true })).into_response()
}

async fn project(Sess(sess): Sess) -> Json<gc_core::sources::Project> {
    let exp = lock(&sess.exp).result.clone();
    let s = lock(&sess.sim);
    Json(gc_core::sources::project(&s, exp.as_ref()))
}

async fn ledger(Sess(sess): Sess) -> Json<Value> {
    let s = lock(&sess.sim);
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

async fn ledger_verify(Sess(sess): Sess) -> Json<Value> {
    let s = lock(&sess.sim);
    let (ok, bad) = s.ledger.verify();
    Json(json!({ "ok": ok, "first_bad": bad, "blocks": s.ledger.blocks.len(), "tip": s.ledger.tip_hash() }))
}

async fn report_pdf(Sess(sess): Sess, Path(kind): Path<String>) -> Response {
    let kind = kind.trim_end_matches(".pdf").to_string();
    let exp = lock(&sess.exp).result.clone();
    let bytes = {
        let s = lock(&sess.sim);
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

/// All routes. `cors_origin`: only set when the UI is served from another origin (e.g. a separate static host).
fn build_router(app: Arc<App>, web_dist: &str, cors_origin: Option<&str>) -> Router {
    let r = Router::new()
        .route("/healthz", get(healthz))
        .route("/api/session", get(session_info))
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
        .fallback_service(ServeDir::new(web_dist))
        // Each browser receives a ~55 KB JSON frame four times a second; JSON shrinks ~10x with gzip, which is
        // what keeps a public demo's bandwidth (and egress bill) small. tower-http leaves SSE uncompressed by
        // default, so the predicate is spelled out: everything but images (already compressed) is gzipped.
        .layer(CompressionLayer::new().gzip(true).no_br().no_deflate().no_zstd().quality(tower_http::CompressionLevel::Fastest).compress_when(SizeAbove::new(256).and(NotForContentType::IMAGES)))
        .with_state(app);
    match cors_origin.and_then(|o| HeaderValue::from_str(o).ok()) {
        // Same-origin by default: no CORS headers at all. A cross-origin UI must be named explicitly.
        Some(o) => r.layer(CorsLayer::new().allow_origin(o).allow_methods([Method::GET, Method::POST]).allow_headers([header::CONTENT_TYPE, header::HeaderName::from_static("x-gc-session")])),
        None => r,
    }
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8787);
    // 127.0.0.1 for local work; a container sets HOST=0.0.0.0.
    let host = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let web_dist = std::env::var("WEB_DIST").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/dist").to_string());
    let cors = std::env::var("GC_CORS_ORIGIN").ok().filter(|v| !v.is_empty());
    let limits = Limits::from_env();
    eprintln!(
        "GreenConsensus: oturum başına simülasyon · en çok {} oturum · boşta {} dk sonra silinir · hız ≤ {}× · N ≤ {} · deney ≤ {} blok",
        limits.max_sessions,
        limits.session_ttl.as_secs() / 60,
        limits.max_speed,
        limits.max_validators,
        limits.max_exp_blocks
    );
    let app = App::new(limits);

    // One ticker for all sessions: advances and streams only the ones somebody is watching.
    let ticker = app.clone();
    tokio::spawn(async move {
        let mut iv = tokio::time::interval(Duration::from_millis(TICK_MS));
        iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut n = 0u64;
        loop {
            iv.tick().await;
            ticker.reg.tick();
            n += 1;
            if n % 120 == 0 {
                let dropped = ticker.reg.sweep();
                if dropped > 0 {
                    eprintln!("{dropped} boşta oturum silindi · {} oturum açık", ticker.reg.len());
                }
            }
        }
    });

    let router = build_router(app, &web_dist, cors.as_deref());
    let listener = tokio::net::TcpListener::bind((host.as_str(), port)).await.expect("port açılamadı");
    eprintln!("GreenConsensus API: http://{host}:{port}  (arayüz derlemesi: {web_dist})");
    axum::serve(listener, router).await.unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, http::Request};
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    const A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const C: &str = "cccccccccccccccccccccccccccccccc";
    const D: &str = "dddddddddddddddddddddddddddddddd";

    fn app_with(limits: Limits) -> (Arc<App>, Router) {
        let app = App::new(limits);
        let router = build_router(app.clone(), "/yok", None);
        (app, router)
    }

    async fn call(r: &Router, method: &str, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
        let req = Request::builder()
            .method(method)
            .uri(uri)
            .header("content-type", "application/json")
            .body(body.map(|b| Body::from(b.to_string())).unwrap_or_else(Body::empty))
            .unwrap();
        let resp = r.clone().oneshot(req).await.unwrap();
        let status = resp.status();
        let bytes = resp.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }

    fn home<'a>(snap: &'a Value, id: &str) -> &'a Value {
        snap["homes"].as_array().unwrap().iter().find(|h| h["spec"]["id"] == id).unwrap()
    }

    /// What one visitor does must never show up in another visitor's simulation.
    #[tokio::test]
    async fn changes_in_one_session_do_not_reach_another() {
        let (_app, r) = app_with(Limits::default());

        // Visitor A changes five different things.
        let (st, _) = call(&r, "POST", &format!("/api/control?sid={A}"), Some(json!({ "paused": true, "speed": 600.0, "scenario": "windy" }))).await;
        assert_eq!(st, StatusCode::OK);
        let (st, _) = call(&r, "POST", &format!("/api/home/E07/thermostat?sid={A}"), Some(json!({ "day": 25.0 }))).await;
        assert_eq!(st, StatusCode::OK);
        let (st, _) = call(&r, "POST", &format!("/api/home/E07/share?sid={A}"), Some(json!({ "enabled": false }))).await;
        assert_eq!(st, StatusCode::OK);
        let (st, _) = call(&r, "POST", &format!("/api/city/control?sid={A}"), Some(json!({ "grid_connected": false }))).await;
        assert_eq!(st, StatusCode::OK);

        // A sees every change (and the second request with the same id hits the same session).
        let (_, a) = call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        assert_eq!(a["time"]["paused"], true);
        assert_eq!(a["time"]["speed"], 600.0);
        assert_eq!(a["scenario"]["id"], "windy");
        assert_eq!(home(&a, "E07")["st"]["setpoint_day"], 25.0);
        assert_eq!(home(&a, "E07")["st"]["share"], false);
        assert_eq!(a["city"]["ctl"]["grid_connected"], false);

        // Visitor B (a different device) sees a fresh, untouched simulation.
        let (_, b) = call(&r, "GET", &format!("/api/state?sid={B}"), None).await;
        assert_eq!(b["time"]["paused"], false);
        assert_eq!(b["time"]["speed"], 60.0);
        assert_eq!(b["scenario"]["id"], "clear");
        assert_ne!(home(&b, "E07")["st"]["setpoint_day"], 25.0);
        assert_eq!(home(&b, "E07")["st"]["share"], true);
        assert_eq!(b["city"]["ctl"]["grid_connected"], true);

        // B acts; A's state is unchanged. A resets its own session; B's state is unchanged.
        call(&r, "POST", &format!("/api/control?sid={B}"), Some(json!({ "speed": 1.0 }))).await;
        call(&r, "POST", &format!("/api/control?sid={A}"), Some(json!({ "reset": true }))).await;
        let (_, a2) = call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        let (_, b2) = call(&r, "GET", &format!("/api/state?sid={B}"), None).await;
        assert_eq!(a2["time"]["speed"], 600.0, "reset keeps the caller's own speed");
        assert_ne!(home(&a2, "E07")["st"]["setpoint_day"], 25.0, "A's reset restored A's own home");
        assert_eq!(b2["time"]["speed"], 1.0, "A's reset must not touch B");
    }

    #[tokio::test]
    async fn requests_need_a_valid_session_id() {
        let (_app, r) = app_with(Limits::default());
        assert_eq!(call(&r, "GET", "/api/state", None).await.0, StatusCode::BAD_REQUEST);
        assert_eq!(call(&r, "GET", "/api/state?sid=kisa", None).await.0, StatusCode::BAD_REQUEST);
        assert_eq!(call(&r, "GET", "/api/state?sid=aaaaaaaaaaaaaaaaaaaaaaaaaaaa/../x", None).await.0, StatusCode::BAD_REQUEST);
        // header form works as well; the health probe needs no session
        let req = Request::builder().uri("/api/state").header("x-gc-session", A).body(Body::empty()).unwrap();
        assert_eq!(r.clone().oneshot(req).await.unwrap().status(), StatusCode::OK);
        let (st, h) = call(&r, "GET", "/healthz", None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(h["ok"], true);
    }

    #[tokio::test]
    async fn full_server_says_503_and_never_evicts_a_watched_session() {
        let (app, r) = app_with(Limits { max_sessions: 2, evict_idle: Duration::ZERO, ..Limits::default() });
        call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        call(&r, "GET", &format!("/api/state?sid={B}"), None).await;
        assert_eq!(app.reg.len(), 2);

        // A is watched (open stream), B is not: a newcomer takes B's slot, never A's.
        let _watch_a = app.reg.get_or_create(A).await.ok().unwrap().tx.subscribe();
        let (st, _) = call(&r, "GET", &format!("/api/state?sid={C}"), None).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(app.reg.len(), 2);
        assert!(app.reg.get_or_create(A).await.is_ok());

        // Both remaining sessions are watched: the next newcomer is turned away with 503, nobody is evicted.
        let _watch_c = app.reg.get_or_create(C).await.ok().unwrap().tx.subscribe();
        let (st, body) = call(&r, "GET", &format!("/api/state?sid={D}"), None).await;
        assert_eq!(st, StatusCode::SERVICE_UNAVAILABLE);
        assert!(body["error"].as_str().unwrap().contains("dolu"));
        assert_eq!(app.reg.len(), 2);
        // ...and an existing session keeps working even though the server is full
        assert_eq!(call(&r, "GET", &format!("/api/state?sid={A}"), None).await.0, StatusCode::OK);
        // the UI's probe sees the same 503
        assert_eq!(call(&r, "GET", &format!("/api/session?sid={D}"), None).await.0, StatusCode::SERVICE_UNAVAILABLE);
    }

    #[tokio::test]
    async fn only_watched_sessions_advance_and_get_frames() {
        let (app, r) = app_with(Limits::default());
        call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        call(&r, "GET", &format!("/api/state?sid={B}"), None).await;
        let t = |s: &Arc<sessions::Session>| lock(&s.sim).t;
        let (sa, sb) = (app.reg.get_or_create(A).await.ok().unwrap(), app.reg.get_or_create(B).await.ok().unwrap());
        let mut rx = sa.tx.subscribe(); // A is watched, B is not
        let (a0, b0) = (t(&sa), t(&sb));
        app.reg.tick();
        assert!(t(&sa) > a0, "watched session advances");
        assert_eq!(t(&sb), b0, "unwatched session stays frozen (no CPU spent on it)");
        let frame: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert!(frame["time"]["clock"].is_string());
    }

    #[tokio::test]
    async fn sweep_drops_only_idle_unwatched_sessions() {
        let (app, r) = app_with(Limits { session_ttl: Duration::ZERO, ..Limits::default() });
        call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        call(&r, "GET", &format!("/api/state?sid={B}"), None).await;
        let _watch = app.reg.get_or_create(A).await.ok().unwrap().tx.subscribe();
        assert_eq!(app.reg.sweep(), 1);
        assert_eq!(app.reg.len(), 1);
        assert!(app.reg.get_or_create(A).await.is_ok());
    }

    #[tokio::test]
    async fn limits_cap_speed_validators_and_a_single_experiment_at_a_time() {
        let (app, r) = app_with(Limits { max_speed: 600.0, max_validators: 150, ..Limits::default() });
        call(&r, "POST", &format!("/api/control?sid={A}"), Some(json!({ "speed": 3600.0 }))).await;
        let (_, a) = call(&r, "GET", &format!("/api/state?sid={A}"), None).await;
        assert_eq!(a["time"]["speed"], 600.0);

        let cfg = |n: u64| json!({ "n": n, "malicious_frac": 0.2, "target_risk": 1e-6, "delay_min_ms": 20.0, "delay_max_ms": 80.0, "txs_per_block": 50 });
        assert_eq!(call(&r, "POST", &format!("/api/consensus/config?sid={A}"), Some(cfg(400))).await.0, StatusCode::BAD_REQUEST);
        assert_eq!(call(&r, "POST", &format!("/api/consensus/config?sid={A}"), Some(cfg(100))).await.0, StatusCode::OK);

        // While one experiment holds the gate, another visitor's start is refused (their timings would be contaminated).
        let permit = app.gate.try_acquire().unwrap();
        let (st, body) = call(&r, "POST", &format!("/api/consensus/experiment?sid={B}"), Some(json!({ "blocks": 6 }))).await;
        assert_eq!(st, StatusCode::CONFLICT);
        assert!(body["error"].as_str().unwrap().contains("deney"));
        drop(permit);
        assert!(app.gate.try_acquire().is_some(), "gate is released after the permit drops");
    }
}
