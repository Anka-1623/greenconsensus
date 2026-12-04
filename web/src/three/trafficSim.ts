// Road traffic for the 3D city: a lane graph built from the road definitions, cars that follow each other, and traffic
// lights at the junctions. Pure logic (no three.js) so it can be tested without a browser; ./traffic.ts draws it.
//
// Coordinates are the scene's: x to the right, z toward the viewer. Right-hand traffic: the right-hand side of heading
// (dx, dz) is (-dz, dx).
//
// This is a visual model. It never feeds the energy balance (see the traffic section in docs/simulation.md).

export interface Road {
  x1: number
  z1: number
  x2: number
  z2: number
  w: number
}

export interface V2 {
  x: number
  z: number
}

export type Light = 'g' | 'y' | 'r' | 'f' | 'x' // green, yellow, red, flashing yellow (night), dark (power cut)

export interface Lane {
  id: number
  from: Node
  to: Node
  dir: V2
  start: V2
  len: number
  w: number
  limit: number
  axis: 0 | 1 // 0: runs along x, 1: along z (a junction's two signal groups)
  stem: boolean // arrives at a T-junction from the side road (gives way there)
  cars: Car[] // front car first
  incoming: Car[] // cars already crossing a junction toward this lane (not on it yet)
}

export interface Turn {
  pts: V2[]
  cum: number[]
  len: number
  kind: 'straight' | 'left' | 'right' | 'round'
}

export interface Node {
  id: number
  x: number
  z: number
  r: number // half-size of the junction box
  round: boolean
  signal: boolean
  priority: boolean // unsignalled junction: the through road has right of way
  offset: number // phase offset so the junctions are not all in step
  inLanes: Lane[]
  outLanes: Lane[]
  turns: Map<string, Turn>
  occupants: Car[]
}

export interface Car {
  id: number
  active: boolean
  lane: Lane | null
  s: number
  v: number
  v0: number
  len: number
  node: Node | null
  turn: Turn | null
  ts: number
  next: Lane | null
  despawn: boolean
  color: number
  x: number
  z: number
  yaw: number
}

export interface Network {
  nodes: Node[]
  lanes: Lane[]
  spawn: Lane[] // lanes that start at a dead end: where cars enter the map
}

export interface Round {
  x: number
  z: number
  r: number // outer radius of the asphalt
  ring: number // radius of the lane the cars circle on
}

const LANE_OFFSET = 0.25 // of the road width, to the right of the centre line
const MAIN_W = 2.4
export const CAR_LEN = 1.25 // the car model is ~1.17 long at the scene scale
const MIN_GAP = 0.32
const STOP_GAP = 0.3
const TAU = 0.7 // time headway, s
const ACC = 3.2
const BRK = 5.5

const key = (x: number, z: number) => `${Math.round(x * 100)}|${Math.round(z * 100)}`
const unit = (a: V2, b: V2): V2 => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const l = Math.hypot(dx, dz) || 1
  return { x: dx / l, z: dz / l }
}
const right = (d: V2): V2 => ({ x: -d.z, z: d.x })

