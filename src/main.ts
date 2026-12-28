
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { buildEngine, type BuiltEngine } from './engine.js';
import { buildStudioEnvTexture } from './studio-env.js';
import { COMPONENTS, ENGINE_FACTS, componentById } from './parts-data.js';
import { SUBCOMPONENTS, SELECTABLE_IDS, componentByIdAny, infoDetailFor } from './component-info.js';
import { floorTexture, particleTexture } from './textures.js';
import './style.css';

const cfdDialog = document.querySelector<HTMLDialogElement>('#cfd')!;
document.getElementById('openCFD')!.onclick = async () => {
  cfdDialog.showModal();
  try {
    const { loadField } = await import('./cfd');
    await loadField();
  } catch {
    cfdDialog.querySelector<HTMLElement>('[role=status]')!.textContent =
      'Viewer unavailable. Reload to retry.';
  }
};

type Mode = 'explore' | 'teardown' | 'cross-section' | 'flow' | 'info';

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const params = new URLSearchParams(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = params.has('still');
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------- state ----------------
const state = {
  mode: 'explore' as Mode,
  t: 0.75, tTarget: 0.75,
  nacelleF: 0, explodeF: 0, compF: 0,
  nacelleTarget: 0, explodeTarget: 0, compTarget: 0,
  cut: 0, cutTarget: 0, // 0 off, 1 full section
  flow: 0, flowTarget: 0,
  playing: false,
  spinEnabled: false,
  selected: 'fan',
  spinAngle: { LP: 0, IP: 0, HP: 0 },
};
function factorsFor(t: number) {
  state.nacelleTarget = smooth(0.06, 0.28, t);
  state.explodeTarget = smooth(0.28, 0.75, t);
  state.compTarget = smooth(0.78, 1.0, t);
}
factorsFor(state.t);
state.nacelleF = state.nacelleTarget;
state.explodeF = state.explodeTarget;
state.compF = state.compTarget;

let needsRender = true;
let boundsDirty = true;
let insetDirty = true;
const markDirty = () => { needsRender = true; };

// ---------------- main renderer / scene ----------------
const canvas = $('#gl') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
// Fixed studio light. Camera motion, selections and field colors leave casters unchanged.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
canvas.addEventListener('webglcontextrestored', () => {
  renderer.shadowMap.needsUpdate = true;
  markDirty();
});
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
$('#app').prepend(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1017);
scene.fog = new THREE.Fog(0x0b1017, 13.5, 29);

scene.environment = buildStudioEnvTexture(renderer);
scene.environmentIntensity = 1.05;

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
const CAM_HOME = new THREE.Vector3(-6.0, 1.55, 12.1);
const TARGET_HOME = new THREE.Vector3(-0.08, -0.34, 0);
function homePos(): THREE.Vector3 {
  const aspect = innerWidth / Math.max(innerHeight, 1);
  const f = aspect >= 1.3 ? 1 : Math.min(2.3, Math.pow(1.3 / aspect, 0.9));
  return TARGET_HOME.clone().addScaledVector(CAM_HOME.clone().sub(TARGET_HOME), f);
}
camera.position.copy(homePos());

const controls = new OrbitControls(camera, canvas);
controls.target.copy(TARGET_HOME);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 3.2;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.62;
controls.addEventListener('change', markDirty);

// Studio aerospace lighting: warm key + cool intake rim + crisp rear rim + dark ambient
const key = new THREE.DirectionalLight(0xffe4c4, 2.75);
key.position.set(5.2, 7.5, 4.8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -6.5; key.shadow.camera.right = 6.5;
key.shadow.camera.top = 4.5; key.shadow.camera.bottom = -3.8;
key.shadow.camera.far = 24; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key);

const coolFront = new THREE.DirectionalLight(0x88bfff, 1.35);
coolFront.position.set(-7.5, 2.8, 6.2);
scene.add(coolFront);

const rearRim = new THREE.DirectionalLight(0xd6e6ff, 1.55);
rearRim.position.set(-1.5, 4.2, -6.5);
scene.add(rearRim);

const fill = new THREE.DirectionalLight(0x7fa3cf, 0.55);
fill.position.set(-5.5, 2.0, -4.5);
scene.add(fill);

scene.add(new THREE.AmbientLight(0x28384d, 0.42));

// Deep specular aerospace hangar floor with subtle bay markings (fades into fog — no grey horizon band or side-view glare)
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(42, 64),
  new THREE.MeshStandardMaterial({
    map: floorTexture(),
    color: 0x080c12,
    metalness: 0.12,
    roughness: 0.64,
    envMapIntensity: 0.18,
  }),
);
floor.rotation.x = -Math.PI / 2; floor.position.y = -2.76; floor.receiveShadow = true;
scene.add(floor);

// ---------------- engine ----------------
const built: BuiltEngine = buildEngine({ detail: 'high' });
scene.add(built.group);

