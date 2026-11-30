//! The GreenConsensus engine inside the browser.
//!
//! The UI talks to it with the same `/api/...` URLs it uses against the server, so a page can run either
//! against the Rust server or fully on its own (this module). A page owns exactly one `WasmEngine`: every
//! device is its own independent simulation, and nothing is shared or stored anywhere.

use gc_api::engine::{Engine, Reply as ApiReply};
use gc_api::ops::{self, ExpParams};
use gc_core::consensus::ExperimentResult;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

/// Answer to a request: status, content type and body (JSON text or PDF bytes).
#[wasm_bindgen]
pub struct Reply {
    status: u16,
    content_type: String,
    body: Vec<u8>,
}

#[wasm_bindgen]
impl Reply {
    #[wasm_bindgen(getter)]
    pub fn status(&self) -> u16 {
        self.status
    }
    #[wasm_bindgen(getter, js_name = contentType)]
    pub fn content_type(&self) -> String {
        self.content_type.clone()
    }
    /// Body as bytes (a `Uint8Array` in JS): for PDFs.
    #[wasm_bindgen(getter)]
    pub fn body(&self) -> Vec<u8> {
        self.body.clone()
    }
    /// Body as text: for JSON.
    #[wasm_bindgen(getter)]
    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }
}

impl From<ApiReply> for Reply {
    fn from(r: ApiReply) -> Reply {
        Reply { status: r.status, content_type: r.content_type.to_string(), body: r.body }
    }
}

#[wasm_bindgen]
pub struct WasmEngine {
    inner: Engine,
}

#[wasm_bindgen]
impl WasmEngine {
    /// Builds a fresh simulation (pre-simulates 00:00 → 13:40; tens of milliseconds).
    #[wasm_bindgen(constructor)]
    pub fn new() -> WasmEngine {
        WasmEngine { inner: Engine::new() }
    }

    /// Advances by `wall_ms` of real time (scaled by the session speed, nothing when paused) and returns the
    /// new snapshot as JSON text.
    pub fn tick(&mut self, wall_ms: f64) -> String {
        self.inner.tick(wall_ms);
        self.inner.snapshot_json()
    }

    /// The current snapshot without advancing.
    pub fn snapshot(&self) -> String {
        self.inner.snapshot_json()
    }

    /// `method`: GET or POST. `url`: `/api/...` with an optional query. `body`: JSON text (may be empty).
    pub fn request(&mut self, method: &str, url: &str, body: &str) -> Reply {
        self.inner.handle(method, url, body).into()
    }

    /// Progress (0..1) reported by the experiment worker.
    pub fn exp_progress(&mut self, p: f64) {
        self.inner.exp_progress(p);
    }

    /// Stores the experiment result produced by the worker (JSON text from [`run_experiment`]).
    pub fn exp_finish(&mut self, result_json: &str) -> Result<(), JsError> {
        let mut res: ExperimentResult = serde_json::from_str(result_json).map_err(|e| JsError::new(&e.to_string()))?;
        // Say where this was measured: reports and the UI print this note under the numbers.
        res.note = format!("{} Bu ölçüm ziyaretçinin tarayıcısında (WebAssembly) yapıldı: süreler o cihazın hızına bağlıdır ve RAPL tarayıcıdan okunamaz.", res.note);
        self.inner.exp_finish(res);
        Ok(())
    }

    /// The worker failed or was cancelled: allow a new start.
    pub fn exp_abort(&mut self) {
        self.inner.exp_abort();
    }
}

impl Default for WasmEngine {
    fn default() -> Self {
        Self::new()
    }
}

/// The CPU-heavy consensus experiment. Meant to run inside a Web Worker (it blocks for seconds).
/// `params_json` is the `params` object the engine returned when the experiment was started;
/// `progress` is called with a number between 0 and 1. Returns the result as JSON text.
#[wasm_bindgen(js_name = runExperiment)]
pub fn run_experiment(params_json: &str, progress: &js_sys::Function) -> Result<String, JsError> {
    let params: ExpParams = serde_json::from_str(params_json).map_err(|e| JsError::new(&e.to_string()))?;
    let cb = |p: f64| {
        let _ = progress.call1(&JsValue::NULL, &JsValue::from_f64(p));
    };
    let res = ops::exp_run(&params, &cb);
    serde_json::to_string(&res).map_err(|e| JsError::new(&e.to_string()))
}
