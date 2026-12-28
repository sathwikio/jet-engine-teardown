import * as THREE from 'three';

/**
 * Custom aerospace studio softbox environment for PMREM baking.
 * Produces crisp linear metallic highlights, cool intake rim reflections,
 * warm hot-section bounce, and deep dark undersides (unlike RoomEnvironment's
 * uniform grey box), and cleanly disposes all temporary GPU resources.
 */
export function buildStudioEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a10);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const panel = (
    w: number, h: number,
    pos: [number, number, number],
    look: [number, number, number],
    color: number,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.lookAt(...look);
    envScene.add(m);
    disposableGeos.push(geo);
    disposableMats.push(mat);
  };

  // Overhead longitudinal studio softbox strips (clean specular bands on casings & blades)
  panel(18, 2.4, [0, 9.5, 1.8], [0, 0, 0], 0xe8f1fc, 3.4);
  panel(14, 1.6, [0, 9.0, -3.5], [0, 0, 0], 0xd2e4fa, 2.4);

  // Cool aerospace-blue rim panel on intake / front-left
  panel(7, 5, [-10, 3.2, 5.5], [0, 0, 0], 0x7cb8ff, 2.2);
  panel(6, 4, [-9, 1.5, -5.0], [0, 0, 0], 0x5c96e0, 1.5);

  // Warm studio key softbox on right / mid-aft
  panel(8, 5, [8.5, 4.5, 6.5], [0, 0, 0], 0xffd7a6, 2.6);
  // Subtle warm low bounce strip (combustor / hangar reflection feel)
  panel(9, 2.5, [2.0, -4.5, 5.0], [0, 0, 0], 0xff9a44, 0.85);

  // Crisp rear rim strip for silhouette separation
  panel(16, 2.0, [0, 3.8, -10.0], [0, 0, 0], 0xcce0fa, 2.5);

  // Dark matte studio enclosure floor so undersides stay rich
  panel(28, 28, [0, -7, 0], [0, 0, 0], 0x090e15, 0.45);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.035);
  const texture = rt.texture;

  // Cleanly dispose temporary scene resources & PMREMGenerator
  for (const g of disposableGeos) g.dispose();
  for (const m of disposableMats) m.dispose();
  pmrem.dispose();

  return texture;
}
