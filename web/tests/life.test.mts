// Tests of the harbour and tractor logic (no browser, no three.js): run with `npm run test:life`.
import { HARBOR, HarborSim, SPEC, passingX, PASSING } from '../src/three/harborSim.ts'
import type { Vessel } from '../src/three/harborSim.ts'
import { drivable, fieldAt, planFarm, tractorAt, SHIFTS, along } from '../src/three/farmSim.ts'
import { farmCells, VILLAGES } from '../src/three/countryMap.ts'
import { ROADS } from '../src/three/cityRoads.ts'

let fails = 0
const check = (name: string, ok: boolean, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) fails++
}

/* ================= harbour ================= */
type P = { x: number; z: number }
const segDist = (p: P, a: P, b: P) => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p.x - a.x - k * dx, p.z - a.z - k * dz)
}
/** Points along a vessel's centre line, bow to stern; half the beam is its radius. */
const hull = (v: Vessel) => {
  const half = SPEC[v.kind].len / 2 - SPEC[v.kind].beam / 3
  return Array.from({ length: 9 }, (_, i) => {
    const s = -half + (i / 8) * 2 * half
    return { x: v.x + Math.cos(v.yaw) * s, z: v.z + Math.sin(v.yaw) * s }
  })
}
const ROCK = 1.1
const walls: [P, P][] = [
  [{ x: HARBOR.x0, z: -35 }, { x: HARBOR.x0, z: HARBOR.mouthZ }],
  [{ x: HARBOR.x0, z: HARBOR.mouthZ }, { x: HARBOR.mouth[0], z: HARBOR.mouthZ }],
  [{ x: HARBOR.x1, z: -34 }, { x: HARBOR.x1, z: HARBOR.mouthZ }],
  [{ x: HARBOR.x1, z: HARBOR.mouthZ }, { x: HARBOR.mouth[1], z: HARBOR.mouthZ }],
]

for (const [label, factor, seed] of [['1×', 1, 11], ['1,8×', 1.8, 11], ['0,6×', 0.6, 97]] as const) {
  const sim = new HarborSim(seed)
  let minGap = 99
  let minWall = 99
  let maxQuay = -99
  let twoUnderWay = 0
  let sharedBerth = 0
  let maxJump = 0
  let maxIdleFairway = 0
  let idle = 0
  const last = sim.vessels.map((v) => ({ x: v.x, z: v.z, phase: v.phase, yaw: v.yaw }))
  let maxSpin = 0
  const dt = (1 / 30) * factor
  for (let step = 0; sim.time < 40 * 60; step++) {
    sim.step(dt)
    const seen = sim.vessels.filter((v) => v.phase !== 'away')
    for (let a = 0; a < seen.length; a++) {
      for (let b = a + 1; b < seen.length; b++) {
        const A = hull(seen[a])
        const B = hull(seen[b])
        let d = 99
        for (const p of A) for (const q of B) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z))
        minGap = Math.min(minGap, d - (SPEC[seen[a].kind].beam + SPEC[seen[b].kind].beam) / 2)
      }
      const v = seen[a]
      for (const p of hull(v)) for (const [w0, w1] of walls) minWall = Math.min(minWall, segDist(p, w0, w1) - ROCK - SPEC[v.kind].beam / 2)
      if (v.x > HARBOR.x0 && v.x < HARBOR.x1) maxQuay = Math.max(maxQuay, v.z + (Math.abs(Math.sin(v.yaw)) * SPEC[v.kind].len) / 2 - HARBOR.quayZ)
    }
    if (sim.vessels.filter((v) => v.phase === 'entering' || v.phase === 'leaving').length > 1) twoUnderWay++
    const berths = sim.vessels.map((v) => v.berth).filter((b) => b >= 0)
    if (new Set(berths).size !== berths.length) sharedBerth++
    idle = sim.holder === null && sim.vessels.some((v) => v.phase === 'docked' && v.timer <= 0) ? idle + dt : 0
    maxIdleFairway = Math.max(maxIdleFairway, idle)
    sim.vessels.forEach((v, i) => {
      if (v.phase !== 'away' && last[i].phase !== 'away') {
        maxJump = Math.max(maxJump, Math.hypot(v.x - last[i].x, v.z - last[i].z))
        let d = v.yaw - last[i].yaw
        while (d > Math.PI) d -= 2 * Math.PI
        while (d < -Math.PI) d += 2 * Math.PI
        maxSpin = Math.max(maxSpin, Math.abs(d))
      }
      Object.assign(last[i], { x: v.x, z: v.z, phase: v.phase, yaw: v.yaw })
    })
  }
  const calls = sim.vessels.map((v) => v.calls)
  console.log(`-- liman ${label}: ${(sim.time / 60).toFixed(0)} dk, yanaşma sayıları ${calls.join(' ')}`)
  check('gemiler birbirine değmiyor', minGap > 0, `en yakın boşluk ${minGap.toFixed(2)}`)
  check('mendireklere değmiyor', minWall > 0, `en yakın boşluk ${minWall.toFixed(2)}`)
  check('rıhtıma bindirmiyor', maxQuay < 0, `en yakın ${(-maxQuay).toFixed(2)}`)
  check('kanalda aynı anda tek gemi', twoUnderWay === 0)
  check('bir yanaşma yerine tek gemi', sharedBerth === 0)
  check('ışınlanma yok', maxJump < 0.5 * Math.max(1, factor), `en büyük adım ${maxJump.toFixed(2)}`)
  check('ani dönüş yok', maxSpin < 0.2 * Math.max(1, factor), `en büyük ${maxSpin.toFixed(3)} rad/adım`)
  check('her gemi en az 5 kez yanaşıp çıkıyor', calls.every((c) => c >= 5))
  check('kanal boşken bekleyen gemi kalmıyor', maxIdleFairway < 0.2)
}
{
  const a = new HarborSim()
  const before = JSON.stringify(a.stats())
  a.step(0)
  check('duraklatınca gemiler durur', JSON.stringify(a.stats()) === before)
  a.step(5)
  check('açılışta liman hareketli (ilk 5 sn)', JSON.stringify(a.stats()) !== before && a.vessels.some((v) => v.phase === 'entering'))
  check('açıktan geçen gemiler limanın uzağında', PASSING.every((p) => p.z < -135 && Math.abs(passingX(p, 1e4)) <= 340))
}

