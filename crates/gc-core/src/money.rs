//! What a Turkish household pays, saves or earns, in lira, from the energy flows the simulation already counts.
//!
//! The simulation has no prices of its own. This module puts the Turkish residential rules on top of the per-home
//! import and export it measured, for the same paired days (with and without community sharing).
//!
//! Rules used (sources K14 and K15 in `sources.rs`):
//! * Residential (Mesken) rooftop plants with a connection letter after 12 May 2019 are netted **monthly**, not hourly
//!   (Lisanssız Elektrik Üretim Yönetmeliği md. 26/1 and 26/20, text of 19 Oct 2026). Timing inside the month does not
//!   change the bill; only the monthly net does. So one simulated day repeated for a 30-day billing period gives the
//!   monthly net as 30 x (import - export).
//! * What is left after netting is bought by the supplier of last resort for ten years. When every linked consumption
//!   site is Mesken, the price is the high-tier energy charge (md. 28/11); the export-side distribution fee
//!   (Lisanssız Üretici-2) is deducted.
//! * A producer cannot sell to a neighbour: no bilateral contracts (md. 24/5) and production is consumed only at sites
//!   belonging to the same person (md. 28/1). Sharing is therefore a value that exists only inside a legal pool
//!   (common meter, md. 29, or a cooperative); this module reports it as a separate, clearly labelled number.
//!
//! Inside a pool, the giver and the taker need a price between them. None is set by law, so the module assumes the
//! midpoint between what a giver would get from the grid and the cheapest kWh a taker avoids; it only moves money
//! between homes and changes no group total.
//!
//! Everything is excluding taxes (the EPDK table is). Battery state at the end of the day is not corrected for, a
//! simulated day is a November day, and the tariff is the April 2026 table (the distribution fee was unchanged to the end of
//! 2026 in the EPDK index, the energy charges were not re-checked): treat the output as an order of magnitude, not a bill.

use serde::Serialize;

/// Mesken AG single-term tariff, kuruş/kWh, excluding taxes. EPDK table of 4 April 2026 (K15).
pub const ENERGY_LOW_KR: f64 = 49.4065;
pub const ENERGY_HIGH_KR: f64 = 189.5808;
pub const DISTRIBUTION_KR: f64 = 242.49;
/// Average daily kWh of the billing period up to which the low tier applies (Mesken).
pub const TIER_KWH_PER_DAY: f64 = 8.0;
/// Distribution fee on energy fed into the grid, "Lisanssız Üretici-2" (K15, secondary source).
pub const FEED_IN_FEE_KR: f64 = 65.6008;
/// One billing period.
pub const BILLING_DAYS: f64 = 30.0;

#[derive(Clone, Debug, Serialize)]
pub struct Tariff {
    pub energy_low_kr: f64,
    pub energy_high_kr: f64,
    pub distribution_kr: f64,
    pub tier_kwh_per_day: f64,
    pub feed_in_fee_kr: f64,
    pub days: f64,
}

impl Default for Tariff {
    fn default() -> Self {
        Tariff {
            energy_low_kr: ENERGY_LOW_KR,
            energy_high_kr: ENERGY_HIGH_KR,
            distribution_kr: DISTRIBUTION_KR,
            tier_kwh_per_day: TIER_KWH_PER_DAY,
            feed_in_fee_kr: FEED_IN_FEE_KR,
            days: BILLING_DAYS,
        }
    }
}

