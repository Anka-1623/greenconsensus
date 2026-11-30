//! CPU package energy from the Linux powercap (RAPL) interface.
//! Root is usually required: `sudo chmod a+r /sys/class/powercap/intel-rapl:0/energy_uj` (resets on reboot).

use serde::{Deserialize, Serialize};

pub const PATH: &str = "/sys/class/powercap/intel-rapl:0/energy_uj";
pub const RANGE: &str = "/sys/class/powercap/intel-rapl:0/max_energy_range_uj";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RaplStatus {
    pub present: bool,
    pub readable: bool,
    pub path: String,
    pub hint: String,
}

pub fn read_uj() -> Option<u64> {
    std::fs::read_to_string(PATH).ok()?.trim().parse().ok()
}

pub fn max_range_uj() -> u64 {
    std::fs::read_to_string(RANGE).ok().and_then(|s| s.trim().parse().ok()).unwrap_or(u64::MAX)
}

pub fn delta_uj(a: u64, b: u64) -> u64 {
    if b >= a { b - a } else { max_range_uj() - a + b }
}

pub fn status() -> RaplStatus {
    let present = std::path::Path::new(PATH).exists();
    RaplStatus {
        present,
        readable: read_uj().is_some(),
        path: PATH.to_string(),
        hint: "sudo chmod a+r /sys/class/powercap/intel-rapl:0/energy_uj".to_string(),
    }
}
