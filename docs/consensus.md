# Consensus experiment

[← README](../README.md) · [Simulation](simulation.md) · **Consensus** · [Architecture](architecture.md) · [Running](running.md) · [Limitations](limitations.md)

> **Research question.** Can an energy-aware, adaptive PoS-BFT mechanism use less energy than standard PoS-BFT while keeping security and performance?

**Answer today: yes in this test setup, but not for the reason the question gives.** Messages, CPU time and CPU package energy (RAPL, −52.8%) all fall against classic PBFT. The saving comes from the adaptive committee size; the energy-aware leader rule adds almost nothing. The app's *Research summary* page recomputes this answer from the latest run; in a browser, where RAPL cannot be read, it quotes the recorded run below.

## Two methods

| | **PBFT reference** | **GreenConsensus** |
|:--|:--|:--|
| Who approves | all N validators | a stake-weighted random committee of **k** |
| Messages per block | grows with N² | grows with k², plus (N − k) certificate messages |
| Safety condition | malicious < N/3 (deterministic) | probability of ≥ ⌈k/3⌉ attackers in the committee ≤ target (**computed**) |
| Leader | from the block hash | the honest member whose home has the most solar surplus |

```mermaid
sequenceDiagram
  participant L as Leader
  participant C as Committee (k)
  participant R as Rest of the pool (N-k)
  Note over L,C: the committee is drawn from the block hash
  L->>C: pre-prepare (k-1 messages)
  C->>C: prepare (all to all, about k²)
  C->>C: commit (all to all, about k²)
  C->>R: approval certificate (N-k messages)
  Note over R: in the PBFT reference k = N and there is no certificate
```

**Security weight comes only from stake.** Energy never decides who is trusted; it only affects task scheduling (who leads) among members that already satisfy the security condition.

## Committee size is computed, not chosen

With m malicious validators out of N and a uniform draw of k, the probability of at least ⌈k/3⌉ attackers is an exact hypergeometric sum. k is the smallest size that meets the target. Default: N = 100, m = 20, target ≤ 1e-6 → **k = 61**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/messages-per-block-dark.svg">
  <img src="img/messages-per-block.svg" width="100%" alt="Messages per block against the number of validators">
</picture>

| N | attackers (20%) | k | PBFT messages | committee messages | difference |
|--:|--:|--:|--:|--:|--:|
| 20 | 4 | 13 | 627 | 283 | −55% |
| 50 | 10 | 31 | 3,969 | 1,549 | −61% |
| **100** | **20** | **61** | **15,939** | **5,979** | **−62%** |
| 200 | 40 | 97 | 63,879 | 15,175 | −76% |

<sub>Model values. At the scale of 10 homes committee sampling is meaningless, so the experiment uses 100 simulated validators.</sub>

## Protocol

```mermaid
flowchart LR
  P["same validator pool<br/>same Ed25519 keys<br/>same synthetic workload<br/>50 transactions per block"] --> C1["pair 1 (2 blocks)<br/>PBFT → committee"]
  C1 --> C2["pair 2<br/>committee → PBFT"]
  C2 --> C3["... order alternates"]
  C3 --> S["paired reductions<br/>95% confidence interval"]
```

- Real **Ed25519** signatures are made and verified; CPU time and the RAPL energy counter are read per group of blocks.
- The order alternates so that warm-up, frequency changes and background load hit both methods equally.
- If RAPL cannot be read, energy stays **empty**. Nothing is estimated in its place.
- The live chain in the UI uses SHA-256 only, to stay cheap; signed measurement happens in the experiment.

To enable energy measurement on Linux (resets on reboot):

```bash
sudo chmod a+r /sys/class/powercap/intel-rapl:0/energy_uj
```

## Results

Native engine, one AMD Ryzen 5 5500U laptop, 20 blocks, 4 December 2026:

