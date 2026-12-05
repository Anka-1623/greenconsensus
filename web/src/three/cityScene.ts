// Live 3D city for the operator console: buildings come from the Rust layout (/api/city), energy flows and
// labels follow the snapshot. Çamlık's 20 homes stay individually interactive.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { AssetId, Building, HomeSpec, Pick, Snapshot } from '../types'
import { apartment, factory, lifeguard, lounger, mall, markM, mosque, NIGHT, park, pick, powerPlant, rnd, school, substation, tower, umbrella } from './cityModels'
import { container, disposeTree, glow, lamp, makeHouse, mesh, pylon, rbox, solarFarm, sunDir, transformer, tree, turbine, V } from './models'
import { ROADS } from './cityRoads'
import { applySun, fmt, frameHeight, ortho, rig, type Rig } from './scenes'
import { CITY, COAST, coastZ } from './countryMap'
import { bake, buildCityBlocks, buildCountryside, gardens, paintHouses } from './surroundings'
import { Farm } from './farm'
import { Harbor } from './harbor'
import { HARBOR } from './harborSim'
import { Traffic } from './traffic'
import { signalMode } from './trafficMode'
import { Clouds } from './clouds'
import { skyLight } from './skyModel'
import type { StepOptions } from './trafficSim'

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const C = { pos: 0x3ddc97, neg: 0xf5a524, idle: 0x51657a, blue: 0x4cc3ff, violet: 0xa78bfa, fossil: 0xff8a5b, sel: 0xe6edf3 }
const HX = 61
const HZ = -8
const hillH = (x: number, y: number) => 7 * Math.exp(-((x - 3) ** 2 / 50 + (y - 12) ** 2 / 70)) + 5.5 * Math.exp(-((x - 1) ** 2 / 40 + (y + 8) ** 2 / 60)) + 3 * Math.exp(-((x + 6) ** 2 / 30 + y ** 2 / 40))
const hillAt = (x: number, z: number) => (Math.abs(x - HX) < 12 && Math.abs(z - HZ) < 26 ? Math.max(0, hillH(x - HX, -(z - HZ)) - 0.4) : 0)

interface Mover {
  path: THREE.Curve<THREE.Vector3>
  dots: THREE.Mesh[]
  mat: THREE.MeshStandardMaterial
  speed: number
  dir: number
  phase: number
}

function curvePath(pts: THREE.Vector3[]) {
  const p = new THREE.CurvePath<THREE.Vector3>()
  for (let i = 0; i < pts.length - 1; i++) p.add(new THREE.LineCurve3(pts[i], pts[i + 1]))
  return p
}
const P = (pts: [number, number][], y = 0.25) => curvePath(pts.map(([x, z]) => V(x, y, z)))

const LOOK = V(-14, 6, 2)
const FH0 = 122
// far enough back that nothing in view is behind the camera at any tilt
const CAM_DIR = V(30, 58, 66).normalize().multiplyScalar(360)
/** The point on the ground under the opening view (same picture as looking at LOOK): the camera turns about it. */
const HOME = LOOK.clone().addScaledVector(CAM_DIR, -LOOK.y / CAM_DIR.y)
/** How far the view can be moved, so it never leaves the modelled land. */
const BOUNDS = { x0: -185, x1: 115, z0: -66, z1: 105 }
const WHEEL_SPEED = 2.2
const HAZE_DAY = new THREE.Color(0x4a6072)
const HAZE_NIGHT = new THREE.Color(0x0b1117)
const HAZE_OVERCAST = new THREE.Color(0x5b6671)

export class CityScene {
  private R: Rig
  private cam: THREE.OrthographicCamera
  private controls: OrbitControls
  private raf = 0
  private last = 0
  private clock = new THREE.Clock()
  private cv: HTMLCanvasElement
  private onPick: (p: Pick) => void
  private w: number
  private h: number
  private ro: ResizeObserver
  private down = { x: 0, y: 0 }
  private pickables: THREE.Object3D[] = []
  private homePos = new Map<string, THREE.Vector3>()
  private bPos = new Map<string, [THREE.Vector3, number]>()
  private rings = new Map<string, THREE.MeshStandardMaterial>()
  private drops = new Map<string, Mover>()
  private movers: Record<string, Mover> = {}
  private rotors: { r: THREE.Group; k: 'res1' | 'res2' }[] = []
  private rot = { res1: 0, res2: 0 }
  private plumes: THREE.Mesh[] = []
  private factorySmoke = new Map<string, THREE.Mesh[]>()
  private selRing: THREE.Mesh
  private arc: { mesh: THREE.Group; key: string; curve: THREE.CatmullRomCurve3 } | null = null
  private labels: { el: HTMLDivElement; p: THREE.Vector3; key: string }[] = []
  private sunKey = ''
  private skyKey = ''
  private clouds: Clouds
  private bNight: { m: THREE.MeshStandardMaterial; k: number }[][] = []
  private dayK = 1
  private darkKey = ''
  private slow = 0
  private frames = 0
  private traffic: Traffic
  private farm: Farm
  private harbor: Harbor
  private fly: { from: THREE.Vector3; to: THREE.Vector3; z0: number; z1: number; t: number; dur: number } | null = null
  private tOpt: StepOptions = { density: 0.5, flash: false, dark: false, speed: 1 }

