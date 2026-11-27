// Mini-city visual mockup (not wired into the app). Turkish coastal town: gas power plant, CBD towers,
// apartment districts, mosque, school, mall + EV charging, substation, wind farm on hills, solar field, the 20 Çamlık homes.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { beam, blob, canvasTex, container, cyl, glow, lamp, M, makeCar, makeHouse, mesh, pvModule, pylon, rbox, solarFarm, transformer, tree, turbine, V } from '../src/three/models'

const q = new URLSearchParams(location.search)
let seed = 11
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const FH = 0.72 // floor height

/* ---------------- textures ---------------- */
const aptTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#f4f2ee'
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#e2ded6'
  g.fillRect(0, 58, 64, 6)
  g.fillStyle = '#d6d3cd'
  g.fillRect(12, 14, 40, 36)
  const gr = g.createLinearGradient(0, 16, 0, 48)
  gr.addColorStop(0, '#4a6178')
  gr.addColorStop(1, '#22303e')
  g.fillStyle = gr
  g.fillRect(15, 17, 34, 30)
  g.fillStyle = '#d6d3cd'
  g.fillRect(31, 17, 2, 30)
  g.fillStyle = '#c9c5bd'
  g.fillRect(10, 50, 44, 3)
})
const glassTex = canvasTex(64, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 64, 64)
  gr.addColorStop(0, '#8db4c9')
  gr.addColorStop(0.5, '#4f7a92')
  gr.addColorStop(1, '#2f5368')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#26404f'
  g.fillRect(0, 52, 64, 12)
  g.fillStyle = '#c9d6de'
  g.fillRect(0, 0, 64, 2)
  g.fillRect(0, 0, 2, 64)
  g.fillRect(31, 0, 1.5, 52)
})
const shopTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#3a3f46'
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#9fb7c7'
  g.fillRect(6, 18, 52, 40)
  g.fillStyle = '#e8e4da'
  g.fillRect(0, 0, 64, 10)
  g.fillStyle = '#5b6470'
  g.fillRect(31, 18, 2, 40)
})
const corrTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#c3cdd4'
  g.fillRect(0, 0, 64, 64)
  for (let x = 0; x < 64; x += 8) {
    g.fillStyle = '#aab5bd'
    g.fillRect(x, 0, 3, 64)
  }
})
const tileTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#b4553a'
  g.fillRect(0, 0, 64, 64)
  for (let y = 0; y < 64; y += 8) {
    g.fillStyle = '#93412c'
    g.fillRect(0, y, 64, 2)
  }
})

function repeatTex(t: THREE.Texture, u: number, v: number) {
  const c = t.clone()
  c.wrapS = c.wrapT = THREE.RepeatWrapping
  c.repeat.set(u, v)
  c.needsUpdate = true
  return c
}

/* ---------------- renderer ---------------- */
const cv = document.getElementById('cv') as HTMLCanvasElement
const W = window.innerWidth
const H = window.innerHeight
const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true })
r.setPixelRatio(Math.min(devicePixelRatio, 2))
r.setSize(W, H, false)
r.shadowMap.enabled = true
r.shadowMap.type = THREE.PCFSoftShadowMap
r.toneMapping = THREE.NeutralToneMapping
const s = new THREE.Scene()
s.background = new THREE.Color(0x141a21)
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
s.environmentIntensity = 0.72
s.add(new THREE.HemisphereLight(0xffffff, 0xcabfa8, 0.35))
const sun = new THREE.DirectionalLight(0xfff1dc, 2.5)
sun.position.set(-40, 70, 45)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 260 })
sun.shadow.bias = -0.0005
sun.shadow.normalBias = 0.04
s.add(sun)

const VIEWS: Record<string, [THREE.Vector3, number]> = {
  overview: [V(-2, 9, -1), 96],
  center: [V(-40, 9, -18), 40],
  plant: [V(26, 7, -22), 38],
  mahalle: [V(-6, 4, 0), 34],
  camlik: [V(44, 1, 30), 26],
  front: [V(-10, 2, 22), 40],
}
const [look, fh] = VIEWS[q.get('view') ?? 'overview'] ?? VIEWS.overview
const cam = new THREE.OrthographicCamera((-fh * W) / H / 2, (fh * W) / H / 2, fh / 2, -fh / 2, 0.1, 500)
cam.position.copy(look).add(V(30, 58, 66).normalize().multiplyScalar(160))
cam.lookAt(look)

