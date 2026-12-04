# Architecture

[← README](../README.md) · [Simulation](simulation.md) · [Consensus](consensus.md) · **Architecture** · [Running](running.md) · [Limitations](limitations.md)

## Overview

```mermaid
flowchart LR
  subgraph Browser["Browser · web/ · Vite + React 19 + TypeScript"]
    UI["Phone app + operator console<br/>Three.js 3D scenes"]
  end
  subgraph Api["crates/gc-api · shared API layer"]
    Ops["ops.rs · engine.rs<br/>snapshot.rs · report.rs (PDF)"]
  end
  subgraph Core["crates/gc-core · pure computation, no I/O"]
    Sim["sim · city · weather"]
    Cons["consensus · linear · security · scale"]
    Led["ledger"]
    Src["sources: claims, factors, references"]
  end
  Server["crates/gc-server<br/>axum · SSE · sessions"]
  Wasm["crates/gc-wasm<br/>wasm-bindgen"]
  UI -- "server mode" --> Server --> Ops
  UI -- "browser mode" --> Wasm --> Ops
  Ops --> Core
```

`gc-core` performs no I/O (the optional RAPL reader aside). The simulation is generated from a seed and can be tested without a network. The interface never computes state itself: Rust is the single source of truth.

One application, two transports. The server and the browser call the same `gc-api::ops` functions, so they behave the same and the tests check both.

| | **Server mode** (Docker, Railway, `dev.sh`) | **Browser mode** (Vercel, the live demo) |
|:--|:--|:--|
| Engine runs | in a Rust process, one simulation per session | in the visitor's page, as WebAssembly |
| Needs from the host | a long-running process, memory, bandwidth | static files only |
| Reloading the page | the session continues | the simulation restarts |
| Experiment | on the server CPU, one at a time | on the visitor's device, in a Web Worker |
| PDF reports | generated on the server | generated in the page |

## Code layout

```text
crates/
  gc-core/    sim · spec · weather · city · consensus · linear · security · scale · surplus
              counterfactual · validation · ledger · rapl · sources
  gc-api/     operations, offline /api router, snapshot, PDF reports (DejaVu fonts)
  gc-wasm/    WebAssembly wrapper around gc-api
  gc-server/  axum routes, 250 ms tick, per-device sessions
web/
  src/phone/    homeowner app
  src/console/  operator console and its pages
  src/three/    3D models, scenes, traffic
  src/engine/   in-browser engine and experiment worker
  src/wasm/     built WebAssembly package (committed)
  src/fuji/     reading and writing block hashes on Fuji
  api/fuji.ts   Vercel function holding the writer key
contracts/    GreenLedger.sol with build, deploy and test scripts
docs/         these pages, figures, media
vendor/       patched printpdf (it did not compile to WebAssembly)
```

## Live data flow (server mode)

```mermaid
sequenceDiagram
  autonumber
  participant UI as React (browser)
  participant API as gc-server
  participant Sim as this device's Sim
  UI->>API: GET /api/stream?sid=… (EventSource)
  API->>Sim: find or create the session
  loop every 250 ms, watched sessions only
    API->>Sim: advance(0.25 s × speed)
    API-->>UI: SSE frame (~55 KB JSON, ~15 KB gzipped)
  end
  UI->>API: POST /api/home/E07/thermostat?sid=…
  API->>Sim: set_thermostat(...)
  Note over UI,Sim: other devices never see this change
```

## API

Every `/api/*` call carries a session id: `?sid=<16–64 chars [A-Za-z0-9_-]>` or the `x-gc-session` header. A missing or invalid id gives `400`; a full server gives `503`.

| Endpoint | Method | Purpose |
|:--|:--|:--|
| `/healthz` | GET | health check, no id needed |
| `/api/session` · `/api/stream` | GET | open a session · live snapshots (SSE) |
| `/api/state` · `/api/history` · `/api/city` | GET | one snapshot · samples and scenarios · city layout |
| `/api/control` | POST | pause, speed, scenario, reset (own session only) |
| `/api/city/control` | POST | plant, farms, grid outage, demand response, smart charging, buildings |
| `/api/home/{id}/device/{dev}` · `/ev` | POST | appliances · car |
| `/api/home/{id}/thermostat` · `/battery` · `/share` | POST | home settings |
| `/api/home/{id}/history` | GET | 24 h samples and events of one home |
| `/api/consensus/risk` · `/config` | GET · POST | risk curve · N, attacker share, target |
| `/api/consensus/experiment` | GET · POST | experiment status and result · start |
| `/api/security` | GET | security sweep |
| `/api/analysis/sharing` · `/validation` · `/scale` | GET | counterfactual · PVGIS check · scale analysis |
| `/api/project` | GET | question, answer, claims, limits, references |
| `/api/ledger` · `/api/ledger/verify` | GET | latest 200 blocks · chain verification |
| `/api/report/{gunluk\|konsensus\|ev-E07\|ozet}.pdf` | GET | PDF: daily · consensus · one home · summary |

