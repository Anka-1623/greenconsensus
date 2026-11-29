# printpdf 0.7.0 (patched copy)

Upstream: https://github.com/fschutt/printpdf, MIT license (see `LICENSE`). Unmodified except for:

1. `src/date.rs`: the wasm32 date shims are removed and `time::OffsetDateTime` is used on all targets.
   Reason: the shims do not provide `offset()` / a `Month` return type that `src/document_info.rs` needs, so
   upstream 0.7.0 fails to compile for `wasm32-unknown-unknown` (with and without the `js-sys` feature).
   `time` gets the browser clock through its `wasm-bindgen` feature, which `crates/gc-api` enables on wasm32.
2. `src/lib.rs`: the now-unused `extern crate js_sys;` line is removed.
3. `Cargo.toml`: the `[[example]]` entries are removed (examples are not shipped here).

Used through `[patch.crates-io]` in the workspace `Cargo.toml`. Drop this copy once upstream compiles for wasm.