/* ---------------- land, sea, hills ---------------- */
// coastline along the back (north) edge; land is everything south of it
const coast: [number, number][] = [[72, -33], [52, -35], [34, -34], [16, -37], [-4, -35], [-24, -38], [-46, -35], [-72, -37]]
const landShape = new THREE.Shape()
landShape.moveTo(-72, 46)
landShape.lineTo(72, 46)
coast.forEach(([x, z]) => landShape.lineTo(x, z))
landShape.lineTo(-72, 46)
const flip = landShape.getPoints(64).map((p) => new THREE.Vector2(p.x, -p.y))
const landGeo = new THREE.ExtrudeGeometry(new THREE.Shape(flip), { depth: 1.2, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.3, bevelSegments: 2 })
const land = mesh(landGeo, std({ color: 0x1e272f, roughness: 1 }), 0, 0, 0, s)
land.rotation.x = -Math.PI / 2
land.position.y = -1.5
land.castShadow = false
const seaM = new THREE.MeshPhysicalMaterial({ color: 0x1b4a66, roughness: 0.12, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.2 })
const sea = mesh(new THREE.BoxGeometry(150, 1, 20), seaM, 0, -1.0, -42, s)
sea.castShadow = false
for (let i = 0; i < coast.length - 1; i++) {
  const [x1, z1] = coast[i]
  const [x2, z2] = coast[i + 1]
  const len = Math.hypot(x2 - x1, z2 - z1)
  const sb = rbox(len + 1.5, 0.08, 2.2, std({ color: 0x8f8160, roughness: 1 }), (x1 + x2) / 2, 0.02, (z1 + z2) / 2 + 1.0, s, 0.05)
  sb.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
  sb.castShadow = false
}
// hills on the east edge with a wind farm
const HX = 61
const HZ = -8
const hillGeo = new THREE.PlaneGeometry(24, 52, 24, 52)
const hp = hillGeo.attributes.position
const hillH = (x: number, y: number) => 7 * Math.exp(-((x - 3) ** 2 / 50 + (y - 12) ** 2 / 70)) + 5.5 * Math.exp(-((x - 1) ** 2 / 40 + (y + 8) ** 2 / 60)) + 3 * Math.exp(-((x + 6) ** 2 / 30 + (y - 0) ** 2 / 40))
for (let i = 0; i < hp.count; i++) hp.setZ(i, Math.max(0, hillH(hp.getX(i), hp.getY(i)) - 0.4))
hillGeo.computeVertexNormals()
const hill = mesh(hillGeo, std({ color: 0x2e4a36, roughness: 1, flatShading: true }), HX, 0, HZ, s)
hill.rotation.x = -Math.PI / 2
const hillAt = (x: number, z: number) => Math.max(0, hillH(x - HX, -(z - HZ)) - 0.4)

/* ---------------- roads ---------------- */
const asphalt = std({ color: 0x2b333c, roughness: 0.95 })
const walk = std({ color: 0x3a434d, roughness: 1 })
const markM = std({ color: 0x7a8592, roughness: 0.9 })
const carSpots: [number, number, number][] = []
function road(x1: number, z1: number, x2: number, z2: number, w = 2.2, marks = true) {
  const horiz = z1 === z2
  const len = horiz ? Math.abs(x2 - x1) : Math.abs(z2 - z1)
  const cx = (x1 + x2) / 2
  const cz = (z1 + z2) / 2
  rbox(horiz ? len + w : w + 1.2, 0.06, horiz ? w + 1.2 : len + w, walk, cx, 0.03, cz, s, 0.02).castShadow = false
  rbox(horiz ? len + w : w, 0.08, horiz ? w : len + w, asphalt, cx, 0.05, cz, s, 0.02).castShadow = false
  if (marks)
    for (let t = 1.5; t < len - 1; t += 2.4) {
      const x = horiz ? Math.min(x1, x2) + t : cx
      const z = horiz ? cz : Math.min(z1, z2) + t
      rbox(horiz ? 1.0 : 0.08, 0.02, horiz ? 0.08 : 1.0, markM, x, 0.1, z, s, 0).castShadow = false
    }
  for (let t = 3; t < len - 2; t += 5 + rnd() * 6) {
    if (rnd() < 0.55) continue
    const lane = (rnd() < 0.5 ? -1 : 1) * w * 0.25
    carSpots.push(horiz ? [Math.min(x1, x2) + t, cz + lane, lane > 0 ? Math.PI / 2 : -Math.PI / 2] : [cx + lane, Math.min(z1, z2) + t, lane > 0 ? 0 : Math.PI])
  }
}
// grid: boulevard, avenues, district streets
road(-64, 8, 50, 8, 3.0)
road(-64, -10, 50, -10, 2.4)
road(22, -10, 22, 44, 2.6)
road(-26, -10, -26, 44, 2.4)
road(-2, -10, -2, 8, 2.0)
road(-46, -30, -46, -10, 2.0)
road(4, -30, 4, -10, 2.0)
road(-26, 26, 22, 26)
road(22, 26, 50, 26)
road(-12, 8, -12, 44, 2.0)
road(36, 8, 36, 26, 2.0)
road(-64, 26, -26, 26, 2.0)
// roundabout
mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.09, 48), asphalt, 22, 0.06, 8, s).castShadow = false
mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.3, 40), std({ color: 0x2f5a3c, roughness: 1 }), 22, 0.15, 8, s)
tree(22, 8, 1.2, s)