// Local warm glow light attached to the combustor module (casts realistic amber
// light onto adjacent HPC/HPT hardware and subtly pools on the dark floor)
const combustorLight = new THREE.PointLight(0xff7a22, 3.2, 6.5, 1.7);
combustorLight.position.set(0.55, 0.0, 0.35);
const combMod = built.modules.get('combustor');
if (combMod) combMod.group.add(combustorLight); else scene.add(combustorLight);

// labels anchored to real module anchors, moving with the modules
const labelObjs = new Map<string, CSS2DObject>();
const labelSizes = new Map<string, { w: number; h: number }>();
for (const comp of COMPONENTS) {
  if (comp.id === 'stand' || comp.id === 'shafts' || comp.id === 'accessory' || comp.id === 'nacelle' || comp.id === 'ogv') continue;
  const mod = built.modules.get(comp.id); if (!mod) continue;
  const el = document.createElement('div');
  el.className = 'lbl'; el.textContent = comp.label;
  el.addEventListener('click', () => select(comp.id, true));
  const obj = new CSS2DObject(el);
  obj.position.set(...comp.anchor);
  obj.center.set(0.5, 1);
  mod.group.add(obj);
  labelObjs.set(comp.id, obj);
}
function measureLabels() {
  for (const [id, obj] of labelObjs) {
    const el = obj.element as HTMLElement;
    const w = el.offsetWidth || 110;
    const h = el.offsetHeight || 26;
    labelSizes.set(id, { w, h });
  }
}
const labelsVisible = (v: boolean) => { for (const o of labelObjs.values()) o.visible = v; };

// Screen-space de-overlap using cached label dimensions (zero per-frame DOM reflow!)
const _pv = new THREE.Vector3();
function resolveLabelCollisions(baseVisible: boolean) {
  if (!baseVisible) return;
  const order = [...labelObjs.entries()].sort((a, b) =>
    (a[0] === state.selected ? 0 : 1) - (b[0] === state.selected ? 0 : 1));
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const [id, obj] of order) {
    obj.getWorldPosition(_pv); _pv.project(camera);
    if (_pv.z > 1 || _pv.x < -1.05 || _pv.x > 1.05) { obj.visible = false; continue; }
    const sz = labelSizes.get(id);
    const w = sz ? sz.w : 110, h = sz ? sz.h : 26;
    const cx = (_pv.x * 0.5 + 0.5) * innerWidth, cy = (-_pv.y * 0.5 + 0.5) * innerHeight;
    const r = { x0: cx - w / 2 - 2, x1: cx + w / 2 + 2, y0: cy - h - 6, y1: cy + 2 };
    const hit = placed.some(p => r.x0 < p.x1 && r.x1 > p.x0 && r.y0 < p.y1 && r.y1 > p.y0);
    obj.visible = !hit;
    if (!hit) placed.push(r);
  }
}

