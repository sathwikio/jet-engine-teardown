import * as THREE from 'three';

// Parametric airfoil blade loft: stacked curved cross-sections from root to
// tip, each with chord (taper), twist, sweep and lean. Closed solid with
// capped root/tip. Engine axis = +X aft, radial = +Y at theta=0.
function airfoilLoop(thickness: number, n = 9, camber = 0): [number, number][] {
  const p = 0.4, m = camber;
  const camberY = (x: number) => x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * ((1 - 2 * p) + 2 * p * x - x * x);
  const camberSlope = (x: number) => x < p ? 2 * m / (p * p) * (p - x) : 2 * m / ((1 - p) ** 2) * (p - x);
  const upper: [number, number][] = [], lower: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = i / n;
    const yt = 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    const th = Math.atan(camberSlope(x));
    const yc = camberY(x);
    upper.push([x - yt * Math.sin(th) - 0.35, yc + yt * Math.cos(th)]);
    lower.push([x + yt * Math.sin(th) - 0.35, yc - yt * Math.cos(th)]);
  }
  return [...upper, ...lower.slice(1, -1).reverse()];
}

export interface BladeParams {
  r0: number; r1: number; chordRoot: number; chordTip: number;
  twistRoot: number; twistTip: number; sweep?: number; lean?: number;
  thickness?: number; sections?: number; airfoilN?: number; camber?: number;
}

export function makeBladeGeometry(p: BladeParams): THREE.BufferGeometry {
  const { r0, r1, chordRoot, chordTip, twistRoot, twistTip } = p;
  const sweep = p.sweep ?? 0, lean = p.lean ?? 0, thickness = p.thickness ?? 0.12;
  const sections = p.sections ?? 9;
  const loop = airfoilLoop(thickness, p.airfoilN ?? 9, p.camber ?? 0.02);
  const P = loop.length;
  const pos: number[] = [], idx: number[] = [];
  const D2R = Math.PI / 180;
  for (let s = 0; s <= sections; s++) {
    const t = s / sections;
    const r = r0 + (r1 - r0) * t;
    let chord = chordRoot + (chordTip - chordRoot) * (t * 0.85 + 0.15 * t * t);
    // Root fillet: chord and thickness flare into the disc/platform over the
    // lowest ~15% of span, instead of the loft meeting the root at full angle.
    const rootW = Math.max(0, 1 - t / 0.15);
    chord *= 1 + 0.20 * rootW * rootW;
    const thickScale = 1 + 0.40 * rootW * rootW;
    // Rounded tip: chord eases off in the last few percent of span.
    if (t > 0.92) chord *= 1 - 0.10 * ((t - 0.92) / 0.08) ** 2;
    const twist = (twistRoot + (twistTip - twistRoot) * t) * D2R;
    const sw = sweep * t * t * (3 - 2 * t);
    const ln = lean * t;
    const cosT = Math.cos(twist), sinT = Math.sin(twist);
    for (const [lx, ly] of loop) {
      const cx = lx * chord, cy = ly * chord * thickScale;
      // Map tangential chord and sweep as arc length on each station cylinder.
      const azimuth = (cx * sinT + cy * cosT + sw) / r;
      pos.push(cx * cosT - cy * sinT + ln, r * Math.cos(azimuth), r * Math.sin(azimuth));
    }
  }
  for (let s = 0; s < sections; s++) {
    for (let i = 0; i < P; i++) {
      const a = s * P + i, b = s * P + ((i + 1) % P), c = (s + 1) * P + i, d = (s + 1) * P + ((i + 1) % P);
      idx.push(a, c, b, b, c, d);
    }
  }
  const cap = (sec: number, flip: boolean) => {
    const base = sec * P;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < P; i++) { cx += pos[(base + i) * 3]; cy += pos[(base + i) * 3 + 1]; cz += pos[(base + i) * 3 + 2]; }
    const ci = pos.length / 3;
    pos.push(cx / P, cy / P, cz / P);
    for (let i = 0; i < P; i++) {
      const a = base + i, b = base + ((i + 1) % P);
      if (flip) idx.push(ci, a, b); else idx.push(ci, b, a);
    }
  };
  cap(0, true); cap(sections, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function bladeRing(
  geom: THREE.BufferGeometry,
  count: number,
  x: number,
  material: THREE.Material,
  phase = 0,
  castShadow = true,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geom, material, count);
  const m = new THREE.Matrix4(), rot = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    rot.makeRotationX(phase + (i / count) * Math.PI * 2);
    m.copy(rot); m.setPosition(x, 0, 0);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** Lathe about engine X axis from [radius, x] profile points. */
export function latheX(profile: [number, number][], material: THREE.Material, segments = 64, castShadow = true): THREE.Mesh {
  const pts = profile.map(([r, x]) => new THREE.Vector2(Math.max(r, 0.0001), x));
  const g = new THREE.LatheGeometry(pts, segments);
  g.rotateZ(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = castShadow; mesh.receiveShadow = true;
  return mesh;
}

export function casingRing(rOut0: number, rOut1: number, x0: number, x1: number, wall: number, material: THREE.Material, segments = 64): THREE.Mesh {
  return latheX([[rOut0 - wall, x0], [rOut0, x0], [rOut1, x1], [rOut1 - wall, x1]], material, segments);
}

export function discMesh(o: { rimR: number; hubR: number; x: number; rimHalf?: number; hubHalf?: number }, material: THREE.Material, segments = 64, castShadow = false): THREE.Mesh {
  const { rimR, hubR, x } = o;
  const rimHalf = o.rimHalf ?? 0.035, hubHalf = o.hubHalf ?? 0.06;
  return latheX([
    [hubR * 0.55, x - hubHalf], [hubR, x - hubHalf], [rimR - rimHalf * 0.6, x],
    [rimR, x - rimHalf], [rimR, x + rimHalf], [rimR - rimHalf * 0.6, x],
    [hubR, x + hubHalf], [hubR * 0.55, x + hubHalf],
  ], material, segments, castShadow);
}

// Shared unit hex-bolt geometry across all bolt rings (scaled per instance).
let unitBoltGeo: THREE.CylinderGeometry | null = null;
function getUnitBoltGeo(): THREE.CylinderGeometry {
  if (!unitBoltGeo) {
    unitBoltGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    unitBoltGeo.rotateZ(Math.PI / 2);
  }
  return unitBoltGeo;
}

export function boltRing(radius: number, x: number, count: number, material: THREE.Material, boltR = 0.014, len = 0.035): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(getUnitBoltGeo(), material, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(len, boltR, boltR);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    p.set(x, Math.cos(a) * radius, Math.sin(a) * radius);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false;
  return mesh;
}

export function pipe(points: [number, number, number][], radius: number, material: THREE.Material, seg = 36, castShadow = true): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, 10, false), material);
  mesh.castShadow = castShadow; mesh.receiveShadow = true;
  return mesh;
}
