// City building blocks (apartments, towers, mosque, gas plant, substation, mall, school, factories, beach).
// Ported from the approved mini-city mockup (web/mockups/city.ts) and parameterised for the live scene.
import * as THREE from 'three'
import { beam, blob, canvasTex, cyl, glow, M, makeCar, mesh, pvModule, rbox, transformer, tree, V } from './models'

export const FH = 0.72
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)

let seed = 11
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
export const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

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
/** Night lights: 8 x 16 bays with randomly lit windows (used as emissiveMap). */
function litTex(glass: boolean, p: number) {
  return canvasTex(256, 512, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 256, 512)
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 16; j++) {
        if (Math.random() > p) continue
        g.fillStyle = glass ? `rgba(255,236,200,${0.6 + Math.random() * 0.4})` : `rgba(255,${190 + Math.random() * 40},${110 + Math.random() * 50},1)`
        if (glass) g.fillRect(i * 32 + 2, j * 32 + 2, 28, 22)
        else g.fillRect(i * 32 + 7.5, j * 32 + 8.5, 17, 15)
      }
  })
}
const litApt = litTex(false, 0.42)
const litGlass = litTex(true, 0.35)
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

/** Materials whose emissive intensity follows day/night. */
export const NIGHT: { m: THREE.MeshStandardMaterial; k: number }[] = []
function facade(map: THREE.Texture, lit: THREE.Texture, u: number, v: number, o: THREE.MeshStandardMaterialParameters, k = 1, physical = false) {
  const p = { map: repeatTex(map, u, v), emissive: new THREE.Color(0xffc98a), emissiveMap: repeatTex(lit, u / 8, v / 16), emissiveIntensity: 0, ...o }
  const m = physical ? new THREE.MeshPhysicalMaterial(p) : std(p)
  NIGHT.push({ m, k })
  return m
}

const concrete = std({ color: 0xd9d6cf, roughness: 0.85 })
const railM = new THREE.MeshPhysicalMaterial({ color: 0x9fb7c7, roughness: 0.1, transparent: true, opacity: 0.55 })
export const markM = std({ color: 0x7a8592, roughness: 0.9 })

export function solarHeater(parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  rbox(0.9, 0.04, 0.6, M.cell, 0, 0.3, 0, g, 0.01).rotation.x = -0.6
  cyl(0.13, 0.13, 0.95, M.white, 0, 0.62, -0.32, g, 12).rotation.z = Math.PI / 2
  for (const sx of [-0.4, 0.4]) rbox(0.03, 0.5, 0.03, M.metal, sx, 0.25, -0.25, g, 0)
}

export interface AptOpts {
  color: number
  roof: string
  shops: boolean
  pv: boolean
  balcony?: boolean
}