// airflow particles: bypass (blue, annulus) + core (amber, through the core)
const glowTex = particleTexture();
function makeFlowPoints(count: number, core: boolean) {
  const geo = new THREE.BufferGeometry();
  const posArr = new Float32Array(count * 3);
  const seedArr = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { seedArr[i * 2] = Math.random(); seedArr[i * 2 + 1] = Math.random() * Math.PI * 2; }
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  const mat = new THREE.PointsMaterial({
    color: core ? 0xffa038 : 0x6cb8ff,
    size: core ? 0.11 : 0.095,
    map: glowTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.visible = false;
  pts.userData = { seedArr, core, count };
  scene.add(pts);
  return pts;
}
const bypassPts = makeFlowPoints(900, false);
const corePts = makeFlowPoints(550, true);
function updateFlow(pts: THREE.Points, time: number, speed: number) {
  const { seedArr, core, count } = pts.userData as { seedArr: Float32Array; core: boolean; count: number };
  const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  for (let i = 0; i < count; i++) {
    const u = (seedArr[i * 2] + time * speed * (core ? 0.16 : 0.11)) % 1;
    const x = -2.45 + u * 4.95;
    const ang = seedArr[i * 2 + 1] + u * (core ? 2.2 : 0.7);
    let r: number;
    if (core) {
      const base = x < -0.4 ? 0.47 : x < 0.3 ? 0.32 : x < 0.85 ? 0.30 : 0.36 + (x - 0.85) * 0.10;
      r = base - 0.085 + ((i * 37) % 10) / 10 * 0.15;
    } else {
      r = 0.78 + ((i * 53) % 10) / 10 * 0.55;
    }
    arr[i * 3] = x; arr[i * 3 + 1] = Math.cos(ang) * r; arr[i * 3 + 2] = Math.sin(ang) * r;
  }
  attr.needsUpdate = true;
}

// ---------------- lazy cutaway inset (desktop/tablet only; zero WebGL ctx on mobile) ----------------
const insetCanvas = $('#insetCanvas') as HTMLCanvasElement;
interface InsetRuntime {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  built: BuiltEngine;
  cam: THREE.PerspectiveCamera;
}
let inset: InsetRuntime | null = null;
let insetAzimuth = 0;

function placeInsetCam() {
  if (!inset) return;
  const r = 6.5;
  inset.cam.position.set(Math.sin(insetAzimuth) * r * 0.55, 0.55, Math.cos(insetAzimuth) * r);
  inset.cam.lookAt(0, -0.35, 0);
  insetDirty = true;
}

function ensureInset(): InsetRuntime | null {
  if (insetCanvas.clientWidth <= 0) return null;
  if (inset) return inset;
  const r = new THREE.WebGLRenderer({ canvas: insetCanvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.15;
  r.localClippingEnabled = true;
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x0e1621);
  const b = buildEngine({ detail: 'inset' });
  sc.add(b.group);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.02);
  for (const m of b.allMats) m.clippingPlanes = [plane];
  const cam = new THREE.PerspectiveCamera(36, 1.6, 0.1, 60);
  const ikey = new THREE.DirectionalLight(0xfff0dd, 2.55); ikey.position.set(4, 6, 5); sc.add(ikey);
  const irim = new THREE.DirectionalLight(0x88bfff, 1.1); irim.position.set(-5, 2, 4); sc.add(irim);
  sc.add(new THREE.AmbientLight(0x33455c, 0.65));
  sc.environment = buildStudioEnvTexture(r);
  sc.environmentIntensity = 0.9;
  applyFactors(b, 0, 0, 0);
  inset = { renderer: r, scene: sc, built: b, cam };
  placeInsetCam();
  const iw = insetCanvas.clientWidth || 312, ih = insetCanvas.clientHeight || 162;
  r.setSize(iw, ih, false);
  cam.aspect = iw / ih; cam.updateProjectionMatrix();
  insetDirty = true;
  return inset;
}

$('#insetPrev').addEventListener('click', () => { insetAzimuth -= 0.5; placeInsetCam(); markDirty(); });
$('#insetNext').addEventListener('click', () => { insetAzimuth += 0.5; placeInsetCam(); markDirty(); });

// main cutaway plane (front half removed when active)
const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1.8);
for (const m of built.allMats) m.clippingPlanes = [cutPlane];

// ---------------- selection / info panel ----------------
const savedEmissive = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();
const partMatsCache = new Map<string, THREE.MeshStandardMaterial[]>();
function collectMats(id: string): THREE.MeshStandardMaterial[] {
  const cached = partMatsCache.get(id);
  if (cached) return cached;
  const mod = built.modules.get(id);
  if (mod) {
    const list = Object.values(mod.materials) as THREE.MeshStandardMaterial[];
    partMatsCache.set(id, list);
    return list;
  }
  const set = new Set<THREE.MeshStandardMaterial>();
  built.group.traverse(o => {
    if (o.userData.partId === id) o.traverse(n => {
      const mm = (n as THREE.Mesh).material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[] | undefined;
      if (Array.isArray(mm)) mm.forEach(x => { if (x && 'emissive' in x) set.add(x); });
      else if (mm && 'emissive' in mm) set.add(mm);
    });
  });
  const list = [...set];
  partMatsCache.set(id, list);
  return list;
}

const hoverSaved = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();
let hoverId: string | null = null;
function clearHoverHighlight() {
  for (const [mat, sv] of hoverSaved) { if (!savedEmissive.has(mat)) { mat.emissive.setHex(sv.hex); mat.emissiveIntensity = sv.intensity; } }
  hoverSaved.clear();
}
function applyHoverHighlight(id: string | null) {
  if (id === hoverId) return;
  clearHoverHighlight();
  hoverId = id;
  if (!id || id === state.selected) { markDirty(); return; }
  for (const m of collectMats(id)) {
    if (savedEmissive.has(m) || hoverSaved.has(m)) continue;
    hoverSaved.set(m, { hex: m.emissive.getHex(), intensity: m.emissiveIntensity });
    m.emissive.setHex(0x3d6ea8); m.emissiveIntensity = 0.28;
  }
  markDirty();
}
function setHighlight(id: string | null) {
  clearHoverHighlight();
  for (const [mat, s] of savedEmissive) { mat.emissive.setHex(s.hex); mat.emissiveIntensity = s.intensity; }
  savedEmissive.clear();
  if (!id) { markDirty(); return; }
  const mod = built.modules.get(id);
  const mats = collectMats(id);
  if (!mats.length) return;
  for (const m of mats) {
    const sm = m as THREE.MeshStandardMaterial;
    if (!savedEmissive.has(sm)) savedEmissive.set(sm, { hex: sm.emissive.getHex(), intensity: sm.emissiveIntensity });
    if (id !== 'combustor' && mod?.id !== 'combustor') { sm.emissive.setHex(0x285480); sm.emissiveIntensity = 0.20; }
    else { sm.emissive.setHex(0xff6a00); sm.emissiveIntensity = 1.4; }
  }
  markDirty();
}

function renderInfoFacts() {
  $('#infoKicker').textContent = 'Engine overview';
  $('#infoName').textContent = 'Rolls-Royce Trent 1000';
  $('#collapsedTitle').textContent = 'Rolls-Royce Trent 1000';
  $('#infoSpool').textContent = 'Three-shaft high-bypass turbofan · educational model';
  const blurbEl = $('#infoBlurb');
  blurbEl.textContent = 'An independent educational teardown built from published Trent 1000 data (see sources in ENGINE.md and docs/ASSETS.md). S3 denotes illustrative design choices. Component confidence does not certify individual dimensions or materials. Not affiliated with or endorsed by Rolls-Royce plc.';
  blurbEl.style.display = '';
  for (const sel of ['#infoFunc', '#infoPrinciple', '#infoPosition', '#infoMaterial']) $(sel).textContent = '—';
  $('#infoSpecs').innerHTML = ENGINE_FACTS.map(f => `<div class="row"><dt>${f.label}</dt><dd>${f.value}</dd></div>`).join('');
  $('#infoMeta').textContent = 'Independent educational model · not affiliated with Rolls-Royce plc · Sources S1–S2';
}
function renderInfoComponent(id: string) {
  const c = componentByIdAny(id); if (!c) return;
  const d = infoDetailFor(id);
  $('#infoKicker').textContent = 'Selected component';
  $('#infoName').textContent = c.name;
  $('#collapsedTitle').textContent = c.name;
  $('#infoSpool').textContent = c.spool;
  const blurbEl = $('#infoBlurb');
  if (d?.func && c.blurb.trim() === d.func.trim()) { blurbEl.textContent = ''; blurbEl.style.display = 'none'; }
  else { blurbEl.textContent = c.blurb; blurbEl.style.display = ''; }
  const set = (sel: string, v: string | undefined) => { const el = $(sel); el.textContent = v ?? '—'; el.parentElement?.removeAttribute('hidden'); };
  set('#infoFunc', d?.func); set('#infoPrinciple', d?.principle); set('#infoPosition', d?.position); set('#infoMaterial', d?.material);
  const specs = d?.material ? c.specs.filter(f => f.label.toLowerCase() !== 'material') : c.specs;
  $('#infoSpecs').innerHTML = specs.map(f => `<div class="row"><dt>${f.label}</dt><dd>${f.value}</dd></div>`).join('');
  $('#infoMeta').textContent = `Confidence: ${c.confidence} · Sources ${c.sources.join(', ')}`;
}

let camTargetGoal: THREE.Vector3 | null = null;
function select(id: string, focus = false) {
  leaveDuct();
  state.selected = id;
  setHighlight(id);
  for (const [lid, obj] of labelObjs) (obj.element as HTMLElement).classList.toggle('selected', lid === id);
  if (focus) {
    const c = componentByIdAny(id);
    if (c) {
      const m = built.modules.get(id) ?? built.modules.get(c.parent);
      const x = c.anchor[0] + (m ? m.group.position.x : 0);
      camTargetGoal = new THREE.Vector3(x * 0.55, c.anchor[1] * 0.28, 0);
    }
  }
  renderInfoComponent(id);
  markDirty();
}

// ---------------- picking: bounding-box pre-filtered raycasting + hover ----------------
const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const moduleBounds = new Map<string, THREE.Box3>();
for (const id of built.modules.keys()) moduleBounds.set(id, new THREE.Box3());

function updateModuleBounds() {
  built.group.updateMatrixWorld(true);
  for (const [id, mod] of built.modules) {
    moduleBounds.get(id)!.setFromObject(mod.group).expandByScalar(0.15);
  }
  boundsDirty = false;
}

function pickComponent(clientX: number, clientY: number): string | null {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  _ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  if (boundsDirty) updateModuleBounds();

  // Coarse bounding-box pre-filter skips non-intersected modules in O(1)
  const candidates: THREE.Object3D[] = [];
  for (const [id, box] of moduleBounds) {
    if (raycaster.ray.intersectsBox(box)) {
      const mod = built.modules.get(id);
      if (mod) candidates.push(mod.group);
    }
  }
  if (!candidates.length) return null;
  const hits = raycaster.intersectObjects(candidates, true);
  for (const h of hits) {
    let o: THREE.Object3D | null = h.object;
    while (o && !o.userData.partId) o = o.parent;
    if (o?.userData.partId) return o.userData.partId as string;
  }
  return null;
}

const hoverTip = $('#hoverTip');
let hoverTimer = 0;
function showTip(id: string, x: number, y: number, stickyMs = 0) {
  const c = componentByIdAny(id); if (!c) return;
  hoverTip.textContent = c.name;
  hoverTip.style.display = 'block';
  const tw = hoverTip.offsetWidth || 120;
  const th = hoverTip.offsetHeight || 28;
  const lx = Math.min(Math.max(8, x + 14), innerWidth - tw - 10);
  const ly = Math.min(Math.max(8, y + 16), innerHeight - th - 10);
  hoverTip.style.left = `${lx}px`; hoverTip.style.top = `${ly}px`;
  clearTimeout(hoverTimer);
  if (stickyMs > 0) hoverTimer = window.setTimeout(hideTip, stickyMs);
}
function hideTip() { hoverTip.style.display = 'none'; }
let pointerXY: [number, number] | null = null;
let hoverDirty = false;
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  pointerXY = [e.clientX, e.clientY];
  hoverDirty = true;
  if (hoverId) showTip(hoverId, e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => { applyHoverHighlight(null); canvas.style.cursor = ''; hideTip(); pointerXY = null; });
let downPos: [number, number] | null = null;
canvas.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!downPos) return;
  const dx = e.clientX - downPos[0], dy = e.clientY - downPos[1];
  downPos = null;
  if (dx * dx + dy * dy > 36) return;
  const id = pickComponent(e.clientX, e.clientY);
  if (id) {
    select(id, true);
    canvas.style.cursor = 'pointer';
    showTip(id, e.clientX, e.clientY, 1800);
  }
});

