<div align="center">

# GreenConsensus

### Share the sun with your neighbours. Record who got what. Measure what that record costs.

A neighbourhood energy-sharing platform with a verifiable ledger and an honest consensus experiment,<br>
simulated in **Rust**, running **in your browser** through WebAssembly.

[![Live demo](https://img.shields.io/badge/%E2%96%B6%20Live%20demo-greenconsensus.vercel.app-16a34a?style=for-the-badge)](https://greenconsensus.vercel.app)

![Rust](https://img.shields.io/badge/engine-Rust%20%E2%86%92%20WebAssembly-b7410e?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/UI-React%2019%20%2B%20TypeScript-3178c6?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/3D-Three.js-111111?logo=threedotjs&logoColor=white)
![Avalanche](https://img.shields.io/badge/anchors-Avalanche%20Fuji%20testnet-e84142?logo=avalanche&logoColor=white)
![Status](https://img.shields.io/badge/status-simulation%20prototype-d97706)

<img src="docs/media/city-day.webp" width="100%" alt="Animated isometric 3D city over one simulated day: solar fields, a gas power plant, wind turbines, apartment blocks, towers and a neighbourhood of 20 homes, with a harbour, farmland and villages around it. Ships come and go, tractors plough, windows light up at night.">

<sub><b>One simulated day, rendered by the app itself.</b> The 20 sharing homes are at the front right, inside a city of 42 buildings with its own power plants.<br>The harbour, ships, countryside and tractors are scenery: they are not part of the energy model.</sub>

<br>

[**The idea**](#the-idea) &nbsp;·&nbsp; [**Results**](#results) &nbsp;·&nbsp; [**Tour**](#product-tour) &nbsp;·&nbsp; [**How it works**](#how-it-works) &nbsp;·&nbsp; [**3D model**](#spin-it-in-3d) &nbsp;·&nbsp; [**Run it**](#run-it) &nbsp;·&nbsp; [**Docs**](#documentation)

</div>

> [!IMPORTANT]
> **This is a simulation.** No real electricity moves, no real energy savings are claimed, and we did not build a blockchain network of our own.
> What is real: the calculations, the SHA-256 hash chain, the Ed25519 signatures in the experiment, and block hashes written to Avalanche's **test** network.

---

## The idea

A street full of rooftop solar panels wastes an opportunity: at noon one roof has more power than it can use, while the house next door buys from the grid. GreenConsensus simulates a neighbourhood that **shares** that surplus, keeps a **record** of every transfer, and asks what it **costs** to keep that record trustworthy.

| ☀️ Share | 🔗 Record | 📏 Measure |
|:--|:--|:--|
| Each home uses its own solar first, then passes the surplus to neighbours and a community battery. | Every transfer goes into a hash chain that anyone can re-verify. Block hashes are anchored on the Fuji testnet. | The same workload runs under classic PBFT and under a smaller adaptive committee, measured side by side. |

<table>
<tr>
<td width="57%"><img src="docs/media/microgrid.webp" width="100%" alt="Animated close-up of the 20-home neighbourhood with energy flowing along the lines, a transformer, a solar field, a community battery and a wind turbine."></td>
<td width="43%"><img src="docs/media/house.webp" width="100%" alt="Rotating 3D house with rooftop solar, heat pump, wall battery and an electric car charging under a solar carport."></td>
</tr>
<tr>
<td align="center"><sub><b>The neighbourhood.</b> A green ring means a home has surplus; orange means it is drawing power.</sub></td>
<td align="center"><sub><b>One home.</b> Rooftop PV, battery, heat pump and an electric car.</sub></td>
</tr>
</table>

---

## Results

> **Research question.** Can an energy-aware, adaptive PoS-BFT mechanism use less energy than standard PoS-BFT while keeping security and performance?

**Answer today: yes in this test setup, but not for the reason the question gives.** Measured with the CPU energy counter (RAPL), a block costs **52.8% less CPU package energy** than with classic PBFT. The saving comes from the smaller committee, not from the energy-aware part, and several results went against the original idea.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/comparison-dark.svg">
  <img src="docs/img/comparison.svg" width="100%" alt="Bar charts comparing PBFT, the committee and linear BFT on messages, CPU time and latency per block.">
</picture>

| Per block, 100 validators | PBFT (all vote) | GreenConsensus (61 vote) | Linear BFT |
|:--|--:|--:|--:|
| Messages | 15,939 | **5,979** (−62%) | 633 |
| CPU time, certificate checks included | 439 ms | **209 ms** (−52%) | 572 ms (+30%) |
| Mean latency (simulated network) | 210 ms | 262 ms (+52 ms) | 423 ms |
| Blocks finalised | 100% | 100% | 100% |
| **CPU package energy (RAPL)** | 4.71 J | **2.22 J** (−52.8 ± 0.3%) | *not measured* |

<sub>Messages, CPU time and latency: 4 December 2026, native engine, one laptop (20 blocks, 20 Byzantine validators). Energy: 6 December 2026, same laptop, 3 runs × 200 blocks with nothing else running; the three runs gave −52.7% to −52.8% (idle included; with idle power subtracted also −52.8%). Absolute values depend on the machine; running it in the browser is several times slower, and a browser cannot read RAPL.</sub>

### What we learned, including what did not work

| | Finding |
|:--:|:--|
| ✅ | **A smaller committee means less work** than classic PBFT. The saving comes from committee sampling, which is a known idea. |
| ⚠️ | **Security becomes conditional.** The committee is as safe as PBFT only while attackers stay at or below the assumed 20 of 100. |
| ❌ | **"Energy-aware" leader selection saves nothing noticeable.** It puts the leader on a home with solar surplus in 100% of daytime blocks (random: 44%), but the leader does only about 0.02% of the work. |
| ❌ | **A modern linear protocol sends about 10× fewer messages** than the committee, although with Ed25519 signatures it uses more CPU. |
| ✅ | **Energy was measured, and it falls by about half.** RAPL CPU package energy: 4.71 → 2.22 J per block (−52.8%), the same as the CPU saving once certificate checks are counted. It covers the CPU package only: no network, no memory. |
| 🔬 | **At this scale consensus energy is negligible** next to the energy being managed, so consensus is a research component, not the product's selling point. |

<details>
<summary><b>The security trade-off, in one chart</b></summary>
<br>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/security-tradeoff-dark.svg">
  <img src="docs/img/security-tradeoff.svg" width="100%" alt="Probability that the committee is captured rises quickly once real attackers exceed 20, while PBFT stays safe up to 33.">
</picture>
</details>

Full method and tables: [**docs/consensus.md**](docs/consensus.md).

### What sharing actually does

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/sharing-dark.svg">
  <img src="docs/img/sharing.svg" width="100%" alt="Self-sufficiency rises from about 20 percent without sharing to 47 to 92 percent with sharing, depending on the weather scenario.">
</picture>

Sharing cuts grid imports by **34–90%** and lowers the neighbourhood's peak load. It does **not** save energy: generation and consumption are unchanged and line losses go up, so the net CO₂ effect is about zero. Details: [docs/simulation.md](docs/simulation.md#what-does-sharing-add). What a *household* earns under Turkish rules (no sale to neighbours, monthly netting, a kWh used is worth 2.4 to 3.5 times a kWh sold): [docs/household-money.md](docs/household-money.md).

---

## Product tour

One screen, two users, **one live simulation**: the homeowner's phone on the left and the grid operator's console on the right. Switch a device off on the phone and the console changes immediately. *The interface itself is in Turkish.*

<img src="docs/img/console-overview.jpg" width="100%" alt="Split screen: homeowner phone app and operator console with a 3D city overview.">

<table>
<tr>
<td width="50%"><img src="docs/img/console-grid-map.jpg" alt="Live single-line diagram of the grid"></td>
<td width="50%"><img src="docs/img/console-sharing.jpg" alt="Energy sharing page with live allocations and a with/without comparison"></td>
</tr>
<tr>
<td><sub><b>Grid map.</b> A live single-line diagram from 154 kV down to each home. Click a breaker to open a line.</sub></td>
<td><sub><b>Energy sharing.</b> Who is giving to whom right now, and the same day replayed without sharing.</sub></td>
</tr>
<tr>
<td><img src="docs/img/console-consensus.jpg" alt="Consensus laboratory with the validator pool and the comparison table"></td>
<td><img src="docs/img/console-research.jpg" alt="Research summary page with the question and the live answer"></td>
</tr>
<tr>
<td><sub><b>Consensus lab.</b> Pick a committee, run the experiment, compare. Every row says how the number was obtained.</sub></td>
<td><sub><b>Research summary.</b> The question and an answer recomputed from the latest evidence.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/img/console-ledger.jpg" width="100%" alt="Ledger page with 54 blocks, each marked as recorded on Avalanche Fuji"></td>
</tr>
<tr>
<td colspan="2"><sub><b>Ledger.</b> One block every 15 simulated minutes. "✓ Fuji" means the block's hash is stored on the test network, unchanged. Only the hash is sent, never household data.</sub></td>
</tr>
</table>

**Operators** can trip the gas plant, take a solar or wind farm offline, cut the national grid (island mode with load shedding), run demand response and export PDF reports. **Homeowners** set the thermostat, schedule appliances for sunny hours, plan the car and turn sharing on or off.

**First time here?** Press **▶ Jüri turu** (guided tour) in the console's top bar. Six steps, with live numbers: the whole city, the home with the most surplus right now, sharing, the ledger, the consensus lab, and the answer with its limits. The tour only moves the camera and switches pages; the simulation runs on untouched.

<details>
<summary><b>On a real phone-sized screen</b></summary>
<br>
<img src="docs/img/mobile.jpg" width="100%" alt="Mobile layout: homeowner app and operator console on narrow screens.">
</details>

---

## How it works

```mermaid
flowchart LR
  engine["🦀 <b>Rust engine</b><br/>neighbourhood + city simulation<br/>hash-chain ledger<br/>consensus experiment"]
  ui["⚛️ <b>React + Three.js</b><br/>phone app<br/>operator console<br/>PDF reports"]
  fuji[("🔺 <b>Avalanche Fuji</b><br/>testnet contract")]
  engine <-->|"WebAssembly or SSE"| ui
  ui -.->|"block hashes only"| fuji

  classDef rust fill:#fdf0e7,stroke:#b7410e,color:#1f2328
  classDef web fill:#e8f1fc,stroke:#3178c6,color:#1f2328
  classDef chain fill:#fdecec,stroke:#e84142,color:#1f2328
  class engine rust
  class ui web
  class fuji chain
```

The same engine runs two ways: compiled to WebAssembly inside your browser (the live demo), or as a Rust server that streams to the page.

**Where a home's solar power goes**, in this order:

```mermaid
flowchart LR
  a["🏠 Own appliances"] --> b["🚗 Own car"] --> c["🔋 Own battery"] --> d["🏘️ Neighbours<br/>+ shared solar and wind"] --> e["🔋 Community battery"] --> f["⚡ Grid"]
```

**Ground rules**

- **Every claim is labelled** *sourced, computed, measured, model* or *assumption*. One file, [`sources.rs`](crates/gc-core/src/sources.rs), feeds both the interface and the PDF reports.
- **Missing measurements stay empty.** If the energy counter cannot be read, no estimate is written in its place.
- **Seeded simulation.** The homes and their equipment come from a fixed seed, and the weather from fixed scenarios.
- **No house-to-house sales are claimed.** The product is positioned as decision support for a licensed grid operator.

More: [docs/architecture.md](docs/architecture.md).

---

## Spin it in 3D

Drag to rotate, scroll to zoom. This is a simplified model of the neighbourhood: 20 homes (panels where the simulation has them), the transformer, the shared solar field, the community battery and the wind turbine. Also available as [a standalone STL file](docs/3d/microgrid.stl).

<!-- stl:start -->
```stl
solid greenconsensus_microgrid
facet normal 0 0 -1
outer loop
vertex -22 -9.2 0
vertex -22 10.8 0
vertex 23.5 10.8 0
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -22 -9.2 0
vertex 23.5 10.8 0
vertex 23.5 -9.2 0
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -22 -9.2 0.2
vertex 23.5 -9.2 0.2
vertex 23.5 10.8 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -22 -9.2 0.2
vertex 23.5 10.8 0.2
vertex -22 10.8 0.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -22 -9.2 0
vertex 23.5 -9.2 0
vertex 23.5 -9.2 0.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -22 -9.2 0
vertex 23.5 -9.2 0.2
vertex -22 -9.2 0.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 23.5 10.8 0
vertex -22 10.8 0
vertex -22 10.8 0.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 23.5 10.8 0
vertex -22 10.8 0.2
vertex 23.5 10.8 0.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -22 10.8 0
vertex -22 -9.2 0
vertex -22 -9.2 0.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -22 10.8 0
vertex -22 -9.2 0.2
vertex -22 10.8 0.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 23.5 -9.2 0
vertex 23.5 10.8 0
vertex 23.5 10.8 0.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 23.5 -9.2 0
vertex 23.5 10.8 0.2
vertex 23.5 -9.2 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.1 3 0.2
vertex -21.1 5 0.2
vertex -18.9 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.1 3 0.2
vertex -18.9 5 0.2
vertex -18.9 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -21.1 3 1.6
vertex -18.9 3 1.6
vertex -18.9 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -21.1 3 1.6
vertex -18.9 5 1.6
vertex -21.1 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -21.1 3 0.2
vertex -18.9 3 0.2
vertex -18.9 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -21.1 3 0.2
vertex -18.9 3 1.6
vertex -21.1 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -18.9 5 0.2
vertex -21.1 5 0.2
vertex -21.1 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -18.9 5 0.2
vertex -21.1 5 1.6
vertex -18.9 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.1 5 0.2
vertex -21.1 3 0.2
vertex -21.1 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.1 5 0.2
vertex -21.1 3 1.6
vertex -21.1 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.9 3 0.2
vertex -18.9 5 0.2
vertex -18.9 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.9 3 0.2
vertex -18.9 5 1.6
vertex -18.9 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -21.2 2.9 1.6
vertex -18.8 2.9 1.6
vertex -18.8 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -21.2 2.9 1.6
vertex -18.8 4 2.8
vertex -21.2 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -18.8 5.1 1.6
vertex -21.2 5.1 1.6
vertex -21.2 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -18.8 5.1 1.6
vertex -21.2 4 2.8
vertex -18.8 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.2 5.1 1.6
vertex -21.2 2.9 1.6
vertex -21.2 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.8 2.9 1.6
vertex -18.8 5.1 1.6
vertex -18.8 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.2 2.9 1.6
vertex -21.2 5.1 1.6
vertex -18.8 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.2 2.9 1.6
vertex -18.8 5.1 1.6
vertex -18.8 2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -19.5 4.2 1.6
vertex -19.5 4.5 1.6
vertex -19.2 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -19.5 4.2 1.6
vertex -19.2 4.5 1.6
vertex -19.2 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -19.5 4.2 3
vertex -19.2 4.2 3
vertex -19.2 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -19.5 4.2 3
vertex -19.2 4.5 3
vertex -19.5 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -19.5 4.2 1.6
vertex -19.2 4.2 1.6
vertex -19.2 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -19.5 4.2 1.6
vertex -19.2 4.2 3
vertex -19.5 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -19.2 4.5 1.6
vertex -19.5 4.5 1.6
vertex -19.5 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -19.2 4.5 1.6
vertex -19.5 4.5 3
vertex -19.2 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -19.5 4.5 1.6
vertex -19.5 4.2 1.6
vertex -19.5 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -19.5 4.5 1.6
vertex -19.5 4.2 3
vertex -19.5 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -19.2 4.2 1.6
vertex -19.2 4.5 1.6
vertex -19.2 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -19.2 4.2 1.6
vertex -19.2 4.5 3
vertex -19.2 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.8 3 0.2
vertex -17.8 5 0.2
vertex -15.6 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.8 3 0.2
vertex -15.6 5 0.2
vertex -15.6 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -17.8 3 1.6
vertex -15.6 3 1.6
vertex -15.6 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -17.8 3 1.6
vertex -15.6 5 1.6
vertex -17.8 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.8 3 0.2
vertex -15.6 3 0.2
vertex -15.6 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.8 3 0.2
vertex -15.6 3 1.6
vertex -17.8 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.6 5 0.2
vertex -17.8 5 0.2
vertex -17.8 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.6 5 0.2
vertex -17.8 5 1.6
vertex -15.6 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.8 5 0.2
vertex -17.8 3 0.2
vertex -17.8 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.8 5 0.2
vertex -17.8 3 1.6
vertex -17.8 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.6 3 0.2
vertex -15.6 5 0.2
vertex -15.6 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.6 3 0.2
vertex -15.6 5 1.6
vertex -15.6 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.9 2.9 1.6
vertex -15.5 2.9 1.6
vertex -15.5 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.9 2.9 1.6
vertex -15.5 4 2.8
vertex -17.9 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -15.5 5.1 1.6
vertex -17.9 5.1 1.6
vertex -17.9 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -15.5 5.1 1.6
vertex -17.9 4 2.8
vertex -15.5 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.9 5.1 1.6
vertex -17.9 2.9 1.6
vertex -17.9 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.5 2.9 1.6
vertex -15.5 5.1 1.6
vertex -15.5 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.9 2.9 1.6
vertex -17.9 5.1 1.6
vertex -15.5 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.9 2.9 1.6
vertex -15.5 5.1 1.6
vertex -15.5 2.9 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.5 3 2
vertex -15.9 3 2
vertex -15.9 3.9 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.5 3 2
vertex -15.9 3.9 2.9
vertex -17.5 3.9 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -17.5 3 1.9
vertex -17.5 3.9 2.8
vertex -15.9 3.9 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -17.5 3 1.9
vertex -15.9 3.9 2.8
vertex -15.9 3 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.5 3 1.9
vertex -15.9 3 1.9
vertex -15.9 3 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.5 3 1.9
vertex -15.9 3 2
vertex -17.5 3 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 3 1.9
vertex -15.9 3.9 2.8
vertex -15.9 3.9 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 3 1.9
vertex -15.9 3.9 2.9
vertex -15.9 3 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 3.9 2.8
vertex -17.5 3.9 2.8
vertex -17.5 3.9 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 3.9 2.8
vertex -17.5 3.9 2.9
vertex -15.9 3.9 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.5 3.9 2.8
vertex -17.5 3 1.9
vertex -17.5 3 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.5 3.9 2.8
vertex -17.5 3 2
vertex -17.5 3.9 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -16.2 4.2 1.6
vertex -16.2 4.5 1.6
vertex -15.9 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -16.2 4.2 1.6
vertex -15.9 4.5 1.6
vertex -15.9 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -16.2 4.2 3
vertex -15.9 4.2 3
vertex -15.9 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -16.2 4.2 3
vertex -15.9 4.5 3
vertex -16.2 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -16.2 4.2 1.6
vertex -15.9 4.2 1.6
vertex -15.9 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -16.2 4.2 1.6
vertex -15.9 4.2 3
vertex -16.2 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 4.5 1.6
vertex -16.2 4.5 1.6
vertex -16.2 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 4.5 1.6
vertex -16.2 4.5 3
vertex -15.9 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -16.2 4.5 1.6
vertex -16.2 4.2 1.6
vertex -16.2 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -16.2 4.5 1.6
vertex -16.2 4.2 3
vertex -16.2 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 4.2 1.6
vertex -15.9 4.5 1.6
vertex -15.9 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 4.2 1.6
vertex -15.9 4.5 3
vertex -15.9 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.5 3 0.2
vertex -14.5 5 0.2
vertex -12.3 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.5 3 0.2
vertex -12.3 5 0.2
vertex -12.3 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -14.5 3 1.6
vertex -12.3 3 1.6
vertex -12.3 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -14.5 3 1.6
vertex -12.3 5 1.6
vertex -14.5 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.5 3 0.2
vertex -12.3 3 0.2
vertex -12.3 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.5 3 0.2
vertex -12.3 3 1.6
vertex -14.5 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.3 5 0.2
vertex -14.5 5 0.2
vertex -14.5 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.3 5 0.2
vertex -14.5 5 1.6
vertex -12.3 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.5 5 0.2
vertex -14.5 3 0.2
vertex -14.5 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.5 5 0.2
vertex -14.5 3 1.6
vertex -14.5 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.3 3 0.2
vertex -12.3 5 0.2
vertex -12.3 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.3 3 0.2
vertex -12.3 5 1.6
vertex -12.3 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.6 2.9 1.6
vertex -12.2 2.9 1.6
vertex -12.2 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.6 2.9 1.6
vertex -12.2 4 2.8
vertex -14.6 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -12.2 5.1 1.6
vertex -14.6 5.1 1.6
vertex -14.6 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -12.2 5.1 1.6
vertex -14.6 4 2.8
vertex -12.2 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.6 5.1 1.6
vertex -14.6 2.9 1.6
vertex -14.6 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.2 2.9 1.6
vertex -12.2 5.1 1.6
vertex -12.2 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.6 2.9 1.6
vertex -14.6 5.1 1.6
vertex -12.2 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.6 2.9 1.6
vertex -12.2 5.1 1.6
vertex -12.2 2.9 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14 3 2
vertex -12.8 3 2
vertex -12.8 3.9 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14 3 2
vertex -12.8 3.9 2.9
vertex -14 3.9 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -14 3 1.9
vertex -14 3.9 2.8
vertex -12.8 3.9 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -14 3 1.9
vertex -12.8 3.9 2.8
vertex -12.8 3 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14 3 1.9
vertex -12.8 3 1.9
vertex -12.8 3 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14 3 1.9
vertex -12.8 3 2
vertex -14 3 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.8 3 1.9
vertex -12.8 3.9 2.8
vertex -12.8 3.9 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.8 3 1.9
vertex -12.8 3.9 2.9
vertex -12.8 3 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.8 3.9 2.8
vertex -14 3.9 2.8
vertex -14 3.9 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.8 3.9 2.8
vertex -14 3.9 2.9
vertex -12.8 3.9 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14 3.9 2.8
vertex -14 3 1.9
vertex -14 3 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14 3.9 2.8
vertex -14 3 2
vertex -14 3.9 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -12.9 4.2 1.6
vertex -12.9 4.5 1.6
vertex -12.6 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -12.9 4.2 1.6
vertex -12.6 4.5 1.6
vertex -12.6 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -12.9 4.2 3
vertex -12.6 4.2 3
vertex -12.6 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -12.9 4.2 3
vertex -12.6 4.5 3
vertex -12.9 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -12.9 4.2 1.6
vertex -12.6 4.2 1.6
vertex -12.6 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -12.9 4.2 1.6
vertex -12.6 4.2 3
vertex -12.9 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.6 4.5 1.6
vertex -12.9 4.5 1.6
vertex -12.9 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.6 4.5 1.6
vertex -12.9 4.5 3
vertex -12.6 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -12.9 4.5 1.6
vertex -12.9 4.2 1.6
vertex -12.9 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -12.9 4.5 1.6
vertex -12.9 4.2 3
vertex -12.9 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.6 4.2 1.6
vertex -12.6 4.5 1.6
vertex -12.6 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.6 4.2 1.6
vertex -12.6 4.5 3
vertex -12.6 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.2 3 0.2
vertex -11.2 5 0.2
vertex -9 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.2 3 0.2
vertex -9 5 0.2
vertex -9 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -11.2 3 1.6
vertex -9 3 1.6
vertex -9 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -11.2 3 1.6
vertex -9 5 1.6
vertex -11.2 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 3 0.2
vertex -9 3 0.2
vertex -9 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 3 0.2
vertex -9 3 1.6
vertex -11.2 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 5 0.2
vertex -11.2 5 0.2
vertex -11.2 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 5 0.2
vertex -11.2 5 1.6
vertex -9 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 5 0.2
vertex -11.2 3 0.2
vertex -11.2 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 5 0.2
vertex -11.2 3 1.6
vertex -11.2 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 3 0.2
vertex -9 5 0.2
vertex -9 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 3 0.2
vertex -9 5 1.6
vertex -9 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.3 2.9 1.6
vertex -8.9 2.9 1.6
vertex -8.9 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.3 2.9 1.6
vertex -8.9 4 2.8
vertex -11.3 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -8.9 5.1 1.6
vertex -11.3 5.1 1.6
vertex -11.3 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -8.9 5.1 1.6
vertex -11.3 4 2.8
vertex -8.9 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.3 5.1 1.6
vertex -11.3 2.9 1.6
vertex -11.3 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -8.9 2.9 1.6
vertex -8.9 5.1 1.6
vertex -8.9 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.3 2.9 1.6
vertex -11.3 5.1 1.6
vertex -8.9 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.3 2.9 1.6
vertex -8.9 5.1 1.6
vertex -8.9 2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9.6 4.2 1.6
vertex -9.6 4.5 1.6
vertex -9.3 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9.6 4.2 1.6
vertex -9.3 4.5 1.6
vertex -9.3 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9.6 4.2 3
vertex -9.3 4.2 3
vertex -9.3 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9.6 4.2 3
vertex -9.3 4.5 3
vertex -9.6 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9.6 4.2 1.6
vertex -9.3 4.2 1.6
vertex -9.3 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9.6 4.2 1.6
vertex -9.3 4.2 3
vertex -9.6 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9.3 4.5 1.6
vertex -9.6 4.5 1.6
vertex -9.6 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9.3 4.5 1.6
vertex -9.6 4.5 3
vertex -9.3 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9.6 4.5 1.6
vertex -9.6 4.2 1.6
vertex -9.6 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9.6 4.5 1.6
vertex -9.6 4.2 3
vertex -9.6 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9.3 4.2 1.6
vertex -9.3 4.5 1.6
vertex -9.3 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9.3 4.2 1.6
vertex -9.3 4.5 3
vertex -9.3 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -7.9 3 0.2
vertex -7.9 5 0.2
vertex -5.7 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -7.9 3 0.2
vertex -5.7 5 0.2
vertex -5.7 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -7.9 3 1.6
vertex -5.7 3 1.6
vertex -5.7 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -7.9 3 1.6
vertex -5.7 5 1.6
vertex -7.9 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.9 3 0.2
vertex -5.7 3 0.2
vertex -5.7 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.9 3 0.2
vertex -5.7 3 1.6
vertex -7.9 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.7 5 0.2
vertex -7.9 5 0.2
vertex -7.9 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.7 5 0.2
vertex -7.9 5 1.6
vertex -5.7 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.9 5 0.2
vertex -7.9 3 0.2
vertex -7.9 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.9 5 0.2
vertex -7.9 3 1.6
vertex -7.9 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.7 3 0.2
vertex -5.7 5 0.2
vertex -5.7 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.7 3 0.2
vertex -5.7 5 1.6
vertex -5.7 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -8 2.9 1.6
vertex -5.6 2.9 1.6
vertex -5.6 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -8 2.9 1.6
vertex -5.6 4 2.8
vertex -8 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -5.6 5.1 1.6
vertex -8 5.1 1.6
vertex -8 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -5.6 5.1 1.6
vertex -8 4 2.8
vertex -5.6 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -8 5.1 1.6
vertex -8 2.9 1.6
vertex -8 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.6 2.9 1.6
vertex -5.6 5.1 1.6
vertex -5.6 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -8 2.9 1.6
vertex -8 5.1 1.6
vertex -5.6 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -8 2.9 1.6
vertex -5.6 5.1 1.6
vertex -5.6 2.9 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -7.6 3 2
vertex -6 3 2
vertex -6 3.9 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -7.6 3 2
vertex -6 3.9 2.9
vertex -7.6 3.9 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -7.6 3 1.9
vertex -7.6 3.9 2.8
vertex -6 3.9 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -7.6 3 1.9
vertex -6 3.9 2.8
vertex -6 3 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.6 3 1.9
vertex -6 3 1.9
vertex -6 3 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.6 3 1.9
vertex -6 3 2
vertex -7.6 3 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 3 1.9
vertex -6 3.9 2.8
vertex -6 3.9 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 3 1.9
vertex -6 3.9 2.9
vertex -6 3 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 3.9 2.8
vertex -7.6 3.9 2.8
vertex -7.6 3.9 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 3.9 2.8
vertex -7.6 3.9 2.9
vertex -6 3.9 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.6 3.9 2.8
vertex -7.6 3 1.9
vertex -7.6 3 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.6 3.9 2.8
vertex -7.6 3 2
vertex -7.6 3.9 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -6.3 4.2 1.6
vertex -6.3 4.5 1.6
vertex -6 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -6.3 4.2 1.6
vertex -6 4.5 1.6
vertex -6 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -6.3 4.2 3
vertex -6 4.2 3
vertex -6 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -6.3 4.2 3
vertex -6 4.5 3
vertex -6.3 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -6.3 4.2 1.6
vertex -6 4.2 1.6
vertex -6 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -6.3 4.2 1.6
vertex -6 4.2 3
vertex -6.3 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 4.5 1.6
vertex -6.3 4.5 1.6
vertex -6.3 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 4.5 1.6
vertex -6.3 4.5 3
vertex -6 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -6.3 4.5 1.6
vertex -6.3 4.2 1.6
vertex -6.3 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -6.3 4.5 1.6
vertex -6.3 4.2 3
vertex -6.3 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 4.2 1.6
vertex -6 4.5 1.6
vertex -6 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 4.2 1.6
vertex -6 4.5 3
vertex -6 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -5.7 3.7 0.3
vertex -5.7 4.3 0.3
vertex -5.5 4.3 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -5.7 3.7 0.3
vertex -5.5 4.3 0.3
vertex -5.5 3.7 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -5.7 3.7 1.1
vertex -5.5 3.7 1.1
vertex -5.5 4.3 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -5.7 3.7 1.1
vertex -5.5 4.3 1.1
vertex -5.7 4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -5.7 3.7 0.3
vertex -5.5 3.7 0.3
vertex -5.5 3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -5.7 3.7 0.3
vertex -5.5 3.7 1.1
vertex -5.7 3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.5 4.3 0.3
vertex -5.7 4.3 0.3
vertex -5.7 4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.5 4.3 0.3
vertex -5.7 4.3 1.1
vertex -5.5 4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -5.7 4.3 0.3
vertex -5.7 3.7 0.3
vertex -5.7 3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -5.7 4.3 0.3
vertex -5.7 3.7 1.1
vertex -5.7 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.5 3.7 0.3
vertex -5.5 4.3 0.3
vertex -5.5 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.5 3.7 0.3
vertex -5.5 4.3 1.1
vertex -5.5 3.7 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.6 3 0.2
vertex -4.6 5 0.2
vertex -2.4 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.6 3 0.2
vertex -2.4 5 0.2
vertex -2.4 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -4.6 3 1.6
vertex -2.4 3 1.6
vertex -2.4 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -4.6 3 1.6
vertex -2.4 5 1.6
vertex -4.6 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.6 3 0.2
vertex -2.4 3 0.2
vertex -2.4 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.6 3 0.2
vertex -2.4 3 1.6
vertex -4.6 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.4 5 0.2
vertex -4.6 5 0.2
vertex -4.6 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.4 5 0.2
vertex -4.6 5 1.6
vertex -2.4 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.6 5 0.2
vertex -4.6 3 0.2
vertex -4.6 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.6 5 0.2
vertex -4.6 3 1.6
vertex -4.6 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.4 3 0.2
vertex -2.4 5 0.2
vertex -2.4 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.4 3 0.2
vertex -2.4 5 1.6
vertex -2.4 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.7 2.9 1.6
vertex -2.3 2.9 1.6
vertex -2.3 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.7 2.9 1.6
vertex -2.3 4 2.8
vertex -4.7 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -2.3 5.1 1.6
vertex -4.7 5.1 1.6
vertex -4.7 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -2.3 5.1 1.6
vertex -4.7 4 2.8
vertex -2.3 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.7 5.1 1.6
vertex -4.7 2.9 1.6
vertex -4.7 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.3 2.9 1.6
vertex -2.3 5.1 1.6
vertex -2.3 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.7 2.9 1.6
vertex -4.7 5.1 1.6
vertex -2.3 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.7 2.9 1.6
vertex -2.3 5.1 1.6
vertex -2.3 2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -3 4.2 1.6
vertex -3 4.5 1.6
vertex -2.7 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -3 4.2 1.6
vertex -2.7 4.5 1.6
vertex -2.7 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -3 4.2 3
vertex -2.7 4.2 3
vertex -2.7 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -3 4.2 3
vertex -2.7 4.5 3
vertex -3 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -3 4.2 1.6
vertex -2.7 4.2 1.6
vertex -2.7 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -3 4.2 1.6
vertex -2.7 4.2 3
vertex -3 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 4.5 1.6
vertex -3 4.5 1.6
vertex -3 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 4.5 1.6
vertex -3 4.5 3
vertex -2.7 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -3 4.5 1.6
vertex -3 4.2 1.6
vertex -3 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -3 4.5 1.6
vertex -3 4.2 3
vertex -3 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 4.2 1.6
vertex -2.7 4.5 1.6
vertex -2.7 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 4.2 1.6
vertex -2.7 4.5 3
vertex -2.7 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.3 3 0.2
vertex -1.3 5 0.2
vertex 0.9 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.3 3 0.2
vertex 0.9 5 0.2
vertex 0.9 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -1.3 3 1.6
vertex 0.9 3 1.6
vertex 0.9 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -1.3 3 1.6
vertex 0.9 5 1.6
vertex -1.3 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.3 3 0.2
vertex 0.9 3 0.2
vertex 0.9 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.3 3 0.2
vertex 0.9 3 1.6
vertex -1.3 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.9 5 0.2
vertex -1.3 5 0.2
vertex -1.3 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.9 5 0.2
vertex -1.3 5 1.6
vertex 0.9 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.3 5 0.2
vertex -1.3 3 0.2
vertex -1.3 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.3 5 0.2
vertex -1.3 3 1.6
vertex -1.3 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.9 3 0.2
vertex 0.9 5 0.2
vertex 0.9 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.9 3 0.2
vertex 0.9 5 1.6
vertex 0.9 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.4 2.9 1.6
vertex 1 2.9 1.6
vertex 1 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.4 2.9 1.6
vertex 1 4 2.8
vertex -1.4 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 1 5.1 1.6
vertex -1.4 5.1 1.6
vertex -1.4 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 1 5.1 1.6
vertex -1.4 4 2.8
vertex 1 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.4 5.1 1.6
vertex -1.4 2.9 1.6
vertex -1.4 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 1 2.9 1.6
vertex 1 5.1 1.6
vertex 1 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.4 2.9 1.6
vertex -1.4 5.1 1.6
vertex 1 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.4 2.9 1.6
vertex 1 5.1 1.6
vertex 1 2.9 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.2 3 2
vertex 0.8 3 2
vertex 0.8 3.9 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.2 3 2
vertex 0.8 3.9 2.9
vertex -1.2 3.9 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -1.2 3 1.9
vertex -1.2 3.9 2.8
vertex 0.8 3.9 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -1.2 3 1.9
vertex 0.8 3.9 2.8
vertex 0.8 3 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.2 3 1.9
vertex 0.8 3 1.9
vertex 0.8 3 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.2 3 1.9
vertex 0.8 3 2
vertex -1.2 3 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.8 3 1.9
vertex 0.8 3.9 2.8
vertex 0.8 3.9 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.8 3 1.9
vertex 0.8 3.9 2.9
vertex 0.8 3 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.8 3.9 2.8
vertex -1.2 3.9 2.8
vertex -1.2 3.9 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.8 3.9 2.8
vertex -1.2 3.9 2.9
vertex 0.8 3.9 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.2 3.9 2.8
vertex -1.2 3 1.9
vertex -1.2 3 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.2 3.9 2.8
vertex -1.2 3 2
vertex -1.2 3.9 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.3 4.2 1.6
vertex 0.3 4.5 1.6
vertex 0.6 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.3 4.2 1.6
vertex 0.6 4.5 1.6
vertex 0.6 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.3 4.2 3
vertex 0.6 4.2 3
vertex 0.6 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.3 4.2 3
vertex 0.6 4.5 3
vertex 0.3 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.3 4.2 1.6
vertex 0.6 4.2 1.6
vertex 0.6 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.3 4.2 1.6
vertex 0.6 4.2 3
vertex 0.3 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 4.5 1.6
vertex 0.3 4.5 1.6
vertex 0.3 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 4.5 1.6
vertex 0.3 4.5 3
vertex 0.6 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.3 4.5 1.6
vertex 0.3 4.2 1.6
vertex 0.3 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.3 4.5 1.6
vertex 0.3 4.2 3
vertex 0.3 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 4.2 1.6
vertex 0.6 4.5 1.6
vertex 0.6 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 4.2 1.6
vertex 0.6 4.5 3
vertex 0.6 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.9 3.7 0.3
vertex 0.9 4.3 0.3
vertex 1.1 4.3 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.9 3.7 0.3
vertex 1.1 4.3 0.3
vertex 1.1 3.7 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.9 3.7 1.1
vertex 1.1 3.7 1.1
vertex 1.1 4.3 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.9 3.7 1.1
vertex 1.1 4.3 1.1
vertex 0.9 4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.9 3.7 0.3
vertex 1.1 3.7 0.3
vertex 1.1 3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.9 3.7 0.3
vertex 1.1 3.7 1.1
vertex 0.9 3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 1.1 4.3 0.3
vertex 0.9 4.3 0.3
vertex 0.9 4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 1.1 4.3 0.3
vertex 0.9 4.3 1.1
vertex 1.1 4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.9 4.3 0.3
vertex 0.9 3.7 0.3
vertex 0.9 3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.9 4.3 0.3
vertex 0.9 3.7 1.1
vertex 0.9 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 1.1 3.7 0.3
vertex 1.1 4.3 0.3
vertex 1.1 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 1.1 3.7 0.3
vertex 1.1 4.3 1.1
vertex 1.1 3.7 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 2 3 0.2
vertex 2 5 0.2
vertex 4.2 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 2 3 0.2
vertex 4.2 5 0.2
vertex 4.2 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 2 3 1.6
vertex 4.2 3 1.6
vertex 4.2 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 2 3 1.6
vertex 4.2 5 1.6
vertex 2 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 3 0.2
vertex 4.2 3 0.2
vertex 4.2 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 3 0.2
vertex 4.2 3 1.6
vertex 2 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 5 0.2
vertex 2 5 0.2
vertex 2 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 5 0.2
vertex 2 5 1.6
vertex 4.2 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 5 0.2
vertex 2 3 0.2
vertex 2 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 5 0.2
vertex 2 3 1.6
vertex 2 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 3 0.2
vertex 4.2 5 0.2
vertex 4.2 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 3 0.2
vertex 4.2 5 1.6
vertex 4.2 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 1.9 2.9 1.6
vertex 4.3 2.9 1.6
vertex 4.3 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 1.9 2.9 1.6
vertex 4.3 4 2.8
vertex 1.9 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 4.3 5.1 1.6
vertex 1.9 5.1 1.6
vertex 1.9 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 4.3 5.1 1.6
vertex 1.9 4 2.8
vertex 4.3 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 1.9 5.1 1.6
vertex 1.9 2.9 1.6
vertex 1.9 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.3 2.9 1.6
vertex 4.3 5.1 1.6
vertex 4.3 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 1.9 2.9 1.6
vertex 1.9 5.1 1.6
vertex 4.3 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 1.9 2.9 1.6
vertex 4.3 5.1 1.6
vertex 4.3 2.9 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 2.4 3 2
vertex 3.8 3 2
vertex 3.8 3.9 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 2.4 3 2
vertex 3.8 3.9 2.9
vertex 2.4 3.9 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 2.4 3 1.9
vertex 2.4 3.9 2.8
vertex 3.8 3.9 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 2.4 3 1.9
vertex 3.8 3.9 2.8
vertex 3.8 3 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2.4 3 1.9
vertex 3.8 3 1.9
vertex 3.8 3 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2.4 3 1.9
vertex 3.8 3 2
vertex 2.4 3 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.8 3 1.9
vertex 3.8 3.9 2.8
vertex 3.8 3.9 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.8 3 1.9
vertex 3.8 3.9 2.9
vertex 3.8 3 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.8 3.9 2.8
vertex 2.4 3.9 2.8
vertex 2.4 3.9 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.8 3.9 2.8
vertex 2.4 3.9 2.9
vertex 3.8 3.9 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2.4 3.9 2.8
vertex 2.4 3 1.9
vertex 2.4 3 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2.4 3.9 2.8
vertex 2.4 3 2
vertex 2.4 3.9 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 3.6 4.2 1.6
vertex 3.6 4.5 1.6
vertex 3.9 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 3.6 4.2 1.6
vertex 3.9 4.5 1.6
vertex 3.9 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 3.6 4.2 3
vertex 3.9 4.2 3
vertex 3.9 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 3.6 4.2 3
vertex 3.9 4.5 3
vertex 3.6 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 3.6 4.2 1.6
vertex 3.9 4.2 1.6
vertex 3.9 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 3.6 4.2 1.6
vertex 3.9 4.2 3
vertex 3.6 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.9 4.5 1.6
vertex 3.6 4.5 1.6
vertex 3.6 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.9 4.5 1.6
vertex 3.6 4.5 3
vertex 3.9 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 3.6 4.5 1.6
vertex 3.6 4.2 1.6
vertex 3.6 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 3.6 4.5 1.6
vertex 3.6 4.2 3
vertex 3.6 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.9 4.2 1.6
vertex 3.9 4.5 1.6
vertex 3.9 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.9 4.2 1.6
vertex 3.9 4.5 3
vertex 3.9 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 4.2 3.7 0.3
vertex 4.2 4.3 0.3
vertex 4.4 4.3 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 4.2 3.7 0.3
vertex 4.4 4.3 0.3
vertex 4.4 3.7 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 4.2 3.7 1.1
vertex 4.4 3.7 1.1
vertex 4.4 4.3 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 4.2 3.7 1.1
vertex 4.4 4.3 1.1
vertex 4.2 4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 4.2 3.7 0.3
vertex 4.4 3.7 0.3
vertex 4.4 3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 4.2 3.7 0.3
vertex 4.4 3.7 1.1
vertex 4.2 3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.4 4.3 0.3
vertex 4.2 4.3 0.3
vertex 4.2 4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.4 4.3 0.3
vertex 4.2 4.3 1.1
vertex 4.4 4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 4.2 4.3 0.3
vertex 4.2 3.7 0.3
vertex 4.2 3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 4.2 4.3 0.3
vertex 4.2 3.7 1.1
vertex 4.2 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.4 3.7 0.3
vertex 4.4 4.3 0.3
vertex 4.4 4.3 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.4 3.7 0.3
vertex 4.4 4.3 1.1
vertex 4.4 3.7 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.3 3 0.2
vertex 5.3 5 0.2
vertex 7.5 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.3 3 0.2
vertex 7.5 5 0.2
vertex 7.5 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 5.3 3 1.6
vertex 7.5 3 1.6
vertex 7.5 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 5.3 3 1.6
vertex 7.5 5 1.6
vertex 5.3 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.3 3 0.2
vertex 7.5 3 0.2
vertex 7.5 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.3 3 0.2
vertex 7.5 3 1.6
vertex 5.3 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.5 5 0.2
vertex 5.3 5 0.2
vertex 5.3 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.5 5 0.2
vertex 5.3 5 1.6
vertex 7.5 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.3 5 0.2
vertex 5.3 3 0.2
vertex 5.3 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.3 5 0.2
vertex 5.3 3 1.6
vertex 5.3 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.5 3 0.2
vertex 7.5 5 0.2
vertex 7.5 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.5 3 0.2
vertex 7.5 5 1.6
vertex 7.5 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.2 2.9 1.6
vertex 7.6 2.9 1.6
vertex 7.6 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.2 2.9 1.6
vertex 7.6 4 2.8
vertex 5.2 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 7.6 5.1 1.6
vertex 5.2 5.1 1.6
vertex 5.2 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 7.6 5.1 1.6
vertex 5.2 4 2.8
vertex 7.6 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.2 5.1 1.6
vertex 5.2 2.9 1.6
vertex 5.2 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.6 2.9 1.6
vertex 7.6 5.1 1.6
vertex 7.6 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.2 2.9 1.6
vertex 5.2 5.1 1.6
vertex 7.6 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.2 2.9 1.6
vertex 7.6 5.1 1.6
vertex 7.6 2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 6.9 4.2 1.6
vertex 6.9 4.5 1.6
vertex 7.2 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 6.9 4.2 1.6
vertex 7.2 4.5 1.6
vertex 7.2 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 6.9 4.2 3
vertex 7.2 4.2 3
vertex 7.2 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 6.9 4.2 3
vertex 7.2 4.5 3
vertex 6.9 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 6.9 4.2 1.6
vertex 7.2 4.2 1.6
vertex 7.2 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 6.9 4.2 1.6
vertex 7.2 4.2 3
vertex 6.9 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 4.5 1.6
vertex 6.9 4.5 1.6
vertex 6.9 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 4.5 1.6
vertex 6.9 4.5 3
vertex 7.2 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 6.9 4.5 1.6
vertex 6.9 4.2 1.6
vertex 6.9 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 6.9 4.5 1.6
vertex 6.9 4.2 3
vertex 6.9 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 4.2 1.6
vertex 7.2 4.5 1.6
vertex 7.2 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 4.2 1.6
vertex 7.2 4.5 3
vertex 7.2 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.6 3 0.2
vertex 8.6 5 0.2
vertex 10.8 5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.6 3 0.2
vertex 10.8 5 0.2
vertex 10.8 3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 8.6 3 1.6
vertex 10.8 3 1.6
vertex 10.8 5 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 8.6 3 1.6
vertex 10.8 5 1.6
vertex 8.6 5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 3 0.2
vertex 10.8 3 0.2
vertex 10.8 3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 3 0.2
vertex 10.8 3 1.6
vertex 8.6 3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 5 0.2
vertex 8.6 5 0.2
vertex 8.6 5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 5 0.2
vertex 8.6 5 1.6
vertex 10.8 5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 5 0.2
vertex 8.6 3 0.2
vertex 8.6 3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 5 0.2
vertex 8.6 3 1.6
vertex 8.6 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 3 0.2
vertex 10.8 5 0.2
vertex 10.8 5 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 3 0.2
vertex 10.8 5 1.6
vertex 10.8 3 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.5 2.9 1.6
vertex 10.9 2.9 1.6
vertex 10.9 4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.5 2.9 1.6
vertex 10.9 4 2.8
vertex 8.5 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 10.9 5.1 1.6
vertex 8.5 5.1 1.6
vertex 8.5 4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 10.9 5.1 1.6
vertex 8.5 4 2.8
vertex 10.9 4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.5 5.1 1.6
vertex 8.5 2.9 1.6
vertex 8.5 4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.9 2.9 1.6
vertex 10.9 5.1 1.6
vertex 10.9 4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.5 2.9 1.6
vertex 8.5 5.1 1.6
vertex 10.9 5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.5 2.9 1.6
vertex 10.9 5.1 1.6
vertex 10.9 2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.2 4.2 1.6
vertex 10.2 4.5 1.6
vertex 10.5 4.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.2 4.2 1.6
vertex 10.5 4.5 1.6
vertex 10.5 4.2 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.2 4.2 3
vertex 10.5 4.2 3
vertex 10.5 4.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.2 4.2 3
vertex 10.5 4.5 3
vertex 10.2 4.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.2 4.2 1.6
vertex 10.5 4.2 1.6
vertex 10.5 4.2 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.2 4.2 1.6
vertex 10.5 4.2 3
vertex 10.2 4.2 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.5 4.5 1.6
vertex 10.2 4.5 1.6
vertex 10.2 4.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.5 4.5 1.6
vertex 10.2 4.5 3
vertex 10.5 4.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.2 4.5 1.6
vertex 10.2 4.2 1.6
vertex 10.2 4.2 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.2 4.5 1.6
vertex 10.2 4.2 3
vertex 10.2 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.5 4.2 1.6
vertex 10.5 4.5 1.6
vertex 10.5 4.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.5 4.2 1.6
vertex 10.5 4.5 3
vertex 10.5 4.2 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.1 -5 0.2
vertex -21.1 -3 0.2
vertex -18.9 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.1 -5 0.2
vertex -18.9 -3 0.2
vertex -18.9 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -21.1 -5 1.6
vertex -18.9 -5 1.6
vertex -18.9 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -21.1 -5 1.6
vertex -18.9 -3 1.6
vertex -21.1 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -21.1 -5 0.2
vertex -18.9 -5 0.2
vertex -18.9 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -21.1 -5 0.2
vertex -18.9 -5 1.6
vertex -21.1 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -18.9 -3 0.2
vertex -21.1 -3 0.2
vertex -21.1 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -18.9 -3 0.2
vertex -21.1 -3 1.6
vertex -18.9 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.1 -3 0.2
vertex -21.1 -5 0.2
vertex -21.1 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.1 -3 0.2
vertex -21.1 -5 1.6
vertex -21.1 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.9 -5 0.2
vertex -18.9 -3 0.2
vertex -18.9 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.9 -5 0.2
vertex -18.9 -3 1.6
vertex -18.9 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -21.2 -5.1 1.6
vertex -18.8 -5.1 1.6
vertex -18.8 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -21.2 -5.1 1.6
vertex -18.8 -4 2.8
vertex -21.2 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -18.8 -2.9 1.6
vertex -21.2 -2.9 1.6
vertex -21.2 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -18.8 -2.9 1.6
vertex -21.2 -4 2.8
vertex -18.8 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -21.2 -2.9 1.6
vertex -21.2 -5.1 1.6
vertex -21.2 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -18.8 -5.1 1.6
vertex -18.8 -2.9 1.6
vertex -18.8 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.2 -5.1 1.6
vertex -21.2 -2.9 1.6
vertex -18.8 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -21.2 -5.1 1.6
vertex -18.8 -2.9 1.6
vertex -18.8 -5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -19.5 -3.8 1.6
vertex -19.5 -3.5 1.6
vertex -19.2 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -19.5 -3.8 1.6
vertex -19.2 -3.5 1.6
vertex -19.2 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -19.5 -3.8 3
vertex -19.2 -3.8 3
vertex -19.2 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -19.5 -3.8 3
vertex -19.2 -3.5 3
vertex -19.5 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -19.5 -3.8 1.6
vertex -19.2 -3.8 1.6
vertex -19.2 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -19.5 -3.8 1.6
vertex -19.2 -3.8 3
vertex -19.5 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -19.2 -3.5 1.6
vertex -19.5 -3.5 1.6
vertex -19.5 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -19.2 -3.5 1.6
vertex -19.5 -3.5 3
vertex -19.2 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -19.5 -3.5 1.6
vertex -19.5 -3.8 1.6
vertex -19.5 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -19.5 -3.5 1.6
vertex -19.5 -3.8 3
vertex -19.5 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -19.2 -3.8 1.6
vertex -19.2 -3.5 1.6
vertex -19.2 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -19.2 -3.8 1.6
vertex -19.2 -3.5 3
vertex -19.2 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.8 -5 0.2
vertex -17.8 -3 0.2
vertex -15.6 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.8 -5 0.2
vertex -15.6 -3 0.2
vertex -15.6 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -17.8 -5 1.6
vertex -15.6 -5 1.6
vertex -15.6 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -17.8 -5 1.6
vertex -15.6 -3 1.6
vertex -17.8 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.8 -5 0.2
vertex -15.6 -5 0.2
vertex -15.6 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.8 -5 0.2
vertex -15.6 -5 1.6
vertex -17.8 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.6 -3 0.2
vertex -17.8 -3 0.2
vertex -17.8 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.6 -3 0.2
vertex -17.8 -3 1.6
vertex -15.6 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.8 -3 0.2
vertex -17.8 -5 0.2
vertex -17.8 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.8 -3 0.2
vertex -17.8 -5 1.6
vertex -17.8 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.6 -5 0.2
vertex -15.6 -3 0.2
vertex -15.6 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.6 -5 0.2
vertex -15.6 -3 1.6
vertex -15.6 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.9 -5.1 1.6
vertex -15.5 -5.1 1.6
vertex -15.5 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.9 -5.1 1.6
vertex -15.5 -4 2.8
vertex -17.9 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -15.5 -2.9 1.6
vertex -17.9 -2.9 1.6
vertex -17.9 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -15.5 -2.9 1.6
vertex -17.9 -4 2.8
vertex -15.5 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.9 -2.9 1.6
vertex -17.9 -5.1 1.6
vertex -17.9 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.5 -5.1 1.6
vertex -15.5 -2.9 1.6
vertex -15.5 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.9 -5.1 1.6
vertex -17.9 -2.9 1.6
vertex -15.5 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -17.9 -5.1 1.6
vertex -15.5 -2.9 1.6
vertex -15.5 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.7 -5 2
vertex -15.7 -5 2
vertex -15.7 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -17.7 -5 2
vertex -15.7 -4.1 2.9
vertex -17.7 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -17.7 -5 1.9
vertex -17.7 -4.1 2.8
vertex -15.7 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -17.7 -5 1.9
vertex -15.7 -4.1 2.8
vertex -15.7 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.7 -5 1.9
vertex -15.7 -5 1.9
vertex -15.7 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -17.7 -5 1.9
vertex -15.7 -5 2
vertex -17.7 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.7 -5 1.9
vertex -15.7 -4.1 2.8
vertex -15.7 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.7 -5 1.9
vertex -15.7 -4.1 2.9
vertex -15.7 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.7 -4.1 2.8
vertex -17.7 -4.1 2.8
vertex -17.7 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.7 -4.1 2.8
vertex -17.7 -4.1 2.9
vertex -15.7 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.7 -4.1 2.8
vertex -17.7 -5 1.9
vertex -17.7 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -17.7 -4.1 2.8
vertex -17.7 -5 2
vertex -17.7 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -16.2 -3.8 1.6
vertex -16.2 -3.5 1.6
vertex -15.9 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -16.2 -3.8 1.6
vertex -15.9 -3.5 1.6
vertex -15.9 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -16.2 -3.8 3
vertex -15.9 -3.8 3
vertex -15.9 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -16.2 -3.8 3
vertex -15.9 -3.5 3
vertex -16.2 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -16.2 -3.8 1.6
vertex -15.9 -3.8 1.6
vertex -15.9 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -16.2 -3.8 1.6
vertex -15.9 -3.8 3
vertex -16.2 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 -3.5 1.6
vertex -16.2 -3.5 1.6
vertex -16.2 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.9 -3.5 1.6
vertex -16.2 -3.5 3
vertex -15.9 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -16.2 -3.5 1.6
vertex -16.2 -3.8 1.6
vertex -16.2 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -16.2 -3.5 1.6
vertex -16.2 -3.8 3
vertex -16.2 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 -3.8 1.6
vertex -15.9 -3.5 1.6
vertex -15.9 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.9 -3.8 1.6
vertex -15.9 -3.5 3
vertex -15.9 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -15.6 -4.3 0.3
vertex -15.6 -3.7 0.3
vertex -15.4 -3.7 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -15.6 -4.3 0.3
vertex -15.4 -3.7 0.3
vertex -15.4 -4.3 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -15.6 -4.3 1.1
vertex -15.4 -4.3 1.1
vertex -15.4 -3.7 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -15.6 -4.3 1.1
vertex -15.4 -3.7 1.1
vertex -15.6 -3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -15.6 -4.3 0.3
vertex -15.4 -4.3 0.3
vertex -15.4 -4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -15.6 -4.3 0.3
vertex -15.4 -4.3 1.1
vertex -15.6 -4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.4 -3.7 0.3
vertex -15.6 -3.7 0.3
vertex -15.6 -3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -15.4 -3.7 0.3
vertex -15.6 -3.7 1.1
vertex -15.4 -3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -15.6 -3.7 0.3
vertex -15.6 -4.3 0.3
vertex -15.6 -4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -15.6 -3.7 0.3
vertex -15.6 -4.3 1.1
vertex -15.6 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.4 -4.3 0.3
vertex -15.4 -3.7 0.3
vertex -15.4 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -15.4 -4.3 0.3
vertex -15.4 -3.7 1.1
vertex -15.4 -4.3 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.5 -5 0.2
vertex -14.5 -3 0.2
vertex -12.3 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.5 -5 0.2
vertex -12.3 -3 0.2
vertex -12.3 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -14.5 -5 1.6
vertex -12.3 -5 1.6
vertex -12.3 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -14.5 -5 1.6
vertex -12.3 -3 1.6
vertex -14.5 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.5 -5 0.2
vertex -12.3 -5 0.2
vertex -12.3 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.5 -5 0.2
vertex -12.3 -5 1.6
vertex -14.5 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.3 -3 0.2
vertex -14.5 -3 0.2
vertex -14.5 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.3 -3 0.2
vertex -14.5 -3 1.6
vertex -12.3 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.5 -3 0.2
vertex -14.5 -5 0.2
vertex -14.5 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.5 -3 0.2
vertex -14.5 -5 1.6
vertex -14.5 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.3 -5 0.2
vertex -12.3 -3 0.2
vertex -12.3 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.3 -5 0.2
vertex -12.3 -3 1.6
vertex -12.3 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.6 -5.1 1.6
vertex -12.2 -5.1 1.6
vertex -12.2 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.6 -5.1 1.6
vertex -12.2 -4 2.8
vertex -14.6 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -12.2 -2.9 1.6
vertex -14.6 -2.9 1.6
vertex -14.6 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -12.2 -2.9 1.6
vertex -14.6 -4 2.8
vertex -12.2 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.6 -2.9 1.6
vertex -14.6 -5.1 1.6
vertex -14.6 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.2 -5.1 1.6
vertex -12.2 -2.9 1.6
vertex -12.2 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.6 -5.1 1.6
vertex -14.6 -2.9 1.6
vertex -12.2 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -14.6 -5.1 1.6
vertex -12.2 -2.9 1.6
vertex -12.2 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.4 -5 2
vertex -12.4 -5 2
vertex -12.4 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -14.4 -5 2
vertex -12.4 -4.1 2.9
vertex -14.4 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -14.4 -5 1.9
vertex -14.4 -4.1 2.8
vertex -12.4 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -14.4 -5 1.9
vertex -12.4 -4.1 2.8
vertex -12.4 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.4 -5 1.9
vertex -12.4 -5 1.9
vertex -12.4 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -14.4 -5 1.9
vertex -12.4 -5 2
vertex -14.4 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.4 -5 1.9
vertex -12.4 -4.1 2.8
vertex -12.4 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.4 -5 1.9
vertex -12.4 -4.1 2.9
vertex -12.4 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.4 -4.1 2.8
vertex -14.4 -4.1 2.8
vertex -14.4 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.4 -4.1 2.8
vertex -14.4 -4.1 2.9
vertex -12.4 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.4 -4.1 2.8
vertex -14.4 -5 1.9
vertex -14.4 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -14.4 -4.1 2.8
vertex -14.4 -5 2
vertex -14.4 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -12.9 -3.8 1.6
vertex -12.9 -3.5 1.6
vertex -12.6 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -12.9 -3.8 1.6
vertex -12.6 -3.5 1.6
vertex -12.6 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -12.9 -3.8 3
vertex -12.6 -3.8 3
vertex -12.6 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -12.9 -3.8 3
vertex -12.6 -3.5 3
vertex -12.9 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -12.9 -3.8 1.6
vertex -12.6 -3.8 1.6
vertex -12.6 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -12.9 -3.8 1.6
vertex -12.6 -3.8 3
vertex -12.9 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.6 -3.5 1.6
vertex -12.9 -3.5 1.6
vertex -12.9 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -12.6 -3.5 1.6
vertex -12.9 -3.5 3
vertex -12.6 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -12.9 -3.5 1.6
vertex -12.9 -3.8 1.6
vertex -12.9 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -12.9 -3.5 1.6
vertex -12.9 -3.8 3
vertex -12.9 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.6 -3.8 1.6
vertex -12.6 -3.5 1.6
vertex -12.6 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -12.6 -3.8 1.6
vertex -12.6 -3.5 3
vertex -12.6 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.2 -5 0.2
vertex -11.2 -3 0.2
vertex -9 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.2 -5 0.2
vertex -9 -3 0.2
vertex -9 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -11.2 -5 1.6
vertex -9 -5 1.6
vertex -9 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -11.2 -5 1.6
vertex -9 -3 1.6
vertex -11.2 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 -5 0.2
vertex -9 -5 0.2
vertex -9 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 -5 0.2
vertex -9 -5 1.6
vertex -11.2 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 -3 0.2
vertex -11.2 -3 0.2
vertex -11.2 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 -3 0.2
vertex -11.2 -3 1.6
vertex -9 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 -3 0.2
vertex -11.2 -5 0.2
vertex -11.2 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 -3 0.2
vertex -11.2 -5 1.6
vertex -11.2 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 -5 0.2
vertex -9 -3 0.2
vertex -9 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 -5 0.2
vertex -9 -3 1.6
vertex -9 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.3 -5.1 1.6
vertex -8.9 -5.1 1.6
vertex -8.9 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.3 -5.1 1.6
vertex -8.9 -4 2.8
vertex -11.3 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -8.9 -2.9 1.6
vertex -11.3 -2.9 1.6
vertex -11.3 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -8.9 -2.9 1.6
vertex -11.3 -4 2.8
vertex -8.9 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.3 -2.9 1.6
vertex -11.3 -5.1 1.6
vertex -11.3 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -8.9 -5.1 1.6
vertex -8.9 -2.9 1.6
vertex -8.9 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.3 -5.1 1.6
vertex -11.3 -2.9 1.6
vertex -8.9 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -11.3 -5.1 1.6
vertex -8.9 -2.9 1.6
vertex -8.9 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.2 -5 2
vertex -9 -5 2
vertex -9 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -11.2 -5 2
vertex -9 -4.1 2.9
vertex -11.2 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -11.2 -5 1.9
vertex -11.2 -4.1 2.8
vertex -9 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -11.2 -5 1.9
vertex -9 -4.1 2.8
vertex -9 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 -5 1.9
vertex -9 -5 1.9
vertex -9 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -11.2 -5 1.9
vertex -9 -5 2
vertex -11.2 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 -5 1.9
vertex -9 -4.1 2.8
vertex -9 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9 -5 1.9
vertex -9 -4.1 2.9
vertex -9 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 -4.1 2.8
vertex -11.2 -4.1 2.8
vertex -11.2 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9 -4.1 2.8
vertex -11.2 -4.1 2.9
vertex -9 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 -4.1 2.8
vertex -11.2 -5 1.9
vertex -11.2 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -11.2 -4.1 2.8
vertex -11.2 -5 2
vertex -11.2 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9.6 -3.8 1.6
vertex -9.6 -3.5 1.6
vertex -9.3 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9.6 -3.8 1.6
vertex -9.3 -3.5 1.6
vertex -9.3 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9.6 -3.8 3
vertex -9.3 -3.8 3
vertex -9.3 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9.6 -3.8 3
vertex -9.3 -3.5 3
vertex -9.6 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9.6 -3.8 1.6
vertex -9.3 -3.8 1.6
vertex -9.3 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9.6 -3.8 1.6
vertex -9.3 -3.8 3
vertex -9.6 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9.3 -3.5 1.6
vertex -9.6 -3.5 1.6
vertex -9.6 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -9.3 -3.5 1.6
vertex -9.6 -3.5 3
vertex -9.3 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9.6 -3.5 1.6
vertex -9.6 -3.8 1.6
vertex -9.6 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9.6 -3.5 1.6
vertex -9.6 -3.8 3
vertex -9.6 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9.3 -3.8 1.6
vertex -9.3 -3.5 1.6
vertex -9.3 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -9.3 -3.8 1.6
vertex -9.3 -3.5 3
vertex -9.3 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9 -4.3 0.3
vertex -9 -3.7 0.3
vertex -8.8 -3.7 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -9 -4.3 0.3
vertex -8.8 -3.7 0.3
vertex -8.8 -4.3 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9 -4.3 1.1
vertex -8.8 -4.3 1.1
vertex -8.8 -3.7 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -9 -4.3 1.1
vertex -8.8 -3.7 1.1
vertex -9 -3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9 -4.3 0.3
vertex -8.8 -4.3 0.3
vertex -8.8 -4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -9 -4.3 0.3
vertex -8.8 -4.3 1.1
vertex -9 -4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -8.8 -3.7 0.3
vertex -9 -3.7 0.3
vertex -9 -3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -8.8 -3.7 0.3
vertex -9 -3.7 1.1
vertex -8.8 -3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9 -3.7 0.3
vertex -9 -4.3 0.3
vertex -9 -4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -9 -3.7 0.3
vertex -9 -4.3 1.1
vertex -9 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -8.8 -4.3 0.3
vertex -8.8 -3.7 0.3
vertex -8.8 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -8.8 -4.3 0.3
vertex -8.8 -3.7 1.1
vertex -8.8 -4.3 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -7.9 -5 0.2
vertex -7.9 -3 0.2
vertex -5.7 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -7.9 -5 0.2
vertex -5.7 -3 0.2
vertex -5.7 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -7.9 -5 1.6
vertex -5.7 -5 1.6
vertex -5.7 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -7.9 -5 1.6
vertex -5.7 -3 1.6
vertex -7.9 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.9 -5 0.2
vertex -5.7 -5 0.2
vertex -5.7 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -7.9 -5 0.2
vertex -5.7 -5 1.6
vertex -7.9 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.7 -3 0.2
vertex -7.9 -3 0.2
vertex -7.9 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -5.7 -3 0.2
vertex -7.9 -3 1.6
vertex -5.7 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.9 -3 0.2
vertex -7.9 -5 0.2
vertex -7.9 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -7.9 -3 0.2
vertex -7.9 -5 1.6
vertex -7.9 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.7 -5 0.2
vertex -5.7 -3 0.2
vertex -5.7 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.7 -5 0.2
vertex -5.7 -3 1.6
vertex -5.7 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -8 -5.1 1.6
vertex -5.6 -5.1 1.6
vertex -5.6 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -8 -5.1 1.6
vertex -5.6 -4 2.8
vertex -8 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -5.6 -2.9 1.6
vertex -8 -2.9 1.6
vertex -8 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -5.6 -2.9 1.6
vertex -8 -4 2.8
vertex -5.6 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -8 -2.9 1.6
vertex -8 -5.1 1.6
vertex -8 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -5.6 -5.1 1.6
vertex -5.6 -2.9 1.6
vertex -5.6 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -8 -5.1 1.6
vertex -8 -2.9 1.6
vertex -5.6 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -8 -5.1 1.6
vertex -5.6 -2.9 1.6
vertex -5.6 -5.1 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -6.3 -3.8 1.6
vertex -6.3 -3.5 1.6
vertex -6 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -6.3 -3.8 1.6
vertex -6 -3.5 1.6
vertex -6 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -6.3 -3.8 3
vertex -6 -3.8 3
vertex -6 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -6.3 -3.8 3
vertex -6 -3.5 3
vertex -6.3 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -6.3 -3.8 1.6
vertex -6 -3.8 1.6
vertex -6 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -6.3 -3.8 1.6
vertex -6 -3.8 3
vertex -6.3 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 -3.5 1.6
vertex -6.3 -3.5 1.6
vertex -6.3 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -6 -3.5 1.6
vertex -6.3 -3.5 3
vertex -6 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -6.3 -3.5 1.6
vertex -6.3 -3.8 1.6
vertex -6.3 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -6.3 -3.5 1.6
vertex -6.3 -3.8 3
vertex -6.3 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 -3.8 1.6
vertex -6 -3.5 1.6
vertex -6 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -6 -3.8 1.6
vertex -6 -3.5 3
vertex -6 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.6 -5 0.2
vertex -4.6 -3 0.2
vertex -2.4 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.6 -5 0.2
vertex -2.4 -3 0.2
vertex -2.4 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -4.6 -5 1.6
vertex -2.4 -5 1.6
vertex -2.4 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -4.6 -5 1.6
vertex -2.4 -3 1.6
vertex -4.6 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.6 -5 0.2
vertex -2.4 -5 0.2
vertex -2.4 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.6 -5 0.2
vertex -2.4 -5 1.6
vertex -4.6 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.4 -3 0.2
vertex -4.6 -3 0.2
vertex -4.6 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.4 -3 0.2
vertex -4.6 -3 1.6
vertex -2.4 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.6 -3 0.2
vertex -4.6 -5 0.2
vertex -4.6 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.6 -3 0.2
vertex -4.6 -5 1.6
vertex -4.6 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.4 -5 0.2
vertex -2.4 -3 0.2
vertex -2.4 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.4 -5 0.2
vertex -2.4 -3 1.6
vertex -2.4 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.7 -5.1 1.6
vertex -2.3 -5.1 1.6
vertex -2.3 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.7 -5.1 1.6
vertex -2.3 -4 2.8
vertex -4.7 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -2.3 -2.9 1.6
vertex -4.7 -2.9 1.6
vertex -4.7 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex -2.3 -2.9 1.6
vertex -4.7 -4 2.8
vertex -2.3 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.7 -2.9 1.6
vertex -4.7 -5.1 1.6
vertex -4.7 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.3 -5.1 1.6
vertex -2.3 -2.9 1.6
vertex -2.3 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.7 -5.1 1.6
vertex -4.7 -2.9 1.6
vertex -2.3 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -4.7 -5.1 1.6
vertex -2.3 -2.9 1.6
vertex -2.3 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.3 -5 2
vertex -2.7 -5 2
vertex -2.7 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -4.3 -5 2
vertex -2.7 -4.1 2.9
vertex -4.3 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -4.3 -5 1.9
vertex -4.3 -4.1 2.8
vertex -2.7 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -4.3 -5 1.9
vertex -2.7 -4.1 2.8
vertex -2.7 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.3 -5 1.9
vertex -2.7 -5 1.9
vertex -2.7 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -4.3 -5 1.9
vertex -2.7 -5 2
vertex -4.3 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 -5 1.9
vertex -2.7 -4.1 2.8
vertex -2.7 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 -5 1.9
vertex -2.7 -4.1 2.9
vertex -2.7 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 -4.1 2.8
vertex -4.3 -4.1 2.8
vertex -4.3 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 -4.1 2.8
vertex -4.3 -4.1 2.9
vertex -2.7 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.3 -4.1 2.8
vertex -4.3 -5 1.9
vertex -4.3 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -4.3 -4.1 2.8
vertex -4.3 -5 2
vertex -4.3 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -3 -3.8 1.6
vertex -3 -3.5 1.6
vertex -2.7 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -3 -3.8 1.6
vertex -2.7 -3.5 1.6
vertex -2.7 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -3 -3.8 3
vertex -2.7 -3.8 3
vertex -2.7 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -3 -3.8 3
vertex -2.7 -3.5 3
vertex -3 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -3 -3.8 1.6
vertex -2.7 -3.8 1.6
vertex -2.7 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -3 -3.8 1.6
vertex -2.7 -3.8 3
vertex -3 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 -3.5 1.6
vertex -3 -3.5 1.6
vertex -3 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex -2.7 -3.5 1.6
vertex -3 -3.5 3
vertex -2.7 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -3 -3.5 1.6
vertex -3 -3.8 1.6
vertex -3 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -3 -3.5 1.6
vertex -3 -3.8 3
vertex -3 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 -3.8 1.6
vertex -2.7 -3.5 1.6
vertex -2.7 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex -2.7 -3.8 1.6
vertex -2.7 -3.5 3
vertex -2.7 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.3 -5 0.2
vertex -1.3 -3 0.2
vertex 0.9 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.3 -5 0.2
vertex 0.9 -3 0.2
vertex 0.9 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -1.3 -5 1.6
vertex 0.9 -5 1.6
vertex 0.9 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -1.3 -5 1.6
vertex 0.9 -3 1.6
vertex -1.3 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.3 -5 0.2
vertex 0.9 -5 0.2
vertex 0.9 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1.3 -5 0.2
vertex 0.9 -5 1.6
vertex -1.3 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.9 -3 0.2
vertex -1.3 -3 0.2
vertex -1.3 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.9 -3 0.2
vertex -1.3 -3 1.6
vertex 0.9 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.3 -3 0.2
vertex -1.3 -5 0.2
vertex -1.3 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.3 -3 0.2
vertex -1.3 -5 1.6
vertex -1.3 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.9 -5 0.2
vertex 0.9 -3 0.2
vertex 0.9 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.9 -5 0.2
vertex 0.9 -3 1.6
vertex 0.9 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.4 -5.1 1.6
vertex 1 -5.1 1.6
vertex 1 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1.4 -5.1 1.6
vertex 1 -4 2.8
vertex -1.4 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 1 -2.9 1.6
vertex -1.4 -2.9 1.6
vertex -1.4 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 1 -2.9 1.6
vertex -1.4 -4 2.8
vertex 1 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1.4 -2.9 1.6
vertex -1.4 -5.1 1.6
vertex -1.4 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 1 -5.1 1.6
vertex 1 -2.9 1.6
vertex 1 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.4 -5.1 1.6
vertex -1.4 -2.9 1.6
vertex 1 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -1.4 -5.1 1.6
vertex 1 -2.9 1.6
vertex 1 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1 -5 2
vertex 0.6 -5 2
vertex 0.6 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex -1 -5 2
vertex 0.6 -4.1 2.9
vertex -1 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -1 -5 1.9
vertex -1 -4.1 2.8
vertex 0.6 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex -1 -5 1.9
vertex 0.6 -4.1 2.8
vertex 0.6 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1 -5 1.9
vertex 0.6 -5 1.9
vertex 0.6 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -1 -5 1.9
vertex 0.6 -5 2
vertex -1 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 -5 1.9
vertex 0.6 -4.1 2.8
vertex 0.6 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 -5 1.9
vertex 0.6 -4.1 2.9
vertex 0.6 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 -4.1 2.8
vertex -1 -4.1 2.8
vertex -1 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 -4.1 2.8
vertex -1 -4.1 2.9
vertex 0.6 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1 -4.1 2.8
vertex -1 -5 1.9
vertex -1 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -1 -4.1 2.8
vertex -1 -5 2
vertex -1 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.3 -3.8 1.6
vertex 0.3 -3.5 1.6
vertex 0.6 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 0.3 -3.8 1.6
vertex 0.6 -3.5 1.6
vertex 0.6 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.3 -3.8 3
vertex 0.6 -3.8 3
vertex 0.6 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0.3 -3.8 3
vertex 0.6 -3.5 3
vertex 0.3 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.3 -3.8 1.6
vertex 0.6 -3.8 1.6
vertex 0.6 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 0.3 -3.8 1.6
vertex 0.6 -3.8 3
vertex 0.3 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 -3.5 1.6
vertex 0.3 -3.5 1.6
vertex 0.3 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 0.6 -3.5 1.6
vertex 0.3 -3.5 3
vertex 0.6 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.3 -3.5 1.6
vertex 0.3 -3.8 1.6
vertex 0.3 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 0.3 -3.5 1.6
vertex 0.3 -3.8 3
vertex 0.3 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 -3.8 1.6
vertex 0.6 -3.5 1.6
vertex 0.6 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 0.6 -3.8 1.6
vertex 0.6 -3.5 3
vertex 0.6 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 2 -5 0.2
vertex 2 -3 0.2
vertex 4.2 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 2 -5 0.2
vertex 4.2 -3 0.2
vertex 4.2 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 2 -5 1.6
vertex 4.2 -5 1.6
vertex 4.2 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 2 -5 1.6
vertex 4.2 -3 1.6
vertex 2 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 -5 0.2
vertex 4.2 -5 0.2
vertex 4.2 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 -5 0.2
vertex 4.2 -5 1.6
vertex 2 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 -3 0.2
vertex 2 -3 0.2
vertex 2 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 -3 0.2
vertex 2 -3 1.6
vertex 4.2 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 -3 0.2
vertex 2 -5 0.2
vertex 2 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 -3 0.2
vertex 2 -5 1.6
vertex 2 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 -5 0.2
vertex 4.2 -3 0.2
vertex 4.2 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 -5 0.2
vertex 4.2 -3 1.6
vertex 4.2 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 1.9 -5.1 1.6
vertex 4.3 -5.1 1.6
vertex 4.3 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 1.9 -5.1 1.6
vertex 4.3 -4 2.8
vertex 1.9 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 4.3 -2.9 1.6
vertex 1.9 -2.9 1.6
vertex 1.9 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 4.3 -2.9 1.6
vertex 1.9 -4 2.8
vertex 4.3 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 1.9 -2.9 1.6
vertex 1.9 -5.1 1.6
vertex 1.9 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.3 -5.1 1.6
vertex 4.3 -2.9 1.6
vertex 4.3 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 1.9 -5.1 1.6
vertex 1.9 -2.9 1.6
vertex 4.3 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 1.9 -5.1 1.6
vertex 4.3 -2.9 1.6
vertex 4.3 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 2 -5 2
vertex 4.2 -5 2
vertex 4.2 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 2 -5 2
vertex 4.2 -4.1 2.9
vertex 2 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 2 -5 1.9
vertex 2 -4.1 2.8
vertex 4.2 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 2 -5 1.9
vertex 4.2 -4.1 2.8
vertex 4.2 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 -5 1.9
vertex 4.2 -5 1.9
vertex 4.2 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 2 -5 1.9
vertex 4.2 -5 2
vertex 2 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 -5 1.9
vertex 4.2 -4.1 2.8
vertex 4.2 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 4.2 -5 1.9
vertex 4.2 -4.1 2.9
vertex 4.2 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 -4.1 2.8
vertex 2 -4.1 2.8
vertex 2 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 4.2 -4.1 2.8
vertex 2 -4.1 2.9
vertex 4.2 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 -4.1 2.8
vertex 2 -5 1.9
vertex 2 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 2 -4.1 2.8
vertex 2 -5 2
vertex 2 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 3.6 -3.8 1.6
vertex 3.6 -3.5 1.6
vertex 3.9 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 3.6 -3.8 1.6
vertex 3.9 -3.5 1.6
vertex 3.9 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 3.6 -3.8 3
vertex 3.9 -3.8 3
vertex 3.9 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 3.6 -3.8 3
vertex 3.9 -3.5 3
vertex 3.6 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 3.6 -3.8 1.6
vertex 3.9 -3.8 1.6
vertex 3.9 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 3.6 -3.8 1.6
vertex 3.9 -3.8 3
vertex 3.6 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.9 -3.5 1.6
vertex 3.6 -3.5 1.6
vertex 3.6 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 3.9 -3.5 1.6
vertex 3.6 -3.5 3
vertex 3.9 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 3.6 -3.5 1.6
vertex 3.6 -3.8 1.6
vertex 3.6 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 3.6 -3.5 1.6
vertex 3.6 -3.8 3
vertex 3.6 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.9 -3.8 1.6
vertex 3.9 -3.5 1.6
vertex 3.9 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 3.9 -3.8 1.6
vertex 3.9 -3.5 3
vertex 3.9 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.3 -5 0.2
vertex 5.3 -3 0.2
vertex 7.5 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.3 -5 0.2
vertex 7.5 -3 0.2
vertex 7.5 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 5.3 -5 1.6
vertex 7.5 -5 1.6
vertex 7.5 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 5.3 -5 1.6
vertex 7.5 -3 1.6
vertex 5.3 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.3 -5 0.2
vertex 7.5 -5 0.2
vertex 7.5 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.3 -5 0.2
vertex 7.5 -5 1.6
vertex 5.3 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.5 -3 0.2
vertex 5.3 -3 0.2
vertex 5.3 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.5 -3 0.2
vertex 5.3 -3 1.6
vertex 7.5 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.3 -3 0.2
vertex 5.3 -5 0.2
vertex 5.3 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.3 -3 0.2
vertex 5.3 -5 1.6
vertex 5.3 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.5 -5 0.2
vertex 7.5 -3 0.2
vertex 7.5 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.5 -5 0.2
vertex 7.5 -3 1.6
vertex 7.5 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.2 -5.1 1.6
vertex 7.6 -5.1 1.6
vertex 7.6 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.2 -5.1 1.6
vertex 7.6 -4 2.8
vertex 5.2 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 7.6 -2.9 1.6
vertex 5.2 -2.9 1.6
vertex 5.2 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 7.6 -2.9 1.6
vertex 5.2 -4 2.8
vertex 7.6 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.2 -2.9 1.6
vertex 5.2 -5.1 1.6
vertex 5.2 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.6 -5.1 1.6
vertex 7.6 -2.9 1.6
vertex 7.6 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.2 -5.1 1.6
vertex 5.2 -2.9 1.6
vertex 7.6 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 5.2 -5.1 1.6
vertex 7.6 -2.9 1.6
vertex 7.6 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.6 -5 2
vertex 7.2 -5 2
vertex 7.2 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 5.6 -5 2
vertex 7.2 -4.1 2.9
vertex 5.6 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 5.6 -5 1.9
vertex 5.6 -4.1 2.8
vertex 7.2 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 5.6 -5 1.9
vertex 7.2 -4.1 2.8
vertex 7.2 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.6 -5 1.9
vertex 7.2 -5 1.9
vertex 7.2 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 5.6 -5 1.9
vertex 7.2 -5 2
vertex 5.6 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 -5 1.9
vertex 7.2 -4.1 2.8
vertex 7.2 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 -5 1.9
vertex 7.2 -4.1 2.9
vertex 7.2 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 -4.1 2.8
vertex 5.6 -4.1 2.8
vertex 5.6 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 -4.1 2.8
vertex 5.6 -4.1 2.9
vertex 7.2 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.6 -4.1 2.8
vertex 5.6 -5 1.9
vertex 5.6 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 5.6 -4.1 2.8
vertex 5.6 -5 2
vertex 5.6 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 6.9 -3.8 1.6
vertex 6.9 -3.5 1.6
vertex 7.2 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 6.9 -3.8 1.6
vertex 7.2 -3.5 1.6
vertex 7.2 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 6.9 -3.8 3
vertex 7.2 -3.8 3
vertex 7.2 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 6.9 -3.8 3
vertex 7.2 -3.5 3
vertex 6.9 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 6.9 -3.8 1.6
vertex 7.2 -3.8 1.6
vertex 7.2 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 6.9 -3.8 1.6
vertex 7.2 -3.8 3
vertex 6.9 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 -3.5 1.6
vertex 6.9 -3.5 1.6
vertex 6.9 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 7.2 -3.5 1.6
vertex 6.9 -3.5 3
vertex 7.2 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 6.9 -3.5 1.6
vertex 6.9 -3.8 1.6
vertex 6.9 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 6.9 -3.5 1.6
vertex 6.9 -3.8 3
vertex 6.9 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 -3.8 1.6
vertex 7.2 -3.5 1.6
vertex 7.2 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 7.2 -3.8 1.6
vertex 7.2 -3.5 3
vertex 7.2 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.6 -5 0.2
vertex 8.6 -3 0.2
vertex 10.8 -3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.6 -5 0.2
vertex 10.8 -3 0.2
vertex 10.8 -5 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 8.6 -5 1.6
vertex 10.8 -5 1.6
vertex 10.8 -3 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 8.6 -5 1.6
vertex 10.8 -3 1.6
vertex 8.6 -3 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 -5 0.2
vertex 10.8 -5 0.2
vertex 10.8 -5 1.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 -5 0.2
vertex 10.8 -5 1.6
vertex 8.6 -5 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 -3 0.2
vertex 8.6 -3 0.2
vertex 8.6 -3 1.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 -3 0.2
vertex 8.6 -3 1.6
vertex 10.8 -3 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 -3 0.2
vertex 8.6 -5 0.2
vertex 8.6 -5 1.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 -3 0.2
vertex 8.6 -5 1.6
vertex 8.6 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 -5 0.2
vertex 10.8 -3 0.2
vertex 10.8 -3 1.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 -5 0.2
vertex 10.8 -3 1.6
vertex 10.8 -5 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.5 -5.1 1.6
vertex 10.9 -5.1 1.6
vertex 10.9 -4 2.8
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.5 -5.1 1.6
vertex 10.9 -4 2.8
vertex 8.5 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 10.9 -2.9 1.6
vertex 8.5 -2.9 1.6
vertex 8.5 -4 2.8
endloop
endfacet
facet normal 0 0.7 0.7
outer loop
vertex 10.9 -2.9 1.6
vertex 8.5 -4 2.8
vertex 10.9 -4 2.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.5 -2.9 1.6
vertex 8.5 -5.1 1.6
vertex 8.5 -4 2.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.9 -5.1 1.6
vertex 10.9 -2.9 1.6
vertex 10.9 -4 2.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.5 -5.1 1.6
vertex 8.5 -2.9 1.6
vertex 10.9 -2.9 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 8.5 -5.1 1.6
vertex 10.9 -2.9 1.6
vertex 10.9 -5.1 1.6
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.6 -5 2
vertex 10.8 -5 2
vertex 10.8 -4.1 2.9
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 8.6 -5 2
vertex 10.8 -4.1 2.9
vertex 8.6 -4.1 2.9
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 8.6 -5 1.9
vertex 8.6 -4.1 2.8
vertex 10.8 -4.1 2.8
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 8.6 -5 1.9
vertex 10.8 -4.1 2.8
vertex 10.8 -5 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 -5 1.9
vertex 10.8 -5 1.9
vertex 10.8 -5 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 8.6 -5 1.9
vertex 10.8 -5 2
vertex 8.6 -5 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 -5 1.9
vertex 10.8 -4.1 2.8
vertex 10.8 -4.1 2.9
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.8 -5 1.9
vertex 10.8 -4.1 2.9
vertex 10.8 -5 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 -4.1 2.8
vertex 8.6 -4.1 2.8
vertex 8.6 -4.1 2.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.8 -4.1 2.8
vertex 8.6 -4.1 2.9
vertex 10.8 -4.1 2.9
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 -4.1 2.8
vertex 8.6 -5 1.9
vertex 8.6 -5 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 8.6 -4.1 2.8
vertex 8.6 -5 2
vertex 8.6 -4.1 2.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.2 -3.8 1.6
vertex 10.2 -3.5 1.6
vertex 10.5 -3.5 1.6
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.2 -3.8 1.6
vertex 10.5 -3.5 1.6
vertex 10.5 -3.8 1.6
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.2 -3.8 3
vertex 10.5 -3.8 3
vertex 10.5 -3.5 3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.2 -3.8 3
vertex 10.5 -3.5 3
vertex 10.2 -3.5 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.2 -3.8 1.6
vertex 10.5 -3.8 1.6
vertex 10.5 -3.8 3
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.2 -3.8 1.6
vertex 10.5 -3.8 3
vertex 10.2 -3.8 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.5 -3.5 1.6
vertex 10.2 -3.5 1.6
vertex 10.2 -3.5 3
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 10.5 -3.5 1.6
vertex 10.2 -3.5 3
vertex 10.5 -3.5 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.2 -3.5 1.6
vertex 10.2 -3.8 1.6
vertex 10.2 -3.8 3
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.2 -3.5 1.6
vertex 10.2 -3.8 3
vertex 10.2 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.5 -3.8 1.6
vertex 10.5 -3.5 1.6
vertex 10.5 -3.5 3
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 10.5 -3.8 1.6
vertex 10.5 -3.5 3
vertex 10.5 -3.8 3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.8 -4.3 0.3
vertex 10.8 -3.7 0.3
vertex 11 -3.7 0.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 10.8 -4.3 0.3
vertex 11 -3.7 0.3
vertex 11 -4.3 0.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.8 -4.3 1.1
vertex 11 -4.3 1.1
vertex 11 -3.7 1.1
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 10.8 -4.3 1.1
vertex 11 -3.7 1.1
vertex 10.8 -3.7 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.8 -4.3 0.3
vertex 11 -4.3 0.3
vertex 11 -4.3 1.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 10.8 -4.3 0.3
vertex 11 -4.3 1.1
vertex 10.8 -4.3 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 11 -3.7 0.3
vertex 10.8 -3.7 0.3
vertex 10.8 -3.7 1.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 11 -3.7 0.3
vertex 10.8 -3.7 1.1
vertex 11 -3.7 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.8 -3.7 0.3
vertex 10.8 -4.3 0.3
vertex 10.8 -4.3 1.1
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 10.8 -3.7 0.3
vertex 10.8 -4.3 1.1
vertex 10.8 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 11 -4.3 0.3
vertex 11 -3.7 0.3
vertex 11 -3.7 1.1
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 11 -4.3 0.3
vertex 11 -3.7 1.1
vertex 11 -4.3 1.1
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -22.3 -0.3 0.2
vertex -22.3 0.3 0.2
vertex 12.7 0.3 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex -22.3 -0.3 0.2
vertex 12.7 0.3 0.2
vertex 12.7 -0.3 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -22.3 -0.3 0.4
vertex 12.7 -0.3 0.4
vertex 12.7 0.3 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex -22.3 -0.3 0.4
vertex 12.7 0.3 0.4
vertex -22.3 0.3 0.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -22.3 -0.3 0.2
vertex 12.7 -0.3 0.2
vertex 12.7 -0.3 0.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex -22.3 -0.3 0.2
vertex 12.7 -0.3 0.4
vertex -22.3 -0.3 0.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 12.7 0.3 0.2
vertex -22.3 0.3 0.2
vertex -22.3 0.3 0.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 12.7 0.3 0.2
vertex -22.3 0.3 0.4
vertex 12.7 0.3 0.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -22.3 0.3 0.2
vertex -22.3 -0.3 0.2
vertex -22.3 -0.3 0.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex -22.3 0.3 0.2
vertex -22.3 -0.3 0.4
vertex -22.3 0.3 0.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 12.7 -0.3 0.2
vertex 12.7 0.3 0.2
vertex 12.7 0.3 0.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 12.7 -0.3 0.2
vertex 12.7 0.3 0.4
vertex 12.7 -0.3 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.2 1.4 0.2
vertex 13.2 2.6 0.2
vertex 14.8 2.6 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.2 1.4 0.2
vertex 14.8 2.6 0.2
vertex 14.8 1.4 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.2 1.4 1.4
vertex 14.8 1.4 1.4
vertex 14.8 2.6 1.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.2 1.4 1.4
vertex 14.8 2.6 1.4
vertex 13.2 2.6 1.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.2 1.4 0.2
vertex 14.8 1.4 0.2
vertex 14.8 1.4 1.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.2 1.4 0.2
vertex 14.8 1.4 1.4
vertex 13.2 1.4 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 2.6 0.2
vertex 13.2 2.6 0.2
vertex 13.2 2.6 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 2.6 0.2
vertex 13.2 2.6 1.4
vertex 14.8 2.6 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.2 2.6 0.2
vertex 13.2 1.4 0.2
vertex 13.2 1.4 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.2 2.6 0.2
vertex 13.2 1.4 1.4
vertex 13.2 2.6 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 1.4 0.2
vertex 14.8 2.6 0.2
vertex 14.8 2.6 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 1.4 0.2
vertex 14.8 2.6 1.4
vertex 14.8 1.4 1.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.4 1.1 0.4
vertex 13.4 1.3 0.4
vertex 13.6 1.3 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.4 1.1 0.4
vertex 13.6 1.3 0.4
vertex 13.6 1.1 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.4 1.1 1.2
vertex 13.6 1.1 1.2
vertex 13.6 1.3 1.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.4 1.1 1.2
vertex 13.6 1.3 1.2
vertex 13.4 1.3 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.4 1.1 0.4
vertex 13.6 1.1 0.4
vertex 13.6 1.1 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.4 1.1 0.4
vertex 13.6 1.1 1.2
vertex 13.4 1.1 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 13.6 1.3 0.4
vertex 13.4 1.3 0.4
vertex 13.4 1.3 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 13.6 1.3 0.4
vertex 13.4 1.3 1.2
vertex 13.6 1.3 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.4 1.3 0.4
vertex 13.4 1.1 0.4
vertex 13.4 1.1 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.4 1.3 0.4
vertex 13.4 1.1 1.2
vertex 13.4 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 13.6 1.1 0.4
vertex 13.6 1.3 0.4
vertex 13.6 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 13.6 1.1 0.4
vertex 13.6 1.3 1.2
vertex 13.6 1.1 1.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.9 1.1 0.4
vertex 13.9 1.3 0.4
vertex 14.1 1.3 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.9 1.1 0.4
vertex 14.1 1.3 0.4
vertex 14.1 1.1 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.9 1.1 1.2
vertex 14.1 1.1 1.2
vertex 14.1 1.3 1.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.9 1.1 1.2
vertex 14.1 1.3 1.2
vertex 13.9 1.3 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.9 1.1 0.4
vertex 14.1 1.1 0.4
vertex 14.1 1.1 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.9 1.1 0.4
vertex 14.1 1.1 1.2
vertex 13.9 1.1 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.1 1.3 0.4
vertex 13.9 1.3 0.4
vertex 13.9 1.3 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.1 1.3 0.4
vertex 13.9 1.3 1.2
vertex 14.1 1.3 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.9 1.3 0.4
vertex 13.9 1.1 0.4
vertex 13.9 1.1 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 13.9 1.3 0.4
vertex 13.9 1.1 1.2
vertex 13.9 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.1 1.1 0.4
vertex 14.1 1.3 0.4
vertex 14.1 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.1 1.1 0.4
vertex 14.1 1.3 1.2
vertex 14.1 1.1 1.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 1.1 0.4
vertex 14.4 1.3 0.4
vertex 14.6 1.3 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 1.1 0.4
vertex 14.6 1.3 0.4
vertex 14.6 1.1 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 1.1 1.2
vertex 14.6 1.1 1.2
vertex 14.6 1.3 1.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 1.1 1.2
vertex 14.6 1.3 1.2
vertex 14.4 1.3 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.4 1.1 0.4
vertex 14.6 1.1 0.4
vertex 14.6 1.1 1.2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.4 1.1 0.4
vertex 14.6 1.1 1.2
vertex 14.4 1.1 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.6 1.3 0.4
vertex 14.4 1.3 0.4
vertex 14.4 1.3 1.2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.6 1.3 0.4
vertex 14.4 1.3 1.2
vertex 14.6 1.3 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.4 1.3 0.4
vertex 14.4 1.1 0.4
vertex 14.4 1.1 1.2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.4 1.3 0.4
vertex 14.4 1.1 1.2
vertex 14.4 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.6 1.1 0.4
vertex 14.6 1.3 0.4
vertex 14.6 1.3 1.2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.6 1.1 0.4
vertex 14.6 1.3 1.2
vertex 14.6 1.1 1.2
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 13.7 2 1.4
vertex 13.6 2.1 1.4
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 13.7 2 1.4
vertex 13.6 2.1 1.9
vertex 13.7 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.7 2 1.9
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.6 2.1 1.4
vertex 13.7 2 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 13.6 2.1 1.4
vertex 13.6 2.1 1.4
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 13.6 2.1 1.4
vertex 13.6 2.1 1.9
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.6 2.1 1.9
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.6 2.1 1.4
vertex 13.6 2.1 1.4
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 13.6 2.1 1.4
vertex 13.5 2 1.4
vertex 13.5 2 1.9
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 13.6 2.1 1.4
vertex 13.5 2 1.9
vertex 13.6 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.6 2.1 1.9
vertex 13.5 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.5 2 1.4
vertex 13.6 2.1 1.4
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 13.5 2 1.4
vertex 13.6 1.9 1.4
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 13.5 2 1.4
vertex 13.6 1.9 1.9
vertex 13.5 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.5 2 1.9
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.6 1.9 1.4
vertex 13.5 2 1.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.6 1.9 1.4
vertex 13.6 1.9 1.4
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 13.6 1.9 1.4
vertex 13.6 1.9 1.9
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.6 1.9 1.9
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.6 1.9 1.4
vertex 13.6 1.9 1.4
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 13.6 1.9 1.4
vertex 13.7 2 1.4
vertex 13.7 2 1.9
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 13.6 1.9 1.4
vertex 13.7 2 1.9
vertex 13.6 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 13.6 2 1.9
vertex 13.6 1.9 1.9
vertex 13.7 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 13.6 2 1.4
vertex 13.7 2 1.4
vertex 13.6 1.9 1.4
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 14.1 2 1.4
vertex 14 2.1 1.4
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 14.1 2 1.4
vertex 14 2.1 1.9
vertex 14.1 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 14.1 2 1.9
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 14 2.1 1.4
vertex 14.1 2 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14 2.1 1.4
vertex 14 2.1 1.4
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14 2.1 1.4
vertex 14 2.1 1.9
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 14 2.1 1.9
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 14 2.1 1.4
vertex 14 2.1 1.4
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 14 2.1 1.4
vertex 13.9 2 1.4
vertex 13.9 2 1.9
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 14 2.1 1.4
vertex 13.9 2 1.9
vertex 14 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 14 2.1 1.9
vertex 13.9 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 13.9 2 1.4
vertex 14 2.1 1.4
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 13.9 2 1.4
vertex 14 1.9 1.4
vertex 14 1.9 1.9
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 13.9 2 1.4
vertex 14 1.9 1.9
vertex 13.9 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 13.9 2 1.9
vertex 14 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 14 1.9 1.4
vertex 13.9 2 1.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14 1.9 1.4
vertex 14 1.9 1.4
vertex 14 1.9 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14 1.9 1.4
vertex 14 1.9 1.9
vertex 14 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 14 1.9 1.9
vertex 14 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 14 1.9 1.4
vertex 14 1.9 1.4
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 14 1.9 1.4
vertex 14.1 2 1.4
vertex 14.1 2 1.9
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 14 1.9 1.4
vertex 14.1 2 1.9
vertex 14 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14 2 1.9
vertex 14 1.9 1.9
vertex 14.1 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14 2 1.4
vertex 14.1 2 1.4
vertex 14 1.9 1.4
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 14.5 2 1.4
vertex 14.4 2.1 1.4
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0.9 0.5 0
outer loop
vertex 14.5 2 1.4
vertex 14.4 2.1 1.9
vertex 14.5 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.5 2 1.9
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.4 2.1 1.4
vertex 14.5 2 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.4 2.1 1.4
vertex 14.4 2.1 1.4
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.4 2.1 1.4
vertex 14.4 2.1 1.9
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.4 2.1 1.9
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.4 2.1 1.4
vertex 14.4 2.1 1.4
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 14.4 2.1 1.4
vertex 14.3 2 1.4
vertex 14.3 2 1.9
endloop
endfacet
facet normal -0.9 0.5 0
outer loop
vertex 14.4 2.1 1.4
vertex 14.3 2 1.9
vertex 14.4 2.1 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.4 2.1 1.9
vertex 14.3 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.3 2 1.4
vertex 14.4 2.1 1.4
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 14.3 2 1.4
vertex 14.4 1.9 1.4
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal -0.9 -0.5 0
outer loop
vertex 14.3 2 1.4
vertex 14.4 1.9 1.9
vertex 14.3 2 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.3 2 1.9
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.4 1.9 1.4
vertex 14.3 2 1.4
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.4 1.9 1.4
vertex 14.4 1.9 1.4
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.4 1.9 1.4
vertex 14.4 1.9 1.9
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.4 1.9 1.9
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.4 1.9 1.4
vertex 14.4 1.9 1.4
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 14.4 1.9 1.4
vertex 14.5 2 1.4
vertex 14.5 2 1.9
endloop
endfacet
facet normal 0.9 -0.5 0
outer loop
vertex 14.4 1.9 1.4
vertex 14.5 2 1.9
vertex 14.4 1.9 1.9
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.4 2 1.9
vertex 14.4 1.9 1.9
vertex 14.5 2 1.9
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.4 2 1.4
vertex 14.5 2 1.4
vertex 14.4 1.9 1.4
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -4.1 0.6
vertex 20.9 -4.1 0.6
vertex 20.9 -3.2 1.4
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -4.1 0.6
vertex 20.9 -3.2 1.4
vertex 14.1 -3.2 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -4.1 0.5
vertex 14.1 -3.2 1.4
vertex 20.9 -3.2 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -4.1 0.5
vertex 20.9 -3.2 1.4
vertex 20.9 -4.1 0.5
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -4.1 0.5
vertex 20.9 -4.1 0.5
vertex 20.9 -4.1 0.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -4.1 0.5
vertex 20.9 -4.1 0.6
vertex 14.1 -4.1 0.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -4.1 0.5
vertex 20.9 -3.2 1.4
vertex 20.9 -3.2 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -4.1 0.5
vertex 20.9 -3.2 1.4
vertex 20.9 -4.1 0.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -3.2 1.4
vertex 14.1 -3.2 1.4
vertex 14.1 -3.2 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -3.2 1.4
vertex 14.1 -3.2 1.4
vertex 20.9 -3.2 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -3.2 1.4
vertex 14.1 -4.1 0.5
vertex 14.1 -4.1 0.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -3.2 1.4
vertex 14.1 -4.1 0.6
vertex 14.1 -3.2 1.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -3.7 0.2
vertex 14.6 -3.5 0.2
vertex 14.8 -3.5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -3.7 0.2
vertex 14.8 -3.5 0.2
vertex 14.8 -3.7 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -3.7 0.7
vertex 14.8 -3.7 0.7
vertex 14.8 -3.5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -3.7 0.7
vertex 14.8 -3.5 0.7
vertex 14.6 -3.5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -3.7 0.2
vertex 14.8 -3.7 0.2
vertex 14.8 -3.7 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -3.7 0.2
vertex 14.8 -3.7 0.7
vertex 14.6 -3.7 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -3.5 0.2
vertex 14.6 -3.5 0.2
vertex 14.6 -3.5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -3.5 0.2
vertex 14.6 -3.5 0.7
vertex 14.8 -3.5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -3.5 0.2
vertex 14.6 -3.7 0.2
vertex 14.6 -3.7 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -3.5 0.2
vertex 14.6 -3.7 0.7
vertex 14.6 -3.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -3.7 0.2
vertex 14.8 -3.5 0.2
vertex 14.8 -3.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -3.7 0.2
vertex 14.8 -3.5 0.7
vertex 14.8 -3.7 0.7
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -3.7 0.2
vertex 20.2 -3.5 0.2
vertex 20.4 -3.5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -3.7 0.2
vertex 20.4 -3.5 0.2
vertex 20.4 -3.7 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -3.7 0.7
vertex 20.4 -3.7 0.7
vertex 20.4 -3.5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -3.7 0.7
vertex 20.4 -3.5 0.7
vertex 20.2 -3.5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -3.7 0.2
vertex 20.4 -3.7 0.2
vertex 20.4 -3.7 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -3.7 0.2
vertex 20.4 -3.7 0.7
vertex 20.2 -3.7 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -3.5 0.2
vertex 20.2 -3.5 0.2
vertex 20.2 -3.5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -3.5 0.2
vertex 20.2 -3.5 0.7
vertex 20.4 -3.5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -3.5 0.2
vertex 20.2 -3.7 0.2
vertex 20.2 -3.7 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -3.5 0.2
vertex 20.2 -3.7 0.7
vertex 20.2 -3.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -3.7 0.2
vertex 20.4 -3.5 0.2
vertex 20.4 -3.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -3.7 0.2
vertex 20.4 -3.5 0.7
vertex 20.4 -3.7 0.7
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -5.6 0.6
vertex 20.9 -5.6 0.6
vertex 20.9 -4.8 1.4
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -5.6 0.6
vertex 20.9 -4.8 1.4
vertex 14.1 -4.8 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -5.6 0.5
vertex 14.1 -4.8 1.4
vertex 20.9 -4.8 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -5.6 0.5
vertex 20.9 -4.8 1.4
vertex 20.9 -5.6 0.5
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -5.6 0.5
vertex 20.9 -5.6 0.5
vertex 20.9 -5.6 0.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -5.6 0.5
vertex 20.9 -5.6 0.6
vertex 14.1 -5.6 0.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -5.6 0.5
vertex 20.9 -4.8 1.4
vertex 20.9 -4.8 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -5.6 0.5
vertex 20.9 -4.8 1.4
vertex 20.9 -5.6 0.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -4.8 1.4
vertex 14.1 -4.8 1.4
vertex 14.1 -4.8 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -4.8 1.4
vertex 14.1 -4.8 1.4
vertex 20.9 -4.8 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -4.8 1.4
vertex 14.1 -5.6 0.5
vertex 14.1 -5.6 0.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -4.8 1.4
vertex 14.1 -5.6 0.6
vertex 14.1 -4.8 1.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -5.2 0.2
vertex 14.6 -5 0.2
vertex 14.8 -5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -5.2 0.2
vertex 14.8 -5 0.2
vertex 14.8 -5.2 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -5.2 0.7
vertex 14.8 -5.2 0.7
vertex 14.8 -5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -5.2 0.7
vertex 14.8 -5 0.7
vertex 14.6 -5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -5.2 0.2
vertex 14.8 -5.2 0.2
vertex 14.8 -5.2 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -5.2 0.2
vertex 14.8 -5.2 0.7
vertex 14.6 -5.2 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -5 0.2
vertex 14.6 -5 0.2
vertex 14.6 -5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -5 0.2
vertex 14.6 -5 0.7
vertex 14.8 -5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -5 0.2
vertex 14.6 -5.2 0.2
vertex 14.6 -5.2 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -5 0.2
vertex 14.6 -5.2 0.7
vertex 14.6 -5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -5.2 0.2
vertex 14.8 -5 0.2
vertex 14.8 -5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -5.2 0.2
vertex 14.8 -5 0.7
vertex 14.8 -5.2 0.7
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -5.2 0.2
vertex 20.2 -5 0.2
vertex 20.4 -5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -5.2 0.2
vertex 20.4 -5 0.2
vertex 20.4 -5.2 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -5.2 0.7
vertex 20.4 -5.2 0.7
vertex 20.4 -5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -5.2 0.7
vertex 20.4 -5 0.7
vertex 20.2 -5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -5.2 0.2
vertex 20.4 -5.2 0.2
vertex 20.4 -5.2 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -5.2 0.2
vertex 20.4 -5.2 0.7
vertex 20.2 -5.2 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -5 0.2
vertex 20.2 -5 0.2
vertex 20.2 -5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -5 0.2
vertex 20.2 -5 0.7
vertex 20.4 -5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -5 0.2
vertex 20.2 -5.2 0.2
vertex 20.2 -5.2 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -5 0.2
vertex 20.2 -5.2 0.7
vertex 20.2 -5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -5.2 0.2
vertex 20.4 -5 0.2
vertex 20.4 -5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -5.2 0.2
vertex 20.4 -5 0.7
vertex 20.4 -5.2 0.7
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -7.1 0.6
vertex 20.9 -7.1 0.6
vertex 20.9 -6.2 1.4
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -7.1 0.6
vertex 20.9 -6.2 1.4
vertex 14.1 -6.2 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -7.1 0.5
vertex 14.1 -6.2 1.4
vertex 20.9 -6.2 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -7.1 0.5
vertex 20.9 -6.2 1.4
vertex 20.9 -7.1 0.5
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -7.1 0.5
vertex 20.9 -7.1 0.5
vertex 20.9 -7.1 0.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -7.1 0.5
vertex 20.9 -7.1 0.6
vertex 14.1 -7.1 0.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -7.1 0.5
vertex 20.9 -6.2 1.4
vertex 20.9 -6.2 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -7.1 0.5
vertex 20.9 -6.2 1.4
vertex 20.9 -7.1 0.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -6.2 1.4
vertex 14.1 -6.2 1.4
vertex 14.1 -6.2 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -6.2 1.4
vertex 14.1 -6.2 1.4
vertex 20.9 -6.2 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -6.2 1.4
vertex 14.1 -7.1 0.5
vertex 14.1 -7.1 0.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -6.2 1.4
vertex 14.1 -7.1 0.6
vertex 14.1 -6.2 1.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -6.7 0.2
vertex 14.6 -6.5 0.2
vertex 14.8 -6.5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -6.7 0.2
vertex 14.8 -6.5 0.2
vertex 14.8 -6.7 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -6.7 0.7
vertex 14.8 -6.7 0.7
vertex 14.8 -6.5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -6.7 0.7
vertex 14.8 -6.5 0.7
vertex 14.6 -6.5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -6.7 0.2
vertex 14.8 -6.7 0.2
vertex 14.8 -6.7 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -6.7 0.2
vertex 14.8 -6.7 0.7
vertex 14.6 -6.7 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -6.5 0.2
vertex 14.6 -6.5 0.2
vertex 14.6 -6.5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -6.5 0.2
vertex 14.6 -6.5 0.7
vertex 14.8 -6.5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -6.5 0.2
vertex 14.6 -6.7 0.2
vertex 14.6 -6.7 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -6.5 0.2
vertex 14.6 -6.7 0.7
vertex 14.6 -6.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -6.7 0.2
vertex 14.8 -6.5 0.2
vertex 14.8 -6.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -6.7 0.2
vertex 14.8 -6.5 0.7
vertex 14.8 -6.7 0.7
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -6.7 0.2
vertex 20.2 -6.5 0.2
vertex 20.4 -6.5 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -6.7 0.2
vertex 20.4 -6.5 0.2
vertex 20.4 -6.7 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -6.7 0.7
vertex 20.4 -6.7 0.7
vertex 20.4 -6.5 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -6.7 0.7
vertex 20.4 -6.5 0.7
vertex 20.2 -6.5 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -6.7 0.2
vertex 20.4 -6.7 0.2
vertex 20.4 -6.7 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -6.7 0.2
vertex 20.4 -6.7 0.7
vertex 20.2 -6.7 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -6.5 0.2
vertex 20.2 -6.5 0.2
vertex 20.2 -6.5 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -6.5 0.2
vertex 20.2 -6.5 0.7
vertex 20.4 -6.5 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -6.5 0.2
vertex 20.2 -6.7 0.2
vertex 20.2 -6.7 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -6.5 0.2
vertex 20.2 -6.7 0.7
vertex 20.2 -6.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -6.7 0.2
vertex 20.4 -6.5 0.2
vertex 20.4 -6.5 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -6.7 0.2
vertex 20.4 -6.5 0.7
vertex 20.4 -6.7 0.7
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -8.6 0.6
vertex 20.9 -8.6 0.6
vertex 20.9 -7.8 1.4
endloop
endfacet
facet normal 0 -0.7 0.7
outer loop
vertex 14.1 -8.6 0.6
vertex 20.9 -7.8 1.4
vertex 14.1 -7.8 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -8.6 0.5
vertex 14.1 -7.8 1.4
vertex 20.9 -7.8 1.4
endloop
endfacet
facet normal 0 0.7 -0.7
outer loop
vertex 14.1 -8.6 0.5
vertex 20.9 -7.8 1.4
vertex 20.9 -8.6 0.5
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -8.6 0.5
vertex 20.9 -8.6 0.5
vertex 20.9 -8.6 0.6
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.1 -8.6 0.5
vertex 20.9 -8.6 0.6
vertex 14.1 -8.6 0.6
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -8.6 0.5
vertex 20.9 -7.8 1.4
vertex 20.9 -7.8 1.4
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.9 -8.6 0.5
vertex 20.9 -7.8 1.4
vertex 20.9 -8.6 0.6
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -7.8 1.4
vertex 14.1 -7.8 1.4
vertex 14.1 -7.8 1.4
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.9 -7.8 1.4
vertex 14.1 -7.8 1.4
vertex 20.9 -7.8 1.4
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -7.8 1.4
vertex 14.1 -8.6 0.5
vertex 14.1 -8.6 0.6
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.1 -7.8 1.4
vertex 14.1 -8.6 0.6
vertex 14.1 -7.8 1.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -8.2 0.2
vertex 14.6 -8 0.2
vertex 14.8 -8 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 14.6 -8.2 0.2
vertex 14.8 -8 0.2
vertex 14.8 -8.2 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -8.2 0.7
vertex 14.8 -8.2 0.7
vertex 14.8 -8 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 14.6 -8.2 0.7
vertex 14.8 -8 0.7
vertex 14.6 -8 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -8.2 0.2
vertex 14.8 -8.2 0.2
vertex 14.8 -8.2 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 14.6 -8.2 0.2
vertex 14.8 -8.2 0.7
vertex 14.6 -8.2 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -8 0.2
vertex 14.6 -8 0.2
vertex 14.6 -8 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 14.8 -8 0.2
vertex 14.6 -8 0.7
vertex 14.8 -8 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -8 0.2
vertex 14.6 -8.2 0.2
vertex 14.6 -8.2 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 14.6 -8 0.2
vertex 14.6 -8.2 0.7
vertex 14.6 -8 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -8.2 0.2
vertex 14.8 -8 0.2
vertex 14.8 -8 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 14.8 -8.2 0.2
vertex 14.8 -8 0.7
vertex 14.8 -8.2 0.7
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -8.2 0.2
vertex 20.2 -8 0.2
vertex 20.4 -8 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.2 -8.2 0.2
vertex 20.4 -8 0.2
vertex 20.4 -8.2 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -8.2 0.7
vertex 20.4 -8.2 0.7
vertex 20.4 -8 0.7
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.2 -8.2 0.7
vertex 20.4 -8 0.7
vertex 20.2 -8 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -8.2 0.2
vertex 20.4 -8.2 0.2
vertex 20.4 -8.2 0.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.2 -8.2 0.2
vertex 20.4 -8.2 0.7
vertex 20.2 -8.2 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -8 0.2
vertex 20.2 -8 0.2
vertex 20.2 -8 0.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20.4 -8 0.2
vertex 20.2 -8 0.7
vertex 20.4 -8 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -8 0.2
vertex 20.2 -8.2 0.2
vertex 20.2 -8.2 0.7
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.2 -8 0.2
vertex 20.2 -8.2 0.7
vertex 20.2 -8 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -8.2 0.2
vertex 20.4 -8 0.2
vertex 20.4 -8 0.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20.4 -8.2 0.2
vertex 20.4 -8 0.7
vertex 20.4 -8.2 0.7
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.9 -0.1 0.2
vertex 19.9 4.1 0.2
vertex 21.6 4.1 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.9 -0.1 0.2
vertex 21.6 4.1 0.2
vertex 21.6 -0.1 0.2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.9 -0.1 2
vertex 21.6 -0.1 2
vertex 21.6 4.1 2
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.9 -0.1 2
vertex 21.6 4.1 2
vertex 19.9 4.1 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.9 -0.1 0.2
vertex 21.6 -0.1 0.2
vertex 21.6 -0.1 2
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.9 -0.1 0.2
vertex 21.6 -0.1 2
vertex 19.9 -0.1 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21.6 4.1 0.2
vertex 19.9 4.1 0.2
vertex 19.9 4.1 2
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21.6 4.1 0.2
vertex 19.9 4.1 2
vertex 21.6 4.1 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.9 4.1 0.2
vertex 19.9 -0.1 0.2
vertex 19.9 -0.1 2
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.9 4.1 0.2
vertex 19.9 -0.1 2
vertex 19.9 4.1 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21.6 -0.1 0.2
vertex 21.6 4.1 0.2
vertex 21.6 4.1 2
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21.6 -0.1 0.2
vertex 21.6 4.1 2
vertex 21.6 -0.1 2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 0.6 0.4
vertex 19.8 1.1 0.4
vertex 20 1.1 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 0.6 0.4
vertex 20 1.1 0.4
vertex 20 0.6 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 0.6 1.8
vertex 20 0.6 1.8
vertex 20 1.1 1.8
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 0.6 1.8
vertex 20 1.1 1.8
vertex 19.8 1.1 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 0.6 0.4
vertex 20 0.6 0.4
vertex 20 0.6 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 0.6 0.4
vertex 20 0.6 1.8
vertex 19.8 0.6 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 1.1 0.4
vertex 19.8 1.1 0.4
vertex 19.8 1.1 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 1.1 0.4
vertex 19.8 1.1 1.8
vertex 20 1.1 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 1.1 0.4
vertex 19.8 0.6 0.4
vertex 19.8 0.6 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 1.1 0.4
vertex 19.8 0.6 1.8
vertex 19.8 1.1 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 0.6 0.4
vertex 20 1.1 0.4
vertex 20 1.1 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 0.6 0.4
vertex 20 1.1 1.8
vertex 20 0.6 1.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 1.8 0.4
vertex 19.8 2.2 0.4
vertex 20 2.2 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 1.8 0.4
vertex 20 2.2 0.4
vertex 20 1.8 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 1.8 1.8
vertex 20 1.8 1.8
vertex 20 2.2 1.8
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 1.8 1.8
vertex 20 2.2 1.8
vertex 19.8 2.2 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 1.8 0.4
vertex 20 1.8 0.4
vertex 20 1.8 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 1.8 0.4
vertex 20 1.8 1.8
vertex 19.8 1.8 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 2.2 0.4
vertex 19.8 2.2 0.4
vertex 19.8 2.2 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 2.2 0.4
vertex 19.8 2.2 1.8
vertex 20 2.2 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 2.2 0.4
vertex 19.8 1.8 0.4
vertex 19.8 1.8 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 2.2 0.4
vertex 19.8 1.8 1.8
vertex 19.8 2.2 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 1.8 0.4
vertex 20 2.2 0.4
vertex 20 2.2 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 1.8 0.4
vertex 20 2.2 1.8
vertex 20 1.8 1.8
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 3 0.4
vertex 19.8 3.5 0.4
vertex 20 3.5 0.4
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 19.8 3 0.4
vertex 20 3.5 0.4
vertex 20 3 0.4
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 3 1.8
vertex 20 3 1.8
vertex 20 3.5 1.8
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 19.8 3 1.8
vertex 20 3.5 1.8
vertex 19.8 3.5 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 3 0.4
vertex 20 3 0.4
vertex 20 3 1.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 19.8 3 0.4
vertex 20 3 1.8
vertex 19.8 3 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 3.5 0.4
vertex 19.8 3.5 0.4
vertex 19.8 3.5 1.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 20 3.5 0.4
vertex 19.8 3.5 1.8
vertex 20 3.5 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 3.5 0.4
vertex 19.8 3 0.4
vertex 19.8 3 1.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 19.8 3.5 0.4
vertex 19.8 3 1.8
vertex 19.8 3.5 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 3 0.4
vertex 20 3.5 0.4
vertex 20 3.5 1.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 20 3 0.4
vertex 20 3.5 1.8
vertex 20 3 1.8
endloop
endfacet
facet normal 0.9 0.4 0
outer loop
vertex 21.3 10 0.2
vertex 21.2 10.2 0.2
vertex 21.1 10.1 8.5
endloop
endfacet
facet normal 0.9 0.4 0
outer loop
vertex 21.3 10 0.2
vertex 21.1 10.1 8.5
vertex 21.1 10 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 21.1 10 8.5
vertex 21.1 10.1 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 21.2 10.2 0.2
vertex 21.3 10 0.2
endloop
endfacet
facet normal 0.4 0.9 0
outer loop
vertex 21.2 10.2 0.2
vertex 21 10.3 0.2
vertex 21 10.1 8.5
endloop
endfacet
facet normal 0.4 0.9 0
outer loop
vertex 21.2 10.2 0.2
vertex 21 10.1 8.5
vertex 21.1 10.1 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 21.1 10.1 8.5
vertex 21 10.1 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 21 10.3 0.2
vertex 21.2 10.2 0.2
endloop
endfacet
facet normal -0.4 0.9 0
outer loop
vertex 21 10.3 0.2
vertex 20.8 10.2 0.2
vertex 20.9 10.1 8.5
endloop
endfacet
facet normal -0.4 0.9 0
outer loop
vertex 21 10.3 0.2
vertex 20.9 10.1 8.5
vertex 21 10.1 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 21 10.1 8.5
vertex 20.9 10.1 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 20.8 10.2 0.2
vertex 21 10.3 0.2
endloop
endfacet
facet normal -0.9 0.4 0
outer loop
vertex 20.8 10.2 0.2
vertex 20.7 10 0.2
vertex 20.9 10 8.5
endloop
endfacet
facet normal -0.9 0.4 0
outer loop
vertex 20.8 10.2 0.2
vertex 20.9 10 8.5
vertex 20.9 10.1 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 20.9 10.1 8.5
vertex 20.9 10 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 20.7 10 0.2
vertex 20.8 10.2 0.2
endloop
endfacet
facet normal -0.9 -0.4 0
outer loop
vertex 20.7 10 0.2
vertex 20.8 9.8 0.2
vertex 20.9 9.9 8.5
endloop
endfacet
facet normal -0.9 -0.4 0
outer loop
vertex 20.7 10 0.2
vertex 20.9 9.9 8.5
vertex 20.9 10 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 20.9 10 8.5
vertex 20.9 9.9 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 20.8 9.8 0.2
vertex 20.7 10 0.2
endloop
endfacet
facet normal -0.4 -0.9 0
outer loop
vertex 20.8 9.8 0.2
vertex 21 9.7 0.2
vertex 21 9.9 8.5
endloop
endfacet
facet normal -0.4 -0.9 0
outer loop
vertex 20.8 9.8 0.2
vertex 21 9.9 8.5
vertex 20.9 9.9 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 20.9 9.9 8.5
vertex 21 9.9 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 21 9.7 0.2
vertex 20.8 9.8 0.2
endloop
endfacet
facet normal 0.4 -0.9 0
outer loop
vertex 21 9.7 0.2
vertex 21.2 9.8 0.2
vertex 21.1 9.9 8.5
endloop
endfacet
facet normal 0.4 -0.9 0
outer loop
vertex 21 9.7 0.2
vertex 21.1 9.9 8.5
vertex 21 9.9 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 21 9.9 8.5
vertex 21.1 9.9 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 21.2 9.8 0.2
vertex 21 9.7 0.2
endloop
endfacet
facet normal 0.9 -0.4 0
outer loop
vertex 21.2 9.8 0.2
vertex 21.3 10 0.2
vertex 21.1 10 8.5
endloop
endfacet
facet normal 0.9 -0.4 0
outer loop
vertex 21.2 9.8 0.2
vertex 21.1 10 8.5
vertex 21.1 9.9 8.5
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 21 10 8.5
vertex 21.1 9.9 8.5
vertex 21.1 10 8.5
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 21 10 0.2
vertex 21.3 10 0.2
vertex 21.2 9.8 0.2
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.8 9.4 8.3
vertex 20.8 10.3 8.3
vertex 21.2 10.3 8.3
endloop
endfacet
facet normal 0 0 -1
outer loop
vertex 20.8 9.4 8.3
vertex 21.2 10.3 8.3
vertex 21.2 9.4 8.3
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.8 9.4 8.8
vertex 21.2 9.4 8.8
vertex 21.2 10.3 8.8
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 20.8 9.4 8.8
vertex 21.2 10.3 8.8
vertex 20.8 10.3 8.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.8 9.4 8.3
vertex 21.2 9.4 8.3
vertex 21.2 9.4 8.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 20.8 9.4 8.3
vertex 21.2 9.4 8.8
vertex 20.8 9.4 8.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21.2 10.3 8.3
vertex 20.8 10.3 8.3
vertex 20.8 10.3 8.8
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21.2 10.3 8.3
vertex 20.8 10.3 8.8
vertex 21.2 10.3 8.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.8 10.3 8.3
vertex 20.8 9.4 8.3
vertex 20.8 9.4 8.8
endloop
endfacet
facet normal -1 0 0
outer loop
vertex 20.8 10.3 8.3
vertex 20.8 9.4 8.8
vertex 20.8 10.3 8.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21.2 9.4 8.3
vertex 21.2 10.3 8.3
vertex 21.2 10.3 8.8
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21.2 9.4 8.3
vertex 21.2 10.3 8.8
vertex 21.2 9.4 8.8
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 21 9.3 8.5
vertex 21 9.3 12.1
vertex 20.7 9.3 9.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21 9.4 8.5
vertex 20.7 9.4 9.7
vertex 21 9.4 12.1
endloop
endfacet
facet normal -1 0 -0.2
outer loop
vertex 21 9.3 8.5
vertex 20.7 9.3 9.7
vertex 20.7 9.4 9.7
endloop
endfacet
facet normal -1 0 -0.2
outer loop
vertex 21 9.3 8.5
vertex 20.7 9.4 9.7
vertex 21 9.4 8.5
endloop
endfacet
facet normal -1 0 0.1
outer loop
vertex 20.7 9.3 9.7
vertex 21 9.3 12.1
vertex 21 9.4 12.1
endloop
endfacet
facet normal -1 0 0.1
outer loop
vertex 20.7 9.3 9.7
vertex 21 9.4 12.1
vertex 20.7 9.4 9.7
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21 9.3 12.1
vertex 21 9.3 8.5
vertex 21 9.4 8.5
endloop
endfacet
facet normal 1 0 0
outer loop
vertex 21 9.3 12.1
vertex 21 9.4 8.5
vertex 21 9.4 12.1
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 21 9.3 8.5
vertex 17.9 9.3 6.7
vertex 20.1 9.3 7.7
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21 9.4 8.5
vertex 20.1 9.4 7.7
vertex 17.9 9.4 6.7
endloop
endfacet
facet normal 0.7 0 -0.7
outer loop
vertex 21 9.3 8.5
vertex 20.1 9.3 7.7
vertex 20.1 9.4 7.7
endloop
endfacet
facet normal 0.7 0 -0.7
outer loop
vertex 21 9.3 8.5
vertex 20.1 9.4 7.7
vertex 21 9.4 8.5
endloop
endfacet
facet normal 0.4 0 -0.9
outer loop
vertex 20.1 9.3 7.7
vertex 17.9 9.3 6.7
vertex 17.9 9.4 6.7
endloop
endfacet
facet normal 0.4 0 -0.9
outer loop
vertex 20.1 9.3 7.7
vertex 17.9 9.4 6.7
vertex 20.1 9.4 7.7
endloop
endfacet
facet normal -0.5 0 0.9
outer loop
vertex 17.9 9.3 6.7
vertex 21 9.3 8.5
vertex 21 9.4 8.5
endloop
endfacet
facet normal -0.5 0 0.9
outer loop
vertex 17.9 9.3 6.7
vertex 21 9.4 8.5
vertex 17.9 9.4 6.7
endloop
endfacet
facet normal 0 -1 0
outer loop
vertex 21 9.3 8.5
vertex 24.1 9.3 6.7
vertex 22.2 9.3 8.1
endloop
endfacet
facet normal 0 1 0
outer loop
vertex 21 9.4 8.5
vertex 22.2 9.4 8.1
vertex 24.1 9.4 6.7
endloop
endfacet
facet normal 0.3 0 1
outer loop
vertex 21 9.3 8.5
vertex 22.2 9.3 8.1
vertex 22.2 9.4 8.1
endloop
endfacet
facet normal 0.3 0 1
outer loop
vertex 21 9.3 8.5
vertex 22.2 9.4 8.1
vertex 21 9.4 8.5
endloop
endfacet
facet normal 0.6 0 0.8
outer loop
vertex 22.2 9.3 8.1
vertex 24.1 9.3 6.7
vertex 24.1 9.4 6.7
endloop
endfacet
facet normal 0.6 0 0.8
outer loop
vertex 22.2 9.3 8.1
vertex 24.1 9.4 6.7
vertex 22.2 9.4 8.1
endloop
endfacet
facet normal -0.5 0 -0.9
outer loop
vertex 24.1 9.3 6.7
vertex 21 9.3 8.5
vertex 21 9.4 8.5
endloop
endfacet
facet normal -0.5 0 -0.9
outer loop
vertex 24.1 9.3 6.7
vertex 21 9.4 8.5
vertex 24.1 9.4 6.7
endloop
endfacet
endsolid greenconsensus_microgrid
```
<!-- stl:end -->

---

## Run it

**Just want to look?** Open the [live demo](https://greenconsensus.vercel.app). Nothing to install, and each visitor gets a private simulation.

**Without Rust** (the compiled WebAssembly engine is committed):

```bash
git clone https://github.com/Anka-1623/greenconsensus && cd greenconsensus/web
npm ci
VITE_ENGINE=wasm npm run dev          # → http://127.0.0.1:5173
```

**With the Rust server** (needs stable Rust and Node.js 22 or newer):

```bash
./scripts/dev.sh                      # → http://127.0.0.1:5173
cargo test --workspace --release      # engine, API and server tests
```

Docker, deployment and settings: [docs/running.md](docs/running.md).

---

## Documentation

| Page | What is inside |
|:--|:--|
| [**Simulation**](docs/simulation.md) | energy allocation, weather models, city and island mode, traffic, check against real data |
| [**Consensus**](docs/consensus.md) | protocol, committee size, security analysis, fair baselines, scale, ledger |
| [**Architecture**](docs/architecture.md) | code layout, data flow, API, sessions, WebAssembly, design decisions |
| [**Running**](docs/running.md) | local setup, environment variables, deployment, tests, figures |
| [**Limitations and sources**](docs/limitations.md) | what this does *not* show, CO₂ factors, references K1–K15 |
| [**Household money**](docs/household-money.md) | what a home earns under Turkish rules: monthly netting, no sale to neighbours, tariff in lira |
| [**Fuji anchoring**](docs/fuji.md) | the testnet contract, wallets, security limits |

---

## Read this before quoting the numbers

- Everything runs on **one machine**; validators are simulated in a single process and network delay is a model.
- **Energy is the CPU package only**, read from the RAPL counter of one AMD laptop (on AMD this counter comes from the processor's own power model). Network and memory energy were not measured.
- Compared with real data for Ankara, simulated **solar output matches well**, but the **wind scenarios are far too windy**, temperatures are 2–4 K too mild. Against six metered homes and the Turkish consumption distribution, the simulated **household load peaks too much in the evening and is too large**.
- Energy-aware validator selection and blockchain microgrid markets **already exist in the literature**. We claim no novelty there.

The full list is in [docs/limitations.md](docs/limitations.md).

## Licence

**All rights reserved.** This repository is public so that the project can be read and evaluated, not so that it can be reused. Without the authors' written permission you may not use, run, copy, modify, host, redistribute or build on any part of it, and you may not use it to train or evaluate machine-learning models. Reading the code and opening the live demo are fine. See [LICENSE](LICENSE). Third-party components (fonts, printpdf, Rust and npm packages, datasets) keep their own licences, listed in [docs/limitations.md](docs/limitations.md#third-party-components).

---

<sub>Built for the <i>Hackat10 Climate Change Hackathon</i>. It is not a product of, affiliated with, or endorsed by the organisers (Enerjisa, EduCat Skills). PDF reports embed DejaVu Sans (<a href="crates/gc-api/assets/DEJAVU-LICENSE.txt">licence</a>); a patched copy of printpdf (MIT) lives in <a href="vendor/printpdf/PATCH.md">vendor/printpdf</a>. All 3D models were made for this project. Copyright © 2026 the GreenConsensus team, all rights reserved (<a href="LICENSE">LICENSE</a>).</sub>
