//! Hash-chained allocation ledger ("verifiable record"), not a public blockchain.

use crate::consensus::RoundResult;
use serde::Serialize;
use sha2::{Digest, Sha256};

#[derive(Clone, Debug, Serialize)]
pub struct Tx {
    pub id: u64,
    pub from: String,
    pub to: String,
    pub kwh_sent: f64,
    pub kwh_delivered: f64,
    pub eta: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct Block {
    pub height: u64,
    pub t_abs: f64,
    pub time: String,
    pub prev_hash: String,
    pub hash: String,
    pub txs: Vec<Tx>,
    pub kwh_total: f64,
    pub consensus: Option<RoundResult>,
}

#[derive(Default)]
pub struct Ledger {
    pub blocks: Vec<Block>,
    pub next_tx: u64,
}

pub fn block_hash(height: u64, t_abs: f64, prev: &str, txs: &[Tx]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(format!("{height}|{t_abs:.0}|{prev}|"));
    for t in txs {
        h.update(format!("{},{},{},{:.4},{:.4};", t.id, t.from, t.to, t.kwh_sent, t.kwh_delivered));
    }
    h.finalize().into()
}

impl Ledger {
    pub fn tip_hash(&self) -> String {
        self.blocks.last().map(|b| b.hash.clone()).unwrap_or_else(|| "0".repeat(64))
    }

    pub fn height(&self) -> u64 {
        self.blocks.last().map(|b| b.height).unwrap_or(0)
    }

    /// Builds the next block (without consensus result) and returns its raw hash.
    pub fn make_block(&mut self, t_abs: f64, time: String, pairs: Vec<(String, String, f64, f64)>) -> (Block, [u8; 32]) {
        let height = self.height() + 1;
        let prev = self.tip_hash();
        let txs: Vec<Tx> = pairs
            .into_iter()
            .map(|(from, to, sent, del)| {
                self.next_tx += 1;
                Tx { id: self.next_tx, eta: if sent > 0.0 { del / sent } else { 0.0 }, from, to, kwh_sent: sent, kwh_delivered: del }
            })
            .collect();
        let raw = block_hash(height, t_abs, &prev, &txs);
        let kwh_total = txs.iter().map(|t| t.kwh_delivered).fold(0.0, |a, b| a + b);
        (Block { height, t_abs, time, prev_hash: prev, hash: hex::encode(raw), txs, kwh_total, consensus: None }, raw)
    }

    /// Recomputes every hash and link. Returns (ok, first broken height).
    pub fn verify(&self) -> (bool, Option<u64>) {
        let mut prev = "0".repeat(64);
        for b in &self.blocks {
            let h = hex::encode(block_hash(b.height, b.t_abs, &b.prev_hash, &b.txs));
            if b.prev_hash != prev || h != b.hash {
                return (false, Some(b.height));
            }
            prev = b.hash.clone();
        }
        (true, None)
    }
}
