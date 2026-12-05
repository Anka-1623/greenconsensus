// The committed WebAssembly engine must generate the same world as the native one (`npm run test:parity`).
// The golden file is written by the native test crates/gc-api/tests/world.rs.
import fs from 'node:fs'
import { initSync, WasmEngine } from '../src/wasm/gc_wasm.js'

initSync({ module: fs.readFileSync(new URL('../src/wasm/gc_wasm_bg.wasm', import.meta.url)) })
const golden = JSON.parse(fs.readFileSync(new URL('../../crates/gc-api/tests/world.golden.json', import.meta.url)))

const engine = new WasmEngine()
const snap = JSON.parse(engine.snapshot())
const now = {
  homes: snap.homes.map((h) => h.spec),
  city: JSON.parse(engine.request('GET', '/api/city', '').text),
  totals: snap.totals,
  city_day: snap.city.day,
}

const diffs = []
function same(a, b, path) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a))) diffs.push(`${path}: ${a} != ${b}`)
  } else if (a !== null && typeof a === 'object' && b !== null && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) same(a[k], b[k], `${path}.${k}`)
  } else if (a !== b) diffs.push(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)
}
same(golden, now, 'world')

if (diffs.length) {
  console.log(`FAIL  wasm engine differs from the native world in ${diffs.length} values:`)
  console.log(diffs.slice(0, 8).join('\n'))
  console.log('Stale package? Run ./scripts/build-wasm.sh')
  process.exit(1)
}
console.log(`PASS  wasm engine matches the native world (${now.homes.length} homes, ${now.city.buildings.length} buildings)`)