/** Builds the lane graph: junction nodes, two lanes per road piece, and the turn paths through every junction. */
export function buildNetwork(roads: Road[], rounds: Round[] = []): Network {
  type Seg = { horiz: boolean; fixed: number; a: number; b: number; w: number }
  const segs: Seg[] = roads.map((r) => {
    const horiz = r.z1 === r.z2
    return { horiz, fixed: horiz ? r.z1 : r.x1, a: horiz ? Math.min(r.x1, r.x2) : Math.min(r.z1, r.z2), b: horiz ? Math.max(r.x1, r.x2) : Math.max(r.z1, r.z2), w: r.w }
  })
  const EPS = 1e-6
  // A road that stops just short of the one it meets is drawn joined (the asphalt overlaps): extend it to the crossing.
  for (const s of segs)
    for (const p of segs) {
      if (s.horiz === p.horiz) continue
      if (s.fixed < p.a - EPS || s.fixed > p.b + EPS) continue
      const tol = (s.w + p.w) / 2 + 0.6
      if (p.fixed < s.a && s.a - p.fixed <= tol) s.a = p.fixed
      if (p.fixed > s.b && p.fixed - s.b <= tol) s.b = p.fixed
    }

  const nodeMap = new Map<string, V2>()
  const add = (x: number, z: number) => nodeMap.set(key(x, z), { x, z })
  for (const s of segs) {
    if (s.horiz) {
      add(s.a, s.fixed)
      add(s.b, s.fixed)
    } else {
      add(s.fixed, s.a)
      add(s.fixed, s.b)
    }
  }
  for (const h of segs.filter((s) => s.horiz))
    for (const v of segs.filter((s) => !s.horiz)) if (v.fixed >= h.a - EPS && v.fixed <= h.b + EPS && h.fixed >= v.a - EPS && h.fixed <= v.b + EPS) add(v.fixed, h.fixed)

  const nodes: Node[] = []
  const byKey = new Map<string, Node>()
  for (const [k, p] of nodeMap) {
    const n: Node = { id: nodes.length, x: p.x, z: p.z, r: 0, round: false, signal: false, priority: false, offset: 0, inLanes: [], outLanes: [], turns: new Map(), occupants: [] }
    nodes.push(n)
    byKey.set(k, n)
  }

  // pieces of road between consecutive nodes on a segment
  const pieces: { a: Node; b: Node; w: number }[] = []
  for (const s of segs) {
    const on = nodes
      .filter((n) => (s.horiz ? Math.abs(n.z - s.fixed) < EPS && n.x >= s.a - EPS && n.x <= s.b + EPS : Math.abs(n.x - s.fixed) < EPS && n.z >= s.a - EPS && n.z <= s.b + EPS))
      .sort((p, q) => (s.horiz ? p.x - q.x : p.z - q.z))
    for (let i = 0; i + 1 < on.length; i++) if (Math.hypot(on[i + 1].x - on[i].x, on[i + 1].z - on[i].z) > 0.5) pieces.push({ a: on[i], b: on[i + 1], w: s.w })
  }

  // A dead-end stub right after a junction (the end of a road that is only a few units long) is too short for a lane:
  // it is still drawn, but cars do not use it.
  const links = new Map<number, number>()
  for (const p of pieces) for (const n of [p.a, p.b]) links.set(n.id, (links.get(n.id) ?? 0) + 1)
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i]
    const short = Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z) < 5.5
    if (short && (links.get(p.a.id) === 1 || links.get(p.b.id) === 1)) pieces.splice(i, 1)
  }

  // junction box size
  const widest = new Map<number, number>()
  for (const p of pieces) for (const n of [p.a, p.b]) widest.set(n.id, Math.max(widest.get(n.id) ?? 0, p.w))
  for (const n of nodes) {
    n.r = (widest.get(n.id) ?? 2) / 2 + 0.75
    const ro = rounds.find((q) => Math.hypot(q.x - n.x, q.z - n.z) < 0.5)
    if (ro) {
      n.round = true
      n.r = ro.r + 0.2
    }
  }

  const lanes: Lane[] = []
  const mkLane = (from: Node, to: Node, w: number): Lane => {
    const d = unit(from, to)
    const rt = right(d)
    const off = w * LANE_OFFSET
    const dist = Math.hypot(to.x - from.x, to.z - from.z)
    const lane: Lane = {
      id: lanes.length,
      from,
      to,
      dir: d,
      start: { x: from.x + d.x * from.r + rt.x * off, z: from.z + d.z * from.r + rt.z * off },
      len: Math.max(0.4, dist - from.r - to.r),
      w,
      limit: w >= MAIN_W ? 5.4 : 4.2,
      axis: Math.abs(d.x) >= Math.abs(d.z) ? 0 : 1,
      stem: false,
      cars: [],
      incoming: [],
    }
    lanes.push(lane)
    from.outLanes.push(lane)
    to.inLanes.push(lane)
    return lane
  }
  for (const p of pieces) {
    mkLane(p.a, p.b, p.w)
    mkLane(p.b, p.a, p.w)
  }

  const endOf = (l: Lane): V2 => ({ x: l.start.x + l.dir.x * l.len, z: l.start.z + l.dir.z * l.len })
  const finish = (pts: V2[], kind: Turn['kind']): Turn => {
    const cum = [0]
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
    return { pts, cum, len: cum[cum.length - 1], kind }
  }

  for (const n of nodes) {
    const ro = n.round ? rounds.find((q) => Math.hypot(q.x - n.x, q.z - n.z) < 0.5)! : null
    for (const li of n.inLanes)
      for (const lo of n.outLanes) {
        if (lo.to === li.from) continue // no U-turns
        const E = endOf(li)
        const S = lo.start
        const cross = li.dir.x * lo.dir.z - li.dir.z * lo.dir.x
        const dot = li.dir.x * lo.dir.x + li.dir.z * lo.dir.z
        if (ro) {
          // around the island, counter-clockwise seen from above (angle decreasing in (x, z))
          const ang = (p: V2) => Math.atan2(p.z - n.z, p.x - n.x)
          const armIn = { x: -li.dir.x, z: -li.dir.z }
          const rtIn = right({ x: -armIn.x, z: -armIn.z })
          const off = li.w * LANE_OFFSET
          const pIn = { x: n.x + armIn.x * ro.ring + rtIn.x * off, z: n.z + armIn.z * ro.ring + rtIn.z * off }
          const rtOut = right(lo.dir)
          const offO = lo.w * LANE_OFFSET
          const pOut = { x: n.x + lo.dir.x * ro.ring + rtOut.x * offO, z: n.z + lo.dir.z * ro.ring + rtOut.z * offO }
          const a0 = ang(pIn)
          let sweep = a0 - ang(pOut)
          while (sweep <= 0.05) sweep += Math.PI * 2
          while (sweep > Math.PI * 2 + 0.05) sweep -= Math.PI * 2
          const pts: V2[] = [E]
          const steps = Math.max(4, Math.ceil(sweep / 0.25))
          for (let i = 0; i <= steps; i++) {
            const a = a0 - (sweep * i) / steps
            pts.push({ x: n.x + Math.cos(a) * ro.ring, z: n.z + Math.sin(a) * ro.ring })
          }
          pts.push(S)
          n.turns.set(`${li.id}>${lo.id}`, finish(pts, 'round'))
          continue
        }
        if (dot > 0.95) {
          n.turns.set(`${li.id}>${lo.id}`, finish([E, S], 'straight'))
          continue
        }
        // quadratic Bézier whose control point is where the two lane lines meet
        const det = -li.dir.x * lo.dir.z + lo.dir.x * li.dir.z
        let C = { x: (E.x + S.x) / 2, z: (E.z + S.z) / 2 }
        if (Math.abs(det) > 1e-6) {
          const dx = S.x - E.x
          const dz = S.z - E.z
          const a = (dx * -lo.dir.z - -lo.dir.x * dz) / det
          C = { x: E.x + li.dir.x * a, z: E.z + li.dir.z * a }
        }
        const pts: V2[] = []
        for (let i = 0; i <= 10; i++) {
          const t = i / 10
          const u = 1 - t
          pts.push({ x: u * u * E.x + 2 * u * t * C.x + t * t * S.x, z: u * u * E.z + 2 * u * t * C.z + t * t * S.z })
        }
        n.turns.set(`${li.id}>${lo.id}`, finish(pts, cross > 0 ? 'right' : 'left'))
      }
    // Lights only at the big junctions (every crossing, and T-junctions of two broad roads); the small T-junctions give
    // priority to the through road and the side road gives way.
    const arms = n.outLanes.length
    for (const li of n.inLanes) li.stem = arms >= 3 && !n.inLanes.some((o) => o !== li && o.dir.x * li.dir.x + o.dir.z * li.dir.z < -0.9)
    const narrowest = Math.min(...n.inLanes.map((l) => l.w), 9)
    n.signal = !n.round && (arms >= 4 || (arms === 3 && narrowest >= MAIN_W))
    n.priority = !n.round && !n.signal && arms >= 3
    n.offset = (n.id * 5.3) % 24
  }

  const spawn = nodes.filter((n) => n.inLanes.length === 1 && n.outLanes.length === 1).map((n) => n.outLanes[0])
  return { nodes, lanes, spawn }
}

