// Draws drifting clouds and their soft shadows (see ./skyModel.ts for what follows the engine's weather).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { canvasTex } from './models'
import { CLOUD_COUNT, cloudOpacity, cloudShown, cloudSpots, driftSpeed, skyLight, wrapX } from './skyModel'

/** A flat-bottomed heap of low-poly puffs, about 14 units across. */
function cloudGeometry() {
  const puffs: [number, number, number, number][] = [
    [0, 0.6, 0, 3.4],
    [-3.6, 0, 0.6, 2.5],
    [3.4, 0.1, -0.5, 2.8],
    [1.2, 0.2, 2.1, 2.2],
    [-1.4, 0.3, -2.0, 2.4],
    [5.9, -0.4, 0.4, 1.6],
    [-6.0, -0.5, -0.3, 1.5],
  ]
  const parts = puffs.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1)
    g.scale(1, 0.62, 1)
    g.translate(x, y, z)
    return g
  })
  const out = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  return out
}

export class Clouds {
  /** everything in here is left out of ambient occlusion by the scene: it is see-through */
  readonly group = new THREE.Group()
  private spots = cloudSpots()
  private body: THREE.InstancedMesh
  private front: THREE.InstancedMesh
  private shade: THREE.InstancedMesh
  private mat: THREE.MeshStandardMaterial
  private shadeMat: THREE.MeshBasicMaterial
  private textures: THREE.Texture[] = []
  private target = 0
  private now = -1
  private wind = 0
  private speed = 1
  private day = 1
  /** where the sun is, to lay the shadows on the ground */
  private sun = new THREE.Vector3(0.3, 0.8, 0.4)
  private drift = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private p = new THREE.Vector3()
  private s = new THREE.Vector3()

  constructor(scene: THREE.Scene) {
    const geo = cloudGeometry()
    // Depth first, colour second: each cloud shows as one translucent shape, not as overlapping balls.
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false })
    depth.transparent = true
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, depthWrite: false, emissive: 0xbfd0dd, emissiveIntensity: 0.18 })
    this.body = new THREE.InstancedMesh(geo, depth, CLOUD_COUNT)
    this.front = new THREE.InstancedMesh(geo, this.mat, CLOUD_COUNT)
    this.body.renderOrder = 20
    this.front.renderOrder = 21

    const blot = canvasTex(128, 128, (g) => {
      // grey levels, not transparency: an alpha map reads the colour channel
      const f = g.createRadialGradient(64, 64, 8, 64, 64, 64)
      f.addColorStop(0, '#ffffff')
      f.addColorStop(0.55, '#bbbbbb')
      f.addColorStop(1, '#000000')
      g.fillStyle = f
      g.fillRect(0, 0, 128, 128)
    })
    blot.colorSpace = THREE.NoColorSpace
    this.textures.push(blot)
    const flat = new THREE.PlaneGeometry(19, 13)
    flat.rotateX(-Math.PI / 2)
    this.shadeMat = new THREE.MeshBasicMaterial({ color: 0x06121c, alphaMap: blot, transparent: true, depthWrite: false, fog: false })
    this.shade = new THREE.InstancedMesh(flat, this.shadeMat, CLOUD_COUNT)
    this.shade.renderOrder = 5

    for (const m of [this.body, this.front, this.shade]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      // clicks and double clicks go through to the city underneath
      m.raycast = () => {}
      this.group.add(m)
    }
    this.group.visible = false
    scene.add(this.group)
  }

  /** `speed` is the pace of the moving scenery (0 when the simulation is paused), `day` 0 = night, 1 = day. */
  set(cloud: number, windMs: number, speed: number, day: number, sun: THREE.Vector3) {
    this.target = cloud
    this.wind = windMs
    this.speed = speed
    this.day = day
    this.sun.copy(sun)
    if (this.now < 0) this.now = cloud
  }

  update(dt: number, zoom: number) {
    if (this.now < 0) return
    this.now += (this.target - this.now) * Math.min(1, dt * 0.7)
    this.drift += driftSpeed(this.wind, this.speed) * dt
    const opacity = cloudOpacity(zoom)
    this.mat.opacity = opacity
    this.body.visible = this.front.visible = opacity > 0.02
    this.mat.color.setHex(0x55616f).lerp(WHITE, this.day).lerp(OVERCAST, skyLight(this.now).grey * 0.55 * this.day)
    this.mat.emissiveIntensity = 0.04 + 0.14 * this.day
    // shadows are sharp only while there is direct sun to cast them
    this.shadeMat.opacity = 0.34 * this.day * Math.min(1, skyLight(this.now).sun * 1.4)

    const down = Math.max(0.35, this.sun.y)
    let any = false
    this.spots.forEach((c, i) => {
      const k = cloudShown(this.now, c.from)
      if (k > 0.01) any = true
      const size = Math.max(0.0001, c.size * k)
      const x = wrapX(c.x + this.drift)
      this.q.setFromAxisAngle(UP, c.yaw * 0.15)
      this.m4.compose(this.p.set(x, c.y, c.z), this.q, this.s.setScalar(size))
      this.body.setMatrixAt(i, this.m4)
      this.front.setMatrixAt(i, this.m4)
      this.m4.compose(this.p.set(x - (this.sun.x / down) * c.y, 0.34, c.z - (this.sun.z / down) * c.y), this.q, this.s.setScalar(size))
      this.shade.setMatrixAt(i, this.m4)
    })
    this.group.visible = any
    for (const m of [this.body, this.front, this.shade]) m.instanceMatrix.needsUpdate = true
  }

  stats() {
    return { cloud: +this.now.toFixed(3), shown: this.spots.filter((c) => cloudShown(this.now, c.from) > 0.5).length, drift: +this.drift.toFixed(2), opacity: +this.mat.opacity.toFixed(2) }
  }

  dispose() {
    this.textures.forEach((t) => t.dispose())
    for (const m of [this.body, this.front, this.shade]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const WHITE = new THREE.Color(0xf4f8fb)
const OVERCAST = new THREE.Color(0x93a0ad)
