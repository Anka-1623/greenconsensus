// 3D building blocks ported from the approved v2 mockup (mockups/scene3d.js).
// Techniques: image-based lighting, rounded geometry, soft shadows, GTAO, bloom on emissive flow lines.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/* ---------------- textures ---------------- */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
  }
  return t
}
export { canvasTex }

const cellTex = canvasTex(240, 400, (g, w, h) => {
  g.fillStyle = '#c9d0d8'
  g.fillRect(0, 0, w, h)
  const cw = w / 6
  const ch = h / 10
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 6; c++) {
      const x = c * cw + 1.5
      const y = r * ch + 1.5
      const gr = g.createLinearGradient(x, y, x + cw, y + ch)
      gr.addColorStop(0, '#24467e')
      gr.addColorStop(0.55, '#132d5a')
      gr.addColorStop(1, '#0d2147')
      g.fillStyle = gr
      g.fillRect(x, y, cw - 3, ch - 3)
      g.fillStyle = 'rgba(190,205,225,.35)'
      for (let k = 1; k <= 3; k++) g.fillRect(x + (k * (cw - 3)) / 4, y, 1, ch - 3)
    }
})
const woodTex = canvasTex(
  256,
  256,
  (g, w, h) => {
    g.fillStyle = '#b98252'
    g.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = `hsl(28,${38 + ((x * 7) % 12)}%,${44 + ((x * 13) % 9)}%)`
      g.fillRect(x, 0, 14, h)
      g.fillStyle = 'rgba(60,35,15,.45)'
      g.fillRect(x + 14, 0, 2, h)
    }
  },
  [2, 2],
)

/* ---------------- materials ---------------- */
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o)
export const M = {
  wall: std({ color: 0xf6f3ec, roughness: 0.88 }),
  plinth: std({ color: 0x8f9093, roughness: 0.9 }),
  roof: std({ color: 0x3a3f47, roughness: 0.72 }),
  trim: std({ color: 0xfbfbf9, roughness: 0.5 }),
  wood: std({ map: woodTex, roughness: 0.75 }),
  frame: std({ color: 0x2f343a, roughness: 0.45, metalness: 0.35 }),
  glass: phys({ color: 0x9fc0da, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.6, clearcoat: 1, emissive: 0xffb25e, emissiveIntensity: 0 }),
  cell: phys({ map: cellTex, roughness: 0.18, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
  alu: std({ color: 0xcdd2d8, roughness: 0.3, metalness: 0.85 }),
  metal: std({ color: 0x9aa2ab, roughness: 0.4, metalness: 0.6 }),
  darkMetal: std({ color: 0x4b525a, roughness: 0.5, metalness: 0.5 }),
  white: std({ color: 0xf7f8f8, roughness: 0.4 }),
  door: std({ map: woodTex, color: 0xb08860, roughness: 0.7 }),
  paint: phys({ color: 0x2a74cf, roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08 }),
  tire: std({ color: 0x1c1f23, roughness: 0.92 }),
  rim: std({ color: 0xd1d5da, roughness: 0.25, metalness: 0.9 }),
  carGlass: phys({ color: 0x1d2833, roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
  grill: std({ color: 0x2a2f35, roughness: 0.6 }),
  leaf: [
    std({ color: 0x79ad5e, roughness: 0.9, flatShading: true }),
    std({ color: 0x8fbd68, roughness: 0.9, flatShading: true }),
    std({ color: 0x5f9850, roughness: 0.9, flatShading: true }),
  ],
  trunk: std({ color: 0x7b5b3e, roughness: 0.9 }),
  insul: std({ color: 0xa65f3a, roughness: 0.35 }),
}
export const glow = (hex: number, k = 2.2) => std({ color: hex, emissive: hex, emissiveIntensity: k, roughness: 0.4 })
/** Cable/LED materials that change with live state. */
export const LIVE = {
  cable: std({ color: 0x2a2f35, emissive: 0x22c47a, emissiveIntensity: 0, roughness: 0.6 }),
  batLed: glow(0x22c47a, 2.4),
  lamp: glow(0xffd9a0, 0),
}

/* ---------------- geometry helpers ---------------- */
export function mesh(geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const o = new THREE.Mesh(geo, m)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  if (parent) parent.add(o)
  return o
}
export function rbox(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D, r = 0.035) {
  const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)
  return mesh(rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), m, x, y, z, parent)
}
export function cyl(rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, seg = 24) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, parent)
}
export function beam(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, parent: THREE.Object3D) {
  const d = b.clone().sub(a)
  const o = cyl(r, r, d.length(), m, 0, 0, 0, parent, 8)
  o.position.copy(a).addScaledVector(d, 0.5)
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize())
  return o
}
export function blob(r: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, k = 0.14) {
  const g = new THREE.IcosahedronGeometry(r, 1)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i)
    const vy = p.getY(i)
    const vz = p.getZ(i)
    const nn = Math.sin(vx * 12.9 + vy * 78.2 + vz * 37.7) * 43758.5
    const f = 1 + k * (nn - Math.floor(nn) - 0.5) * 2
    p.setXYZ(i, vx * f, vy * f * 0.92, vz * f)
  }
  g.computeVertexNormals()
  return mesh(g, m, x, y, z, parent)
}
export function tree(x: number, z: number, s: number, parent: THREE.Object3D, kind = 0) {
  const t = new THREE.Group()
  t.position.set(x, 0, z)
  t.scale.setScalar(s)
  parent.add(t)
  cyl(0.06, 0.09, 0.8, M.trunk, 0, 0.4, 0, t, 8)
  if (kind === 1) {
    for (let i = 0; i < 3; i++) mesh(new THREE.ConeGeometry(0.55 - i * 0.13, 0.7, 7), M.leaf[2], 0, 0.75 + i * 0.38, 0, t)
  } else {
    blob(0.52, M.leaf[0], 0, 1.15, 0, t)
    blob(0.36, M.leaf[1], 0.28, 1.45, 0.12, t)
    blob(0.32, M.leaf[2], -0.25, 1.05, -0.18, t)
  }
  return t
}

