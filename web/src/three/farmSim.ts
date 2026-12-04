// Tractors and their fields, without three.js (see ./farm.ts for drawing). Each village has one tractor that works a few
// fields in turn, in two shifts a day of the *simulated* clock. Everything is a function of that clock, so pausing,
// speeding up or restarting the simulation shows the matching state. Decoration only: no energy is accounted.
import { CD, CITY, coastZ, CW, EAST_HILLS, EXTRA_FIELDS, GREENHOUSE_BOX, onHillside, POND_BOX, ROAD_KEEP, VILLAGES, villageBox } from './countryMap'
import type { Box } from './countryMap'

export interface P {
  x: number
  z: number
}

/** Working hours (simulated clock) and how long the drive to or from the field takes. */
export const SHIFTS: [number, number][] = [[7, 11.5], [13, 17.5]]
export const TRAVEL = 0.5
/** The tractors do not all set off in the same minute. */
const STAGGER = 0.08
export const ROW = 1.2
const MARGIN = 1.2
const FIELDS_PER_TRACTOR = 3

export interface Path {
  pts: P[]
  at: number[]
  len: number
}
function path(pts: P[]): Path {
  const clean = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.02)
  const at = [0]
  for (let i = 1; i < clean.length; i++) at.push(at[i - 1] + Math.hypot(clean[i].x - clean[i - 1].x, clean[i].z - clean[i - 1].z))
  return { pts: clean, at, len: at[at.length - 1] }
}
export function along(p: Path, s: number): { x: number; z: number; yaw: number } {
  const d = Math.max(0, Math.min(p.len, s))
  let i = 1
  while (i < p.at.length - 1 && p.at[i] < d) i++
  const a = p.pts[i - 1]
  const b = p.pts[i]
  const k = (d - p.at[i - 1]) / (p.at[i] - p.at[i - 1] || 1)
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.z - a.z, b.x - a.x) }
}

/** One furrow strip of a field: it runs from `from` to `to` at `z`; `start` is where it begins along the plough path. */
export interface Strip {
  z: number
  from: number
  to: number
  start: number
}
export interface Field {
  rect: Box
  /** parking place → first furrow */
  out: Path
  plough: Path
  /** last furrow → parking place */
  back: Path
  strips: Strip[]
}
export interface Tractor {
  village: number
  park: P
  fields: Field[]
}

/** May a tractor of village `v` stand at (x, z)? */
export function drivable(v: number, x: number, z: number) {
  const inBox = (b: Box, pad = 0) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad
  if (inBox({ x0: CITY.x0 - 2, x1: CITY.x1 + 2, z0: -60, z1: CITY.z1 + 1 })) return false
  if (ROAD_KEEP.some((b) => inBox(b, 0.6))) return false
  if (inBox(POND_BOX) || inBox(GREENHOUSE_BOX) || inBox(EAST_HILLS) || onHillside(x, z, 0.95)) return false
  if (z < coastZ(x) + 4) return false
  // villages: only their own main street
  return VILLAGES.every((o, i) => !inBox(villageBox(o)) || (i === v && Math.abs(z - o.z) < 0.5))
}
function clear(v: number, p: Path) {
  for (let s = 0; s <= p.len; s += 0.5) {
    const q = along(p, s)
    if (!drivable(v, q.x, q.z)) return false
  }
  return true
}

function makeField(v: number, park: P, dir: number, rect: Box): Field | null {
  const village = VILLAGES[v]
  const box = villageBox(village)
  // farm tracks run in the gaps between the cells; take the first one past the edge of the village
  const first = -250 - (CW - 17.6) / 2
  const edge = dir > 0 ? box.x1 + 0.3 : box.x0 - 0.3
  const trackX = first + (dir > 0 ? Math.ceil((edge - first) / CW) : Math.floor((edge - first) / CW)) * CW
  const gap = (CD - (rect.z1 - rect.z0)) / 2
  const north = Math.abs(rect.z0 - gap - village.z) < Math.abs(rect.z1 + gap - village.z)
  const trackZ = north ? rect.z0 - gap : rect.z1 + gap
  const west = Math.abs(rect.x0 - trackX) < Math.abs(rect.x1 - trackX)
  const xa = rect.x0 + MARGIN
  const xb = rect.x1 - MARGIN
  const entryX = west ? xa : xb
  const farX = west ? xb : xa

  const rows = Math.floor((rect.z1 - rect.z0 - 1.2) / ROW)
  const pad = (rect.z1 - rect.z0 - rows * ROW) / 2
  const rowZ = (k: number) => (north ? rect.z0 + pad + ROW * (k + 0.5) : rect.z1 - pad - ROW * (k + 0.5))
  const pts: P[] = []
  const strips: Strip[] = []
  let length = 0
  const push = (p: P) => {
    const last = pts[pts.length - 1]
    if (last) length += Math.hypot(p.x - last.x, p.z - last.z)
    pts.push(p)
  }
  for (let k = 0; k < rows; k++) {
    const from = k % 2 === 0 ? entryX : farX
    const to = k % 2 === 0 ? farX : entryX
    const z = rowZ(k)
    if (k > 0) {
      // rounded turn on the headland
      const prev = rowZ(k - 1)
      const out = Math.sign(from - to) * 0.6
      push({ x: from + out * 0.75, z: prev + (z - prev) * 0.2 })
      push({ x: from + out, z: (prev + z) / 2 })
      push({ x: from + out * 0.75, z: prev + (z - prev) * 0.8 })
    }
    push({ x: from, z })
    strips.push({ z, from, to, start: length })
    push({ x: to, z })
  }
  const plough = path(pts)
  const lane: P[] = [park, { x: trackX, z: village.z }, { x: trackX, z: trackZ }, { x: entryX, z: trackZ }]
  const out = path([...lane, { x: entryX, z: rowZ(0) }])
  const end = pts[pts.length - 1]
  const back = path([end, { x: entryX, z: end.z }, ...[...lane].reverse()])
  if (!clear(v, out) || !clear(v, back)) return null
  return { rect, out, plough, back, strips }
}

