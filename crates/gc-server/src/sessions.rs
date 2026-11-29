//! Per-device simulation sessions.
//!
//! Every browser (device) gets its own `Sim`, its own experiment state and its own broadcast channel.
//! What one visitor does (pause, speed, scenario, a thermostat, a power cut in the city) can never reach
//! another visitor's simulation: there is no shared mutable simulation any more.
//!
//! Identity: the browser keeps a random id in `localStorage` and sends it as `?sid=` (or the
//! `x-gc-session` header). The id is a capability token: whoever knows it drives that session.
//!
//! Resource safety (a public demo must not be taken down by its own visitors):
//! * a session only advances while somebody watches it (an open SSE stream); nobody watching = frozen time,
//!   zero CPU;
//! * at most `max_sessions` live at once; a full server answers 503 and never evicts a watched session;
//! * sessions nobody has watched for `session_ttl` are dropped;
//! * one session's panic is caught and only removes that session.

use crate::snapshot;
use axum::{
    extract::{FromRequestParts, State},
    http::{header, request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use gc_core::consensus::ExperimentResult;
use gc_core::sim::Sim;
use serde::Serialize;
use serde_json::json;
use std::{
    collections::HashMap,
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard,
    },
    time::{Duration, Instant},
};
use tokio::sync::broadcast;

pub const SEED: u64 = 7;
pub const START_H: f64 = 13.0 + 40.0 / 60.0;
pub const TICK_MS: u64 = 250;

/// Tunable from the environment; the defaults are safe for a small shared host.
#[derive(Clone, Debug)]
pub struct Limits {
    pub max_sessions: usize,
    /// Drop a session nobody has watched for this long.
    pub session_ttl: Duration,
    /// A full server may evict an unwatched session idle at least this long (never a watched one).
    pub evict_idle: Duration,
    pub max_speed: f64,
    pub max_validators: usize,
    pub max_exp_blocks: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            max_sessions: 60,
            session_ttl: Duration::from_secs(30 * 60),
            evict_idle: Duration::from_secs(60),
            max_speed: 600.0,
            max_validators: 200,
            max_exp_blocks: 50,
        }
    }
}

impl Limits {
    pub fn from_env() -> Limits {
        fn env<T: std::str::FromStr>(k: &str, d: T) -> T {
            std::env::var(k).ok().and_then(|v| v.parse().ok()).unwrap_or(d)
        }
        let d = Limits::default();
        Limits {
            max_sessions: env("GC_MAX_SESSIONS", d.max_sessions).max(1),
            session_ttl: Duration::from_secs(env::<u64>("GC_SESSION_TTL_MIN", d.session_ttl.as_secs() / 60).max(1) * 60),
            evict_idle: d.evict_idle,
            max_speed: env("GC_MAX_SPEED", d.max_speed).clamp(1.0, 3600.0),
            max_validators: env("GC_MAX_VALIDATORS", d.max_validators).clamp(4, 400),
            max_exp_blocks: env("GC_MAX_EXPERIMENT_BLOCKS", d.max_exp_blocks).clamp(2, 200),
        }
    }
}

#[derive(Default, Clone, Serialize)]
pub struct ExpStatus {
    pub running: bool,
    pub progress: f64,
    pub blocks: usize,
    pub started_at: Option<String>,
    pub result: Option<ExperimentResult>,
}

pub struct Session {
    pub sim: Mutex<Sim>,
    pub exp: Mutex<ExpStatus>,
    pub tx: broadcast::Sender<String>,
    touched: Mutex<Instant>,
}

/// A poisoned lock only means an earlier request panicked; the data is still usable for this session.
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

impl Session {
    fn new(sim: Sim) -> Session {
        let (tx, _) = broadcast::channel(8);
        Session { sim: Mutex::new(sim), exp: Mutex::new(ExpStatus::default()), tx, touched: Mutex::new(Instant::now()) }
    }
    pub fn touch(&self) {
        *lock(&self.touched) = Instant::now();
    }
    pub fn idle(&self) -> Duration {
        lock(&self.touched).elapsed()
    }
    /// Open SSE streams of this session.
    pub fn watchers(&self) -> usize {
        self.tx.receiver_count()
    }
}

pub enum SessErr {
    Invalid,
    Full(usize),
}

pub struct Registry {
    map: Mutex<HashMap<String, Arc<Session>>>,
    pub limits: Limits,
}

