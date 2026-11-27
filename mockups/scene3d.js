// GreenConsensus mockup v2: isometric 3D scenes (Three.js). Mockup only, not the product code.
// Techniques: image-based lighting (RoomEnvironment), rounded/bevelled geometry, soft shadows,
// GTAO ambient occlusion, bloom on emissive flow lines. All models are built here; no external assets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GC = window.GC || { homes: [], view: 'grid' };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let seed = 42; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

/* ---------------- textures ---------------- */
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const cellTex = canvasTex(240, 400, (g, w, h) => {           // 6 x 10 cell module, portrait
  g.fillStyle = '#c9d0d8'; g.fillRect(0, 0, w, h);
  const cw = w / 6, ch = h / 10;
  for (let r = 0; r < 10; r++) for (let c = 0; c < 6; c++) {
    const x = c * cw + 1.5, y = r * ch + 1.5, gr = g.createLinearGradient(x, y, x + cw, y + ch);
    gr.addColorStop(0, '#24467e'); gr.addColorStop(.55, '#132d5a'); gr.addColorStop(1, '#0d2147');
    g.fillStyle = gr; g.fillRect(x, y, cw - 3, ch - 3);
    g.fillStyle = 'rgba(190,205,225,.35)';
    for (let k = 1; k <= 3; k++) g.fillRect(x + k * (cw - 3) / 4, y, 1, ch - 3);
  }
});
const woodTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#b98252'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) {
    g.fillStyle = `hsl(28,${38 + (x * 7) % 12}%,${44 + (x * 13) % 9}%)`; g.fillRect(x, 0, 14, h);
    g.fillStyle = 'rgba(60,35,15,.45)'; g.fillRect(x + 14, 0, 2, h);
  }
}, [2, 2]);

/* ---------------- materials ---------------- */
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const M = {
  wall: std({ color: 0xf6f3ec, roughness: .88 }),
  plinth: std({ color: 0x8f9093, roughness: .9 }),
  roof: std({ color: 0x3a3f47, roughness: .72 }),
  trim: std({ color: 0xfbfbf9, roughness: .5 }),
  wood: std({ map: woodTex, roughness: .75 }),
  frame: std({ color: 0x2f343a, roughness: .45, metalness: .35 }),
  glass: phys({ color: 0x9fc0da, roughness: .04, metalness: .1, envMapIntensity: 1.6, clearcoat: 1 }),
  cell: phys({ map: cellTex, roughness: .18, metalness: .25, clearcoat: 1, clearcoatRoughness: .05 }),
  alu: std({ color: 0xcdd2d8, roughness: .3, metalness: .85 }),
  metal: std({ color: 0x9aa2ab, roughness: .4, metalness: .6 }),
  darkMetal: std({ color: 0x4b525a, roughness: .5, metalness: .5 }),
  white: std({ color: 0xf7f8f8, roughness: .4 }),
  door: std({ map: woodTex, color: 0xb08860, roughness: .7 }),
  paint: phys({ color: 0x2a74cf, roughness: .32, metalness: .45, clearcoat: 1, clearcoatRoughness: .08 }),
  tire: std({ color: 0x1c1f23, roughness: .92 }),
  rim: std({ color: 0xd1d5da, roughness: .25, metalness: .9 }),
  carGlass: phys({ color: 0x1d2833, roughness: .05, metalness: .3, clearcoat: 1 }),
  grill: std({ color: 0x2a2f35, roughness: .6 }),
  leaf: [std({ color: 0x79ad5e, roughness: .9, flatShading: true }), std({ color: 0x8fbd68, roughness: .9, flatShading: true }), std({ color: 0x5f9850, roughness: .9, flatShading: true })],
  trunk: std({ color: 0x7b5b3e, roughness: .9 }),
  hedge: std({ color: 0x6d9f57, roughness: .95 }),
  insul: std({ color: 0xa65f3a, roughness: .35 }),
};
const glow = (hex, k = 2.2) => std({ color: hex, emissive: hex, emissiveIntensity: k, roughness: .4 });

