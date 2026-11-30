import * as THREE from 'three';
import type { MaterialTier } from './wallBlueprint';

export interface MaterialBundle {
  readonly materials: Readonly<Record<MaterialTier, THREE.MeshPhysicalMaterial>>;
  readonly baseEnvIntensity: Readonly<Record<MaterialTier, number>>;
  readonly grooveDark: THREE.MeshBasicMaterial;
  readonly grooveLight: THREE.MeshBasicMaterial;
  readonly envTexture: THREE.Texture;
  dispose(): void;
}

/**
 * Creates a procedural vertical-diagonal monochrome studio cyclorama canvas texture
 * so front-facing smoked glass and satin graphite planes reflect rich, continuous
 * tonal gradients rather than falling into flat black voids.
 */
function createStudioBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich dark studio dome base (strictly neutral achromatic)
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0.0, '#3a3a3c');
    grad.addColorStop(0.35, '#202022');
    grad.addColorStop(0.7, '#121214');
    grad.addColorStop(1.0, '#09090a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Broad soft diagonal diffuser sheen band across upper front reflection zone
    const sheen = ctx.createRadialGradient(185, 84, 10, 210, 100, 175);
    sheen.addColorStop(0.0, 'rgba(250, 250, 250, 0.72)');
    sheen.addColorStop(0.38, 'rgba(190, 190, 192, 0.28)');
    sheen.addColorStop(1.0, 'rgba(18, 18, 20, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 256);

    // Secondary crisp architectural rim strip on opposite quadrant
    const rim = ctx.createLinearGradient(340, 20, 440, 210);
    rim.addColorStop(0.0, 'rgba(232, 232, 234, 0)');
    rim.addColorStop(0.48, 'rgba(232, 232, 234, 0.36)');
    rim.addColorStop(1.0, 'rgba(232, 232, 234, 0)');
    ctx.fillStyle = rim;
    ctx.fillRect(320, 10, 140, 230);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an achromatic architectural studio environment and bakes it via PMREM.
 * Combines a continuous tonal cyclorama dome with high-contrast softbox strips
 * so every front face and beveled rim catches realistic neutral light.
 */
function createMonochromeStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const studio = new THREE.Scene();
  const domeTex = createStudioBackdropTexture();
  studio.background = domeTex;

  const addPanel = (
    colorHex: number,
    intensity: number,
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    studio.add(mesh);
  };

  // Broad upper-left front softbox catching front faces of smoked glass & satin titanium
  addPanel(0xf5f5f5, 2.2, 16, 8, [-6.5, 8.5, 13.5]);
  // Crisp narrow right-side grazing light strip for vertical canyon bevel highlights
  addPanel(0xededee, 2.6, 3.6, 15, [12, 2, 5.5]);
  // Overhead architectural light bar defining top horizontal bevel rims
  addPanel(0xe6e6e8, 2.1, 16, 2.8, [0, 12, 6]);
  // Subtle lower-right bounce card so lower-right bevels stay sculpted
  addPanel(0xadadaf, 1.05, 12, 4, [6, -10, 9]);
  // Rear-left accent strip for edge reflection during wall tilt
  addPanel(0xdadadc, 1.8, 5, 11, [-10, -3, -7]);

  const rt = pmrem.fromScene(studio, 0.032);

  studio.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) {
        obj.material.dispose();
      }
    }
  });
  domeTex.dispose();
  pmrem.dispose();

  return rt.texture;
}

/**
 * Pure monochrome 4-tier PBR material system (zero chromatic accent in F1.1).
 * Tonal & finish hierarchy tuned so every piece remains sculpted and legible:
 * - obsidian: matte dark charcoal slate
 * - graphite: brushed satin titanium gunmetal
 * - glass: dark smoked architectural glass with bright bevel clearcoat sheen
 * - ceramic: matte warm-neutral architectural alabaster white
 */
export function createMonochromeMaterials(renderer: THREE.WebGLRenderer): MaterialBundle {
  const envTexture = createMonochromeStudioEnv(renderer);

  const obsidian = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#1d1d1f'),
    roughness: 0.56,
    metalness: 0.1,
    clearcoat: 0.2,
    clearcoatRoughness: 0.34,
    reflectivity: 0.5,
    envMapIntensity: 0.95,
    vertexColors: true,
  });

  const graphite = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#4d4e52'),
    roughness: 0.28,
    metalness: 0.62,
    clearcoat: 0.48,
    clearcoatRoughness: 0.16,
    reflectivity: 0.85,
    envMapIntensity: 1.38,
    vertexColors: true,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#27272b'),
    roughness: 0.11,
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.54,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#fafafa'),
    sheen: 0.35,
    sheenRoughness: 0.28,
    sheenColor: new THREE.Color('#d6d6d8'),
    envMapIntensity: 1.85,
    vertexColors: true,
  });

  const ceramic = new THREE.MeshPhysicalMaterial({
    // Restrained architectural ash-stone grey-white: preserves crisp monochrome hierarchy
    // without glaring pure-white or glossy plastic read.
    color: new THREE.Color('#929396'),
    roughness: 0.76,
    metalness: 0.05,
    clearcoat: 0.04,
    clearcoatRoughness: 0.68,
    reflectivity: 0.2,
    envMapIntensity: 0.42,
    vertexColors: true,
  });

  const grooveDark = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#070709'),
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const grooveLight = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#47484c'),
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const materials: Record<MaterialTier, THREE.MeshPhysicalMaterial> = {
    obsidian,
    graphite,
    glass,
    ceramic,
  };

  const baseEnvIntensity: Record<MaterialTier, number> = {
    obsidian: obsidian.envMapIntensity,
    graphite: graphite.envMapIntensity,
    glass: glass.envMapIntensity,
    ceramic: ceramic.envMapIntensity,
  };

  return {
    materials,
    baseEnvIntensity,
    grooveDark,
    grooveLight,
    envTexture,
    dispose() {
      obsidian.dispose();
      graphite.dispose();
      glass.dispose();
      ceramic.dispose();
      grooveDark.dispose();
      grooveLight.dispose();
      envTexture.dispose();
    },
  };
}