/* ---------------- builders ---------------- */
const PASTEL = [0xefe3c8, 0xf2c9a5, 0xf3e2a0, 0xdcdad3, 0xe9b4a0, 0xcfe3d2, 0xf6f3ec, 0xe7d3b8, 0xd8c7dd]
const concrete = std({ color: 0xd9d6cf, roughness: 0.85 })
const railM = new THREE.MeshPhysicalMaterial({ color: 0x9fb7c7, roughness: 0.1, transparent: true, opacity: 0.55 })

function solarHeater(parent: THREE.Object3D, x: number, y: number, z: number, ry = 0) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = ry
  parent.add(g)
  const p = rbox(0.9, 0.04, 0.6, M.cell, 0, 0.3, 0, g, 0.01)
  p.rotation.x = -0.6
  cyl(0.13, 0.13, 0.95, M.white, 0, 0.62, -0.32, g, 12).rotation.z = Math.PI / 2
  for (const sx of [-0.4, 0.4]) rbox(0.03, 0.5, 0.03, M.metal, sx, 0.25, -0.25, g, 0)
}

function apartment(x: number, z: number, w: number, d: number, floors: number, o: { color?: number; roof?: 'hip' | 'flat'; shops?: boolean; ry?: number; pv?: boolean; balcony?: boolean } = {}) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = o.ry ?? 0
  s.add(g)
  const color = o.color ?? pick(PASTEL)
  const base = o.shops ? FH * 1.15 : 0
  const Hh = floors * FH
  const fm = (cols: number) => std({ map: repeatTex(aptTex, cols, floors), color, roughness: 0.85 })
  const top = std({ color: 0x8d8a84, roughness: 0.95 })
  const fr = fm(Math.max(2, Math.round(w / 1.05)))
  const sd = fm(Math.max(2, Math.round(d / 1.05)))
  mesh(new THREE.BoxGeometry(w, Hh, d), [sd, sd, top, top, fr, fr], 0, base + Hh / 2, 0, g)
  if (o.shops) {
    const sm = std({ map: repeatTex(shopTex, Math.round(w / 1.6), 1), roughness: 0.5 })
    const ss = std({ map: repeatTex(shopTex, Math.round(d / 1.6), 1), roughness: 0.5 })
    mesh(new THREE.BoxGeometry(w, base, d), [ss, ss, top, top, sm, sm], 0, base / 2, 0, g)
    const aw = [0xc4523a, 0x2f7fd8, 0x1f9d61, 0xe2a23a]
    for (let i = 0; i < Math.round(w / 1.6); i++) {
      const a = rbox(1.3, 0.05, 0.6, std({ color: pick(aw), roughness: 0.7 }), -w / 2 + 0.8 + i * 1.6, base - 0.12, d / 2 + 0.3, g, 0.01)
      a.rotation.x = 0.35
    }
  }
  if (o.balcony !== false)
    for (let f = 1; f < floors; f++) {
      const y = base + f * FH
      rbox(w * 0.86, 0.06, 0.34, concrete, 0, y, d / 2 + 0.17, g, 0.01)
      mesh(new THREE.BoxGeometry(w * 0.86, 0.24, 0.02), railM, 0, y + 0.14, d / 2 + 0.33, g).castShadow = false
    }
  const roofY = base + Hh
  if ((o.roof ?? 'hip') === 'hip') {
    const cone = new THREE.ConeGeometry(1, 1, 4, 1)
    cone.rotateY(Math.PI / 4)
    const rf = mesh(cone, std({ map: repeatTex(tileTex, 3, 3), roughness: 0.8, flatShading: true }), 0, roofY + 0.7, 0, g)
    rf.scale.set((w + 0.6) / Math.SQRT2, 1.4, (d + 0.6) / Math.SQRT2)
  } else {
    rbox(w, 0.3, 0.12, concrete, 0, roofY + 0.15, d / 2 - 0.06, g, 0.02)
    rbox(w, 0.3, 0.12, concrete, 0, roofY + 0.15, -d / 2 + 0.06, g, 0.02)
    rbox(0.12, 0.3, d, concrete, w / 2 - 0.06, roofY + 0.15, 0, g, 0.02)
    rbox(0.12, 0.3, d, concrete, -w / 2 + 0.06, roofY + 0.15, 0, g, 0.02)
    rbox(1.2, 0.9, 1.2, concrete, -w / 4, roofY + 0.45, -d / 4, g, 0.03)
    if (o.pv) {
      for (let i = 0; i < Math.floor((w - 1) / 1.0); i++) for (let j = 0; j < 2; j++) pvModule(0.9, 0.7, g, -w / 2 + 1 + i * 1.0, roofY + 0.25, j * 0.9 + 0.2).rotation.x = -0.35
    } else {
      const n = 2 + Math.floor(rnd() * 3)
      for (let i = 0; i < n; i++) solarHeater(g, -w / 2 + 1 + i * 1.15, roofY, d / 4, 0)
      cyl(0.3, 0.3, 0.6, M.white, w / 3, roofY + 0.3, -d / 4, g, 14)
    }
  }
  return g
}

