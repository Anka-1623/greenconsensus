# Running, deploying and testing

[← README](../README.md) · [Simulation](simulation.md) · [Consensus](consensus.md) · [Architecture](architecture.md) · **Running** · [Limitations](limitations.md)

Live demo: <https://greenconsensus.vercel.app> (the engine runs in your browser). A Rust-server copy is at <https://greenconsensus-production.up.railway.app> on a free plan: it sleeps when idle, its monthly credit is limited and it may lag behind `main`.

## Local

**Browser mode, no Rust needed:**

```bash
cd web
npm ci
VITE_ENGINE=wasm npm run dev          # → http://127.0.0.1:5173
```

**Server mode** (stable Rust, Node.js 22+):

```bash
./scripts/dev.sh                      # engine on 8787, Vite on 5173
```

`dev.sh` uses `~/.cargo/bin/cargo` unless `CARGO` is set.

**Single port, production-like:**

```bash
cargo build --release -p gc-server
(cd web && npm ci && npx vite build)
WEB_DIST=web/dist PORT=8787 ./target/release/gc-server
```

**Container** (one image, one port, non-root user, health check at `/healthz`):

```bash
docker build -t greenconsensus .
docker run --rm -p 8080:8080 greenconsensus
```

The Dockerfile built and ran on Railway; it has not been built locally. Run one instance only, because sessions are in memory.

## Settings

| Variable | Default | Meaning |
|:--|:--|:--|
| `PORT` | `8787` (image: `8080`) | server port |
| `HOST` | `127.0.0.1` (image: `0.0.0.0`) | listen address |
| `WEB_DIST` | `web/dist` | built UI folder |
| `GC_MAX_SESSIONS` | `60` | concurrent sessions, then `503` |
| `GC_SESSION_TTL_MIN` | `30` | idle session lifetime (minutes) |
| `GC_MAX_SPEED` | `600` | highest simulation speed |
| `GC_MAX_VALIDATORS` | `200` | consensus pool limit |
| `GC_MAX_EXPERIMENT_BLOCKS` | `50` | blocks per experiment |
| `GC_CORS_ORIGIN` | off | allow one other origin |
| `GC_ENGINE` (Vite) | `http://127.0.0.1:8787` | development proxy target |

## Deploy

**Vercel (browser mode).** Only static files are served. Rust is not installed on Vercel; the built package in `web/src/wasm` is committed, so **rebuild and commit it after changing Rust code**.

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked   # must match crates/gc-wasm
./scripts/build-wasm.sh

cd web
vercel link --yes --project greenconsensus   # once
vercel deploy                                # preview
vercel deploy --prod                         # production
```

Writing to Fuji additionally needs a secret key on Vercel: see [Fuji anchoring](fuji.md).

**Railway (server mode).**

```bash
railway login
railway init -n greenconsensus
railway add -s greenconsensus -v GC_MAX_SESSIONS=40
railway up -s greenconsensus --detach
railway domain -s greenconsensus
```

**Server mode, open points:** no authentication (a session id is a capability token), no per-IP limit on new sessions, in-memory state in a single process, and about 60 KB/s of outgoing traffic per device. It does not fit serverless platforms.

## Tests

```bash
cargo test --workspace --release      # gc-core 36 · gc-api 11 · gc-server 6
cd web && npm run test:traffic        # traffic model, without a browser
cd web && npm run test:life           # harbour and tractor logic, without a browser
cd web && npm run test:parity         # committed wasm engine = native engine (same homes, same city)
cd web && npx tsc -b --noEmit         # types
cd contracts && npm test              # contract and Vercel function on a local chain (npm install in web/ and contracts/ first)
```

Browser tests were run with Playwright scripts that are not part of the repository, so there is no automated UI test suite.

## Figures and media

```bash
python3 docs/figures/make_figures.py          # SVG charts, light and dark
python3 docs/figures/make_stl.py --readme     # 3D model, and the block in the README
```

The charts of measured values hold numbers copied from a run of the engine; update `MEASURED` and `SHARING` in `make_figures.py` after re-running. The animations in `docs/media/` and the screenshots in `docs/img/` were recorded from the app's own renderer in a headless browser.
