// The small harbour on the city's sea front: which vessel is where, without three.js (see ./harbor.ts for drawing).
// Vessels arrive from the open sea, wait at their anchorage, come in, tie up, wait, back out and sail away. Only one
// vessel at a time is under way between the anchorages and the berths. Decoration only: nothing here uses energy.
// x is east, z is south: the sea lies towards negative z.

export interface P {
  x: number
  z: number
}

/** Moves the whole harbour along the coast. Here the power station's chimneys do not hide it from the opening view. */
const OX = -18
export const HARBOR = {
  offset: OX,
  /** Seaward face of the quay. */
  quayZ: -39.5,
  /** The two breakwaters: out from the shore at x0 / x1, then along mouthZ up to the entrance between mouth[0..1]. */
  x0: -14 + OX,
  x1: 35 + OX,
  mouthZ: -60,
  mouth: [6 + OX, 18 + OX] as [number, number],
  /** Centre line of each berth; vessels lie north-south with the bow to the quay. */
  berths: [-1.4 + OX, 10.6 + OX, 22.6 + OX],
}
const ENTRANCE: P = { x: 12 + OX, z: -63 }

export type Kind = 'ferry' | 'cargo' | 'fisher' | 'sail'
/** Length and beam in scene units, speed in units per second, how long it stays tied up (seconds). */
export const SPEC: Record<Kind, { len: number; beam: number; speed: number; dwell: [number, number] }> = {
  ferry: { len: 9, beam: 2.8, speed: 4.6, dwell: [18, 30] },
  cargo: { len: 10.5, beam: 2.8, speed: 3.6, dwell: [45, 75] },
  fisher: { len: 4.2, beam: 1.6, speed: 3.4, dwell: [25, 45] },
  sail: { len: 3.8, beam: 1.3, speed: 2.8, dwell: [35, 60] },
}
const AWAY: [number, number] = [8, 35]
const FAR = 300

/** Each vessel's own anchorage; its approach and departure lanes follow from it, so lanes never run over each other. */
const FLEET: { kind: Kind; anchor: P }[] = [
  { kind: 'ferry', anchor: { x: -17 + OX, z: -69 } },
  { kind: 'cargo', anchor: { x: 41 + OX, z: -71 } },
  { kind: 'fisher', anchor: { x: -31 + OX, z: -77 } },
  { kind: 'fisher', anchor: { x: 53 + OX, z: -79 } },
  { kind: 'sail', anchor: { x: -45 + OX, z: -85 } },
]
/** Departing vessels are clear of every anchorage once they are past this line. */
const CLEAR_Z = -94

/* ---------------- paths ---------------- */
export interface Path {
  pts: P[]
  /** distance along the path at each point */
  at: number[]
  /** from the start up to this distance the vessel moves astern */
  astern: number
  len: number
}
const bezier = (a: P, b: P, c: P, d: P, n = 48): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const u = 1 - t
    return {
      x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
      z: u * u * u * a.z + 3 * u * u * t * b.z + 3 * u * t * t * c.z + t * t * t * d.z,
    }
  })
const line = (a: P, b: P) => bezier(a, { x: a.x + (b.x - a.x) / 3, z: a.z + (b.z - a.z) / 3 }, { x: a.x + (2 * (b.x - a.x)) / 3, z: a.z + (2 * (b.z - a.z)) / 3 }, b, 4)

function makePath(parts: P[][], asternParts = 0): Path {
  const pts: P[] = []
  const at: number[] = []
  let len = 0
  let astern = 0
  parts.forEach((part, k) => {
    part.forEach((p, i) => {
      if (i === 0 && pts.length) return
      if (pts.length) len += Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z)
      pts.push(p)
      at.push(len)
    })
    if (k === asternParts - 1) astern = len
  })
  return { pts, at, astern, len }
}

function point(path: Path, d: number): P {
  let lo = 1
  let hi = path.at.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (path.at[mid] < d) lo = mid + 1
    else hi = mid
  }
  const a = path.pts[lo - 1]
  const b = path.pts[lo]
  const k = (d - path.at[lo - 1]) / (path.at[lo] - path.at[lo - 1] || 1)
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }
}