| Per block | PBFT | Committee | Linear BFT |
|:--|--:|--:|--:|
| Messages | 15,939 | 5,979 | 633 |
| CPU time, committee work only | 439 ms | 165 ms (−62.4 ± 1.5%) | — |
| CPU time, certificate checks included | 439 ms | 209 ms (−52.4 ± 1.3%) | 572 ms (+30%) |
| Mean latency (simulated network) | 210 ms | 262 ms | 423 ms |
| p95 latency | 215 ms | 287 ms | 460 ms |
| Blocks finalised | 100% | 100% | 100% |
| Energy (RAPL) | see below | see below | not measured |

<sub>An earlier cloud run (30 November, 20 blocks) gave the same committee-only CPU reduction, −62.7%, with different absolute times.</sub>

### Energy (RAPL), 6 December 2026

Same laptop (AMD Ryzen 5 5500U, governor `performance`, on mains power), native engine, started at 03:00 with nothing else running. Three runs of 200 blocks each (100 paired groups per run), with 60 s of idle power measured before and after.

| Per block | PBFT | Committee | Reduction |
|:--|--:|--:|--:|
| CPU package energy, idle included | 4.71 J | 2.22 J | **−52.8 ± 0.3%** (paired, 95% CI) |
| Same, idle power (2.3 W) subtracted | 3.71 J | 1.75 J | −52.8% |
| CPU time, committee work only | 426 ms | 158 ms | −62.8 ± 0.4% |
| CPU time, certificate checks included | 426 ms | 201 ms | −52.8 ± 0.3% |
| Blocks finalised | 100% | 100% | |
| Mean latency (simulated network) | 209 ms | 260 ms | +51 ms |

- The three runs gave −52.7%, −52.8% and −52.8%. Runs and the idle readings are kept outside the repository.
- The energy saving equals the CPU saving **with** certificate checks, as it should: the energy window covers all the work of a block, certificate checks included.
- Scope: the CPU package only. Network, memory and the rest of the machine are not measured. On AMD processors the RAPL counter comes from the processor's own power model, not from a separate meter.
- One machine and a simulated network: this is not a distributed deployment.

## How fair is the reference?

PBFT grows with N², so **any** small committee beats it. Two corrections make the comparison fairer ([`linear.rs`](../crates/gc-core/src/linear.rs), same paired groups, real Ed25519):

1. **Certificate checks.** The N − k nodes outside the committee must verify the approval certificate. Ed25519 signatures cannot be aggregated, so this is real work: it moves the CPU saving from −62% to −52%.
2. **Linear, leader-centred BFT (HotStuff style).** About 10× fewer messages than the committee. With Ed25519 every replica checks a quorum of signatures, so it used about 30% *more* CPU than PBFT, with higher latency from three voting phases.

With aggregate signatures (BLS) each replica would check one signature. No BLS library is used here, so this is a **model only**: if one aggregate check costs 10× / 20× / 30× an Ed25519 check, the linear protocol's verification work is −60% / −20% / +19% relative to the committee. Only a real measurement can settle it.

**Honest conclusion:** the committee's advantage is against classic PBFT. Committee sampling and linear protocols can be combined, but that was not measured.

## The security trade-off

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/security-tradeoff-dark.svg">
  <img src="img/security-tradeoff.svg" width="100%" alt="Probability that the committee is captured against the real number of attackers">
</picture>

| Real attackers out of 100 | 20 | 21 | 25 | 30 | 33 | 34 |
|:--|--:|--:|--:|--:|--:|--:|
| Committee captured (k = 61) | **0** | 6.0e−6 | 5.1e−3 | 0.16 | 0.44 | 0.54 |
| PBFT safe? | yes | yes | yes | yes | yes | **no** |

### Security sweep

[`security.rs`](../crates/gc-core/src/security.rs), shown on the Consensus page:

