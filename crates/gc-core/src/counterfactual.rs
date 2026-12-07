//! What does community energy sharing actually change? A paired counterfactual.
//!
//! Two fresh simulations with the same seed, scenario and start (so the same weather, the same houses, the same devices and
//! trips) run for one day, one with community sharing and one without. "Without" means: no home-to-home or plant-to-home
//! allocation and no community battery; every home and both plants trade only with the grid (a home uses its own PV, own
//! battery and own EV first, as in both arms). Everything else is identical, so any difference is the effect of sharing.
//!
//! The sim's randomness only feeds the plans made at construction (before the switch is flipped) and the consensus rounds
//! after each block; weather is a pure function of the seed. The arms therefore see the same day. A test checks that the
//! load and the local generation are identical in both arms.
//!
//! Two CO2 views are returned on purpose. "Imports avoided" credits sharing with every kWh not imported, which is how a
//! platform would like to count. The net view counts imports minus exports; because generation and load are identical in both
//! arms, the net grid position differs only by losses, so the honest CO2 benefit of sharing is small. Both are shown.

use crate::city::EF_GRID;
use crate::money::{self, CommunityMoney, HomeDay};
use crate::sim::Sim;
use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub struct Arm {
    pub load_kwh: f64,
    /// Local generation: rooftop PV + GES-1 + RES-1.
    pub generation_kwh: f64,
    pub import_kwh: f64,
    pub export_kwh: f64,
    /// Energy delivered inside the community (home/plant to home).
    pub shared_kwh: f64,
    pub loss_kwh: f64,
    /// What is left of the daily energy balance (generation + import - load - export - losses): the net energy put into
    /// batteries and car batteries during the day (negative = taken out), plus small unmetered terms.
    pub storage_change_kwh: f64,
    pub peak_import_kw: f64,
    pub peak_export_kw: f64,
    /// 1 - import / load.
    pub self_sufficiency_pct: f64,
    /// Share of local generation used inside the community (not exported).
    pub local_use_pct: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct HomeRow {
    pub id: String,
    pub has_pv: bool,
    /// The home's own load for the day (the same in both arms).
    pub load_kwh: f64,
    pub import_with_kwh: f64,
    pub import_without_kwh: f64,
    pub export_with_kwh: f64,
    pub export_without_kwh: f64,
    /// Energy sent to and received from neighbours with sharing on (kWh for the day).
    pub shared_out_kwh: f64,
    pub shared_in_kwh: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct SharingImpact {
    pub scenario: String,
    pub scenario_name: String,
    pub with: Arm,
    pub without: Arm,
    /// Same load and same local generation in both arms (the comparison is paired).
    pub paired_ok: bool,
    pub homes: Vec<HomeRow>,
    /// CO2 (kg, EU grid factor) credited to sharing: imports avoided (the platform's way of counting), and the net view:
    /// imports minus exports, corrected for the energy left in batteries at the end of the day. Positive = sharing saves.
    pub co2_imports_avoided_kg: f64,
    pub co2_net_kg: f64,
    pub grid_factor_g_per_kwh: f64,
    /// The same two days in lira under the Turkish residential rules (monthly netting, tariff of April 2026).
    pub money: CommunityMoney,
    pub notes: Vec<&'static str>,
}

/// One day (00:00 to just before midnight) in 5-minute steps; `sharing` switches the community allocation.
fn run_arm(seed: u64, scenario_id: &str, sharing: bool) -> (Arm, Vec<(String, bool, f64, f64, f64, f64, f64)>) {
    let mut s = Sim::new(seed, 0.0);
    let _ = s.set_scenario(scenario_id);
    s.community_sharing = sharing;
    let (mut peak_i, mut peak_e) = (0.0f64, 0.0f64);
    // 288 x 300 s = 86 400 s; stop 30 s early so the day totals are not reset by the midnight roll-over
    let steps = 288;
    for i in 0..steps {
        s.advance(if i == steps - 1 { 270.0 } else { 300.0 });
        peak_i = peak_i.max(s.import_kw);
        peak_e = peak_e.max(s.export_kw);
    }
    let d = &s.day_totals;
    let generation = d.rooftop_kwh + d.ges_kwh + d.res_kwh;
    let arm = Arm {
        load_kwh: d.load_kwh,
        generation_kwh: generation,
        import_kwh: d.import_kwh,
        export_kwh: d.export_kwh,
        shared_kwh: d.shared_kwh,
        loss_kwh: d.loss_kwh,
        storage_change_kwh: generation + d.import_kwh - d.load_kwh - d.export_kwh - d.loss_kwh,
        peak_import_kw: peak_i,
        peak_export_kw: peak_e,
        self_sufficiency_pct: if d.load_kwh > 0.0 { (1.0 - d.import_kwh / d.load_kwh) * 100.0 } else { 0.0 },
        local_use_pct: if generation > 0.0 { (1.0 - d.export_kwh / generation) * 100.0 } else { 0.0 },
    };
    let homes = s.homes.iter().zip(s.st.iter()).map(|(h, st)| (h.id.clone(), h.pv_kwp > 0.0, st.today.import_kwh, st.today.export_kwh, st.today.load_kwh, st.today.shared_out_kwh, st.today.shared_in_kwh)).collect();
    (arm, homes)
}

pub fn sharing_impact(seed: u64, scenario_id: &str) -> SharingImpact {
    let probe = Sim::new(seed, 0.0);
    let (scenario, scenario_name) = probe
        .scenarios
        .iter()
        .find(|s| s.id == scenario_id)
        .map(|s| (s.id.to_string(), s.name.to_string()))
        .unwrap_or_else(|| (probe.scenarios[0].id.to_string(), probe.scenarios[0].name.to_string()));
    let (with, hw) = run_arm(seed, &scenario, true);
    let (without, hn) = run_arm(seed, &scenario, false);
    let paired_ok = (with.load_kwh - without.load_kwh).abs() < 1e-6 * with.load_kwh.max(1.0) && (with.generation_kwh - without.generation_kwh).abs() < 1e-6 * with.generation_kwh.max(1.0);
    let homes: Vec<HomeRow> = hw
        .iter()
        .zip(hn.iter())
        .map(|(a, b)| HomeRow { id: a.0.clone(), has_pv: a.1, load_kwh: a.4, import_with_kwh: a.2, import_without_kwh: b.2, export_with_kwh: a.3, export_without_kwh: b.3, shared_out_kwh: a.5, shared_in_kwh: a.6 })
        .collect();
    let money = money::community(
        &homes
            .iter()
            .map(|h| HomeDay { id: h.id.clone(), has_pv: h.has_pv, load_kwh: h.load_kwh, import_without_kwh: h.import_without_kwh, export_without_kwh: h.export_without_kwh, import_with_kwh: h.import_with_kwh, export_with_kwh: h.export_with_kwh, shared_out_kwh: h.shared_out_kwh, shared_in_kwh: h.shared_in_kwh })
            .collect::<Vec<_>>(),
    );
    let ef = EF_GRID;
    let co2_imports_avoided_kg = (without.import_kwh - with.import_kwh) * ef;
    let net = |a: &Arm| a.import_kwh - a.export_kwh - a.storage_change_kwh;
    let co2_net_kg = (net(&without) - net(&with)) * ef;
    SharingImpact {
        scenario,
        scenario_name,
        with,
        without,
        paired_ok,
        homes,
        co2_imports_avoided_kg,
        co2_net_kg,
        grid_factor_g_per_kwh: ef * 1000.0,
        money,
        notes: vec![
            "Eşleşmiş karşı-senaryo: aynı tohum, hava, evler, cihazlar ve seferler; tek fark topluluk paylaşımının kapalı olması. Paylaşımsızda evler kendi güneşini, bataryasını ve aracını yine kullanır; fazla ve açık ihtiyaç doğrudan şebekeyle yapılır, topluluk bataryası ve komşuya aktarım yoktur.",
            "Üretim ve yük iki kolda aynıdır; bu yüzden net şebeke konumu (içe − dışa, bataryalarda kalan enerji düzeltilmiş) yalnızca kayıplar kadar farklıdır. 'Önlenen ithalat' CO₂'si paylaşıma tüm ithal edilmeyen kWh'yi yazar (platformun sayma biçimi); net görünüm dürüst olandır. Paylaşım hat ve dönüşüm kayıplarını artırdığı için net CO₂ faydası sıfıra yakındır, hatta eksi olabilir.",
            "Bu karşılaştırma enerjiyi sayar, parayı değil; TL karşılığı aynı iki günün üstüne Türkiye mesken kurallarıyla ayrıca hesaplanır (`money`). Komşuya doğrudan satış Türkiye'de yasal değildir, paylaşımın parasal değeri yalnız yasal bir havuz (ortak sayaç, kooperatif) kurulursa vardır.",
            "Bir simüle gün (Kasım, Ankara hava modeli); mevsim ve hava senaryosuna göre sonuç değişir.",
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_two_arms_see_the_same_day_and_sharing_only_moves_where_energy_goes() {
        let r = sharing_impact(7, "clear");
        assert!(r.paired_ok, "load {} vs {}, generation {} vs {}", r.with.load_kwh, r.without.load_kwh, r.with.generation_kwh, r.without.generation_kwh);
        // without sharing nothing is delivered inside the community
        assert!(r.without.shared_kwh < 1e-9, "{}", r.without.shared_kwh);
        assert!(r.with.shared_kwh > 1.0, "a clear November day shares some energy: {}", r.with.shared_kwh);
        // sharing cuts both imports and exports by about the delivered energy
        assert!(r.with.import_kwh < r.without.import_kwh && r.with.export_kwh < r.without.export_kwh);
        assert!(r.with.self_sufficiency_pct > r.without.self_sufficiency_pct);
        assert!(r.with.local_use_pct > r.without.local_use_pct);
    }

    #[test]
    fn the_energy_balance_closes_in_both_arms_so_the_net_benefit_is_only_losses() {
        let r = sharing_impact(7, "cloudy");
        for (name, a) in [("with", &r.with), ("without", &r.without)] {
            // generation + import = load + export + losses + battery change; the battery change is bounded by the fleet capacity
            let gap = a.generation_kwh + a.import_kwh - a.load_kwh - a.export_kwh - a.loss_kwh;
            assert!(gap.abs() < 120.0, "{name}: balance gap {gap:.1} kWh");
        }
        // the storage-corrected net view can only differ by losses, so it is far smaller than the imports-only view
        assert!(r.co2_net_kg.abs() < 0.2 * r.co2_imports_avoided_kg.abs(), "net {} vs imports-only {}", r.co2_net_kg, r.co2_imports_avoided_kg);
        // and it is explained by losses: sharing adds line losses, so it saves no CO2 on its own
        let extra_loss_co2 = (r.without.loss_kwh - r.with.loss_kwh) * EF_GRID;
        assert!((r.co2_net_kg - extra_loss_co2).abs() < 3.0, "net {} vs loss effect {}", r.co2_net_kg, extra_loss_co2);
    }

    #[test]
    fn a_home_without_pv_imports_less_with_sharing_and_one_with_pv_exports_less() {
        let r = sharing_impact(7, "clear");
        let nopv = r.homes.iter().filter(|h| !h.has_pv).collect::<Vec<_>>();
        assert!(!nopv.is_empty());
        assert!(nopv.iter().any(|h| h.import_with_kwh < h.import_without_kwh - 0.01), "someone without PV gets energy from neighbours");
        assert!(r.homes.iter().any(|h| h.has_pv && h.export_with_kwh < h.export_without_kwh - 0.01), "someone with PV sends surplus to neighbours");
        assert_eq!(r.homes.len(), 20);
    }

    #[test]
    fn the_money_view_is_built_from_the_same_two_days_and_closes() {
        let r = sharing_impact(7, "clear");
        let m = &r.money;
        assert_eq!(m.homes.len(), 20);
        // every home's own-system saving splits into purchases avoided plus surplus income
        for h in &m.homes {
            assert!((h.base_tl - h.own_tl - (h.avoided_tl + h.surplus_tl)).abs() < 1e-6, "{}", h.id);
        }
        // a PV system never raises a bill above the no-PV bill, and homes without PV and sharing off pay the base bill
        assert!(m.own_tl <= m.base_tl + 1e-6);
        assert!(m.homes.iter().filter(|h| !h.has_pv).all(|h| (h.base_tl - h.own_tl).abs() < 1e-6));
        // pooling moves kWh from a lost surplus credit to an avoided purchase, so the group does not lose by it
        assert!(r.with.shared_kwh > 1.0 && m.sharing_gain_tl > 0.0, "gain {}", m.sharing_gain_tl);
    }

    #[test]
    fn an_unknown_scenario_falls_back_to_the_default_one() {
        let r = sharing_impact(7, "nope");
        assert_eq!(r.scenario, "clear");
    }
}