// ---------------- camera presets ----------------
let camGoal: { pos: THREE.Vector3; tgt: THREE.Vector3 } | null = null;
function goCamera(name: string) {
  const views: Record<string, [THREE.Vector3, THREE.Vector3]> = {
    home: [homePos(), TARGET_HOME],
    front: [new THREE.Vector3(-8.4, 0.7, 2.6), new THREE.Vector3(-1.4, 0, 0)],
    side: [new THREE.Vector3(0.1, 0.7, 10.6), new THREE.Vector3(0.1, -0.32, 0)],
    rear: [new THREE.Vector3(8.4, 1.5, 4.6), new THREE.Vector3(1.2, 0, 0)],
    top: [new THREE.Vector3(0.4, 9.8, 0.8), new THREE.Vector3(0.2, 0, 0)],
  };
  const v = views[name] ?? views.home;
  camGoal = { pos: v[0], tgt: v[1] };
  if (still || reducedMotion) { camera.position.copy(v[0]); controls.target.copy(v[1]); camGoal = null; }
  markDirty();
}

// ---------------- modes ----------------
const rangeEl = $('#timelineRange') as HTMLInputElement;
function syncTimelineUI() {
  const pct = Math.round(state.tTarget * 100);
  rangeEl.value = String(Math.round(state.tTarget * 1000));
  rangeEl.style.setProperty('--fill', `${pct}%`);
  const stops = [0, 0.25, 0.5, 0.75, 1];
  let nearest = 0, best = 1e9;
  stops.forEach((s, i) => { const d = Math.abs(s - state.tTarget); if (d < best) { best = d; nearest = i; } });
  document.querySelectorAll('#timelineStops button').forEach((b, i) => b.classList.toggle('active', i === nearest && best < 0.09));
}
const ductPanel = document.querySelector<HTMLElement>('#duct')!;
let releaseDuct: (()=>void)|undefined;
function leaveDuct() {
  if (releaseDuct) {
    insetDirty=true;
    floor.visible=true;
    renderer.toneMappingExposure=1.18;
    built.modules.get('stand')!.group.visible=true;
    renderer.shadowMap.needsUpdate=true;
  }
  releaseDuct?.();
  releaseDuct = undefined;
  ductPanel.hidden = true;
  document.body.classList.remove('duct-active');
}
document.getElementById('enterDuct')!.onclick = async () => {
  const viewer = await import('./duct-view');
  if (!cfdDialog.open) return;
  cfdDialog.close();
  setMode('cross-section',true);
  state.cut=1;
  (document.querySelector("#viewSelect") as HTMLSelectElement).value="cutaway";
  state.flow=0;
  camGoal=camTargetGoal=null;
  floor.visible=false;
  built.modules.get('stand')!.group.visible=false;
  renderer.toneMappingExposure=.83;
  camera.position.set(-2.55,1.55,camera.aspect<.8?11:7.3);
  controls.target.set(camera.aspect<.8?0:.42,camera.aspect<.8?-.55:0,0);
  controls.update();
  ductPanel.hidden=false;
  document.body.classList.add('duct-active');
  releaseDuct=viewer.attach(scene,markDirty);
};
document.getElementById('exitDuct')!.onclick=leaveDuct;

