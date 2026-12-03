//! Scale analysis: how large is the consensus's own energy next to the energy it records, and when does the saving matter?
//!
//! The experiment gives the CPU time of a block (all validators' work summed, measured in one process) and the number of
//! signature verifications behind it, so one verification costs `unit_us`. From that and closed-form verification counts the
//! CPU work is scaled to other pool sizes and block rates. **Energy** needs a power figure; RAPL was not available, so two
//! assumed powers for a busy core are used (a low-power gateway and a laptop-class core) and everything is labelled an
//! assumption. Network, memory and radio energy are not included.
//!
//! The answer it is built to give: at the demo's size (100 validators on 20 homes, a block every 15 minutes) the consensus uses
//! a vanishing share of the energy being managed, and far less than the validators' idle draw; the committee's saving only
//! becomes visible at much larger pools and much higher block rates, where the n² verification load also decides whether
//! the validators can keep up at all.

use crate::consensus::{k_for_target, ExperimentResult};
use serde::Serialize;

/// Assumed draw of one busy CPU core: a low-power home gateway and a laptop-class core (W). Not measured (no RAPL).
pub const ACTIVE_W: [f64; 2] = [2.0, 10.0];
/// Assumed idle draw of one always-on validator device (W).
pub const IDLE_W: f64 = 2.0;
/// Validators per home, as simulated (100 validators on 20 homes).
pub const VALIDATORS_PER_HOME: f64 = 5.0;
const ATTACKER_SHARE: f64 = 0.2;
const TARGET_RISK: f64 = 1e-6;