export function apartment(parent: THREE.Object3D, w: number, d: number, floors: number, o: AptOpts) {
  const g = new THREE.Group()
  parent.add(g)
  const base = o.shops ? FH * 1.15 : 0
  const Hh = floors * FH
  const fm = (cols: number) => facade(aptTex, litApt, cols, floors, { color: o.color, roughness: 0.85 })
  const top = std({ color: 0x8d8a84, roughness: 0.95 })
  const fr = fm(Math.max(2, Math.round(w / 1.05)))
  const sd = fm(Math.max(2, Math.round(d / 1.05)))
  mesh(new THREE.BoxGeometry(w, Hh, d), [sd, sd, top, top, fr, fr], 0, base + Hh / 2, 0, g)
  if (o.shops) {
    const sm = std({ map: repeatTex(shopTex, Math.round(w / 1.6), 1), roughness: 0.5, emissive: 0xfff0d0, emissiveIntensity: 0 })
    const ss = std({ map: repeatTex(shopTex, Math.round(d / 1.6), 1), roughness: 0.5 })
    NIGHT.push({ m: sm, k: 0.35 })
    mesh(new THREE.BoxGeometry(w, base, d), [ss, ss, top, top, sm, sm], 0, base / 2, 0, g)
    const aw = [0xc4523a, 0x2f7fd8, 0x1f9d61, 0xe2a23a]
    for (let i = 0; i < Math.round(w / 1.6); i++) rbox(1.3, 0.05, 0.6, std({ color: pick(aw), roughness: 0.7 }), -w / 2 + 0.8 + i * 1.6, base - 0.12, d / 2 + 0.3, g, 0.01).rotation.x = 0.35
  }
  if (o.balcony !== false)
    for (let f = 1; f < floors; f++) {
      const y = base + f * FH
      rbox(w * 0.86, 0.06, 0.34, concrete, 0, y, d / 2 + 0.17, g, 0.01)
      mesh(new THREE.BoxGeometry(w * 0.86, 0.24, 0.02), railM, 0, y + 0.14, d / 2 + 0.33, g).castShadow = false
    }
  const roofY = base + Hh
  if (o.roof === 'hip') {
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
      for (let i = 0; i < n; i++) solarHeater(g, -w / 2 + 1 + i * 1.15, roofY, d / 4)
      cyl(0.3, 0.3, 0.6, M.white, w / 3, roofY + 0.3, -d / 4, g, 14)
    }
  }
  return g
}

export function tower(parent: THREE.Object3D, kind: string, floors: number, tint: number) {
  const g = new THREE.Group()
  parent.add(g)
  const gm = (u: number, v: number) => facade(glassTex, litGlass, u, v, { color: tint, roughness: 0.14, metalness: 0.45, clearcoat: 0.6, envMapIntensity: 1.3 } as THREE.MeshPhysicalMaterialParameters, 0.45, true)
  const topM = std({ color: 0x5a6570, roughness: 0.6 })
  const Hh = floors * FH
  rbox(8, 0.4, 8, concrete, 0, 0.2, 0, g, 0.1)
  if (kind === 'stepped') {
    const tiers: [number, number][] = [[7, 0.5], [5.6, 0.82], [4.2, 1]]
    let y0 = 0.4
    for (const [tw, frac] of tiers) {
      const th = Hh * frac - (y0 - 0.4)
      const m = gm(Math.round(tw / 1.1), Math.round(th / FH))
      mesh(new THREE.BoxGeometry(tw, th, tw), [m, m, topM, topM, m, m], 0, y0 + th / 2, 0, g)
      y0 += th
    }
    cyl(0.08, 0.08, 4, M.metal, 0, y0 + 2, 0, g, 8)
    mesh(new THREE.SphereGeometry(0.14, 10, 8), glow(0xff3b3b, 3), 0, y0 + 4, 0, g)
  } else if (kind === 'round') {
    const m = gm(Math.round((2 * Math.PI * 3) / 1.2), floors)
    mesh(new THREE.CylinderGeometry(3, 3, Hh, 36, 1, false), [m, topM, topM], 0, 0.4 + Hh / 2, 0, g)
    mesh(new THREE.CylinderGeometry(2.4, 3, 1.2, 36), topM, 0, 0.4 + Hh + 0.6, 0, g)
  } else if (kind === 'slab') {
    const m = gm(8, floors)
    const sm = gm(3, floors)
    mesh(new THREE.BoxGeometry(7.5, Hh, 3.6), [sm, sm, topM, topM, m, m], 0, 0.4 + Hh / 2, 0, g)
    for (let i = -3; i <= 3; i++) rbox(0.12, 2.2, 3.7, M.white, i * 1.05, 0.4 + Hh + 1.1, 0, g, 0.02)
  } else {
    const m = gm(6, floors)
    mesh(new THREE.BoxGeometry(5.5, Hh, 5.5), [m, m, topM, topM, m, m], 0, 0.4 + Hh / 2, 0, g)
    mesh(new THREE.ConeGeometry(3.9, 5, 4), new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.1, metalness: 0.7 }), 0, 0.4 + Hh + 2.5, 0, g).rotation.y = Math.PI / 4
    cyl(0.06, 0.06, 3, M.metal, 0, 0.4 + Hh + 6, 0, g, 8)
  }
  return g
}

