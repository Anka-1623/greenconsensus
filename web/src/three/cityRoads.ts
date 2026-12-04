// The city's road layout: drawn by cityScene.ts and driven on by the traffic (trafficSim.ts). One list, so the cars
// always follow the asphalt that is actually there.
import type { Road, Round } from './trafficSim'

export interface RoadDef extends Road {
  /** centre-line dashes (the little spur to the car park has none) */
  marks?: boolean
}

const r = (x1: number, z1: number, x2: number, z2: number, w = 2.2, marks = true): RoadDef => ({ x1, z1, x2, z2, w, marks })

export const ROADS: RoadDef[] = [
  // the roads that leave town: cars come and go out of sight instead of at the edge of the city
  r(-190, 8, 50, 8, 3.0),
  r(-64, -10, 50, -10, 2.4),
  r(-180, -30.5, 8, -30.5, 2.2), // coastal road
  r(-66, -30.5, -66, 44, 2.4),
  r(22, -10, 22, 150, 2.6), // south, into the countryside
  r(-26, -10, -26, 44, 2.4),
  r(-2, -10, -2, 8, 2.0),
  r(-46, -30.5, -46, -10, 2.0),
  r(4, -30.5, 4, -10, 2.0),
  r(-66, 28.5, 170, 28.5, 2.2), // east, past Çamlık
  r(-12, 8, -12, 44, 2.0),
  r(36, 8, 36, 28.5, 2.0),
  r(-46, 8, -46, 28.5, 2.0),
  r(24, 35, 57, 35, 1.8, false),
]

/** The roundabout at the boulevard crossing: cars circle the island instead of driving over it. */
export const ROUNDS: Round[] = [{ x: 22, z: 8, r: 4.2, ring: 3.2 }]
