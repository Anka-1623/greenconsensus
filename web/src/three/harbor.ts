// Draws the harbour (see ./harborSim.ts for the logic): quay, breakwaters, piers and the vessels that come and go.
// Decoration only: not in the engine's layout, no energy, can't be picked.
import * as THREE from 'three'
import { markM, NIGHT } from './cityModels'
import { coastZ } from './countryMap'
import { HARBOR, HarborSim, PASSING, passingX, SPEC } from './harborSim'
import type { Kind } from './harborSim'
import { beam, blob, cyl, lamp, M, mesh, rbox, V } from './models'
import { bake } from './surroundings'

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const SEA = -0.55

let seed = 733
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

/** A hull outline with a pointed bow towards +x, `h` high. */
function hullGeo(len: number, beamW: number, h: number) {
  const l = len / 2
  const b = beamW / 2
  const s = new THREE.Shape()
  s.moveTo(-l, -b * 0.85)
  s.lineTo(-l + len * 0.1, -b)
  s.lineTo(l - len * 0.28, -b)
  s.quadraticCurveTo(l - len * 0.08, -b * 0.65, l, 0)
  s.quadraticCurveTo(l - len * 0.08, b * 0.65, l - len * 0.28, b)
  s.lineTo(-l + len * 0.1, b)
  s.lineTo(-l, b * 0.85)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  return g
}

function paints() {
  const window = std({ color: 0x2c3a46, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3, metalness: 0.4 })
  const red = std({ color: 0xff4a3d, emissive: 0xff2d20, emissiveIntensity: 0, roughness: 0.4 })
  const green = std({ color: 0x35e08a, emissive: 0x17d878, emissiveIntensity: 0, roughness: 0.4 })
  const white = std({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0, roughness: 0.4 })
  NIGHT.push({ m: window, k: 1.4 }, { m: red, k: 2.6 }, { m: green, k: 2.6 }, { m: white, k: 2.6 })
  const c = (color: number, roughness = 0.5) => std({ color, roughness })
  return {
    window, port: red, starboard: green, masthead: white,
    white: c(0xd9d6cd, 0.7), deck: c(0xb9a27c, 0.85), black: c(0x1d2228, 0.7), navy: c(0x1f3f66), blue: c(0x2f74b8), green: c(0x2f8a5f),
    orange: c(0xe8862e), red: c(0xb93a2e), rust: c(0x7a2f28, 0.7), yellow: c(0xe6b730), teal: c(0x2a8f93),
    sail: std({ color: 0xfdfaf2, roughness: 0.8, side: THREE.DoubleSide }),
  }
}
type Paints = ReturnType<typeof paints>

function navLights(g: THREE.Group, p: Paints, x: number, halfBeam: number, deck: number, mast: number) {
  rbox(0.16, 0.14, 0.12, p.port, x, deck + 0.2, -halfBeam, g, 0.02)
  rbox(0.16, 0.14, 0.12, p.starboard, x, deck + 0.2, halfBeam, g, 0.02)
  mesh(new THREE.SphereGeometry(0.11, 8, 6), p.masthead, x - 0.2, mast, 0, g)
}