/* ---------------- geometry helpers ---------------- */
function mesh(geo, m, x = 0, y = 0, z = 0, parent) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true;
  if (parent) parent.add(o); return o;
}
function rbox(w, h, d, m, x = 0, y = 0, z = 0, parent, r = .035) {
  const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  return mesh(rr > .004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
}
function cyl(rt, rb, h, m, x, y, z, parent, seg = 24) { return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, parent); }
function beam(a, b, r, m, parent) {
  const d = b.clone().sub(a), o = cyl(r, r, d.length(), m, 0, 0, 0, parent, 8);
  o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o;
}
function blob(r, m, x, y, z, parent, k = .14) {           // organic low-poly canopy, crack-free jitter
  const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const n = Math.sin(vx * 12.9 + vy * 78.2 + vz * 37.7) * 43758.5; const f = 1 + k * ((n - Math.floor(n)) - .5) * 2;
    p.setXYZ(i, vx * f, vy * f * .92, vz * f);
  }
  g.computeVertexNormals(); return mesh(g, m, x, y, z, parent);
}
function tree(x, z, s, parent, kind = 0) {
  const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); parent.add(t);
  cyl(.06, .09, .8, M.trunk, 0, .4, 0, t, 8);
  if (kind === 1) {                                           // conifer
    for (let i = 0; i < 3; i++) mesh(new THREE.ConeGeometry(.55 - i * .13, .7, 7), M.leaf[2], 0, .75 + i * .38, 0, t);
  } else {
    blob(.52, M.leaf[0], 0, 1.15, 0, t); blob(.36, M.leaf[1], .28, 1.45, .12, t); blob(.32, M.leaf[2], -.25, 1.05, -.18, t);
  }
  return t;
}

/* ---------------- building blocks ---------------- */
function pvModule(w, d, parent, x, y, z) {                  // aluminium frame + cell laminate
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  rbox(w, .045, d, M.alu, 0, 0, 0, g, .012);
  mesh(new THREE.BoxGeometry(w - .05, .012, d - .05), M.cell, 0, .024, 0, g).castShadow = false;
  return g;
}
function windowUnit(w, h, parent, x, y, z, rotY = 0, mullion = true) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; parent.add(g);
  rbox(w + .12, h + .12, .08, M.frame, 0, 0, .02, g, .02);
  mesh(new THREE.BoxGeometry(w, h, .03), M.glass, 0, 0, .05, g);
  if (mullion) rbox(.035, h, .05, M.frame, 0, 0, .06, g, .01);
  rbox(w + .26, .05, .16, M.trim, 0, -h / 2 - .08, .08, g, .015);
  return g;
}

/* ---------------- car (extruded side profile, bevelled) ---------------- */
function makeCar(paint = M.paint) {
  const car = new THREE.Group();
  const sh = new THREE.Shape();
  sh.moveTo(-1.15, .27); sh.lineTo(-1.17, .62); sh.quadraticCurveTo(-1.12, .74, -1.0, .76);
  sh.lineTo(-.84, 1.0); sh.quadraticCurveTo(-.78, 1.04, -.66, 1.04); sh.lineTo(.18, 1.04);
  sh.quadraticCurveTo(.28, 1.03, .34, .98); sh.lineTo(.6, .76); sh.lineTo(1.05, .66);
  sh.quadraticCurveTo(1.17, .62, 1.17, .5); sh.lineTo(1.15, .27); sh.lineTo(-1.15, .27);
  const depth = 1.0, bev = .06;
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 16 });
  geo.translate(0, 0, -depth / 2);
  const body = mesh(geo, paint, 0, 0, 0, car); body.rotation.y = -Math.PI / 2;
  // side glass (greenhouse inset)
  const gs = new THREE.Shape();
  gs.moveTo(-.93, .78); gs.lineTo(-.79, .99); gs.lineTo(.17, 1.0); gs.lineTo(.5, .78); gs.lineTo(-.93, .78);
  const gg = new THREE.ExtrudeGeometry(gs, { depth: depth + 2 * bev + .02, bevelEnabled: false }); gg.translate(0, 0, -(depth + 2 * bev + .02) / 2);
  const side = mesh(gg, M.carGlass, 0, 0, 0, car); side.rotation.y = -Math.PI / 2;
  const pillar = rbox(depth + 2 * bev + .04, .24, .06, paint, 0, .89, -.2, car, .01);
  // windscreen and rear window: thin plates on the slopes
  const ws = rbox(depth - .02, .02, .36, M.carGlass, 0, .92, .51, car, .008); ws.rotation.x = .70;
  const rw = rbox(depth - .06, .02, .28, M.carGlass, 0, .91, -.97, car, .008); rw.rotation.x = -1.0;
  // wheels
  for (const sx of [-.55, .55]) for (const sz of [-.74, .74]) {
    const w = new THREE.Group(); w.position.set(sx, .29, sz); w.rotation.z = Math.PI / 2; car.add(w);
    cyl(.29, .29, .22, M.tire, 0, 0, 0, w, 28); cyl(.18, .18, .235, M.rim, 0, 0, 0, w, 20); cyl(.06, .06, .245, M.grill, 0, 0, 0, w, 12);
  }
  // light bars
  rbox(.9, .045, .04, glow(0xf4f8ff, 1.6), 0, .6, 1.215, car, .01);
  rbox(.95, .05, .04, glow(0xff3b3b, 1.4), 0, .64, -1.215, car, .01);
  rbox(.6, .12, .03, M.grill, 0, .4, 1.2, car, .02);
  return car;
}

