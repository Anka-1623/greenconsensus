# Simulation

[← README](../README.md) · **Simulation** · [Consensus](consensus.md) · [Architecture](architecture.md) · [Running](running.md) · [Limitations](limitations.md)

The engine is [`crates/gc-core`](../crates/gc-core/src): pure computation, no files, no network, no clock. It advances in **30-second steps**; the UI moves time at 1×, 60× or 600×. Each session starts with 00:00 → 13:40 of 27 November already simulated, so the day's charts are full from the first second.

![The 20-home neighbourhood](media/microgrid.webp)

## The neighbourhood

20 homes (feeder A: E01–E10, feeder B: E11–E20) behind a 400 kVA transformer (TR-1), with a 60 kWp solar field (GES-1), a 30 kW wind turbine (RES-1) and a 200 kWh / 100 kW community battery.

Equipment is generated from a seed (7) in [`spec.rs`](../crates/gc-core/src/spec.rs): rooftop PV of 3–10 kWp (435 W panels), 0/5/10/15 kWh LFP batteries, about 30% of homes without PV (tenants, shade), some with electric cars (Togg T10X, Tesla Model Y, BYD Atto 3, Renault Megane E-Tech) and 7.4/11 kW chargers, and a heat pump, boiler or air conditioner.

Appliances (heating, washing machine, dishwasher, oven, water heater) have schedules and power ratings; they can wait for sunny hours with a "finish by" time. Cars leave for work on most weekdays, lose charge per kilometre while away and are missing from the 3D house until they return.

## Where the energy goes

```mermaid
flowchart LR
  A["1 · own rooftop PV<br/>covers own load"] --> B["2 · own car<br/>solar · night · now · off"]
  B --> C["3 · own battery<br/>down to the reserve level"]
  C --> D["4 · neighbours + GES-1 + RES-1<br/>shared proportionally"]
  D --> E["5 · community battery"]
  E --> F["6 · through TR-1 to<br/>city / national grid"]
  D -.- N["transfer efficiency η<br/>0.97 same feeder · 0.95 cross feeder<br/>0.96 plant"]
```