export interface StepOptions {
  density: number // 0..1: how many of the cars are on the road
  flash: boolean // night: signals flash yellow
  dark: boolean // power cut: signals are out
  speed: number // simulation speed factor (0 = paused)
}

/** mulberry32: a small seeded generator so that tests are reproducible. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const SIGNAL = { green: 9, yellow: 2.2, allRed: 1.4 }

export class TrafficSim {
  net: Network
  cars: Car[] = []
  time = 0
  flash = false
  dark = false
  entered: { onRed: number; onGreen: number; onYellow: number } = { onRed: 0, onGreen: 0, onYellow: 0 }
  max: number
  private rnd: () => number
  private spawnT = 0
  private colors = 7

  constructor(roads: Road[], rounds: Round[], max: number, seed = 7) {
    this.max = max
    this.net = buildNetwork(roads, rounds)
    this.rnd = rng(seed)
    for (let i = 0; i < max; i++)
      this.cars.push({ id: i, active: false, lane: null, s: 0, v: 0, v0: 4, len: CAR_LEN, node: null, turn: null, ts: 0, next: null, despawn: false, color: i % this.colors, x: 0, z: 0, yaw: 0 })
  }

  get activeCount() {
    let n = 0
    for (const c of this.cars) if (c.active) n++
    return n
  }

  /** The light a car on `axis` sees at `node` right now. */
  light(node: Node, axis: 0 | 1): Light {
    if (this.dark) return 'x'
    if (this.flash) return 'f'
    const half = SIGNAL.green + SIGNAL.yellow + SIGNAL.allRed
    const u = (this.time + node.offset) % (2 * half)
    const active = u < half ? 0 : 1
    if (axis !== active) return 'r'
    const w = u % half
    return w < SIGNAL.green ? 'g' : w < SIGNAL.green + SIGNAL.yellow ? 'y' : 'r'
  }

  step(dtReal: number, o: StepOptions) {
    const dt = Math.min(dtReal, 0.1) * o.speed
    this.flash = o.flash
    this.dark = o.dark
    if (dt <= 0) return
    this.time += dt

    this.spawnT -= dt
    if (this.spawnT <= 0) {
      this.spawnT = 0.3 + this.rnd() * 0.5
      const target = Math.round(o.density * this.max)
      const active = this.activeCount
      if (active < target) this.trySpawn()
      else if (active > target) {
        const live = this.cars.filter((c) => c.active && !c.despawn)
        if (live.length) live[Math.floor(this.rnd() * live.length)].despawn = true
      }
    }
    for (const lane of this.net.lanes) this.stepLane(lane, dt)
    for (const c of this.cars) if (c.active && c.node) this.stepNode(c, dt)
    for (const c of this.cars) if (c.active) this.pose(c)
  }

  private trySpawn() {
    const spawn = this.net.spawn
    if (!spawn.length) return
    const lane = spawn[Math.floor(this.rnd() * spawn.length)]
    const back = lane.cars[lane.cars.length - 1]
    if (back && back.s < CAR_LEN + 3) return
    const c = this.cars.find((x) => !x.active)
    if (!c) return
    c.active = true
    c.despawn = false
    c.lane = lane
    c.node = null
    c.turn = null
    c.s = 0
    c.v0 = lane.limit * (0.82 + this.rnd() * 0.28)
    c.v = c.v0 * 0.6
    c.color = Math.floor(this.rnd() * this.colors)
    c.next = this.pickNext(lane)
    lane.cars.push(c)
    this.pose(c)
  }

  private pickNext(lane: Lane): Lane | null {
    const n = lane.to
    const opts = n.outLanes.filter((o) => o.to !== lane.from)
    if (!opts.length) return null
    const w = opts.map((o) => {
      const k = n.turns.get(`${lane.id}>${o.id}`)?.kind
      return k === 'straight' ? 0.62 : k === 'right' ? 0.23 : k === 'left' ? 0.15 : 1
    })
    let r = this.rnd() * w.reduce((a, b) => a + b, 0)
    for (let i = 0; i < opts.length; i++) {
      r -= w[i]
      if (r <= 0) return opts[i]
    }
    return opts[opts.length - 1]
  }

  /** Whether the front car of `lane` may leave it now (light, room in the next lane, room in the junction). */
  private canEnter(c: Car, lane: Lane): boolean {
    const n = lane.to
    const next = c.next
    if (!next) return true // dead end: the car drives off the map
    const turn = n.turns.get(`${lane.id}>${next.id}`)!
    const tail = next.cars[next.cars.length - 1]
    if (tail && tail.s < CAR_LEN + 0.5) return false
    // cars already crossing toward the same lane must be far enough ahead (they follow each other along the turn)
    for (const q of next.incoming) if (turn.len - (q.turn!.len - q.ts) < CAR_LEN + 0.6) return false
    // a short link between two junctions holds only a car or two: do not push more in than fit
    if (next.cars.length + next.incoming.length >= Math.max(1, Math.floor(next.len / (CAR_LEN + MIN_GAP + 0.15)))) return false
    if (n.round) return n.occupants.length < 3
    if (n.signal) {
      const L = this.light(n, lane.axis)
      if (L === 'r') return false
      if (L === 'y') {
        const dist = lane.len - c.s
        if (dist > (c.v * c.v) / (2 * BRK) + 0.35) return false // can still stop: stop
      }
      if ((L === 'f' || L === 'x') && n.occupants.length > 0) return false // uncontrolled: one at a time
    } else if (n.priority && lane.stem) {
      // side road: wait until the junction is empty and nothing is bearing down on it along the through road
      if (n.occupants.length > 0) return false
      for (const o of n.inLanes) {
        if (o.stem) continue
        const f = o.cars[0]
        if (f && o.len - f.s < 7.5 && f.v > 0.3) return false
      }
    }
    if (turn.kind === 'left') {
      // give way to oncoming traffic that is about to cross
      for (const o of n.inLanes) {
        if (o === lane || o.axis !== lane.axis || o.dir.x * lane.dir.x + o.dir.z * lane.dir.z > -0.9) continue
        const f = o.cars[0]
        if (f && o.len - f.s < 6 && f.v > 0.4) return false
      }
    }
    return true
  }

  private stepLane(lane: Lane, dt: number) {
    const cars = lane.cars
    let leaving: Car | null = null
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      let vt = c.v0
      if (i > 0) {
        const lead = cars[i - 1]
        const gap = lead.s - c.s - c.len
        vt = Math.min(vt, Math.max(0, gap - MIN_GAP) / TAU + Math.max(0, lead.v * 0.5))
        if (gap < MIN_GAP) vt = Math.min(vt, lead.v * 0.8)
      } else {
        const dist = lane.len - c.s
        const go = this.canEnter(c, lane)
        if (!go) vt = Math.min(vt, Math.sqrt(2 * BRK * Math.max(0, dist - STOP_GAP)))
        else if (c.next && dist < 5) {
          const k = lane.to.turns.get(`${lane.id}>${c.next.id}`)?.kind
          if (k && k !== 'straight') vt = Math.min(vt, 2.4 + dist * 0.25)
        }
      }
      if (c.despawn && !c.next) vt = Math.min(vt, c.v0)
      c.v = vt > c.v ? Math.min(vt, c.v + ACC * dt) : Math.max(vt, c.v - BRK * dt)
      c.s += c.v * dt
      if (i === 0 && c.s >= lane.len) {
        if (!c.next) {
          c.active = false
          c.lane = null
          leaving = c
        } else if (this.canEnter(c, lane)) {
          const over = c.s - lane.len
          const turn = lane.to.turns.get(`${lane.id}>${c.next.id}`)!
          const L = lane.to.signal ? this.light(lane.to, lane.axis) : 'g'
          if (L === 'r') this.entered.onRed++
          else if (L === 'y') this.entered.onYellow++
          else this.entered.onGreen++
          c.node = lane.to
          c.turn = turn
          c.ts = over
          c.lane = null
          lane.to.occupants.push(c)
          c.next.incoming.push(c)
          leaving = c
        } else {
          c.s = lane.len - 0.005
          c.v = 0
        }
      }
    }
    if (leaving) cars.shift()
  }

  private stepNode(c: Car, dt: number) {
    const turn = c.turn!
    const lane = c.next!
    let target = turn.kind === 'straight' ? Math.max(2.6, c.v0 * 0.85) : 2.3
    // cars crossing toward the same lane keep their order and do not run into the one ahead
    const idx = lane.incoming.indexOf(c)
    let capTs = turn.len
    // the car already on the lane ahead of the exit: do not leave the junction faster than it drives
    const tail = lane.cars[lane.cars.length - 1]
    if (tail && idx === 0) {
      const gapOut = tail.s + (turn.len - c.ts) - c.len
      if (gapOut < 3) target = Math.min(target, tail.v * 1.05 + 0.2)
    }
    if (idx > 0) {
      const q = lane.incoming[idx - 1]
      const aheadAt = q.turn!.len - q.ts // how far q still has to go before it leaves the junction
      const myGap = turn.len - c.ts - aheadAt
      if (myGap < CAR_LEN + 2.5) target = Math.min(target, q.v * 1.05 + 0.2)
      capTs = c.ts + Math.max(0, myGap - (CAR_LEN + 0.25)) // never closer than a car length behind q at the exit
      capTs = Math.min(capTs, turn.len - 0.001)
    }
    c.v = target > c.v ? Math.min(target, c.v + ACC * dt) : Math.max(target, c.v - BRK * dt)
    c.ts = Math.min(c.ts + c.v * dt, idx > 0 ? Math.max(c.ts, capTs) : turn.len + 5)
    if (idx === 0 && c.ts >= turn.len) {
      const n = c.node!
      n.occupants.splice(n.occupants.indexOf(c), 1)
      c.node = null
      c.turn = null
      c.lane = lane
      lane.incoming.shift()
      c.s = c.ts - turn.len
      c.next = this.pickNext(lane)
      lane.cars.push(c)
    }
  }

  private pose(c: Car) {
    if (c.lane) {
      const l = c.lane
      c.x = l.start.x + l.dir.x * c.s
      c.z = l.start.z + l.dir.z * c.s
      c.yaw = Math.atan2(l.dir.x, l.dir.z)
    } else if (c.turn) {
      const t = c.turn
      const d = Math.min(Math.max(c.ts, 0), t.len)
      let i = 1
      while (i < t.cum.length - 1 && t.cum[i] < d) i++
      const a = t.pts[i - 1]
      const b = t.pts[i]
      const seg = t.cum[i] - t.cum[i - 1] || 1
      const f = (d - t.cum[i - 1]) / seg
      c.x = a.x + (b.x - a.x) * f
      c.z = a.z + (b.z - a.z) * f
      c.yaw = Math.atan2(b.x - a.x, b.z - a.z)
    }
  }

  stats() {
    let moving = 0
    let waiting = 0
    let inJunction = 0
    for (const c of this.cars) {
      if (!c.active) continue
      if (c.node) inJunction++
      if (c.v > 0.3) moving++
      else waiting++
    }
    return { active: moving + waiting, moving, waiting, inJunction, time: this.time, enteredOnRed: this.entered.onRed, enteredOnYellow: this.entered.onYellow, enteredOnGreen: this.entered.onGreen }
  }
}
