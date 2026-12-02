//! A leader-centric linear BFT reference (HotStuff-style, three voting phases) and the cost of checking a certificate.
//!
//! Why: the PBFT reference sends O(n²) messages, so *any* smaller quorum looks good against it. Modern BFT protocols already
//! avoid the n² by routing votes through the leader. Fair questions therefore are: how does the committee compare with a
//! linear protocol, and how much of its saving survives once the nodes outside the committee check the certificate?
//!
//! One round (basic HotStuff, honest leader, no view change: the same favour the other two modes get):
//!   proposal to all, then three phases of { votes to the leader, quorum certificate (QC) from the leader to all }.
//! Ed25519 signatures cannot be aggregated, so a QC is q signatures and every replica verifies all q: that is real work and
//! it is measured. With an aggregate scheme (BLS, threshold) a replica verifies one aggregate instead; we have no such
//! library here, so that variant is a **model** in units of one Ed25519 verification (`AGG_UNITS`, an assumption).

use crate::consensus::{qth, vote_msg, Pool};
use ed25519_dalek::{Signature, Signer, Verifier};
use rand::Rng;
use rand_chacha::ChaCha8Rng;
use serde::{Deserialize, Serialize};
use web_time::Instant;

/// Assumed cost of verifying one aggregate (BLS-style) signature, as a multiple of one Ed25519 verification. Pairing-based
/// verification is an order of magnitude or more slower than Ed25519; the exact factor depends on the library and CPU and was
/// not measured here, so the model reports a range instead of one number.
pub const AGG_UNITS: [f64; 3] = [10.0, 20.0, 30.0];

#[derive(Clone, Debug, Serialize)]
pub struct LinearResult {
    pub messages: u64,
    /// All signature verifications of the round, and the part the leader does alone.
    pub verifications: u64,
    pub leader_verifications: u64,
    pub latency_ms: f64,
    pub finalized: bool,
    pub cpu_ms: f64,
}

impl Pool {
    /// One HotStuff-style round with real Ed25519 (`sign = true`) or SHA-256 stand-ins.
    pub fn run_linear_round(&self, block: &[u8; 32], rng: &mut ChaCha8Rng, sign: bool) -> LinearResult {
        let n = self.cfg.n;
        let honest: Vec<u16> = (0..n as u16).filter(|&v| !self.validators[v as usize].malicious).collect();
        let h = honest.len();
        let q = 2 * n / 3 + 1;
        // the first honest node in hash order leads (a malicious primary would cost a view change; not charged here)
        let leader = honest[block[2] as usize % h.max(1)];

        let t0 = Instant::now();
        let (mut acc, mut verifications, mut leader_verifications) = (0u8, 0u64, 0u64);
        for phase in 1..=3u8 {
            let sigs: Vec<(u16, Signature)> = if sign {
                honest.iter().map(|&v| (v, self.keys[v as usize].sign(&vote_msg(phase, block, v)))).collect()
            } else {
                vec![]
            };
            if sign {
                // the leader checks every other vote
                for (snd, sig) in sigs.iter().filter(|(s, _)| *s != leader) {
                    acc ^= self.vkeys[*snd as usize].verify(&vote_msg(phase, block, *snd), sig).is_ok() as u8;
                    verifications += 1;
                    leader_verifications += 1;
                }
                // the QC is the first q signatures; every other honest replica verifies all of them
                for _ in honest.iter().filter(|&&r| r != leader) {
                    for (snd, sig) in sigs.iter().take(q) {
                        acc ^= self.vkeys[*snd as usize].verify(&vote_msg(phase, block, *snd), sig).is_ok() as u8;
                        verifications += 1;
                    }
                }
            } else {
                for _ in 1..h {
                    acc ^= vote_msg(phase, block, leader)[0];
                    verifications += 1 + q as u64;
                }
                leader_verifications += (h as u64).saturating_sub(1);
            }
        }
        std::hint::black_box(acc);
        let cpu_ms = t0.elapsed().as_secs_f64() * 1000.0;

        // proposal + 3 x (votes to the leader + QC to everyone)
        let messages = (n - 1) as u64 + 3 * ((h - 1) + (n - 1)) as u64;

        // latency: proposal delay; per phase the leader waits for q - 1 other votes, then the QC travels one hop.
        // The serial CPU path is the leader checking h - 1 votes, then one replica checking q signatures (replicas work in parallel).
        let (dmin, dmax) = (self.cfg.delay_min_ms, self.cfg.delay_max_ms);
        let mut lat = rng.gen_range(dmin..dmax);
        for _ in 0..3 {
            let votes: Vec<f64> = (0..h.saturating_sub(1)).map(|_| rng.gen_range(dmin..dmax)).collect();
            lat += qth(votes, (q - 1).min(h.saturating_sub(1)).max(1));
            lat += rng.gen_range(dmin..dmax);
        }
        let crit = 3.0 * ((h.saturating_sub(1)) + q) as f64;
        lat += cpu_ms * (crit / verifications.max(1) as f64);
        let finalized = h >= q;
        LinearResult { messages, verifications, leader_verifications, latency_ms: if finalized { lat } else { f64::INFINITY }, finalized, cpu_ms }
    }
}

/// Measured per-block averages of the linear reference (one block per paired chunk: it costs about as much as PBFT).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LinearStats {
    pub blocks: usize,
    pub messages_per_block: f64,
    pub verifications_per_block: f64,
    /// Share of the verification work the leader does alone (the ceiling for an energy-aware leader rule here).
    pub leader_share_pct: f64,
    pub latency_ms_mean: f64,
    pub latency_ms_p95: f64,
    pub finalized_pct: f64,
    pub cpu_ms_per_block: f64,
}

