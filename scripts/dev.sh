#!/usr/bin/env bash
# GreenConsensus: starts the Rust engine (port 8787) and the Vite UI (port 5173).
# Usage: ./scripts/dev.sh      then open http://127.0.0.1:5173
set -euo pipefail
cd "$(dirname "$0")/.."
CARGO="${CARGO:-$HOME/.cargo/bin/cargo}"
"$CARGO" build --release -p gc-server
[ -d web/node_modules ] || (cd web && npm install)
./target/release/gc-server & ENGINE=$!
trap 'kill $ENGINE 2>/dev/null' EXIT
cd web && npx vite --open