function setTimeline(t: number, instant = false) {
  leaveDuct();
  state.tTarget = clamp01(t);
  factorsFor(state.tTarget);
  if (instant || reducedMotion) {
    state.t = state.tTarget;
    state.nacelleF = state.nacelleTarget; state.explodeF = state.explodeTarget; state.compF = state.compTarget;
    applyFactors(built, state.nacelleF, state.explodeF, state.compF);
  }
  boundsDirty = true;
  syncTimelineUI();
  markDirty();
}

function setMode(mode: Mode, instant = false) {
  leaveDuct();
  state.mode = mode;
  document.getElementById('illustration')!.hidden = mode !== 'flow';
  document.querySelectorAll('.modes button[data-mode]').forEach(b => {
    const on = (b as HTMLElement).dataset.mode === mode;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
  });
  state.cutTarget = 0; state.flowTarget = 0;
  labelsVisible(true);
  $('#app').classList.remove('labels-hidden');
  stopPlay();
  switch (mode) {
    case 'explore':
      setTimeline(0.75, instant); goCamera('home');
      break;
    case 'teardown':
      setTimeline(0, instant); goCamera('home');
      startPlay();
      break;
    case 'cross-section': {
      setTimeline(0, instant);
      state.cutTarget = 1;
      goCamera('side');
      break;
    }
    case 'flow':
      setTimeline(0.30, instant);
      state.flowTarget = 1;
      goCamera('home');
      break;
    case 'info':
      setTimeline(0.38, instant);
      goCamera('home');
      renderInfoFacts();
      setHighlight(null);
      break;
  }
  if (mode !== 'info') renderInfoComponent(state.selected);
  updateCombustorGlow();
  markDirty();
}
function updateCombustorGlow() {
  const base = state.mode === 'flow' ? 1.1 : state.mode === 'cross-section' ? 0.72 : 0.42 + state.explodeF * 0.36;
  for (const m of built.combustorMats) if (state.selected !== 'combustor') m.emissiveIntensity = base;
  if (!ductPanel.hidden) { combustorLight.intensity=0; return; }
  combustorLight.intensity = state.mode === 'flow' ? 4.8 : 2.2 + state.explodeF * 2.0;
}