function tower(x: number, z: number, kind: 'stepped' | 'round' | 'slab' | 'crown', floors: number, tint: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  s.add(g)
  const gm = (u: number, v: number) => new THREE.MeshPhysicalMaterial({ map: repeatTex(glassTex, u, v), color: tint, roughness: 0.14, metalness: 0.45, clearcoat: 0.6, envMapIntensity: 1.3 })
  const topM = std({ color: 0x5a6570, roughness: 0.6 })
  const Hh = floors * FH
  rbox(10, 0.4, 10, concrete, 0, 0.2, 0, g, 0.1)
  if (kind === 'stepped') {
    const tiers: [number, number, number][] = [[7, 7, 0.5], [5.6, 5.6, 0.82], [4.2, 4.2, 1]]
    let y0 = 0.4
    for (const [tw, td, frac] of tiers) {
      const th = Hh * frac - (y0 - 0.4)
      const m = gm(Math.round(tw / 1.1), Math.round(th / FH))
      mesh(new THREE.BoxGeometry(tw, th, td), [m, m, topM, topM, m, m], 0, y0 + th / 2, 0, g)
      y0 += th
    }
    cyl(0.08, 0.08, 4, M.metal, 0, y0 + 2, 0, g, 8)
    mesh(new THREE.SphereGeometry(0.14, 10, 8), glow(0xff3b3b, 3), 0, y0 + 4, 0, g)
  } else if (kind === 'round') {
    const m = gm(Math.round((2 * Math.PI * 3) / 1.2), floors)
    mesh(new THREE.CylinderGeometry(3, 3, Hh, 36, 1, false), [m, topM, topM], 0, 0.4 + Hh / 2, 0, g)
    mesh(new THREE.CylinderGeometry(2.4, 3, 1.2, 36), topM, 0, 0.4 + Hh + 0.6, 0, g)
    mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.08, 32), std({ color: 0x2b333c }), 0, 0.4 + Hh + 1.25, 0, g)
  } else if (kind === 'slab') {
    const m = gm(8, floors)
    const sm = gm(3, floors)
    mesh(new THREE.BoxGeometry(8.5, Hh, 3.6), [sm, sm, topM, topM, m, m], 0, 0.4 + Hh / 2, 0, g)
    for (let i = -3; i <= 3; i++) rbox(0.12, 2.2, 3.7, M.white, i * 1.2, 0.4 + Hh + 1.1, 0, g, 0.02)
  } else {
    const m = gm(6, floors)
    mesh(new THREE.BoxGeometry(5.5, Hh, 5.5), [m, m, topM, topM, m, m], 0, 0.4 + Hh / 2, 0, g)
    const crown = mesh(new THREE.ConeGeometry(3.9, 5, 4), new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.1, metalness: 0.7 }), 0, 0.4 + Hh + 2.5, 0, g)
    crown.rotation.y = Math.PI / 4
    cyl(0.06, 0.06, 3, M.metal, 0, 0.4 + Hh + 6, 0, g, 8)
  }
  return g
}