  constructor(cv: HTMLCanvasElement, lay: HTMLDivElement, homes: HomeSpec[], buildings: Building[], onPick: (p: Pick) => void) {
    this.cv = cv
    this.onPick = onPick
    const host = cv.parentElement!
    this.w = host.clientWidth
    this.h = host.clientHeight
    this.cam = ortho(this.w, this.h, frameHeight(this.w / this.h, FH0, 1.2))
    this.cam.far = 1500
    this.cam.position.copy(HOME).add(CAM_DIR)
    this.cam.lookAt(HOME)
    this.cam.updateProjectionMatrix()
    this.R = rig(cv, this.w, this.h, this.cam, { bg: new THREE.Color(0x141a21), dark: true, ao: 0.9, bloom: 0.25, span: 100, bloomThreshold: 1.3 })
    this.R.r.shadowMap.autoUpdate = false
    this.R.sun.shadow.camera.far = 320
    this.R.sun.shadow.normalBias = 0.04
    this.R.sun.shadow.camera.updateProjectionMatrix()
    const s = this.R.s
    // distant land and sea fade out instead of ending
    s.fog = new THREE.Fog(HAZE_DAY.clone(), CAM_DIR.length() + 55, CAM_DIR.length() + 330)

    const farmPlan = buildCountryside(s)
    buildCityBlocks(s)
    this.buildGround(s)
    this.buildRoads(s)
    this.traffic = new Traffic(s)
    this.farm = new Farm(s, farmPlan)
    this.harbor = new Harbor(s)
    this.clouds = new Clouds(s)
    // the ambient occlusion pass would treat the see-through clouds as solid: leave them out of it
    const ao = this.R.gtao as unknown as { overrideVisibility(): void }
    const hideForAo = ao.overrideVisibility.bind(ao)
    ao.overrideVisibility = () => {
      hideForAo()
      this.clouds.group.visible = false
    }
    // `?debug` exposes the traffic's counters (used by the browser tests; harmless otherwise)
    if (new URLSearchParams(window.location.search).has('debug')) (window as unknown as { __gc?: unknown }).__gc = { focus: (x: number, z: number, zoom: number) => { this.controls.target.set(x, 0, z); this.cam.position.set(x, 0, z).add(CAM_DIR); this.cam.zoom = zoom; this.cam.updateProjectionMatrix(); this.controls.update() }, opts: () => this.tOpt, traffic: () => this.traffic.sim.stats(), cars: () => this.traffic.sim.cars.filter((c) => c.active).map((c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.v.toFixed(2)]), lights: () => this.traffic.signalNodes().map((n) => [n.x, n.z, this.traffic.sim.light(n, 0), this.traffic.sim.light(n, 1)]), harbor: () => this.harbor.sim.stats(), farm: () => this.farm.stats(), sky: () => ({ ...this.clouds.stats(), sun: +this.R.sun.intensity.toFixed(2), hemi: +this.R.hemi.intensity.toFixed(2), env: +this.R.s.environmentIntensity.toFixed(2) }) }

    // buildings from the engine layout
    for (const b of buildings) {
      const n0 = NIGHT.length
      const g = new THREE.Group()
      g.position.set(b.x, 0, b.z)
      s.add(g)
      if (b.kind === 'apartment') apartment(g, b.w, b.d, b.floors, { color: b.color, roof: b.roof, shops: b.shops, pv: b.pv_kwp > 0, balcony: true })
      else if (b.kind === 'tower') tower(g, b.sub, b.floors, b.color)
      else if (b.kind === 'mosque') mosque(g)
      else if (b.kind === 'mall') mall(g)
      else if (b.kind === 'school') school(g, b.w, b.d, b.floors, 0xf1d9a8)
      else if (b.kind === 'factory') this.factorySmoke.set(b.id, factory(g, b.sub, b.w, b.d, b.pv_kwp > 0).smoke)
      g.userData.pick = { type: 'building', id: b.id } satisfies Pick
      this.pickables.push(g)
      this.bPos.set(b.id, [V(b.x, 0, b.z), Math.max(b.w, b.d) * 0.62 + 0.6])
      this.bNight.push(NIGHT.slice(n0))
    }
    park(s, 18, 13, 18, std({ color: 0x2c6f92, roughness: 0.6, envMapIntensity: 0.4 })).position.set(2, 0, 37)

    this.buildEnergy(s)
    this.buildCamlik(s, homes)
    this.buildLife(s)

    this.selRing = mesh(new THREE.RingGeometry(1, 1.08, 64), glow(C.sel, 1.4), 0, 0.12, 0, s)
    this.selRing.rotation.x = -Math.PI / 2
    this.selRing.castShadow = false

    // labels
    const L = (key: string, p: THREE.Vector3, cls = 'asset') => {
      const el = document.createElement('div')
      el.className = `lbl ${cls}`
      lay.appendChild(el)
      this.labels.push({ el, p, key })
    }
    L('DGKÇS-1', V(31, 27, -29), 'asset fossil')
    L('TM-1', V(13, 6, -22))
    L('GES-2', V(-86, 3, 19))
    L('RES-2', V(63, 22, -12))
    L('ÇAMLIK', V(42, 4, 35), 'asset green')
    L('TR-1', V(60, 3, 33))
    L('d:plaza', V(-44, 31, -20), 'dist')
    L('d:merkez', V(-50, 9, 0), 'dist')
    L('d:yeni', V(8, 12, -3), 'dist')
    L('d:toki', V(35, 13, 15), 'dist')
    L('d:avm', V(4, 6.5, 13), 'dist')
    L('d:osb', V(-46, 12, 28), 'dist')
    L('SEL', V(0, 2, 0), 'sel')
    L('ARC', V(0, 0, 0), 'flow')

    this.controls = new OrbitControls(this.cam, cv)
    this.controls.target.copy(HOME)
    this.controls.enableDamping = true
    // map-like: the wheel (or a pinch) zooms toward the pointer, dragging with the right button slides over the ground
    this.controls.zoomToCursor = true
    this.controls.screenSpacePanning = false
    this.controls.zoomSpeed = WHEEL_SPEED
    this.controls.minZoom = 0.7
    this.controls.maxZoom = 18
    this.controls.minPolarAngle = 0.35
    this.controls.maxPolarAngle = 1.15
    const az = this.controls.getAzimuthalAngle()
    this.controls.minAzimuthAngle = az - 0.9
    this.controls.maxAzimuthAngle = az + 0.9
    this.controls.saveState()
    cv.addEventListener('pointerdown', this.onDown)
    cv.addEventListener('pointerup', this.onUp)
    cv.addEventListener('dblclick', this.onDouble)
    // capture: runs before the controls read the speed
    cv.addEventListener('wheel', this.onWheel, { passive: true, capture: true })
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.R.r.shadowMap.needsUpdate = true
    this.loop(0)
  }

