//! Weather and sun: solar geometry (NOAA approximation), clear-sky irradiance, cloud and wind noise.

use serde::Serialize;
use std::f64::consts::PI;

pub const LAT: f64 = 39.93;
pub const LON: f64 = 32.86;
pub const TZ: f64 = 3.0;
pub const TILT_DEG: f64 = 30.0;

#[derive(Clone, Debug, Serialize)]
pub struct Scenario {
    pub id: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
    pub cloud_base: f64,
    pub cloud_var: f64,
    pub wind_mean: f64,
    pub wind_var: f64,
    pub temp_mean: f64,
    pub temp_amp: f64,
}

pub fn scenarios() -> Vec<Scenario> {
    vec![
        Scenario { id: "clear", name: "Kasım · açık gün", desc: "Açık gökyüzü, hafif rüzgâr", cloud_base: 0.05, cloud_var: 0.08, wind_mean: 5.5, wind_var: 1.8, temp_mean: 8.5, temp_amp: 5.5 },
        Scenario { id: "cloudy", name: "Kasım · parçalı bulutlu", desc: "Değişken bulut, güneş üretimi dalgalanır", cloud_base: 0.45, cloud_var: 0.4, wind_mean: 6.5, wind_var: 2.5, temp_mean: 7.0, temp_amp: 3.5 },
        Scenario { id: "windy", name: "Kapalı ve rüzgârlı", desc: "Güneş zayıf, rüzgâr türbini öne çıkar", cloud_base: 0.8, cloud_var: 0.15, wind_mean: 11.0, wind_var: 3.0, temp_mean: 6.0, temp_amp: 2.5 },
        Scenario { id: "cold", name: "Soğuk ve açık", desc: "Ayaz: ısı pompaları yüklenir", cloud_base: 0.0, cloud_var: 0.05, wind_mean: 3.0, wind_var: 1.0, temp_mean: 0.0, temp_amp: 6.0 },
    ]
}

#[derive(Clone, Copy, Debug, Serialize, Default)]
pub struct Weather {
    pub ghi: f64,
    pub poa: f64,
    pub cloud: f64,
    pub wind_ms: f64,
    pub temp_c: f64,
    pub sun_elev: f64,
    pub sun_az: f64,
}