/** Position and direction of the bow at distance `s`. */
export function pose(path: Path, s: number): { x: number; z: number; yaw: number } {
  const d = Math.max(0, Math.min(path.len, s))
  // the heading is that of a short chord, within the astern or the ahead part, so it turns smoothly. The chord
  // shrinks towards the ends of a part, where bow and stern must agree with what comes before and after
  const astern = d < path.astern
  const from = astern ? 0 : path.astern
  const to = astern ? path.astern : path.len
  const half = Math.max(0.15, Math.min(0.9, d - from, to - d))
  const a = point(path, Math.max(from, Math.min(d - half, to - 0.3)))
  const b = point(path, Math.min(to, Math.max(d + half, from + 0.3)))
  const yaw = Math.atan2(b.z - a.z, b.x - a.x) + (astern ? Math.PI : 0)
  return { ...point(path, d), yaw }
}

export const berthZ = (kind: Kind) => HARBOR.quayZ - 0.9 - SPEC[kind].len / 2

const side = (anchor: P) => (anchor.x < ENTRANCE.x ? -1 : 1)
const approach = (a: P) => makePath([line({ x: side(a) * FAR, z: a.z }, a)])
function entering(a: P, kind: Kind, berth: number) {
  const bx = HARBOR.berths[berth]
  const turn = { x: bx, z: -50 }
  return makePath([
    bezier(a, { x: a.x - side(a) * 14, z: a.z }, { x: ENTRANCE.x, z: -73 }, ENTRANCE),
    bezier(ENTRANCE, { x: ENTRANCE.x, z: -55 }, { x: bx, z: -57 }, turn),
    line(turn, { x: bx, z: berthZ(kind) }),
  ])
}
/** Out of the berth astern, swinging the stern away from the entrance, then ahead through it. */
function leaving(kind: Kind, berth: number) {
  const bx = HARBOR.berths[berth]
  const s = bx < ENTRANCE.x ? -1 : 1
  const turned = { x: bx + s * 4, z: -54 }
  return makePath(
    [
      bezier({ x: bx, z: berthZ(kind) }, { x: bx, z: -51 }, { x: bx + s, z: -54 }, turned),
      bezier(turned, { x: turned.x + (ENTRANCE.x - turned.x) * 0.65, z: -54 }, { x: ENTRANCE.x, z: -56 }, ENTRANCE),
      line(ENTRANCE, { x: ENTRANCE.x, z: CLEAR_Z }),
    ],
    1,
  )
}
function departure(a: P, index: number) {
  const z = -108 - index * 5
  const s = side(a)
  const x = ENTRANCE.x
  return makePath([bezier({ x, z: CLEAR_Z }, { x, z }, { x: x + s * 15, z }, { x: x + s * 32, z }), line({ x: x + s * 32, z }, { x: s * FAR, z })])
}

/* ---------------- the harbour ---------------- */
export type Phase = 'away' | 'inbound' | 'anchored' | 'entering' | 'docked' | 'leaving' | 'outbound'
export interface Vessel {
  kind: Kind
  anchor: P
  phase: Phase
  path: Path | null
  s: number
  v: number
  /** seconds left while away or tied up */
  timer: number
  /** how long it has been waiting for the fairway */
  waited: number
  berth: number
  x: number
  z: number
  yaw: number
  /** completed calls at the quay */
  calls: number
}

export class HarborSim {
  time = 0
  vessels: Vessel[]
  /** index of the vessel that holds the fairway */
  holder: number | null = null
  private seed: number

  constructor(seed = 11) {
    this.seed = seed
    this.vessels = FLEET.map((f) => ({ kind: f.kind, anchor: f.anchor, phase: 'away' as Phase, path: null, s: 0, v: 0, timer: 0, waited: 0, berth: -1, x: f.anchor.x, z: f.anchor.z, yaw: 0, calls: 0 }))
    // start in the middle of things: two tied up, one about to come in, one on its way
    const [ferry, cargo, fisher, other, sail] = this.vessels
    this.moor(cargo, 2, 22)
    this.moor(fisher, 0, 7)
    ferry.phase = 'anchored'
    this.place(ferry, ferry.anchor.x, ferry.anchor.z, side(ferry.anchor) < 0 ? 0 : Math.PI)
    other.phase = 'inbound'
    other.path = approach(other.anchor)
    other.s = other.path.len - 40
    Object.assign(other, pose(other.path, other.s))
    sail.timer = 12
  }