export function pvModule(w: number, d: number, parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  rbox(w, 0.045, d, M.alu, 0, 0, 0, g, 0.012)
  mesh(new THREE.BoxGeometry(w - 0.05, 0.012, d - 0.05), M.cell, 0, 0.024, 0, g).castShadow = false
  return g
}
function windowUnit(w: number, h: number, parent: THREE.Object3D, x: number, y: number, z: number, rotY = 0, mullion = true) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = rotY
  parent.add(g)
  rbox(w + 0.12, h + 0.12, 0.08, M.frame, 0, 0, 0.02, g, 0.02)
  mesh(new THREE.BoxGeometry(w, h, 0.03), M.glass, 0, 0, 0.05, g)
  if (mullion) rbox(0.035, h, 0.05, M.frame, 0, 0, 0.06, g, 0.01)
  rbox(w + 0.26, 0.05, 0.16, M.trim, 0, -h / 2 - 0.08, 0.08, g, 0.015)
  return g
}

/* ---------------- car ---------------- */
export function makeCar(paint: THREE.Material = M.paint) {
  const car = new THREE.Group()
  const sh = new THREE.Shape()
  sh.moveTo(-1.15, 0.27)
  sh.lineTo(-1.17, 0.62)
  sh.quadraticCurveTo(-1.12, 0.74, -1.0, 0.76)
  sh.lineTo(-0.84, 1.0)
  sh.quadraticCurveTo(-0.78, 1.04, -0.66, 1.04)
  sh.lineTo(0.18, 1.04)
  sh.quadraticCurveTo(0.28, 1.03, 0.34, 0.98)
  sh.lineTo(0.6, 0.76)
  sh.lineTo(1.05, 0.66)
  sh.quadraticCurveTo(1.17, 0.62, 1.17, 0.5)
  sh.lineTo(1.15, 0.27)
  sh.lineTo(-1.15, 0.27)
  const depth = 1.0
  const bev = 0.06
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 16 })
  geo.translate(0, 0, -depth / 2)
  mesh(geo, paint, 0, 0, 0, car).rotation.y = -Math.PI / 2
  const gs = new THREE.Shape()
  gs.moveTo(-0.93, 0.78)
  gs.lineTo(-0.79, 0.99)
  gs.lineTo(0.17, 1.0)
  gs.lineTo(0.5, 0.78)
  gs.lineTo(-0.93, 0.78)
  const gd = depth + 2 * bev + 0.02
  const gg = new THREE.ExtrudeGeometry(gs, { depth: gd, bevelEnabled: false })
  gg.translate(0, 0, -gd / 2)
  mesh(gg, M.carGlass, 0, 0, 0, car).rotation.y = -Math.PI / 2
  rbox(depth + 2 * bev + 0.04, 0.24, 0.06, paint, 0, 0.89, -0.2, car, 0.01)
  rbox(depth - 0.02, 0.02, 0.36, M.carGlass, 0, 0.92, 0.51, car, 0.008).rotation.x = 0.7
  rbox(depth - 0.06, 0.02, 0.28, M.carGlass, 0, 0.91, -0.97, car, 0.008).rotation.x = -1.0
  for (const sx of [-0.55, 0.55])
    for (const sz of [-0.74, 0.74]) {
      const w = new THREE.Group()
      w.position.set(sx, 0.29, sz)
      w.rotation.z = Math.PI / 2
      car.add(w)
      cyl(0.29, 0.29, 0.22, M.tire, 0, 0, 0, w, 28)
      cyl(0.18, 0.18, 0.235, M.rim, 0, 0, 0, w, 20)
      cyl(0.06, 0.06, 0.245, M.grill, 0, 0, 0, w, 12)
    }
  rbox(0.9, 0.045, 0.04, glow(0xf4f8ff, 1.6), 0, 0.6, 1.215, car, 0.01)
  rbox(0.95, 0.05, 0.04, glow(0xff3b3b, 1.4), 0, 0.64, -1.215, car, 0.01)
  rbox(0.6, 0.12, 0.03, M.grill, 0, 0.4, 1.2, car, 0.02)
  return car
}