impl Tariff {
    /// What one kWh bought costs in the low tier (energy + distribution), kuruş.
    pub fn low_kr(&self) -> f64 {
        self.energy_low_kr + self.distribution_kr
    }
    /// What one kWh bought costs in the high tier, kuruş.
    pub fn high_kr(&self) -> f64 {
        self.energy_high_kr + self.distribution_kr
    }
    /// What one kWh of monthly net surplus earns: the high-tier energy charge minus the export-side fee, kuruş.
    pub fn surplus_kr(&self) -> f64 {
        self.energy_high_kr - self.feed_in_fee_kr
    }
    /// Monthly bill in lira for a net consumption of `net_kwh_day` kWh per day (import - export, averaged over the
    /// period). Positive = to pay; negative = surplus income. Taxes excluded.
    pub fn bill_tl(&self, net_kwh_day: f64) -> f64 {
        let per_day_kr = if net_kwh_day >= 0.0 {
            net_kwh_day.min(self.tier_kwh_per_day) * self.low_kr() + (net_kwh_day - self.tier_kwh_per_day).max(0.0) * self.high_kr()
        } else {
            net_kwh_day * self.surplus_kr()
        };
        per_day_kr * self.days / 100.0
    }
}

/// One home's day: load and grid exchange without and with community sharing (the paired arms).
#[derive(Clone, Debug)]
pub struct HomeDay {
    pub id: String,
    pub has_pv: bool,
    pub load_kwh: f64,
    pub import_without_kwh: f64,
    pub export_without_kwh: f64,
    pub import_with_kwh: f64,
    pub export_with_kwh: f64,
    /// Energy this home sent to neighbours and received from them in the sharing arm (kWh per day).
    pub shared_out_kwh: f64,
    pub shared_in_kwh: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct HomeMoney {
    pub id: String,
    pub has_pv: bool,
    /// Bill with no PV, no battery and no sharing: the whole load bought (TL per 30 days).
    pub base_tl: f64,
    /// Bill with the home's own PV, battery and car, no sharing (today's legal situation).
    pub own_tl: f64,
    /// Bill if the community shared energy inside a legal pool, after the internal settlement below.
    pub shared_tl: f64,
    /// Internal settlement between homes at the assumed internal price: positive = pays, negative = is paid.
    pub settle_tl: f64,
    /// Own system: purchases avoided (TL per 30 days).
    pub avoided_tl: f64,
    /// Own system: income from the monthly net surplus (TL per 30 days).
    pub surplus_tl: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct KwhValue {
    pub label: &'static str,
    /// kuruş per kWh, excluding taxes; None where the sale is not allowed.
    pub kr: Option<f64>,
    pub basis: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct CommunityMoney {
    pub tariff: Tariff,
    pub homes: Vec<HomeMoney>,
    pub base_tl: f64,
    pub own_tl: f64,
    pub shared_tl: f64,
    pub avoided_tl: f64,
    pub surplus_tl: f64,
    /// Assumed internal price between a giving and a taking home, kuruş/kWh (midpoint of surplus and low-tier price).
    pub internal_price_kr: f64,
    /// own - shared: what the community would save per 30 days if it could pool legally. Zero in law today.
    pub sharing_gain_tl: f64,
    /// What one shared kWh is worth in total: the receiver's avoided purchase minus the giver's lost surplus income, kuruş.
    pub margin_low_kr: f64,
    pub margin_high_kr: f64,
    pub per_kwh: Vec<KwhValue>,
    pub notes: Vec<&'static str>,
}

pub fn community(days: &[HomeDay]) -> CommunityMoney {
    let t = Tariff::default();
    let price = 0.5 * (t.surplus_kr() + t.low_kr());
    // receivers pay price x what they received; givers share that sum by what they sent (so losses fall on the givers)
    let (sum_in, sum_out): (f64, f64) = days.iter().fold((0.0, 0.0), |a, d| (a.0 + d.shared_in_kwh, a.1 + d.shared_out_kwh));
    let pool_kr = price * sum_in;
    let homes: Vec<HomeMoney> = days
        .iter()
        .map(|d| {
            let net0 = d.import_without_kwh - d.export_without_kwh;
            let net1 = d.import_with_kwh - d.export_with_kwh;
            let base = t.bill_tl(d.load_kwh);
            let own = t.bill_tl(net0);
            let received_kr = if sum_out > 1e-9 { pool_kr * d.shared_out_kwh / sum_out } else { 0.0 };
            let settle = (price * d.shared_in_kwh - received_kr) * t.days / 100.0;
            HomeMoney {
                id: d.id.clone(),
                has_pv: d.has_pv,
                base_tl: base,
                own_tl: own,
                shared_tl: t.bill_tl(net1) + settle,
                settle_tl: settle,
                avoided_tl: base - t.bill_tl(net0.max(0.0)),
                surplus_tl: -t.bill_tl(net0.min(0.0)),
            }
        })
        .collect();
    let sum = |f: fn(&HomeMoney) -> f64| homes.iter().map(f).sum::<f64>();
    let (base_tl, own_tl, shared_tl) = (sum(|h| h.base_tl), sum(|h| h.own_tl), sum(|h| h.shared_tl));
    let (avoided_tl, surplus_tl) = (sum(|h| h.avoided_tl), sum(|h| h.surplus_tl));
    CommunityMoney {
        internal_price_kr: price,
        margin_low_kr: t.low_kr() - t.surplus_kr(),
        margin_high_kr: t.high_kr() - t.surplus_kr(),
        per_kwh: vec![
            KwhValue { label: "Çatıdan gelen kWh, düşük kademe tüketimi azaltır (günlük ort. 8 kWh'e kadar)", kr: Some(t.low_kr()), basis: "enerji 49,41 + dağıtım 242,49 (EPDK 4 Nisan 2026, vergiler hariç)" },
            KwhValue { label: "Çatıdan gelen kWh, yüksek kademe tüketimi azaltır (8 kWh/gün üstü)", kr: Some(t.high_kr()), basis: "enerji 189,58 + dağıtım 242,49" },
            KwhValue { label: "Ay sonunda net fazla olup şebekeye satılan kWh", kr: Some(t.surplus_kr()), basis: "yüksek kademe enerji bedeli 189,58 − veriş yönlü dağıtım bedeli 65,60 (Yönetmelik md. 28/11; veriş bedeli ikincil kaynak)" },
            KwhValue { label: "Komşuya doğrudan satılan kWh", kr: None, basis: "yasal değil: ikili anlaşma yapılamaz (md. 24/5), üretim yalnız aynı kişiye ait tesiste tüketilir (md. 28/1)" },
        ],
        tariff: t,
        homes,
        base_tl,
        own_tl,
        shared_tl,
        avoided_tl,
        surplus_tl,
        sharing_gain_tl: own_tl - shared_tl,
        notes: vec![
            "Bir simüle gün (Kasım, Ankara hava modeli) 30 gün tekrarlanır: aylık mahsuplaşmada yalnız aylık net önemlidir (md. 26/20), gün içi saat önemli değildir. Yaz ayları bu sayıdan çok farklı olur; batarya günün sonunda bıraktığı doluluk düzeltilmedi.",
            "Tarife: EPDK 4 Nisan 2026 mesken tek terimli tablosu, vergiler hariç; tablo ikincil kaynaklardan alındı, dağıtım bedeli EPDK endeksiyle (Temmuz-Aralık 2026 aynı) örtüşüyor, enerji bedelleri ve veriş bedeli EPDK'dan doğrudan okunmadı. Vergiler (KDV, belediye payı vb.) eklenmedi: gerçek fatura daha yüksektir.",
            "Para değeri evlere özel: komşuya satış yasal değildir. 'Paylaşımlı' satırı yalnız ortak sayaç (tüketim birleştirme, md. 29) ya da kooperatif gibi yasal bir havuz kurulursa vardır; bugünkü hukukta her evin kazancı 'kendi sistemiyle' sütunudur.",
            "Saatlik mahsuplaşma (mesken dışı) hesaplanmadı: orada öğle fazlası akşam tüketimini karşılamaz ve bataryanın/yük kaydırmanın parası vardır. Mesken aylık rejimde yük kaydırma ve gün içi batarya faturaya para yazmaz.",
            "Depolamadan şebekeye verilen enerji için ödeme yapılmaz (Yönetmelik): bataryanın değeri şebekeye satış değil, kendi tüketimini karşılamaktır.",
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tariff_matches_the_published_table() {
        let t = Tariff::default();
        // EPDK 4 April 2026, kuruş/kWh, excluding taxes: low tier 291,8965, high tier 432,0708, net surplus 123,98
        assert!((t.low_kr() - 291.8965).abs() < 1e-9, "{}", t.low_kr());
        assert!((t.high_kr() - 432.0708).abs() < 1e-9, "{}", t.high_kr());
        assert!((t.surplus_kr() - 123.98).abs() < 1e-9, "{}", t.surplus_kr());
    }

    #[test]
    fn the_bill_is_continuous_at_the_tier_edge_and_surplus_pays_less_than_a_purchase_costs() {
        let t = Tariff::default();
        let below = t.bill_tl(t.tier_kwh_per_day - 1e-9);
        let above = t.bill_tl(t.tier_kwh_per_day + 1e-9);
        assert!((above - below).abs() < 1e-6);
        // 8 kWh/day for 30 days at 291,8965 kr = 700,55 TL
        assert!((t.bill_tl(8.0) - 700.55).abs() < 0.01, "{}", t.bill_tl(8.0));
        assert_eq!(t.bill_tl(0.0), 0.0);
        // a kWh of surplus earns less than half of what the cheapest kWh bought costs
        assert!(-t.bill_tl(-1.0) < 0.5 * t.bill_tl(1.0));
        // convex: the second tier makes the 10th kWh dearer than the 5th
        assert!(t.bill_tl(10.0) - t.bill_tl(9.0) > t.bill_tl(5.0) - t.bill_tl(4.0));
    }

    #[test]
    fn avoided_plus_surplus_is_the_whole_saving_of_the_own_system() {
        let days = [
            HomeDay { id: "A".into(), has_pv: true, load_kwh: 20.0, import_without_kwh: 12.0, export_without_kwh: 2.0, import_with_kwh: 11.0, export_with_kwh: 1.0, shared_out_kwh: 0.0, shared_in_kwh: 0.0 },
            HomeDay { id: "B".into(), has_pv: true, load_kwh: 9.0, import_without_kwh: 1.0, export_without_kwh: 6.0, import_with_kwh: 1.0, export_with_kwh: 3.0, shared_out_kwh: 3.0, shared_in_kwh: 0.0 },
            HomeDay { id: "C".into(), has_pv: false, load_kwh: 14.0, import_without_kwh: 14.0, export_without_kwh: 0.0, import_with_kwh: 11.0, export_with_kwh: 0.0, shared_out_kwh: 0.0, shared_in_kwh: 3.0 },
        ];
        let m = community(&days);
        for h in &m.homes {
            assert!((h.base_tl - h.own_tl - (h.avoided_tl + h.surplus_tl)).abs() < 1e-9, "{}", h.id);
        }
        // B nets a surplus and earns from it; C has no PV, so its own system saves nothing
        assert!(m.homes[1].surplus_tl > 0.0 && m.homes[0].surplus_tl == 0.0);
        assert!((m.homes[2].base_tl - m.homes[2].own_tl).abs() < 1e-9);
        // pooling moves 3 kWh of B's surplus to C: the group saves 3 x (what C avoids - what B would have been paid)
        assert!(m.sharing_gain_tl > 0.0);
        // the internal settlement only moves money between homes: it sums to zero, the giver is paid more than the grid
        // would pay (123,98 kr) and the taker still pays less than it avoided
        assert!(m.homes.iter().map(|h| h.settle_tl).sum::<f64>().abs() < 1e-9);
        assert!(m.homes[1].settle_tl < 0.0 && m.homes[2].settle_tl > 0.0);
        assert!(m.internal_price_kr > m.tariff.surplus_kr() && m.internal_price_kr < m.tariff.low_kr());
        assert!(m.homes[2].shared_tl < m.homes[2].own_tl, "the taker saves");
        assert!(m.margin_high_kr > m.margin_low_kr && m.margin_low_kr > 0.0);
        assert!(m.per_kwh.iter().any(|v| v.kr.is_none()), "selling to a neighbour must be listed as not allowed");
    }
}