  private rnd([lo, hi]: [number, number]) {
    this.seed = (this.seed * 16807) % 2147483647
    return lo + (this.seed / 2147483647) * (hi - lo)
  }
  private place(v: Vessel, x: number, z: number, yaw: number) {
    v.x = x
    v.z = z
    v.yaw = yaw
  }
  private moor(v: Vessel, berth: number, timer: number) {
    v.phase = 'docked'
    v.berth = berth
    v.timer = timer
    v.path = null
    v.v = 0
    this.place(v, HARBOR.berths[berth], berthZ(v.kind), Math.PI / 2)
  }
  private freeBerth(v: Vessel) {
    const taken = new Set(this.vessels.map((o) => o.berth))
    const order = v.kind === 'ferry' ? [1, 0, 2] : v.kind === 'cargo' ? [2, 0, 1] : [0, 2, 1]
    return order.find((b) => !taken.has(b)) ?? -1
  }

  /** The vessel that has waited longest, and can move, gets the fairway. */
  private dispatch() {
    if (this.holder !== null) return
    let best = -1
    this.vessels.forEach((v, i) => {
      const ready = (v.phase === 'anchored' && this.freeBerth(v) >= 0) || (v.phase === 'docked' && v.timer <= 0)
      if (ready && (best < 0 || v.waited > this.vessels[best].waited)) best = i
    })
    if (best < 0) return
    const v = this.vessels[best]
    this.holder = best
    if (v.phase === 'anchored') {
      v.berth = this.freeBerth(v)
      v.path = entering(v.anchor, v.kind, v.berth)
      v.phase = 'entering'
    } else {
      v.path = leaving(v.kind, v.berth)
      v.phase = 'leaving'
    }
    v.s = 0
    v.waited = 0
  }

  /** Moves along the current path; true when its end is reached. */
  private sail(v: Vessel, dt: number) {
    const path = v.path!
    const spec = SPEC[v.kind]
    const inside = v.z > HARBOR.mouthZ - 6
    // gentle away from a standstill, slow in the harbour and when arriving
    const stops = v.phase === 'inbound' || v.phase === 'entering'
    const ease = Math.min(1, 0.25 + v.s / 7, stops ? 0.2 + (path.len - v.s) / 9 : 1)
    v.v = spec.speed * ease * (inside ? 0.6 : 1) * (v.s < path.astern ? 0.7 : 1)
    v.s = Math.min(path.len, v.s + v.v * dt)
    Object.assign(v, pose(path, v.s))
    return v.s >= path.len
  }

  step(dt: number) {
    for (let left = dt; left > 0; left -= 0.05) this.tick(Math.min(0.05, left))
  }
  private tick(dt: number) {
    this.time += dt
    this.vessels.forEach((v, i) => {
      switch (v.phase) {
        case 'away':
          v.timer -= dt
          if (v.timer <= 0) {
            v.phase = 'inbound'
            v.path = approach(v.anchor)
            v.s = 0
            Object.assign(v, pose(v.path, 0))
          }
          break
        case 'inbound':
          if (this.sail(v, dt)) {
            v.phase = 'anchored'
            v.v = 0
            v.waited = 0
          }
          break
        case 'anchored':
          v.waited += dt
          break
        case 'entering':
          if (this.sail(v, dt)) {
            this.moor(v, v.berth, this.rnd(SPEC[v.kind].dwell))
            v.calls++
            this.holder = null
          }
          break
        case 'docked':
          v.timer -= dt
          if (v.timer <= 0) v.waited += dt
          break
        case 'leaving':
          if (v.s >= v.path!.astern) v.berth = -1
          if (this.sail(v, dt)) {
            v.phase = 'outbound'
            v.path = departure(v.anchor, i)
            v.s = 0
            this.holder = null
          }
          break
        case 'outbound':
          if (this.sail(v, dt)) {
            v.phase = 'away'
            v.path = null
            v.v = 0
            v.timer = this.rnd(AWAY)
          }
          break
      }
    })
    this.dispatch()
  }

  stats() {
    return this.vessels.map((v) => ({ kind: v.kind, phase: v.phase, berth: v.berth, x: +v.x.toFixed(2), z: +v.z.toFixed(2), calls: v.calls }))
  }
}

/** Large ships far out that only pass by. */
export const PASSING = [
  { z: -150, speed: 2.4, x0: -60 },
  { z: -188, speed: -1.8, x0: 110 },
]
export const passingX = (p: (typeof PASSING)[number], time: number) => ((((p.x0 + p.speed * time + 340) % 680) + 680) % 680) - 340