document.querySelectorAll('.modes button[data-mode]').forEach(b => b.addEventListener('click', () => setMode((b as HTMLElement).dataset.mode as Mode)));
addEventListener('keydown', e => {
  if (cfdDialog.open) return;
  const modes: Mode[] = ['explore', 'teardown', 'cross-section', 'flow', 'info'];
  const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
  if (idx >= 0 && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement)) setMode(modes[idx]);
  if (e.key === 'Escape') { leaveDuct(); camGoal = null; camTargetGoal = null; }
});

($('#viewSelect') as HTMLSelectElement).addEventListener('change', e => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === 'exploded') setMode('explore');
  else if (v === 'assembled') { setTimeline(0); state.cutTarget = 0; goCamera('home'); }
  else if (v === 'cutaway') setMode('cross-section');
  else { state.cutTarget = v === 'side' ? state.cutTarget : 0; goCamera(v); }
});
const spinBtn = $('#spinBtn') as HTMLButtonElement;
function syncSpinUI() {
  const on = state.spinEnabled && !reducedMotion && !still;
  spinBtn.classList.toggle('active', on);
  spinBtn.setAttribute('aria-pressed', String(on));
  if (reducedMotion) {
    spinBtn.disabled = true;
    spinBtn.title = 'Rotor animation disabled (prefers-reduced-motion)';
  }
}
function setSpin(on: boolean) {
  state.spinEnabled = Boolean(on) && !reducedMotion;
  syncSpinUI();
  if (state.spinEnabled) { markDirty(); insetDirty = true; }
}
spinBtn.addEventListener('click', () => setSpin(!state.spinEnabled));
syncSpinUI();

$('#fullscreenBtn').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => undefined);
});
$('#panelToggle').addEventListener('click', () => {
  const p = $('#infoPanel'); p.classList.toggle('collapsed');
  $('#panelToggle').setAttribute('aria-expanded', String(!p.classList.contains('collapsed')));
});

// timeline wiring
rangeEl.addEventListener('input', () => { stopPlay(); setTimeline(Number(rangeEl.value) / 1000); });
document.querySelectorAll('#timelineStops button').forEach(b =>
  b.addEventListener('click', () => { stopPlay(); setTimeline(Number((b as HTMLElement).dataset.stop)); }));

const playBtn = $('#playBtn');
function startPlay() {
  if (state.tTarget >= 0.999) setTimeline(0);
  state.playing = true;
  playBtn.setAttribute('aria-pressed', 'true'); playBtn.setAttribute('aria-label', 'Pause teardown animation');
  $('#playIcon').hidden = true; $('#pauseIcon').hidden = false;
  markDirty();
}
function stopPlay() {
  state.playing = false;
  playBtn.setAttribute('aria-pressed', 'false'); playBtn.setAttribute('aria-label', 'Play teardown animation');
  $('#playIcon').hidden = false; $('#pauseIcon').hidden = true;
}
playBtn.addEventListener('click', () => state.playing ? stopPlay() : startPlay());

