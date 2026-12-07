# What a household earns in Türkiye

[← README](../README.md) · [Simulation](simulation.md) · **Household money** · [Limitations](limitations.md)

The simulation counts kilowatt-hours. This page puts the Turkish residential rules on top of them, so a home gets a figure in lira. The code is [`money.rs`](../crates/gc-core/src/money.rs); the panel is **Energy sharing → Ev kazancı** in the operator console, and the daily PDF report has the same numbers.

**It is a model, not a bill.** Tariffs come from secondary sources (see [what was and was not checked](#what-was-checked)), taxes are left out, and one simulated November day is repeated for 30 days.

## The rules that shape the answer

Read from the consolidated text of the *Lisanssız Elektrik Üretim Yönetmeliği* as of 19 October 2026 (K14):

| Rule | Article | Effect on a home |
|:--|:--|:--|
| Residential rooftop plants are netted **monthly**; non-residential ones, hourly since 1 May 2026 | 26/1, 26/20 | Timing inside the month does not change the bill. Load shifting and a daytime-to-evening battery earn nothing in lira for a home. |
| After netting, the surplus is bought by the supplier of last resort for ten years; if every linked consumption site is residential, the price is the **high-tier energy charge** | 26/4, 28/11 | A kWh sold earns 1.90 TL, minus the export-side distribution fee. |
| No bilateral contracts and no sale on the organised markets | 24/5 | A home **cannot sell to a neighbour**. |
| Production is consumed only at sites of the **same person** | 28/1 | Same reason; one owner can link several of their own sites. |
| Consumption can be pooled behind a **common meter**, or through a renewable-energy production **cooperative**; disputes stay between the members | 29 | The only legal route to sharing inside a building or estate. Whether a given site qualifies is a per-project question. |
| Energy delivered to the grid **from storage** is not paid | storage rules | A battery earns by covering the home's own use, not by selling. |

## Tariff used

EPDK table of 4 April 2026, residential single-term, low voltage, excluding taxes (K15):

| | kuruş/kWh | TL/kWh |
|:--|--:|--:|
| Energy, up to 8 kWh/day average | 49.4065 | |
| Energy, above 8 kWh/day | 189.5808 | |
| Distribution | 242.49 | |
| **A kWh bought, low tier** | 291.90 | **2.92** |
| **A kWh bought, high tier** | 432.07 | **4.32** |
| Fee on energy fed into the grid (Lisanssız Üretici-2) | 65.6008 | |
| **A kWh of monthly net surplus sold** (189.58 − 65.60) | 123.98 | **1.24** |

So a kWh the home uses itself is worth **2.4 to 3.5 times** a kWh it sells. For a household the best use of its own electricity is its own consumption.

## What the model gives a home

For each home and each of the two paired days (without and with community sharing) the module takes the home's grid import and export, applies monthly netting (`bill = tier(max(import − export, 0)) − surplus price × max(export − import, 0)`) and reports three bills:

1. **No PV, no battery, no sharing**: the whole load bought.
2. **Own system, no sharing**: today's legal situation. The difference to (1) splits into *purchases avoided* and *surplus income*.
3. **Pooled**: only if a legal pool existed. The value of a shared kWh is what the taker no longer buys minus what the giver no longer sells: **1.68 to 3.08 TL per kWh** at the tariff above.

The price between giver and taker inside a pool is **not set by law**. The module assumes the midpoint between the surplus price and the low-tier purchase price (2.08 TL/kWh). It only moves money between homes and changes no group total.

On the default 20-home community and the clear day, the monthly bill for the whole community is 97 340 TL with no PV, 51 383 TL with the homes' own systems, and 35 503 TL if they could pool. The homes are larger than the Turkish average (the [load check](simulation.md#checked-against-real-data)), so read the ratios, not the lira. The windy scenario assumes far more wind than the location has, so its lira figure is inflated; the panel says so.

## What this means for the product

* **The household is not the customer who gets paid by a neighbour.** In Türkiye its gain is a smaller bill and a small surplus credit.
* **Sharing has a value in lira only inside a legal pool** (common meter or cooperative). That is where a verifiable record of who supplied whom, and in which hour, is needed: members settle disputes among themselves (art. 29).
* **The party with money at stake from sharing is the operator**: transformer load, imports and peaks (see the [sharing results](simulation.md#what-does-sharing-add)). That is who the product is for.
* Non-residential customers are netted **hourly**; there the timing of generation and consumption has a price, and a battery or load shifting earns money. This is not modelled yet.

## What was checked

* **Read in full:** the consolidated regulation (art. 24/5, 26/1, 26/4, 26/20, 28/1, 28/11, 29). It was a third-party copy of the text, not the Resmî Gazete itself.
* **Cross-checked:** the 242.49 kr/kWh distribution fee (EPDK index as mirrored by hakedis.org, April to December 2026) and the energy charges 49.4065 and 189.5808 (a news item citing EPDK and a tariff guide agree).
* **Not verified:** the EPDK table file itself could not be opened; the 65.6008 kr/kWh export fee appears only in secondary sources, and two news items describe its cut (208.1 → 65.6) for plants past their ten-year period, so its validity for a new residential plant is unconfirmed; whether the July or October 2026 updates changed the energy charges; taxes (VAT and others) are left out.
* This is not legal advice.