#[derive(Clone, Debug, Serialize)]
pub struct ScaleRow {
    pub label: String,
    pub n: usize,
    pub k: usize,
    pub blocks_per_day: f64,
    pub homes: f64,
    /// Energy the community consumes per day (what the ledger records), scaled from the simulated 20 homes.
    pub managed_kwh_day: f64,
    /// CPU seconds per day, all validators together.
    pub pbft_cpu_s_day: f64,
    pub green_cpu_s_day: f64,
    /// Energy per day (Wh) at the low / high assumed core power.
    pub pbft_wh_day: [f64; 2],
    pub green_wh_day: [f64; 2],
    pub saving_wh_day: [f64; 2],
    /// Consensus energy as parts per million of the managed energy (PBFT, at the low / high power).
    pub pbft_ppm_of_managed: [f64; 2],
    /// Idle draw of all validator devices (Wh/day) and the saving as a share of it (%).
    pub idle_wh_day: f64,
    pub saving_vs_idle_pct: [f64; 2],
    /// Share of one core each validator needs on average to keep up with the block rate (%).
    pub pbft_busy_pct: f64,
    pub green_busy_pct: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ScaleAnalysis {
    /// Cost of one signature verification (including its share of signing) on the machine that ran the experiment (us).
    pub unit_us: f64,
    pub active_w: [f64; 2],
    pub idle_w: f64,
    pub rows: Vec<ScaleRow>,
    pub notes: Vec<&'static str>,
}

/// Signature verifications per block, all voters together: every honest voter checks every other honest voter's vote, twice.
fn verifications(honest: usize) -> f64 {
    let h = honest as f64;
    2.0 * h * (h - 1.0).max(0.0)
}

fn row(label: &str, n: usize, blocks_per_day: f64, e: &ExperimentResult, unit_us: f64, community_kwh_day: f64, homes_sim: usize, measured: bool) -> ScaleRow {
    let m = (n as f64 * ATTACKER_SHARE).round() as usize;
    let k = if measured { e.k } else { k_for_target(n, m, TARGET_RISK) };
    // CPU seconds per block, all validators: the demo row uses the measured CPU time, the scaled rows the closed form
    // Green includes the certificate checks of the nodes outside the committee (q signatures each), as measured in the experiment
    let (pbft_s, green_s) = if measured {
        (e.pbft.cpu_ms_per_block / 1000.0, e.baselines.green_with_cert_cpu_ms_per_block / 1000.0)
    } else {
        let hc = k - (m * k / n);
        let q = (2 * k / 3 + 1) as f64;
        let outside_honest = (n - k) as f64 * (1.0 - ATTACKER_SHARE);
        (verifications(n - m) * unit_us / 1e6, (verifications(hc) + outside_honest * q) * unit_us / 1e6)
    };
    let (pbft_day, green_day) = (pbft_s * blocks_per_day, green_s * blocks_per_day);
    let wh = |cpu_s: f64| [cpu_s * ACTIVE_W[0] / 3600.0, cpu_s * ACTIVE_W[1] / 3600.0];
    let (pw, gw) = (wh(pbft_day), wh(green_day));
    let homes = n as f64 / VALIDATORS_PER_HOME;
    let managed = community_kwh_day / homes_sim.max(1) as f64 * homes;
    let idle_wh_day = n as f64 * IDLE_W * 24.0;
    let interval_s = 86_400.0 / blocks_per_day;
    ScaleRow {
        label: label.to_string(),
        n,
        k,
        blocks_per_day,
        homes,
        managed_kwh_day: managed,
        pbft_cpu_s_day: pbft_day,
        green_cpu_s_day: green_day,
        pbft_wh_day: pw,
        green_wh_day: gw,
        saving_wh_day: [pw[0] - gw[0], pw[1] - gw[1]],
        pbft_ppm_of_managed: [pw[0] / (managed * 1000.0) * 1e6, pw[1] / (managed * 1000.0) * 1e6],
        idle_wh_day,
        saving_vs_idle_pct: [(pw[0] - gw[0]) / idle_wh_day * 100.0, (pw[1] - gw[1]) / idle_wh_day * 100.0],
        pbft_busy_pct: pbft_s / n as f64 / interval_s * 100.0,
        green_busy_pct: green_s / n as f64 / interval_s * 100.0,
    }
}

/// `community_kwh_day`: what the simulated community of `homes_sim` homes consumes per day.
pub fn scale_analysis(e: &ExperimentResult, community_kwh_day: f64, homes_sim: usize) -> ScaleAnalysis {
    let unit_us = if e.pbft.verifications_per_block > 0.0 { e.pbft.cpu_ms_per_block * 1000.0 / e.pbft.verifications_per_block } else { 0.0 };
    let rows = vec![
        row(&format!("Bu demo: N = {}, 15 dk blok", e.n), e.n, 96.0, e, unit_us, community_kwh_day, homes_sim, true),
        row("10 kat büyük: N = 1 000, 15 dk blok", 1_000, 96.0, e, unit_us, community_kwh_day, homes_sim, false),
        row("N = 1 000, 10 sn blok", 1_000, 8_640.0, e, unit_us, community_kwh_day, homes_sim, false),
        row("N = 10 000, 1 sn blok", 10_000, 86_400.0, e, unit_us, community_kwh_day, homes_sim, false),
    ];
    ScaleAnalysis {
        unit_us,
        active_w: ACTIVE_W,
        idle_w: IDLE_W,
        rows,
        notes: vec![
            "Enerji = CPU saniyesi × VARSAYILAN çekirdek gücü (2 W düşük güçlü ağ geçidi, 10 W dizüstü sınıfı). RAPL ölçümü olmadığı için güç ölçülmedi; yalnızca CPU süresi ölçüldü.",
            "Ağ, bellek ve radyo enerjisi dahil değil. Mesaj sayısı azaldığı için gerçek ağda tasarruf daha büyük olabilir; ölçülmedi.",
            "Büyük ölçek satırları (N ≥ 1 000) ölçülmedi, ölçülen birim doğrulama maliyetiyle kapalı formülden ölçeklendi (n² büyümesi); k hedef riskten hesaplanır. Green satırları komite dışı düğümlerin sertifika doğrulamasını içerir; görünüm değişikliği dahil değil.",
            "Yönetilen enerji = simüle topluluğun günlük tüketimi, ev sayısına orantılı ölçeklenmiş (5 doğrulayıcı/ev).",
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::consensus::{ModeStats, Mode};

    fn stats(mode: Mode, k: usize, ver: f64, cpu_ms: f64) -> ModeStats {
        ModeStats { mode, k, messages_per_block: 0.0, verifications_per_block: ver, latency_ms_mean: 0.0, latency_ms_p95: 0.0, finalized_pct: 100.0, cpu_ms_per_block: cpu_ms, wall_s: 0.0, energy_j_per_block: None, energy_net_j_per_block: None }
    }

    fn fake() -> ExperimentResult {
        // the measured shape of a native run: PBFT 12 640 verifications in 453 ms, Green 4 800 in 171 ms
        ExperimentResult {
            blocks: 10,
            txs_per_block: 50,
            n: 100,
            m: 20,
            k: 61,
            p_fail: 0.0,
            signature: "Ed25519".into(),
            rapl: crate::rapl::status(),
            idle_w: None,
            pbft: stats(Mode::Pbft, 100, 12_640.0, 453.0),
            green: stats(Mode::Green, 61, 4_800.0, 171.0),
            cpu_reduction_pct: None,
            baselines: crate::linear::Baselines {
                cert_verifications_per_block: 1_250.0,
                cert_cpu_ms_per_block: 44.0,
                green_with_cert_cpu_ms_per_block: 215.0,
                green_with_cert_verifications_per_block: 6_050.0,
                green_with_cert_reduction_pct: None,
                linear: crate::linear::LinearStats { blocks: 6, messages_per_block: 633.0, verifications_per_block: 16_116.0, leader_share_pct: 1.5, latency_ms_mean: 419.0, latency_ms_p95: 460.0, finalized_pct: 100.0, cpu_ms_per_block: 571.0 },
                linear_cpu_vs_pbft_pct: None,
                aggregate: vec![],
            },
            energy_reduction_pct: None,
            leader: crate::consensus::LeaderAblation {
                blocks: 480,
                surplus_blocks: 180,
                aware_on_surplus_pct: 37.5,
                random_on_surplus_pct: 16.4,
                aware_on_surplus_day_pct: Some(100.0),
                random_on_surplus_day_pct: Some(44.0),
                unit: crate::consensus::UnitCosts { sign_us: 19.0, verify_us: 43.0, hash_us: 1.4 },
                leader_duty_us: 40.0,
                leader_share_pct: 0.02,
                work_shift_pp: 0.004,
            },
            note: String::new(),
        }
    }

    #[test]
    fn at_the_demo_size_the_consensus_energy_is_a_vanishing_share_of_what_it_records() {
        let a = scale_analysis(&fake(), 800.0, 20);
        let demo = &a.rows[0];
        assert_eq!(demo.n, 100);
        assert!((demo.managed_kwh_day - 800.0).abs() < 1e-6, "{}", demo.managed_kwh_day);
        // 453 ms x 96 blocks = 43.5 s of CPU a day = 0.024 Wh at 2 W: parts per billion of 800 kWh
        assert!((demo.pbft_cpu_s_day - 43.488).abs() < 1e-3);
        assert!(demo.pbft_ppm_of_managed[1] < 1.0, "far below one part per million: {:?}", demo.pbft_ppm_of_managed);
        // and the validators' idle draw is orders of magnitude larger than the whole saving
        assert!(demo.saving_vs_idle_pct[1] < 0.01, "{:?}", demo.saving_vs_idle_pct);
        assert!(demo.saving_wh_day[0] > 0.0 && demo.saving_wh_day[1] > demo.saving_wh_day[0]);
    }

    #[test]
    fn pbft_work_grows_with_n_squared_and_the_committee_keeps_it_manageable() {
        let a = scale_analysis(&fake(), 800.0, 20);
        let (r1000, r10k) = (&a.rows[1], &a.rows[3]);
        // same block rate as the demo, ten times the pool: about 100 times the CPU work per block for PBFT
        let demo = &a.rows[0];
        let ratio = r1000.pbft_cpu_s_day / demo.pbft_cpu_s_day;
        assert!((ratio - 100.0).abs() < 8.0, "n² scaling, got {ratio}");
        assert!(r1000.green_cpu_s_day < r1000.pbft_cpu_s_day / 5.0, "committee is far cheaper at N = 1000");
        // at N = 10 000 and a block per second PBFT keeps every validator about half busy; the committee needs a tiny share
        assert!(r10k.pbft_busy_pct > 30.0, "{}", r10k.pbft_busy_pct);
        assert!(r10k.green_busy_pct < 5.0 && r10k.green_busy_pct * 10.0 < r10k.pbft_busy_pct, "{}", r10k.green_busy_pct);
        assert!(r10k.k < 500 && r10k.k > 100, "k = {}", r10k.k);
    }

    #[test]
    fn the_saving_only_overtakes_the_idle_draw_at_extreme_scale() {
        let a = scale_analysis(&fake(), 800.0, 20);
        assert!(a.rows[0].saving_vs_idle_pct[1] < 1.0);
        assert!(a.rows[3].saving_vs_idle_pct[1] > 100.0, "at 10 000 validators and 1 s blocks the saving exceeds the idle draw: {:?}", a.rows[3].saving_vs_idle_pct);
    }
}