// ---------------- apply timeline state to transforms ----------------
function applyFactors(builtE: BuiltEngine, nac: number, exp: number, comp: number) {
  if (builtE === built) renderer.shadowMap.needsUpdate = true;
  for (const mod of builtE.modules.values()) {
    const c = componentById(mod.id);
    const oy = c ? c.explodedOffset[1] : 0;
    mod.group.position.set(
      mod.basePos.x + mod.offsetX * exp,
      mod.basePos.y + oy * exp,
      mod.basePos.z,
    );
    for (const ex of mod.extras) {
      const f = ex.when === 'nacelle' ? nac : ex.when === 'explode' ? exp : comp;
      ex.obj.position.copy(ex.base).addScaledVector(ex.dir, f);
    }
  }
}
applyFactors(built, state.nacelleTarget, state.explodeTarget, state.compTarget);

// initial selection + URL params (used by screenshot automation)
select(state.selected);
syncTimelineUI();
const startMode = params.get('mode') as Mode | null;
if (startMode && ['explore', 'teardown', 'cross-section', 'flow', 'info'].includes(startMode)) setMode(startMode, true);
if (params.has('t')) setTimeline(Number(params.get('t')), true);
if (params.has('view')) goCamera(params.get('view')!);
if (params.has('select')) select(params.get('select')!, false);
if (still) {
  state.t = state.tTarget; state.nacelleF = state.nacelleTarget;
  state.explodeF = state.explodeTarget; state.compF = state.compTarget;
  state.cut = state.cutTarget; state.flow = state.flowTarget;
  applyFactors(built, state.nacelleF, state.explodeF, state.compF);
  boundsDirty = true;
}

// ---------------- resize ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.8 ? 58 : camera.aspect < 1.05 ? 50 : camera.aspect < 1.4 ? 44 : 40;
  camera.updateProjectionMatrix();
  labelRenderer.setSize(w, h);
  const ins = ensureInset();
  if (ins && insetCanvas.clientWidth > 0) {
    const iw = insetCanvas.clientWidth, ih = insetCanvas.clientHeight;
    ins.renderer.setSize(iw, ih, false);
    ins.cam.aspect = iw / ih; ins.cam.updateProjectionMatrix();
    insetDirty = true;
  }
  measureLabels();
  markDirty();
}
addEventListener('resize', resize);
resize();

// ---------------- loop (hidden-tab pause + on-demand when still/reducedMotion) ----------------
const clock = new THREE.Clock();
let elapsed = 0;
let frameCount = 0;
let firstFrameDone = false;
let hidden = document.hidden;

document.addEventListener('visibilitychange', () => {
  hidden = document.hidden;
  if (!hidden) { clock.getDelta(); markDirty(); }
});

