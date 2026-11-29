#!/usr/bin/env bash
# Builds the in-browser engine (WebAssembly) into web/src/wasm.
# Needs: rustup target add wasm32-unknown-unknown, and `cargo install wasm-bindgen-cli --version 0.2.130 --locked`
# (the CLI version must equal the wasm-bindgen crate version pinned in crates/gc-wasm/Cargo.toml).
# The generated files are committed so that a static host (Vercel) can build the UI without a Rust toolchain.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
OUT=web/src/wasm
cargo build --release -p gc-wasm --target wasm32-unknown-unknown
rm -rf "$OUT" && mkdir -p "$OUT"
wasm-bindgen target/wasm32-unknown-unknown/release/gc_wasm.wasm --out-dir "$OUT" --target web --typescript
# shrink further when binaryen is installed (optional)
if command -v wasm-opt >/dev/null 2>&1; then
  wasm-opt -O2 "$OUT/gc_wasm_bg.wasm" -o "$OUT/gc_wasm_bg.wasm"
fi
ls -la "$OUT"