/* ---------------- house ---------------- */
function makeHouse({ ev = true, battery = true, heatPump = true, annex = true, carport = true } = {}) {
  const g = new THREE.Group();
  const W = 4, D = 3.2, H = 2.5, RH = 1.35, B = .2;
  rbox(W + .14, B, D + .14, M.plinth, 0, B / 2, 0, g, .03);
  rbox(W, H, D, M.wall, 0, B + H / 2, 0, g, .03);
  // gables
  const sh = new THREE.Shape(); sh.moveTo(-D / 2, 0); sh.lineTo(D / 2, 0); sh.lineTo(0, RH); sh.closePath();
  const gm = mesh(new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }), M.wall, -W / 2, B + H, 0, g); gm.rotation.y = Math.PI / 2;
  // roof slabs, placed exactly on the slope
  const top = B + H, len = Math.hypot(D / 2, RH), th = Math.atan2(RH, D / 2), ov = .38, thk = .14, Ws = W + .5;
  const Ls = len + ov + .05, tc = (len + ov - .05) / 2;
  const slabs = [];
  for (const side of [1, -1]) {
    const s = V(0, -RH / len, side * D / 2 / len), n = V(0, D / 2 / len, side * RH / len);
    const c = V(0, top + RH, 0).addScaledVector(s, tc).addScaledVector(n, thk / 2);
    const slab = rbox(Ws, thk, Ls, M.roof, c.x, c.y, c.z, g, .03); slab.rotation.x = side * th;
    rbox(Ws + .02, thk + .05, .06, M.trim, 0, -.01, side * Ls / 2, slab, .015);           // fascia
    const gut = cyl(.055, .055, Ws, M.alu, 0, -.09, side * (Ls / 2 + .06), slab, 12); gut.rotation.z = Math.PI / 2;
    slabs.push(slab);
  }
  rbox(Ws + .04, .1, .26, M.roof, 0, top + RH + .1, 0, g, .03);                          // ridge cap
  // chimney through the back slab
  rbox(.42, 1.1, .42, M.wall, 1.15, top + RH - .15, -.65, g, .03); rbox(.52, .08, .52, M.roof, 1.15, top + RH + .44, -.65, g, .02);
  // PV array on the front slab (2 rows x 5, portrait)
  const front = slabs[0];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) pvModule(.78, 1.0, front, -1.64 + c * .82, thk / 2 + .07, -.55 + r * 1.04);
  // facade: windows, door, gable window
  windowUnit(.9, .95, g, -1.15, B + 1.35, D / 2);
  windowUnit(.9, .95, g, 1.2, B + 1.35, D / 2);
  windowUnit(.5, .5, g, W / 2, top + .5, 0, Math.PI / 2, false);
  rbox(.78, 1.62, .1, M.frame, 0, B + .82, D / 2 + .02, g, .02);
  rbox(.66, 1.52, .06, M.door, 0, B + .78, D / 2 + .06, g, .015);
  rbox(1.1, .06, .55, M.frame, 0, B + 1.86, D / 2 + .26, g, .02);                     // canopy
  rbox(1.0, .12, .5, M.plinth, 0, .06, D / 2 + .32, g, .02);                            // step
  windowUnit(.9, .95, g, W / 2, B + 1.35, -.55, Math.PI / 2);
  windowUnit(.9, .95, g, -W / 2, B + 1.35, .2, -Math.PI / 2);
  // annex: flat-roofed timber volume with large glazing
  const ax = W / 2 + .95;
  if (annex) {
    rbox(1.9, 2.05, 2.7, M.wood, ax, B + 1.02, .25, g, .02);
    rbox(2.06, .14, 2.86, M.roof, ax, B + 2.1, .25, g, .03);
    windowUnit(1.1, 1.55, g, ax - .27, B + .95, 1.6, 0);
  }
  const sideX = annex ? W / 2 + 1.9 : W / 2;
  if (battery) {                                                                            // home battery on the side wall
    const bx = annex ? ax + .62 : W / 2 + .11, bz = annex ? 1.71 : .55, ry = annex ? 0 : Math.PI / 2;
    const bt = new THREE.Group(); bt.position.set(bx, 0, bz); bt.rotation.y = ry; g.add(bt);
    rbox(.5, 1.1, .2, M.white, 0, .78, 0, bt, .05);
    rbox(.05, .5, .03, glow(0x22c47a, 2.4), 0, .88, .105, bt, .01);
  }
  if (heatPump) {
    const hp = new THREE.Group(); hp.position.set(-1.55, 0, D / 2 + .62); g.add(hp);
    rbox(1.0, .72, .4, M.white, 0, .46, 0, hp, .05);
    const fan = cyl(.25, .25, .04, M.grill, -.18, .46, .2, hp, 32); fan.rotation.x = Math.PI / 2;
    const ring = mesh(new THREE.TorusGeometry(.25, .018, 8, 32), M.alu, -.18, .46, .225, hp);
    for (let k = 0; k < 4; k++) { const sp = rbox(.5, .012, .012, M.alu, -.18, .46, .23, hp, 0); sp.rotation.z = k * Math.PI / 4; }
    for (const fx of [-.4, .4]) rbox(.08, .1, .36, M.darkMetal, fx, .05, 0, hp, .01);
    ring.castShadow = false;
  }
  if (ev && carport) {
    const cx = sideX + 1.7, cg = new THREE.Group(); cg.position.set(cx, 0, .25); g.add(cg);
    rbox(2.9, .04, 3.7, std({ color: 0xd6d1c7, roughness: .95 }), 0, .02, 0, cg, .01);   // driveway slab
    for (const sx of [-1.25, 1.25]) for (const sz of [-1.55, 1.55]) rbox(.11, 2.25, .11, M.darkMetal, sx, 1.125, sz, cg, .02);
    for (const sx of [-1.25, 1.25]) rbox(.12, .16, 3.4, M.darkMetal, sx, 2.25, 0, cg, .02);
    const roofp = rbox(2.85, .07, 3.55, M.darkMetal, 0, 2.36, 0, cg, .02); roofp.rotation.x = .06;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) pvModule(1.28, 1.08, roofp, -.66 + c * 1.32, .06, -1.13 + r * 1.13);
    const car = makeCar(); car.position.set(0, 0, -.05); cg.add(car);
    // wallbox + cable
    rbox(.12, .4, .3, M.white, sideX + .06, 1.05, 1.15, g, .04);
    rbox(.02, .12, .12, glow(0x22c47a, 2), sideX + .125, 1.12, 1.15, g, .01);
    const cable = new THREE.CatmullRomCurve3([V(sideX + .13, .95, 1.15), V(sideX + .45, .22, 1.1), V(cx - .7, .3, 1.0), V(cx - .6, .62, .75)]);
    mesh(new THREE.TubeGeometry(cable, 40, .03, 8), M.grill, 0, 0, 0, g);
  } else if (ev) {
    const car = makeCar(); car.position.set(sideX + 1.0, 0, .6); car.scale.setScalar(.95); g.add(car);
  }
  return g;
}

