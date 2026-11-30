//! PATCHED for GreenConsensus (see vendor/printpdf/PATCH.md).
//!
//! Upstream 0.7.0 replaces `time::OffsetDateTime` with hand-written shims on wasm32-unknown-unknown, but
//! `document_info.rs` calls `offset()` and `u8::from(date.month())`, which the shims do not have, so the crate
//! does not compile for the browser at all. `time` itself works there when its `wasm-bindgen` feature is on
//! (it reads the clock from `Date`), so the shims are dropped and `time` is used on every target.

pub use time::OffsetDateTime;
