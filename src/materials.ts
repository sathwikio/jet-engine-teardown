import * as THREE from 'three';
import { brushedMetal, brushedRoughnessMap, nacelleTexture, combustorTexture, spinnerTexture } from './textures.js';

export type MatSet = Record<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;

let sharedBase: MatSet | null = null;

export function makeMaterials(): MatSet {
  if (sharedBase) return sharedBase;
  const brush = brushedMetal('#adb6c0');
  const brushDark = brushedMetal('#6c747e', true);
  const roughMap = brushedRoughnessMap();
  const std = (o: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(o);
    m.side = THREE.DoubleSide;
    return m;
  };
  sharedBase = {
    titanium: std({ color: 0xb2bcc7, metalness: 0.78, roughness: 0.36, roughnessMap: roughMap, map: brush, envMapIntensity: 1.15 }),
    titaniumPolished: std({ color: 0xa6b1bd, metalness: 0.90, roughness: 0.24, roughnessMap: roughMap, envMapIntensity: 1.25 }),
    steel: std({ color: 0x8e98a4, metalness: 0.85, roughness: 0.34, roughnessMap: roughMap, map: brushDark, envMapIntensity: 1.05 }),
    steelDark: std({ color: 0x323942, metalness: 0.88, roughness: 0.40, roughnessMap: roughMap, envMapIntensity: 0.95 }),
    discSteel: std({ color: 0x9ca6b2, metalness: 0.88, roughness: 0.30, roughnessMap: roughMap, envMapIntensity: 1.1 }),
    superalloy: std({ color: 0xd4a462, metalness: 0.88, roughness: 0.32, roughnessMap: roughMap, map: brushDark, envMapIntensity: 1.2 }),
    superalloyLP: std({ color: 0xc29558, metalness: 0.86, roughness: 0.38, roughnessMap: roughMap, envMapIntensity: 1.1 }),
    combustor: (() => {
      const t = combustorTexture();
      return std({ color: 0xdfb895, metalness: 0.82, roughness: 0.44, map: t, emissive: 0xff6208, emissiveMap: t, emissiveIntensity: 0.55, envMapIntensity: 0.9 });
    })(),
    casing: std({ color: 0x6f7985, metalness: 0.88, roughness: 0.36, roughnessMap: roughMap, map: brush, envMapIntensity: 1.05 }),
    casingDark: std({ color: 0x3b434d, metalness: 0.90, roughness: 0.42, roughnessMap: roughMap, map: brushDark, envMapIntensity: 0.95 }),
    nacelle: new THREE.MeshPhysicalMaterial({
      color: 0x525b66, metalness: 0.28, roughness: 0.46, clearcoat: 0.32, clearcoatRoughness: 0.42,
      map: nacelleTexture(), side: THREE.DoubleSide, envMapIntensity: 0.56,
    }),
    nacelleInner: std({ color: 0x2c323b, metalness: 0.62, roughness: 0.62, envMapIntensity: 0.65 }),
    spinner: new THREE.MeshPhysicalMaterial({
      color: 0xdbe3ec, metalness: 0.45, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.22,
      map: spinnerTexture(), side: THREE.DoubleSide, envMapIntensity: 1.05,
    }),
    shaftLP: std({ color: 0x74a9d8, metalness: 0.94, roughness: 0.24, envMapIntensity: 1.2 }),
    shaftIP: std({ color: 0xe0ae4c, metalness: 0.94, roughness: 0.24, envMapIntensity: 1.2 }),
    shaftHP: std({ color: 0xde7248, metalness: 0.94, roughness: 0.24, envMapIntensity: 1.2 }),
    pipeSteel: std({ color: 0xc0c7d0, metalness: 0.96, roughness: 0.20, envMapIntensity: 1.25 }),
    pipeCopper: std({ color: 0xc0824a, metalness: 0.94, roughness: 0.30, envMapIntensity: 1.15 }),
    gearbox: std({ color: 0x3e4650, metalness: 0.84, roughness: 0.46, map: brushDark, envMapIntensity: 0.9 }),
    standYellow: std({ color: 0x48525e, metalness: 0.78, roughness: 0.44, map: brushDark, envMapIntensity: 0.85 }),
    standAccent: std({ color: 0xb88b2e, metalness: 0.45, roughness: 0.50, envMapIntensity: 0.75 }),
    standDark: std({ color: 0x222830, metalness: 0.72, roughness: 0.58, envMapIntensity: 0.7 }),
    rubber: std({ color: 0x16191d, metalness: 0.08, roughness: 0.88, envMapIntensity: 0.3 }),
    redTag: std({ color: 0xc93535, metalness: 0.15, roughness: 0.48 }),
  };
  return sharedBase;
}

/**
 * Lazy per-module material cloning: only clones a material when the module
 * actually accesses it, reducing cloned materials from ~598 down to ~75 while
 * keeping module-local selection/hover highlights intact.
 */
export function cloneMaterials(
  base: MatSet,
  onClone?: (key: string, mat: THREE.MeshStandardMaterial) => void,
): { proxy: MatSet; used: MatSet } {
  const used: MatSet = {};
  const proxy = new Proxy(used, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      const src = base[prop];
      if (!src) return undefined;
      const cloned = src.clone() as MatSet[string];
      target[prop] = cloned;
      onClone?.(prop, cloned);
      return cloned;
    },
  });
  return { proxy, used };
}
