// Draws the city's road traffic (see ./trafficSim.ts for the logic): moving cars, traffic lights with their poles,
// and stop lines. The cars come from the same car model as the rest of the city, built once and cloned.

import * as THREE from 'three'
import { LOW_POWER } from '../mobile'
import { ROADS, ROUNDS } from './cityRoads'
import { makeCar, rbox } from './models'
import { TrafficSim, type Light, type Node, type StepOptions } from './trafficSim'

const CAR_COLORS = [0xf6f6f4, 0xf6f6f4, 0x9aa2ab, 0x1c1f23, 0xc4523a, 0x2a74cf, 0x6b7a5a]
const CAR_SCALE = 0.5
const ROAD_TOP = 0.09 // top of the asphalt

interface Lamps {
  r: THREE.MeshStandardMaterial
  y: THREE.MeshStandardMaterial
  g: THREE.MeshStandardMaterial
}

const lamp = (color: number) => new THREE.MeshStandardMaterial({ color: 0x1b1f24, emissive: color, emissiveIntensity: 0.05, roughness: 0.4 })

export class Traffic {
  readonly sim: TrafficSim
  private group = new THREE.Group()
  private cars: { obj: THREE.Group; body: THREE.Mesh[]; color: number; yaw: number; shown: boolean }[] = []
  private lamps = new Map<string, Lamps>()
  private disposables: { dispose(): void }[] = []

  constructor(scene: THREE.Scene) {
    // the roads run well past the city, so some cars are always out there: the cap allows for that
    this.sim = new TrafficSim(ROADS, ROUNDS, LOW_POWER ? 28 : 56)
    scene.add(this.group)
    this.buildCars()
    this.buildSignals()
  }

  private buildCars() {
    const paintTpl = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.45, clearcoat: 1 })
    const template = makeCar(paintTpl)
    // simpler wheels: the tyre only (rim and hub are invisible at this size)
    template.traverse((o) => {
      if (o instanceof THREE.Group && o !== template && o.children.length === 3) o.children.slice(1).forEach((c) => o.remove(c))
    })
    const paints = CAR_COLORS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, metalness: 0.45, clearcoat: 1 }))
    this.disposables.push(paintTpl, ...paints)
    for (let i = 0; i < this.sim.max; i++) {
      const obj = template.clone(true) as THREE.Group
      const body: THREE.Mesh[] = []
      obj.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.castShadow = false // the shadow map is only refreshed when the sun moves; a moving shadow would stay behind
        if (o.material === paintTpl) body.push(o)
      })
      obj.scale.setScalar(CAR_SCALE)
      obj.visible = false
      this.group.add(obj)
      this.cars.push({ obj, body, color: -1, yaw: 0, shown: false })
    }
    this.paints = paints
  }

  private paints: THREE.Material[] = []

  private buildSignals() {
    const pole = new THREE.MeshStandardMaterial({ color: 0x59636e, roughness: 0.6, metalness: 0.4 })
    const head = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.5 })
    const paint = new THREE.MeshStandardMaterial({ color: 0xdde3e8, roughness: 0.9 })
    const ball = new THREE.SphereGeometry(0.058, 12, 8)
    const stick = new THREE.CylinderGeometry(0.03, 0.035, 1.3, 8)
    this.disposables.push(pole, head, paint, ball, stick)

    for (const node of this.sim.net.nodes) {
      if (!node.signal) continue
      for (const axis of [0, 1] as const) this.lamps.set(`${node.id}:${axis}`, { r: lamp(0xff3b30), y: lamp(0xffb800), g: lamp(0x25d366) })
      for (const lane of node.inLanes) {
        const m = this.lamps.get(`${node.id}:${lane.axis}`)!
        const end = { x: lane.start.x + lane.dir.x * lane.len, z: lane.start.z + lane.dir.z * lane.len }
        // stop line across the lane, just before the junction box
        const across = { x: -lane.dir.z, z: lane.dir.x }
        const line = rbox(lane.axis === 0 ? 0.1 : lane.w * 0.46, 0.02, lane.axis === 0 ? lane.w * 0.46 : 0.1, paint, end.x + lane.dir.x * 0.1, ROAD_TOP + 0.012, end.z + lane.dir.z * 0.1, this.group, 0)
        line.castShadow = false
        // signal post on the kerb to the right of the approaching lane, facing the traffic
        const px = end.x + across.x * (lane.w * 0.25 + 0.34) - lane.dir.x * 0.15
        const pz = end.z + across.z * (lane.w * 0.25 + 0.34) - lane.dir.z * 0.15
        const post = new THREE.Mesh(stick, pole)
        post.position.set(px, ROAD_TOP + 0.65, pz)
        this.group.add(post)
        const box = rbox(0.17, 0.5, 0.17, head, px, ROAD_TOP + 1.36, pz, this.group, 0.03)
        box.castShadow = false
        const fx = -lane.dir.x * 0.09
        const fz = -lane.dir.z * 0.09
        for (const [mat, dy] of [[m.r, 0.16], [m.y, 0], [m.g, -0.16]] as const) {
          const b = new THREE.Mesh(ball, mat)
          b.position.set(px + fx, ROAD_TOP + 1.36 + dy, pz + fz)
          this.group.add(b)
        }
      }
    }
    for (const m of this.lamps.values()) this.disposables.push(m.r, m.y, m.g)
  }

  /** One frame: advance the traffic and move the objects. `dt` is real time in seconds. */
  update(dt: number, o: StepOptions) {
    this.sim.step(dt, o)
    const blinkOn = Math.floor(this.sim.time * 1.4) % 2 === 0
    for (const node of this.sim.net.nodes) {
      if (!node.signal) continue
      for (const axis of [0, 1] as const) this.setLamps(this.lamps.get(`${node.id}:${axis}`)!, this.sim.light(node, axis), blinkOn)
    }
    const k = Math.min(1, dt * 14)
    this.sim.cars.forEach((c, i) => {
      const v = this.cars[i]
      if (!c.active) {
        if (v.shown) {
          v.obj.visible = false
          v.shown = false
        }
        return
      }
      if (c.color !== v.color) {
        v.color = c.color
        for (const m of v.body) m.material = this.paints[c.color]
      }
      // turn smoothly (shortest way round) instead of snapping to the new heading
      let d = c.yaw - v.yaw
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      v.yaw = v.shown ? v.yaw + d * k : c.yaw
      v.obj.position.set(c.x, ROAD_TOP - 0.01, c.z)
      v.obj.rotation.y = v.yaw
      if (!v.shown) {
        v.obj.visible = true
        v.shown = true
      }
    })
  }

  private setLamps(m: Lamps, L: Light, blinkOn: boolean) {
    const on = 2.6
    const off = 0.05
    m.r.emissiveIntensity = L === 'r' ? on : off
    m.y.emissiveIntensity = L === 'y' || (L === 'f' && blinkOn) ? on : off
    m.g.emissiveIntensity = L === 'g' ? on : off
  }

  /** Which junctions have lights, for the details card. */
  signalNodes(): Node[] {
    return this.sim.net.nodes.filter((n) => n.signal)
  }

  dispose() {
    this.group.parent?.remove(this.group)
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry) o.geometry.dispose()
    })
    for (const d of this.disposables) d.dispose()
  }
}