/// 16–64 chars of `[A-Za-z0-9_-]`.
pub fn valid_sid(s: &str) -> bool {
    (16..=64).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn new_sim() -> Sim {
    Sim::new(SEED, START_H)
}

impl Registry {
    pub fn new(limits: Limits) -> Registry {
        Registry { map: Mutex::new(HashMap::new()), limits }
    }

    pub fn len(&self) -> usize {
        lock(&self.map).len()
    }

    pub fn watched(&self) -> usize {
        lock(&self.map).values().filter(|s| s.watchers() > 0).count()
    }

    /// Frees one slot by dropping the longest-idle session that nobody is watching. Never touches a watched one.
    fn evict_one(&self, m: &mut HashMap<String, Arc<Session>>) -> bool {
        let victim = m
            .iter()
            .filter(|(_, s)| s.watchers() == 0 && s.idle() >= self.limits.evict_idle && !lock(&s.exp).running)
            .max_by_key(|(_, s)| s.idle())
            .map(|(k, _)| k.clone());
        match victim {
            Some(k) => m.remove(&k).is_some(),
            None => false,
        }
    }

    pub async fn get_or_create(&self, sid: &str) -> Result<Arc<Session>, SessErr> {
        if !valid_sid(sid) {
            return Err(SessErr::Invalid);
        }
        {
            let mut m = lock(&self.map);
            if let Some(s) = m.get(sid) {
                s.touch();
                return Ok(s.clone());
            }
            // Fail fast (before the ~50 ms of pre-simulation) when there is no room.
            if m.len() >= self.limits.max_sessions && !self.evict_one(&mut m) {
                return Err(SessErr::Full(self.limits.max_sessions));
            }
        }
        // Building a session pre-simulates 00:00 → 13:40; keep that off the async runtime.
        let sim = tokio::task::spawn_blocking(new_sim).await.map_err(|_| SessErr::Full(self.limits.max_sessions))?;
        let mut m = lock(&self.map);
        if let Some(s) = m.get(sid) {
            // A concurrent request for the same id won the race; use its session.
            s.touch();
            return Ok(s.clone());
        }
        if m.len() >= self.limits.max_sessions && !self.evict_one(&mut m) {
            return Err(SessErr::Full(self.limits.max_sessions));
        }
        let s = Arc::new(Session::new(sim));
        m.insert(sid.to_string(), s.clone());
        Ok(s)
    }

    /// Drops sessions nobody has watched for `session_ttl`. Returns how many were removed.
    pub fn sweep(&self) -> usize {
        let mut m = lock(&self.map);
        let before = m.len();
        m.retain(|_, s| s.watchers() > 0 || s.idle() < self.limits.session_ttl || lock(&s.exp).running);
        before - m.len()
    }

    /// One 250 ms step for every *watched* session: advance, serialise, broadcast. Unwatched sessions stay frozen.
    pub fn tick(&self) {
        let sessions: Vec<(String, Arc<Session>)> = lock(&self.map).iter().filter(|(_, s)| s.watchers() > 0).map(|(k, v)| (k.clone(), v.clone())).collect();
        for (sid, s) in sessions {
            let step = catch_unwind(AssertUnwindSafe(|| {
                let json = {
                    let mut sim = lock(&s.sim);
                    if !sim.paused && sim.speed > 0.0 {
                        let dt = TICK_MS as f64 / 1000.0 * sim.speed;
                        sim.advance(dt);
                    }
                    serde_json::to_string(&snapshot::snapshot(&sim)).unwrap_or_default()
                };
                let _ = s.tx.send(json);
                s.touch();
            }));
            if step.is_err() {
                // Only this visitor's session is lost; everybody else keeps running.
                eprintln!("oturum {}… çöktü, kaldırıldı", &sid[..8]);
                lock(&self.map).remove(&sid);
            }
        }
    }
}

/// Only one consensus experiment runs on the server at a time: it measures CPU time, and two at once
/// (or a flood of them) would contaminate each other's timings and starve every other session.
pub struct ExpGate(AtomicBool);

impl ExpGate {
    pub fn new() -> ExpGate {
        ExpGate(AtomicBool::new(false))
    }
    pub fn try_acquire(self: &Arc<Self>) -> Option<ExpPermit> {
        (!self.0.swap(true, Ordering::SeqCst)).then(|| ExpPermit(self.clone()))
    }
    pub fn busy(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

/// Releases the gate when dropped, also if the experiment thread panics.
pub struct ExpPermit(Arc<ExpGate>);
impl Drop for ExpPermit {
    fn drop(&mut self) {
        (self.0).0.store(false, Ordering::SeqCst);
    }
}

pub struct App {
    pub reg: Registry,
    pub gate: Arc<ExpGate>,
    pub started: Instant,
}

impl App {
    pub fn new(limits: Limits) -> Arc<App> {
        Arc::new(App { reg: Registry::new(limits), gate: Arc::new(ExpGate::new()), started: Instant::now() })
    }
}

pub type AppState = State<Arc<App>>;

pub fn err(code: StatusCode, msg: impl Into<String>) -> Response {
    (code, Json(json!({ "error": msg.into() }))).into_response()
}

fn sid_of(parts: &Parts) -> Option<String> {
    if let Some(q) = parts.uri.query() {
        for kv in q.split('&') {
            if let Some(v) = kv.strip_prefix("sid=") {
                return Some(v.to_string());
            }
        }
    }
    parts.headers.get("x-gc-session").and_then(|v| v.to_str().ok()).map(str::to_string)
}

/// Extractor: resolves (or creates) the caller's session.
pub struct Sess(pub Arc<Session>);

impl FromRequestParts<Arc<App>> for Sess {
    type Rejection = Response;

    async fn from_request_parts(parts: &mut Parts, app: &Arc<App>) -> Result<Self, Response> {
        let Some(sid) = sid_of(parts) else {
            return Err(err(StatusCode::BAD_REQUEST, "oturum kimliği (sid) gerekli"));
        };
        match app.reg.get_or_create(&sid).await {
            Ok(s) => Ok(Sess(s)),
            Err(SessErr::Invalid) => Err(err(StatusCode::BAD_REQUEST, "geçersiz oturum kimliği (16–64 karakter: harf, rakam, - veya _)")),
            Err(SessErr::Full(n)) => {
                let mut r = err(StatusCode::SERVICE_UNAVAILABLE, format!("Demo şu an dolu: en fazla {n} eşzamanlı oturum var. Birkaç dakika sonra tekrar deneyin."));
                r.headers_mut().insert(header::RETRY_AFTER, header::HeaderValue::from_static("30"));
                Err(r)
            }
        }
    }
}
