// Everything around and between the simulated buildings: the countryside and sea that surround the city, and the
// squares, courts and gardens that fill the empty parcels inside it.
//
// This is scenery. None of it is in the Rust layout, none of it consumes or produces energy, and it can't be picked.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LOW_POWER } from '../mobile'
import { car, markM, NIGHT } from './cityModels'
import { beam, blob, canvasTex, cyl, glow, lamp, M, mesh, rbox, V } from './models'

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)

// own generator, so scenery never shifts the colours the city models pick
let seed = 4021
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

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

/** A horizontal quad with texture coordinates in world units, so stripes and paving keep one scale. */
function flat(w: number, d: number, x: number, z: number, y: number, m: THREE.Material, parent: THREE.Object3D, tile = 4) {
  const g = new THREE.PlaneGeometry(w, d)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / tile, (p.getZ(i) + z) / tile)
  const o = mesh(g, m, x, y, z, parent)
  o.castShadow = false
  return o
}
/** A group to build static scenery into; hand it to `bake` when it is complete. */
function layer(parent: THREE.Object3D) {
  const g = new THREE.Group()
  parent.add(g)
  return g
}

/** Merges the static meshes under `root` into one per material: thousands of draw calls become a few dozen. */
export function bake(root: THREE.Group) {
  root.updateMatrixWorld(true)
  const toRoot = root.matrixWorld.clone().invert()
  const sets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>()
  const done: THREE.Mesh[] = []
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || Array.isArray(o.material)) return
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`
    let set = sets.get(key)
    if (!set) sets.set(key, (set = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] }))
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    g.clearGroups()
    set.geos.push(g.applyMatrix4(toRoot.clone().multiply(o.matrixWorld)))
    done.push(o)
  })
  for (const o of done) {
    o.removeFromParent()
    o.geometry.dispose()
  }
  for (const { mat, cast, receive, geos } of sets.values()) {
    const merged = mergeGeometries(geos)
    geos.forEach((g) => g.dispose())
    if (!merged) throw new Error('scenery could not be merged')
    const m = new THREE.Mesh(merged, mat)
    m.castShadow = cast
    m.receiveShadow = receive
    root.add(m)
  }
}

/* ---------------- textures ---------------- */
function speckle(base: string, tones: string[], n: number) {
  return canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = base
    g.fillRect(0, 0, W, H)
    for (let i = 0; i < n; i++) {
      const x = rnd() * W
      const y = rnd() * H
      const r = 5 + rnd() * 24
      const ry = r * (0.4 + rnd() * 0.8)
      const rot = rnd() * 3
      g.fillStyle = pick(tones)
      g.globalAlpha = 0.5
      // drawn again across the edges, so the tile repeats without a seam
      for (const dx of [-W, 0, W])
        for (const dy of [-H, 0, H]) {
          g.beginPath()
          g.ellipse(x + dx, y + dy, r, ry, rot, 0, Math.PI * 2)
          g.fill()
        }
    }
    g.globalAlpha = 1
  })
}
function furrows(base: string, line: string) {
  const t = canvasTex(64, 64, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = line
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 6, 64)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/* ---------------- trees ---------------- */
export interface Spot {
  x: number
  z: number
  y?: number
  s: number
  pine?: boolean
}
/** Many trees in three draw calls. `detail` 0 is enough for trees that are only seen from afar. */
export function forest(parent: THREE.Object3D, spots: Spot[], shadows = false, detail = 1) {
  const trunk = new THREE.CylinderGeometry(0.07, 0.1, 0.8, 5)
  trunk.translate(0, 0.4, 0)
  const round = new THREE.IcosahedronGeometry(0.62, detail)
  round.translate(0, 1.2, 0)
  const pine = new THREE.ConeGeometry(0.55, 1.7, 7)
  pine.translate(0, 1.35, 0)
  const leaf = std({ color: 0xffffff, roughness: 0.95, flatShading: true })
  const pines = spots.filter((s) => s.pine)
  const rounds = spots.filter((s) => !s.pine)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const col = new THREE.Color()
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Spot[], tones?: number[]) => {
    if (!list.length) return
    const im = new THREE.InstancedMesh(geo, mat, list.length)
    list.forEach((s, i) => {
      q.setFromAxisAngle(V(0, 1, 0), (i * 2.4) % (Math.PI * 2))
      m4.compose(V(s.x, s.y ?? 0, s.z), q, V(s.s, s.s, s.s))
      im.setMatrixAt(i, m4)
      if (tones) im.setColorAt(i, col.setHex(tones[(i * 5) % tones.length]))
    })
    im.castShadow = shadows
    im.receiveShadow = true
    im.computeBoundingSphere()
    parent.add(im)
  }
  put(trunk, M.trunk, spots)
  put(round, leaf, rounds, [0x6f9c55, 0x83ac5e, 0x57894a, 0x7a9a4c])
  put(pine, leaf, pines, [0x3f6e43, 0x4d7c47, 0x35603d])
}

/* ---------------- countryside ---------------- */
interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}
const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0

/** Corridors that the roads leaving the city need. */
const ROAD_KEEP: Box[] = [
  { x0: -193, x1: -100, z0: 4, z1: 12 }, // boulevard, west
  { x0: -183, x1: -100, z0: -34, z1: -27 }, // coast road, west
  { x0: 56, x1: 173, z0: 25, z1: 32 }, // south avenue, east
  { x0: 18, x1: 26, z0: 40, z1: 153 }, // road to the south
]
const VILLAGES = [
  { x: -96, z: 70, n: 20, mosque: true },
  { x: -142, z: -13, n: 14, mosque: false },
  { x: 48, z: 76, n: 18, mosque: false },
  { x: 114, z: 44, n: 16, mosque: true },
]
const POND = { x: -4, z: 86, rx: 15, rz: 9 }
const GREENHOUSES = { x: -40, z: 66 }
const SPECIAL: Box[] = [
  ...VILLAGES.map((v) => ({ x0: v.x - 17, x1: v.x + 17, z0: v.z - 12, z1: v.z + 12 })),
  { x0: POND.x - POND.rx - 3, x1: POND.x + POND.rx + 3, z0: POND.z - POND.rz - 3, z1: POND.z + POND.rz + 3 },
  { x0: GREENHOUSES.x - 14, x1: GREENHOUSES.x + 14, z0: GREENHOUSES.z - 10, z1: GREENHOUSES.z + 10 },
]
/** Where the eastern hills stand: they are forest, not farmland. */
const EAST_HILLS: Box = { x0: 74, x1: 190, z0: -30, z1: 20 }
const HILLS: [number, number, number, number, number][] = [
  // x, z, radius x, radius z, height
  [96, -12, 22, 15, 9], [130, 2, 30, 20, 13], [172, -16, 36, 22, 18], [218, 8, 44, 30, 20],
  [150, 78, 34, 28, 11], [205, 118, 52, 40, 19], [118, 142, 40, 30, 10],
  [-196, 44, 34, 40, 12], [-238, -4, 46, 30, 17], [-214, 112, 52, 44, 19], [-286, 60, 60, 52, 27],
  [-120, 176, 56, 36, 15], [-40, 206, 70, 40, 18], [64, 196, 56, 36, 14], [170, 205, 70, 46, 24],
  [268, 64, 66, 56, 30], [300, -20, 60, 30, 26], [-320, -18, 62, 30, 24], [-280, 170, 80, 60, 30],
  // where the roads out of town end
  [-201, 8, 16, 14, 8], [-191, -30.5, 15, 8, 6], [181, 28.5, 16, 15, 8], [22, 160, 17, 15, 8],
]

function village(parent: THREE.Object3D, v: (typeof VILLAGES)[number], mats: { walls: THREE.Material[]; roofs: THREE.Material[]; win: THREE.Material; dirt: THREE.Material }, trees: Spot[]) {
  flat(30, 1.6, v.x, v.z, -0.025, mats.dirt, parent)
  flat(1.6, 20, v.x + 3, v.z, -0.02, mats.dirt, parent)
  const cone = new THREE.ConeGeometry(1, 1, 4, 1)
  cone.rotateY(Math.PI / 4)
  const spots: [number, number][] = []
  for (let i = 0; i < 5; i++) for (const dz of [-8, -3.6, 3.6, 8]) spots.push([v.x - 12 + i * 6.2, v.z + dz])
  spots.sort(() => rnd() - 0.5)
  for (const [sx, sz] of spots.slice(0, v.n)) {
    const x = sx + (rnd() - 0.5) * 1.4
    const z = sz + (rnd() - 0.5) * 0.8
    const w = 2.2 + rnd() * 0.9
    const d = 1.8 + rnd() * 0.5
    const h = 1.2 + (rnd() < 0.25 ? 0.7 : 0)
    rbox(w, h, d, pick(mats.walls), x, h / 2, z, parent, 0)
    const roof = mesh(cone.clone(), pick(mats.roofs), x, h + 0.42, z, parent)
    roof.scale.set((w + 0.35) / Math.SQRT2, 0.84, (d + 0.35) / Math.SQRT2)
    for (const dx of [-w / 4, w / 4]) mesh(new THREE.BoxGeometry(0.34, 0.42, 0.05), mats.win, x + dx, h * 0.55, z + d / 2, parent).castShadow = false
    if (rnd() < 0.5) trees.push({ x: x + w / 2 + 0.7, z: z + 0.4, s: 0.55 + rnd() * 0.25 })
  }
  if (v.mosque) {
    const x = v.x + 15
    const stone = std({ color: 0xe8dfcb, roughness: 0.8 })
    const lead = std({ color: 0x7f8b95, roughness: 0.45, metalness: 0.5 })
    rbox(3, 1.8, 3, stone, x, 0.9, v.z - 3, parent, 0.03)
    mesh(new THREE.SphereGeometry(1.35, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lead, x, 1.8, v.z - 3, parent)
    cyl(0.2, 0.24, 5.4, stone, x + 2.1, 2.7, v.z - 2, parent, 10)
    cyl(0.34, 0.28, 0.14, stone, x + 2.1, 4.2, v.z - 2, parent, 10)
    mesh(new THREE.ConeGeometry(0.22, 1.1, 10), lead, x + 2.1, 5.95, v.z - 2, parent)
  }
}

export function buildCountryside(scene: THREE.Object3D) {
  const parent = layer(scene)
  // sea under everything; the land lies on top of it south of the coast
  const ripple = speckle('#e6eef2', ['#ffffff', '#cfdde6', '#dbe7ee'], 500)
  ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping
  const water = std({ color: 0x1d5170, map: ripple, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 })
  flat(1600, 1000, 0, -500 + 20, -0.55, water, parent, 46)
  const ground = speckle('#46573a', ['#50623f', '#3f5035', '#5b6341', '#4b5a38', '#666547', '#3a4a33'], 900)
  ground.wrapS = ground.wrapT = THREE.RepeatWrapping
  ground.repeat.set(1 / 80, 1 / 80)
  const shape = new THREE.Shape([...COAST.map(([x, z]) => new THREE.Vector2(x, -z)), new THREE.Vector2(-700, -700), new THREE.Vector2(700, -700)])
  const land = mesh(new THREE.ShapeGeometry(shape), std({ map: ground, roughness: 1 }), 0, -0.06, 0, parent)
  land.rotation.x = -Math.PI / 2
  land.castShadow = false

  // beach along the whole coast
  const sand = std({ color: 0xa8976f, roughness: 1 })
  for (let i = 0; i < COAST.length - 1; i++) {
    const [x1, z1] = COAST[i]
    const [x2, z2] = COAST[i + 1]
    const sb = rbox(Math.hypot(x2 - x1, z2 - z1) + 1.5, 0.08, 2.4, sand, (x1 + x2) / 2, 0.0, (z1 + z2) / 2 + 1.1, parent, 0.05)
    sb.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
    sb.castShadow = false
  }

  const trees: Spot[] = []
  const dirt = std({ color: 0x6d5f45, roughness: 1 })

  // farmland: a patchwork with tracks between the fields
  const crops = [
    std({ map: furrows('#a8924c', '#957f3f'), roughness: 1 }), // wheat
    std({ map: furrows('#5c7a3a', '#4d6a31'), roughness: 1 }), // green crop
    std({ map: furrows('#7a5a3c', '#654830'), roughness: 1 }), // ploughed
    std({ map: furrows('#7d8446', '#68703a'), roughness: 1 }), // young crop
    std({ map: furrows('#9a7f58', '#8a7050'), roughness: 1 }), // stubble
  ]
  const CW = 19
  const CD = 14
  for (let x = -250; x < 240; x += CW)
    for (let z = -28; z < 214; z += CD) {
      const cell = { x0: x, x1: x + CW - 1.4, z0: z, z1: z + CD - 1.4 }
      const city = { x0: CITY.x0 - 3, x1: CITY.x1 + 3, z0: -60, z1: CITY.z1 + 2 }
      if (hit(cell, city) || [...ROAD_KEEP, ...SPECIAL, EAST_HILLS].some((k) => hit(cell, k))) continue
      if (cell.z0 < Math.max(coastZ(cell.x0), coastZ(cell.x1)) + 5) continue
      if (HILLS.some(([hx, hz, rx, rz]) => ((x + CW / 2 - hx) / (rx * 0.8)) ** 2 + ((z + CD / 2 - hz) / (rz * 0.8)) ** 2 < 1)) continue
      const roll = rnd()
      if (roll < 0.64) {
        const f = flat(cell.x1 - cell.x0, cell.z1 - cell.z0, (cell.x0 + cell.x1) / 2, (cell.z0 + cell.z1) / 2, -0.035, pick(crops), parent, 3.2)
        if (rnd() < 0.5) f.geometry.attributes.uv.array.reverse() // turns the furrows the other way
        if (rnd() < 0.18) for (let tx = cell.x0; tx < cell.x1; tx += 2.1) trees.push({ x: tx, z: cell.z1 + 0.7, s: 0.5 + rnd() * 0.2, pine: rnd() < 0.7 })
      } else if (roll < 0.83) {
        const pine = rnd() < 0.5
        for (let i = 0; i < 22; i++) trees.push({ x: cell.x0 + rnd() * (CW - 2), z: cell.z0 + rnd() * (CD - 2), s: 0.6 + rnd() * 0.5, pine })
      } else if (roll < 0.93) {
        for (let ox = cell.x0 + 1.5; ox < cell.x1; ox += 3) for (let oz = cell.z0 + 1.5; oz < cell.z1; oz += 3) trees.push({ x: ox, z: oz, s: 0.5 }) // orchard
      }
    }

  // villages
  const vm = {
    walls: [std({ color: 0xe3d9c6, roughness: 0.9 }), std({ color: 0xd6c3a5, roughness: 0.9 }), std({ color: 0xc9cdd0, roughness: 0.9 })],
    roofs: [std({ color: 0xa84f37, roughness: 0.8, flatShading: true }), std({ color: 0x8d3f2f, roughness: 0.8, flatShading: true }), std({ color: 0x9d6140, roughness: 0.8, flatShading: true })],
    win: std({ color: 0x3a4651, emissive: 0xffc98a, emissiveIntensity: 0, roughness: 0.4 }),
    dirt,
  }
  NIGHT.push({ m: vm.win, k: 1.5 })
  for (const v of VILLAGES) village(parent, v, vm, trees)

  // greenhouses
  const poly = new THREE.MeshStandardMaterial({ color: 0xdfeee6, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.72 })
  const tunnel = new THREE.CylinderGeometry(1.5, 1.5, 16, 14, 1, false, -Math.PI / 2, Math.PI)
  tunnel.rotateX(-Math.PI / 2)
  for (let i = 0; i < 7; i++) {
    const o = mesh(tunnel.clone(), poly, GREENHOUSES.x - 10.5 + i * 3.5, 0, GREENHOUSES.z, parent)
    o.scale.y = 0.75
    o.castShadow = false
  }
  flat(26, 19, GREENHOUSES.x, GREENHOUSES.z, -0.03, dirt, parent)

  // irrigation pond
  const bank = mesh(new THREE.CircleGeometry(1, 48), sand, POND.x, -0.025, POND.z, parent)
  bank.rotation.x = -Math.PI / 2
  bank.scale.set(POND.rx + 1.4, POND.rz + 1.4, 1)
  const lake = mesh(new THREE.CircleGeometry(1, 48), water, POND.x, -0.01, POND.z, parent)
  lake.rotation.x = -Math.PI / 2
  lake.scale.set(POND.rx, POND.rz, 1)
  bank.castShadow = lake.castShadow = false
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2
    trees.push({ x: POND.x + Math.cos(a) * (POND.rx + 2.4 + rnd()), z: POND.z + Math.sin(a) * (POND.rz + 2.4 + rnd()), s: 0.45 + rnd() * 0.3 })
  }

  // hills closing the horizon, wooded
  const slopes = [std({ color: 0x566b42, roughness: 1 }), std({ color: 0x667046, roughness: 1 }), std({ color: 0x4d6341, roughness: 1 })]
  HILLS.forEach(([hx, hz, rx, rz, h], i) => {
    // a point of the unit dome (u, v on the ground) moved onto this hill
    const onHill = (u: number, w: number, v: number) => {
      const n = 1 + 0.13 * Math.sin(u * 5 + i) * Math.cos(v * 6 - i) + 0.03 * Math.sin((u + v) * 11)
      return V(u * rx * n, w ** 1.5 * h * n, v * rz * n)
    }
    const g = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2)
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) {
      const q = onHill(p.getX(k), Math.max(0, p.getY(k)), p.getZ(k))
      p.setXYZ(k, q.x, q.y, q.z)
    }
    g.computeVertexNormals()
    mesh(g, slopes[i % slopes.length], hx, -0.4, hz, parent).castShadow = false
    const count = Math.min(260, Math.round((rx * rz) / 7))
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2
      const r = Math.sqrt(0.02 + rnd() * 0.9)
      const u = Math.cos(a) * r
      const v = Math.sin(a) * r
      const q = onHill(u, Math.sqrt(1 - r * r), v)
      const x = hx + q.x
      const z = hz + q.z
      if (ROAD_KEEP.some((c) => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) || z < coastZ(x) + 3) continue
      trees.push({ x, z, y: q.y - 0.75, s: 0.9 + rnd() * 0.8, pine: rnd() < 0.75 })
    }
  })
  // foothills between the city and the eastern range
  for (let i = 0; i < 340; i++) {
    const x = 74 + rnd() * 100
    const z = -26 + rnd() * 46
    trees.push({ x, z, s: 0.55 + rnd() * 0.5, pine: rnd() < 0.7 })
  }
  // a loose scatter so the open ground is never empty
  for (let i = 0; i < 900; i++) {
    const x = -260 + rnd() * 500
    const z = -24 + rnd() * 230
    const box = { x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }
    if (hit(box, { x0: CITY.x0 - 2, x1: CITY.x1 + 2, z0: -60, z1: CITY.z1 + 2 }) || [...ROAD_KEEP, ...SPECIAL].some((k) => hit(box, k)) || z < coastZ(x) + 6) continue
    trees.push({ x, z, s: 0.4 + rnd() * 0.45, pine: rnd() < 0.35 })
  }
  // trees right up to the city's edges
  for (let x = CITY.x0; x < CITY.x1; x += 2.6) if (Math.abs(x - 22) > 4) trees.push({ x: x + rnd(), z: CITY.z1 + 1.4 + rnd() * 2.5, s: 0.6 + rnd() * 0.4, pine: rnd() < 0.5 })
  for (let z = 33; z < CITY.z1 + 2; z += 2.4) for (const x of [CITY.x1 + 1.5, CITY.x1 + 4.5]) trees.push({ x: x + rnd(), z: z + rnd(), s: 0.6 + rnd() * 0.4, pine: true })
  forest(parent, LOW_POWER ? trees.filter((_, i) => i % 2 === 0) : trees, false, 0)

  // sea front: breakwater with a lighthouse, a wooden pier, a few boats
  const rock = std({ color: 0x77777a, roughness: 1, flatShading: true })
  for (let i = 0; i < 22; i++) blob(1.1 + rnd() * 0.5, rock, 74 + i * 0.75, -0.45, coastZ(74) - i * 1.05, parent, 0.35)
  const tip = V(90, 0, coastZ(74) - 23)
  cyl(0.9, 1.25, 6.4, M.white, tip.x, 3, tip.z, parent, 18)
  for (const y of [2.4, 4.8]) cyl(1.08, 1.12, 0.8, std({ color: 0xc23b2b, roughness: 0.6 }), tip.x, y, tip.z, parent, 18)
  const beacon = std({ color: 0xfff2c4, emissive: 0xffe08a, emissiveIntensity: 0, roughness: 0.3 })
  NIGHT.push({ m: beacon, k: 3 })
  cyl(0.55, 0.55, 0.9, beacon, tip.x, 6.65, tip.z, parent, 12)
  mesh(new THREE.ConeGeometry(0.75, 0.7, 12), M.darkMetal, tip.x, 7.45, tip.z, parent)
  const plank = std({ color: 0x8a6a45, roughness: 0.9 })
  for (const px of [-20, -66]) {
    rbox(2.2, 0.18, 12, plank, px, -0.05, coastZ(px) - 5.4, parent, 0.02)
    for (let i = 0; i < 5; i++) for (const s of [-0.9, 0.9]) cyl(0.12, 0.12, 0.9, plank, px + s, -0.35, coastZ(px) - 1 - i * 2.5, parent, 6)
  }
  const hull = new THREE.Shape()
  hull.moveTo(-2.2, -0.7)
  hull.lineTo(1.2, -0.7)
  hull.quadraticCurveTo(2.4, -0.35, 2.8, 0)
  hull.quadraticCurveTo(2.4, 0.35, 1.2, 0.7)
  hull.lineTo(-2.2, 0.7)
  hull.closePath()
  const hullGeo = new THREE.ExtrudeGeometry(hull, { depth: 0.6, bevelEnabled: false })
  hullGeo.rotateX(-Math.PI / 2)
  const wake = std({ color: 0x8fb6c8, roughness: 0.6, transparent: true, opacity: 0.4 })
  const paints = [0xf4f2ee, 0xc4523a, 0x2f6fb0, 0xe2a23a].map((c) => std({ color: c, roughness: 0.5 }))
  const boats: [number, number, number, number][] = [[-14, -52, 0.2, 1], [-27, -46, 3.3, 0.8], [30, -58, 2.9, 1.2], [-74, -55, 0.1, 1.1], [-130, -66, 3.0, 1.5], [128, -56, 0.4, 1.3]]
  boats.forEach(([x, z, ry, s], i) => {
    const g = new THREE.Group()
    g.position.set(x, -0.55, z)
    g.rotation.y = ry
    g.scale.setScalar(s)
    parent.add(g)
    mesh(hullGeo.clone(), paints[i % paints.length], 0, 0, 0, g)
    rbox(1.3, 0.6, 0.9, M.white, -0.9, 0.9, 0, g, 0.06)
    cyl(0.04, 0.04, 1.6, M.metal, 0.2, 1.4, 0, g, 6)
    if (i % 2 === 0) flat(5, 0.7, -4.6, 0, 0.03, wake, g).receiveShadow = false
  })
  parent.traverse((o) => (o.castShadow = false))
  bake(parent)
}

/* ---------------- Çamlık ---------------- */
const ROOFS = [0xb2553a, 0x9c4733, 0xbd6b43, 0x8f4a3c, 0x4e6474]
const WALLS = [0xfbf6ea, 0xf3e3c3, 0xe9eef0, 0xf1d9c4, 0xdfe8d6]

/** Gives each Çamlık house its own roof and wall colour (the shared materials stay as they are for the phone view). */
export function paintHouses(houses: THREE.Object3D[]) {
  const roofs = ROOFS.map((c) => std({ color: c, roughness: 0.75 }))
  const walls = WALLS.map((c) => std({ color: c, roughness: 0.85 }))
  houses.forEach((h, i) =>
    h.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      if (o.material === M.roof) o.material = roofs[(i * 3) % roofs.length]
      else if (o.material === M.wall) o.material = walls[(i * 7 + 1) % walls.length]
    }),
  )
}

/**
 * The gardens of the two rows of homes on either side of Çamlık's lane (z = 35): lawn, drive, front path, hedges and
 * a tree or two. `x` and `z` are the middle of the plot, `row` 0 is north of the lane, 1 south of it.
 */
export function gardens(scene: THREE.Object3D, plots: { x: number; z: number; row: 0 | 1 }[]) {
  const parent = layer(scene)
  const lawns = [std({ color: 0x5f8a45, roughness: 1 }), std({ color: 0x6c964c, roughness: 1 }), std({ color: 0x557f41, roughness: 1 })]
  const drive = std({ color: 0xb8b0a0, roughness: 1 })
  const step = std({ color: 0xd8d1c1, roughness: 1 })
  const hedge = std({ color: 0x35592f, roughness: 1 })
  const flowers = [0xd9534f, 0xf0ad4e, 0xe6e0d2, 0x9b6fd1].map((c) => std({ color: c, roughness: 0.8 }))
  const trees: Spot[] = []
  plots.forEach(({ x, z, row }, i) => {
    const toLane = row === 0 ? 1 : -1
    const back = z - toLane * 1.75
    const front = row === 0 ? 34.05 : 35.95
    flat(3.18, Math.abs(front - back), x, (front + back) / 2, 0.032, lawns[i % lawns.length], parent)
    // drive under the car, path to the door
    flat(0.72, Math.abs(front - z) + 0.6, x + toLane * 1.15, (front + z - toLane * 0.6) / 2, 0.038, drive, parent)
    const door = x - toLane * 0.35
    for (let d = 1.05; d < Math.abs(front - z); d += 0.42) flat(0.34, 0.28, door, z + toLane * d, 0.04, step, parent)
    // hedges at the sides and along the back
    for (const side of [-1.6, 1.6]) rbox(0.09, 0.2, Math.abs(front - back) - 0.5, hedge, x + side, 0.13, (front + back) / 2 - toLane * 0.25, parent, 0.03).castShadow = false
    rbox(3.2, 0.2, 0.09, hedge, x, 0.13, back, parent, 0.03).castShadow = false
    for (let k = 0; k < 5; k++) blob(0.07, flowers[(i + k) % flowers.length], door - 0.75 + k * 0.2, 0.11, z + toLane * 1.12, parent, 0.3).castShadow = false
    trees.push({ x: x - 1.3, z: back + toLane * 0.35, s: 0.42 + rnd() * 0.18, pine: rnd() < 0.3 })
    if (rnd() < 0.5) trees.push({ x: x + 1.3, z: back + toLane * 0.3, s: 0.36 + rnd() * 0.14 })
  })
  forest(parent, trees, true)
  bake(parent)
}

/* ---------------- inside the city ---------------- */
function bench(parent: THREE.Object3D, x: number, z: number, ry = 0) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = ry
  parent.add(g)
  const wood = std({ color: 0xa5774a, roughness: 0.8 })
  rbox(0.9, 0.07, 0.32, wood, 0, 0.26, 0, g, 0.02)
  rbox(0.9, 0.26, 0.06, wood, 0, 0.44, -0.16, g, 0.02)
  for (const s of [-0.36, 0.36]) rbox(0.05, 0.24, 0.28, M.darkMetal, s, 0.13, 0, g, 0)
}

function bus(parent: THREE.Object3D, x: number, z: number, color: number) {
  const g = new THREE.Group()
  g.position.set(x, 0.05, z)
  parent.add(g)
  rbox(1.25, 1.05, 4.2, std({ color, roughness: 0.4, metalness: 0.3 }), 0, 0.82, 0, g, 0.16)
  rbox(1.28, 0.38, 3.6, M.carGlass, 0, 1.04, -0.15, g, 0.02)
  rbox(1.0, 0.08, 3.4, M.white, 0, 1.39, 0, g, 0.03)
  for (const sz of [-1.35, 1.35]) for (const sx of [-0.6, 0.6]) cyl(0.26, 0.26, 0.16, M.tire, sx, 0.26, sz, g, 12).rotation.z = Math.PI / 2
}

/** Ground for every block between the streets, and something to look at on the parcels without a building. */
export function buildCityBlocks(scene: THREE.Object3D) {
  const parent = layer(scene)
  const paving = speckle('#575e67', ['#5b626b', '#535a63', '#5d646d'], 700)
  paving.wrapS = paving.wrapT = THREE.RepeatWrapping
  const concrete = speckle('#4c5157', ['#50555b', '#484d53', '#52575d'], 600)
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping
  const grass = speckle('#4c6c42', ['#57794a', '#42603a', '#628150'], 900)
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping
  const P = std({ map: paving, roughness: 1 })
  const C = std({ map: concrete, roughness: 1 })
  const G = std({ map: grass, roughness: 1 })
  const block = (x0: number, x1: number, z0: number, z1: number, m: THREE.Material, y = 0.022) => flat(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2, y, m, parent, 9)
  // north of the second avenue
  block(-64.6, -47.2, -29, -11.6, P)
  block(-44.8, -27.4, -29, -11.6, P)
  block(-24.6, 2.8, -29, -11.6, P)
  block(5.4, 49, -32, -11.6, C)
  // between the avenue and the boulevard
  block(-64.6, -27.4, -8.5, 6, G)
  block(-24.6, -3.2, -8.5, 6, G)
  block(-0.8, 20.5, -8.5, 6, P)
  block(23.5, 50, -8.5, 6, G)
  // south of the boulevard
  block(-64.6, -47.2, 10, 27, C)
  block(-44.8, -27.4, 10, 27, C)
  block(-24.6, -13.2, 10, 27, G)
  block(-10.8, 20.5, 10, 27, P)
  block(23.5, 34.8, 10, 27, P)
  block(37.2, 57, 10, 27, G)
  // the southern row
  block(-64.6, -47.2, 30, 46.2, C)
  block(-44.8, -27.4, 30, 46.2, C)
  block(-24.6, -13.2, 30, 46.2, G)
  block(-10.8, 20.5, 30, 46.2, G)
  block(23.5, 58, 40.8, 46.2, G)
  // belt west of the city, around the solar field
  block(-103, -73, 33, 51, G, 0.012)
  block(-103, -73, -27, 4, G, 0.012)

  const trees: Spot[] = []
  const water = new THREE.MeshPhysicalMaterial({ color: 0x3c89ab, roughness: 0.15, metalness: 0.1, clearcoat: 1 })
  const stone = std({ color: 0xcfc8b8, roughness: 0.85 })
  const flowers = [0xd9534f, 0xf0ad4e, 0xe6e0d2, 0x9b6fd1].map((c) => std({ color: c, roughness: 0.8 }))

  // the square by the sea front: fountain, clock tower, flower beds, a car park
  const sx = -13.5
  const sz = -20.5
  cyl(3.3, 3.5, 0.45, stone, sx, 0.22, sz, parent, 32)
  cyl(2.9, 2.9, 0.1, water, sx, 0.44, sz, parent, 32)
  cyl(0.35, 0.5, 1.4, stone, sx, 0.9, sz, parent, 12)
  cyl(1.0, 0.45, 0.25, stone, sx, 1.65, sz, parent, 20)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const bx = sx + Math.cos(a) * 6.2
    const bz = sz + Math.sin(a) * 4.8
    rbox(3.2, 0.22, 2.2, stone, bx, 0.12, bz, parent, 0.05)
    rbox(2.8, 0.2, 1.8, std({ color: 0x4f7a40, roughness: 1 }), bx, 0.22, bz, parent, 0.05)
    for (let k = 0; k < 14; k++) blob(0.16, pick(flowers), bx - 1.2 + rnd() * 2.4, 0.38, bz - 0.7 + rnd() * 1.4, parent, 0.3)
    bench(parent, bx, bz + (bz < sz ? 1.7 : -1.7), bz < sz ? 0 : Math.PI)
  }
  rbox(1.5, 6.4, 1.5, std({ color: 0xd9c7a4, roughness: 0.8 }), -1, 3.2, -16, parent, 0.05)
  rbox(1.85, 0.3, 1.85, stone, -1, 6.5, -16, parent, 0.04)
  mesh(new THREE.ConeGeometry(1.2, 1.4, 4), std({ color: 0x9a4a34, roughness: 0.7, flatShading: true }), -1, 7.35, -16, parent).rotation.y = Math.PI / 4
  const face = std({ color: 0xfaf6ea, emissive: 0xfff0d0, emissiveIntensity: 0, roughness: 0.5 })
  NIGHT.push({ m: face, k: 1.2 })
  cyl(0.5, 0.5, 0.06, face, -1, 5.4, -15.23, parent, 24).rotation.x = Math.PI / 2
  rbox(0.05, 0.36, 0.03, M.darkMetal, -1, 5.52, -15.18, parent, 0)
  rbox(0.28, 0.05, 0.03, M.darkMetal, -0.88, 5.4, -15.18, parent, 0)
  flat(5.4, 15, -21.6, -20.2, 0.03, C, parent)
  for (let i = 0; i < 7; i++) {
    rbox(2.4, 0.02, 0.07, markM, -22.4, 0.05, -26.6 + i * 2, parent, 0)
    if (i !== 2 && i !== 5) car(parent, -22.4, -25.6 + i * 2, Math.PI / 2, 0.45)
  }
  for (let x = -17; x <= 0; x += 2.6) trees.push({ x, z: -27.6, s: 0.8 }, { x, z: -12.9, s: 0.8 })
  for (let z = -25; z <= -15; z += 2.6) trees.push({ x: -18, z, s: 0.75, pine: true })

  // pocket park at the end of the old quarter
  flat(0.8, 13, -31, -1.2, 0.035, stone, parent)
  flat(6, 0.8, -31, -1.2, 0.037, stone, parent)
  for (const [x, z] of [[-33.2, -6], [-28.9, -6.4], [-33.4, 3.8], [-29, 3.4], [-33.6, -3], [-28.6, 1.2]]) trees.push({ x, z, s: 0.85 })
  bench(parent, -32.6, -0.4)
  bench(parent, -29.4, -2, Math.PI)

  // car park behind the housing estate
  flat(10.4, 6.4, 29.2, 22.6, 0.036, C, parent)
  for (let i = 0; i <= 7; i++) for (const z of [20.9, 24.4]) rbox(0.07, 0.02, 1.8, markM, 24.6 + i * 1.3, 0.055, z, parent, 0)
  for (let i = 0; i < 7; i++) for (const z of [20.9, 24.4]) if (rnd() < 0.7) car(parent, 25.25 + i * 1.3, z, z < 22 ? 0 : Math.PI, 0.45)
  for (let x = 24.5; x <= 34; x += 3.1) trees.push({ x, z: 26.6, s: 0.6 })

  // garden beside the mosque
  flat(0.9, 12.6, 17, -1.2, 0.035, stone, parent)
  for (let z = -7; z <= 4.5; z += 2.3) trees.push({ x: 15.4, z, s: 0.75, pine: true }, { x: 19, z: z + 0.8, s: 0.7 })
  bench(parent, 18, -2, -Math.PI / 2)

  // playground east of the new quarter
  flat(5.4, 9, 46.8, -1.4, 0.035, std({ color: 0xb89f6e, roughness: 1 }), parent)
  const red = std({ color: 0xc4523a, roughness: 0.5 })
  const blue = std({ color: 0x2f7fd8, roughness: 0.5 })
  rbox(1.0, 0.1, 1.0, red, 45.6, 1.0, -4, parent, 0.03)
  for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) rbox(0.08, 1.0, 0.08, blue, 45.6 + dx, 0.5, -4 + dz, parent, 0)
  rbox(0.55, 0.06, 1.9, std({ color: 0xe2a23a, roughness: 0.4 }), 45.6, 0.55, -2.7, parent, 0.02).rotation.x = 0.5
  beam(V(46.4, 0, 0.6), V(46.4, 1.5, 0.6), 0.06, red, parent)
  beam(V(49, 0, 0.6), V(49, 1.5, 0.6), 0.06, red, parent)
  beam(V(46.4, 1.5, 0.6), V(49, 1.5, 0.6), 0.06, red, parent)
  for (const x of [47.2, 48.2]) {
    beam(V(x, 1.5, 0.6), V(x, 0.5, 0.6), 0.02, M.metal, parent)
    rbox(0.5, 0.06, 0.22, blue, x, 0.48, 0.6, parent, 0.02)
  }
  for (const [x, z] of [[44.3, 4.4], [49.4, 4.6], [49.5, -6.6], [44.4, -7]]) trees.push({ x, z, s: 0.8 })

  // sports courts
  const court = (x: number, z: number, w: number, d: number, color: number) => {
    const line = std({ color: 0xe9efe9, roughness: 1 })
    flat(w + 0.8, d + 0.8, x, z, 0.035, std({ color: 0x2f4858, roughness: 1 }), parent)
    flat(w, d, x, z, 0.04, std({ color, roughness: 1 }), parent)
    for (const dz of [-d / 2 + 0.1, 0, d / 2 - 0.1]) rbox(w - 0.2, 0.02, 0.07, line, x, 0.055, z + dz, parent, 0)
    for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) rbox(0.07, 0.02, d - 0.2, line, x + dx, 0.055, z, parent, 0)
    mesh(new THREE.TorusGeometry(0.8, 0.035, 6, 28), line, x, 0.055, z, parent).rotation.x = Math.PI / 2
  }
  court(-18.9, 35.2, 7.6, 7.4, 0xb4663f)
  court(-18.9, 43, 7.6, 4.8, 0x3f7d4a)
  for (const [z, s] of [[31.8, 1], [38.6, -1]]) {
    beam(V(-18.9, 0, z), V(-18.9, 1.7, z), 0.06, M.metal, parent)
    rbox(1.0, 0.6, 0.06, M.white, -18.9, 1.75, z + 0.08 * s, parent, 0.02)
    mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 16), red, -18.9, 1.55, z + 0.34 * s, parent).rotation.x = Math.PI / 2
  }

  // bus station by the road south
  flat(8.4, 14.6, 16, 38, 0.035, C, parent)
  for (let i = 0; i < 4; i++) rbox(0.07, 0.02, 5.6, markM, 13 + i * 2.1, 0.055, 41.4, parent, 0)
  bus(parent, 14.05, 41.4, 0x2a74cf)
  bus(parent, 16.15, 41.2, 0xf1efe9)
  bus(parent, 18.25, 41.5, 0x1f9d61)
  rbox(7.4, 0.14, 2.2, M.darkMetal, 16, 2.1, 33.4, parent, 0.04)
  for (const x of [12.6, 16, 19.4]) rbox(0.14, 2.1, 0.14, M.metal, x, 1.05, 32.8, parent, 0.02)
  rbox(6.8, 0.07, 0.12, glow(0x3ddc97, 1.1), 16, 1.98, 34.46, parent, 0)
  for (const x of [13.8, 16, 18.2]) bench(parent, x, 33.2)
  for (let z = 31; z <= 45; z += 2.8) trees.push({ x: -8.9, z, s: 0.7, pine: true })

  // gardens between the blocks of flats
  const yards: [number, number, number, number][] = [[-62, -25, -0.4, 1], [-22, -4, -0.4, 1], [26, 42, -0.4, 1], [-22, -14.5, 11, 12.2], [-22, -14.5, 24, 26.4]]
  for (const [x0, x1, z0, z1] of yards) for (let x = x0; x < x1; x += 2.3) trees.push({ x: x + rnd() * 0.6, z: z0 + rnd() * (z1 - z0), s: 0.45 + rnd() * 0.25 })

  // street trees and lamps along the quieter streets
  for (let x = -61; x < 48; x += 4.2) if (![-46, -26, -2, 4, 22].some((r) => Math.abs(x - r) < 2.4)) trees.push({ x, z: -8.2, s: 0.55 })
  for (let x = -62; x < 20; x += 4.2) if (![-46, -26, -12].some((r) => Math.abs(x - r) < 2.4)) trees.push({ x, z: 30.4, s: 0.55 })
  for (let x = -60; x < 48; x += 9) lamp(parent, x, -11.8)
  for (let x = -57; x < 20; x += 9) lamp(parent, x, 26.8)

  // the field around GES-2, the southern edge, the ground beside Çamlık and under the eastern hill
  block(50.2, 71.8, -32.5, 18, std({ color: 0x4d6a42, roughness: 1 }), 0.012)
  block(-103, -73, 10, 33, std({ color: 0x6f6a58, roughness: 1 }), 0.012)
  block(-64.6, -13.2, 46.4, 51.8, G)
  block(-10.8, 20.5, 46.4, 51.8, G)
  block(23.5, 71.5, 46.4, 51.8, G)
  block(57, 71.5, 18, 27, G)
  block(59, 71.5, 30, 46.4, G)
  for (let x = -63; x < 70; x += 3.1) if (![-46, -26, -12, 22].some((r) => Math.abs(x - r) < 2.4)) trees.push({ x: x + rnd(), z: 49 + rnd() * 1.6, s: 0.55 + rnd() * 0.35, pine: rnd() < 0.4 })

  // green space west of the city
  for (let i = 0; i < 110; i++) trees.push({ x: -102 + rnd() * 28, z: 34 + rnd() * 16, s: 0.55 + rnd() * 0.5, pine: rnd() < 0.4 })
  for (let i = 0; i < 120; i++) trees.push({ x: -102 + rnd() * 28, z: -26 + rnd() * 28, s: 0.55 + rnd() * 0.5, pine: rnd() < 0.4 })
  flat(26, 0.9, -88, -12, 0.035, stone, parent)
  forest(parent, trees, true)
  bake(parent)
}