/* ---------------- renderer, lighting, post ---------------- */
function setup(cv, w, h, { bg, dark = false, ao = .4, bloom = 0 }) {
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(2); r.setSize(w, h, false);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = dark ? 1.0 : 1.05;
  const s = new THREE.Scene(); s.background = bg;
  const pm = new THREE.PMREMGenerator(r);
  s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = dark ? .7 : .75;
  return { r, s, post(cam) {
    const c = new EffectComposer(r); c.setPixelRatio(2); c.setSize(w, h);
    c.addPass(new RenderPass(s, cam));
    const g = new GTAOPass(s, cam, w, h);
    g.updateGtaoMaterial({ radius: ao, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 16 });
    g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    g.blendIntensity = dark ? .9 : 1; c.addPass(g);
    if (bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), bloom, .5, .92));
    c.addPass(new OutputPass()); c.render();
  } };
}
function sun(s, target, span, { k = 2.6, from = V(-7, 16, 11) } = {}) {
  s.add(new THREE.HemisphereLight(0xffffff, 0xcabfa8, .35));
  const d = new THREE.DirectionalLight(0xfff1dc, k);
  d.position.copy(target).add(from); d.target.position.copy(target);
  d.castShadow = true; d.shadow.mapSize.set(4096, 4096);
  Object.assign(d.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 90 });
  d.shadow.bias = -0.0004; d.shadow.normalBias = .02; d.shadow.radius = 5;
  s.add(d, d.target);
}
function ortho(w, h, fh, pos, look) {
  const a = w / h, c = new THREE.OrthographicCamera(-fh * a / 2, fh * a / 2, fh / 2, -fh / 2, .1, 160);
  c.position.copy(pos); c.lookAt(look); return c;
}