fn hash01(i: i64, salt: u64) -> f64 {
    let mut x = (i as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ salt.wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x ^= x >> 31;
    x = x.wrapping_mul(0x94D0_49BB_1331_11EB);
    x ^= x >> 29;
    (x >> 11) as f64 / (1u64 << 53) as f64
}

/// Smooth value noise in [0, 1].
pub fn smooth_noise(t: f64, salt: u64) -> f64 {
    let i = t.floor();
    let f = t - i;
    let a = hash01(i as i64, salt);
    let b = hash01(i as i64 + 1, salt);
    let u = f * f * (3.0 - 2.0 * f);
    a + (b - a) * u
}

/// Sun elevation and azimuth (degrees, azimuth from north) at local clock hour.
pub fn solar_position(doy: u32, local_h: f64) -> (f64, f64) {
    let g = 2.0 * PI * (doy as f64 - 1.0 + (local_h - 12.0) / 24.0) / 365.0;
    let decl = 0.006918 - 0.399912 * g.cos() + 0.070257 * g.sin() - 0.006758 * (2.0 * g).cos() + 0.000907 * (2.0 * g).sin()
        - 0.002697 * (3.0 * g).cos()
        + 0.00148 * (3.0 * g).sin();
    let eot = 229.18 * (0.000075 + 0.001868 * g.cos() - 0.032077 * g.sin() - 0.014615 * (2.0 * g).cos() - 0.040849 * (2.0 * g).sin());
    let solar_min = local_h * 60.0 + eot + 4.0 * LON - 60.0 * TZ;
    let ha = (solar_min / 4.0 - 180.0).to_radians();
    let lat = LAT.to_radians();
    let cz = (lat.sin() * decl.sin() + lat.cos() * decl.cos() * ha.cos()).clamp(-1.0, 1.0);
    let zen = cz.acos();
    let elev = 90.0 - zen.to_degrees();
    let mut az = ((decl.sin() - lat.sin() * cz) / (lat.cos() * zen.sin()).max(1e-9)).clamp(-1.0, 1.0).acos().to_degrees();
    if ha > 0.0 {
        az = 360.0 - az;
    }
    (elev, az)
}

/// Sunrise and sunset (local hours) by scanning in one-minute steps.
pub fn sun_times(doy: u32) -> (f64, f64) {
    let mut rise = 6.0;
    let mut set = 18.0;
    let mut prev = solar_position(doy, 0.0).0;
    for m in 1..1440 {
        let h = m as f64 / 60.0;
        let e = solar_position(doy, h).0;
        if prev <= -0.833 && e > -0.833 {
            rise = h;
        }
        if prev > -0.833 && e <= -0.833 {
            set = h;
        }
        prev = e;
    }
    (rise, set)
}

pub fn weather_at(sc: &Scenario, doy: u32, h: f64, seed: u64) -> Weather {
    let (elev, az) = solar_position(doy, h);
    let tt = doy as f64 * 24.0 + h;
    let cn = 0.65 * smooth_noise(tt / 2.0, seed) + 0.35 * smooth_noise(tt / 0.5, seed + 1);
    let cloud = (sc.cloud_base + sc.cloud_var * (cn * 2.0 - 1.0)).clamp(0.0, 1.0);
    let wn = 0.6 * smooth_noise(tt / 3.0, seed + 2) + 0.4 * smooth_noise(tt / 0.7, seed + 3);
    let wind_ms = (sc.wind_mean + sc.wind_var * (wn * 2.0 - 1.0) * 1.4).max(0.0);
    let temp_c = sc.temp_mean + sc.temp_amp * ((h - 9.0) / 24.0 * 2.0 * PI).sin() * (1.0 - 0.4 * cloud);

    let s = elev.to_radians().sin();
    let ghi_clear = if s > 0.0 { 1098.0 * s * (-0.057 / s).exp() } else { 0.0 };
    let ghi = ghi_clear * (1.0 - 0.75 * cloud.powf(3.4));
    let kd = (0.12 + 0.8 * cloud).min(1.0);
    let dhi = ghi * kd;
    let dni = if s > 0.03 { (ghi - dhi) / s } else { 0.0 };
    let beta = TILT_DEG.to_radians();
    let cos_aoi = s * beta.cos() + elev.to_radians().cos() * beta.sin() * (az - 180.0).to_radians().cos();
    let poa = (dni * cos_aoi.max(0.0) + dhi * (1.0 + beta.cos()) / 2.0 + ghi * 0.2 * (1.0 - beta.cos()) / 2.0).max(0.0);

    Weather { ghi, poa, cloud, wind_ms, temp_c, sun_elev: elev, sun_az: az }
}

/// Output of 1 kWp of south-facing, 30° tilted PV (kW), with performance ratio and cell temperature.
pub fn pv_kw_per_kwp(w: &Weather) -> f64 {
    let t_cell = w.temp_c + w.poa / 800.0 * 22.0;
    (w.poa / 1000.0 * 0.86 * (1.0 - 0.004 * (t_cell - 25.0))).max(0.0)
}

/// 30 kW small wind turbine power curve (cut-in 3, rated 11.5, cut-out 25 m/s), hub-height correction ×1.15.
pub fn turbine_kw(wind_ms: f64, rated: f64) -> f64 {
    let v = wind_ms * 1.15;
    let (vin, vr, vout) = (3.0, 11.5, 25.0);
    if v < vin || v >= vout {
        0.0
    } else if v >= vr {
        rated
    } else {
        rated * (v.powi(3) - vin.powi(3)) / (vr.powi(3) - vin.powi(3))
    }
}