/// Everything the experiment adds to answer "is the PBFT reference fair?".
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Baselines {
    /// Green: what the nodes outside the committee spend checking the certificate, per block (measured).
    pub cert_verifications_per_block: f64,
    pub cert_cpu_ms_per_block: f64,
    /// Green with that work included, against the committee-only figure of the main table.
    pub green_with_cert_cpu_ms_per_block: f64,
    pub green_with_cert_verifications_per_block: f64,
    /// Paired reduction of CPU time against PBFT with the certificate checks included (percent, positive = less work).
    pub green_with_cert_reduction_pct: Option<crate::consensus::Stat>,
    pub linear: LinearStats,
    /// Paired reduction of the linear reference against PBFT (percent; negative = the linear reference does MORE work).
    pub linear_cpu_vs_pbft_pct: Option<crate::consensus::Stat>,
    /// Model: the same protocol with aggregate signatures, three assumed pairing costs.
    pub aggregate: Vec<AggregateRow>,
}

/// The aggregate-signature variant in units of one Ed25519 verification, per block (model).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AggregateRow {
    /// Assumed cost of one aggregate verification, in Ed25519 verifications.
    pub units: f64,
    /// Verification work per block in Ed25519-verification equivalents: per phase the leader checks one aggregate of the
    /// shares and every other replica checks one aggregate QC.
    pub verification_units: f64,
    /// Share of that work the leader does (the most an energy-aware leader rule could shift).
    pub leader_share_pct: f64,
    /// Against the measured Green and PBFT verification counts.
    pub vs_green_pct: f64,
    pub vs_pbft_pct: f64,
}

pub fn aggregate_model(n: usize, m: usize, green_verifications: f64, pbft_verifications: f64) -> Vec<AggregateRow> {
    let h = (n - m) as f64;
    AGG_UNITS
        .iter()
        .map(|&c| {
            let leader = 3.0 * c;
            let replicas = 3.0 * (h - 1.0) * c;
            let total = leader + replicas;
            AggregateRow {
                units: c,
                verification_units: total,
                leader_share_pct: leader / total * 100.0,
                vs_green_pct: (total / green_verifications - 1.0) * 100.0,
                vs_pbft_pct: (total / pbft_verifications - 1.0) * 100.0,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::consensus::{ConsensusConfig, Mode};
    use rand::SeedableRng;
    use sha2::{Digest, Sha256};

    fn small() -> Pool {
        // a small pool: real Ed25519 in a debug build is slow
        Pool::new(ConsensusConfig { n: 30, ..ConsensusConfig::default() }, 7, 20)
    }

    #[test]
    fn linear_messages_grow_with_n_not_n_squared_and_verifications_match_the_protocol() {
        let p = small();
        let mut rng = ChaCha8Rng::seed_from_u64(3);
        let block: [u8; 32] = Sha256::digest(b"lin").into();
        let r = p.run_linear_round(&block, &mut rng, true);
        let (n, h) = (30u64, 24u64); // 6 attackers (20 %)
        assert_eq!(r.messages, (n - 1) + 3 * ((h - 1) + (n - 1)));
        let q = 2 * 30 / 3 + 1;
        // per phase: the leader checks h - 1 votes, each of the other h - 1 replicas checks q signatures
        assert_eq!(r.verifications, 3 * ((h - 1) + (h - 1) * q as u64));
        assert_eq!(r.leader_verifications, 3 * (h - 1));
        assert!(r.finalized && r.latency_ms.is_finite());
        let pbft = p.run_round(Mode::Pbft, &block, &[], &mut rng, false);
        assert!(r.messages < pbft.messages / 4, "linear {} vs pbft {}", r.messages, pbft.messages);
    }

    #[test]
    fn the_green_certificate_costs_the_nodes_outside_the_committee_q_checks_each() {
        let p = small();
        let mut rng = ChaCha8Rng::seed_from_u64(5);
        let block: [u8; 32] = Sha256::digest(b"cert").into();
        let g = p.run_round(Mode::Green, &block, &[], &mut rng, true);
        let q = 2 * g.k / 3 + 1;
        let inside: std::collections::HashSet<u16> = g.committee.iter().copied().collect();
        let outside_honest = (0..30u16).filter(|v| !inside.contains(v) && !p.validators[*v as usize].malicious).count() as u64;
        assert_eq!(g.cert_verifications, outside_honest * q as u64);
        assert!(g.cert_cpu_ms >= 0.0);
        // PBFT has no outside nodes
        let pb = p.run_round(Mode::Pbft, &block, &[], &mut rng, true);
        assert_eq!(pb.cert_verifications, 0);
    }

    #[test]
    fn the_aggregate_model_is_linear_in_the_pairing_cost_and_the_leader_share_is_one_over_h() {
        let rows = aggregate_model(100, 20, 4841.0, 12640.0);
        assert_eq!(rows.len(), 3);
        for r in &rows {
            assert!((r.leader_share_pct - 100.0 / 80.0).abs() < 1e-9, "leader does 1/h of the work: {}", r.leader_share_pct);
            assert!((r.verification_units - 3.0 * 80.0 * r.units).abs() < 1e-9);
        }
        assert!(rows[0].verification_units < rows[1].verification_units && rows[1].verification_units < rows[2].verification_units);
        // at 10 units the aggregate variant is cheaper than Green, at 30 it is dearer: the answer depends on the assumption
        assert!(rows[0].vs_green_pct < 0.0 && rows[2].vs_green_pct > 0.0);
    }
}