- **Wrong assumption.** Sizing for 10 / 20 / 25 / 30% attackers needs k = 28 / 61 / 76 / 91. A safer assumption means a smaller saving.
- **Scale.** With 20% attackers, N = 25 / 100 / 400 gives k = 16 / 61 / 139. Savings grow with the network.
- **Attacker behaviour.** Invalid signatures and double votes make honest nodes do wasted verification (+51% for double voting).
- **Formula check.** 100,000 sampled committees agree with the hypergeometric formula in six settings (|z| < 3).
- **Unequal stake matters most.** An attacker who captures a few very large validators (Zipf stake, 2 nodes ≈ 29% of stake) takes the committee with about 54% probability at k = 61; about k = 77 would be needed.

**The leader rule is an attack surface.** It picks the leader from public surplus numbers. An attacker who overstates them is chosen first, forcing about 12 view changes per block (≈ 2.9 s of extra delay) against about 0.25 with a random order. Signed meter readings, or a random pick among the best candidates, would be needed.

Not modelled: adaptive attackers who corrupt nodes after selection, network partitions, timeout tuning.

## Does "energy-aware" leadership help?

The reduction above comes from committee size. To isolate the energy-aware part, both leader rules run on the same committees, with real solar surplus from a simulated day ([`surplus.rs`](../crates/gc-core/src/surplus.rs)), 480 committees.

| | Energy-aware leader | Random leader |
|:--|--:|--:|
| Leader on a home with surplus, daytime blocks | **100%** | 44% |
| Leader's share of a block's CPU work | ≈ 0.02% | ≈ 0.02% |

**Finding: it does not reduce total energy in this design.** It can only move the leader's own work, which is negligible. It would need a design where the leader carries much more of the load, such as a linear protocol, or blocks scheduled into sunny hours. Neither has been measured.

## Does the saving matter at all?

[`scale.rs`](../crates/gc-core/src/scale.rs) scales measured CPU time to other sizes. The power draw is an **assumption** (2 W or 10 W per busy core, 2 W idle per device); network and memory energy are excluded. Only the first row is the demo; the others are formulas.

| Setting | PBFT per day | Committee per day | Energy managed per day |
|:--|--:|--:|--:|
| N = 100, 15 min blocks (this demo) | 0.02–0.12 Wh | 0.01–0.06 Wh | 800 kWh |
| N = 1,000, 15 min blocks | 2.5–12.6 Wh | 0.24–1.2 Wh | 8,000 kWh |
| N = 1,000, 10 s blocks | 226–1,132 Wh | 21–107 Wh | 8,000 kWh |
| N = 10,000, 1 s blocks | 227–1,134 kWh | 2.2–10.9 kWh | 80 MWh |

**At demo scale consensus uses about 0.03–0.16 millionths of the energy being managed**, far below what the devices draw while idle. The saving only becomes visible with very large pools and fast blocks. In this project consensus is a **research component**; the product's value is energy management and an auditable record.

## The ledger

Every **15 simulated minutes** a block is sealed with that interval's transfers and the committee result.

```mermaid
flowchart LR
  B0["block h-1<br/>hash(h-1)"] --> B1["block h<br/>prev = hash(h-1)<br/>transfers"]
  B1 --> B2["block h+1<br/>prev = hash(h)"]
  B1 -.- F["hash(h) = SHA-256(height, time, prev, transfers)"]
```

Changing one transfer breaks that block's hash and every later link; the verify endpoint recomputes the chain and reports the first bad block. This is a single-node hash chain, not a public blockchain.

While the site is open, block hashes are also written to a small contract on Avalanche's **Fuji testnet**, so you can check from outside that a record has not changed. Only hashes are sent, and the experiment above does not run on Fuji. See [Fuji anchoring](fuji.md).

![Ledger page: all 54 opening blocks marked as recorded on Fuji](img/console-ledger.jpg)

<sub>The ledger page of the live site, paused at start: all 54 opening blocks are marked ✓ Fuji.</sub>