## Sessions: one simulation per device

An earlier version had a single shared simulation, so one visitor could pause or break it for everyone. Now each device has its own.

- **Identity.** A random 128-bit id kept in `localStorage`. It is a capability token, not authentication.
- **Only watched sessions advance.** Without an open stream a session freezes and uses no CPU. Tabs hidden for 20 s close their stream.
- **Limits.** At most `GC_MAX_SESSIONS` (60); idle sessions are dropped after 30 minutes. A watched session is never evicted.
- **Isolation.** A crash in one session removes only that session. One experiment runs at a time per server.

Measured on the development laptop (each device = one session with a 4 Hz stream at 60×, load client on the same machine, single run):

| Devices | CPU of one core, plain | gzip (fastest) | Memory | Outgoing traffic |
|--:|--:|--:|--:|:--|
| 10 | 4.5% | — | 20 MB | ≈ 2.2 MB/s plain |
| 40 | 17.2% | 22.3% | 49 MB | 8.8 MB/s plain → 2.3 MB/s gzip |
| 90 | 39.6% | 48.6% | 96 MB | 19.8 MB/s plain → ≈ 5.3 MB/s gzip |

Bandwidth is the bottleneck, not CPU. Gzip totals are calculated from the measured frame size.

## Browser mode (WebAssembly)

```mermaid
flowchart LR
  subgraph Page["One browser page"]
    UI["React UI<br/>apiFetch('/api/…')"]
    Eng["WasmEngine<br/>offline /api router"]
    Wk["Web Worker<br/>experiment"]
    UI --> Eng --> UI
    Eng -.-> Wk -.-> Eng
  end
  CDN["Static host<br/>HTML · JS · .wasm (≈ 2 MB gzipped)"] --> Page
```

Measured on the development laptop: engine start about 130 ms, tick plus snapshot about 2 ms, PDF about 40 ms. The experiment is 3–4× slower than native and is labelled as measured in the browser; RAPL cannot be read from a browser. Relative reductions are comparable across devices, absolute milliseconds are not.

## Phone layout

At 820 px or narrower (or touch with a low screen) a separate shell replaces the fixed 1800×980 desktop stage: one column, a Homeowner ⇄ Operator switch, a scrolling chip menu. `?m=1` and `?m=0` force either layout.

- Touch devices get cheaper 3D: 2048² shadows, no ambient occlusion, pixel ratio ≤ 1.5.
- Without WebGL the app still works: 3D is replaced by a placeholder, and numbers, controls and the 2D diagram remain (`?3d=0` forces this).
- Checked with touch emulation in Chromium, **not** on a physical phone.

## Design decisions

| Decision | Why | Cost |
|:--|:--|:--|
| The product is energy management; consensus is a measured research part | users see the value; the question stays answerable | consensus is not sold as a product |
| Rust engine | the experiment measures real cryptographic work; deterministic and testable | slower prototyping than Python |
| Vite + React + TypeScript | client-side live dashboard; no server rendering needed | — |
| Three.js without a React wrapper | scenes are updated imperatively every frame | scene code lives outside React |
| SSE with full snapshots | one-way stream, automatic reconnect | bandwidth per client; no delta encoding |
| Split screen | shows both roles on one live simulation | needs a separate phone layout |
| Hash chain, anchored on a test net | the goal is auditability; no tokens, no own network | test nets give no permanence |
| Security weight from stake only | energy can never be traded for security | energy-aware leadership has little effect |
| Committee size derived from a target risk | shows the price in numbers | assumes equal stake and random spread |
| Committee drawn from the block hash | simple and reproducible | not a VRF; adaptive attackers not modelled |
| Energy measured, never assumed | avoids a circular result | stays empty without RAPL access |
| One file for claims and sources | UI, PDF and tests read the same data | editing text means editing Rust |
| Engine in the browser | free static hosting, isolation by default | experiment runs on the visitor's device |
| Operator decision-support positioning | no claim of house-to-house electricity sales | legal sources not fully verified |