/* ================= tractors ================= */
const cells = farmCells()
let seed = 5
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
for (const [label, fields] of [['tüm hücreler', cells], ['üçte ikisi', cells.filter(() => rnd() < 0.64)]] as const) {
  const plan = planFarm([...fields])
  console.log(`-- traktör (${label}): ${plan.length} traktör, tarla sayıları ${plan.map((t) => t.fields.length).join(' ')}`)
  check('dört köyün dördünde de traktör var', plan.length === VILLAGES.length)
  check('her traktörün en az 2 tarlası var', plan.every((t) => t.fields.length >= 2))
  const rects = plan.flatMap((t) => t.fields.map((f) => f.rect))
  check('tarlalar paylaşılmıyor', new Set(rects).size === rects.length)
  let offLand = 0
  let onRoad = 0
  let inField = 0
  for (const t of plan)
    for (const f of t.fields) {
      for (const p of [f.out, f.back])
        for (let s = 0; s <= p.len; s += 0.25) {
          const q = along(p, s)
          if (!drivable(t.village, q.x, q.z)) offLand++
          if (ROADS.some((r) => segDist(q, { x: r.x1, z: r.z1 }, { x: r.x2, z: r.z2 }) < r.w / 2 + 0.6)) onRoad++
        }
      for (let s = 0; s <= f.plough.len; s += 0.25) {
        const q = along(f.plough, s)
        if (q.x < f.rect.x0 || q.x > f.rect.x1 || q.z < f.rect.z0 || q.z > f.rect.z1) inField++
      }
    }
  check('yol: köy evleri, gölet, sera, tepe, deniz ve şehirden uzak', offLand === 0)
  check('asfalt yola (trafiğe) çıkmıyor', onRoad === 0)
  check('sürüm tarlanın içinde kalıyor', inField === 0)

  // three whole days of the simulated clock, one simulated minute at a time
  let maxStep = 0
  let nightMoves = 0
  const worked = plan.map(() => new Set<number>())
  const prev = plan.map((t, i) => tractorAt(t, i, 100, 0))
  for (let m = 0; m < 3 * 24 * 60; m++) {
    const day = 100 + Math.floor(m / 1440)
    const h = (m % 1440) / 60
    plan.forEach((t, i) => {
      const s = tractorAt(t, i, day, h)
      maxStep = Math.max(maxStep, Math.hypot(s.x - prev[i].x, s.z - prev[i].z))
      if ((h < SHIFTS[0][0] - 1 || h > SHIFTS[1][1] + 1) && s.mode !== 'parked') nightMoves++
      if (s.mode === 'plough') worked[i].add(s.field)
      prev[i] = s
    })
  }
  check('traktör sıçramıyor (1 sim dakikasında < 3,5 birim)', maxStep < 3.5, `en büyük ${maxStep.toFixed(2)}`)
  check('gece park halinde', nightMoves === 0)
  check('3 günde her tarla sürülüyor', worked.every((w, i) => w.size === plan[i].fields.length))
  const t = plan[0]
  const mid = tractorAt(t, 0, 100, 9)
  const half = fieldAt(t, 0, mid.field, 100, 9)
  const full = fieldAt(t, 0, mid.field, 100, SHIFTS[0][1] + 0.01)
  const len = t.fields[mid.field].plough.len
  check('sürülen alan traktörle birlikte büyüyor', mid.mode === 'plough' && half.done > 0.3 * len && half.done < 0.6 * len && full.done === len && full.alpha === 1)
  let faded = true
  plan.forEach((tr, i) =>
    tr.fields.forEach((_, f) => {
      // just before its next turn a field has gone back to its old colour
      for (let n = 0; n < 3 * 24 * 4; n++) {
        const day = 100 + Math.floor(n / 96)
        const h = (n % 96) / 4
        const next = tractorAt(tr, i, day, h + 0.25)
        const now = tractorAt(tr, i, day, h)
        if (now.mode !== 'plough' && next.mode === 'plough' && next.field === f && h < 24 && fieldAt(tr, i, f, day, h).alpha > 0.05) faded = false
      }
    }),
  )
  check('sıra gelmeden tarla eski rengine dönmüş oluyor', faded)
}

console.log(fails ? `${fails} kontrol BAŞARISIZ` : 'Tüm kontroller geçti')
if (fails) process.exit(1)
