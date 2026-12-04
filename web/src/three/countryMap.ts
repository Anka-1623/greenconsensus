// The lie of the land around the city: coast, villages, pond, hills and the strips the roads need.
// Plain numbers without three.js, so that the scenery, the harbour, the tractors and their tests agree on one map.

export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}
export const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0

/** Shore line, east to west. The part between x = 72 and x = -104 is the city's sea front. */
export const COAST: [number, number][] = [[700, -62], [320, -48], [200, -40], [140, -34], [100, -30], [72, -33], [52, -35], [34, -34], [16, -37], [-4, -35], [-24, -38], [-46, -35], [-72, -37], [-90, -35], [-104, -36], [-140, -40], [-200, -37], [-300, -48], [-700, -62]]
export const coastZ = (x: number) => {
  for (let i = 0; i < COAST.length - 1; i++) {
    const [x1, z1] = COAST[i]
    const [x2, z2] = COAST[i + 1]
    if (x <= x1 && x >= x2) return z1 + ((x - x1) / (x2 - x1)) * (z2 - z1)
  }
  return -36
}
/** The paved city plate. */
export const CITY = { x0: -104, x1: 72, z1: 52 }

/** Corridors that the roads leaving the city need. */
export const ROAD_KEEP: Box[] = [
  { x0: -193, x1: -100, z0: 4, z1: 12 }, // boulevard, west
  { x0: -183, x1: -100, z0: -34, z1: -27 }, // coast road, west
  { x0: 56, x1: 173, z0: 25, z1: 32 }, // south avenue, east
  { x0: 18, x1: 26, z0: 40, z1: 153 }, // road to the south
]
export const VILLAGES = [
  { x: -96, z: 70, n: 20, mosque: true },
  { x: -142, z: -13, n: 14, mosque: false },
  { x: 48, z: 76, n: 18, mosque: false },
  { x: 114, z: 44, n: 16, mosque: true },
]
export const POND = { x: -4, z: 86, rx: 15, rz: 9 }
export const GREENHOUSES = { x: -40, z: 66 }
export const villageBox = (v: { x: number; z: number }): Box => ({ x0: v.x - 17, x1: v.x + 17, z0: v.z - 12, z1: v.z + 12 })
export const POND_BOX: Box = { x0: POND.x - POND.rx - 3, x1: POND.x + POND.rx + 3, z0: POND.z - POND.rz - 3, z1: POND.z + POND.rz + 3 }
export const GREENHOUSE_BOX: Box = { x0: GREENHOUSES.x - 14, x1: GREENHOUSES.x + 14, z0: GREENHOUSES.z - 10, z1: GREENHOUSES.z + 10 }
/** Ground that farmland leaves free. */
export const SPECIAL: Box[] = [...VILLAGES.map(villageBox), POND_BOX, GREENHOUSE_BOX]
/** Where the eastern hills stand: they are forest, not farmland. */
export const EAST_HILLS: Box = { x0: 74, x1: 190, z0: -30, z1: 20 }
export const HILLS: [number, number, number, number, number][] = [
  // x, z, radius x, radius z, height
  [96, -12, 22, 15, 9], [130, 2, 30, 20, 13], [172, -16, 36, 22, 18], [218, 8, 44, 30, 20],
  [150, 78, 34, 28, 11], [205, 118, 52, 40, 19], [118, 142, 40, 30, 10],
  [-196, 44, 34, 40, 12], [-238, -4, 46, 30, 17], [-214, 112, 52, 44, 19], [-286, 60, 60, 52, 27],
  [-120, 176, 56, 36, 15], [-40, 206, 70, 40, 18], [64, 196, 56, 36, 14], [170, 205, 70, 46, 24],
  [268, 64, 66, 56, 30], [300, -20, 60, 30, 26], [-320, -18, 62, 30, 24], [-280, 170, 80, 60, 30],
  // where the roads out of town end
  [-201, 8, 16, 14, 8], [-191, -30.5, 15, 8, 6], [181, 28.5, 16, 15, 8], [22, 160, 17, 15, 8],
]
/** Size of one cell of the field patchwork; the gaps between fields are the farm tracks. */
export const CW = 19
export const CD = 14

/** Is (x, z) on one of the hills? `k` scales the hill's footprint. */
export const onHillside = (x: number, z: number, k = 1) => HILLS.some(([hx, hz, rx, rz]) => ((x - hx) / (rx * k)) ** 2 + ((z - hz) / (rz * k)) ** 2 < 1)

/** Cells of the patchwork that are free for fields, woods or orchards, in the order the scenery fills them. */
export function farmCells(): Box[] {
  const city: Box = { x0: CITY.x0 - 3, x1: CITY.x1 + 3, z0: -60, z1: CITY.z1 + 2 }
  const cells: Box[] = []
  for (let x = -250; x < 240; x += CW)
    for (let z = -28; z < 214; z += CD) {
      const cell = { x0: x, x1: x + CW - 1.4, z0: z, z1: z + CD - 1.4 }
      if (hit(cell, city) || [...ROAD_KEEP, ...SPECIAL, EAST_HILLS].some((k) => hit(cell, k))) continue
      if (cell.z0 < Math.max(coastZ(cell.x0), coastZ(cell.x1)) + 5) continue
      if (onHillside(x + CW / 2, z + CD / 2, 0.8)) continue
      cells.push(cell)
    }
  return cells
}

/**
 * Fields off the patchwork grid: the westernmost village sits between two roads, where hardly a cell is free.
 * Only the tractors use them (see farmSim.ts).
 */
export const EXTRA_FIELDS: Box[] = [
  { x0: -174.4, x1: -159.4, z0: -25.4, z1: -13 },
  { x0: -174.4, x1: -159.4, z0: -11.6, z1: 0.8 },
]