/* ---------------- house ---------------- */
export interface HouseOpts {
  pv?: boolean
  ev?: boolean
  evHome?: boolean
  battery?: boolean
  heatPump?: boolean
  annex?: boolean
  carport?: boolean
  /** which roof slope carries the array: 0 the front (door side), 1 the back */
  pvSide?: 0 | 1
}

export function makeHouse({ pv = true, ev = true, evHome = true, battery = true, heatPump = true, annex = true, carport = true, pvSide = 0 }: HouseOpts = {}) {
  const g = new THREE.Group()
  const W = 4
  const D = 3.2
  const H = 2.5
  const RH = 1.35
  const B = 0.2
  rbox(W + 0.14, B, D + 0.14, M.plinth, 0, B / 2, 0, g, 0.03)
  rbox(W, H, D, M.wall, 0, B + H / 2, 0, g, 0.03)
  const sh = new THREE.Shape()
  sh.moveTo(-D / 2, 0)
  sh.lineTo(D / 2, 0)
  sh.lineTo(0, RH)
  sh.closePath()
  mesh(new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }), M.wall, -W / 2, B + H, 0, g).rotation.y = Math.PI / 2
  const top = B + H
  const len = Math.hypot(D / 2, RH)
  const th = Math.atan2(RH, D / 2)
  const ov = 0.38
  const thk = 0.14
  const Ws = W + 0.5
  const Ls = len + ov + 0.05
  const tc = (len + ov - 0.05) / 2
  const slabs: THREE.Mesh[] = []
  for (const side of [1, -1]) {
    const s = V(0, -RH / len, (side * D) / 2 / len)
    const nrm = V(0, D / 2 / len, (side * RH) / len)
    const c = V(0, top + RH, 0).addScaledVector(s, tc).addScaledVector(nrm, thk / 2)
    const slab = rbox(Ws, thk, Ls, M.roof, c.x, c.y, c.z, g, 0.03)
    slab.rotation.x = side * th
    rbox(Ws + 0.02, thk + 0.05, 0.06, M.trim, 0, -0.01, (side * Ls) / 2, slab, 0.015)
    cyl(0.055, 0.055, Ws, M.alu, 0, -0.09, side * (Ls / 2 + 0.06), slab, 12).rotation.z = Math.PI / 2
    slabs.push(slab)
  }
  rbox(Ws + 0.04, 0.1, 0.26, M.roof, 0, top + RH + 0.1, 0, g, 0.03)
  const chz = pvSide ? 0.65 : -0.65 // the chimney stands on the slope without panels
  rbox(0.42, 1.1, 0.42, M.wall, 1.15, top + RH - 0.15, chz, g, 0.03)
  rbox(0.52, 0.08, 0.52, M.roof, 1.15, top + RH + 0.44, chz, g, 0.02)
  if (pv) for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) pvModule(0.78, 1.0, slabs[pvSide], -1.64 + c * 0.82, thk / 2 + 0.07, -0.55 + r * 1.04)
  windowUnit(0.9, 0.95, g, -1.15, B + 1.35, D / 2)
  windowUnit(0.9, 0.95, g, 1.2, B + 1.35, D / 2)
  windowUnit(0.5, 0.5, g, W / 2, top + 0.5, 0, Math.PI / 2, false)
  // a house seen from behind (the array is there) needs windows on that wall too
  if (pvSide) for (const x of [-1.05, 1.05]) windowUnit(0.9, 0.95, g, x, B + 1.35, -D / 2, Math.PI)
  rbox(0.78, 1.62, 0.1, M.frame, 0, B + 0.82, D / 2 + 0.02, g, 0.02)
  rbox(0.66, 1.52, 0.06, M.door, 0, B + 0.78, D / 2 + 0.06, g, 0.015)
  rbox(1.1, 0.06, 0.55, M.frame, 0, B + 1.86, D / 2 + 0.26, g, 0.02)
  rbox(1.0, 0.12, 0.5, M.plinth, 0, 0.06, D / 2 + 0.32, g, 0.02)
  windowUnit(0.9, 0.95, g, W / 2, B + 1.35, -0.55, Math.PI / 2)
  windowUnit(0.9, 0.95, g, -W / 2, B + 1.35, 0.2, -Math.PI / 2)
  const ax = W / 2 + 0.95
  if (annex) {
    rbox(1.9, 2.05, 2.7, M.wood, ax, B + 1.02, 0.25, g, 0.02)
    rbox(2.06, 0.14, 2.86, M.roof, ax, B + 2.1, 0.25, g, 0.03)
    windowUnit(1.1, 1.55, g, ax - 0.27, B + 0.95, 1.6, 0)
  }
  const sideX = annex ? W / 2 + 1.9 : W / 2
  if (battery) {
    const bx = annex ? ax + 0.62 : W / 2 + 0.11
    const bz = annex ? 1.71 : 0.55
    const bt = new THREE.Group()
    bt.position.set(bx, 0, bz)
    bt.rotation.y = annex ? 0 : Math.PI / 2
    g.add(bt)
    rbox(0.5, 1.1, 0.2, M.white, 0, 0.78, 0, bt, 0.05)
    rbox(0.05, 0.5, 0.03, LIVE.batLed, 0, 0.88, 0.105, bt, 0.01)
  }
  if (heatPump) {
    const hp = new THREE.Group()
    hp.position.set(-1.55, 0, D / 2 + 0.62)
    g.add(hp)
    rbox(1.0, 0.72, 0.4, M.white, 0, 0.46, 0, hp, 0.05)
    cyl(0.25, 0.25, 0.04, M.grill, -0.18, 0.46, 0.2, hp, 32).rotation.x = Math.PI / 2
    mesh(new THREE.TorusGeometry(0.25, 0.018, 8, 32), M.alu, -0.18, 0.46, 0.225, hp).castShadow = false
    for (let k = 0; k < 4; k++) rbox(0.5, 0.012, 0.012, M.alu, -0.18, 0.46, 0.23, hp, 0).rotation.z = (k * Math.PI) / 4
    for (const fx of [-0.4, 0.4]) rbox(0.08, 0.1, 0.36, M.darkMetal, fx, 0.05, 0, hp, 0.01)
  }
  if (ev && carport) {
    const cx = sideX + 1.7
    const cg = new THREE.Group()
    cg.position.set(cx, 0, 0.25)
    g.add(cg)
    rbox(2.9, 0.04, 3.7, std({ color: 0xd6d1c7, roughness: 0.95 }), 0, 0.02, 0, cg, 0.01)
    for (const sx of [-1.25, 1.25]) for (const sz of [-1.55, 1.55]) rbox(0.11, 2.25, 0.11, M.darkMetal, sx, 1.125, sz, cg, 0.02)
    for (const sx of [-1.25, 1.25]) rbox(0.12, 0.16, 3.4, M.darkMetal, sx, 2.25, 0, cg, 0.02)
    const roofp = rbox(2.85, 0.07, 3.55, M.darkMetal, 0, 2.36, 0, cg, 0.02)
    roofp.rotation.x = 0.06
    if (pv) for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) pvModule(1.28, 1.08, roofp, -0.66 + c * 1.32, 0.06, -1.13 + r * 1.13)
    rbox(0.12, 0.4, 0.3, M.white, sideX + 0.06, 1.05, 1.15, g, 0.04)
    rbox(0.02, 0.12, 0.12, LIVE.batLed, sideX + 0.125, 1.12, 1.15, g, 0.01)
    if (evHome) {
      const car = makeCar()
      car.position.set(0, 0, -0.05)
      cg.add(car)
      const cable = new THREE.CatmullRomCurve3([V(sideX + 0.13, 0.95, 1.15), V(sideX + 0.45, 0.22, 1.1), V(cx - 0.7, 0.3, 1.0), V(cx - 0.6, 0.62, 0.75)])
      mesh(new THREE.TubeGeometry(cable, 40, 0.03, 8), LIVE.cable, 0, 0, 0, g)
    }
  } else if (ev && evHome) {
    const car = makeCar()
    car.position.set(sideX + 1.0, 0, 0.6)
    car.scale.setScalar(0.95)
    g.add(car)
  }
  return g
}