export function mosque(parent: THREE.Object3D) {
  const g = new THREE.Group()
  parent.add(g)
  const stone = std({ color: 0xefe6d2, roughness: 0.8 })
  const lead = std({ color: 0x7f8b95, roughness: 0.45, metalness: 0.5 })
  rbox(12, 0.25, 13, std({ color: 0xcfc8b8, roughness: 1 }), 0, 0.12, 0.5, g, 0.05)
  rbox(6.4, 2.6, 6.4, stone, 0, 1.55, -1.5, g, 0.04)
  cyl(2.5, 2.5, 0.7, stone, 0, 3.2, -1.5, g, 32)
  mesh(new THREE.SphereGeometry(2.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), lead, 0, 3.5, -1.5, g)
  for (const [dx, dz] of [[3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]]) mesh(new THREE.SphereGeometry(1.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lead, dx, 2.85, -1.5 + dz, g).scale.set(1, 0.8, 1)
  for (const [dx, dz] of [[2.7, 1.7], [-2.7, 1.7], [2.7, -4.7], [-2.7, -4.7]]) mesh(new THREE.SphereGeometry(0.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lead, dx, 2.85, dz, g)
  mesh(new THREE.SphereGeometry(0.12, 10, 8), std({ color: 0xd9b24a, metalness: 0.9, roughness: 0.3 }), 0, 6.2, -1.5, g)
  rbox(6.4, 1.3, 0.5, stone, 0, 0.9, 4.6, g, 0.03)
  for (const sx of [-3.2, 3.2]) rbox(0.5, 1.3, 4.5, stone, sx, 0.9, 2.6, g, 0.03)
  for (let i = -2; i <= 2; i++) mesh(new THREE.SphereGeometry(0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lead, i * 1.3, 1.55, 4.6, g)
  const mlight = glow(0x7ee0a8, 0)
  NIGHT.push({ m: mlight as THREE.MeshStandardMaterial, k: 2.2 })
  for (const sx of [-3.6, 3.6]) {
    cyl(0.32, 0.36, 11, stone, sx, 5.6, 1.9, g, 16)
    for (const y of [7.4, 9.6]) {
      cyl(0.5, 0.42, 0.16, stone, sx, y, 1.9, g, 16)
      cyl(0.36, 0.36, 0.08, mlight, sx, y + 0.12, 1.9, g, 16)
    }
    mesh(new THREE.ConeGeometry(0.34, 1.8, 16), lead, sx, 12.0, 1.9, g)
  }
  tree(5.2, 4.5, 0.9, g)
  tree(-5.2, 4.5, 0.9, g)
  return g
}

function coolingTower(parent: THREE.Object3D, x: number, z: number, steamOut: THREE.Mesh[]) {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 24; i++) {
    const y = (i / 24) * 15
    pts.push(new THREE.Vector2(2.7 * Math.sqrt(1 + ((y - 10.5) / 6.2) ** 2), y))
  }
  mesh(new THREE.LatheGeometry(pts, 48), std({ color: 0xcfcac0, roughness: 0.9, side: THREE.DoubleSide }), x, 0, z, parent)
  const steam = std({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false })
  for (let i = 0; i < 7; i++) {
    const b = blob(1.6 + i * 0.35, steam, x + i * 0.6 + rnd() * 0.6, 15.8 + i * 1.0, z - i * 0.4, parent, 0.2)
    b.castShadow = false
    steamOut.push(b)
  }
}

/** Gas combined-cycle plant. Returns plume meshes so their size can follow the plant output. */
export function powerPlant(parent: THREE.Object3D) {
  const g = new THREE.Group()
  parent.add(g)
  const plumes: THREE.Mesh[] = []
  rbox(34, 0.3, 20, std({ color: 0x4a525b, roughness: 1 }), 0, 0.15, 0, g, 0.1)
  const cm = std({ map: repeatTex(corrTex, 10, 2), roughness: 0.6 })
  const cs = std({ map: repeatTex(corrTex, 4, 2), roughness: 0.6 })
  const roofM = std({ color: 0x6b7680, roughness: 0.6 })
  mesh(new THREE.BoxGeometry(14, 5.2, 6), [cs, cs, roofM, roofM, cm, cm], -4, 2.9, 4, g)
  rbox(14.4, 0.5, 2, roofM, -4, 5.7, 4, g, 0.05)
  rbox(12, 0.7, 0.2, glow(0xf5a524, 0.4), -4, 3.8, 7.05, g, 0.02)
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
    for (let i = 0; i < 5; i++) {
      const b = blob(0.9 + i * 0.35, smoke, 0.8 + i * 1.3, 24.6 + i * 0.6, -0.3 * i, st, 0.25)
      b.castShadow = false
      plumes.push(b)
    }
    beam(V(sx, 7.5, -4.6), V(sx, 7.5, -6.2), 0.6, M.metal, g)
  }
  coolingTower(g, 10, -4, plumes)
  coolingTower(g, 10, 5.5, plumes)
  for (let i = 0; i < 3; i++) cyl(0.7, 0.7, 4.5, std({ color: 0xe9e9e4, roughness: 0.5 }), -14, 0.9, -6 + i * 1.8, g, 20).rotation.z = Math.PI / 2
  beam(V(-14, 0.9, -1), V(-8, 0.9, 1), 0.2, std({ color: 0xe2a23a, roughness: 0.6 }), g)
  for (let i = 0; i < 3; i++) {
    const t = transformer(g)
    t.position.set(4 + i * 3.6, 0, 10.5)
    t.scale.setScalar(0.9)
  }
  for (let i = 0; i < 4; i++) {
    beam(V(2.2 + i * 3.6, 0, 13), V(2.2 + i * 3.6, 4, 13), 0.1, M.metal, g)
    beam(V(2.2 + i * 3.6, 4, 13), V(2.2 + (i + 1) * 3.6, 4, 13), 0.08, M.metal, g)
  }
  rbox(2, 0.6, 8, concrete, 16.5, 0.3, -7, g, 0.05)
  return { group: g, plumes }
}

export function substation(parent: THREE.Object3D) {
  const g = new THREE.Group()
  parent.add(g)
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

const CAR_COLS = [0xf6f6f4, 0xf6f6f4, 0x9aa2ab, 0x1c1f23, 0xc4523a, 0x2a74cf, 0x6b7a5a]
export function car(parent: THREE.Object3D, x: number, z: number, ry: number, s = 0.42) {
  const c = makeCar(new THREE.MeshPhysicalMaterial({ color: pick(CAR_COLS), roughness: 0.3, metalness: 0.45, clearcoat: 1 }))
  c.scale.setScalar(s)
  c.position.set(x, 0.08, z)
  c.rotation.y = ry
  parent.add(c)
  return c
}

export function mall(parent: THREE.Object3D) {
  const g = new THREE.Group()
  parent.add(g)
  rbox(15, 3.6, 9, std({ color: 0xe8e6e1, roughness: 0.7 }), 0, 1.8, 0, g, 0.08)
  const gl = new THREE.MeshPhysicalMaterial({ map: repeatTex(glassTex, 8, 2), roughness: 0.1, metalness: 0.4, emissive: 0xfff0d0, emissiveIntensity: 0 })
  NIGHT.push({ m: gl, k: 0.5 })
  mesh(new THREE.BoxGeometry(9, 2.6, 0.1), gl, 0, 1.5, 4.55, g)
  rbox(6, 0.7, 0.12, glow(0x3ddc97, 1.2), 0, 3.25, 4.6, g, 0.02)
  for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) pvModule(1.0, 1.0, g, -6.1 + i * 1.1, 3.7, -3.0 + j * 1.15).rotation.x = -0.2
  rbox(15, 0.06, 7, std({ color: 0x262d35, roughness: 1 }), 0, 0.04, 8.6, g, 0.02).castShadow = false
  for (let i = 0; i < 10; i++) rbox(0.06, 0.02, 2.2, markM, -6.75 + i * 1.5, 0.08, 7.4, g, 0)
  const canopy = rbox(9, 0.12, 2.6, M.darkMetal, 0, 2.3, 10.6, g, 0.03)
  for (let i = 0; i < 4; i++) pvModule(2.0, 2.2, canopy, -3.3 + i * 2.2, 0.1, 0)
  for (const sx of [-4.2, 4.2]) rbox(0.12, 2.3, 0.12, M.darkMetal, sx, 1.15, 10.6, g, 0.02)
  for (let i = 0; i < 6; i++) {
    rbox(0.3, 0.9, 0.22, M.white, -3.75 + i * 1.5, 0.45, 11.6, g, 0.04)
    rbox(0.2, 0.08, 0.04, glow(0x22c47a, 2.5), -3.75 + i * 1.5, 0.75, 11.72, g, 0.01)
  }
  for (let i = 0; i < 9; i++) if (rnd() > 0.3) car(g, -6 + i * 1.5, 7.4, 0)
  for (let i = 0; i < 4; i++) car(g, -3.75 + i * 1.5 * (i < 2 ? 1 : 2), 10.3, Math.PI)
  return g
}

export function school(parent: THREE.Object3D, w: number, d: number, floors: number, color: number) {
  const g = apartment(parent, w, d, floors, { color, roof: 'flat', shops: false, pv: true, balcony: false })
  rbox(12, 0.06, 7.5, std({ color: 0x3f7d4a, roughness: 1 }), 0, 0.04, 6.2, g, 0.03).castShadow = false
  const line = std({ color: 0xe9efe9, roughness: 1 })
  rbox(11, 0.02, 0.08, line, 0, 0.09, 2.7, g, 0)
  rbox(11, 0.02, 0.08, line, 0, 0.09, 9.7, g, 0)
  for (const x of [-5.5, 0, 5.5]) rbox(0.08, 0.02, 7, line, x, 0.09, 6.2, g, 0)
  mesh(new THREE.TorusGeometry(1.1, 0.04, 6, 32), line, 0, 0.09, 6.2, g).rotation.x = Math.PI / 2
  return g
}

export function park(parent: THREE.Object3D, w: number, d: number, n: number, water: THREE.Material) {
  const g = new THREE.Group()
  parent.add(g)
  rbox(w, 0.06, d, std({ color: 0x2b4a35, roughness: 1 }), 0, 0.04, 0, g, 0.05).castShadow = false
  rbox(w * 0.9, 0.03, 0.5, std({ color: 0x8f8775, roughness: 1 }), 0, 0.08, 0, g, 0).castShadow = false
  mesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.15, Math.min(w, d) * 0.15, 0.05, 32), water, w * 0.22, 0.09, -d * 0.18, g)
  for (let i = 0; i < n; i++) tree((rnd() - 0.5) * w * 0.9, (rnd() - 0.5) * d * 0.85, 0.7 + rnd() * 0.4, g, rnd() < 0.3 ? 1 : 0)
  return g
}