  /* ---------------- construction ---------------- */
  private buildGround(s: THREE.Scene) {
    // land outline drawn in (x, -z), then rotated onto the ground
    const shore = COAST.filter(([x]) => x >= CITY.x0 && x <= CITY.x1)
    const pts = [V(CITY.x0, 0, CITY.z1), V(CITY.x1, 0, CITY.z1), ...shore.map(([x, z]) => V(x, 0, z))]
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)))
    const land = mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.3, bevelSegments: 2 }), std({ color: 0x353f48, roughness: 1 }), 0, -1.5, 0, s)
    land.rotation.x = -Math.PI / 2
    land.castShadow = false
    const hillGeo = new THREE.PlaneGeometry(24, 52, 24, 52)
    const hp = hillGeo.attributes.position
    // the flat rim dips under the ground, so the two surfaces never lie on top of each other
    for (let i = 0; i < hp.count; i++) hp.setZ(i, hillH(hp.getX(i), hp.getY(i)) - 0.4)
    hillGeo.computeVertexNormals()
    mesh(hillGeo, std({ color: 0x4d6a42, roughness: 1, flatShading: true }), HX, 0, HZ, s).rotation.x = -Math.PI / 2
    // green belt between the city and the solar field (west edge)
    rbox(6, 0.05, 74, std({ color: 0x426039, roughness: 1 }), -69, 0.03, 9, s, 0.05).castShadow = false
    for (let z = -26; z < 44; z += 3) tree(-69 + (rnd() - 0.5) * 2, z, 0.6 + rnd() * 0.3, s, rnd() < 0.5 ? 1 : 0)
  }

  private buildRoads(s: THREE.Scene) {
    const asphalt = std({ color: 0x2b333c, roughness: 0.95 })
    const walk = std({ color: 0x3a434d, roughness: 1 })
    const gravel = std({ color: 0x6a655a, roughness: 1 })
    // Same list the traffic drives on (cityRoads.ts). The cars on the carriageway are the moving traffic.
    for (const { x1, z1, x2, z2, w, marks } of ROADS) {
      const horiz = z1 === z2
      const len = horiz ? Math.abs(x2 - x1) : Math.abs(z2 - z1)
      const cx = (x1 + x2) / 2
      const cz = (z1 + z2) / 2
      // pavements inside the city only; a country road keeps a narrow gravel shoulder
      const lo = horiz ? Math.min(x1, x2) : Math.min(z1, z2)
      const hi = lo + len
      const inLo = Math.max(lo, horiz ? CITY.x0 : lo)
      const inHi = Math.min(hi, horiz ? (cz > 20 && cz < CITY.z1 ? 58 : CITY.x1) : CITY.z1)
      const mid = (inLo + inHi) / 2
      rbox(horiz ? inHi - inLo + w : w + 1.2, 0.06, horiz ? w + 1.2 : inHi - inLo + w, walk, horiz ? mid : cx, 0.03, horiz ? cz : mid, s, 0.02).castShadow = false
      rbox(horiz ? len + w : w + 0.5, 0.03, horiz ? w + 0.5 : len + w, gravel, cx, 0.012, cz, s, 0).castShadow = false
      rbox(horiz ? len + w : w, 0.08, horiz ? w : len + w, asphalt, cx, 0.05, cz, s, 0.02).castShadow = false
      if (marks)
        for (let t = 1.5; t < len - 1; t += 2.4)
          rbox(horiz ? 1.0 : 0.08, 0.02, horiz ? 0.08 : 1.0, markM, horiz ? Math.min(x1, x2) + t : cx, 0.1, horiz ? cz : Math.min(z1, z2) + t, s, 0).castShadow = false
    }
    mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.09, 48), asphalt, 22, 0.06, 8, s).castShadow = false
    mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.3, 40), std({ color: 0x2f5a3c, roughness: 1 }), 22, 0.15, 8, s)
    tree(22, 8, 1.2, s)
  }

  private tube(path: THREE.Curve<THREE.Vector3>, rad: number, mat: THREE.Material) {
    const m = mesh(new THREE.TubeGeometry(path, 160, rad, 6, false), mat, 0, 0, 0, this.R.s)
    m.castShadow = false
    return m
  }

  private mover(path: THREE.Curve<THREE.Vector3>, rad: number, color: number, n: number, line = true): Mover {
    const mat = glow(color, 2.2)
    if (line) this.tube(path, rad, mat)
    const geo = new THREE.SphereGeometry(rad * 2.6, 12, 8)
    const dots = Array.from({ length: n }, () => {
      const d = mesh(geo, mat, 0, 0, 0, this.R.s)
      d.castShadow = false
      return d
    })
    return { path, dots, mat, speed: 0, dir: 1, phase: Math.random() }
  }

  private setMover(m: Mover, kw: number, scale: number, color?: number) {
    m.speed = Math.abs(kw) < scale * 0.002 ? 0 : Math.min(0.5, 0.05 + Math.abs(kw) / scale)
    m.dir = kw >= 0 ? 1 : -1
    if (color !== undefined) {
      m.mat.color.setHex(color)
      m.mat.emissive.setHex(color)
    }
    m.mat.emissiveIntensity = m.speed ? 2.2 : 0.45
    for (const d of m.dots) d.visible = m.speed > 0
  }

  private tag(o: THREE.Object3D, id: AssetId) {
    o.userData.pick = { type: 'asset', id } satisfies Pick
    this.pickables.push(o)
  }

  private buildEnergy(s: THREE.Scene) {
    // gas plant + substation + transmission
    const pp = powerPlant(s)
    pp.group.position.set(31, 0, -22)
    this.plumes = pp.plumes
    this.tag(pp.group, 'DGKÇS-1')
    const sub = substation(s)
    sub.position.set(13, 0, -22)
    this.tag(sub, 'TM-1')
    const towers = [V(24, 0, -9), V(15, 0, -8)]
    towers.forEach((p) => {
      const py = pylon(s, 10)
      py.position.copy(p)
      py.scale.setScalar(1.2)
    })
    const ends = [V(37, 4, -9), ...towers.map((p) => p.clone().setY(11.6)), V(20, 4.5, -25.8)]
    const wire = new THREE.CurvePath<THREE.Vector3>()
    for (let i = 0; i < ends.length - 1; i++) {
      const m = ends[i].clone().lerp(ends[i + 1], 0.5)
      m.y -= 1.4
      wire.add(new THREE.QuadraticBezierCurve3(ends[i], m, ends[i + 1]))
    }
    this.movers.plant = this.mover(wire, 0.07, C.fossil, 6)
    this.buildGridLine(s)
    // wind farm RES-2
    ;[[62, -22], [64, -10], [58, 2], [66, 12]].forEach(([x, z]) => {
      const t = turbine(s)
      t.group.position.set(x, hillAt(x, z) - 0.2, z)
      t.group.scale.setScalar(1.55)
      t.rotor.rotation.z = rnd() * 3
      this.rotors.push({ r: t.rotor, k: 'res2' })
      this.tag(t.group, 'RES-2')
    })
    for (let i = 0; i < 34; i++) {
      const x = 52 + rnd() * 18
      const z = -30 + rnd() * 46
      tree(x, z, 0.55 + rnd() * 0.3, s, 1).position.y = hillAt(x, z)
    }
    // city solar field GES-2 (outside the city, west of the green belt)
    const ges = new THREE.Group()
    s.add(ges)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const f = solarFarm(ges)
        f.position.set(-96 + i * 9.2, 0, 12 + j * 6.8)
      }
    const gt = transformer(ges)
    gt.position.set(-75, 0, 31)
    this.tag(ges, 'GES-2')
    // underground 34.5 kV feeders (lines along roads) with moving dots
    this.movers.ges2 = this.mover(P([[-75, 29.5], [-75, 9], [12, 9], [12, -16.5]]), 0.07, C.neg, 8)
    this.movers.res2 = this.mover(P([[57, -10.7], [16, -10.7], [16, -16.5]]), 0.07, C.violet, 5)
    this.movers.west = this.mover(P([[10, -16.5], [10, -9.3], [-62, -9.3]]), 0.06, C.blue, 7)
    this.movers.centre = this.mover(P([[11, -16.5], [11, -11], [-1.3, -11], [-1.3, 7.3], [-24, 7.3]]), 0.06, C.blue, 5)
    this.movers.south = this.mover(P([[14, -16.5], [14, -11.3], [21.3, -11.3], [21.3, 27.8], [-62, 27.8]]), 0.06, C.blue, 8)
    this.movers.east = this.mover(P([[15, -16.5], [15, -9.3], [48, -9.3]]), 0.06, C.blue, 4)
    this.movers.camlik = this.mover(P([[59, 31.8], [59, 29.2], [22.7, 29.2], [22.7, -11.6], [16, -11.6]]), 0.055, C.pos, 6)
  }

  /** The 154 kV line that brings in the national grid: pylons and wires running east, out of the picture. */
  private buildGridLine(s: THREE.Scene) {
    const steel = new THREE.LineBasicMaterial({ color: 0x9aa7b3, transparent: true, opacity: 0.75 })
    const line = new THREE.Group()
    s.add(line)
    const route = [V(24, 0, -9), V(47, 0, -9.5), V(76, 0, -22), V(112, 0, -24), V(150, 0, -30), V(192, 0, -34), V(236, 0, -36)]
    route.slice(2).forEach((p, i) => {
      const py = pylon(line, 10)
      py.position.copy(p)
      py.scale.setScalar(1.2)
      py.rotation.y = Math.atan2(route[i + 2].x - route[i + 1].x, route[i + 2].z - route[i + 1].z)
      py.traverse((o) => (o.castShadow = false))
    })
    bake(line)
    for (const dy of [11.6, 10.0])
      for (let i = 0; i + 1 < route.length; i++) {
        const a = route[i].clone().setY(dy)
        const b = route[i + 1].clone().setY(dy)
        const m = a.clone().lerp(b, 0.5).setY(dy - 2.2)
        s.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(a, m, b).getPoints(16)), steel))
      }
  }

  private buildCamlik(s: THREE.Scene, homes: HomeSpec[]) {
    const g = new THREE.Group()
    s.add(g)
    const houses: THREE.Object3D[] = []
    const plots: { x: number; z: number; row: 0 | 1 }[] = []
    homes.forEach((hm, i) => {
      const row = i < 10 ? 0 : 1
      const x = 26 + (i % 10) * 3.3
      const z = 31 + row * 8
      this.homePos.set(hm.id, V(x, 0, z))
      const house = makeHouse({ pv: hm.pv_kwp > 0, ev: !!hm.ev, battery: hm.battery_kwh > 0, heatPump: false, annex: false, carport: false, pvSide: row === 1 ? 1 : 0 }) // arrays face south
      houses.push(house)
      plots.push({ x, z, row })
      house.scale.setScalar(0.5)
      house.position.set(x - 0.35, 0.05, z)
      if (row === 1) {
        house.rotation.y = Math.PI
        house.position.x = x + 0.35
      }
      house.userData.pick = { type: 'home', id: hm.id } satisfies Pick
      g.add(house)
      this.pickables.push(house)
      const mat = glow(C.idle, 1.1)
      this.rings.set(hm.id, mat)
      mesh(new THREE.RingGeometry(1.35, 1.45, 40), mat, x, 0.08, z, s).rotation.x = -Math.PI / 2
      const zf = row === 0 ? z + 1.3 : z - 1.3
      this.drops.set(hm.id, this.mover(P([[x, 35], [x, zf]]), 0.035, C.idle, 2))
    })
    paintHouses(houses)
    gardens(s, plots)
    this.mover(P([[24, 35], [58.5, 35], [58.5, 33.2]]), 0.05, C.idle, 0)
    const tr = transformer(s)
    tr.position.set(60, 0, 33)
    tr.scale.setScalar(0.85)
    this.tag(tr, 'TR-1')
    const f = solarFarm(s)
    f.position.set(64, 0, 41)
    this.tag(f, 'GES-1')
    const bat = container(s)
    bat.group.position.set(66.8, 0, 33)
    bat.group.rotation.y = Math.PI / 2
    this.tag(bat.group, 'BAT')
    const wt = turbine(s)
    wt.group.position.set(67, 0, 23)
    this.rotors.push({ r: wt.rotor, k: 'res1' })
    this.tag(wt.group, 'RES-1')
    this.movers.ges1 = this.mover(P([[62, 37.8], [61.2, 34.4]]), 0.05, C.neg, 2)
    this.movers.res1 = this.mover(P([[67, 24], [67, 30.5], [61.4, 32.4]]), 0.05, C.violet, 3)
    this.movers.bat = this.mover(P([[65.9, 33], [61.4, 33]]), 0.05, C.pos, 2)
  }

  private buildLife(s: THREE.Scene) {
    // beach: loungers and umbrellas instead of trees
    const umb = [0xc4523a, 0xf3e2a0, 0x2f7fd8, 0xf6f6f4, 0x1f9d61]
    for (let x = -100; x < HARBOR.x0 - 2; x += 3.6) {
      const z = coastZ(x) + 1.3
      lounger(s, x, z, Math.PI, pick([0xf6f6f4, 0x2f7fd8]))
      lounger(s, x + 0.7, z, Math.PI, pick([0xf6f6f4, 0x2f7fd8]))
      umbrella(s, x + 0.35, z + 0.15, pick(umb))
    }
    for (const x of [-88, -58]) lifeguard(s, x + 1.8, coastZ(x) + 1.2)
    // street lamps along the boulevard and the coastal road
    for (let x = -96; x < 50; x += 7) {
      lamp(s, x, 6.2)
      lamp(s, x + 3.5, 9.8)
    }
    for (let x = -100; x < 8; x += 8) lamp(s, x, -29)
    for (let x = -62; x < 50; x += 4.5) if (Math.abs(x - 22) > 5 && Math.abs(x + 26) > 2 && Math.abs(x + 2) > 2) tree(x, 10.9, 0.6, s, 0)
    // a few trees around Çamlık and the school
    for (let i = 0; i < 12; i++) tree(24 + i * 3, 43.5, 0.6 + rnd() * 0.25, s, rnd() < 0.4 ? 1 : 0)
  }

  /* ---------------- interaction ---------------- */
  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY }
    this.fly = null
    // a pinch already scales with the fingers; only the wheel needs the extra speed
    this.controls.zoomSpeed = e.pointerType === 'touch' ? 1 : WHEEL_SPEED
  }

  private onWheel = () => {
    this.fly = null
    this.controls.zoomSpeed = WHEEL_SPEED
  }

  /** Double click: glide to that spot and zoom in on it. */
  private onDouble = (e: MouseEvent) => {
    const rect = this.cv.getBoundingClientRect()
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.cam)
    const to = rc.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), 0), V(0, 0, 0))
    if (to) this.flyTo(to, Math.min(this.controls.maxZoom, Math.max(6, this.cam.zoom * 1.8)))
  }

  private flyTo(to: THREE.Vector3, zoom: number, dur = 0.45) {
    this.fly = { from: this.controls.target.clone(), to, z0: this.cam.zoom, z1: zoom, t: 0, dur }
  }

  /** Moves the target (keeping the viewing angle) and zooms, one frame of a glide; then keeps the view on the land. */
  private steer(dt: number) {
    const t = this.controls.target
    const shift = V(0, 0, 0)
    const f = this.fly
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur)
      const k = f.t * f.t * (3 - 2 * f.t)
      shift.copy(f.from).lerp(f.to, k).sub(t)
      this.cam.zoom = f.z0 * (f.z1 / f.z0) ** k
      this.cam.updateProjectionMatrix()
      if (f.t >= 1) this.fly = null
    }
    shift.x += THREE.MathUtils.clamp(t.x + shift.x, BOUNDS.x0, BOUNDS.x1) - (t.x + shift.x)
    shift.z += THREE.MathUtils.clamp(t.z + shift.z, BOUNDS.z0, BOUNDS.z1) - (t.z + shift.z)
    t.add(shift)
    this.cam.position.add(shift)
  }

  private onUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) return
    const rect = this.cv.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    const rc = new THREE.Raycaster()
    rc.setFromCamera(ndc, this.cam)
    const hit = rc.intersectObjects(this.pickables, true)[0]
    let o: THREE.Object3D | null = hit?.object ?? null
    while (o && !o.userData.pick) o = o.parent
    if (o) this.onPick(o.userData.pick as Pick)
  }

  /** A slow glide for the guided tour: to a home or building, or back to the opening view (`null`). Keeps the viewing angle. */
  glide(to: Pick | null, zoom: number) {
    const t = !to ? HOME : to.type === 'home' ? this.homePos.get(to.id) : to.type === 'building' ? this.bPos.get(to.id)?.[0] : undefined
    if (t) this.flyTo(t.clone(), zoom, 1.6)
  }

  resetView() {
    this.fly = null
    this.controls.reset()
  }

  private resize() {
    const host = this.cv.parentElement!
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h || (w === this.w && h === this.h)) return
    this.w = w
    this.h = h
    const a = w / h
    const fh = frameHeight(a, FH0, 1.2) // portrait phones: zoom out so the city is not cut at the sides
    Object.assign(this.cam, { left: (-fh * a) / 2, right: (fh * a) / 2, top: fh / 2, bottom: -fh / 2 })
    this.cam.updateProjectionMatrix()
    this.R.r.setSize(w, h, false)
    this.R.composer.setSize(w, h)
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    if (now - this.last < 33) return // ~30 fps is enough for a dashboard
    this.last = now
    const dt = Math.min(this.clock.getDelta(), 0.1)
    this.controls.update()
    this.steer(dt)
    this.traffic.update(dt, this.tOpt)
    this.harbor.update(dt, this.tOpt.speed)
    this.farm.update(dt)
    this.clouds.update(dt, this.cam.zoom)
    for (const r of this.rotors) r.r.rotation.z -= dt * this.rot[r.k]
    for (const m of [...Object.values(this.movers), ...this.drops.values()]) {
      if (!m.speed || !m.dots.length) continue
      m.phase = (m.phase + dt * m.speed * m.dir + 1) % 1
      m.dots.forEach((d, i) => d.position.copy(m.path.getPointAt((m.phase + i / m.dots.length) % 1)))
    }
    if (this.arc) {
      const ph = (now / 2600) % 1
      let k = 0
      for (const c of this.arc.mesh.children) if (c.userData.dot) c.position.copy(this.arc.curve.getPointAt((ph + k++ / 5) % 1))
    }
    const t0 = performance.now()
    this.R.composer.render()
    if (this.R.gtao.enabled && ++this.frames > 30) {
      if (performance.now() - t0 > 30) this.slow++
      if (this.slow > 20) this.R.gtao.enabled = false
    }
    const near = this.cam.zoom >= 1.6
    for (const l of this.labels) {
      if (l.key.startsWith('d:')) l.el.style.visibility = near || l.el.classList.contains('shed') ? 'visible' : 'hidden'
      if (l.el.style.display === 'none') continue
      const v = l.p.clone().project(this.cam)
      let x = ((v.x + 1) / 2) * this.w
      // narrow (phone) canvas: keep the selected label inside it instead of letting it run off the edge
      if (this.w < 640 && l.el.classList.contains('sel')) {
        const half = l.el.offsetWidth / 2 + 6
        x = Math.min(Math.max(x, half), this.w - half)
      }
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${(((1 - v.y) / 2) * this.h).toFixed(1)}px) translate(-50%, -100%)`
    }
  }

  /* ---------------- live state ---------------- */
  update(snap: Snapshot, selected: Pick) {
    const T = snap.totals
    const c = snap.city
    // traffic: how busy the roads are comes from the engine; night makes the lights flash, a power cut puts them out
    const mode = signalMode(snap.time.h, c.unserved_kw)
    this.tOpt = {
      density: Math.max(0.04, c.traffic ?? 0.5),
      flash: mode === 'night',
      dark: mode === 'blackout',
      speed: snap.time.paused ? 0 : snap.time.speed >= 600 ? 1.8 : snap.time.speed >= 60 ? 1 : 0.6,
    }
    // tractors keep to the simulated clock
    this.farm.sync(snap.time.day, snap.time.h, snap.time.speed, snap.time.paused)
    const w = snap.weather
    const sk = `${Math.round(w.sun_az / 2)}|${Math.round(w.sun_elev)}`
    const wk = `${sk}|${Math.round(w.cloud * 20)}`
    if (wk !== this.skyKey) {
      this.skyKey = wk
      const day = applySun(this.R, LOOK, 150, w.sun_az, w.sun_elev, true, w.cloud)
      this.dayK = day
      const haze = HAZE_DAY.clone().lerp(HAZE_OVERCAST, skyLight(w.cloud).grey)
      ;(this.R.s.fog as THREE.Fog).color.copy(HAZE_NIGHT).lerp(haze, day)
      ;(this.R.s.background as THREE.Color).copy(HAZE_NIGHT).lerp(haze, day)
      // the shadow map depends on where the sun is, not on how bright it is
      if (sk !== this.sunKey) {
        this.sunKey = sk
        for (const n of NIGHT) n.m.emissiveIntensity = (1 - day) * n.k
        this.darkKey = ''
        this.R.r.shadowMap.needsUpdate = true
      }
    }
    this.clouds.set(w.cloud, w.wind_ms, this.tOpt.speed, this.dayK, sunDir(w.sun_az, w.sun_elev))
    // Çamlık homes
    for (const h of snap.homes) {
      const r = h.st.residual_kw
      const col = r > 0.05 ? C.pos : r < -0.05 ? C.neg : C.idle
      const ring = this.rings.get(h.spec.id)!
      ring.color.setHex(col)
      ring.emissive.setHex(col)
      this.setMover(this.drops.get(h.spec.id)!, -r, 12, col)
    }
    this.setMover(this.movers.ges1, T.ges_kw, 120)
    this.setMover(this.movers.res1, T.res_kw, 60)
    this.setMover(this.movers.bat, -T.cbat_kw, 150)
    this.setMover(this.movers.camlik, -c.camlik_kw, 150)
    // city
    const dl = Object.fromEntries(c.districts.map((d) => [d.id, d.load_kw]))
    this.setMover(this.movers.plant, c.plant_kw, 30000)
    this.setMover(this.movers.ges2, c.ges2_kw, 8000)
    this.setMover(this.movers.res2, c.res2_kw, 15000)
    this.setMover(this.movers.west, (dl.plaza ?? 0) + (dl.merkez ?? 0), 6000)
    this.setMover(this.movers.centre, (dl.yeni ?? 0) * 0.6, 1500)
    this.setMover(this.movers.south, (dl.osb ?? 0) + (dl.toki ?? 0) + (dl.avm ?? 0), 12000)
    this.setMover(this.movers.east, (dl.yeni ?? 0) * 0.4, 1500)
    this.rot.res1 = (T.res_kw / T.res_rated_kw) * 4 + (snap.weather.wind_ms > 2 ? 0.3 : 0)
    this.rot.res2 = (c.res2_kw / (c.res2_units * c.res2_unit_kw)) * 3 + (snap.weather.wind_ms > 2 ? 0.2 : 0)
    const pf = c.plant_kw / c.plant_rated_kw
    this.plumes.forEach((p) => {
      p.visible = pf > 0.02
      p.scale.setScalar(0.5 + pf * 1.2)
    })
    // blackout: buildings without supply (load shedding or switched off) go dark at night
    const dk = c.buildings.map(([, , run, shed]) => (run && shed < 0.5 ? 1 : 0)).join('')
    if (dk !== this.darkKey) {
      this.darkKey = dk
      c.buildings.forEach(([, , run, shed], i) => {
        const lit = run && shed < 0.5 ? 1 : 0
        for (const n of this.bNight[i] ?? []) n.m.emissiveIntensity = (1 - this.dayK) * n.k * lit
      })
    }
    c.buildings.forEach(([kw], i) => {
      const id = `B${String(i + 1).padStart(2, '0')}`
      const sm = this.factorySmoke.get(id)
      if (sm) sm.forEach((m) => (m.visible = kw > 300))
    })
    // selection
    let sp: THREE.Vector3 | undefined
    let rad = 1.6
    if (selected.type === 'home') sp = this.homePos.get(selected.id)
    if (selected.type === 'building') {
      const b = this.bPos.get(selected.id)
      if (b) [sp, rad] = b
    }
    this.selRing.visible = !!sp
    if (sp) {
      this.selRing.position.set(sp.x, 0.12, sp.z)
      this.selRing.scale.setScalar(rad)
    }
    // Çamlık sharing arc
    const f = snap.flows.find((x) => x.kw > 0.05)
    const key = f ? `${f.from}>${f.to}` : ''
    if (key !== (this.arc?.key ?? '')) this.buildArc(f?.from, f?.to, key)
    // labels
    const H = new Map(snap.homes.map((h) => [h.spec.id, h]))
    const D = new Map(c.districts.map((d) => [d.id, d]))
    const mw = (kw: number) => (Math.abs(kw) >= 1000 ? `${fmt(kw / 1000, 2)} MW` : `${fmt(kw, 0)} kW`)
    for (const l of this.labels) {
      let html = ''
      if (l.key === 'DGKÇS-1') html = `<b>DGKÇS-1 · doğalgaz santrali</b><span>${mw(c.plant_kw)} · CO₂ ${fmt((c.plant_kw * c.ef_gas) / 1000, 1)} t/sa</span>`
      else if (l.key === 'TM-1') html = c.ctl.grid_connected ? `<b>TM-1 · 154/34,5 kV</b><span class="bl">${c.import_kw > 1 ? `alım ${mw(c.import_kw)}` : c.export_kw > 1 ? `veriş ${mw(c.export_kw)}` : 'şebeke dengede'}</span>` : `<b>TM-1 · 154/34,5 kV</b><span class="rd">ada modu · bağlantı kesik</span>`
      else if (l.key === 'GES-2') html = `<b>GES-2 · ${fmt(c.ges2_kwp / 1000, 0)} MWp</b><span class="am">${mw(c.ges2_kw)}</span>`
      else if (l.key === 'RES-2') html = `<b>RES-2 · ${c.res2_units} × ${fmt(c.res2_unit_kw / 1000, 1)} MW</b><span class="vi">${mw(c.res2_kw)} · ${fmt(snap.weather.wind_ms)} m/s</span>`
      else if (l.key === 'ÇAMLIK') html = `<b>Çamlık · 20 müstakil ev</b><span class="ok">paylaşım ${fmt(T.shared_kw)} kW · TR-1 ${c.camlik_kw > 0 ? 'alım' : 'veriş'} ${fmt(Math.abs(c.camlik_kw), 0)} kW</span>`
      else if (l.key === 'TR-1') html = `<b>TR-1</b><span class="bl">%${Math.round(T.tr_load_pct)}</span>`
      else if (l.key.startsWith('d:')) {
        const d = D.get(l.key.slice(2))
        if (d) html = d.shed > 0.001 ? `<b>${d.name}</b><span class="rd">kesinti %${fmt(d.shed * 100, 0)} · ${mw(d.load_kw)}</span>` : `<b>${d.name}</b><span>${mw(d.load_kw)}${d.pv_kw > 1 ? ` · çatı GES ${mw(d.pv_kw)}` : ''}</span>`
        if (d) l.el.classList.toggle('shed', d.shed > 0.001)
      } else if (l.key === 'SEL') {
        const h = selected.type === 'home' ? H.get(selected.id) : undefined
        l.el.style.display = h && sp ? '' : 'none'
        if (h && sp) {
          l.p.set(sp.x, 2.4, sp.z)
          const r = h.st.residual_kw
          html = `<b>${h.spec.id}</b><span class="${r >= 0 ? 'ok' : 'am'}">${r > 0.05 ? '+' : ''}${fmt(r)}</span>`
        }
      } else if (l.key === 'ARC') {
        l.el.style.display = this.arc && f ? '' : 'none'
        if (this.arc && f) {
          l.p.copy(this.arc.curve.getPointAt(0.5)).add(V(0, 0.6, 0))
          html = `<b>${f.from} → ${f.to}</b><span class="ok">${fmt(f.kw, 2)} kW · η ${fmt(f.eta, 2)}</span>`
        }
      }
      if (html && html !== l.el.dataset.h) {
        l.el.innerHTML = html
        l.el.dataset.h = html
      }
      if (l.key !== 'SEL' && !l.key.startsWith('d:')) l.el.classList.toggle('sel', selected.type === 'asset' && selected.id === l.key)
    }
  }

  private buildArc(from?: string, to?: string, key = '') {
    if (this.arc) {
      this.R.s.remove(this.arc.mesh)
      disposeTree(this.arc.mesh)
      this.arc = null
    }
    if (!from || !to) return
    const ap: Record<string, THREE.Vector3> = { 'GES-1': V(64, 0, 41), 'RES-1': V(67, 0, 23) }
    const a0 = this.homePos.get(from) ?? ap[from]
    const b0 = this.homePos.get(to)
    if (!a0 || !b0) return
    const a = a0.clone().setY(1.6)
    const b = b0.clone().setY(1.6)
    const mid = a.clone().lerp(b, 0.5).setY(4 + a.distanceTo(b) * 0.12)
    const curve = new THREE.CatmullRomCurve3([a, mid, b])
    const g = new THREE.Group()
    const mat = glow(C.pos, 2.8)
    mesh(new THREE.TubeGeometry(curve, 60, 0.07, 8), mat, 0, 0, 0, g).castShadow = false
    for (let i = 0; i < 5; i++) {
      const d = mesh(new THREE.SphereGeometry(0.15, 12, 10), mat, 0, 0, 0, g)
      d.castShadow = false
      d.userData.dot = true
    }
    const tip = mesh(new THREE.ConeGeometry(0.2, 0.45, 16), mat, b.x, b.y, b.z, g)
    tip.lookAt(curve.getPointAt(0.97))
    tip.rotateX(-Math.PI / 2)
    this.R.s.add(g)
    this.arc = { mesh: g, key, curve }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.cv.removeEventListener('pointerdown', this.onDown)
    this.cv.removeEventListener('pointerup', this.onUp)
    this.cv.removeEventListener('dblclick', this.onDouble)
    this.cv.removeEventListener('wheel', this.onWheel, { capture: true })
    this.controls.dispose()
    this.labels.forEach((l) => l.el.remove())
    this.traffic.dispose()
    this.harbor.dispose()
    this.clouds.dispose()
    NIGHT.length = 0
    this.R.r.dispose()
  }
}