/* ---------------- grid assets ---------------- */
export function transformer(parent: THREE.Object3D) {
  const t = new THREE.Group()
  parent.add(t)
  const tank = std({ color: 0x8c979f, roughness: 0.45, metalness: 0.45 })
  rbox(3.2, 0.2, 2.6, std({ color: 0xb9b5ac, roughness: 1 }), 0, 0.1, 0, t, 0.04)
  rbox(1.7, 1.35, 1.1, tank, 0, 0.88, 0, t, 0.05)
  for (const sz of [-1, 1]) for (let i = 0; i < 8; i++) rbox(0.05, 1.0, 0.32, tank, -0.7 + i * 0.2, 0.8, sz * 0.72, t, 0.01)
  cyl(0.17, 0.17, 1.2, tank, 0, 1.85, -0.25, t, 18).rotation.z = Math.PI / 2
  for (let i = -1; i <= 1; i++) for (let k = 0; k < 4; k++) cyl(0.09 - k * 0.005, 0.09, 0.08, M.insul, i * 0.48, 1.62 + k * 0.11, 0.2, t, 14)
  for (let i = 0; i < 4; i++) cyl(0.04, 0.05, 0.32, M.white, -0.45 + i * 0.3, 1.7, -0.42, t, 10)
  for (let i = 0; i <= 10; i++) {
    const a = i / 10
    rbox(0.05, 0.9, 0.05, M.metal, -1.55 + a * 3.1, 0.55, 1.25, t, 0.01)
    rbox(0.05, 0.9, 0.05, M.metal, -1.55 + a * 3.1, 0.55, -1.25, t, 0.01)
  }
  for (const z of [-1.25, 1.25]) for (const y of [0.35, 0.95]) rbox(3.1, 0.03, 0.03, M.metal, 0, y, z, t, 0)
  for (const x of [-1.55, 1.55]) for (const y of [0.35, 0.95]) rbox(0.03, 0.03, 2.5, M.metal, x, y, 0, t, 0)
  return t
}
export function turbine(parent: THREE.Object3D) {
  const t = new THREE.Group()
  parent.add(t)
  rbox(1.4, 0.2, 1.4, std({ color: 0xb9b5ac, roughness: 1 }), 0, 0.1, 0, t, 0.05)
  cyl(0.13, 0.28, 7.4, M.white, 0, 3.8, 0, t, 28)
  const head = new THREE.Group()
  head.position.y = 7.55
  head.rotation.y = 0.35
  t.add(head)
  rbox(0.46, 0.44, 1.15, M.white, 0, 0, -0.2, head, 0.18)
  const rotor = new THREE.Group()
  rotor.position.z = 0.45
  head.add(rotor)
  mesh(new THREE.ConeGeometry(0.2, 0.42, 20), M.white, 0, 0, 0.14, rotor).rotation.x = Math.PI / 2
  const bs = new THREE.Shape()
  bs.moveTo(-0.1, 0)
  bs.quadraticCurveTo(-0.17, 0.5, -0.07, 3.3)
  bs.lineTo(0.02, 3.4)
  bs.quadraticCurveTo(0.16, 0.7, 0.1, 0)
  bs.closePath()
  const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 })
  for (let k = 0; k < 3; k++) {
    const p = new THREE.Group()
    p.rotation.z = (k * 2 * Math.PI) / 3 + 0.4
    rotor.add(p)
    mesh(bg, M.white, 0, 0.12, 0, p).rotation.y = 0.25
  }
  return { group: t, rotor }
}
export function solarFarm(parent: THREE.Object3D) {
  const f = new THREE.Group()
  parent.add(f)
  rbox(8.6, 0.1, 6.2, std({ color: 0x3a4148, roughness: 1 }), 0, 0.05, 0, f, 0.05)
  for (let r = 0; r < 4; r++) {
    const z = -2.1 + r * 1.45
    rbox(7.6, 0.06, 0.06, M.metal, 0, 0.55, z, f, 0.01)
    for (let c = 0; c < 7; c++) {
      const x = -3.3 + c * 1.1
      rbox(0.06, 0.6, 0.06, M.metal, x, 0.3, z + 0.18, f, 0.01)
      rbox(0.06, 0.4, 0.06, M.metal, x, 0.2, z - 0.2, f, 0.01)
      pvModule(1.04, 0.95, f, x, 0.62, z).rotation.x = 0.42
    }
  }
  return f
}
export function container(parent: THREE.Object3D) {
  const b = new THREE.Group()
  parent.add(b)
  const shell = std({ color: 0xe4e8eb, roughness: 0.55, metalness: 0.1 })
  rbox(3.6, 0.16, 1.7, std({ color: 0xb9b5ac, roughness: 1 }), 0, 0.08, 0, b, 0.04)
  rbox(3.0, 1.35, 1.25, shell, 0, 0.84, 0, b, 0.04)
  for (const sz of [-1, 1]) for (let i = 0; i < 13; i++) rbox(0.05, 1.2, 0.03, shell, -1.32 + i * 0.22, 0.84, sz * 0.635, b, 0.01)
  const band = rbox(3.02, 0.1, 1.27, glow(0x34d399, 2.4), 0, 1.3, 0, b, 0.02)
  rbox(0.22, 0.7, 0.9, M.white, 1.62, 0.7, 0, b, 0.04)
  cyl(0.2, 0.2, 0.03, M.grill, 1.735, 0.75, 0, b, 24).rotation.z = Math.PI / 2
  return { group: b, band }
}
export function pylon(parent: THREE.Object3D, h = 8) {
  const p = new THREE.Group()
  parent.add(p)
  const legs = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
  const at = (k: number, y: number) => {
    const s = 0.75 - 0.55 * (y / h)
    return V(legs[k][0] * s, y, legs[k][1] * s)
  }
  for (let k = 0; k < 4; k++) beam(at(k, 0), at(k, h), 0.045, M.metal, p)
  for (let y = 0; y < h - 0.5; y += 1.3)
    for (let k = 0; k < 4; k++) {
      beam(at(k, y), at((k + 1) % 4, y + 1.3), 0.022, M.metal, p)
      beam(at((k + 1) % 4, y), at(k, y + 1.3), 0.022, M.metal, p)
    }
  for (const y of [h - 1.6, h - 0.3]) {
    rbox(2.8, 0.08, 0.08, M.metal, 0, y, 0, p, 0.01)
    for (const x of [-1.3, 1.3]) for (let k = 0; k < 4; k++) cyl(0.07, 0.07, 0.05, M.white, x, y - 0.15 - k * 0.08, 0, p, 10)
  }
  return p
}
export function lamp(parent: THREE.Object3D, x: number, z: number) {
  cyl(0.035, 0.05, 1.6, M.darkMetal, x, 0.8, z, parent, 8)
  rbox(0.32, 0.05, 0.1, M.darkMetal, x + 0.12, 1.6, z, parent, 0.02)
  rbox(0.16, 0.03, 0.08, LIVE.lamp, x + 0.2, 1.57, z, parent, 0.01)
}

/** Sun direction (scene: +z = south, +x = east) from azimuth/elevation in degrees. */
export function sunDir(azDeg: number, elDeg: number) {
  const a = (azDeg * Math.PI) / 180
  const e = (Math.max(elDeg, 4) * Math.PI) / 180
  return V(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a))
}

export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh
    if (m.geometry) m.geometry.dispose()
  })
}