/* ---------------- factories (OSB) ---------------- */
function chimney(g: THREE.Object3D, x: number, z: number, h: number, smoke: THREE.Mesh[]) {
  cyl(0.45, 0.6, h, std({ color: 0xa79686, roughness: 0.8 }), x, h / 2, z, g, 16)
  cyl(0.48, 0.48, 0.5, std({ color: 0xc23b2b, roughness: 0.6 }), x, h - 0.6, z, g, 16)
  const sm = std({ color: 0xb5b9bd, roughness: 1, transparent: true, opacity: 0.4, depthWrite: false })
  for (let i = 0; i < 3; i++) {
    const b = blob(0.5 + i * 0.25, sm, x + i * 0.7, h + 0.6 + i * 0.4, z, g, 0.25)
    b.castShadow = false
    smoke.push(b)
  }
}

export function factory(parent: THREE.Object3D, kind: string, w: number, d: number, pv: boolean) {
  const g = new THREE.Group()
  parent.add(g)
  const smoke: THREE.Mesh[] = []
  const wallM = std({ map: repeatTex(corrTex, Math.round(w / 1.5), 1), roughness: 0.6 })
  const sideM = std({ map: repeatTex(corrTex, Math.round(d / 1.5), 1), roughness: 0.6 })
  const roofM = std({ color: 0x6f7a84, roughness: 0.6 })
  rbox(w + 4, 0.15, d + 5, std({ color: 0x3b434b, roughness: 1 }), 0, 0.08, 1, g, 0.05).castShadow = false
  const lit = std({ color: 0x3a4651, emissive: 0xffe2a8, emissiveIntensity: 0, roughness: 0.4 })
  NIGHT.push({ m: lit, k: 1.2 })
  if (kind === 'sawtooth') {
    const H = 3.2
    mesh(new THREE.BoxGeometry(w, H, d), [sideM, sideM, roofM, roofM, wallM, wallM], 0, H / 2, 0, g)
    const n = Math.floor(w / 2.4)
    for (let i = 0; i < n; i++) {
      const sh = new THREE.Shape()
      sh.moveTo(0, 0)
      sh.lineTo(2.4, 0)
      sh.lineTo(2.4, 1.3)
      sh.closePath()
      const tooth = mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }), roofM, -w / 2 + i * 2.4, H, -d / 2, g)
      tooth.castShadow = true
      mesh(new THREE.BoxGeometry(0.06, 1.2, d * 0.96), lit, -w / 2 + i * 2.4 + 2.37, H + 0.62, 0, g)
    }
    chimney(g, w / 2 - 1.2, -d / 2 - 1.2, 9, smoke)
  } else if (kind === 'silo') {
    const H = 4.2
    mesh(new THREE.BoxGeometry(w * 0.7, H, d), [sideM, sideM, roofM, roofM, wallM, wallM], -w * 0.15, H / 2, 0, g)
    rbox(w * 0.6, 0.12, 0.25, lit, -w * 0.15, H * 0.6, d / 2 + 0.05, g, 0.02)
    for (let i = 0; i < 4; i++) {
      const x = w * 0.27 + (i % 2) * 1.9
      const z = -1.6 + Math.floor(i / 2) * 3.0
      cyl(0.85, 0.85, 7, std({ color: 0xe6e6e1, roughness: 0.45, metalness: 0.3 }), x, 3.5, z, g, 24)
      mesh(new THREE.ConeGeometry(0.85, 0.8, 24), std({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.4 }), x, 7.4, z, g)
    }
    beam(V(w * 0.27, 7.6, -1.6), V(-w * 0.15, H + 0.2, -1.6), 0.15, M.metal, g)
    chimney(g, -w / 2 + 1, -d / 2 + 1, 7, smoke)
  } else if (kind === 'warehouse') {
    const H = 3.8
    mesh(new THREE.BoxGeometry(w, H, d), [sideM, sideM, roofM, roofM, wallM, wallM], 0, H / 2, 0, g)
    for (let i = 0; i < 5; i++) {
      rbox(1.6, 2.0, 0.08, std({ color: 0x4b525a, roughness: 0.5 }), -w / 2 + 2 + i * 3, 1.0, d / 2 + 0.04, g, 0.02)
      rbox(1.9, 0.08, 0.9, M.darkMetal, -w / 2 + 2 + i * 3, 2.3, d / 2 + 0.45, g, 0.02)
    }
    if (pv) for (let i = 0; i < Math.floor(w / 1.1) - 1; i++) for (let j = 0; j < Math.floor(d / 1.15) - 1; j++) pvModule(1.0, 1.0, g, -w / 2 + 1 + i * 1.1, H + 0.12, -d / 2 + 1 + j * 1.15).rotation.x = -0.18
    for (let i = 0; i < 3; i++) truck(g, -w / 2 + 2 + i * 6, d / 2 + 3.2)
  } else {
    const H = 5
    mesh(new THREE.BoxGeometry(w, H, d), [sideM, sideM, roofM, roofM, wallM, wallM], 0, H / 2, 0, g)
    rbox(w * 0.8, 0.5, 0.15, lit, 0, H * 0.7, d / 2 + 0.05, g, 0.02)
    // gantry crane
    for (const sx of [-w / 2 - 1, w / 2 + 1]) beam(V(sx, 0, d / 2 + 3), V(sx, 4, d / 2 + 3), 0.15, std({ color: 0xe2a23a, roughness: 0.5 }), g)
    beam(V(-w / 2 - 1, 4, d / 2 + 3), V(w / 2 + 1, 4, d / 2 + 3), 0.18, std({ color: 0xe2a23a, roughness: 0.5 }), g)
    for (let i = 0; i < 4; i++) rbox(1.2, 0.5, 0.8, std({ color: 0x7d858c, roughness: 0.5, metalness: 0.6 }), -w / 3 + i * 2.2, 0.25, d / 2 + 2.6, g, 0.03)
    chimney(g, -w / 2 + 1.5, -d / 2 - 1, 12, smoke)
    chimney(g, -w / 2 + 3.5, -d / 2 - 1, 10, smoke)
  }
  return { group: g, smoke }
}