/**
 * Gives every village a tractor and up to three fields near it, preferring those towards the city and, of those,
 * the ones that `isField` says are already farmland.
 */
export function planFarm(cells: Box[], isField: (cell: Box) => boolean = () => true): Tractor[] {
  const fields = [...EXTRA_FIELDS, ...cells]
  const taken = new Set<Box>()
  return VILLAGES.map((village, v) => {
    const near = fields
      .map((rect) => {
        const x = (rect.x0 + rect.x1) / 2
        const z = (rect.z0 + rect.z1) / 2
        return { rect, x, d: Math.hypot(x - village.x, z - village.z), score: Math.hypot(x - village.x, z - village.z) + 0.35 * Math.hypot(x + 14, z - 2) + (isField(rect) || EXTRA_FIELDS.includes(rect) ? 0 : 30) }
      })
      .filter((f) => f.d < 70)
      .sort((a, b) => a.score - b.score)
    // all fields of one tractor leave the village by the same end of the street
    const options = [1, -1].map((dir) => {
      const park = { x: village.x + dir * 15.5, z: village.z }
      const found: { f: Field; score: number }[] = []
      for (const c of near) {
        if (found.length === FIELDS_PER_TRACTOR) break
        if (taken.has(c.rect) || Math.sign(c.x - village.x) !== dir) continue
        const f = makeField(v, park, dir, c.rect)
        if (f) found.push({ f, score: c.score })
      }
      const score = found.reduce((a, b) => a + b.score, 0) / (found.length || 1)
      return { park, found, score }
    })
    options.sort((a, b) => b.found.length - a.found.length || a.score - b.score)
    const best = options[0]
    for (const { f } of best.found) taken.add(f.rect)
    return { village: v, park: best.park, fields: best.found.map((x) => x.f) }
  }).filter((t) => t.fields.length > 0)
}

/* ---------------- schedule ---------------- */
export type Mode = 'parked' | 'out' | 'plough' | 'back'
export interface TractorState {
  mode: Mode
  x: number
  z: number
  yaw: number
  field: number
}
const fieldOfShift = (shift: number, n: number) => ((shift % n) + n) % n

/** Where tractor `i` is on simulated day `day` at hour `h`. */
export function tractorAt(t: Tractor, i: number, day: number, h: number): TractorState {
  const local = h - i * STAGGER
  for (let k = 0; k < SHIFTS.length; k++) {
    const [start, end] = SHIFTS[k]
    const field = fieldOfShift(day * SHIFTS.length + k, t.fields.length)
    const f = t.fields[field]
    if (local >= start - TRAVEL && local < start) return { mode: 'out', field, ...along(f.out, ((local - start + TRAVEL) / TRAVEL) * f.out.len) }
    if (local >= start && local < end) return { mode: 'plough', field, ...along(f.plough, ((local - start) / (end - start)) * f.plough.len) }
    if (local >= end && local < end + TRAVEL) return { mode: 'back', field, ...along(f.back, ((local - end) / TRAVEL) * f.back.len) }
  }
  const first = t.fields[0].out
  return { mode: 'parked', field: -1, ...along(first, 0) }
}

/** Freshly turned soil stays dark for a few hours, then fades until the field is due again. */
const FADE_FROM = 3
const FADE_TO = 17
export interface FieldState {
  /** distance along the plough path that has been turned */
  done: number
  /** how dark the turned soil still is */
  alpha: number
}
export function fieldAt(t: Tractor, i: number, field: number, day: number, h: number): FieldState {
  const local = h - i * STAGGER
  const plough = t.fields[field].plough
  const now = day * 24 + local
  // walk back through the shifts to the latest one that has started on this field
  for (let shift = day * SHIFTS.length + SHIFTS.length - 1; shift >= day * SHIFTS.length - 2 * t.fields.length; shift--) {
    if (fieldOfShift(shift, t.fields.length) !== field) continue
    const d = Math.floor(shift / SHIFTS.length)
    const [start, end] = SHIFTS[shift - d * SHIFTS.length]
    const t0 = d * 24 + start
    const t1 = d * 24 + end
    if (now < t0) continue
    if (now < t1) return { done: ((now - t0) / (t1 - t0)) * plough.len, alpha: 1 }
    const k = Math.max(0, Math.min(1, (now - t1 - FADE_FROM) / (FADE_TO - FADE_FROM)))
    return { done: plough.len, alpha: 1 - k * k * (3 - 2 * k) }
  }
  return { done: 0, alpha: 0 }
}