function tick() {
  requestAnimationFrame(tick);
  if (hidden || cfdDialog.open) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  frameCount++;

  if (state.playing) {
    const nt = state.tTarget + dt / 7;
    if (nt >= 1) { setTimeline(1); stopPlay(); } else setTimeline(nt);
  }

  const eps = 1e-4;
  const animatingFactors =
    Math.abs(state.tTarget - state.t) > eps ||
    Math.abs(state.nacelleTarget - state.nacelleF) > eps ||
    Math.abs(state.explodeTarget - state.explodeF) > eps ||
    Math.abs(state.compTarget - state.compF) > eps ||
    Math.abs(state.cutTarget - state.cut) > eps ||
    Math.abs(state.flowTarget - state.flow) > eps;

  if (animatingFactors) {
    const k = reducedMotion || still ? 1 : 1 - Math.exp(-dt * 5);
    state.t += (state.tTarget - state.t) * k;
    state.nacelleF += (state.nacelleTarget - state.nacelleF) * k;
    state.explodeF += (state.explodeTarget - state.explodeF) * k;
    state.compF += (state.compTarget - state.compF) * k;
    state.cut += (state.cutTarget - state.cut) * k;
    state.flow += (state.flowTarget - state.flow) * k;
    applyFactors(built, state.nacelleF, state.explodeF, state.compF);
    boundsDirty = true;
    needsRender = true;
  }

  const spinning = !reducedMotion && !still && (state.spinEnabled || state.playing || state.mode === 'flow');
  if (spinning) {
    renderer.shadowMap.needsUpdate = true;
    const base = (state.mode === 'flow' ? 2.6 : state.playing ? 1.2 : 0.45) * dt;
    state.spinAngle.LP += base * (2683 / 2683);
    state.spinAngle.IP += base * (8937 / 2683);
    state.spinAngle.HP -= base * (13391 / 2683);
    for (const g of built.rotors.LP) g.rotation.x = state.spinAngle.LP;
    for (const g of built.rotors.IP) g.rotation.x = state.spinAngle.IP;
    for (const g of built.rotors.HP) g.rotation.x = state.spinAngle.HP;
    if (inset) {
      for (const g of inset.built.rotors.LP) g.rotation.x = state.spinAngle.LP;
      for (const g of inset.built.rotors.IP) g.rotation.x = state.spinAngle.IP;
      for (const g of inset.built.rotors.HP) g.rotation.x = state.spinAngle.HP;
    }
    needsRender = true;
  }

  const showFlow = state.flow > 0.02;
  bypassPts.visible = showFlow; corePts.visible = showFlow;
  if (showFlow && (!still || needsRender)) {
    (bypassPts.material as THREE.PointsMaterial).opacity = 0.88 * state.flow;
    (corePts.material as THREE.PointsMaterial).opacity = 0.96 * state.flow;
    updateFlow(bypassPts, still ? 0 : elapsed, 1);
    updateFlow(corePts, still ? 0 : elapsed, 1);
    needsRender = true;
  }

  if (camGoal) {
    camera.position.lerp(camGoal.pos, 1 - Math.exp(-dt * 3.2));
    controls.target.lerp(camGoal.tgt, 1 - Math.exp(-dt * 3.2));
    if (camera.position.distanceTo(camGoal.pos) < 0.02) camGoal = null;
    needsRender = true;
  } else if (camTargetGoal) {
    controls.target.lerp(camTargetGoal, 1 - Math.exp(-dt * 3));
    if (controls.target.distanceTo(camTargetGoal) < 0.02) camTargetGoal = null;
    needsRender = true;
  }
  controls.update();

  if (hoverDirty && pointerXY && !state.playing) {
    hoverDirty = false;
    const hid = pickComponent(pointerXY[0], pointerXY[1]);
    applyHoverHighlight(hid);
    canvas.style.cursor = hid ? 'pointer' : '';
    if (hid) showTip(hid, pointerXY[0], pointerXY[1]); else hideTip();
  }

  if (needsRender) {
    needsRender = false;
    const lv = state.explodeF > 0.18 || state.mode === 'info' || state.mode === 'teardown';
    labelsVisible(lv);
    resolveLabelCollisions(lv);
    cutPlane.constant = 1.8 - state.cut * 1.82;
    updateCombustorGlow();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    if (!firstFrameDone) {
      firstFrameDone = true;
      measureLabels();
      const loader = document.getElementById('loader');
      if (loader) loader.classList.add('ready');
    }
  }

  // Inset cutaway: render at 30fps while spinning, or on-demand when rotated/still
  if (ductPanel.hidden && inset && insetCanvas.clientWidth > 0 && (insetDirty || (spinning && frameCount % 2 === 0))) {
    insetDirty = false;
    inset.renderer.render(inset.scene, inset.cam);
  }
}
controls.addEventListener('start', () => { camGoal = null; camTargetGoal = null; });
tick();

// test/verification hook (documented in README.md)
(window as unknown as { __app: unknown }).__app = {
  state,
  select,
  setMode,
  setTimeline,
  setSpin,
  renderer,
  scene,
  camera,
  controls,
  built,
  selectableIds: () => [...SELECTABLE_IDS],
  componentInfo: (id: string) => {
    const c = componentByIdAny(id); const d = infoDetailFor(id);
    return c ? { id: c.id, name: c.name, parent: c.parent, spool: c.spool, confidence: c.confidence, sources: c.sources, specs: c.specs, func: d?.func ?? '', principle: d?.principle ?? '', position: d?.position ?? '', material: d?.material ?? '' } : null;
  },
  subCount: SUBCOMPONENTS.length,
  hoverId: () => hoverId,
  pickAt: (x: number, y: number) => pickComponent(x, y),
  screenPosOf: (id: string) => {
    const c = componentByIdAny(id); if (!c) return null;
    const m = built.modules.get(id) ?? built.modules.get(c.parent);
    const v = new THREE.Vector3(c.anchor[0], c.anchor[1], c.anchor[2]);
    if (m) v.x += m.group.position.x, v.y += m.group.position.y, v.z += m.group.position.z;
    v.project(camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  },
  info: () => ({
    mode: state.mode, t: state.tTarget, selected: state.selected,
    spinEnabled: state.spinEnabled,
    frames: renderer.info.render.frame,
    triangles: renderer.info.render.triangles, calls: renderer.info.render.calls,
    inset: inset
      ? { w: insetCanvas.width, h: insetCanvas.height, cw: insetCanvas.clientWidth, ch: insetCanvas.clientHeight, frames: inset.renderer.info.render.frame, tris: inset.renderer.info.render.triangles, calls: inset.renderer.info.render.calls }
      : { w: 0, h: 0, cw: insetCanvas.clientWidth, ch: insetCanvas.clientHeight, frames: 0, tris: 0, calls: 0 },
  }),
};