function truck(parent: THREE.Object3D, x: number, z: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  parent.add(g)
  rbox(0.9, 0.9, 1.0, std({ color: pick([0xe8e6e1, 0xc4523a, 0x2a74cf]), roughness: 0.4 }), 0, 0.65, -1.9, g, 0.08)
  rbox(1.0, 1.25, 3.2, std({ color: 0xf1efe9, roughness: 0.6 }), 0, 0.85, 0.3, g, 0.05)
  for (const sz of [-1.9, -0.4, 1.2]) for (const sx of [-0.45, 0.45]) cyl(0.2, 0.2, 0.14, M.tire, sx, 0.2, sz, g, 12).rotation.z = Math.PI / 2
}

/* ---------------- beach ---------------- */
export function lounger(parent: THREE.Object3D, x: number, z: number, ry: number, color: number) {
  const g = new THREE.Group()
  g.position.set(x, 0.08, z)
  g.rotation.y = ry
  parent.add(g)
  const m = std({ color, roughness: 0.7 })
  rbox(0.5, 0.06, 1.0, m, 0, 0.18, 0.1, g, 0.02)
  rbox(0.5, 0.06, 0.5, m, 0, 0.36, -0.52, g, 0.02).rotation.x = 0.8
  for (const sx of [-0.22, 0.22]) for (const sz of [-0.3, 0.5]) rbox(0.04, 0.18, 0.04, M.white, sx, 0.09, sz, g, 0)
}
export function umbrella(parent: THREE.Object3D, x: number, z: number, color: number) {
  cyl(0.03, 0.03, 1.7, M.white, x, 0.9, z, parent, 6)
  mesh(new THREE.ConeGeometry(0.95, 0.4, 10), std({ color, roughness: 0.7, side: THREE.DoubleSide }), x, 1.8, z, parent)
}
export function lifeguard(parent: THREE.Object3D, x: number, z: number) {
  for (const sx of [-0.4, 0.4]) for (const sz of [-0.4, 0.4]) rbox(0.07, 1.6, 0.07, std({ color: 0xf1efe9 }), x + sx, 0.8, z + sz, parent, 0)
  rbox(1.0, 0.7, 1.0, std({ color: 0xc23b2b, roughness: 0.6 }), x, 1.95, z, parent, 0.05)
  rbox(1.2, 0.08, 1.2, M.white, x, 2.35, z, parent, 0.02)
}
