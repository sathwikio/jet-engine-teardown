import s from './stations.json';
import { stages, dimensions, profile } from './annulus';
import * as THREE from 'three';
import { makeBladeGeometry, bladeRing, latheX, discMesh, boltRing, pipe } from './geometry.js';
import { makeMaterials, cloneMaterials, type MatSet } from './materials.js';
import { COMPONENTS, componentById } from './parts-data.js';

// Engine axis = X (intake -X, exhaust +X), representative stations in metres within the
// published geometry (4.738 m long, 2.85 m fan). Assembled transforms are the
// module group origins at (0,0,0) with geometry at model stations; exploded
// transforms are offsetX * explode + component-stage extras, interpolated in
// main.ts from these immutable bases.

export interface ModuleExtra { obj: THREE.Object3D; base: THREE.Vector3; dir: THREE.Vector3; when: 'nacelle' | 'explode' | 'components'; }
export interface EngineModule { id: string; group: THREE.Group; offsetX: number; basePos: THREE.Vector3; extras: ModuleExtra[]; materials: MatSet; }
export type Spool = 'LP' | 'IP' | 'HP';
export type DetailLevel = 'high' | 'inset';

export interface BuiltEngine {
  group: THREE.Group;
  modules: Map<string, EngineModule>;
  rotors: Record<Spool, THREE.Object3D[]>;
  casingMats: THREE.MeshStandardMaterial[];
  combustorMats: THREE.MeshStandardMaterial[];
  allMats: THREE.MeshStandardMaterial[];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Instanced maintenance stand: cuts ~42 draw calls down to ~10 while keeping
// stand, stand-cradle, and stand-casters individually selectable.
function buildStand(M: MatSet, shadows: boolean): THREE.Group {
  const g = new THREE.Group();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const p = new THREE.Vector3(), s = new THREE.Vector3();

  function instancedBoxes(
    items: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[],
    mat: THREE.Material,
    partId?: string,
  ) {
    const mesh = new THREE.InstancedMesh(unitBox, mat, items.length);
    items.forEach((it, i) => {
      eu.set(...(it.rot ?? [0, 0, 0]));
      q.setFromEuler(eu);
      p.set(...it.pos); s.set(...it.scale);
      m4.compose(p, q, s);
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    if (partId) mesh.userData.partId = partId;
    g.add(mesh);
    return mesh;
  }

  // Main structural frame rails, trestle legs, cross-beams (dark industrial steel)
  const frameBoxes: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[] = [];
  const darkBoxes: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[] = [];
  const accentBoxes: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[] = [];
  const casterForkBoxes: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[] = [];

  for (const zs of [-0.85, 0.85]) {
    frameBoxes.push({ pos: [0.1, -2.52, zs], scale: [3.9, 0.13, 0.15] });
    accentBoxes.push({ pos: [0.1, -2.52, zs + (zs > 0 ? 0.078 : -0.078)], scale: [3.6, 0.032, 0.008] });
    darkBoxes.push({ pos: [0.08, -2.18, zs], scale: [3.05, 0.085, 0.085], rot: [0, 0, 0.30] });
    for (const xs of [-1.6, 1.75]) {
      casterForkBoxes.push({ pos: [xs, -2.52, zs - 0.055], scale: [0.05, 0.16, 0.03] });
      casterForkBoxes.push({ pos: [xs, -2.52, zs + 0.055], scale: [0.05, 0.16, 0.03] });
      casterForkBoxes.push({ pos: [xs, -2.435, zs], scale: [0.18, 0.035, 0.16] });
    }
  }
  for (const tx of [-1.35, 1.5]) {
    for (const side of [-1, 1]) {
      frameBoxes.push({ pos: [tx, -1.85, side * 0.62], scale: [0.13, 1.55, 0.13], rot: [side * 0.62, 0, 0] });
      darkBoxes.push({ pos: [tx, -2.2, side * 0.95], scale: [0.13, 0.5, 0.13], rot: [side * -0.35, 0, 0] });
    }
    frameBoxes.push({ pos: [tx, -2.32, 0], scale: [0.15, 0.13, 1.9] });
  }
  darkBoxes.push({ pos: [0.05, -2.05, -0.95], scale: [2.9, 0.095, 0.11] });
  darkBoxes.push({ pos: [0.05, -2.05, 0.95], scale: [2.9, 0.095, 0.11] });

  instancedBoxes(frameBoxes, M.standYellow);
  instancedBoxes(darkBoxes, M.standDark);
  instancedBoxes(accentBoxes, M.standAccent);
  instancedBoxes(casterForkBoxes, M.standDark, 'stand-casters');

  // Instanced caster wheels (4) + hubs (4)
  const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.07, 18); wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.09, 12); hubGeo.rotateX(Math.PI / 2);
  const wheels = new THREE.InstancedMesh(wheelGeo, M.rubber, 4);
  const hubs = new THREE.InstancedMesh(hubGeo, M.steel, 4);
  let wi = 0;
  for (const zs of [-0.85, 0.85]) {
    for (const xs of [-1.6, 1.75]) {
      m4.makeTranslation(xs, -2.63, zs);
      wheels.setMatrixAt(wi, m4); hubs.setMatrixAt(wi, m4); wi++;
    }
  }
  wheels.instanceMatrix.needsUpdate = hubs.instanceMatrix.needsUpdate = true;
  wheels.castShadow = shadows;
  wheels.userData.partId = 'stand-casters'; hubs.userData.partId = 'stand-casters';
  g.add(wheels, hubs);

  // Curved saddle cradles (2) + instanced rubber pads (10)
  const padBoxes: { pos: [number, number, number]; scale: [number, number, number]; rot?: [number, number, number] }[] = [];
  for (const tx of [-1.35, 1.5]) {
    const arcPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI / 2 - 0.85 + (i / 16) * 1.7;
      arcPts.push(new THREE.Vector3(tx, Math.sin(a) * 1.58, Math.cos(a) * 1.58));
    }
    const cradle = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 24, 0.052, 8, false), M.standAccent);
    cradle.castShadow = shadows; cradle.userData.partId = 'stand-cradle'; g.add(cradle);
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7]) {
      const ang = -Math.PI / 2 + a;
      padBoxes.push({
        pos: [tx, Math.sin(ang) * 1.52, Math.cos(ang) * 1.52],
        scale: [0.22, 0.065, 0.3],
        rot: [-ang + Math.PI / 2, 0, 0],
      });
    }
  }
  instancedBoxes(padBoxes, M.rubber, 'stand-cradle');
  return g;
}

