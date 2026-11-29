//! The API layer, independent of how requests arrive.
//!
//! * `gc-server` (axum, SSE) calls [`ops`] from its handlers.
//! * `gc-wasm` (the engine running inside the visitor's browser) calls [`engine::Engine::handle`], which
//!   routes the same `/api/...` URLs the UI already uses to the same [`ops`].
//!
//! Both therefore behave identically; there is one implementation of every operation.

pub mod engine;
pub mod ops;
pub mod report;
pub mod snapshot;
