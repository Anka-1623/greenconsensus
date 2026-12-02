//! Consensus lab: PBFT-style reference (all n validators) vs GreenConsensus adaptive committee (k of n).
//!
//! Security weight comes only from stake. Every validator holds one equal stake unit, so stake-weighted
//! sampling is uniform sampling and the committee-failure probability is exactly hypergeometric.
//! Energy only decides the duty (leader/aggregator) among already-selected committee members:
//! the member hosted on the home with the largest current solar surplus leads.

use crate::rapl;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand::seq::SliceRandom;
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::Duration;
// web_time::Instant is std's Instant natively and performance.now() in the browser (std's panics there)
use web_time::Instant;

#[derive(Clone, Debug, Serialize)]
pub struct Validator {
    pub id: u16,
    pub stake: f64,
    pub host: usize,
    pub malicious: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConsensusConfig {
    pub n: usize,
    pub malicious_frac: f64,
    pub target_risk: f64,
    pub delay_min_ms: f64,
    pub delay_max_ms: f64,
    pub txs_per_block: usize,
}

impl Default for ConsensusConfig {
    fn default() -> Self {
        ConsensusConfig { n: 100, malicious_frac: 0.2, target_risk: 1e-6, delay_min_ms: 20.0, delay_max_ms: 80.0, txs_per_block: 50 }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Pbft,
    Green,
}

#[derive(Clone, Debug, Serialize)]
pub struct RoundResult {
    pub mode: Mode,
    pub k: usize,
    pub committee: Vec<u16>,
    pub leader: u16,
    pub messages: u64,
    pub verifications: u64,
    pub latency_ms: f64,
    pub finalized: bool,
    pub malicious_in_committee: usize,
    /// Green only: signature checks the nodes OUTSIDE the committee spend verifying the commit certificate (q signatures each,
    /// Ed25519 signatures cannot be aggregated), and the CPU time of that work. Not included in `cpu_ms` / `verifications`.
    pub cert_verifications: u64,
    pub cert_cpu_ms: f64,
    pub cpu_ms: f64,
}

pub struct Pool {
    pub cfg: ConsensusConfig,
    pub validators: Vec<Validator>,
    pub m: usize,
    pub k: usize,
    pub(crate) keys: Vec<SigningKey>,
    pub(crate) vkeys: Vec<VerifyingKey>,
}

fn ln_fact_table(n: usize) -> Vec<f64> {
    let mut t = vec![0.0; n + 1];
    for i in 1..=n {
        t[i] = t[i - 1] + (i as f64).ln();
    }
    t
}

/// P(at least ceil(k/3) attackers in a uniformly drawn k-committee), n validators of which m malicious.
pub fn p_fail(n: usize, m: usize, k: usize) -> f64 {
    if k == 0 || k > n {
        return 1.0;
    }
    let lf = ln_fact_table(n);
    let lc = |a: usize, b: usize| if b > a { f64::NEG_INFINITY } else { lf[a] - lf[b] - lf[a - b] };
    let t = k.div_ceil(3);
    let mut p = 0.0;
    for x in t..=k.min(m) {
        if k - x > n - m {
            continue;
        }
        p += (lc(m, x) + lc(n - m, k - x) - lc(n, k)).exp();
    }
    p.min(1.0)
}

/// Smallest committee size meeting the risk target.
pub fn k_for_target(n: usize, m: usize, target: f64) -> usize {
    (4..=n).find(|&k| p_fail(n, m, k) <= target).unwrap_or(n)
}

pub(crate) fn vote_msg(phase: u8, block: &[u8; 32], v: u16) -> [u8; 35] {
    let mut m = [0u8; 35];
    m[0] = phase;
    m[1..33].copy_from_slice(block);
    m[33..35].copy_from_slice(&v.to_le_bytes());
    m
}

pub(crate) fn qth(mut v: Vec<f64>, q: usize) -> f64 {
    if v.len() < q || q == 0 {
        return f64::INFINITY;
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[q - 1]
}

impl Pool {
    pub fn new(cfg: ConsensusConfig, seed: u64, homes: usize) -> Pool {
        let mut r = ChaCha8Rng::seed_from_u64(seed);
        let m = (cfg.n as f64 * cfg.malicious_frac).round() as usize;
        let mut idx: Vec<usize> = (0..cfg.n).collect();
        idx.shuffle(&mut r);
        let bad: std::collections::HashSet<usize> = idx[..m].iter().copied().collect();
        let validators = (0..cfg.n)
            .map(|i| Validator { id: i as u16, stake: 1.0, host: i % homes.max(1), malicious: bad.contains(&i) })
            .collect();
        let keys: Vec<SigningKey> = (0..cfg.n).map(|_| SigningKey::from_bytes(&r.gen::<[u8; 32]>())).collect();
        let vkeys = keys.iter().map(|k| k.verifying_key()).collect();
        let k = k_for_target(cfg.n, m, cfg.target_risk);
        Pool { cfg, validators, m, k, keys, vkeys }
    }

    pub fn p_fail_k(&self) -> f64 {
        p_fail(self.cfg.n, self.m, self.k)
    }

    /// Deterministic committee from the block hash (VRF stand-in): uniform over equal-stake validators.
    pub fn committee(&self, block: &[u8; 32]) -> Vec<u16> {
        let mut r = ChaCha8Rng::from_seed(*block);
        let mut ids: Vec<u16> = (0..self.cfg.n as u16).collect();
        ids.shuffle(&mut r);
        let mut c = ids[..self.k].to_vec();
        c.sort_unstable();
        c
    }

    /// Runs one consensus round. `sign = true` does real Ed25519 sign/verify per vote (experiment);
    /// `sign = false` hashes each vote with SHA-256 (cheap, used for the live chain).
    pub fn run_round(&self, mode: Mode, block: &[u8; 32], host_surplus: &[f64], rng: &mut ChaCha8Rng, sign: bool) -> RoundResult {
        let n = self.cfg.n;
        let parts: Vec<u16> = match mode {
            Mode::Pbft => (0..n as u16).collect(),
            Mode::Green => self.committee(block),
        };
        let k = parts.len();
        let honest: Vec<u16> = parts.iter().copied().filter(|&v| !self.validators[v as usize].malicious).collect();
        let h = honest.len();
        let q = 2 * k / 3 + 1;
        let leader = match mode {
            Mode::Pbft => parts[block[0] as usize % k],
            Mode::Green => *honest
                .iter()
                .max_by(|&&a, &&b| {
                    let sa = host_surplus.get(self.validators[a as usize].host).copied().unwrap_or(0.0);
                    let sb = host_surplus.get(self.validators[b as usize].host).copied().unwrap_or(0.0);
                    sa.partial_cmp(&sb).unwrap().then(b.cmp(&a))
                })
                .unwrap_or(&parts[0]),
        };

        // --- real CPU work: one vote per honest member per phase, verified by every other honest member
        let t0 = Instant::now();
        let mut acc = 0u8;
        let mut verifications = 0u64;
        let mut commit_sigs: Vec<(u16, Signature)> = vec![];
        for phase in 1..=2u8 {
            if sign {
                let sigs: Vec<(u16, Signature)> = honest.iter().map(|&v| (v, self.keys[v as usize].sign(&vote_msg(phase, block, v)))).collect();
                for &rcv in &honest {
                    for (snd, sig) in &sigs {
                        if *snd != rcv {
                            acc ^= self.vkeys[*snd as usize].verify(&vote_msg(phase, block, *snd), sig).is_ok() as u8;
                            verifications += 1;
                        }
                    }
                }
                commit_sigs = sigs;
            } else {
                for &rcv in &honest {
                    for &snd in &honest {
                        if snd != rcv {
                            acc ^= Sha256::digest(vote_msg(phase, block, snd))[0];
                            verifications += 1;
                        }
                    }
                }
            }
        }
        std::hint::black_box(acc);
        let cpu_ms = t0.elapsed().as_secs_f64() * 1000.0;

        // Green: every honest node outside the committee must check the certificate before it accepts the block, q Ed25519
        // signatures each. Timed separately so both views are reported: committee work only, and with the certificate checks.
        let (mut cert_verifications, mut cert_cpu_ms) = (0u64, 0.0);
        if mode == Mode::Green && sign {
            let inside: std::collections::HashSet<u16> = parts.iter().copied().collect();
            let outside_honest = (0..n as u16).filter(|v| !inside.contains(v) && !self.validators[*v as usize].malicious).count();
            let t1 = Instant::now();
            let mut acc2 = 0u8;
            for _ in 0..outside_honest {
                for (snd, sig) in commit_sigs.iter().take(q) {
                    acc2 ^= self.vkeys[*snd as usize].verify(&vote_msg(2, block, *snd), sig).is_ok() as u8;
                    cert_verifications += 1;
                }
            }
            std::hint::black_box(acc2);
            cert_cpu_ms = t1.elapsed().as_secs_f64() * 1000.0;
        }

        // --- messages: pre-prepare + prepare + commit (+ certificate to non-members for Green)
        let mut messages = (k - 1) as u64 + 2 * (h * (k - 1)) as u64;
        if mode == Mode::Green {
            messages += (n - k) as u64;
        }

        // --- latency: per phase, the time until q nodes have collected q votes
        let (dmin, dmax) = (self.cfg.delay_min_ms, self.cfg.delay_max_ms);
        let mut lat = qth((0..k - 1).map(|_| rng.gen_range(dmin..dmax)).collect(), q.min(k - 1));
        for _ in 0..2 {
            let per_node: Vec<f64> = honest
                .iter()
                .map(|_| {
                    let mut a: Vec<f64> = (0..h.saturating_sub(1)).map(|_| rng.gen_range(dmin..dmax)).collect();
                    a.push(0.0);
                    qth(a, q)
                })
                .collect();
            lat += qth(per_node, q);
        }
        lat += cpu_ms / h.max(1) as f64;
        if mode == Mode::Green {
            lat += rng.gen_range(dmin..dmax); // certificate reaches the rest of the pool
        }
        let finalized = h >= q;

        RoundResult {
            mode,
            k,
            committee: if mode == Mode::Green { parts.clone() } else { vec![] },
            leader,
            messages,
            verifications,
            latency_ms: if finalized { lat } else { f64::INFINITY },
            finalized,
            malicious_in_committee: k - h,
            cert_verifications,
            cert_cpu_ms,
            cpu_ms,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ModeStats {
    pub mode: Mode,
    pub k: usize,
    pub messages_per_block: f64,
    pub verifications_per_block: f64,
    pub latency_ms_mean: f64,
    pub latency_ms_p95: f64,
    pub finalized_pct: f64,
    pub cpu_ms_per_block: f64,
    pub wall_s: f64,
    pub energy_j_per_block: Option<f64>,
    pub energy_net_j_per_block: Option<f64>,
}

/// Mean with a 95 % confidence half-width (Student t) over `n` paired chunks.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Stat {
    pub mean: f64,
    pub ci95: f64,
    pub n: usize,
}

const T95: [f64; 30] = [
    12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074,
    2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
];

pub fn stat(xs: &[f64]) -> Option<Stat> {
    let n = xs.len();
    if n < 2 {
        return None;
    }
    let mean = xs.iter().sum::<f64>() / n as f64;
    let var = xs.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (n as f64 - 1.0);
    let t = if n - 1 <= 30 { T95[n - 2] } else { 1.96 };
    Some(Stat { mean, ci95: t * (var / n as f64).sqrt(), n })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExperimentResult {
    pub blocks: usize,
    pub txs_per_block: usize,
    pub n: usize,
    pub m: usize,
    pub k: usize,
    pub p_fail: f64,
    pub signature: String,
    pub rapl: rapl::RaplStatus,
    pub idle_w: Option<f64>,
    pub pbft: ModeStats,
    pub green: ModeStats,
    /// Paired per-chunk reduction of CPU time, GreenConsensus vs PBFT (percent, positive = less work).
    pub cpu_reduction_pct: Option<Stat>,
    /// Fairer references: the certificate checks of Green and a linear (HotStuff-style) BFT (see `linear.rs`).
    pub baselines: crate::linear::Baselines,
    /// Same for RAPL package energy; `None` when RAPL could not be read.
    pub energy_reduction_pct: Option<Stat>,
    pub note: String,
}

struct Acc {
    msgs: u64,
    ver: u64,
    lat: Vec<f64>,
    fin: usize,
    cpu: f64,
    wall: f64,
    uj: u64,
    cert: f64,
    cert_ver: u64,
}

impl Acc {
    fn new() -> Self {
        Acc { msgs: 0, ver: 0, lat: vec![], fin: 0, cpu: 0.0, wall: 0.0, uj: 0, cert: 0.0, cert_ver: 0 }
    }
    fn stats(mut self, mode: Mode, k: usize, blocks: usize, rapl_ok: bool, idle_w: Option<f64>) -> ModeStats {
        let b = blocks as f64;
        self.lat.retain(|x| x.is_finite());
        self.lat.sort_by(|a, c| a.partial_cmp(c).unwrap());
        let mean = if self.lat.is_empty() { f64::NAN } else { self.lat.iter().sum::<f64>() / self.lat.len() as f64 };
        let p95 = if self.lat.is_empty() { f64::NAN } else { self.lat[((self.lat.len() as f64 * 0.95) as usize).min(self.lat.len() - 1)] };
        let e = if rapl_ok { Some(self.uj as f64 / 1e6 / b) } else { None };
        let net = match (e, idle_w) {
            (Some(e), Some(w)) => Some((e - w * self.wall / b).max(0.0)),
            _ => None,
        };
        ModeStats {
            mode,
            k,
            messages_per_block: self.msgs as f64 / b,
            verifications_per_block: self.ver as f64 / b,
            latency_ms_mean: mean,
            latency_ms_p95: p95,
            finalized_pct: self.fin as f64 / b * 100.0,
            cpu_ms_per_block: self.cpu / b,
            wall_s: self.wall,
            energy_j_per_block: e,
            energy_net_j_per_block: net,
        }
    }
}

/// Same synthetic workload for both modes, run in alternating chunks to reduce drift.
pub fn run_experiment(pool: &Pool, blocks: usize, seed: u64, progress: &dyn Fn(f64)) -> ExperimentResult {
    let blocks = blocks.max(2);
    let rapl_ok = rapl::read_uj().is_some();
    // idle baseline
    let idle_w = if rapl_ok {
        let e0 = rapl::read_uj().unwrap_or(0);
        let t0 = Instant::now();
        std::thread::sleep(Duration::from_millis(800));
        let e1 = rapl::read_uj().unwrap_or(0);
        Some(rapl::delta_uj(e0, e1) as f64 / 1e6 / t0.elapsed().as_secs_f64())
    } else {
        None
    };
    let payload = |b: usize| -> [u8; 32] {
        let mut h = Sha256::new();
        h.update(seed.to_le_bytes());
        h.update((b as u64).to_le_bytes());
        for t in 0..pool.cfg.txs_per_block {
            h.update(format!("E{:02}>E{:02}:{:.3};", t % 20 + 1, (t * 7) % 20 + 1, 0.1 + t as f64 * 0.01));
        }
        h.finalize().into()
    };
    let zeros = vec![0.0; 20];
    let mut acc = [Acc::new(), Acc::new()];
    let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0xC0FFEE);
    let chunk = 2usize;
    let mut done = 0usize;
    let mut b = 0usize;
    let mut flip = false;
    let (mut cpu_red, mut en_red) = (Vec::<f64>::new(), Vec::<f64>::new());
    // fairer references: Green with the certificate checks, and one linear-BFT block per chunk
    let (mut cert_red, mut hs_red) = (Vec::<f64>::new(), Vec::<f64>::new());
    let mut hs = Acc::new();
    let (mut hs_leader_ver, mut hs_blocks) = (0u64, 0usize);
    while b < blocks {
        let end = (b + chunk).min(blocks);
        let order = if flip { [Mode::Green, Mode::Pbft] } else { [Mode::Pbft, Mode::Green] };
        flip = !flip;
        let mut chunk = [(0.0f64, None::<f64>); 2];
        let mut chunk_cert = 0.0f64;
        for mode in order {
            let idx = if mode == Mode::Pbft { 0 } else { 1 };
            let a = &mut acc[idx];
            let (cpu0, uj0, cert0) = (a.cpu, a.uj, a.cert);
            let e0 = rapl::read_uj();
            let t0 = Instant::now();
            for i in b..end {
                let r = pool.run_round(mode, &payload(i), &zeros, &mut rng, true);
                a.msgs += r.messages;
                a.ver += r.verifications;
                a.lat.push(r.latency_ms);
                a.fin += r.finalized as usize;
                a.cpu += r.cpu_ms;
                a.cert += r.cert_cpu_ms;
                a.cert_ver += r.cert_verifications;
            }
            a.wall += t0.elapsed().as_secs_f64();
            let mut e_chunk = None;
            if let (Some(x), Some(y)) = (e0, rapl::read_uj()) {
                a.uj += rapl::delta_uj(x, y);
                e_chunk = Some((a.uj - uj0) as f64);
            }
            chunk[idx] = (a.cpu - cpu0, e_chunk);
            if idx == 1 {
                chunk_cert = a.cert - cert0;
            }
            done += end - b;
            progress(done as f64 / (2 * blocks) as f64);
        }
        // linear reference: one block per chunk (it costs as much as PBFT), compared per block
        {
            let t0 = Instant::now();
            let r = pool.run_linear_round(&payload(b), &mut rng, true);
            hs.wall += t0.elapsed().as_secs_f64();
            hs.msgs += r.messages;
            hs.ver += r.verifications;
            hs.lat.push(r.latency_ms);
            hs.fin += r.finalized as usize;
            hs.cpu += r.cpu_ms;
            hs_leader_ver += r.leader_verifications;
            hs_blocks += 1;
            let per_pbft_block = chunk[0].0 / (end - b) as f64;
            if per_pbft_block > 0.0 {
                hs_red.push((1.0 - r.cpu_ms / per_pbft_block) * 100.0);
            }
        }
        if chunk[0].0 > 0.0 {
            cpu_red.push((1.0 - chunk[1].0 / chunk[0].0) * 100.0);
            cert_red.push((1.0 - (chunk[1].0 + chunk_cert) / chunk[0].0) * 100.0);
        }
        if let (Some(p), Some(g)) = (chunk[0].1, chunk[1].1) {
            if p > 0.0 {
                en_red.push((1.0 - g / p) * 100.0);
            }
        }
        b = end;
    }
    let [ap, ag] = acc;
    let n = pool.cfg.n;
    let bf = blocks as f64;
    let hb = hs_blocks.max(1) as f64;
    let hs_ver_per_block = hs.ver as f64 / hb;
    let hs_leader_share = if hs.ver > 0 { hs_leader_ver as f64 / hs.ver as f64 * 100.0 } else { 0.0 };
    let hs_stats = hs.stats(Mode::Pbft, n, hs_blocks.max(1), false, None);
    let green_ver_with_cert = ag.ver as f64 / bf + ag.cert_ver as f64 / bf;
    let baselines = crate::linear::Baselines {
        cert_verifications_per_block: ag.cert_ver as f64 / bf,
        cert_cpu_ms_per_block: ag.cert / bf,
        green_with_cert_cpu_ms_per_block: (ag.cpu + ag.cert) / bf,
        green_with_cert_verifications_per_block: green_ver_with_cert,
        green_with_cert_reduction_pct: stat(&cert_red),
        linear: crate::linear::LinearStats {
            blocks: hs_blocks,
            messages_per_block: hs_stats.messages_per_block,
            verifications_per_block: hs_ver_per_block,
            leader_share_pct: hs_leader_share,
            latency_ms_mean: hs_stats.latency_ms_mean,
            latency_ms_p95: hs_stats.latency_ms_p95,
            finalized_pct: hs_stats.finalized_pct,
            cpu_ms_per_block: hs_stats.cpu_ms_per_block,
        },
        linear_cpu_vs_pbft_pct: stat(&hs_red),
        aggregate: crate::linear::aggregate_model(n, pool.m, green_ver_with_cert, ap.ver as f64 / bf),
    };
    ExperimentResult {
        blocks,
        txs_per_block: pool.cfg.txs_per_block,
        n,
        m: pool.m,
        k: pool.k,
        p_fail: pool.p_fail_k(),
        signature: "Ed25519 (ed25519-dalek)".to_string(),
        rapl: rapl::status(),
        idle_w,
        pbft: ap.stats(Mode::Pbft, n, blocks, rapl_ok, idle_w),
        green: ag.stats(Mode::Green, pool.k, blocks, rapl_ok, idle_w),
        cpu_reduction_pct: stat(&cpu_red),
        baselines,
        energy_reduction_pct: stat(&en_red),
        note: "Tek makinede ölçüldü; ağ gecikmesi simüle (düzgün dağılım). Gerçek dağıtık ağı temsil etmez.".into(),
    }
}
