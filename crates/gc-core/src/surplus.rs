//! A day of per-home surplus power, for the consensus experiment's energy-aware leader rule.
//!
//! The live simulation keeps running while an experiment is measured, so the experiment works on its own twin:
//! a fresh simulation with the same seed and scenario, stepped through one day. Deterministic, no I/O.

use crate::sim::Sim;

/// `samples` evenly spaced readings over 24 h of every home's residual power (kW; positive = surplus, negative = deficit).
pub fn surplus_day(seed: u64, scenario_id: &str, samples: usize) -> Vec<Vec<f64>> {
    let samples = samples.max(1);
    let mut s = Sim::new(seed, 0.0);
    // an unknown scenario id keeps the default (clear-sky) scenario rather than failing the experiment
    let _ = s.set_scenario(scenario_id);
    let dt = 86_400.0 / samples as f64;
    (0..samples)
        .map(|_| {
            s.advance(dt);
            s.st.iter().map(|h| h.residual_kw).collect()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_day_has_surplus_at_noon_and_none_at_night_and_is_deterministic() {
        let a = surplus_day(7, "clear", 48);
        assert_eq!(a.len(), 48);
        assert!(a.iter().all(|r| r.len() == 20));
        let noon = &a[24]; // 12:30 after the first advance step
        assert!(noon.iter().any(|&x| x > 0.5), "some home exports around noon: {noon:?}");
        let night = &a[4]; // 02:30
        assert!(night.iter().all(|&x| x < 0.05), "no solar surplus at 02:30: {night:?}");
        assert_eq!(a, surplus_day(7, "clear", 48));
    }
}