function mosque(x: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  s.add(g)
  const stone = std({ color: 0xefe6d2, roughness: 0.8 })
  const lead = std({ color: 0x7f8b95, roughness: 0.45, metalness: 0.5 })
  rbox(12, 0.25, 13, std({ color: 0xcfc8b8, roughness: 1 }), 0, 0.12, 0.5, g, 0.05)
  rbox(6.4, 2.6, 6.4, stone, 0, 1.55, -1.5, g, 0.04)
  cyl(2.5, 2.5, 0.7, stone, 0, 3.2, -1.5, g, 32)
  mesh(new THREE.SphereGeometry(2.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), lead, 0, 3.5, -1.5, g)
  for (const [dx, dz] of [[3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]]) {
    const hd = mesh(new THREE.SphereGeometry(1.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lead, dx, 2.85, -1.5 + dz, g)
    hd.scale.set(1, 0.8, 1)
  }
  for (const [dx, dz] of [[2.7, 1.7], [-2.7, 1.7], [2.7, -4.7], [-2.7, -4.7]]) mesh(new THREE.SphereGeometry(0.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lead, dx, 2.85, dz, g)
  mesh(new THREE.SphereGeometry(0.12, 10, 8), std({ color: 0xd9b24a, metalness: 0.9, roughness: 0.3 }), 0, 6.2, -1.5, g)
  // courtyard arcade
  rbox(6.4, 1.3, 0.5, stone, 0, 0.9, 4.6, g, 0.03)
  for (const sx of [-3.2, 3.2]) rbox(0.5, 1.3, 4.5, stone, sx, 0.9, 2.6, g, 0.03)
  for (let i = -2; i <= 2; i++) mesh(new THREE.SphereGeometry(0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lead, i * 1.3, 1.55, 4.6, g)
  // minarets
  for (const sx of [-3.6, 3.6]) {
    cyl(0.32, 0.36, 11, stone, sx, 5.6, 1.9, g, 16)
    for (const y of [7.4, 9.6]) cyl(0.5, 0.42, 0.16, stone, sx, y, 1.9, g, 16)
    mesh(new THREE.ConeGeometry(0.34, 1.8, 16), lead, sx, 12.0, 1.9, g)
  }
  tree(5.2, 4.5, 0.9, g)
  tree(-5.2, 4.5, 0.9, g)
  return g
}

function coolingTower(parent: THREE.Object3D, x: number, z: number) {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 24; i++) {
    const y = (i / 24) * 15
    pts.push(new THREE.Vector2(2.7 * Math.sqrt(1 + ((y - 10.5) / 6.2) ** 2), y))
  }
  const ct = mesh(new THREE.LatheGeometry(pts, 48), std({ color: 0xcfcac0, roughness: 0.9, side: THREE.DoubleSide }), x, 0, z, parent)
  ct.castShadow = true
  const steam = std({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false })
  for (let i = 0; i < 7; i++) {
    const b = blob(1.6 + i * 0.35, steam, x + i * 0.6 + rnd() * 0.6, 15.8 + i * 1.0, z - i * 0.4, parent, 0.2)
    b.castShadow = false
  }
}

function powerPlant(x: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  s.add(g)
  rbox(34, 0.3, 20, std({ color: 0x4a525b, roughness: 1 }), 0, 0.15, 0, g, 0.1)
  // turbine hall
  const cm = std({ map: repeatTex(corrTex, 10, 2), roughness: 0.6 })
  const cs = std({ map: repeatTex(corrTex, 4, 2), roughness: 0.6 })
  const roofM = std({ color: 0x6b7680, roughness: 0.6 })
  mesh(new THREE.BoxGeometry(14, 5.2, 6), [cs, cs, roofM, roofM, cm, cm], -4, 2.9, 4, g)
  rbox(14.4, 0.5, 2, roofM, -4, 5.7, 4, g, 0.05)
  rbox(12, 0.7, 0.2, glow(0xf5a524, 0.4), -4, 3.8, 7.05, g, 0.02)
  // two HRSG units with stacks
  for (const sx of [-8, 0]) {
    rbox(4, 9, 4.2, std({ color: 0x9aa6ae, roughness: 0.5, metalness: 0.3 }), sx, 4.8, -3, g, 0.06)
    rbox(4.4, 0.4, 4.6, roofM, sx, 9.5, -3, g, 0.04)
    for (let k = 0; k < 4; k++) cyl(0.18, 0.18, 6, M.metal, sx - 1.5 + k, 3, -0.6, g, 10)
    const st = new THREE.Group()
    st.position.set(sx, 0, -7)
    g.add(st)
    cyl(1.0, 1.25, 24, std({ color: 0xd8d8d4, roughness: 0.7 }), 0, 12, 0, st, 28)
    for (const y of [20.5, 22.3]) cyl(1.03, 1.03, 0.9, std({ color: 0xc23b2b, roughness: 0.6 }), 0, y, 0, st, 28)
    mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(0xff3b3b, 3), 1.05, 23.6, 0, st)
    const smoke = std({ color: 0xaeb4ba, roughness: 1, transparent: true, opacity: 0.45, depthWrite: false })
    for (let i = 0; i < 5; i++) blob(0.9 + i * 0.35, smoke, 0.8 + i * 1.3, 24.6 + i * 0.6, -0.3 * i, st, 0.25).castShadow = false
    beam(V(sx, 7.5, -4.6), V(sx, 7.5, -6.2), 0.6, M.metal, g)
  }
  coolingTower(g, 10, -4)
  coolingTower(g, 10, 5.5)
  // gas receiving station
  for (let i = 0; i < 3; i++) cyl(0.7, 0.7, 4.5, std({ color: 0xe9e9e4, roughness: 0.5 }), -14, 0.9, -6 + i * 1.8, g, 20).rotation.z = Math.PI / 2
  beam(V(-14, 0.9, -1), V(-8, 0.9, 1), 0.2, std({ color: 0xe2a23a, roughness: 0.6 }), g)
  // switchyard
  for (let i = 0; i < 3; i++) {
    const t = transformer(g)
    t.position.set(4 + i * 3.6, 0, 10.5)
    t.scale.setScalar(0.9)
  }
  for (let i = 0; i < 4; i++) {
    beam(V(2.2 + i * 3.6, 0, 13), V(2.2 + i * 3.6, 4, 13), 0.1, M.metal, g)
    beam(V(2.2 + i * 3.6, 4, 13), V(2.2 + (i + 1) * 3.6, 4, 13), 0.08, M.metal, g)
  }
  // water intake to the sea
  rbox(2, 0.6, 8, concrete, 16.5, 0.3, -7, g, 0.05)
  return g
}

function substation(x: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  s.add(g)
  rbox(16, 0.25, 11, std({ color: 0x8a857b, roughness: 1 }), 0, 0.12, 0, g, 0.05)
  for (let i = 0; i < 3; i++) {
    const t = transformer(g)
    t.position.set(-5 + i * 5, 0, 1)
    t.scale.setScalar(1.2)
  }
  for (let i = 0; i < 5; i++) {
    beam(V(-7 + i * 3.5, 0, -3.8), V(-7 + i * 3.5, 4.5, -3.8), 0.1, M.metal, g)
    if (i < 4) beam(V(-7 + i * 3.5, 4.5, -3.8), V(-7 + (i + 1) * 3.5, 4.5, -3.8), 0.08, M.metal, g)
  }
  rbox(4, 2.2, 2.5, std({ color: 0xe7e3da, roughness: 0.8 }), 5.5, 1.35, -3.6, g, 0.04)
  for (let i = 0; i <= 16; i++) {
    rbox(0.06, 1.1, 0.06, M.metal, -8 + i, 0.6, 5.5, g, 0.01)
    rbox(0.06, 1.1, 0.06, M.metal, -8 + i, 0.6, -5.5, g, 0.01)
  }
  return g
}

function mall(x: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  s.add(g)
  rbox(15, 3.6, 9, std({ color: 0xe8e6e1, roughness: 0.7 }), 0, 1.8, 0, g, 0.08)
  mesh(new THREE.BoxGeometry(9, 2.6, 0.1), new THREE.MeshPhysicalMaterial({ map: repeatTex(glassTex, 8, 2), roughness: 0.1, metalness: 0.4 }), 0, 1.5, 4.55, g)
  rbox(6, 0.7, 0.12, glow(0x3ddc97, 1.2), 0, 3.25, 4.6, g, 0.02)
  for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) pvModule(1.0, 1.0, g, -6.1 + i * 1.1, 3.7, -3.0 + j * 1.15).rotation.x = -0.2
  // parking + EV hub
  rbox(15, 0.06, 7, std({ color: 0x262d35, roughness: 1 }), 0, 0.04, 8.6, g, 0.02).castShadow = false
  for (let i = 0; i < 10; i++) rbox(0.06, 0.02, 2.2, markM, -6.75 + i * 1.5, 0.08, 7.4, g, 0)
  const canopy = rbox(9, 0.12, 2.6, M.darkMetal, 0, 2.3, 10.6, g, 0.03)
  for (let i = 0; i < 4; i++) pvModule(2.0, 2.2, canopy, -3.3 + i * 2.2, 0.1, 0)
  for (const sx of [-4.2, 4.2]) rbox(0.12, 2.3, 0.12, M.darkMetal, sx, 1.15, 10.6, g, 0.02)
  for (let i = 0; i < 6; i++) {
    rbox(0.3, 0.9, 0.22, M.white, -3.75 + i * 1.5, 0.45, 11.6, g, 0.04)
    rbox(0.2, 0.08, 0.04, glow(0x22c47a, 2.5), -3.75 + i * 1.5, 0.75, 11.72, g, 0.01)
  }
  const cols = [0xf6f6f4, 0x2a74cf, 0x9aa2ab, 0x1c1f23, 0xc4523a]
  for (let i = 0; i < 9; i++) {
    if (rnd() < 0.3) continue
    const c = makeCar(new THREE.MeshPhysicalMaterial({ color: pick(cols), roughness: 0.3, metalness: 0.45, clearcoat: 1 }))
    c.scale.setScalar(0.42)
    c.position.set(-6 + i * 1.5, 0.05, 7.4)
    g.add(c)
  }
  return g
}

