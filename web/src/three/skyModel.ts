// How the engine's weather looks (pure logic, no three.js; tested in tests/life.test.mts).
// The engine models cloud fraction, wind and temperature (crates/gc-core/src/weather.rs). It has no rain or snow,
// so none is drawn. Where the clouds are and which way they drift is decoration.

export function skyWord(cloud: number): 'Açık' | 'Parçalı bulutlu' | 'Kapalı' {
  return cloud < 0.2 ? 'Açık' : cloud < 0.55 ? 'Parçalı bulutlu' : 'Kapalı'
}

/**
 * Scene light for a cloud fraction, following the engine's own irradiance split: global irradiance
 * `1 − 0.75·c^3.4` of clear sky, of which a share `0.12 + 0.8·c` is diffuse.
 * `sun` scales the direct light (1 = cloudless), `fill` the sky light, `grey` washes the colours out,
 * `global` is the share of clear-sky irradiance that gets through.
 */
export function skyLight(cloud: number) {
  const c = Math.min(1, Math.max(0, cloud))
  const global = 1 - 0.75 * Math.pow(c, 3.4)
  const diffuse = Math.min(1, 0.12 + 0.8 * c)
  const direct = (global * (1 - diffuse)) / (1 - 0.12)
  const sky = (global * diffuse) / 0.12
  return { sun: Math.max(0.1, direct), fill: 1 + 0.28 * (sky - 1), grey: Math.min(1, c * 1.15), global }
}

export const CLOUD_COUNT = 44
/** The strip of sky the clouds cross; they leave at x1 and come back at x0. */
export const SKY = { x0: -215, x1: 145, z0: -135, z1: 105, height: 30 }

export interface CloudSpot {
  x: number
  z: number
  y: number
  size: number
  yaw: number
  /** the cloud fraction above which this cloud is there */
  from: number
}

function seeded(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** The same sky every time: evenly spread spots, each appearing at its own cloud fraction. */
export function cloudSpots(seed = 41): CloudSpot[] {
  const rnd = seeded(seed)
  const cols = 11
  const rows = CLOUD_COUNT / cols
  const order = Array.from({ length: CLOUD_COUNT }, (_, i) => i)
  for (let i = CLOUD_COUNT - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order.map((rank, i) => ({
    x: SKY.x0 + ((i % cols) + 0.15 + rnd() * 0.7) * ((SKY.x1 - SKY.x0) / cols),
    z: SKY.z0 + (Math.floor(i / cols) + 0.15 + rnd() * 0.7) * ((SKY.z1 - SKY.z0) / rows),
    y: SKY.height + (rnd() - 0.5) * 7,
    size: 0.75 + rnd() * 0.75,
    yaw: rnd() * Math.PI * 2,
    from: (rank + 0.5) / CLOUD_COUNT,
  }))
}

/** 0 = not there, 1 = fully there, for a cloud that appears above `from`. */
export function cloudShown(cloud: number, from: number): number {
  const k = Math.min(1, Math.max(0, (cloud - from + 0.05) / 0.1))
  return k * k * (3 - 2 * k)
}

export function wrapX(x: number): number {
  const w = SKY.x1 - SKY.x0
  return SKY.x0 + ((((x - SKY.x0) % w) + w) % w)
}

/** Drawing units per real second. Faster wind, faster clouds; `speed` is the traffic's pace (0 when paused). */
export function driftSpeed(windMs: number, speed: number): number {
  return Math.max(0, windMs) * 0.22 * speed
}

/** Close views are not covered: clouds thin out as the camera zooms in (their ground shadows stay). */
export function cloudOpacity(zoom: number): number {
  const k = Math.min(1, Math.max(0, (zoom - 1.25) / 1.15))
  return 0.62 * (1 - k * k * (3 - 2 * k))
}