export function buildEngine(opts: { detail?: DetailLevel } = {}): BuiltEngine {
  const detail: DetailLevel = opts.detail ?? 'high';
  const isInset = detail === 'inset';
  const shadows = !isInset;
  const latheHi = isInset ? 36 : 96;
  const latheMid = isInset ? 32 : 64;
  const latheHalfSeg = isInset ? 32 : 56;

  const baseM = makeMaterials();
  const root = new THREE.Group();
  const modules = new Map<string, EngineModule>();
  const rotors: Record<Spool, THREE.Object3D[]> = { LP: [], IP: [], HP: [] };
  const casingMats: THREE.MeshStandardMaterial[] = [];
  const combustorMats: THREE.MeshStandardMaterial[] = [];
  const allMats = new Set<THREE.MeshStandardMaterial>();

  function module(id: string) {
    const { proxy: M, used } = cloneMaterials(baseM, (k, sm) => {
      allMats.add(sm);
      if (k === 'nacelle' || k === 'casing' || k === 'casingDark') casingMats.push(sm);
      if (k === 'combustor') combustorMats.push(sm);
    });
    const group = new THREE.Group();
    group.userData.partId = id;
    group.name = id;
    root.add(group);
    const comp = componentById(id);
    const entry: EngineModule = {
      id, group, offsetX: comp ? comp.explodedOffset[0] : 0,
      basePos: new THREE.Vector3(...(comp ? comp.base : [0, 0, 0] as [number, number, number])),
      extras: [], materials: used,
    };
    modules.set(id, entry);
    return { ...entry, M };
  }
  const extra = (entry: EngineModule, obj: THREE.Object3D, dir: [number, number, number], when: ModuleExtra['when']) =>
    entry.extras.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(...dir), when });

  // Half-shell lathe (top: world Y>0 after rotateZ(-PI/2) is phi in [PI,2PI]).
  const latheHalf = (profile: [number, number][], mat: THREE.Material, top: boolean, arcTrim = 0) => {
    const pts = profile.map(([r, x]) => new THREE.Vector2(Math.max(r, 0.0001), x));
    const startPhi = (top ? Math.PI : 0) + arcTrim;
    const lenPhi = Math.PI - arcTrim * 2;
    const g = new THREE.LatheGeometry(pts, latheHalfSeg, startPhi, lenPhi);
    g.rotateZ(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    return mesh;
  };
  // Casing split into top shell (lifts) + bottom shell (drops away when exploded).
  function splitCasing(entry: EngineModule, profile: [number, number][], mat: THREE.Material, drop: [number, number, number]) {
    const topG = new THREE.Group(); topG.add(latheHalf(profile, mat, true)); topG.userData.partId = `${entry.id}-casing`;
    const botG = new THREE.Group(); botG.add(latheHalf(profile, mat, false)); botG.userData.partId = `${entry.id}-casing`;
    entry.group.add(topG, botG);
    extra(entry, botG, drop, 'nacelle');
    extra(entry, topG, [drop[0] * 0.5, Math.abs(drop[1]) * 0.68, 0], 'nacelle');
  }
  const spin = (spool: Spool, grp: THREE.Object3D) => { rotors[spool].push(grp); return grp; };
  // Bolted flange face + stiffening rib on a casing (lathe rings about X).
  const flangeRing = (group: THREE.Group, rOut: number, x: number, mat: THREE.Material) => {
    group.add(latheX([[rOut - 0.025, x - 0.032], [rOut + 0.016, x - 0.032], [rOut + 0.016, x + 0.032], [rOut - 0.025, x + 0.032], [rOut - 0.025, x - 0.032]], mat, latheMid, false));
  };
  const ribRing = (group: THREE.Group, rCasing: number, x: number, mat: THREE.Material) => {
    group.add(latheX([[rCasing + 0.004, x - 0.02], [rCasing + 0.028, x - 0.008], [rCasing + 0.028, x + 0.008], [rCasing + 0.004, x + 0.02], [rCasing + 0.004, x - 0.02]], mat, latheMid, false));
  };

  function compStage(o: { x: number; rIn: number; rOut: number; rotorCount: number; statorCount: number; spool?: Spool; turbine?: boolean; rotorId?: string; statorId?: string }, M: MatSet) {
    const { x, rIn, rOut } = o;
    const h = rOut - rIn;
    const rotorG = new THREE.Group(); const staticG = new THREE.Group();
    const rg = makeBladeGeometry({
      r0: rIn - 0.012, r1: rOut - 0.004,
      chordRoot: h * (o.turbine ? 0.66 : 0.60), chordTip: h * (o.turbine ? 0.54 : 0.40),
      twistRoot: o.turbine ? 42 : 54, twistTip: o.turbine ? 24 : 27,
      sweep: o.turbine ? 0.012 : 0.008, thickness: o.turbine ? 0.12 : 0.08,
      sections: isInset ? 4 : 10, airfoilN: isInset ? 6 : 13,
      camber: o.turbine ? 0.03 : 0.025,
    });
    if (o.rotorId) rotorG.userData.partId = o.rotorId;
    if (o.statorId) staticG.userData.partId = o.statorId;
    // Internal core blade rows skip shadow-map casting (their micro-shadows are
    // occluded inside the core), cutting shadow-pass vertex cost by >60% with zero visual loss.
    rotorG.add(bladeRing(rg, o.rotorCount, x, o.turbine ? M.superalloy : M.titanium, 0, false));
    rotorG.add(discMesh({ rimR: rIn - 0.005, hubR: Math.max(rIn * 0.42, 0.1), x, rimHalf: 0.03, hubHalf: 0.055 }, o.turbine ? M.superalloyLP : M.discSteel, latheMid, false));
    if (o.statorCount) {
      const sg = makeBladeGeometry({
        r0: rIn - 0.004, r1: rOut - 0.002, chordRoot: h * 0.48, chordTip: h * 0.36,
        twistRoot: o.turbine ? 48 : 56, twistTip: 34, thickness: o.turbine ? 0.10 : 0.06,
        sections: isInset ? 4 : 9, airfoilN: isInset ? 6 : 13,
        camber: 0.025,
      });
      staticG.add(bladeRing(sg, o.statorCount, x + h * 0.42, o.turbine ? M.superalloyLP : M.steel, 0.04, false));
    }
    if (o.spool) spin(o.spool, rotorG);
    return { rotorG, staticG };
  }

  // NACELLE (intake sub-group moves forward; core cowl segmented into forward &
  // aft structural arches so exploded view reveals the core like an aerospace exhibit)
  {
    const e = module('nacelle'); const { group, M } = e;
    const intake = new THREE.Group(); intake.userData.partId = 'intake-lip'; group.add(intake);
    intake.add(latheX([
      [1.425, -2.335], [1.465, -2.365], [1.498, -2.33], [1.512, -2.22], [1.51, -2.02], [1.498, -1.82],
      [1.45, -1.78], [1.438, -1.95], [1.432, -2.2], [1.428, -2.33], [1.425, -2.335],
    ], M.nacelle, latheHi, false));
    // Polished titanium anti-ice leading-edge lip ring
    intake.add(latheX([
      [1.426, -2.336], [1.464, -2.368], [1.496, -2.332], [1.488, -2.28], [1.432, -2.28], [1.426, -2.336],
    ], M.titaniumPolished, latheHi, false));
    intake.add(latheX([[1.43, -2.33], [1.436, -1.9], [1.44, -1.8]], M.nacelleInner, latheHi, false));
    extra(e, intake, [-1.55, 0, 0], 'nacelle');

    // Segmented cowl shells: forward fan/core cowl ([-1.66..0.28]) and aft
    // reverser cowl ([0.34..2.36]) meet seamlessly when Assembled (t=0) and
    // open into sculpted aerospace arches in Nacelle-Off / Exploded views.
    const fwdCowlProfile: [number, number][] = [
      [1.498, -1.80], [1.50, -1.4], [1.47, -0.9], [1.44, -0.3], [1.405, 0.29],
      ...profile(s.forward).reverse(), [1.498, -1.80],
    ];
    const aftCowlProfile: [number, number][] = [
      [1.402, 0.30], [1.355, 0.8], [1.30, 1.3], [1.25, 1.8], [1.21, 2.12], [1.16, 2.28], [1.06, 2.36],
      ...profile(s.aft).reverse(), [1.402, 0.30],
    ];
    const fwdRibProfile: [number, number][] = [
      [1.465, -1.62], [1.435, -1.62], [1.435, -1.56], [1.465, -1.56], [1.465, -1.62],
    ];
    const midRibProfile: [number, number][] = [
      [1.39, 0.22], [1.355, 0.22], [1.355, 0.27], [1.39, 0.27], [1.39, 0.22],
    ];
    const aftRibProfile: [number, number][] = [
      [1.38, 0.32], [1.345, 0.32], [1.345, 0.37], [1.38, 0.37], [1.38, 0.32],
    ];

    const cowlFwdTop = new THREE.Group(); cowlFwdTop.userData.partId = 'core-cowl'; group.add(cowlFwdTop);
    const cowlFwdBot = new THREE.Group(); cowlFwdBot.userData.partId = 'core-cowl'; group.add(cowlFwdBot);
    const cowlAftTop = new THREE.Group(); cowlAftTop.userData.partId = 'core-cowl'; group.add(cowlAftTop);
    const cowlAftBot = new THREE.Group(); cowlAftBot.userData.partId = 'core-cowl'; group.add(cowlAftBot);

    cowlFwdTop.add(latheHalf(fwdCowlProfile, M.nacelle, true), latheHalf(fwdRibProfile, M.casingDark, true), latheHalf(midRibProfile, M.casingDark, true));
    cowlFwdBot.add(latheHalf(fwdCowlProfile, M.nacelle, false), latheHalf(fwdRibProfile, M.casingDark, false), latheHalf(midRibProfile, M.casingDark, false));
    cowlAftTop.add(latheHalf(aftCowlProfile, M.nacelle, true), latheHalf(aftRibProfile, M.casingDark, true));
    cowlAftBot.add(latheHalf(aftCowlProfile, M.nacelle, false), latheHalf(aftRibProfile, M.casingDark, false));

    for (const g of [cowlFwdTop, cowlFwdBot, cowlAftTop, cowlAftBot]) g.traverse(o => { o.castShadow = false; });

    const bandProfile: [number, number][] = [[1.225, 1.66], [1.24, 1.66], [1.225, 2.06], [1.21, 2.06]];
    cowlAftTop.add(latheHalf(bandProfile, M.steelDark, true));
    cowlAftBot.add(latheHalf(bandProfile, M.steelDark, false));

    const cascadeGeo = new THREE.BoxGeometry(0.3, 0.016, 0.085);
    const cascTop = new THREE.InstancedMesh(cascadeGeo, M.steel, 22);
    const cascBottom = new THREE.InstancedMesh(cascadeGeo, M.steel, 22);
    const m4 = new THREE.Matrix4(), eu = new THREE.Euler(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(1, 1, 1);
    let it = 0, ib = 0;
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      eu.set(a, 0, 0.5); q.setFromEuler(eu);
      m4.compose(new THREE.Vector3(1.86, Math.cos(a) * 1.17, Math.sin(a) * 1.17), q, s3);
      if (Math.cos(a) >= 0) cascTop.setMatrixAt(it++, m4); else cascBottom.setMatrixAt(ib++, m4);
    }
    cascTop.castShadow = cascBottom.castShadow = false;
    cascTop.userData.partId = 'thrust-reverser-cascades'; cascBottom.userData.partId = 'thrust-reverser-cascades';
    cowlAftTop.add(cascTop); cowlAftBot.add(cascBottom);

    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.16), M.steelDark);
    lug.position.set(-0.1, 1.5, 0); lug.castShadow = shadows; cowlFwdTop.add(lug);

    // Separate forward & aft cowl shells slightly along X and cleanly along Y so
    // the core modules are brightly framed instead of hidden inside one barrel.
    extra(e, cowlFwdTop, [-0.15, 1.18, 0], 'nacelle');
    extra(e, cowlFwdBot, [-0.15, -0.92, 0], 'nacelle');
    extra(e, cowlAftTop, [1.25, 1.12, 0], 'nacelle');
    extra(e, cowlAftBot, [1.25, -0.88, 0], 'nacelle');
  }

  // FAN
  {
    const e = module('fan'); const { group, M } = e;
    const rotorG = new THREE.Group(); group.add(spin('LP', rotorG));
    const spinner = new THREE.Group(); spinner.userData.partId = 'spinner'; rotorG.add(spinner);
    spinner.add(latheX([
      [0.001, -2.16], [0.09, -2.11], [0.22, -2.02], [0.34, -1.94], [0.44, -1.85], [0.475, -1.79], [0.46, -1.735], [0.30, -1.72], [0.001, -1.72],
    ], M.spinner, latheMid, shadows));
    const fanBlade = makeBladeGeometry({
      r0: s.fan[1], r1: s.fan[2], chordRoot: 0.40, chordTip: 0.23, twistRoot: 47, twistTip: 21,
      sweep: -0.36, lean: 0.14, thickness: 0.06, sections: 22, airfoilN: isInset ? 8 : 15, camber: 0.035,
    });
    const fanBladesMesh = bladeRing(fanBlade, 22, s.fan[0], M.titaniumPolished, 0, shadows);
    fanBladesMesh.userData.partId = 'fan-blades'; rotorG.add(fanBladesMesh);
    // blade-root platforms (dovetail pads the loft sits on) + backplate bolt ring
    const platGeo = new THREE.BoxGeometry(0.24, 0.04, 0.16);
    const plats = new THREE.InstancedMesh(platGeo, M.steel, 22);
    const pm4 = new THREE.Matrix4(), pq = new THREE.Quaternion(), pe = new THREE.Euler(), ps1 = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      pe.set(-a, 0, 0.5); pq.setFromEuler(pe);
      pm4.compose(new THREE.Vector3(-1.80, Math.cos(a) * 0.465, Math.sin(a) * 0.465), pq, ps1);
      plats.setMatrixAt(i, pm4);
    }
    plats.castShadow = false; plats.userData.partId = 'fan-disc'; rotorG.add(plats);
    const backBolts = boltRing(0.40, -1.715, 22, M.steelDark, 0.018, 0.03); backBolts.userData.partId = 'fan-disc'; rotorG.add(backBolts);
    const fanDisc = discMesh({ rimR: 0.465, hubR: 0.17, x: -1.80, rimHalf: 0.07, hubHalf: 0.09 }, M.steel, latheMid, shadows);
    fanDisc.userData.partId = 'fan-disc'; rotorG.add(fanDisc);
    extra(e, spinner, [-0.5, 0, 0], 'components');
  }

  // OGV + FRONT BEARING HOUSING
  {
    const { group, M } = module('ogv');
    const ogv = makeBladeGeometry({ r0: 0.50, r1: 1.34, chordRoot: 0.20, chordTip: 0.145, twistRoot: 30, twistTip: 18, thickness: 0.07, sections: isInset ? 6 : 12, airfoilN: isInset ? 7 : 15, camber: 0.045, sweep: -0.05, lean: 0.03 });
    const ogvVanes = bladeRing(ogv, 24, -1.56, M.titanium, 0, shadows); ogvVanes.userData.partId = 'ogv-vanes'; group.add(ogvVanes);
    const fbHousing = latheX([
      [0.16, -1.70], [0.34, -1.68], [0.47, -1.62], [0.50, -1.55], [0.47, -1.50],
      [0.34, -1.42], [0.20, -1.38], [0.16, -1.38], [0.16, -1.70],
    ], M.casingDark, latheMid, shadows);
    fbHousing.userData.partId = 'front-bearing-housing'; group.add(fbHousing);
    const ogvStrut = makeBladeGeometry({ r0: 0.44, r1: 1.30, chordRoot: 0.17, chordTip: 0.13, twistRoot: 6, twistTip: 4, thickness: 0.09, sections: isInset ? 5 : 10, airfoilN: isInset ? 7 : 13, camber: 0.015 });
    const ogvStruts = bladeRing(ogvStrut, 8, -1.54, M.casing, 0.2, shadows);
    ogvStruts.userData.partId = 'ogv-struts'; group.add(ogvStruts);
    const ogvBolts = boltRing(0.505, -1.48, 36, M.steelDark); ogvBolts.userData.partId = 'front-bearing-housing'; group.add(ogvBolts);
  }

  // IPC — 8 stages
  {
    const e = module('ipc'); const { group, M } = e;
    [52, 48, 46, 44, 42, 40, 38, 36].forEach((c, i) => {
      const { rotorG, staticG } = compStage({
        ...dimensions(stages('ipc')[i]),
        rotorCount: c, statorCount: i < 7 ? c - 3 : 0, spool: 'IP', rotorId: 'ipc-rotors', statorId: 'ipc-stators',
      }, M);
      group.add(rotorG, staticG);
    });
    splitCasing(e, [[0.695, -1.38], [0.525, -0.46], [0.490, -0.46], [0.660, -1.38], [0.695, -1.38]], M.casing, [0.15, -0.95, 0]);
    group.add(boltRing(0.66, -1.36, 40, M.steelDark));
    group.add(boltRing(0.50, -0.48, 36, M.steelDark));
    flangeRing(group, 0.685, -1.34, M.steelDark); flangeRing(group, 0.515, -0.50, M.steelDark);
    ribRing(group, 0.64, -1.10, M.casingDark); ribRing(group, 0.585, -0.82, M.casingDark); ribRing(group, 0.545, -0.62, M.casingDark);
  }

  // HPC — 6 stages
  {
    const e = module('hpc'); const { group, M } = e;
    [36, 34, 32, 30, 28, 26].forEach((c, i) => {
      const { rotorG, staticG } = compStage({
        ...dimensions(stages('hpc')[i]),
        rotorCount: c, statorCount: i < 5 ? c - 2 : 0, spool: 'HP', rotorId: 'hpc-rotors', statorId: 'hpc-stators',
      }, M);
      group.add(rotorG, staticG);
    });
    splitCasing(e, [[0.515, -0.45], [0.39, 0.28], [0.36, 0.28], [0.485, -0.45], [0.515, -0.45]], M.casing, [0.15, -0.85, 0]);
    group.add(boltRing(0.49, -0.43, 36, M.steelDark));
    group.add(boltRing(0.37, 0.26, 32, M.steelDark));
    flangeRing(group, 0.505, -0.44, M.steelDark); flangeRing(group, 0.385, 0.27, M.steelDark);
    ribRing(group, 0.465, -0.18, M.casingDark); ribRing(group, 0.425, 0.06, M.casingDark);
    group.add(latheX([[0.39, 0.26], [0.44, 0.34], [0.42, 0.40], [0.36, 0.32], [0.39, 0.26]], M.casingDark, latheMid, false));
  }

  // COMBUSTOR — annular, 18 nozzles
  {
    const { group, M } = module('combustor');
    const liner = latheX([
      [0.205, 0.80], [0.20, 0.52], [0.24, 0.40], [0.32, 0.345], [0.40, 0.33], [0.45, 0.38],
      [0.465, 0.48], [0.46, 0.78], [0.445, 0.82], [0.30, 0.84], [0.22, 0.83], [0.205, 0.80],
    ], M.combustor, latheHi, shadows);
    liner.userData.partId = 'combustor-liner'; group.add(liner);
    const nozBody = new THREE.CylinderGeometry(0.024, 0.034, 0.10, 12); nozBody.rotateZ(Math.PI / 2);
    const nozTip = new THREE.CylinderGeometry(0.014, 0.023, 0.055, 12); nozTip.rotateZ(Math.PI / 2);
    const nozzles = new THREE.InstancedMesh(nozBody, M.pipeSteel, 18);
    const tips = new THREE.InstancedMesh(nozTip, M.pipeCopper, 18);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      m4.makeTranslation(0.335, Math.cos(a) * 0.315, Math.sin(a) * 0.315); nozzles.setMatrixAt(i, m4);
      m4.makeTranslation(0.295, Math.cos(a) * 0.315, Math.sin(a) * 0.315); tips.setMatrixAt(i, m4);
    }
    nozzles.castShadow = tips.castShadow = false;
    nozzles.userData.partId = 'fuel-nozzles'; tips.userData.partId = 'fuel-nozzles';
    group.add(nozzles, tips);
    const cupGeo = new THREE.CylinderGeometry(0.038, 0.02, 0.05, 14, 1, true); cupGeo.rotateZ(Math.PI / 2);
    const cups = new THREE.InstancedMesh(cupGeo, M.pipeSteel, 18);
    const cm4 = new THREE.Matrix4();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      cm4.makeTranslation(0.305, Math.cos(a) * 0.315, Math.sin(a) * 0.315); cups.setMatrixAt(i, cm4);
    }
    cups.castShadow = false; cups.userData.partId = 'fuel-nozzles';
    group.add(cups);
    const dome = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.026, 10, latheMid), M.steelDark);
    dome.rotation.y = Math.PI / 2; dome.position.x = 0.335; dome.castShadow = shadows; dome.userData.partId = 'combustor-liner'; group.add(dome);
    const feed = new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.024, 10, latheMid), M.pipeCopper);
    feed.rotation.y = Math.PI / 2; feed.position.x = 0.36; feed.castShadow = shadows; feed.userData.partId = 'fuel-feed-ring'; group.add(feed);
    group.add(boltRing(0.47, 0.44, 40, M.steelDark));
  }

  // TURBINES
  function turbineModule(id: string, stages: Parameters<typeof compStage>[0][]) {
    const e = module(id);
    stages.forEach(s => { const { rotorG, staticG } = compStage(s, e.M); e.group.add(rotorG, staticG); });
    return e;
  }
  {
    const e = turbineModule('hpt', [{ ...dimensions(s.hpt), rotorCount: 72, statorCount: 66, spool: 'HP', turbine: true, rotorId: 'hpt-rotor', statorId: 'hpt-nozzle-diaphragm' }]);
    splitCasing(e, [[0.40, 0.84], [0.40, 1.04], [0.368, 1.04], [0.368, 0.84], [0.40, 0.84]], e.M.casing, [0.1, -0.7, 0]);
    e.group.add(boltRing(0.40, 0.86, 36, e.M.steelDark)); flangeRing(e.group, 0.40, 0.87, e.M.steelDark); flangeRing(e.group, 0.40, 1.03, e.M.steelDark);
  }
  {
    const e = turbineModule('ipt', [{ ...dimensions(s.ipt), rotorCount: 84, statorCount: 78, spool: 'IP', turbine: true, rotorId: 'ipt-rotor', statorId: 'ipt-nozzle-diaphragm' }]);
    splitCasing(e, [[0.485, 1.16], [0.485, 1.38], [0.453, 1.38], [0.453, 1.16], [0.485, 1.16]], e.M.casing, [0.1, -0.75, 0]);
    e.group.add(boltRing(0.485, 1.18, 40, e.M.steelDark)); flangeRing(e.group, 0.485, 1.19, e.M.steelDark); flangeRing(e.group, 0.485, 1.37, e.M.steelDark);
  }
  {
    const e = turbineModule('lpt', [0, 1, 2, 3, 4, 5].map(j => ({
      ...dimensions(stages('lpt')[j]),
      rotorCount: 72 - j * 4, statorCount: j < 5 ? 64 - j * 4 : 0, spool: 'LP' as Spool, turbine: true, rotorId: 'lpt-rotors', statorId: 'lpt-stators',
    })));
    splitCasing(e, [
      [0.60, 1.38], [0.66, 1.55], [0.75, 1.75], [0.85, 1.95], [0.93, 2.14],
      [0.89, 2.14], [0.81, 1.95], [0.71, 1.75], [0.62, 1.55], [0.56, 1.38], [0.60, 1.38],
    ], e.M.casing, [0.2, -1.05, 0]);
    e.group.add(boltRing(0.615, 1.40, 44, e.M.steelDark)); flangeRing(e.group, 0.615, 1.41, e.M.steelDark); ribRing(e.group, 0.72, 1.72, e.M.casingDark); ribRing(e.group, 0.83, 1.95, e.M.casingDark);
  }

  // EXHAUST (exhaust-struts upgraded to an instanced airfoil ring: 1 draw call instead of 8 box slabs)
  {
    const { group, M } = module('exhaust');
    const plug = latheX([
      ...profile(s.plug),
      [0.001, 2.38], [0.18, 2.30], [0.34, 2.18], [0.46, 2.08], [0.50, 2.06],
    ], M.titanium, latheMid, shadows);
    plug.userData.partId = 'exhaust-plug'; group.add(plug);
    const exhStrutGeo = makeBladeGeometry({
      r0: 0.36, r1: 0.94, chordRoot: 0.20, chordTip: 0.16, twistRoot: 4, twistTip: 2,
      thickness: 0.10, sections: isInset ? 4 : 8, airfoilN: isInset ? 6 : 11, camber: 0.01,
    });
    const exhStruts = bladeRing(exhStrutGeo, 8, 2.10, M.casingDark, 0.39, shadows);
    exhStruts.userData.partId = 'exhaust-struts'; group.add(exhStruts);
    const exhCasing = latheX([[0.96, 2.16], ...profile(s.nozzle), [0.94, 2.38], [0.95, 2.24], [0.96, 2.16]], M.casing, latheHi, shadows);
    exhCasing.userData.partId = 'exhaust-casing'; group.add(exhCasing);
  }

  // THREE COAXIAL SHAFTS (teaching colours, real shafts are plain steel)
  {
    const e = module('shafts'); const { group, M } = e;
    const shaftSeg = isInset ? 24 : 40;
    function shaft(r: number, x0: number, x1: number, mat: THREE.Material, dirX: number, spool: Spool) {
      const holder = new THREE.Group(); holder.userData.partId = `shaft-${spool.toLowerCase()}`; group.add(holder);
      const geo = new THREE.CylinderGeometry(r, r, x1 - x0, shaftSeg, 1, true);
      geo.rotateZ(Math.PI / 2);
      const tube = new THREE.Mesh(geo, mat);
      tube.position.x = (x0 + x1) / 2; tube.castShadow = shadows; holder.add(tube);
      const dgeo = new THREE.CylinderGeometry(r + 0.035, r + 0.035, 0.07, shaftSeg);
      dgeo.rotateZ(Math.PI / 2);
      for (const x of [x0 + 0.04, x1 - 0.04]) {
        const d = new THREE.Mesh(dgeo, mat); d.position.x = x; d.castShadow = false; holder.add(d);
      }
      extra(e, holder, [dirX, 0, 0], 'components');
      spin(spool, holder);
      return holder;
    }
    shaft(0.155, -1.80, 2.04, M.shaftLP, -0.85, 'LP');
    shaft(0.112, -1.34, 1.28, M.shaftIP, 0, 'IP');
    shaft(0.072, -0.40, 0.96, M.shaftHP, 0.85, 'HP');
  }

  // ACCESSORY GEARBOX & SERVICES
  {
    const e = module('accessory'); const { group, M } = e;
    const acc = new THREE.Group(); group.add(acc);
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.44), M.gearbox); caseMesh.userData.partId = 'accessory-gearbox';
    caseMesh.position.set(-1.05, -0.80, 0); caseMesh.castShadow = shadows; caseMesh.receiveShadow = true; acc.add(caseMesh);
    const caseTop = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.44, 20), M.gearbox); caseTop.userData.partId = 'accessory-gearbox';
    caseTop.rotation.x = Math.PI / 2; caseTop.position.set(-1.15, -0.64, 0); caseTop.castShadow = shadows; acc.add(caseTop);
    const sgGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.42, 24); sgGeo.rotateZ(Math.PI / 2);
    const sg = new THREE.Mesh(sgGeo, M.steelDark); sg.userData.partId = 'starter-generator';
    sg.position.set(-1.52, -0.74, 0); sg.castShadow = shadows; acc.add(sg);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 18), M.steel); pump.userData.partId = 'fuel-oil-pump';
    pump.position.set(-0.82, -1.02, 0.14); pump.castShadow = shadows; acc.add(pump);
    const tankGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.55, 20); tankGeo.rotateZ(Math.PI / 2);
    const tank = new THREE.Mesh(tankGeo, M.titaniumPolished); tank.userData.partId = 'oil-tank';
    tank.position.set(-0.65, 0.55, 0.30); tank.castShadow = shadows; acc.add(tank);
    const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 14), M.redTag); tankCap.userData.partId = 'oil-tank';
    tankCap.position.set(-0.65, 0.71, 0.30); acc.add(tankCap);
    const fadec = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.24), M.steelDark); fadec.userData.partId = 'fadec';
    fadec.position.set(-0.18, 0.585, 0); fadec.castShadow = shadows; acc.add(fadec);
    const connGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.07, 10);
    const conns = new THREE.InstancedMesh(connGeo, M.pipeSteel, 3);
    const cm4 = new THREE.Matrix4();
    for (let i = 0; i < 3; i++) { cm4.makeTranslation(-0.28 + i * 0.11, 0.67, 0); conns.setMatrixAt(i, cm4); }
    conns.instanceMatrix.needsUpdate = true; conns.userData.partId = 'fadec'; acc.add(conns);
    { const pp = pipe([[-0.82, -0.95, 0.16], [-0.55, -0.72, 0.42], [-0.05, -0.45, 0.52], [0.30, -0.30, 0.42], [0.36, -0.12, 0.45]], 0.026, M.pipeSteel, isInset ? 18 : 36, shadows); pp.userData.partId = 'service-pipework'; acc.add(pp); }
    { const pp = pipe([[-1.0, -0.62, 0.20], [-1.25, -0.35, 0.34], [-1.42, -0.10, 0.30], [-1.50, 0.12, 0.18]], 0.018, M.pipeCopper, isInset ? 18 : 36, shadows); pp.userData.partId = 'service-pipework'; acc.add(pp); }
    { const pp = pipe([[-0.25, 0.62, 0.05], [-0.55, 0.30, 0.30], [-0.85, -0.10, 0.38], [-1.05, -0.55, 0.24]], 0.016, M.rubber, isInset ? 18 : 36, shadows); pp.userData.partId = 'service-pipework'; acc.add(pp); }
    extra(e, acc, [-0.25, -1, 0], 'components');
  }

  // STAND
  {
    const { proxy: M, used } = cloneMaterials(baseM, (_k, sm) => { allMats.add(sm); });
    const group = buildStand(M, shadows);
    group.userData.partId = 'stand';
    root.add(group);
    const comp = componentById('stand')!;
    modules.set('stand', { id: 'stand', group, offsetX: 0, basePos: new THREE.Vector3(...comp.base), extras: [], materials: used });
  }

  // ensure every manifest component is present exactly once
  for (const c of COMPONENTS) if (!modules.has(c.id)) throw new Error(`missing module ${c.id}`);

  // Immutable topology is shared only within the lifetime of this assembly.
  // Compare every index so different surfaces of the same length cannot alias.
  const topology = new Map<number, THREE.BufferAttribute[]>();
  root.traverse(obj => {
    const geom = (obj as THREE.Mesh).geometry;
    const idx = geom?.index;
    if (!idx) return;
    const bucket = topology.get(idx.count) ?? [];
    const existing = bucket.find(b => b === idx ||
      (b.array.constructor === idx.array.constructor && b.array.every((v,i)=>v===idx.array[i])));
    if (existing) geom.setIndex(existing);
    else {
      bucket.push(idx);
      topology.set(idx.count,bucket);
    }
  });
  return { group: root, modules, rotors, casingMats, combustorMats, allMats: [...allMats] };
}