function school(x: number, z: number) {
  apartment(x, z, 10, 3.2, 3, { color: 0xf1d9a8, roof: 'flat', balcony: false, pv: true })
  const pitch = rbox(12, 0.06, 7.5, std({ color: 0x3f7d4a, roughness: 1 }), x, 0.04, z + 6.2, s, 0.03)
  pitch.castShadow = false
  const line = std({ color: 0xe9efe9, roughness: 1 })
  rbox(11, 0.02, 0.08, line, x, 0.09, z + 2.7, s, 0)
  rbox(11, 0.02, 0.08, line, x, 0.09, z + 9.7, s, 0)
  rbox(0.08, 0.02, 7, line, x, 0.09, z + 6.2, s, 0)
  rbox(0.08, 0.02, 7, line, x - 5.5, 0.09, z + 6.2, s, 0)
  rbox(0.08, 0.02, 7, line, x + 5.5, 0.09, z + 6.2, s, 0)
  mesh(new THREE.TorusGeometry(1.1, 0.04, 6, 32), line, x, 0.09, z + 6.2, s).rotation.x = Math.PI / 2
}

function park(x: number, z: number, w: number, d: number, n: number) {
  rbox(w, 0.06, d, std({ color: 0x2b4a35, roughness: 1 }), x, 0.04, z, s, 0.05).castShadow = false
  rbox(w * 0.9, 0.03, 0.5, std({ color: 0x8f8775, roughness: 1 }), x, 0.08, z, s, 0).castShadow = false
  mesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.15, Math.min(w, d) * 0.15, 0.05, 32), sea.material as THREE.Material, x + w * 0.22, 0.09, z - d * 0.18, s)
  for (let i = 0; i < n; i++) tree(x + (rnd() - 0.5) * w * 0.9, z + (rnd() - 0.5) * d * 0.85, 0.7 + rnd() * 0.4, s, rnd() < 0.3 ? 1 : 0)
}

