# Limitations and sources

[← README](../README.md) · [Simulation](simulation.md) · [Consensus](consensus.md) · [Architecture](architecture.md) · [Running](running.md) · **Limitations**

## What this does not show

The numbering matches the limit list in the app (written in Turkish in [`sources.rs`](../crates/gc-core/src/sources.rs)).

| # | Limitation |
|:--|:--|
| L1 | One computer. Validators are simulated in one process and network delay is sampled from a model. Results show the **relative** cost of two methods, not the energy of a real distributed network. |
| L2 | RAPL reads only the CPU package. Network, memory and other parts are outside its scope. |
| L3 | Security depends on an assumption. Beyond it, committee capture risk grows quickly while PBFT holds up to 33%. Equal stake and random spread are assumed. |
| L4 | N = 100 validators are simulated. No real network, no real electricity. Equipment profiles are generated. |
| L5 | CO₂ depends on the region (EU factors). Production-based average, not marginal; life-cycle emissions are not in the totals. |
| L6 | No novelty claim: energy-aware validator selection and blockchain microgrid markets are in the literature (K9, K10). The contribution is measuring the trade-offs side by side on one workload. |
| L7 | Energy-aware leader selection does not reduce total energy in this design. |
| L8 | Security sweep: unequal stake and spoofed energy claims make things worse; adaptive attackers and partitions are not modelled. |
| L9 | The reference is classic n² PBFT. Linear BFT sends far fewer messages; CPU comparison depends on the signature scheme. |
| L10 | Sharing changes grid flows and peaks; it does not save energy. "Avoided CO₂" appears only when imports alone are counted. |
| L11 | Checked against PVGIS: PV matches, wind scenarios do not, temperatures are mild. Household loads checked against six metered homes and the Turkish consumption distribution: the evening peak is too strong, the load and the heat pumps too large. Building loads are unverified. |
| L12 | At this scale consensus energy is negligible next to the energy it manages. |
| L13 | The household lira figures ([household-money.md](household-money.md)) are a model, not a bill: one November day repeated for 30 days, April 2026 tariff from secondary sources, taxes left out, the pool's internal price assumed. Hourly netting (non-residential) is not modelled. |

Also: some references were not read in full (see below), and energy was measured only as **CPU package energy on one laptop** (RAPL, 6 December 2026: −52.8%), not as network or whole-system energy.

## Evidence labels

Every claim in the app and reports carries one:

| Label (as shown in the app) | Meaning |
|:--|:--|
| `kaynaklı` (sourced) | taken from a reference |
| `hesaplandı` (computed) | computed exactly, e.g. hypergeometric risk |
| `ölçüldü` (measured) | measured on this machine |
| `model` | output of a simulation |
| `varsayım` (assumption) | assumed, not proven |

## CO₂ factors

Region: EU-27.

| Source | g CO₂e/kWh | Basis |
|:--|--:|:--|
| Grid electricity | **183.4** | EEA, EU-27, 2024 [K1] |
| Gas combined cycle, direct | **370** (350–490) | IPCC AR5 Annex III median [K2] |
| Cross-check | 367 | 56,100 kg/TJ [K3] ÷ 55% efficiency; a test checks it is within 2% |

The simulated city uses **Ankara** weather and load, so EU factors are a regional adaptation and no Turkish grid factor is used.

## References

Full entries, with what was taken from each and how it was checked, are in [`sources.rs`](../crates/gc-core/src/sources.rs) and on the app's *Research summary* page.

| | Reference | Used for | How it was checked |
|:--|:--|:--|:--|
| K1 | EEA (2026), *GHG emission intensity of electricity generation in Europe* | grid factor | data file downloaded and read |
| K2 | Schlömer et al. (2014), IPCC AR5 WG III, Annex III | gas factor | tables read |
| K3 | IPCC (2006), Guidelines Vol. 2, Table 2.2 | fuel cross-check | table read |
| K4 | Directive (EU) 2024/1711 | energy sharing framework | summary only; EUR-Lex could not be opened |
| K5 | Castro & Liskov (1999), *Practical Byzantine Fault Tolerance* | PBFT reference | full text not read |
| K6 | Gilad et al. (2017), *Algorand* | committee BFT prior work | full text not read |
| K7 | Khan et al. (2018), *RAPL in Action* | CPU energy measurement | citation confirmed by search |
| K8 | CCRI (2022), *The Merge* | energy effect of consensus design | tables read (commissioned report) |
| K9 | Mengelkamp et al. (2018), *Brooklyn Microgrid* | blockchain microgrid market | full text not read |
| K10 | Saleh & Cevik (2025), *Sensors* 25(21) 6622 | energy-aware validator selection | search summary only |
| K11 | PVGIS, EU Joint Research Centre | weather and PV comparison | data fetched with [`fetch_pvgis.py`](../scripts/fetch_pvgis.py) |
| K12 | Open Power System Data (2020), *Household Data* 2020-04-15 (CoSSMic, ISC Konstanz), CC-BY 4.0 | household load comparison (six metered homes) | CSV downloaded with [`fetch_household_load.py`](../scripts/fetch_household_load.py); meter layout checked on the data |
| K13 | EPDK residential consumption limits: 4 000 kWh for 2026 (CNBC-e, 31 Oct 2025), 3 000 kWh for 2027 (Daily Sabah, 30 Oct 2026) | size of the household load against Türkiye | two news pages read; the EPDK board decision itself was not read |
| K14 | *Lisanssız Elektrik Üretim Yönetmeliği*, consolidated text of 19 Oct 2026; EPDK Board Decision 14531 (30 Apr 2026) | monthly netting, surplus price, no sale to neighbours, pooling | articles read in a third-party copy; the Resmî Gazete itself and the decision 14531 text were not read |
| K15 | EPDK electricity tariff table of 4 Apr 2026 (Board Decision 14461), residential single-term | tariff for the household lira figures | table file not opened; energy charges agree across two secondary sources, distribution fee agrees with the EPDK index; export fee only secondary |

## Open work

- [x] Measure energy with RAPL and update the answer (6 December 2026, −52.8% CPU package energy).
- [ ] Decide whether to retune wind and temperature scenarios to real data.
- [ ] Try the app on a real phone (iOS Safari, Android Chrome).
- [ ] Measure energy-aware leadership in a leader-centred protocol.
- [ ] Stagger night-tariff car charging (all start at 00:00 today).
- [ ] Automated UI tests; read K4–K7 and K10 in full.

## Third-party components

The project's own code, models, figures and text are all rights reserved ([LICENSE](../LICENSE)). The components below were made by others and keep their own licences.

- **DejaVu Sans**, embedded in PDF reports: [licence](../crates/gc-api/assets/DEJAVU-LICENSE.txt).
- **printpdf 0.7.0** (MIT), patched to compile for the browser: [what changed](../vendor/printpdf/PATCH.md), licence in `vendor/printpdf/LICENSE`. Its ICC profile (`CoatedFOGRA39.icc`) ships with it.
- Rust and npm dependencies are pinned in `Cargo.lock` and `web/package-lock.json` under their own licences.
- An inverter monitoring app's screenshot was looked at as a technical reference during design; no assets were copied and all 3D models are original to this project.
