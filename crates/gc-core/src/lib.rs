//! GreenConsensus simulation engine.
//!
//! Everything here is a simulation: no real power flows and no real blockchain network.
//! What is real: the arithmetic (solar geometry, energy balances, hypergeometric risk),
//! the SHA-256 hash chain, the Ed25519 signatures in the consensus experiment and the
//! CPU energy read from RAPL counters when the OS allows it.

pub mod city;
pub mod counterfactual;
pub mod consensus;
pub mod ledger;
pub mod linear;
pub mod money;
pub mod rapl;
pub mod sim;
pub mod scale;
pub mod sources;
pub mod security;
pub mod spec;
pub mod surplus;
pub mod validation;
pub mod weather;

pub use sim::Sim;

/// A random index in `range`, the same on every platform.
///
/// `gen_range` on `usize` draws 64 random bits natively but 32 on wasm32, so one seed gave the browser engine a
/// different neighbourhood from the native one. Draw every random index through this instead.
pub(crate) fn random_index(r: &mut impl rand::Rng, range: std::ops::Range<usize>) -> usize {
    r.gen_range(range.start as u64..range.end as u64) as usize
}