/* ---------------- labels ---------------- */
const labels: { el: HTMLDivElement; p: THREE.Vector3 }[] = []
function label(p: THREE.Vector3, html: string, cls = '') {
  const el = document.createElement('div')
  el.className = `lbl ${cls}`
  el.innerHTML = html
  document.getElementById('labels')!.appendChild(el)
  labels.push({ el, p })
}

/* ---------------- city layout ---------------- */
// energy (back right, on the coast): gas plant + substation + short transmission line
powerPlant(31, -22)
label(V(31, 28, -28), '<b>DGKÇS-1 · doğalgaz kombine çevrim</b><span>fosil · CO₂ yayar</span>', 'fossil')
const subX = 13
const subZ = -22
substation(subX, subZ)
label(V(subX, 6, subZ), '<b>TM-1 · trafo merkezi</b><span>154 / 34,5 kV</span>', 'blue')
const towers = [V(24, 0, -9), V(15, 0, -8)]
towers.forEach((p) => {
  const py = pylon(s, 10)
  py.position.copy(p)
  py.scale.setScalar(1.2)
})
const wireM = glow(0x4cc3ff, 1.4)
const ends = [V(37, 4, -9), ...towers.map((p) => p.clone().setY(11.6)), V(subX + 7, 4.5, subZ - 3.8)]
for (let i = 0; i < ends.length - 1; i++) {
  const a = ends[i]
  const b = ends[i + 1]
  const m = a.clone().lerp(b, 0.5)
  m.y -= 1.4
  mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 30, 0.07, 6), wireM, 0, 0, 0, s).castShadow = false
}

// wind farm on the east hills
const wtPos: [number, number][] = [[62, -22], [64, -10], [58, 2], [66, 12]]
wtPos.forEach(([x, z]) => {
  const t = turbine(s)
  t.group.position.set(x, hillAt(x, z) - 0.2, z)
  t.group.scale.setScalar(1.55)
  t.rotor.rotation.z = rnd() * 3
})
label(V(63, 21, -12), '<b>RES · rüzgâr çiftliği</b><span>4 × 30 kW</span>', 'vio')
for (let i = 0; i < 34; i++) {
  const x = 52 + rnd() * 18
  const z = -30 + rnd() * 48
  tree(x, z, 0.55 + rnd() * 0.3, s, 1).position.y = hillAt(x, z)
}

// CBD (back left, nothing behind it)
tower(-48, -24, 'stepped', 38, 0x9ec6dc)
tower(-37, -25, 'round', 30, 0xb7d3c9)
tower(-58, -23, 'slab', 26, 0xc4d0dc)
tower(-40, -15, 'crown', 22, 0xa9bfd6)
tower(-54, -14.5, 'stepped', 18, 0xd6dfe6)
tower(-28, -16, 'slab', 16, 0xb9c9d3)
label(V(-46, 33, -22), '<b>Merkez · plazalar</b><span>ofis yükü gündüz tepe</span>', 'dist')

// centre: mid-rise apartments with shops along the boulevard, mosque
mosque(8, -2)
for (let i = 0; i < 3; i++) apartment(-20 + i * 6, -4, 4.8, 3.6, 6 + Math.floor(rnd() * 3), { roof: rnd() < 0.5 ? 'hip' : 'flat', shops: true, pv: i === 1 })
for (let i = 0; i < 3; i++) apartment(-20 + i * 6, 3, 4.8, 3.2, 5, { roof: 'hip', shops: false })
for (let i = 0; i < 2; i++) apartment(-6 - i * 0, -4 + i * 7, 3.6, 3.4, 7, { roof: 'flat', shops: i === 0 })
for (let i = 0; i < 4; i++) apartment(-60 + i * 7.5, -3, 5.2, 3.6, 7 + Math.floor(rnd() * 2), { roof: rnd() < 0.5 ? 'hip' : 'flat', shops: true })
for (let i = 0; i < 4; i++) apartment(-60 + i * 7.5, 3.5, 5.2, 3.2, 5 + Math.floor(rnd() * 2), { roof: 'hip' })
for (let i = 0; i < 3; i++) apartment(28 + i * 6.5, -3.5, 4.4, 3.4, 5 + Math.floor(rnd() * 3), { roof: 'hip', shops: true })
for (let i = 0; i < 3; i++) apartment(28 + i * 6.5, 3, 4.4, 3.2, 5, { roof: rnd() < 0.5 ? 'hip' : 'flat', pv: rnd() < 0.4 })
label(V(-44, 9, 0), '<b>Merkez mahallesi</b><span>apartmanlar · 5–8 kat · dükkânlar</span>', 'dist')
label(V(8, 13, -4), '<b>Yeni Mahalle</b><span>apartmanlar · cami</span>', 'dist')

