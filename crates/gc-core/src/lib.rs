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
