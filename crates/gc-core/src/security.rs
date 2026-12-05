//! Security analysis of the adaptive committee, beyond the single (N, f) point the experiment runs.
//!
//! Everything except the stake Monte Carlo is *exact* (hypergeometric expectations, no sampling), deterministic and cheap.
//! What it answers, each as a table:
//!
//! 1. **Design assumption vs. real attacker.** The committee is sized for an assumed attacker share; what happens when the real
//!    attacker is stronger?
//! 2. **Does the formula hold?** The hypergeometric capture probability is checked against a Monte Carlo draw of committees.
//! 3. **Unequal stake.** The experiment gives every validator one equal stake unit, which makes stake-weighted sampling uniform.
//!    With concentrated stake the committee must be larger; this table measures how much (Monte Carlo, stake-weighted sampling
//!    without replacement, failure = attacker stake in the committee reaches 1/3).
//! 4. **Attacker behaviour and the leader rule.** Silent nodes were the only fault modelled. Here equivocating (two conflicting
//!    signed votes) and invalid-signature nodes are costed, and so is a *leader* that fails (view change). The energy-aware
//!    rule picks the leader from public surplus numbers: if an attacker can make its claim the largest (spoofed claim, or
//!    attacker nodes on the best homes) it is elected first in every block, so every attacker in the committee costs one view
//!    change; with a hash-random order the expected number of failed leaders is only `b / (h + 1)`.
//!
//! Costs are counted (signatures verified, messages sent, view changes), not timed, so they do not depend on the machine.

use crate::consensus::{k_for_target, p_fail, ConsensusConfig};
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::Serialize;

fn ln_fact(n: usize) -> Vec<f64> {
    let mut t = vec![0.0; n + 1];
    for i in 1..=n {
        t[i] = t[i - 1] + (i as f64).ln();
    }
    t
}

/// P(b attackers in a uniformly drawn k-committee), N validators of which m are attackers.
pub fn pmf_malicious(n: usize, m: usize, k: usize) -> Vec<(usize, f64)> {
    let lf = ln_fact(n);
    let lc = |a: usize, b: usize| if b > a { f64::NEG_INFINITY } else { lf[a] - lf[b] - lf[a - b] };
    (0..=k.min(m))
        .filter(|&b| k - b <= n - m)
        .map(|b| (b, (lc(m, b) + lc(n - m, k - b) - lc(n, k)).exp()))
        .collect()
}

