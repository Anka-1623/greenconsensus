// Tests of the city traffic logic (no browser, no three.js): run with `npm run test:traffic`.
// The network is built from the real road list, then driven for simulated minutes.
import { buildNetwork, TrafficSim } from '../src/three/trafficSim.ts'
import { ROADS, ROUNDS } from '../src/three/cityRoads.ts'

let fails = 0
const check = (name: string, ok: boolean, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) fails++
}
const DT = 1 / 30

// ---- the lane graph
const net = buildNetwork(ROADS, ROUNDS)
console.log(`${net.nodes.length} düğüm, ${net.lanes.length} şerit, ${net.spawn.length} harita girişi, ${net.nodes.filter((n) => n.signal).length} ışıklı kavşak`)
check('her yol parçası iki yönlü', net.lanes.length % 2 === 0)
check('çok kısa şerit yok (≥ 1,5 birim)', net.lanes.every((l) => l.len >= 1.5), `en kısa ${Math.min(...net.lanes.map((l) => l.len)).toFixed(2)}`)
check('her kavşakta her giriş için çıkış yolları tanımlı', net.nodes.every((n) => n.inLanes.every((li) => n.outLanes.filter((lo) => lo.to !== li.from).every((lo) => n.turns.has(`${li.id}>${lo.id}`)))))
check('en az 3 harita girişi', net.spawn.length >= 3)
check('ışıklar yalnız büyük kavşaklarda, göbekte yok', net.nodes.some((n) => n.signal) && net.nodes.filter((n) => n.round).every((n) => !n.signal) && net.nodes.filter((n) => n.signal).length < net.nodes.length / 2)
const seen = new Set<number>([net.spawn[0].from.id])
const q = [net.spawn[0].from]
while (q.length) for (const o of q.pop()!.outLanes) if (!seen.has(o.to.id)) (seen.add(o.to.id), q.push(o.to))
const used = net.nodes.filter((n) => n.outLanes.length > 0)
check('yol ağı tek parça', used.every((n) => seen.has(n.id)))
const rb = net.nodes.find((n) => n.round)!
let minR = 99
for (const t of rb.turns.values()) for (const p of t.pts) minR = Math.min(minR, Math.hypot(p.x - rb.x, p.z - rb.z))
check('göbek yolları adanın içinden geçmez (yarıçap > 2,2)', minR > 2.2, `en yakın ${minR.toFixed(2)}`)

// ---- driving: 10 simulated minutes at full density
const noOverlap = (sim: TrafficSim) => {
  for (const l of sim.net.lanes) for (let k = 1; k < l.cars.length; k++) if (l.cars[k - 1].s - l.cars[k].s - l.cars[k].len < -0.15) return false
  return true
}
const run = (sim: TrafficSim, minutes: number, o: { density: number; flash: boolean; dark: boolean; speed: number }) => {
  let overlaps = 0
  let atRed = 0
  for (let i = 0; i < 30 * 60 * minutes; i++) {
    sim.step(DT, o)
    if (!noOverlap(sim)) overlaps++
    if (i % 30 === 0)
      for (const l of sim.net.lanes) {
        const f = l.cars[0]
        if (f && l.to.signal && sim.light(l.to, l.axis) === 'r' && f.v < 0.05 && l.len - f.s < 0.6) atRed++
      }
  }
  return { overlaps, atRed, st: sim.stats() }
}
{
  const sim = new TrafficSim(ROADS, ROUNDS, 46, 7)
  const { overlaps, atRed, st } = run(sim, 10, { density: 1, flash: false, dark: false, speed: 1 })
  check('araçlar aynı şeritte üst üste binmez', overlaps === 0, `${overlaps} çakışma`)
  check('kırmızıda duran araçlar var', atRed > 5, `${atRed} örnek`)
  check('kırmızıda kavşağa girilmez', st.enteredOnRed === 0, `kırmızı ${st.enteredOnRed}, sarı ${st.enteredOnYellow}, yeşil ${st.enteredOnGreen}`)
  check('trafik akar, kilitlenme yok', st.moving >= st.active * 0.45 && st.enteredOnGreen + st.enteredOnYellow > 200, `${st.moving}/${st.active} hareketli, ${st.enteredOnGreen + st.enteredOnYellow} kavşak geçişi`)
}

// ---- density follows the target; pause freezes
{
  const sim = new TrafficSim(ROADS, ROUNDS, 46, 3)
  for (let i = 0; i < 30 * 240; i++) sim.step(DT, { density: 0.1, flash: false, dark: false, speed: 1 })
  const low = sim.activeCount
  for (let i = 0; i < 30 * 240; i++) sim.step(DT, { density: 0.9, flash: false, dark: false, speed: 1 })
  const high = sim.activeCount
  check('yoğunluk hedefi izlenir (0,1 → az, 0,9 → çok)', low <= 10 && high >= 30, `${low} → ${high}`)
  const snap = () => JSON.stringify(sim.cars.filter((c) => c.active).map((c) => [c.x.toFixed(3), c.z.toFixed(3)]))
  const before = snap()
  for (let i = 0; i < 60; i++) sim.step(DT, { density: 0.9, flash: false, dark: false, speed: 0 })
  check('duraklatınca araçlar ve ışıklar donar', before === snap())
}

// ---- the signal cycle
{
  const sim = new TrafficSim(ROADS, ROUNDS, 10, 1)
  const nd = net.nodes.find((n) => n.signal)!
  let both = 0
  let g0 = 0
  let g1 = 0
  for (let t = 0; t < 200; t += 0.1) {
    sim.time = t
    const a = sim.light(nd, 0)
    const b = sim.light(nd, 1)
    if ((a === 'g' || a === 'y') && (b === 'g' || b === 'y')) both++
    if (a === 'g') g0++
    if (b === 'g') g1++
  }
  check('iki eksen aynı anda yeşil/sarı olmaz, ikisi de yeşil alır', both === 0 && g0 > 100 && g1 > 100, `${g0}/${g1}`)
}

// ---- night, power cut, and a longer soak with several seeds
for (const [mode, o] of [
  ['normal', { density: 1, flash: false, dark: false, speed: 1 }],
  ['gece (sarı yanıp söner)', { density: 1, flash: true, dark: false, speed: 1 }],
  ['elektrik kesintisi (ışıklar sönük)', { density: 1, flash: false, dark: true, speed: 1 }],
] as const) {
  for (const seed of [1, 2]) {
    const sim = new TrafficSim(ROADS, ROUNDS, 46, seed)
    const { overlaps, st } = run(sim, 12, o)
    check(`${mode}, tohum ${seed}: çakışma yok, kilitlenme yok, kırmızıda geçiş yok`, overlaps === 0 && st.moving / Math.max(1, st.active) > 0.3 && st.enteredOnRed === 0 && st.active >= 40, `${st.moving}/${st.active} hareketli`)
  }
}

console.log(fails ? `\n${fails} kontrol BAŞARISIZ` : '\nTüm kontroller geçti')
process.exit(fails ? 1 : 0)
