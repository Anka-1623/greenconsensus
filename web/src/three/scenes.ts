// Live 3D scenes: the phone's single-home diorama and the console's whole-microgrid view.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { HomeSpec, HomeState, Snapshot } from '../types'
import { blob, canvasTex, disposeTree, LIVE, M, makeHouse, rbox, sunDir, tree, V } from './models'

import { LOW_POWER } from '../mobile'
import { skyLight } from './skyModel'

const DPR = Math.min(window.devicePixelRatio || 1, LOW_POWER ? 1.5 : 1.75)

export interface Rig {
  r: THREE.WebGLRenderer
  s: THREE.Scene
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  composer: EffectComposer
  gtao: GTAOPass
  bloom?: UnrealBloomPass
}

export function rig(cv: HTMLCanvasElement, w: number, h: number, cam: THREE.Camera, o: { bg: THREE.Color | THREE.Texture; dark: boolean; ao: number; bloom: number; span: number; bloomThreshold?: number }): Rig {
  // Some phones refuse a context with the fuller attribute set; retry with the plainest one before giving up.
  const attempts: THREE.WebGLRendererParameters[] = [
    { canvas: cv, antialias: !LOW_POWER, preserveDrawingBuffer: true, powerPreference: 'high-performance' },
    { canvas: cv, antialias: false },
  ]
  let r!: THREE.WebGLRenderer
  let failure: unknown
  for (const a of attempts) {
    try {
      r = new THREE.WebGLRenderer(a)
      failure = null
      break
    } catch (e) {
      failure = e
    }
  }
  if (failure) throw failure
  r.setPixelRatio(DPR)
  r.setSize(w, h, false)
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFSoftShadowMap
  r.toneMapping = THREE.NeutralToneMapping
  r.toneMappingExposure = o.dark ? 1.0 : 1.05
  const s = new THREE.Scene()
  s.background = o.bg
  const pm = new THREE.PMREMGenerator(r)
  s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
  s.environmentIntensity = o.dark ? 0.7 : 0.75
  const hemi = new THREE.HemisphereLight(0xffffff, 0xcabfa8, 0.35)
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6)
  sun.castShadow = true
  // 4096² shadow maps are ~64 MB each; phones get 2048² (the scenes use soft shadows anyway)
  sun.shadow.mapSize.set(LOW_POWER ? 2048 : 4096, LOW_POWER ? 2048 : 4096)
  Object.assign(sun.shadow.camera, { left: -o.span, right: o.span, top: o.span, bottom: -o.span, near: 1, far: 120 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 5
  s.add(hemi, sun, sun.target)
  const composer = new EffectComposer(r)
  composer.setPixelRatio(DPR)
  composer.setSize(w, h)
  composer.addPass(new RenderPass(s, cam))
  const gtao = new GTAOPass(s, cam, w, h)
  gtao.updateGtaoMaterial({ radius: o.ao, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 16 })
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
  gtao.blendIntensity = o.dark ? 0.9 : 1
  gtao.enabled = !LOW_POWER // ambient occlusion is the most expensive pass; skipped on touch devices
  composer.addPass(gtao)
  let bloom: UnrealBloomPass | undefined
  if (o.bloom) composer.addPass((bloom = new UnrealBloomPass(new THREE.Vector2(w, h), o.bloom, 0.5, o.bloomThreshold ?? 0.92)))
  composer.addPass(new OutputPass())
  return { r, s, sun, hemi, composer, gtao, bloom }
}

/**
 * Orthographic frustum height that keeps the same horizontal coverage on a narrow (portrait) canvas: `fh` is the
 * height for aspects at or above `ref`; below that the view zooms out so the subject is not cropped at the sides.
 */
export function frameHeight(aspect: number, fh: number, ref = 1.45) {
  return fh * Math.max(1, ref / aspect)
}

export function ortho(w: number, h: number, fh: number) {
  const a = w / h
  return new THREE.OrthographicCamera((-fh * a) / 2, (fh * a) / 2, fh / 2, -fh / 2, 0.1, 200)
}

/** Day/night lighting from the simulated sun, dimmed and flattened by the simulated cloud cover. */
export function applySun(R: Rig, target: THREE.Vector3, dist: number, az: number, el: number, dark: boolean, cloud = 0) {
  const day = THREE.MathUtils.smoothstep(el, -4, 8)
  const sky = skyLight(cloud)
  R.sun.position.copy(target).addScaledVector(sunDir(az, el), dist)
  R.sun.target.position.copy(target)
  R.sun.intensity = 0.25 + 2.35 * day * sky.sun
  R.sun.color.setHSL(0.09, (0.6 - 0.35 * day) * (1 - 0.85 * sky.grey), 0.75 + 0.2 * day)
  R.hemi.intensity = (0.12 + 0.25 * day) * (1 + (sky.fill - 1) * day)
  // overcast: less light overall (the engine's global irradiance falls), and what is left is flat and grey
  const dim = 1 - (1 - sky.global) * 0.55 * day
  R.s.environmentIntensity = ((dark ? 0.25 : 0.3) + 0.45 * day) * dim
  R.r.toneMappingExposure = (dark ? 1.0 : 1.05) * (1 - 0.12 * sky.grey * day)
  M.glass.emissiveIntensity = (1 - day) * 1.3
  LIVE.lamp.emissiveIntensity = (1 - day) * 3.2
  return day
}

/* ================= phone ================= */
export class PhoneScene {
  private cv: HTMLCanvasElement
  private cw = 0
  private ch = 0
  private R: Rig
  private cam: THREE.OrthographicCamera
  private controls: OrbitControls
  private house: THREE.Group | null = null
  private key = ''
  private look = V(2.3, 2.0, 0.2)
  private bgTex: THREE.CanvasTexture
  private nightTex: THREE.CanvasTexture
  private dirty = true
  private raf = 0
  private lastSun = ''

  constructor(cv: HTMLCanvasElement) {
    const w = cv.clientWidth || 352
    const h = cv.clientHeight || 228
    this.cv = cv
    this.cw = w
    this.ch = h
    this.cam = ortho(w, h, frameHeight(w / h, 10.6))
    this.cam.position.copy(this.look).add(V(14, 11.5, 16))
    this.cam.lookAt(this.look)
    const grad = (a: string, b: string) =>
      canvasTex(4, 256, (g, W, H) => {
        const gr = g.createLinearGradient(0, 0, 0, H)
        gr.addColorStop(0, a)
        gr.addColorStop(1, b)
        g.fillStyle = gr
        g.fillRect(0, 0, W, H)
      })
    this.bgTex = grad('#fbf1dc', '#fdfbf7')
    this.nightTex = grad('#1d2a3d', '#3a4657')
    this.R = rig(cv, w, h, this.cam, { bg: this.bgTex, dark: false, ao: 0.45, bloom: 0, span: 10 })
    const s = this.R.s
    rbox(13.4, 0.5, 9.2, new THREE.MeshStandardMaterial({ color: 0xe7e0d2, roughness: 1 }), 2.1, -0.25, 0.3, s, 0.22).castShadow = false
    const lawn = new THREE.MeshStandardMaterial({ color: 0xa6c886, roughness: 1 })
    rbox(4.9, 0.06, 3.3, lawn, -2.0, 0.03, 2.9, s, 0.03)
    rbox(13.2, 0.06, 1.6, lawn, 2.1, 0.03, -3.9, s, 0.03)
    for (let i = 0; i < 4; i++) rbox(0.6, 0.05, 0.42, new THREE.MeshStandardMaterial({ color: 0xd2cabb, roughness: 1 }), 0, 0.03, 2.15 + i * 0.62, s, 0.03)
    for (let i = 0; i < 6; i++) blob(0.3 + (i % 3) * 0.04, M.leaf[i % 2], 6.0 + i * 0.5, 0.3, 4.5, s, 0.2)
    for (let i = 0; i < 3; i++) blob(0.28, M.leaf[(i + 1) % 2], -4.0 + i * 0.45, 0.28, 4.35, s, 0.2)
    tree(-3.6, -3.6, 1.25, s)
    tree(-3.5, 1.6, 0.85, s, 1)
    tree(8.1, -3.4, 1.05, s)
    tree(-1.0, -3.9, 0.8, s, 1)
    for (let i = 0; i < 9; i++) rbox(0.06, 0.5, 0.06, M.trim, -4.4 + i * 0.55, 0.25, 4.75, s, 0.02)
    rbox(4.5, 0.05, 0.04, M.trim, -2.2, 0.38, 4.75, s, 0.01)
    this.controls = new OrbitControls(this.cam, cv)
    this.controls.target.copy(this.look)
    this.controls.enablePan = false
    this.controls.enableZoom = false
    this.controls.minPolarAngle = 0.6
    this.controls.maxPolarAngle = 1.25
    this.controls.enableDamping = true
    this.controls.addEventListener('change', () => (this.dirty = true))
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      this.controls.update()
      if (this.dirty) {
        this.dirty = false
        this.R.composer.render()
      }
    }
    loop()
  }

  setHome(spec: HomeSpec, st: HomeState) {
    const key = `${spec.id}|${spec.pv_kwp > 0}|${!!spec.ev}|${st.ev_home}|${spec.battery_kwh > 0}|${spec.heating}`
    if (key === this.key) return
    this.key = key
    if (this.house) {
      this.R.s.remove(this.house)
      disposeTree(this.house)
    }
    this.house = makeHouse({
      pv: spec.pv_kwp > 0,
      ev: !!spec.ev,
      evHome: st.ev_home,
      battery: spec.battery_kwh > 0,
      heatPump: spec.heating === 'heat_pump',
      annex: true,
      carport: !!spec.ev,
    })
    this.R.s.add(this.house)
    this.dirty = true
  }

  update(st: HomeState, weather: Snapshot['weather']) {
    const sk = `${Math.round(weather.sun_az)}|${Math.round(weather.sun_elev)}|${Math.round(weather.cloud * 20)}|${st.ev_kw > 0.05}|${st.bat_kw > 0.05}`
    if (sk === this.lastSun) return
    this.lastSun = sk
    const day = applySun(this.R, this.look, 22, weather.sun_az, weather.sun_elev, false, weather.cloud)
    this.R.s.background = day < 0.5 ? this.nightTex : this.bgTex
    LIVE.cable.emissiveIntensity = st.ev_kw > 0.05 ? 1.6 : 0
    this.dirty = true
  }

  /** The canvas changed size (phone rotated, browser bars shown/hidden): keep the house in frame. */
  resize() {
    const w = this.cv.clientWidth
    const h = this.cv.clientHeight
    if (!w || !h || (w === this.cw && h === this.ch)) return
    this.cw = w
    this.ch = h
    const a = w / h
    const fh = frameHeight(a, 10.6)
    Object.assign(this.cam, { left: (-fh * a) / 2, right: (fh * a) / 2, top: fh / 2, bottom: -fh / 2 })
    this.cam.updateProjectionMatrix()
    this.R.r.setSize(w, h, false)
    this.R.composer.setSize(w, h)
    this.dirty = true
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.controls.dispose()
    this.R.r.dispose()
  }
}

export function fmt(v: number, d = 1) {
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(v) < 0.5 * 10 ** -d ? 0 : v)
}