// front band: solar field + battery (left), mall + EV hub + park (centre), housing, school, Çamlık (right)
for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
  const f = solarFarm(s)
  f.position.set(-58 + i * 9.2, 0, 15 + j * 6.8)
}
label(V(-53, 3, 18), '<b>GES-1 · 240 kWp</b><span>güneş tarlası</span>', 'amb')
for (let i = 0; i < 2; i++) {
  const b = container(s)
  b.group.position.set(-58 + i * 4.2, 0, 33)
}
label(V(-56, 3.5, 33), '<b>BAT · 2 × 200 kWh</b><span>topluluk bataryası</span>', 'green')
for (let i = 0; i < 4; i++) apartment(-44 + i * 5, 34, 4.0, 3.4, 4, { roof: 'hip' })
for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) apartment(-20 + i * 5, 14 + j * 6, 4.0, 3.2, 5, { roof: rnd() < 0.5 ? 'hip' : 'flat' })
mall(4, 15.5)
label(V(4, 6.5, 13), '<b>AVM + şarj istasyonu</b><span>çatı GES · 6 şarj noktası</span>', 'green')
park(2, 36, 18, 13, 18)
for (let i = 0; i < 3; i++) apartment(28 + i * 7, 15.5, 4.6, 4.6, 14, { color: pick([0xf6f3ec, 0xdcdad3, 0xe7d3b8]), roof: 'flat', balcony: true })
label(V(35, 13, 15), '<b>Toplu konut</b><span>14 katlı bloklar</span>', 'dist')
school(47, 14)

// Çamlık: the 20 detached homes (kept from v0.1) with their own 400 kVA transformer
const camlik = new THREE.Group()
s.add(camlik)
for (let i = 0; i < 20; i++) {
  const row = i < 10 ? 0 : 1
  const col = i % 10
  const hx = 26 + col * 3.3
  const hz = 31 + row * 8
  const h = makeHouse({ pv: rnd() > 0.3, ev: rnd() < 0.4, battery: rnd() < 0.5, heatPump: false, annex: false, carport: false })
  h.scale.setScalar(0.5)
  h.position.set(hx, 0.05, hz)
  if (row === 1) h.rotation.y = Math.PI
  camlik.add(h)
}
road(24, 35, 58, 35, 1.8, false)
const trc = transformer(s)
trc.position.set(60, 0, 35)
trc.scale.setScalar(0.8)
label(V(42, 5, 35), '<b>Çamlık · 20 müstakil ev</b><span>çatı GES · batarya · araç · TR-1</span>', 'green')

// streets life: cars and lamps
const carCols = [0xf6f6f4, 0xf6f6f4, 0x9aa2ab, 0x1c1f23, 0xc4523a, 0x2a74cf, 0x6b7a5a]
carSpots.forEach(([x, z, ry]) => {
  const c = makeCar(new THREE.MeshPhysicalMaterial({ color: pick(carCols), roughness: 0.3, metalness: 0.45, clearcoat: 1 }))
  c.scale.setScalar(0.42)
  c.position.set(x, 0.08, z)
  c.rotation.y = ry
  s.add(c)
})
for (let x = -60; x < 50; x += 7) {
  lamp(s, x, 6.2)
  lamp(s, x + 3.5, 9.8)
}
// trees along the boulevard and coast
for (let x = -62; x < 50; x += 4.5) if (Math.abs(x - 22) > 5) tree(x, 10.7, 0.6, s, 0)
for (let x = -68; x < 50; x += 3.2) tree(x + rnd(), -31 + rnd() * 1.5, 0.55 + rnd() * 0.25, s, rnd() < 0.5 ? 1 : 0)
// boats
for (let i = 0; i < 4; i++) {
  const b = new THREE.Group()
  b.position.set(-50 + i * 22, -0.45, -41 + (i % 2) * 3)
  b.rotation.y = rnd() * 3
  s.add(b)
  rbox(3, 0.6, 1.1, M.white, 0, 0, 0, b, 0.25)
  rbox(1.2, 0.6, 0.8, std({ color: 0x2a74cf, roughness: 0.4 }), -0.3, 0.55, 0, b, 0.1)
}

/* ---------------- post + loop ---------------- */
const composer = new EffectComposer(r)
composer.setPixelRatio(Math.min(devicePixelRatio, 2))
composer.setSize(W, H)
composer.addPass(new RenderPass(s, cam))
const gtao = new GTAOPass(s, cam, W, H)
gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 2, scale: 1.1, samples: 16 })
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
gtao.blendIntensity = 0.9
composer.addPass(gtao)
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.25, 0.45, 1.3))
composer.addPass(new OutputPass())
const controls = new OrbitControls(cam, cv)
controls.target.copy(look)
controls.update()
const place = () => {
  for (const l of labels) {
    const v = l.p.clone().project(cam)
    l.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -100%)`
  }
}
const loop = () => {
  requestAnimationFrame(loop)
  controls.update()
  composer.render()
  place()
}
composer.render()
place()
;(window as unknown as { __ready: boolean }).__ready = true
if (!q.get('still')) loop()