/** Builds one vessel, bow towards +x, with y = 0 on the water line. */
function vessel(kind: Kind, p: Paints, colour: THREE.Material) {
  const { len, beam: w } = SPEC[kind]
  const g = new THREE.Group()
  const hull = (h: number, y: number, m: THREE.Material, k = 1, lk = 1) => mesh(hullGeo(len * lk, w * k, h), m, 0, y, 0, g)
  if (kind === 'ferry') {
    hull(0.4, -0.15, p.black)
    hull(0.55, 0.25, p.white, 1.04, 1.01)
    hull(0.07, 0.8, p.navy, 1.08, 1.015)
    rbox(len * 0.6, 0.78, w * 0.78, p.white, -0.5, 1.25, 0, g, 0.12)
    rbox(len * 0.56, 0.3, w * 0.8, p.window, -0.5, 1.3, 0, g, 0.02)
    rbox(len * 0.36, 0.62, w * 0.62, p.white, -0.9, 1.95, 0, g, 0.12)
    rbox(len * 0.32, 0.24, w * 0.64, p.window, -0.9, 2.0, 0, g, 0.02)
    cyl(0.32, 0.42, 0.9, colour, -2.1, 2.65, 0, g, 12)
    cyl(0.34, 0.34, 0.18, p.black, -2.1, 3.15, 0, g, 12)
    cyl(0.04, 0.04, 1.5, M.metal, 0.5, 2.9, 0, g, 6)
    navLights(g, p, 0.9, w * 0.4, 1.5, 3.65)
    for (const z of [-w * 0.46, w * 0.46]) for (const x of [-2.6, -0.4, 1.8]) mesh(new THREE.TorusGeometry(0.17, 0.06, 6, 12), p.orange, x, 0.98, z, g)
  } else if (kind === 'cargo') {
    hull(0.45, -0.15, p.black)
    hull(0.55, 0.3, p.rust, 1.03, 1.01)
    hull(0.08, 0.85, p.black, 1.06, 1.012)
    const boxes = [p.blue, p.orange, p.green, p.red, p.teal, p.yellow]
    for (let i = 0; i < 3; i++)
      for (const z of [-0.55, 0.55]) {
        const high = (i + (z > 0 ? 1 : 0)) % 3 === 0 ? 1 : 2
        for (let k = 0; k < high; k++) rbox(1.65, 0.55, 1.0, boxes[(i * 2 + k + (z > 0 ? 3 : 0)) % boxes.length], -1.2 + i * 1.8, 1.22 + k * 0.57, z, g, 0.03)
      }
    rbox(1.5, 1.7, w * 0.82, p.white, -len / 2 + 1.25, 1.75, 0, g, 0.1)
    rbox(1.54, 0.34, w * 0.86, p.window, -len / 2 + 1.25, 2.28, 0, g, 0.02)
    cyl(0.26, 0.3, 0.9, p.navy, -len / 2 + 0.8, 3.0, 0, g, 10)
    cyl(0.05, 0.05, 2.0, M.metal, len / 2 - 1.3, 1.9, 0, g, 6)
    navLights(g, p, -len / 2 + 1.9, w * 0.43, 1.7, 3.85)
    mesh(new THREE.SphereGeometry(0.1, 8, 6), p.masthead, len / 2 - 1.3, 2.95, 0, g)
  } else if (kind === 'fisher') {
    hull(0.3, -0.12, p.black)
    hull(0.38, 0.18, colour, 1.05, 1.02)
    hull(0.06, 0.56, p.white, 1.1, 1.035)
    hull(0.02, 0.6, p.deck, 0.82, 0.9)
    rbox(1.1, 0.75, w * 0.62, p.white, -0.85, 1.0, 0, g, 0.08)
    rbox(1.14, 0.24, w * 0.64, p.window, -0.85, 1.14, 0, g, 0.02)
    rbox(1.2, 0.08, w * 0.7, colour, -0.85, 1.42, 0, g, 0.02)
    cyl(0.035, 0.045, 1.8, M.metal, 0.35, 1.5, 0, g, 6)
    beam(V(0.35, 1.7, 0), V(1.6, 1.05, 0), 0.025, M.metal, g)
    blob(0.32, p.teal, 0.95, 0.74, 0.05, g, 0.3)
    for (const x of [0.5, 0.8]) mesh(new THREE.SphereGeometry(0.13, 8, 6), p.orange, x, 0.76, -0.38, g)
    navLights(g, p, -0.5, w * 0.4, 0.75, 2.45)
  } else {
    hull(0.25, -0.1, p.navy)
    hull(0.35, 0.15, p.white, 1.05, 1.02)
    hull(0.02, 0.5, p.deck, 0.8, 0.88)
    rbox(1.2, 0.3, w * 0.55, p.white, -0.4, 0.66, 0, g, 0.1)
    cyl(0.035, 0.05, 4.2, M.metal, 0.25, 2.55, 0, g, 6)
    beam(V(0.25, 1.15, 0), V(-1.6, 1.15, 0), 0.03, M.metal, g)
    const tri = (pts: [number, number][]) => {
      const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))))
      mesh(geo, p.sail, 0, 0, 0, g)
    }
    tri([[0.18, 1.22], [-1.55, 1.22], [0.18, 4.45]]) // main
    tri([[0.36, 0.85], [1.75, 0.65], [0.34, 3.9]]) // jib
    navLights(g, p, -0.2, w * 0.42, 0.55, 4.7)
  }
  g.traverse((o) => (o.castShadow = false)) // the shadow map is only refreshed when the sun moves
  bake(g)
  return g
}