/* ---------------- phone: single home diorama ---------------- */
function phoneScene() {
  const cv = document.getElementById('house3d'); if (!cv) return;
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const bg = canvasTex(4, 256, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#fbf1dc'); gr.addColorStop(1, '#fdfbf7'); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
  const { r, s, post } = setup(cv, w, h, { bg, ao: .45 });
  const look = V(2.3, 2.0, .2);
  const cam = ortho(w, h, 10.6, look.clone().add(V(14, 11.5, 16)), look);
  sun(s, look, 10);
  // platform
  rbox(13.4, .5, 9.2, std({ color: 0xe7e0d2, roughness: 1 }), 2.1, -.25, .3, s, .22).castShadow = false;
  rbox(4.9, .06, 3.3, std({ color: 0xa6c886, roughness: 1 }), -2.0, .03, 2.9, s, .03);            // front lawn
  rbox(13.2, .06, 1.6, std({ color: 0xa6c886, roughness: 1 }), 2.1, .03, -3.9, s, .03);           // back lawn
  for (let i = 0; i < 4; i++) rbox(.6, .05, .42, std({ color: 0xd2cabb, roughness: 1 }), 0, .03, 2.15 + i * .62, s, .03);
  for (let i = 0; i < 6; i++) blob(.3 + (i % 3) * .04, M.leaf[i % 2], 6.0 + i * .5, .3, 4.5, s, .2);
  for (let i = 0; i < 3; i++) blob(.28, M.leaf[(i + 1) % 2], -4.0 + i * .45, .28, 4.35, s, .2);
  tree(-3.6, -3.6, 1.25, s); tree(-3.5, 1.6, .85, s, 1); tree(8.1, -3.4, 1.05, s); tree(-1.0, -3.9, .8, s, 1);
  for (let i = 0; i < 9; i++) rbox(.06, .5, .06, M.trim, -4.4 + i * .55, .25, 4.75, s, .02);
  rbox(4.5, .05, .04, M.trim, -2.2, .38, 4.75, s, .01);
  s.add(makeHouse());
  post(cam);
}

/* ---------------- console: whole microgrid ---------------- */
function flow(pts, rad, mat, parent, dots = 0) {
  const path = new THREE.CurvePath();
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  mesh(new THREE.TubeGeometry(path, 40 * pts.length, rad, 8, false), mat, 0, 0, 0, parent).castShadow = false;
  for (let i = 1; i <= dots; i++) mesh(new THREE.SphereGeometry(rad * 2.6, 14, 10), mat, ...path.getPointAt(i / (dots + 1)).toArray(), parent);
  return path;
}
function transformer(parent) {
  const t = new THREE.Group(); parent.add(t);
  const tank = std({ color: 0x8c979f, roughness: .45, metalness: .45 });
  rbox(3.2, .2, 2.6, std({ color: 0xb9b5ac, roughness: 1 }), 0, .1, 0, t, .04);
  rbox(1.7, 1.35, 1.1, tank, 0, .88, 0, t, .05);
  for (const sz of [-1, 1]) for (let i = 0; i < 8; i++) rbox(.05, 1.0, .32, tank, -.7 + i * .2, .8, sz * .72, t, .01);
  const cons = cyl(.17, .17, 1.2, tank, 0, 1.85, -.25, t, 18); cons.rotation.z = Math.PI / 2;
  for (let i = -1; i <= 1; i++) for (let k = 0; k < 4; k++) cyl(.09 - k * .005, .09, .08, M.insul, i * .48, 1.62 + k * .11, .2, t, 14);
  for (let i = 0; i < 4; i++) cyl(.04, .05, .32, M.white, -.45 + i * .3, 1.7, -.42, t, 10);
  for (let i = 0; i <= 10; i++) {                                                         // perimeter fence
    const a = i / 10;
    rbox(.05, .9, .05, M.metal, -1.55 + a * 3.1, .55, 1.25, t, .01); rbox(.05, .9, .05, M.metal, -1.55 + a * 3.1, .55, -1.25, t, .01);
  }
  for (const z of [-1.25, 1.25]) for (const y of [.35, .95]) rbox(3.1, .03, .03, M.metal, 0, y, z, t, 0);
  for (const x of [-1.55, 1.55]) for (const y of [.35, .95]) rbox(.03, .03, 2.5, M.metal, x, y, 0, t, 0);
  return t;
}
function turbine(parent) {
  const t = new THREE.Group(); parent.add(t);
  rbox(1.4, .2, 1.4, std({ color: 0xb9b5ac, roughness: 1 }), 0, .1, 0, t, .05);
  cyl(.13, .28, 7.4, M.white, 0, 3.8, 0, t, 28);
  const head = new THREE.Group(); head.position.y = 7.55; head.rotation.y = .35; t.add(head);
  rbox(.46, .44, 1.15, M.white, 0, 0, -.2, head, .18);
  const rotor = new THREE.Group(); rotor.position.z = .45; head.add(rotor);
  const sp = mesh(new THREE.ConeGeometry(.2, .42, 20), M.white, 0, 0, .14, rotor); sp.rotation.x = Math.PI / 2;
  const bs = new THREE.Shape(); bs.moveTo(-.1, 0); bs.quadraticCurveTo(-.17, .5, -.07, 3.3); bs.lineTo(.02, 3.4); bs.quadraticCurveTo(.16, .7, .1, 0); bs.closePath();
  const bg = new THREE.ExtrudeGeometry(bs, { depth: .03, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 2 });
  for (let k = 0; k < 3; k++) { const p = new THREE.Group(); p.rotation.z = k * 2 * Math.PI / 3 + .4; rotor.add(p); const b = mesh(bg, M.white, 0, .12, 0, p); b.rotation.y = .25; }
  return t;
}
function solarFarm(parent) {
  const f = new THREE.Group(); parent.add(f);
  rbox(8.6, .1, 6.2, std({ color: 0x3a4148, roughness: 1 }), 0, .05, 0, f, .05);
  for (let r = 0; r < 4; r++) {
    const z = -2.1 + r * 1.45;
    rbox(7.6, .06, .06, M.metal, 0, .55, z, f, .01);
    for (let c = 0; c < 7; c++) {
      const x = -3.3 + c * 1.1;
      rbox(.06, .6, .06, M.metal, x, .3, z + .18, f, .01); rbox(.06, .4, .06, M.metal, x, .2, z - .2, f, .01);
      const p = pvModule(1.04, .95, f, x, .62, z); p.rotation.x = .42;
    }
  }
  return f;
}
function container(parent) {
  const b = new THREE.Group(); parent.add(b);
  const shell = std({ color: 0xe4e8eb, roughness: .55, metalness: .1 });
  rbox(3.6, .16, 1.7, std({ color: 0xb9b5ac, roughness: 1 }), 0, .08, 0, b, .04);
  rbox(3.0, 1.35, 1.25, shell, 0, .84, 0, b, .04);
  for (const sz of [-1, 1]) for (let i = 0; i < 13; i++) rbox(.05, 1.2, .03, shell, -1.32 + i * .22, .84, sz * .635, b, .01);
  rbox(3.02, .1, 1.27, glow(0x34d399, 2.4), 0, 1.3, 0, b, .02);
  rbox(.22, .7, .9, M.white, 1.62, .7, 0, b, .04);
  const fan = cyl(.2, .2, .03, M.grill, 1.735, .75, 0, b, 24); fan.rotation.z = Math.PI / 2;
  return b;
}
function pylon(parent, h = 8) {
  const p = new THREE.Group(); parent.add(p);
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (k, y) => { const s = .75 - .55 * (y / h); return V(legs[k][0] * s, y, legs[k][1] * s); };
  for (let k = 0; k < 4; k++) beam(at(k, 0), at(k, h), .045, M.metal, p);
  for (let y = 0; y < h - .5; y += 1.3) for (let k = 0; k < 4; k++) { beam(at(k, y), at((k + 1) % 4, y + 1.3), .022, M.metal, p); beam(at((k + 1) % 4, y), at(k, y + 1.3), .022, M.metal, p); }
  for (const y of [h - 1.6, h - .3]) { rbox(2.8, .08, .08, M.metal, 0, y, 0, p, .01); for (const x of [-1.3, 1.3]) for (let k = 0; k < 4; k++) cyl(.07, .07, .05, M.white, x, y - .15 - k * .08, 0, p, 10); }
  return p;
}
function lamp(parent, x, z) {
  cyl(.035, .05, 1.6, M.darkMetal, x, .8, z, parent, 8); rbox(.32, .05, .1, M.darkMetal, x + .12, 1.6, z, parent, .02);
  rbox(.16, .03, .08, glow(0xffd9a0, 3), x + .2, 1.57, z, parent, .01);
}

function gridScene() {
  const cv = document.getElementById('grid3d'); if (!cv) return;
  const host = cv.parentElement, w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  const { r, s, post } = setup(cv, w, h, { bg: new THREE.Color(0x141a21), dark: true, ao: .5, bloom: .32 });
  const look = V(-.9, 4.6, -.2);
  const cam = ortho(w, h, 31.5, look.clone().add(V(6, 33, 30)), look);
  sun(s, look, 30, { k: 2.4, from: V(-12, 26, 16) });

  const C = { pos: 0x3ddc97, neg: 0xf5a524, blue: 0x4cc3ff, violet: 0xa78bfa, line: 0x51657a };
  // terrain
  rbox(48, .6, 31, std({ color: 0x1c252e, roughness: 1 }), -1.5, -.3, 0, s, .3).castShadow = false;
  const grass = std({ color: 0x24392f, roughness: 1 });
  rbox(26, .05, 5.2, grass, 7.6, .025, -9.9, s, .04); rbox(26, .05, 5.2, grass, 7.6, .025, 9.9, s, .04);
  const road = std({ color: 0x2b333c, roughness: .95 }), mark = std({ color: 0x6b7682, roughness: .9 });
  rbox(28, .05, 1.8, road, 6.6, .03, -6.3, s, .02); rbox(28, .05, 1.8, road, 6.6, .03, 6.3, s, .02); rbox(1.8, .05, 14.4, road, -6.5, .03, 0, s, .02);
  for (let i = 0; i < 14; i++) for (const z of [-6.3, 6.3]) rbox(.8, .02, .07, mark, -4.6 + i * 2, .065, z, s, 0);

  const labels = [], hx = [];
  // feeder backbone
  const lineM = glow(C.line, .6);
  flow([V(-6.5, .25, 0), V(-6.5, .25, -6.3), V(20.6, .25, -6.3)], .06, lineM, s);
  flow([V(-6.5, .25, 0), V(-6.5, .25, 6.3), V(20.6, .25, 6.3)], .06, lineM, s);

  // 20 homes
  GC.homes.forEach((hm, i) => {
    const row = i < 10 ? -1 : 1, col = i % 10;
    const x = -2.4 + col * 2.35, z = row * 9.4; hx[i] = x;
    const hasEv = hm.ev && hm.ev !== '—';
    const house = makeHouse({ ev: hasEv, battery: i % 3 !== 1, heatPump: false, annex: false, carport: false });
    house.scale.setScalar(.43); house.position.set(x - .3, .05, z);
    s.add(house);
    const c3 = hm.net >= 0 ? C.pos : C.neg;
    const pad = mesh(new THREE.RingGeometry(1.12, 1.2, 48), glow(c3, 1.1), x, .07, z, s); pad.rotation.x = -Math.PI / 2; pad.castShadow = false;
    flow([V(x, .25, row * 6.3), V(x, .25, z - row * 1.0)], .04, glow(c3, 1.6), s);
    if (['E03', 'E07', 'E11', 'E16'].includes(hm.id)) labels.push({ p: V(x, 1.9, z), html: `<b>${hm.id}</b><span style="color:${hm.net >= 0 ? '#3ddc97' : '#f5a524'}">${hm.net >= 0 ? '+' : ''}${hm.net.toFixed(1)}</span>`, cls: hm.id === 'E07' ? 'sel' : '' });
  });
  // trees and street lamps
  seed = 9;
  for (let i = 0; i < 11; i++) for (const z of [-12.1, 12.1]) tree(-3.6 + i * 2.35 + (rnd() - .5) * .6, z + (rnd() - .5) * .5, .55 + rnd() * .25, s, rnd() < .35 ? 1 : 0);
  [[-11, -11], [-12.5, -3.5], [-9.5, 10.8], [-21.5, -8], [-22, 5], [3, -1.5], [9.5, 2], [13.5, -1], [6, 1.2], [16.5, 1.8], [11.5, -2.2], [-3.5, -2.4], [-2.6, 2.6], [20.8, -2], [20.4, 2.5]].forEach(([x, z], k) => tree(x, z, .7 + (k % 3) * .12, s, k % 2));
  for (let i = 0; i < 6; i++) { lamp(s, -1.2 + i * 4.3, -7.45); lamp(s, -1.2 + i * 4.3, 7.45); }

  // transformer TR-1 (selected)
  const tr = transformer(s); tr.position.set(-6.5, 0, 0);
  const sel = mesh(new THREE.RingGeometry(2.25, 2.45, 64), glow(C.blue, 2.4), -6.5, .08, 0, s); sel.rotation.x = -Math.PI / 2; sel.castShadow = false;
  labels.push({ p: V(-6.5, 2.7, 0), html: `<b>TR-1</b><span style="color:#4cc3ff">%26</span>`, cls: 'asset' });

  // upstream pylon + overhead line
  const py = pylon(s); py.position.set(-20, 0, 0);
  const sag = new THREE.CatmullRomCurve3([V(-18.7, 6.25, 0), V(-13.5, 3.6, 0), V(-8.6, 2.3, 0), V(-6.5, 1.95, .2)]);
  mesh(new THREE.TubeGeometry(sag, 80, .05, 8), glow(C.blue, 2.2), 0, 0, 0, s).castShadow = false;
  for (let i = 1; i <= 4; i++) mesh(new THREE.SphereGeometry(.13, 12, 10), glow(C.blue, 2.6), ...sag.getPointAt(i / 5).toArray(), s);
  labels.push({ p: V(-20, 8.9, 0), html: `<b>OG</b><span>dağıtım şebekesi</span>`, cls: 'asset' });

  // wind turbine RES-1
  const wt = turbine(s); wt.position.set(-14.5, 0, -8.8);
  flow([V(-14.5, .25, -8.8), V(-14.5, .25, -3.2), V(-8.2, .25, -.7)], .06, glow(C.violet, 2.2), s, 3);
  labels.push({ p: V(-14.5, 11.4, -8.8), html: `<b>RES-1 · 30 kW</b><span style="color:#a78bfa">11,4 kW · 6 m/s</span>`, cls: 'asset' });

  // solar farm GES-1
  const ges = solarFarm(s); ges.position.set(-16.0, 0, 7.4);
  flow([V(-11.7, .25, 7.4), V(-10.2, .25, 7.4), V(-8.2, .25, .9)], .06, glow(C.neg, 2.2), s, 3);
  labels.push({ p: V(-16.0, 1.9, 7.4), html: `<b>GES-1 · 60 kWp</b><span style="color:#f5a524">34,8 kW</span>`, cls: 'asset' });

  // community battery
  const bat = container(s); bat.position.set(-11.2, 0, 3.2);
  flow([V(-9.4, .25, 3.2), V(-8.2, .25, .7)], .06, glow(C.pos, 2.2), s, 1);
  labels.push({ p: V(-11.2, 2.2, 3.2), html: `<b>BAT · 200 kWh</b><span style="color:#3ddc97">%64 ↑</span>`, cls: 'asset' });

  // sharing arc E03 -> E11
  const a = V((hx[2] ?? 2.3), 1.5, -8.2), b = V((hx[10] ?? -2.4), 1.5, 8.2);
  const arc = new THREE.CatmullRomCurve3([a, V((a.x + b.x) / 2 + .6, 4.6, 0), b]);
  const arcM = glow(C.pos, 2.8);
  mesh(new THREE.TubeGeometry(arc, 60, .07, 8), arcM, 0, 0, 0, s).castShadow = false;
  for (let i = 1; i <= 5; i++) mesh(new THREE.SphereGeometry(.16, 12, 10), arcM, ...arc.getPointAt(i / 6).toArray(), s).castShadow = false;
  const tip = mesh(new THREE.ConeGeometry(.22, .5, 16), arcM, b.x, b.y, b.z, s); tip.lookAt(arc.getPointAt(.97)); tip.rotateX(-Math.PI / 2);
  labels.push({ p: arc.getPointAt(.6).add(V(0, .6, 0)), html: `<b>E03 → E11</b><span style="color:#3ddc97">1,2 kWh · η 0,97</span>`, cls: 'flow' });

  post(cam);
  const lay = document.getElementById('labels3d');
  lay.innerHTML = labels.map(l => {
    const v = l.p.clone().project(cam), x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    return `<div class="lbl ${l.cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px">${l.html}</div>`;
  }).join('');
}

try { phoneScene(); } catch (e) { console.error(e); }
try { if (GC.view === 'grid') gridScene(); } catch (e) { console.error(e); }
window.__ready = true;