Every transfer (from → to, kWh sent, kWh delivered, η) is written to the [ledger](consensus.md#the-ledger). If an owner switches sharing off, that home's surplus goes to the grid instead.

## What does sharing add?

[`counterfactual.rs`](../crates/gc-core/src/counterfactual.rs) simulates the same day twice: same seed, weather, homes, appliances and trips. The only difference is that **community sharing is off** in one run (no neighbour transfers, no community battery). A test checks that generation and load are identical in both.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sharing-dark.svg">
  <img src="img/sharing.svg" width="100%" alt="Self-sufficiency with and without sharing">
</picture>

One simulated day per scenario, native engine, without → with sharing:

| Scenario | Grid import | Grid export | Self-sufficiency | Peak import | Line + transformer losses |
|:--|--:|--:|--:|--:|--:|
| Clear day | 615 → 262 kWh (−57%) | 587 → 247 (−58%) | 23% → 67% | 106 → 97 kW | 17.0 → 22.5 kWh |
| Partly cloudy | 654 → 214 (−67%) | 529 → 99 (−81%) | 22% → 75% | 105 → 92 kW | 16.5 → 25.7 |
| Overcast, windy | 726 → 69 (−90%) | 837 → 85 (−90%) | 17% → 92% | 105 → 66 kW | 16.1 → 37.9 |
| Cold, clear | 947 → 623 (−34%) | 458 → 148 (−68%) | 20% → 47% | 124 → 121 kW | 17.8 → 22.0 |

**Finding.** Sharing reduces grid exchange and the transformer peak, but **saves no energy**: generation and load are the same, and line losses *rise*. So "avoided CO₂" depends on how you count. Counting every kWh not imported gives 60–120 kg per day; netting imports against exports and correcting for energy left in batteries gives about zero. The value of sharing here is in **grid flows and peak load**. Its lira value under the Turkish residential rules is on a [separate page](household-money.md): a home cannot sell to a neighbour in Türkiye, so the value exists only inside a legal pool.

The windy scenario assumes far more wind than the location has (see [below](#checked-against-real-data)).

## Weather and generation

| Input | Model |
|:--|:--|
| Sun position, sunrise, sunset | NOAA solar geometry, Ankara |
| Clear-sky irradiance | Haurwitz |
| Cloud effect | Kasten–Czeplak |
| Panels | 30° tilt facing south |
| Wind | cubic power curve: cut-in 3 m/s, rated 11.5 m/s, cut-out 25 m/s (×1.15 hub-height factor) |
| Scenarios | November: *clear*, *partly cloudy*, *overcast and windy*, *cold and clear* |

## The city around it

![One day in the simulated city](media/city-day.webp)

[`city.rs`](../crates/gc-core/src/city.rs) is the single source for 42 buildings: 29 apartment blocks (506 flats), 6 office towers, 4 factories, a mosque, a shopping centre with 6 × 22 kW chargers and a school. Load profiles differ between weekdays and weekends; prayer times are derived from the sun.

```mermaid
flowchart TD
  L["City demand"] --> R["1 · local renewables<br/>GES-2 4 MWp · RES-2 4×2.5 MW"]
  R --> G["2 · gas plant DGKÇS-1<br/>24 MW limit"]
  G --> N["3 · national grid<br/>TM-1 154/34.5 kV · 50 MVA"]
  N -. "grid outage" .-> I{"Island mode"}
  I -- "not enough supply" --> SH["load shedding<br/>industry → offices → shops → districts"]
  I -- "renewable surplus" --> OK["curtailment"]
```

### CO₂

Energy from the gas plant and the grid counts as *emitted*; local renewable generation counts as *avoided*, given as a **range** between replacing the EU grid average and replacing marginal gas. The factors are listed in [limitations and sources](limitations.md#co-factors).

## Traffic

Cars drive in lanes, queue and stop at traffic lights. This is a **visual model**: its density curve is an assumption and it **never enters the energy balance**.

- The engine (`city.rs::traffic_level`) gives a density from 0 to 1 by hour and weekday.
- [`trafficSim.ts`](../web/src/three/trafficSim.ts) builds a lane graph from the same road list that is drawn: right-hand traffic, car following, turn paths, a roundabout.
- Lights are only at the 8 large junctions; small T junctions use priority. At night (23:30–05:00) lights flash amber; in a power cut they go dark.
- `npm run test:traffic` checks without a browser that cars never overlap, never run a red light and never deadlock.

The roads run on into the countryside, so cars arrive from and leave for places out of sight. Not modelled: lane changes, overtaking, pedestrians, green waves. At most 56 cars (28 on phones).

## Scenery

The sea, beach, harbour, farmland, villages, hills, the 154 kV line to the horizon, and the squares, courts, car parks and gardens between the buildings are **decoration** ([`surroundings.ts`](../web/src/three/surroundings.ts)). So are the ships and tractors. None of it is in the engine's layout, uses or generates energy (no fuel or emissions are counted for ships or tractors), or can be selected. The simulation covers the buildings, plants and Çamlık homes only.

- **Harbour** ([`harborSim.ts`](../web/src/three/harborSim.ts)): ferries, a freighter and small boats arrive from the open sea, wait at anchor, come in, tie up, back out and leave, one under way at a time. Their pace follows the traffic (stopped when paused, faster at 600×), not a timetable.
- **Tractors** ([`farmSim.ts`](../web/src/three/farmSim.ts)): one per village, following the **simulated clock**: 07:00–11:30 and 13:00–17:30, a different field in turn. Turned soil stays dark and fades before the field is due again.
- **Sky** ([`skyModel.ts`](../web/src/three/skyModel.ts), [`clouds.ts`](../web/src/three/clouds.ts)): the light and the amount of cloud **follow the engine's weather** (`weather.rs`). Direct sunlight and the overall light fall with the engine's own split of global and diffuse irradiance, so an overcast sky is darker and flatter; the share of the sky that is covered tracks the cloud fraction; clouds drift faster in stronger wind and stop when the simulation is paused. Where each cloud is and which way it drifts is decoration. There is no rain or snow because the engine has none. Clouds fade out when you zoom in; their shadows stay.
- `npm run test:life` checks without a browser that vessels never touch each other, the quay or the breakwaters, that tractors stay on tracks and fields, off the roads and out of the villages, that the sky's light follows the engine's irradiance split, and that the guided tour's text stays true when a home's surplus ends.

## Checked against real data

[`validation.rs`](../crates/gc-core/src/validation.rs) compares the models with **PVGIS** (EU Joint Research Centre; SARAH2 irradiance, ERA5 weather): Ankara, 12 November – 12 December, 2015–2020, 186 days. A small derived summary is committed in [`data/`](../data/pvgis-ankara-summary.json). **The model was not tuned to this comparison.**

| Component | Result | Verdict |
|:--|:--|:--:|
| PV on a clear day | 4.25 kWh/kWp against 4.58 for the clearest real days (−7%); hourly profile correlation 0.992 | ✅ matches |
| PV across the climate | real November mean 3.03 kWh/kWp/day; the scenarios span a plausible part of the distribution | ⚠️ partial |
| Temperature | real mean 4.4 °C; three scenarios are 2–4 K warmer, so heating load may be too low | ⚠️ partial |
| Wind | real 10 m wind averages 1.6 m/s, giving a turbine capacity factor of 0.6%; the scenarios give 17% / 30% / 94% / 1% | ❌ does not match |
| Household load, daily shape (base + appliances) | correlation 0.51 with six metered homes; the model peaks at 19:00, the homes at 12:00; evening/daytime ratio 2.46 against 0.97 | ❌ does not match |
| Household load, size | base + appliances 16.9 kWh/day against 13.6 (7.7–21.0) in the metered homes; annualised, 90% of the simulated homes exceed 4 000 kWh a year, against about 6% of Turkish households | ⚠️ partial |
| Heat pump | 41.5 kWh/day in the cold scenario (25.7 over all four) against 25.0 and 10.0 in the two metered homes | ❌ too high |
| Electric car charging | 12.3 kWh/day against 3.1 (one metered home) | ⚠️ partial |
| Building loads (flats, offices, mall, factories) | no suitable open data found | ❓ unverified |

Every number that depends on the wind turbines or heat pumps is affected. Retuning the scenarios would change the whole demo, so it has been left as an open decision.

**Household loads.** The measured homes are Open Power System Data's *Household Data* (CoSSMic project, ISC Konstanz, CC-BY 4.0, K12): hourly meters of six homes in Konstanz, Germany, same window (12 Nov – 12 Dec, 2015–2018, 28–124 days per home). [`fetch_household_load.py`](../scripts/fetch_household_load.py) writes a small derived summary ([`data/household-load-summary.json`](../data/household-load-summary.json)). The meter layout was checked on the data: home 1 meters its PV and heat pump separately; homes 3, 4 and 6 self-consume their PV (consumption = import − export + PV). For the size of the load, the Turkish reference is the share of residential subscribers above EPDK's subsidised-tariff limits (4 000 kWh in 2026: about 6%; 3 000 kWh in 2027: 14.7%; K13). The simulation runs one day per scenario and sums each home's base + appliance, heating and car-charging load every five minutes. **The model was not tuned to this comparison either**; retuning the load profiles is the same kind of open decision as the wind.