/** The foam behind a vessel under way: two streaks that spread from the stern and fade out. x = 0 is the stern. */
function wake(len: number, beamW: number, m: THREE.Material) {
  const pos: number[] = []
  const col: number[] = []
  const tri = (pts: [number, number, number][]) => {
    for (const [x, z, alpha] of pts) {
      pos.push(x, 0, z)
      col.push(1, 1, 1, alpha)
    }
  }
  const l = len * 1.2
  const b = beamW / 2
  // wound so that the faces look up
  for (const side of [-1, 1]) {
    const inner: [number, number, number] = [0, side * b * 0.25, 0.8]
    const outer: [number, number, number] = [0, side * b * 0.8, 0.8]
    const far: [number, number, number] = [-l, side * b * 2.1, 0]
    const near: [number, number, number] = [-l, side * b * 1.2, 0]
    for (const t of side > 0 ? [[inner, near, outer], [outer, near, far]] : [[inner, outer, near], [outer, far, near]]) tri(t)
  }
  tri([[0, -b * 0.25, 0.45], [0, b * 0.25, 0.45], [-l * 0.7, 0, 0]])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.computeVertexNormals()
  const o = new THREE.Mesh(g, m)
  o.position.set(-len / 2, 0.03, 0)
  return o
}

/** Quay, piers, breakwaters, entrance lights and what stands on the quay. */
function buildWorks(scene: THREE.Object3D, p: Paints) {
  // everything below is placed relative to the harbour's own position along the coast
  const ox = HARBOR.offset
  const H = { x0: HARBOR.x0 - ox, x1: HARBOR.x1 - ox, mouth: HARBOR.mouth.map((x) => x - ox), berths: HARBOR.berths.map((x) => x - ox), mouthZ: HARBOR.mouthZ }
  const shoreZ = (x: number) => coastZ(x + ox)
  const parent = new THREE.Group()
  parent.position.x = ox
  scene.add(parent)
  const concrete = std({ color: 0x9a978f, roughness: 0.95 })
  const edge = std({ color: 0xcfc9bb, roughness: 0.9 })
  const plank = std({ color: 0x8a6a45, roughness: 0.9 })
  const rock = std({ color: 0x77777a, roughness: 1, flatShading: true })
  const q = HARBOR.quayZ

  // the quay, from the shore out to its face
  for (let x = H.x0; x < H.x1; x += 7) {
    const w = Math.min(7, H.x1 - x)
    const shore = Math.max(shoreZ(x), shoreZ(x + w)) + 1.2
    rbox(w + 0.02, 0.95, shore - q, concrete, x + w / 2, -0.34, (shore + q) / 2, parent, 0.02)
  }
  rbox(H.x1 - H.x0, 0.14, 0.4, edge, (H.x0 + H.x1) / 2, 0.12, q + 0.2, parent, 0.03)
  for (let x = H.x0 + 1; x < H.x1; x += 2.4) {
    cyl(0.09, 0.13, 0.24, M.darkMetal, x, 0.3, q + 0.22, parent, 8)
    mesh(new THREE.TorusGeometry(0.22, 0.09, 6, 12), M.tire, x + 1.2, -0.14, q - 0.06, parent)
  }
  // a finger pier beside each berth
  for (const bx of H.berths) {
    const px = bx - 2.4
    rbox(1.0, 0.14, 9.5, plank, px, 0.02, q - 4.75, parent, 0.02)
    for (let z = q - 1; z > q - 9.6; z -= 1.7) for (const sx of [-0.46, 0.46]) cyl(0.1, 0.1, 1.0, plank, px + sx, -0.35, z, parent, 6)
    for (const z of [q - 2.5, q - 8.8]) cyl(0.07, 0.09, 0.22, M.darkMetal, px + 0.3, 0.2, z, parent, 8)
  }
  // breakwaters
  const wall = (x1: number, z1: number, x2: number, z2: number) => {
    const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.8)
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n
      const z = z1 + ((z2 - z1) * i) / n
      blob(0.85 + rnd() * 0.25, rock, x + (rnd() - 0.5) * 0.2, SEA + 0.12, z + (rnd() - 0.5) * 0.2, parent, 0.3)
    }
  }
  wall(H.x0, shoreZ(H.x0), H.x0, H.mouthZ)
  wall(H.x0, H.mouthZ, H.mouth[0] - 0.4, H.mouthZ)
  wall(H.x1, shoreZ(H.x1), H.x1, H.mouthZ)
  wall(H.x1, H.mouthZ, H.mouth[1] + 0.4, H.mouthZ)
  // entrance lights: coming in from the sea, red is on the port (east) side
  for (const [x, m] of [[H.mouth[0] - 0.4, p.starboard], [H.mouth[1] + 0.4, p.port]] as const) {
    cyl(0.28, 0.36, 2.0, M.white, x, 0.9, H.mouthZ, parent, 10)
    cyl(0.34, 0.34, 0.45, m, x, 2.1, H.mouthZ, parent, 10)
    mesh(new THREE.ConeGeometry(0.4, 0.35, 10), M.darkMetal, x, 2.5, H.mouthZ, parent)
  }

  // harbour office with a flag
  rbox(3.4, 1.5, 2.2, M.white, -9.5, 0.86, -37.2, parent, 0.05)
  rbox(3.44, 0.42, 2.24, p.window, -9.5, 1.05, -37.2, parent, 0.02)
  rbox(3.8, 0.18, 2.6, p.navy, -9.5, 1.7, -37.2, parent, 0.05)
  cyl(0.04, 0.04, 2.6, M.metal, -7.4, 1.35, -38.4, parent, 6)
  rbox(0.9, 0.55, 0.04, p.red, -6.93, 2.35, -38.4, parent, 0)
  // fish market: striped awnings over crates
  for (const [i, x] of [-4.6, -2.6, -0.6].entries()) {
    rbox(1.5, 0.45, 0.8, plank, x, 0.4, -36.9, parent, 0.02)
    for (let k = 0; k < 5; k++) rbox(0.34, 0.06, 1.25, k % 2 ? M.white : [p.red, p.teal, p.orange][i], x - 0.68 + k * 0.34, 1.42, -36.9, parent, 0)
    for (const sx of [-0.7, 0.7]) cyl(0.04, 0.04, 1.2, M.metal, x + sx, 0.78, -36.45, parent, 6)
    for (let k = 0; k < 4; k++) blob(0.12, k % 2 ? p.teal : edge, x - 0.5 + k * 0.33, 0.72, -36.9, parent, 0.3)
  }
  // crates, containers and a quay crane at the eastern end
  for (let i = 0; i < 14; i++) rbox(0.45, 0.4, 0.45, plank, 3 + rnd() * 10, 0.36, -37 - rnd() * 1.4, parent, 0.02)
  const boxes = [p.blue, p.orange, p.green, p.red, p.teal]
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < (i % 2 ? 1 : 2); k++) rbox(1.9, 0.75, 0.95, pick(boxes), 24 + i * 2.05, 0.53 + k * 0.76, -36.4, parent, 0.04)
  for (const [dx, dz] of [[-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) beam(V(31.6 + dx, 0.1, -38.2 + dz), V(31.6 + dx * 0.3, 3.2, -38.2 + dz * 0.3), 0.09, p.yellow, parent)
  rbox(1.0, 0.7, 0.9, p.yellow, 31.6, 3.5, -38.2, parent, 0.06)
  beam(V(31.6, 3.8, -38.2), V(31.6, 4.8, -42.4), 0.09, p.yellow, parent)
  beam(V(31.6, 4.8, -42.4), V(31.6, 2.0, -42.4), 0.015, M.darkMetal, parent)
  beam(V(31.6, 3.9, -38.2), V(31.6, 5.0, -38.2), 0.07, p.yellow, parent)
  beam(V(31.6, 5.0, -38.2), V(31.6, 4.8, -42.4), 0.02, M.darkMetal, parent)
  for (let x = H.x0 + 3; x < H.x1; x += 7.5) lamp(parent, x, q + 1.1)
  for (let x = -5; x < 22; x += 3) rbox(1.4, 0.02, 0.08, markM, x, 0.17, -38.2, parent, 0)

  // small boats moored for good: dinghies at the western end, two more beside the crane
  const small = [p.white, p.blue, p.red, p.green, p.orange, p.teal]
  const moored: [number, number][] = [[-12, 2.1], [-10, 2.4], [-8, 2.0], [-6, 2.3], [26.6, 3.0], [29, 2.6]]
  moored.forEach(([x, len], i) => {
    const g = new THREE.Group()
    g.position.set(x, SEA, q - 0.35 - len / 2)
    g.rotation.y = -Math.PI / 2
    parent.add(g)
    mesh(hullGeo(len, 0.95, 0.5), small[(i * 5) % small.length], 0, -0.1, 0, g)
    mesh(hullGeo(len * 0.86, 0.7, 0.03), plank, 0, 0.4, 0, g)
    if (i % 2) rbox(0.55, 0.4, 0.5, M.white, -len * 0.18, 0.62, 0, g, 0.08)
    else cyl(0.025, 0.03, 1.4, M.metal, 0.1, 1.1, 0, g, 5)
  })
  parent.traverse((o) => {
    if (o instanceof THREE.Mesh && o.position.y < 0) o.castShadow = false
  })
  bake(parent)
}

export class Harbor {
  readonly sim = new HarborSim()
  private boats: { obj: THREE.Group; wake: THREE.Mesh }[]
  private passing: { obj: THREE.Group; wake: THREE.Mesh }[]
  private disposables: { dispose(): void }[] = []

  constructor(scene: THREE.Scene) {
    const p = paints()
    buildWorks(scene, p)
    // lit like the water, so the foam dims at night
    const foam = new THREE.MeshStandardMaterial({ color: 0xe4f2f8, roughness: 1, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })
    this.disposables.push(foam, ...Object.values(p))
    const add = (kind: Kind, colour: THREE.Material, scale = 1) => {
      const obj = new THREE.Group()
      obj.add(vessel(kind, p, colour))
      const w = wake(SPEC[kind].len, SPEC[kind].beam, foam)
      obj.add(w)
      obj.scale.setScalar(scale)
      obj.visible = false
      scene.add(obj)
      return { obj, wake: w }
    }
    let fishers = 0
    this.boats = this.sim.vessels.map((v) => add(v.kind, v.kind === 'fisher' ? [p.blue, p.green][fishers++ % 2] : p.navy))
    this.passing = [add('cargo', p.navy, 1.9), add('ferry', p.red, 1.7)]
    this.update(0, 0)
  }

  /** One frame. `dt` is real time in seconds, `speed` the same pace the traffic uses (0 when paused). */
  update(dt: number, speed: number) {
    this.sim.step(dt * speed)
    const t = this.sim.time
    this.sim.vessels.forEach((v, i) => {
      const b = this.boats[i]
      b.obj.visible = v.phase !== 'away'
      if (!b.obj.visible) return
      // a little life on the water: every hull rocks to its own beat
      b.obj.position.set(v.x, SEA + Math.sin(t * 1.5 + i * 2) * 0.045, v.z)
      b.obj.rotation.set(Math.sin(t * 1.1 + i) * 0.018, -v.yaw, 0, 'YXZ')
      const astern = v.phase === 'leaving' && v.path !== null && v.s < v.path.astern
      const k = astern ? 0 : Math.min(1, v.v / SPEC[v.kind].speed)
      b.wake.visible = k > 0.08
      b.wake.scale.set(k, 1, 0.5 + k * 0.5)
      b.wake.position.x = -SPEC[v.kind].len / 2
    })
    PASSING.forEach((s, i) => {
      const b = this.passing[i]
      b.obj.visible = true
      b.obj.position.set(passingX(s, t), SEA + Math.sin(t * 0.8 + i) * 0.05, s.z)
      b.obj.rotation.y = s.speed > 0 ? 0 : Math.PI
    })
  }

  dispose() {
    for (const d of this.disposables) d.dispose()
  }
}