/// Messages of one clean block: pre-prepare + prepare + commit among the `s` voters, `h` of them honest, plus the certificate
/// to the `outside` nodes that are not in the committee.
fn clean_messages(s: usize, h: usize, outside: usize) -> f64 {
    ((s - 1) + 2 * h * (s - 1) + outside) as f64
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. design assumption vs. real attacker

#[derive(Clone, Debug, Serialize)]
pub struct MatrixRow {
    /// Attacker share the committee was sized for, and the k that gives.
    pub design_pct: f64,
    pub k: usize,
    /// For each real attacker share: capture probability. `None` risk never happens; `pbft_safe` is `m < n/3`.
    pub cells: Vec<MatrixCell>,
}

#[derive(Clone, Debug, Serialize)]
pub struct MatrixCell {
    pub actual_pct: f64,
    pub risk: f64,
    pub pbft_safe: bool,
}

fn matrix(n: usize, target: f64) -> Vec<MatrixRow> {
    let share = |p: f64| (n as f64 * p).round() as usize;
    [0.10, 0.20, 0.25, 0.30]
        .iter()
        .map(|&d| {
            let k = k_for_target(n, share(d), target);
            let cells = [0.10, 0.20, 0.25, 0.30, 0.33]
                .iter()
                .map(|&a| {
                    let m = share(a);
                    MatrixCell { actual_pct: a * 100.0, risk: p_fail(n, m, k), pbft_safe: 3 * m < n }
                })
                .collect();
            MatrixRow { design_pct: d * 100.0, k, cells }
        })
        .collect()
}

/// How k (and the message saving) scale with N at a fixed design attacker share.
#[derive(Clone, Debug, Serialize)]
pub struct ScaleRow {
    pub n: usize,
    pub k: usize,
    pub msgs_pbft: f64,
    pub msgs_green: f64,
    pub reduction_pct: f64,
}

fn scale(frac: f64, target: f64) -> Vec<ScaleRow> {
    [25usize, 50, 100, 200, 400]
        .iter()
        .map(|&n| {
            let m = (n as f64 * frac).round() as usize;
            let k = k_for_target(n, m, target);
            let pb = clean_messages(n, n - m, 0);
            let gr = clean_messages(k, k - (m * k / n), n - k);
            ScaleRow { n, k, msgs_pbft: pb, msgs_green: gr, reduction_pct: (1.0 - gr / pb) * 100.0 }
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------------------------------
// 2. formula vs. Monte Carlo

#[derive(Clone, Debug, Serialize)]
pub struct McCheck {
    pub n: usize,
    pub m: usize,
    pub k: usize,
    pub exact: f64,
    pub mc: f64,
    pub trials: usize,
    /// (mc − exact) / standard error: |z| < 3 means the formula and the simulation agree.
    pub z: f64,
}

fn mc_check(seed: u64) -> Vec<McCheck> {
    let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x51CE);
    let trials = 100_000usize;
    [(100usize, 30usize, 61usize), (100, 25, 61), (100, 33, 61), (100, 30, 40), (50, 12, 20), (200, 50, 80)]
        .iter()
        .map(|&(n, m, k)| {
            let mut idx: Vec<usize> = (0..n).collect();
            let mut hit = 0usize;
            for _ in 0..trials {
                // partial Fisher-Yates: the first k entries are a uniform k-subset; attackers are ids < m
                for i in 0..k {
                    let j = crate::random_index(&mut rng, i..n);
                    idx.swap(i, j);
                }
                let bad = idx[..k].iter().filter(|&&v| v < m).count();
                hit += (bad >= k.div_ceil(3)) as usize;
            }
            let exact = p_fail(n, m, k);
            let mc = hit as f64 / trials as f64;
            let se = (exact * (1.0 - exact) / trials as f64).sqrt().max(1.0 / trials as f64);
            McCheck { n, m, k, exact, mc, trials, z: (mc - exact) / se }
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------------------------------
// 3. unequal stake

#[derive(Clone, Debug, Serialize)]
pub struct StakeRow {
    pub label: String,
    /// Rank-size exponent of the stake distribution (0 = equal), and how the attacker's stake is placed.
    pub exponent: f64,
    pub placement: &'static str,
    pub attackers: usize,
    pub attacker_stake_pct: f64,
    /// Share of the total stake held by the five largest validators.
    pub top5_stake_pct: f64,
    /// Committee-capture probability at the equal-stake committee size `k_equal` (Monte Carlo estimate and 95 % upper bound).
    pub k_equal: usize,
    pub risk_at_k_equal: f64,
    pub risk_at_k_equal_upper95: f64,
    /// Smallest k on a grid whose upper 95 % bound is at or below `target_mc`; `None` if even the whole pool does not reach it.
    pub k_needed: Option<usize>,
    pub target_mc: f64,
    pub trials: usize,
}

/// Weighted sampling without replacement (Efraimidis-Spirakis keys) of k validators; failure if the attackers hold at least a
/// third of the committee's stake.
fn stake_risk(w: &[f64], bad: &[bool], k: usize, trials: usize, rng: &mut ChaCha8Rng) -> usize {
    let n = w.len();
    let mut key = vec![0.0f64; n];
    let mut idx: Vec<usize> = (0..n).collect();
    let mut failures = 0usize;
    for _ in 0..trials {
        for i in 0..n {
            // ln(u) / w: larger is more likely to be selected, probability proportional to w
            key[i] = rng.gen::<f64>().max(1e-300).ln() / w[i];
        }
        if k < n {
            idx.select_nth_unstable_by(k, |&a, &b| key[b].partial_cmp(&key[a]).unwrap());
        }
        let (mut total, mut attackers) = (0.0, 0.0);
        for &i in &idx[..k] {
            total += w[i];
            if bad[i] {
                attackers += w[i];
            }
        }
        failures += (attackers * 3.0 >= total) as usize;
    }
    failures
}

fn stake_rows(cfg: &ConsensusConfig, seed: u64) -> Vec<StakeRow> {
    let n = cfg.n;
    let share = cfg.malicious_frac;
    let k_equal = k_for_target(n, (n as f64 * share).round() as usize, cfg.target_risk);
    let trials = 8_000usize;
    let target_mc = 1e-3;
    let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x57A4E);
    let cases: [(f64, &'static str, &'static str); 5] = [
        (0.0, "rastgele", "Eşit stake (deneydeki varsayım)"),
        (0.5, "rastgele", "Hafif yoğun (s = 0,5), saldırgan rastgele"),
        (0.5, "en büyükler", "Hafif yoğun (s = 0,5), saldırgan en büyükler"),
        (1.0, "rastgele", "Yoğun (Zipf, s = 1), saldırgan rastgele"),
        (1.0, "en büyükler", "Yoğun (Zipf, s = 1), saldırgan en büyükler"),
    ];
    cases
        .iter()
        .map(|&(s, placement, label)| {
            let w: Vec<f64> = (0..n).map(|i| ((i + 1) as f64).powf(-s)).collect();
            let total: f64 = w.iter().sum();
            // attackers hold `share` of the total stake: take validators (random order or largest first) until they do
            let mut order: Vec<usize> = (0..n).collect();
            if placement == "rastgele" {
                for i in 0..n {
                    let j = crate::random_index(&mut rng, i..n);
                    order.swap(i, j);
                }
            }
            let (mut bad, mut held, mut count) = (vec![false; n], 0.0, 0usize);
            for &i in &order {
                if held >= share * total {
                    break;
                }
                bad[i] = true;
                held += w[i];
                count += 1;
            }
            let top5: f64 = w.iter().take(5).sum::<f64>() / total * 100.0;
            let up = |f: usize| (f as f64 + 3.0) / trials as f64; // rule of three keeps the bound honest when f = 0
            let f0 = stake_risk(&w, &bad, k_equal, trials, &mut rng);
            let mut k_needed = None;
            let mut k = k_equal;
            while k <= n {
                let f = if k == k_equal { f0 } else { stake_risk(&w, &bad, k, trials, &mut rng) };
                if up(f) <= target_mc {
                    k_needed = Some(k);
                    break;
                }
                if k == n {
                    break;
                }
                k = (k + 8).min(n);
            }
            StakeRow {
                label: label.to_string(),
                exponent: s,
                placement,
                attackers: count,
                attacker_stake_pct: held / total * 100.0,
                top5_stake_pct: top5,
                k_equal,
                risk_at_k_equal: f0 as f64 / trials as f64,
                risk_at_k_equal_upper95: up(f0),
                k_needed,
                target_mc,
                trials,
            }
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------------------------------
// 4. attacker behaviour and the leader rule

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Behaviour {
    /// No attacker at all (the clean baseline).
    None,
    /// Sends nothing.
    Silent,
    /// Sends one signature that does not verify; every receiver spends one verification to discard it.
    InvalidSig,
    /// Signs two conflicting votes (a provable offence); every receiver verifies both and discards them.
    Equivocate,
}

impl Behaviour {
    fn name(self) -> &'static str {
        match self {
            Behaviour::None => "Saldırgan yok (temiz)",
            Behaviour::Silent => "Sessiz",
            Behaviour::InvalidSig => "Geçersiz imza",
            Behaviour::Equivocate => "Çifte oy (equivocation)",
        }
    }
    /// Messages each attacker sends per phase to every other voter, and verifications each honest receiver spends on them.
    fn per_receiver(self) -> f64 {
        match self {
            Behaviour::None | Behaviour::Silent => 0.0,
            Behaviour::InvalidSig => 1.0,
            Behaviour::Equivocate => 2.0,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct BehaviourRow {
    pub behaviour: &'static str,
    pub mode: &'static str,
    /// Voters in a block (n for PBFT, k for the committee) and the expected number of attackers among them.
    pub voters: usize,
    pub e_attackers: f64,
    /// Probability the block is finalized (honest votes reach the quorum).
    pub finalized_pct: f64,
    /// Expected signature verifications and messages per block.
    pub e_verifications: f64,
    pub e_messages: f64,
    /// Verifications the honest nodes are forced to spend on the attackers' junk (invalid or conflicting votes), and that as a
    /// share of the block's other verifications.
    pub wasted_verifications: f64,
    pub wasted_pct: f64,
    /// Expected failed leaders (= view changes) per block when the leader order is random (hash-random / round robin).
    pub e_view_changes_random: f64,
    /// Added latency per block for those view changes (timeout = 3 x maximum network delay) and added messages.
    pub extra_latency_random_ms: f64,
    pub extra_messages_random: f64,
    /// The same when attackers always win the leader election (spoofed energy claim or attackers on the best homes). Only the
    /// energy-aware rule has such an input, so this is `None` for PBFT (round-robin primary).
    pub e_view_changes_spoofed: Option<f64>,
    pub extra_latency_spoofed_ms: Option<f64>,
    pub extra_messages_spoofed: Option<f64>,
}

fn behaviour_rows(cfg: &ConsensusConfig) -> Vec<BehaviourRow> {
    let (n, k) = (cfg.n, k_for_target(cfg.n, (cfg.n as f64 * cfg.malicious_frac).round() as usize, cfg.target_risk));
    let m = (n as f64 * cfg.malicious_frac).round() as usize;
    let timeout = 3.0 * cfg.delay_max_ms;
    let mut rows = Vec::new();
    for beh in [Behaviour::None, Behaviour::Silent, Behaviour::InvalidSig, Behaviour::Equivocate] {
        let m_eff = if beh == Behaviour::None { 0 } else { m };
        for (mode, s) in [("PBFT (tüm havuz)", n), ("GreenConsensus (komite)", k)] {
            // distribution of the number of attackers among the voters
            let dist: Vec<(usize, f64)> = if s == n { vec![(m_eff, 1.0)] } else { pmf_malicious(n, m_eff, k) };
            let q = 2 * s / 3 + 1;
            let outside = n - s;
            let c = beh.per_receiver();
            // only the energy-aware (Green) leader rule reads public surplus claims; PBFT rotates its primary
            let spoofable = s != n && beh != Behaviour::None;
            let (mut ver, mut msg, mut fin, mut vc_r, mut vc_s, mut e_b, mut junk) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
            for &(b, p) in &dist {
                let h = s - b;
                let hf = h as f64;
                let verifications = 2.0 * hf * ((hf - 1.0).max(0.0) + b as f64 * c);
                let messages = clean_messages(s, h, outside) + 2.0 * b as f64 * c * (s - 1) as f64;
                ver += p * verifications;
                junk += p * 2.0 * hf * b as f64 * c;
                msg += p * messages;
                fin += p * (h >= q) as usize as f64;
                e_b += p * b as f64;
                // a failed leader costs one view change; random order: E = b / (h + 1), attackers always first: E = b
                vc_r += p * (b as f64 / (hf + 1.0));
                vc_s += p * b as f64;
            }
            // each view change: s view-change messages to the next leader and s - 1 new-view messages
            let vc_msgs = (2 * s - 1) as f64;
            rows.push(BehaviourRow {
                behaviour: beh.name(),
                mode,
                voters: s,
                e_attackers: e_b,
                finalized_pct: fin * 100.0,
                e_verifications: ver,
                e_messages: msg,
                wasted_verifications: junk,
                wasted_pct: if ver > junk { junk / (ver - junk) * 100.0 } else { 0.0 },
                e_view_changes_random: vc_r,
                extra_latency_random_ms: vc_r * timeout,
                extra_messages_random: vc_r * vc_msgs,
                e_view_changes_spoofed: spoofable.then_some(vc_s),
                extra_latency_spoofed_ms: spoofable.then_some(vc_s * timeout),
                extra_messages_spoofed: spoofable.then_some(vc_s * vc_msgs),
            });
        }
    }
    rows
}

// ---------------------------------------------------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize)]
pub struct SecurityReport {
    pub n: usize,
    pub m: usize,
    pub k: usize,
    pub target_risk: f64,
    pub design_pct: f64,
    pub matrix: Vec<MatrixRow>,
    pub scale: Vec<ScaleRow>,
    /// Only with `with_mc`.
    pub mc_check: Vec<McCheck>,
    pub stake: Vec<StakeRow>,
    pub behaviours: Vec<BehaviourRow>,
    pub timeout_ms: f64,
    pub notes: Vec<&'static str>,
}

/// `with_mc = false` skips the two Monte Carlo tables (they take a second or so): the exact tables are always computed.
pub fn analyse(cfg: &ConsensusConfig, seed: u64, with_mc: bool) -> SecurityReport {
    let m = (cfg.n as f64 * cfg.malicious_frac).round() as usize;
    SecurityReport {
        n: cfg.n,
        m,
        k: k_for_target(cfg.n, m, cfg.target_risk),
        target_risk: cfg.target_risk,
        design_pct: cfg.malicious_frac * 100.0,
        matrix: matrix(cfg.n, cfg.target_risk),
        scale: scale(cfg.malicious_frac, cfg.target_risk),
        mc_check: if with_mc { mc_check(seed) } else { vec![] },
        stake: if with_mc { stake_rows(cfg, seed) } else { vec![] },
        behaviours: behaviour_rows(cfg),
        timeout_ms: 3.0 * cfg.delay_max_ms,
        notes: vec![
            "Maliyetler sayılır (doğrulanan imza, mesaj, görünüm değişikliği), zamanlanmaz; makineye bağlı değildir.",
            "Görünüm değişikliği: lider çökünce ya da hileli davranınca yeni lider seçilir; zaman aşımı = 3 × en büyük ağ gecikmesi (model).",
            "Sahte beyan: enerji farkındalıklı kural lideri herkese açık güneş fazlası sayılarından seçer; saldırgan beyanını en büyük yaparsa (ya da düğümleri en iyi evlerdeyse) her blokta ilk o seçilir. Çözüm: beyan yerine sayaç imzalı ölçüm ya da en iyi birkaç adaydan hash-rastgele seçim.",
            "Eşitsiz stake: Monte Carlo (ağırlıklı örnekleme, iadesiz), hata = saldırgan stake'i komite stake'inin 1/3'ünü bulur; üst sınır üç kuralıyla (0 olayda 3/denemeler).",
            "Seçimden sonra düğüm ele geçiren uyarlanabilir saldırgan ve ağ bölünmesi hâlâ modellenmedi.",
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey, Verifier};

    fn cfg() -> ConsensusConfig {
        ConsensusConfig::default()
    }

    #[test]
    fn the_attacker_count_distribution_is_a_distribution_with_the_right_mean() {
        let d = pmf_malicious(100, 20, 61);
        let total: f64 = d.iter().map(|x| x.1).sum();
        assert!((total - 1.0).abs() < 1e-9);
        let mean: f64 = d.iter().map(|&(b, p)| b as f64 * p).sum();
        assert!((mean - 61.0 * 20.0 / 100.0).abs() < 1e-9, "{mean}");
    }

    #[test]
    fn the_hypergeometric_formula_matches_a_monte_carlo_draw() {
        for c in mc_check(7) {
            assert!(c.z.abs() < 4.0, "n={} m={} k={}: exact {} mc {} z {}", c.n, c.m, c.k, c.exact, c.mc, c.z);
        }
    }

    #[test]
    fn a_stronger_attacker_than_assumed_raises_the_risk_and_pbft_stays_safe_below_a_third() {
        let rows = matrix(100, 1e-6);
        for r in &rows {
            // risk never falls as the real attacker grows
            assert!(r.cells.windows(2).all(|w| w[1].risk >= w[0].risk - 1e-15), "design {}: {:?}", r.design_pct, r.cells);
            // at or below the design assumption the target holds
            for c in r.cells.iter().filter(|c| c.actual_pct <= r.design_pct + 1e-9) {
                assert!(c.risk <= 1e-6 + 1e-12, "design {} actual {}: {}", r.design_pct, c.actual_pct, c.risk);
            }
            // PBFT tolerates up to n/3 - 1 = 33 of 100
            assert!(r.cells.iter().all(|c| c.pbft_safe));
        }
        let k20 = rows.iter().find(|r| r.design_pct == 20.0).unwrap();
        assert!(k20.cells.iter().find(|c| c.actual_pct == 30.0).unwrap().risk > 0.05, "20 % design is badly exposed at 30 %");
        assert!(rows[0].k < k20.k && k20.k < rows[3].k, "a larger assumed attacker needs a larger committee");
    }

    #[test]
    fn the_committee_grows_slower_than_the_pool_so_the_saving_grows_with_n() {
        let s = scale(0.2, 1e-6);
        assert!(s.windows(2).all(|w| w[1].reduction_pct > w[0].reduction_pct), "{s:?}");
        assert!(s.last().unwrap().k < s.last().unwrap().n);
    }

    #[test]
    fn equal_stake_is_safe_and_concentrated_stake_with_whale_attackers_is_not() {
        let rows = stake_rows(&cfg(), 7);
        let equal = &rows[0];
        assert_eq!(equal.attackers, 20);
        assert_eq!(equal.risk_at_k_equal, 0.0, "equal stake, 20 attackers, k = 61: capture needs 21");
        let whales = rows.iter().find(|r| r.exponent == 1.0 && r.placement == "en büyükler").unwrap();
        assert!(whales.attackers < 5, "a few whales hold 20 % of the stake: {}", whales.attackers);
        assert!(whales.attacker_stake_pct >= 20.0);
        assert!(whales.k_needed.map(|k| k >= whales.k_equal).unwrap_or(true));
        // every row hits its target by the pool size at the latest (attackers hold < 1/3 of the whole pool)
        assert!(rows.iter().all(|r| r.k_needed.is_some()), "{rows:?}");
    }

    #[test]
    fn invalid_signatures_and_equivocation_cost_honest_nodes_more_than_silence() {
        let rows = behaviour_rows(&cfg());
        let get = |b: &str, m: &str| rows.iter().find(|r| r.behaviour.starts_with(b) && r.mode.starts_with(m)).unwrap();
        for mode in ["PBFT", "Green"] {
            let (s, i, e) = (get("Sessiz", mode), get("Geçersiz", mode), get("Çifte", mode));
            assert!(e.e_verifications > i.e_verifications && i.e_verifications > s.e_verifications, "{mode}");
            assert_eq!(s.wasted_verifications, 0.0, "silence wastes nobody's time");
            assert!((e.wasted_verifications - 2.0 * i.wasted_verifications).abs() < 1e-6, "two conflicting votes cost twice one bad signature");
        }
        // equivocation makes the attack expensive for the big pool in absolute terms
        assert!(get("Çifte", "PBFT").e_verifications > get("Çifte", "Green").e_verifications);
        // the clean rows have no failed leaders
        assert_eq!(get("Saldırgan yok", "Green").e_view_changes_random, 0.0);
        // PBFT has no energy claims to spoof
        assert!(get("Sessiz", "PBFT").e_view_changes_spoofed.is_none() && get("Sessiz", "Green").e_view_changes_spoofed.is_some());
    }

    #[test]
    fn a_spoofed_energy_claim_costs_far_more_view_changes_than_a_random_leader_order() {
        let rows = behaviour_rows(&cfg());
        let g = rows.iter().find(|r| r.behaviour == "Sessiz" && r.mode.starts_with("Green")).unwrap();
        assert!((g.e_attackers - 61.0 * 0.2).abs() < 1e-6);
        assert!(g.e_view_changes_random < 0.5, "random order: b/(h+1) ≈ 0.24, got {}", g.e_view_changes_random);
        let sp = g.e_view_changes_spoofed.unwrap();
        assert!((sp - g.e_attackers).abs() < 1e-9, "spoofed: every attacker leads before an honest node");
        assert!(g.extra_latency_spoofed_ms.unwrap() > 20.0 * g.extra_latency_random_ms);
    }

    #[test]
    fn the_modelled_attacker_behaviours_are_real_with_ed25519() {
        // equivocation is provable: two valid signatures from one key on conflicting votes of the same phase
        let key = SigningKey::from_bytes(&[9u8; 32]);
        let vk = key.verifying_key();
        let (a, b) = (b"phase1|block A|V7".as_slice(), b"phase1|block B|V7".as_slice());
        let (sa, sb) = (key.sign(a), key.sign(b));
        assert!(vk.verify(a, &sa).is_ok() && vk.verify(b, &sb).is_ok(), "both votes verify: a receiver holds proof of equivocation");
        // an invalid signature costs a verification and is rejected
        let forged = key.sign(b"something else");
        assert!(vk.verify(a, &forged).is_err());
    }

    #[test]
    fn the_report_without_monte_carlo_is_cheap_and_exact_parts_are_filled() {
        let r = analyse(&cfg(), 7, false);
        assert!(r.mc_check.is_empty() && r.stake.is_empty());
        assert_eq!((r.n, r.m, r.k), (100, 20, 61));
        assert_eq!(r.matrix.len(), 4);
        assert_eq!(r.behaviours.len(), 8);
        assert!(r.behaviours.iter().all(|b| b.finalized_pct > 99.99), "20 % attackers never stall the committee at design k");
    }
}
