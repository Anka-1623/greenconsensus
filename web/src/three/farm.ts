// Draws the tractors and the fields they turn (see ./farmSim.ts for the schedule). Decoration only.
import * as THREE from 'three'
import { NIGHT } from './cityModels'
import { fieldAt, ROW, tractorAt } from './farmSim'
import type { Tractor } from './farmSim'
import { canvasTex, cyl, M, mesh, rbox } from './models'
import { bake } from './surroundings'

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const PAINT = [0xc23b2b, 0x2e8b3d, 0x2a6fc4, 0xe08a1e]
const PUFFS = 8

/** Furrows that run along the strip (the texture's u direction), so stretching a strip does not distort them. */
function soil(base: string, line: string, ridge: string) {
  const t = canvasTex(64, 64, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 64, 64)
    for (let y = 2; y < 64; y += 16) {
      g.fillStyle = line
      g.fillRect(0, y, 64, 6)
      g.fillStyle = ridge
      g.fillRect(0, y + 8, 64, 3)
    }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

interface Rig {
  obj: THREE.Group
  wheels: { w: THREE.Group; r: number }[]
  dust: THREE.InstancedMesh
  puffs: { x: number; z: number; age: number }[]
  next: number
  since: number
  yaw: number
  x: number
  z: number
}

/** A tractor with its plough, nose towards +x. */
function tractor(colour: number) {
  const g = new THREE.Group()
  const body = new THREE.Group()
  g.add(body)
  const paint = std({ color: colour, roughness: 0.4, metalness: 0.3 })
  const glass = std({ color: 0x6f93a8, roughness: 0.15, metalness: 0.6 })
  const beamM = M.darkMetal
  const lampM = std({ color: 0xfff4d0, emissive: 0xffeab0, emissiveIntensity: 0, roughness: 0.3 })
  NIGHT.push({ m: lampM, k: 2.4 })
  rbox(1.5, 0.22, 0.5, beamM, 0.05, 0.52, 0, body, 0.05)
  rbox(0.82, 0.42, 0.56, paint, 0.52, 0.82, 0, body, 0.12) // bonnet
  rbox(0.05, 0.26, 0.4, beamM, 0.94, 0.8, 0, body, 0.02) // grille
  for (const z of [-0.17, 0.17]) rbox(0.04, 0.09, 0.09, lampM, 0.965, 0.9, z, body, 0.01)
  rbox(0.66, 0.6, 0.64, glass, -0.28, 1.14, 0, body, 0.08) // cab
  rbox(0.78, 0.09, 0.76, paint, -0.28, 1.5, 0, body, 0.04)
  for (const x of [-0.6, 0.04]) for (const z of [-0.31, 0.31]) rbox(0.05, 0.66, 0.05, paint, x, 1.13, z, body, 0)
  cyl(0.05, 0.05, 0.62, beamM, 0.38, 1.3, 0.18, body, 8) // exhaust
  mesh(new THREE.SphereGeometry(0.07, 8, 6), std({ color: 0xffb020, emissive: 0xff9000, emissiveIntensity: 0.7 }), -0.28, 1.6, 0, body)
  for (const z of [-0.5, 0.5]) rbox(0.62, 0.07, 0.24, paint, -0.42, 0.98, z, body, 0.03) // mudguards
  // plough behind: a frame with four mouldboards
  rbox(0.7, 0.07, 0.07, beamM, -1.0, 0.45, 0, body, 0)
  rbox(0.07, 0.07, 1.15, paint, -1.35, 0.45, 0, body, 0)
  for (let i = 0; i < 4; i++) {
    const z = -0.48 + i * 0.32
    rbox(0.05, 0.34, 0.05, beamM, -1.35, 0.28, z, body, 0)
    rbox(0.34, 0.2, 0.05, M.metal, -1.44, 0.14, z, body, 0.01).rotation.y = 0.5
  }
  body.traverse((o) => (o.castShadow = false))
  bake(body)

  const wheels: Rig['wheels'] = []
  const hub = std({ color: 0xd9d4c7, roughness: 0.6 })
  for (const [x, r, width, z] of [[-0.45, 0.46, 0.24, 0.5], [0.66, 0.27, 0.16, 0.4]] as const)
    for (const side of [-1, 1]) {
      const w = new THREE.Group()
      w.position.set(x, r, side * z)
      g.add(w)
      cyl(r, r, width, M.tire, 0, 0, 0, w, 16).rotation.x = Math.PI / 2
      cyl(r * 0.5, r * 0.5, width + 0.03, hub, 0, 0, 0, w, 8).rotation.x = Math.PI / 2
      rbox(r * 0.7, 0.07, width + 0.06, paint, 0, 0, 0, w, 0) // a spoke, so the turning shows
      w.traverse((o) => (o.castShadow = false))
      bake(w)
      wheels.push({ w, r })
    }
  g.scale.setScalar(1.15)
  return { obj: g, wheels }
}

export class Farm {
  private rigs: Rig[]
  private fields: { strips: THREE.InstancedMesh; mat: THREE.MeshStandardMaterial; done: number }[][]
  private plan: Tractor[]
  /** simulated hours since day 0: `at` is what the engine last said, `now` runs smoothly between its messages */
  private at = -1
  private now = -1
  private rate = 0
  private m4 = new THREE.Matrix4()

  constructor(scene: THREE.Scene, plan: Tractor[]) {
    this.plan = plan
    const stubble = soil('#b49a5c', '#a28a4e', '#c2aa6c')
    const turned = soil('#5a3f2a', '#42301f', '#74533a')
    const baseM = std({ map: stubble, roughness: 1 })
    const dustGeo = new THREE.IcosahedronGeometry(0.34, 1)
    const dustM = std({ color: 0xb59b78, roughness: 1, transparent: true, opacity: 0.4, depthWrite: false })

    this.fields = plan.map((t) =>
      t.fields.map((f) => {
        const { x0, x1, z0, z1 } = f.rect
        const base = new THREE.PlaneGeometry(x1 - x0, z1 - z0)
        base.rotateX(-Math.PI / 2)
        const uv = base.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * ((z1 - z0) / ROW))
        mesh(base, baseM, (x0 + x1) / 2, -0.03, (z0 + z1) / 2, scene).castShadow = false
        const strip = new THREE.PlaneGeometry(1, ROW)
        strip.rotateX(-Math.PI / 2)
        const mat = std({ map: turned, roughness: 1, transparent: true, depthWrite: false })
        const strips = new THREE.InstancedMesh(strip, mat, f.strips.length)
        strips.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        strips.frustumCulled = false
        strips.receiveShadow = true
        strips.visible = false
        scene.add(strips)
        return { strips, mat, done: -1 }
      }),
    )
    this.rigs = plan.map((t) => {
      const { obj, wheels } = tractor(PAINT[t.village % PAINT.length])
      obj.position.set(t.park.x, 0, t.park.z)
      scene.add(obj)
      const dust = new THREE.InstancedMesh(dustGeo, dustM, PUFFS)
      dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      dust.frustumCulled = false
      scene.add(dust)
      return { obj, wheels, dust, puffs: Array.from({ length: PUFFS }, () => ({ x: 0, z: 0, age: 9 })), next: 0, since: 0, yaw: 0, x: t.park.x, z: t.park.z }
    })
  }

  /** What the engine says the time is. `speed` is simulated seconds per real second. */
  sync(day: number, h: number, speed: number, paused: boolean) {
    this.at = day * 24 + h
    this.rate = paused ? 0 : speed / 3600
    // far off (first message, restart, a long stall): jump instead of racing there
    if (this.now < 0 || Math.abs(this.now - this.at) > Math.max(0.2, this.rate * 2)) this.now = this.at
  }

  update(dt: number) {
    if (this.now < 0) return
    // run ahead on our own, drift back towards the engine, never run away from it
    this.now += dt * this.rate + (this.at - this.now) * Math.min(1, dt * 0.8)
    this.now = Math.min(this.now, this.at + this.rate * 1.5)
    const day = Math.floor(this.now / 24)
    const h = this.now - day * 24

    this.plan.forEach((t, i) => {
      const s = tractorAt(t, i, day, h)
      const rig = this.rigs[i]
      const moved = Math.hypot(s.x - rig.x, s.z - rig.z)
      rig.x = s.x
      rig.z = s.z
      rig.obj.position.set(s.x, 0, s.z)
      let d = -s.yaw - rig.yaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      rig.yaw += moved > 3 ? d : d * Math.min(1, dt * 10)
      rig.obj.rotation.y = rig.yaw
      if (moved < 3) for (const w of rig.wheels) w.w.rotation.z -= moved / (w.r * 1.15)

      // dust behind the plough while it works
      rig.since += dt
      if (s.mode === 'plough' && moved > 0.001 && rig.since > 0.22) {
        rig.since = 0
        const p = rig.puffs[rig.next++ % PUFFS]
        p.x = s.x - Math.cos(s.yaw) * 1.9 + (Math.random() - 0.5) * 0.5
        p.z = s.z - Math.sin(s.yaw) * 1.9 + (Math.random() - 0.5) * 0.5
        p.age = 0
      }
      rig.puffs.forEach((p, k) => {
        if (this.rate > 0) p.age += dt
        const life = Math.min(1, p.age / 1.7)
        const size = life >= 1 ? 0.0001 : Math.sin(Math.PI * (0.15 + life * 0.85)) * (0.5 + life)
        this.m4.makeScale(size, size * 0.7, size).setPosition(p.x, 0.25 + life * 0.7, p.z)
        rig.dust.setMatrixAt(k, this.m4)
      })
      rig.dust.instanceMatrix.needsUpdate = true

      // turned soil
      t.fields.forEach((f, j) => {
        const view = this.fields[i][j]
        const st = fieldAt(t, i, j, day, h)
        view.strips.visible = st.alpha > 0.01 && st.done > 0
        if (!view.strips.visible) return
        view.mat.opacity = st.alpha
        if (Math.abs(st.done - view.done) < 0.02) return
        view.done = st.done
        f.strips.forEach((row, k) => {
          const full = Math.abs(row.to - row.from)
          const len = Math.max(0.0001, Math.min(full, st.done - row.start))
          const dir = Math.sign(row.to - row.from)
          this.m4.makeScale(len, 1, st.done > row.start ? 1 : 0.0001).setPosition(row.from + (dir * len) / 2, -0.02, row.z)
          view.strips.setMatrixAt(k, this.m4)
        })
        view.strips.instanceMatrix.needsUpdate = true
      })
    })
  }

  stats() {
    if (this.now < 0) return []
    const day = Math.floor(this.now / 24)
    const h = this.now - day * 24
    return this.plan.map((t, i) => {
      const s = tractorAt(t, i, day, h)
      return {
        village: t.village,
        mode: s.mode,
        x: +s.x.toFixed(2),
        z: +s.z.toFixed(2),
        field: s.field,
        rects: t.fields.map((f) => f.rect),
        turned: t.fields.map((_, j) => +(fieldAt(t, i, j, day, h).done / t.fields[j].plough.len).toFixed(2)),
      }
    })
  }
}
