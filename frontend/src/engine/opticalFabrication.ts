import * as THREE from 'three';
import { type BlueprintPiece, type ReliefTier } from './wallBlueprint';
import { buildPolyominoGeometry } from './polyominoGeometry';
import {
  buildLeftCandidateSlotAnchors,
  GAMEPLAY_LAYOUT_CONFIG,
  type CandidateSlotAnchor,
} from './gameplayLayout';
import { smoothstep } from './rippleDeconstruction';
import type { BackendPieceShape } from './gameApiClient';

/**
 * Phase 2.3 (Task C) — Reusable Single-Source Optical Fabrication System.
 *
 * Strictly adheres to confirmed design & spatial constraints:
 * - Single FIXED overhead optical emitter at `GAMEPLAY_LAYOUT_CONFIG.tentative.fixedOverheadEmitterPos`
 *   (`[-19.6, 11.8, 0.0]`) projecting downward elliptical light fields onto Left Vertical Slots 0, 1, 2.
 * - Confirmed total 3-piece batch fabrication duration: **EXACTLY `1000 ms`** (`reducedMotion = 320 ms`).
 *   Slots stagger smoothly with sequential top->mid->bottom overlap inside the 1000ms envelope:
 *   - Slot 0: `0 -> 480 ms`
 *   - Slot 1: `260 -> 740 ms`
 *   - Slot 2: `520 -> 1000 ms`
 * - Six explicit fabrication stages per piece:
 *   1. Elliptical floor light field formation (`0.00 -> 0.22`)
 *   2. 2D polyomino contour outline build (`0.12 -> 0.36`)
 *   3. Layer-by-layer thickness growth upward (`0.28 -> 0.74`)
 *   4. Authentic 3D industrial PBR material formation (`0.54 -> 0.86`)
 *   5. Intra-cell seam & surface finish stabilization (`0.72 -> 0.94`)
 *   6. Light field & beam extinction leaving crisp complete 3D Piece (`0.82 -> 1.00`)
 * - Four confirmed industrial monochrome materials (strictly ONE material per complete Piece,
 *   deterministically assigned on frontend with ZERO impact on backend RNG):
 *   - `aluminum` (拉丝铝合金)
 *   - `graphite` (高纯石墨)
 *   - `obsidian` (黑曜石)
 *   - `carbon_fiber` (碳纤维)
 * - Fully reusable (`startBatch()` disposes prior batch cleanly -> ZERO mesh/geometry/material leaks!).
 */
export const OPTICAL_FABRICATION_CONFIG = Object.freeze({
  confirmed: Object.freeze({
    batchDurationMs: 1000,
    slotCount: 3,
    fixedEmitterPos: GAMEPLAY_LAYOUT_CONFIG.tentative.fixedOverheadEmitterPos,
    dockCellScaleRatio: GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellScaleRatio,
  }),
  tentative: Object.freeze({
    reducedMotionBatchDurationMs: 320,
    /** Overlapping sequential top->mid->bottom slot schedules summing strictly to 1000ms */
    slotWindowsMs: Object.freeze([
      Object.freeze([0, 480] as const),
      Object.freeze([260, 740] as const),
      Object.freeze([520, 1000] as const),
    ]),
    stages: Object.freeze({
      lightFieldIn: Object.freeze([0.0, 0.22] as const),
      outlineBuild: Object.freeze([0.12, 0.36] as const),
      layerGrowth: Object.freeze([0.28, 0.74] as const),
      materialSolidify: Object.freeze([0.54, 0.86] as const),
      seamStabilize: Object.freeze([0.72, 0.94] as const),
      fieldExtinguish: Object.freeze([0.82, 1.0] as const),
    }),
    idleHoverBobAmp: 0.036,
    idleHoverBobSpeed: 1.35,
  }),
});

export type GameplayMaterialId = 'aluminum' | 'graphite' | 'obsidian' | 'carbon_fiber';

export const GAMEPLAY_MATERIAL_ORDER: readonly GameplayMaterialId[] = Object.freeze([
  'aluminum',
  'graphite',
  'obsidian',
  'carbon_fiber',
]);

export type FabricationStageName =
  | 'IDLE'
  | 'LIGHT_FIELD'
  | 'OUTLINE_2D'
  | 'LAYER_GROWTH'
  | 'MATERIAL_SOLIDIFY'
  | 'SEAM_STABILIZE'
  | 'EXTINGUISHING'
  | 'COMPLETE';

export interface FabricatedSlotDiagnostics {
  readonly slotIndex: 0 | 1 | 2;
  readonly present: boolean;
  readonly pieceKey: string | null;
  readonly cellCount: number;
  readonly bboxCols: number;
  readonly bboxRows: number;
  readonly materialId: GameplayMaterialId | null;
  readonly stage: FabricationStageName;
  readonly progress: number;
  readonly worldCenter: readonly [number, number, number];
}

export interface OpticalFabricationDiagnostics {
  readonly active: boolean;
  readonly completed: boolean;
  readonly batchCount: number;
  readonly disposedBatchCount: number;
  readonly elapsedMs: number;
  readonly totalDurationMs: number;
  readonly progress: number;
  readonly activeTemporaryVisualCount: number;
  readonly slots: readonly FabricatedSlotDiagnostics[];
}

interface GameplayMaterialLibrary {
  readonly baseMaterials: Readonly<Record<GameplayMaterialId, THREE.MeshPhysicalMaterial>>;
  readonly baseEnvIntensity: Readonly<Record<GameplayMaterialId, number>>;
  readonly grooveDark: THREE.MeshBasicMaterial;
  readonly grooveLight: THREE.MeshBasicMaterial;
  readonly textures: readonly THREE.Texture[];
  dispose(): void;
}

/** Procedural 256×256 monochrome industrial micro-textures (zero external asset deps, pure grayscale). */
function createGameplayMaterialLibrary(envTexture: THREE.Texture): GameplayMaterialLibrary {
  const textures: THREE.Texture[] = [];

  // 1. Brushed Aluminum directional streak map (high-clarity metallic satin grain)
  const aluCanvas = document.createElement('canvas');
  aluCanvas.width = 256;
  aluCanvas.height = 256;
  const aluCtx = aluCanvas.getContext('2d');
  if (aluCtx) {
    aluCtx.fillStyle = '#cdd2dc';
    aluCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 188 + Math.round((Math.sin(y * 1.35) * 0.5 + Math.cos(y * 4.7) * 0.5) * 26);
      aluCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      aluCtx.fillRect(0, y, 256, 1);
    }
  }
  const aluTex = new THREE.CanvasTexture(aluCanvas);
  aluTex.wrapS = THREE.RepeatWrapping;
  aluTex.wrapT = THREE.RepeatWrapping;
  aluTex.repeat.set(1.6, 1.6);
  aluTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(aluTex);

  // 2. High-Purity Graphite velvet mid-slate mineral grain (distinct mid-tone matte between aluminum & obsidian)
  const graCanvas = document.createElement('canvas');
  graCanvas.width = 256;
  graCanvas.height = 256;
  const graCtx = graCanvas.getContext('2d');
  if (graCtx) {
    const img = graCtx.createImageData(256, 256);
    let seed = 13371;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 24) / 255 - 0.5) * 26;
      const base = Math.max(84, Math.min(136, Math.round(110 + n)));
      img.data[i] = base;
      img.data[i + 1] = base + 1;
      img.data[i + 2] = base + 3;
      img.data[i + 3] = 255;
    }
    graCtx.putImageData(img, 0, 0);
  }
  const graTex = new THREE.CanvasTexture(graCanvas);
  graTex.wrapS = THREE.RepeatWrapping;
  graTex.wrapT = THREE.RepeatWrapping;
  graTex.repeat.set(1.8, 1.8);
  graTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(graTex);

  // 3. Carbon Fiber bold diagonal 2×2 twill weave (legible woven contrast at 70° desktop view)
  const cfCanvas = document.createElement('canvas');
  cfCanvas.width = 256;
  cfCanvas.height = 256;
  const cfCtx = cfCanvas.getContext('2d');
  if (cfCtx) {
    cfCtx.fillStyle = '#14161a';
    cfCtx.fillRect(0, 0, 256, 256);
    const tile = 32;
    for (let y = 0; y < 256; y += tile) {
      for (let x = 0; x < 256; x += tile) {
        const phase = ((x / tile) + (y / tile)) % 4;
        const bright = phase < 2;
        const grad = bright
          ? cfCtx.createLinearGradient(x, y, x + tile, y)
          : cfCtx.createLinearGradient(x, y, x, y + tile);
        if (bright) {
          grad.addColorStop(0, '#2a2e38');
          grad.addColorStop(0.5, '#686e7e');
          grad.addColorStop(1, '#262a33');
        } else {
          grad.addColorStop(0, '#14161b');
          grad.addColorStop(0.5, '#343844');
          grad.addColorStop(1, '#121419');
        }
        cfCtx.fillStyle = grad;
        cfCtx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      }
    }
  }
  const cfTex = new THREE.CanvasTexture(cfCanvas);
  cfTex.wrapS = THREE.RepeatWrapping;
  cfTex.wrapT = THREE.RepeatWrapping;
  cfTex.repeat.set(1.35, 1.35);
  cfTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(cfTex);

  const aluminum = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d2d7e0'),
    map: aluTex,
    roughness: 0.23,
    metalness: 0.88,
    clearcoat: 0.38,
    clearcoatRoughness: 0.16,
    reflectivity: 0.94,
    envMap: envTexture,
    envMapIntensity: 1.85,
    vertexColors: true,
  });

  const graphite = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#8c909b'),
    map: graTex,
    roughness: 0.58,
    metalness: 0.24,
    clearcoat: 0.08,
    clearcoatRoughness: 0.45,
    reflectivity: 0.46,
    envMap: envTexture,
    envMapIntensity: 1.05,
    vertexColors: true,
  });

  const obsidian = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#121318'),
    roughness: 0.05,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.58,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#ffffff'),
    envMap: envTexture,
    envMapIntensity: 2.35,
    vertexColors: true,
  });

  const carbon_fiber = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#a0a5b2'),
    map: cfTex,
    bumpMap: cfTex,
    bumpScale: 0.028,
    roughness: 0.28,
    metalness: 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    reflectivity: 0.86,
    envMap: envTexture,
    envMapIntensity: 1.62,
    vertexColors: true,
  });

  const grooveDark = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#08090c'),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const grooveLight = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#6a6e7a'),
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  return {
    baseMaterials: { aluminum, graphite, obsidian, carbon_fiber },
    baseEnvIntensity: {
      aluminum: aluminum.envMapIntensity,
      graphite: graphite.envMapIntensity,
      obsidian: obsidian.envMapIntensity,
      carbon_fiber: carbon_fiber.envMapIntensity,
    },
    grooveDark,
    grooveLight,
    textures,
    dispose() {
      aluminum.dispose();
      graphite.dispose();
      obsidian.dispose();
      carbon_fiber.dispose();
      grooveDark.dispose();
      grooveLight.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/** Smooth elliptical downward fabrication floor pool shader (monochrome silver-white). */
function createFabricationFieldMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uScanPhase: { value: 0 },
      uColor: { value: new THREE.Color('#e4e8f4') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uScanPhase;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float pool = pow(max(0.0, 1.0 - r * r), 1.45) * 0.42;
        float core = exp(-r * r * 5.2) * 0.34;
        float rim = smoothstep(0.92, 0.965, r) * (1.0 - smoothstep(0.965, 1.0, r)) * 0.95;
        float pulseR = fract(uScanPhase);
        float scanRing = exp(-pow(r - pulseR * 0.92, 2.0) * 140.0) * 0.34 * (1.0 - pulseR);

        float alpha = (pool + core + rim + scanRing) * uOpacity * 0.72;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.85));
      }
    `,
  });
}

/** Soft radial monochrome overhead emitter aperture lens (feathered pinhole glow, zero hard disc edge). */
function createEmitterApertureMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#eef2fc') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uOpacity;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float pinhole = exp(-r * r * 14.0) * 0.92;
        float halo = pow(max(0.0, 1.0 - r * r), 2.2) * 0.42;
        float fineRing = smoothstep(0.52, 0.56, r) * (1.0 - smoothstep(0.56, 0.60, r)) * 0.32;
        float alpha = (pinhole + halo + fineRing) * uOpacity;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

/** Volumetric downward beam cone with soft Fresnel edge falloff from fixed overhead emitter [-19.6, 11.8, 0]. */
function createOverheadBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#e8ecf8') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uOpacity;
      uniform vec3 uColor;
      void main() {
        // vUv.y = 1 at top emitter aperture, 0 at floor light zone
        float verticalFade = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float softEdge = pow(facing, 1.55);
        float softFloorBoost = 0.62 + (1.0 - vUv.y) * 0.52;
        float alpha = verticalFade * softEdge * softFloorBoost * uOpacity * 0.34;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.55));
      }
    `,
  });
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministically assigns 3 distinct industrial materials for a batch (zero impact on backend RNG). */
export function assignBatchMaterials(
  batchKey: string,
  shapes: readonly (BackendPieceShape | null)[],
  overrides?: readonly GameplayMaterialId[]
): readonly (GameplayMaterialId | null)[] {
  const baseIdx = hashString(batchKey) % GAMEPLAY_MATERIAL_ORDER.length;
  const used = new Set<GameplayMaterialId>();

  return ([0, 1, 2] as const).map((slotIdx) => {
    const shape = shapes[slotIdx];
    if (!shape || shape.length === 0) return null;
    if (overrides?.[slotIdx]) {
      used.add(overrides[slotIdx]);
      return overrides[slotIdx];
    }
    const sig = shape.map(([r, c]) => `${r}:${c}`).join('|');
    let pickIdx = (baseIdx + slotIdx + (hashString(`${batchKey}_${slotIdx}_${sig}`) % 2)) % 4;
    for (let attempt = 0; attempt < 4; attempt++) {
      const mat = GAMEPLAY_MATERIAL_ORDER[(pickIdx + attempt) % 4];
      if (!used.has(mat)) {
        used.add(mat);
        return mat;
      }
    }
    return GAMEPLAY_MATERIAL_ORDER[pickIdx];
  });
}

export interface FabricatedCandidate {
  readonly slotIndex: 0 | 1 | 2;
  readonly anchor: CandidateSlotAnchor;
  readonly shape: BackendPieceShape;
  readonly materialId: GameplayMaterialId;
  readonly bboxCols: number;
  readonly bboxRows: number;
  readonly root: THREE.Group;
  readonly bodyMesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhysicalMaterial>;
}

interface SlotFabricationEntity extends FabricatedCandidate {
  readonly pieceKey: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly grooveMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  readonly outlineMesh: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  readonly scanPlaneMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly fullThickness: number;
  readonly baseEnvIntensity: number;
  readonly baseEmissive: THREE.Color;
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
  stage: FabricationStageName;
  progress: number;
}

export const FLAT_UP_QUAT = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -Math.PI * 0.5
);

/**
 * Reusable single-WebGL Optical Fabrication system for Left Vertical 3-Slot candidate Pieces.
 * Supports arbitrary repeatable batch fabrication with complete GPU disposal on clear/re-batch.
 */
export class OpticalFabricationSystem {
  public readonly group = new THREE.Group();

  private readonly slotAnchors: readonly CandidateSlotAnchor[];
  private readonly materialLib: GameplayMaterialLibrary;
  private readonly emitterPos: THREE.Vector3;

  // Persistent pooled temporary fabrication optical helpers (STRICTLY hidden when batch finishes!)
  private readonly emitterApertureGeo: THREE.PlaneGeometry;
  private readonly emitterApertureMat: THREE.ShaderMaterial;
  private readonly emitterApertureMesh: THREE.Mesh;

  private readonly beamGeo: THREE.CylinderGeometry;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly beamMesh: THREE.Mesh;

  private readonly fieldGeo: THREE.PlaneGeometry;
  private readonly fieldMats: THREE.ShaderMaterial[] = [];
  private readonly fieldMeshes: THREE.Mesh[] = [];

  private readonly slots: (SlotFabricationEntity | null)[] = [null, null, null];
  private liftedSlot: number | null = null;

  private active = false;
  private completed = false;
  private reducedMotion = false;
  private elapsedSec = 0;
  private totalDurationSec = OPTICAL_FABRICATION_CONFIG.confirmed.batchDurationMs / 1000;
  private idleClockSec = 0;
  private batchCount = 0;
  private disposedBatchCount = 0;

  // Scratch vectors (zero per-frame GC)
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(envTexture: THREE.Texture) {
    this.group.name = 'Phase23_OpticalFabricationGroup';
    this.group.visible = false;
    this.slotAnchors = buildLeftCandidateSlotAnchors();
    this.materialLib = createGameplayMaterialLibrary(envTexture);

    const [ex, ey, ez] = OPTICAL_FABRICATION_CONFIG.confirmed.fixedEmitterPos;
    this.emitterPos = new THREE.Vector3(ex, ey, ez);

    // 1. Single fixed overhead optical emitter aperture lens (feathered optical glow, zero hard disc)
    this.emitterApertureGeo = new THREE.PlaneGeometry(1.55, 1.55);
    this.emitterApertureGeo.rotateX(-Math.PI * 0.5);
    this.emitterApertureMat = createEmitterApertureMaterial();
    this.emitterApertureMesh = new THREE.Mesh(this.emitterApertureGeo, this.emitterApertureMat);
    this.emitterApertureMesh.name = 'OpticalFabrication_FixedEmitter';
    this.emitterApertureMesh.position.copy(this.emitterPos);
    this.emitterApertureMesh.visible = false;
    this.emitterApertureMesh.raycast = () => {};
    this.group.add(this.emitterApertureMesh);

    // 2. Single downward sweeping volumetric projection cone (origin FIXED at emitterPos!)
    this.beamGeo = new THREE.CylinderGeometry(
      0.16,
      GAMEPLAY_LAYOUT_CONFIG.tentative.candidateLightZoneRadius * 0.92,
      1.0,
      40,
      1,
      true
    );
    this.beamMat = createOverheadBeamMaterial();
    this.beamMesh = new THREE.Mesh(this.beamGeo, this.beamMat);
    this.beamMesh.name = 'OpticalFabrication_DownwardBeam';
    this.beamMesh.visible = false;
    this.beamMesh.raycast = () => {};
    this.group.add(this.beamMesh);

    // 3. Three elliptical floor light fields beneath Slots 0, 1, 2 (strictly hidden after fabrication)
    const r = GAMEPLAY_LAYOUT_CONFIG.tentative.candidateLightZoneRadius;
    this.fieldGeo = new THREE.PlaneGeometry(r * 2.08, r * 1.96);
    this.fieldGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 3; i++) {
      const fMat = createFabricationFieldMaterial();
      const fMesh = new THREE.Mesh(this.fieldGeo, fMat);
      fMesh.name = `OpticalFabrication_SlotField_${i}`;
      fMesh.position.copy(this.slotAnchors[i].floorCenter);
      fMesh.position.y = 0.018;
      fMesh.visible = false;
      fMesh.raycast = () => {};
      this.fieldMats.push(fMat);
      this.fieldMeshes.push(fMesh);
      this.group.add(fMesh);
    }
  }

  /**
   * Starts fabricating a new 3-slot batch of real polyomino pieces inside the confirmed 1000ms budget.
   * Cleanly disposes any prior batch first so repeated batch refreshes have ZERO resource leaks!
   */
  public startBatch(
    shapes: readonly (BackendPieceShape | null)[],
    options: {
      readonly batchKey: string;
      readonly reducedMotion: boolean;
      readonly materialOverrides?: readonly GameplayMaterialId[];
    }
  ): void {
    this.clearPieces();

    const conf = OPTICAL_FABRICATION_CONFIG.confirmed;
    const tent = OPTICAL_FABRICATION_CONFIG.tentative;
    this.reducedMotion = options.reducedMotion;
    this.totalDurationSec =
      (options.reducedMotion ? tent.reducedMotionBatchDurationMs : conf.batchDurationMs) / 1000;
    this.elapsedSec = 0;
    this.idleClockSec = 0;
    this.active = true;
    this.completed = false;
    this.batchCount += 1;
    this.group.visible = true;

    const assignedMaterials = assignBatchMaterials(
      options.batchKey,
      shapes,
      options.materialOverrides
    );
    const timeScale = this.totalDurationSec / (conf.batchDurationMs / 1000);
    const cellScale = GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellSize; // 1.008 u/cell (0.63× board 1.60 u)

    for (let i = 0; i < 3; i++) {
      const shape = shapes[i];
      const matId = assignedMaterials[i];
      if (!shape || shape.length === 0 || !matId) {
        this.slots[i] = null;
        continue;
      }

      let maxR = 0;
      let maxC = 0;
      let sumR = 0;
      let sumC = 0;
      for (const [r, c] of shape) {
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
        sumR += r + 0.5;
        sumC += c + 0.5;
      }
      const bboxRows = maxR + 1;
      const bboxCols = maxC + 1;
      // Offset polyomino centroid to exact bounding-box center so even asymmetric 4×4 shapes stay strictly centered in slot
      const bboxOffsetX = (sumC / shape.length - bboxCols * 0.5) * cellScale;
      const bboxOffsetZ = (sumR / shape.length - bboxRows * 0.5) * cellScale;

      const reliefTier: ReliefTier =
        matId === 'obsidian' ? 2 : matId === 'aluminum' || matId === 'carbon_fiber' ? 1 : 0;

      // Adapt exact real backend shape into BlueprintPiece (preserving exact orientation: zero rotation/flip!)
      const blueprintPiece: BlueprintPiece = {
        id: `CAND_${this.batchCount}_${i}`,
        cells: shape.map(([row, col]) => ({ row, col })),
        materialTier:
          matId === 'obsidian'
            ? 'obsidian'
            : matId === 'graphite'
              ? 'graphite'
              : matId === 'aluminum'
                ? 'ceramic'
                : 'glass',
        reliefTier,
      };

      const built = buildPolyominoGeometry(blueprintPiece);
      const bodyMat = this.materialLib.baseMaterials[matId].clone();
      bodyMat.transparent = true;
      bodyMat.opacity = 0;
      bodyMat.emissive = new THREE.Color('#dbe2f2');
      bodyMat.emissiveIntensity = 0;

      const bodyMesh = new THREE.Mesh(built.bodyGeometry, bodyMat);
      bodyMesh.name = `CandidatePiece_Slot${i}_${matId}`;
      bodyMesh.position.set(bboxOffsetX, 0, bboxOffsetZ);
      bodyMesh.quaternion.copy(FLAT_UP_QUAT);
      bodyMesh.scale.set(cellScale, cellScale, 0.001);
      bodyMesh.visible = false;
      bodyMesh.raycast = () => {};

      const geometries: THREE.BufferGeometry[] = [built.bodyGeometry];
      const materials: THREE.Material[] = [bodyMat];

      let grooveMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
      if (built.grooveGeometry) {
        const gMat = (
          matId === 'aluminum' ? this.materialLib.grooveDark : this.materialLib.grooveLight
        ).clone();
        gMat.opacity = 0;
        grooveMesh = new THREE.Mesh(built.grooveGeometry, gMat);
        grooveMesh.position.set(bboxOffsetX, 0, bboxOffsetZ);
        grooveMesh.quaternion.copy(FLAT_UP_QUAT);
        grooveMesh.scale.set(cellScale, cellScale, cellScale);
        grooveMesh.visible = false;
        grooveMesh.raycast = () => {};
        geometries.push(built.grooveGeometry);
        materials.push(gMat);
      }

      // Stage 2: Razor-fine 2D polyomino contour outline tracing the real shape perimeter
      const edgesGeo = new THREE.EdgesGeometry(built.bodyGeometry, 38);
      const outlineMat = new THREE.LineBasicMaterial({
        color: 0xf0f4ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const outlineMesh = new THREE.LineSegments(edgesGeo, outlineMat);
      outlineMesh.name = `CandidateOutline_Slot${i}`;
      outlineMesh.position.set(bboxOffsetX, 0, bboxOffsetZ);
      outlineMesh.quaternion.copy(FLAT_UP_QUAT);
      outlineMesh.scale.set(cellScale, cellScale, 0.04);
      outlineMesh.visible = false;
      outlineMesh.raycast = () => {};
      geometries.push(edgesGeo);
      materials.push(outlineMat);

      // Stage 3: Rising horizontal optical laser layer-scan plane
      const scanW = Math.max(1.2, bboxCols * cellScale + 0.35);
      const scanD = Math.max(1.2, bboxRows * cellScale + 0.35);
      const scanGeo = new THREE.PlaneGeometry(scanW, scanD);
      scanGeo.rotateX(-Math.PI * 0.5);
      const scanMat = new THREE.MeshBasicMaterial({
        color: 0xeef3ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const scanPlaneMesh = new THREE.Mesh(scanGeo, scanMat);
      scanPlaneMesh.name = `CandidateScanLayer_Slot${i}`;
      scanPlaneMesh.visible = false;
      scanPlaneMesh.raycast = () => {};
      geometries.push(scanGeo);
      materials.push(scanMat);

      const anchor = this.slotAnchors[i];
      const root = new THREE.Group();
      root.name = `CandidateSlotRoot_${i}`;
      root.position.set(anchor.center.x, anchor.center.y, anchor.center.z);
      root.add(bodyMesh, outlineMesh, scanPlaneMesh);
      if (grooveMesh) root.add(grooveMesh);
      this.group.add(root);

      const [winStartMs, winEndMs] = tent.slotWindowsMs[i];
      this.slots[i] = {
        slotIndex: i as 0 | 1 | 2,
        anchor,
        pieceKey: `${options.batchKey}:slot${i}`,
        shape,
        materialId: matId,
        bboxCols,
        bboxRows,
        startSec: (winStartMs / 1000) * timeScale,
        endSec: (winEndMs / 1000) * timeScale,
        root,
        bodyMesh,
        grooveMesh,
        outlineMesh,
        scanPlaneMesh,
        fullThickness: built.frontZ * cellScale,
        baseEnvIntensity: this.materialLib.baseEnvIntensity[matId],
        baseEmissive: new THREE.Color('#dbe2f2'),
        geometries,
        materials,
        stage: 'IDLE',
        progress: 0,
      };
    }

    this.step(0);
  }

  /** Cleanly removes and GPU-disposes all fabricated pieces & hides all optical helpers (zero leak!). */
  public clearPieces(): void {
    let hadAny = false;
    for (let i = 0; i < 3; i++) {
      const entity = this.slots[i];
      if (!entity) continue;
      hadAny = true;
      this.consumeSlot(i);
    }
    if (hadAny) {
      this.disposedBatchCount += 1;
    }

    this.active = false;
    this.completed = false;
    this.liftedSlot = null;
    this.elapsedSec = 0;
    this.hideAllTemporaryHelpers();
    this.group.visible = false;
  }

  public readyCandidate(index: number): FabricatedCandidate | null {
    const slot = this.slots[index];
    return this.completed && slot?.stage === 'COMPLETE' ? slot : null;
  }

  public setLiftedSlot(index: number | null): void {
    this.liftedSlot = index;
  }

  public consumeSlot(index: number): void {
    const slot = this.slots[index];
    if (!slot) return;
    slot.root.removeFromParent();
    for (const geometry of slot.geometries) geometry.dispose();
    for (const material of slot.materials) material.dispose();
    this.slots[index] = null;
    if (this.liftedSlot === index) this.liftedSlot = null;
  }

  /**
   * P2.7-A2 Convergent Wake source extractor: returns exact world cell positions & authentic
   * industrial material IDs ONLY for unconsumed candidate slots currently present in the dock.
   */
  public getRemainingCandidateCellSources(): readonly {
    readonly slotIndex: 0 | 1 | 2;
    readonly worldPos: readonly [number, number, number];
    readonly material: GameplayMaterialId;
  }[] {
    const cellScale = GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellSize;
    const sources: {
      readonly slotIndex: 0 | 1 | 2;
      readonly worldPos: readonly [number, number, number];
      readonly material: GameplayMaterialId;
    }[] = [];

    for (let i = 0; i < 3; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      const basePos = slot.root.position;
      const halfCols = (slot.bboxCols - 1) * 0.5;
      const halfRows = (slot.bboxRows - 1) * 0.5;
      for (const [r, c] of slot.shape) {
        const wx = basePos.x + (c - halfCols) * cellScale;
        const wy = basePos.y + slot.fullThickness * 0.5;
        const wz = basePos.z + (r - halfRows) * cellScale;
        sources.push({
          slotIndex: slot.slotIndex,
          worldPos: [wx, wy, wz],
          material: slot.materialId,
        });
      }
    }
    return sources;
  }

  /**
   * P2.7-A2/A3 hook: smoothly dissolves an unconsumed candidate slot into Convergent Wake
   * without mutating shared resources or leaving orphaned meshes.
   */
  public setTerminalRetractProgress(slotIndex: 0 | 1 | 2, progress01: number): void {
    const slot = this.slots[slotIndex];
    if (!slot) return;
    const p = THREE.MathUtils.clamp(progress01, 0, 1);
    const cellScale = GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellSize;
    if (p >= 0.98) {
      slot.root.visible = false;
      return;
    }
    const shrink = 1 - p * p * (3 - 2 * p);
    slot.root.visible = true;
    slot.bodyMesh.scale.set(
      cellScale * Math.max(0.05, shrink),
      cellScale * Math.max(0.05, shrink),
      cellScale * Math.max(0.05, shrink)
    );
    slot.bodyMesh.material.emissiveIntensity = Math.sin(p * Math.PI) * 0.35;
    if (slot.grooveMesh) {
      slot.grooveMesh.visible = shrink > 0.25;
    }
  }

  public getBoardMaterial(id: GameplayMaterialId): THREE.MeshPhysicalMaterial {
    return this.materialLib.baseMaterials[id];
  }

  private hideAllTemporaryHelpers(): void {
    this.emitterApertureMesh.visible = false;
    this.emitterApertureMat.uniforms.uOpacity.value = 0;
    this.beamMesh.visible = false;
    this.beamMat.uniforms.uOpacity.value = 0;
    for (let i = 0; i < 3; i++) {
      this.fieldMeshes[i].visible = false;
      this.fieldMats[i].uniforms.uOpacity.value = 0;
      const entity = this.slots[i];
      if (entity) {
        entity.outlineMesh.visible = false;
        entity.outlineMesh.material.opacity = 0;
        entity.scanPlaneMesh.visible = false;
        entity.scanPlaneMesh.material.opacity = 0;
      }
    }
  }

  /**
   * Advances active 1000ms fabrication or subtle idle hover once pieces are complete in GAME_READY.
   */
  public step(dt: number, reducedMotionOverride?: boolean): {
    readonly completed: boolean;
    readonly progress: number;
  } {
    const reduce = reducedMotionOverride ?? this.reducedMotion;
    const tent = OPTICAL_FABRICATION_CONFIG.tentative;
    const cellScale = GAMEPLAY_LAYOUT_CONFIG.tentative.dockCellSize;

    // Gentle zero-G idle hover for finished pieces in GAME_READY (zero leftover optical helpers!)
    if (!this.active) {
      if (this.completed && !reduce) {
        this.idleClockSec += dt;
        for (let i = 0; i < 3; i++) {
          const e = this.slots[i];
          if (!e || this.liftedSlot === i) continue;
          const bob = Math.sin(this.idleClockSec * tent.idleHoverBobSpeed + i * 2.09) * tent.idleHoverBobAmp;
          e.root.position.set(e.anchor.center.x, e.anchor.center.y + bob, e.anchor.center.z);
        }
      }
      return { completed: this.completed, progress: this.completed ? 1 : 0 };
    }

    this.elapsedSec = Math.min(this.totalDurationSec, this.elapsedSec + dt);
    const globalP =
      this.totalDurationSec > 0 ? THREE.MathUtils.clamp(this.elapsedSec / this.totalDurationSec, 0, 1) : 1;

    // Aim single fixed overhead beam smoothly toward the currently dominant active fabrication slot
    let beamWeightSum = 0;
    this.tmpTarget.set(0, 0, 0);
    let peakBeamStrength = 0;

    for (let i = 0; i < 3; i++) {
      const e = this.slots[i];
      const fMesh = this.fieldMeshes[i];
      const fMat = this.fieldMats[i];

      if (!e) {
        fMesh.visible = false;
        fMat.uniforms.uOpacity.value = 0;
        continue;
      }

      const slotDur = Math.max(0.01, e.endSec - e.startSec);
      const u = THREE.MathUtils.clamp((this.elapsedSec - e.startSec) / slotDur, 0, 1);
      e.progress = Math.round(u * 1000) / 1000;

      if (this.elapsedSec < e.startSec) {
        e.stage = 'IDLE';
        e.bodyMesh.visible = false;
        e.outlineMesh.visible = false;
        e.scanPlaneMesh.visible = false;
        if (e.grooveMesh) e.grooveMesh.visible = false;
        fMesh.visible = false;
        fMat.uniforms.uOpacity.value = 0;
        continue;
      }

      const st = tent.stages;
      // Stage 1 & 6: Elliptical floor light field envelope
      const fieldIn = smoothstep(st.lightFieldIn[0], st.lightFieldIn[1], u);
      const fieldOut = 1 - smoothstep(st.fieldExtinguish[0], st.fieldExtinguish[1], u);
      const fieldAlpha = fieldIn * fieldOut;

      fMesh.visible = fieldAlpha > 0.01;
      fMat.uniforms.uOpacity.value = fieldAlpha;
      fMat.uniforms.uScanPhase.value = u * 2.2;

      if (fieldAlpha > 0.02) {
        const w = fieldAlpha * (1 - smoothstep(0.76, 1.0, u));
        this.tmpTarget.addScaledVector(e.anchor.floorCenter, w);
        beamWeightSum += w;
        if (fieldAlpha > peakBeamStrength) peakBeamStrength = fieldAlpha;
      }

      // Stage 2: 2D Polyomino Contour Outline
      const outIn = smoothstep(st.outlineBuild[0], st.outlineBuild[1], u);
      const outOut = 1 - smoothstep(0.76, 0.94, u);
      const outAlpha = outIn * outOut;
      e.outlineMesh.visible = outAlpha > 0.01;
      e.outlineMesh.material.opacity = outAlpha * 0.86;

      // Stage 3: Layer-by-Layer Upward Thickness Growth
      const growU = smoothstep(st.layerGrowth[0], st.layerGrowth[1], u);
      const bodyVisible = growU > 0.005;
      e.bodyMesh.visible = bodyVisible;
      // ExtrudeGeometry local Z -> world Y via FLAT_UP_QUAT, so scale.z controls upward physical thickness!
      const zScale = Math.max(0.01, growU) * cellScale;
      e.bodyMesh.scale.set(cellScale, cellScale, zScale);
      e.outlineMesh.scale.set(cellScale, cellScale, Math.max(0.06, growU) * cellScale);

      // Rising optical laser scan layer right at the active growing top surface
      const scanAlpha =
        u > st.layerGrowth[0] && u < st.layerGrowth[1] + 0.08
          ? Math.sin(
              THREE.MathUtils.clamp(
                (u - st.layerGrowth[0]) / (st.layerGrowth[1] - st.layerGrowth[0] + 0.08),
                0,
                1
              ) * Math.PI
            )
          : 0;
      e.scanPlaneMesh.visible = scanAlpha > 0.01;
      e.scanPlaneMesh.position.y = Math.max(0.02, growU * e.fullThickness);
      e.scanPlaneMesh.material.opacity = scanAlpha * 0.42;

      // Stage 4: Authentic 3D Material Formation (optical glow -> solid monochrome PBR)
      const matU = smoothstep(st.materialSolidify[0], st.materialSolidify[1], u);
      const opacity = THREE.MathUtils.lerp(0.32, 1.0, smoothstep(0.0, 0.55, growU) * 0.5 + matU * 0.5);
      e.bodyMesh.material.opacity = u >= 0.96 ? 1.0 : opacity;
      e.bodyMesh.material.transparent = u < 0.96;
      e.bodyMesh.material.depthWrite = u >= 0.45;

      // Stage 5: Cell Seams & Surface Finish Stabilization
      const seamU = smoothstep(st.seamStabilize[0], st.seamStabilize[1], u);
      const finishPulse =
        u >= st.seamStabilize[0] && u < 1.0
          ? Math.sin(((u - st.seamStabilize[0]) / (1 - st.seamStabilize[0])) * Math.PI) * 0.48
          : 0;
      const printGlow = (1 - matU) * 0.42 * smoothstep(st.layerGrowth[0], st.layerGrowth[0] + 0.12, u);
      e.bodyMesh.material.emissive.copy(e.baseEmissive);
      e.bodyMesh.material.emissiveIntensity = printGlow + finishPulse * 0.12;
      e.bodyMesh.material.envMapIntensity = e.baseEnvIntensity * (1 + finishPulse * 0.55);

      if (e.grooveMesh) {
        e.grooveMesh.visible = seamU > 0.02;
        const baseGrooveOpacity = e.materialId === 'aluminum' ? 0.55 : 0.38;
        e.grooveMesh.material.opacity = seamU * baseGrooveOpacity;
      }

      // Track human-readable stage name for diagnostics
      if (u >= 1) e.stage = 'COMPLETE';
      else if (u >= st.fieldExtinguish[0]) e.stage = 'EXTINGUISHING';
      else if (u >= st.seamStabilize[0]) e.stage = 'SEAM_STABILIZE';
      else if (u >= st.materialSolidify[0]) e.stage = 'MATERIAL_SOLIDIFY';
      else if (u >= st.layerGrowth[0]) e.stage = 'LAYER_GROWTH';
      else if (u >= st.outlineBuild[0]) e.stage = 'OUTLINE_2D';
      else e.stage = 'LIGHT_FIELD';
    }

    // Update fixed overhead emitter aperture & downward beam aiming strictly from fixed emitterPos
    const overallEnv = smoothstep(0.0, 0.08, globalP) * (1 - smoothstep(0.88, 1.0, globalP));
    const emitterAlpha = Math.max(overallEnv, peakBeamStrength);
    this.emitterApertureMesh.visible = emitterAlpha > 0.01;
    this.emitterApertureMat.uniforms.uOpacity.value = emitterAlpha * 0.85;

    if (beamWeightSum > 0.01 && emitterAlpha > 0.01) {
      this.tmpTarget.divideScalar(beamWeightSum);
      this.tmpDir.subVectors(this.tmpTarget, this.emitterPos);
      const beamLen = this.tmpDir.length();
      this.tmpMid.addVectors(this.emitterPos, this.tmpTarget).multiplyScalar(0.5);
      this.beamMesh.visible = true;
      this.beamMesh.position.copy(this.tmpMid);
      this.beamMesh.scale.set(1, beamLen, 1);
      // Cylinder local +Y points toward top (emitterPos), so align local +Y with (emitterPos - target)
      this.tmpDir.negate().normalize();
      this.beamMesh.quaternion.setFromUnitVectors(this.upAxis, this.tmpDir);
      this.beamMat.uniforms.uOpacity.value = Math.min(1, peakBeamStrength * 1.15);
    } else {
      this.beamMesh.visible = false;
      this.beamMat.uniforms.uOpacity.value = 0;
    }

    if (this.elapsedSec >= this.totalDurationSec) {
      // Lock all pieces cleanly at 100% solid PBR & extinguish 100% of temporary fabrication helpers!
      this.active = false;
      this.completed = true;
      this.hideAllTemporaryHelpers();
      for (let i = 0; i < 3; i++) {
        const e = this.slots[i];
        if (!e) continue;
        e.stage = 'COMPLETE';
        e.progress = 1;
        e.bodyMesh.visible = true;
        e.bodyMesh.raycast = THREE.Mesh.prototype.raycast;
        e.bodyMesh.scale.set(cellScale, cellScale, cellScale);
        e.bodyMesh.material.opacity = 1;
        e.bodyMesh.material.transparent = false;
        e.bodyMesh.material.depthWrite = true;
        e.bodyMesh.material.emissiveIntensity = 0;
        e.bodyMesh.material.envMapIntensity = e.baseEnvIntensity;
        if (e.grooveMesh) {
          e.grooveMesh.visible = true;
          e.grooveMesh.material.opacity = e.materialId === 'aluminum' ? 0.55 : 0.38;
        }
      }
      return { completed: true, progress: 1 };
    }

    return { completed: false, progress: globalP };
  }

  /**
   * P3.1 X-RAY visual adaptation: flattens & recesses the 3D left candidate dock cleanly while
   * X-RAY's 14% left ACTION SPACE displays the exact same authoritative candidate slots in 2D.
   * Never destroys `slots` or alters `readyCandidate()` so AI execution continues uninterrupted!
   */
  public setXRayVisualBlend(factor: number): void {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    const hide3d = f > 0.82;
    for (let i = 0; i < 3; i++) {
      const e = this.slots[i];
      if (!e || this.liftedSlot === i) continue;
      e.root.visible = !hide3d;
      if (!hide3d) {
        const yFlat = THREE.MathUtils.lerp(1.0, 0.1, f);
        e.root.scale.set(1, yFlat, 1);
      } else {
        e.root.scale.setScalar(1);
      }
    }
    if (hide3d) {
      this.emitterApertureMesh.visible = false;
      this.beamMesh.visible = false;
      for (let i = 0; i < 3; i++) {
        this.fieldMeshes[i].visible = false;
      }
    }
  }

  public getDiagnostics(): OpticalFabricationDiagnostics {
    let tempVisCount = 0;
    if (this.emitterApertureMesh.visible) tempVisCount += 1;
    if (this.beamMesh.visible) tempVisCount += 1;
    for (let i = 0; i < 3; i++) {
      if (this.fieldMeshes[i].visible) tempVisCount += 1;
      const e = this.slots[i];
      if (e?.outlineMesh.visible) tempVisCount += 1;
      if (e?.scanPlaneMesh.visible) tempVisCount += 1;
    }

    const progress =
      this.totalDurationSec > 0 ? THREE.MathUtils.clamp(this.elapsedSec / this.totalDurationSec, 0, 1) : 0;

    return {
      active: this.active,
      completed: this.completed,
      batchCount: this.batchCount,
      disposedBatchCount: this.disposedBatchCount,
      elapsedMs: Math.round(this.elapsedSec * 1000),
      totalDurationMs: Math.round(this.totalDurationSec * 1000),
      progress: Math.round(progress * 1000) / 1000,
      activeTemporaryVisualCount: tempVisCount,
      slots: ([0, 1, 2] as const).map((idx) => {
        const e = this.slots[idx];
        const a = this.slotAnchors[idx];
        return {
          slotIndex: idx,
          present: Boolean(e),
          pieceKey: e?.pieceKey ?? null,
          cellCount: e?.shape.length ?? 0,
          bboxCols: e?.bboxCols ?? 0,
          bboxRows: e?.bboxRows ?? 0,
          materialId: e?.materialId ?? null,
          stage: e?.stage ?? 'IDLE',
          progress: e?.progress ?? 0,
          worldCenter: [
            Math.round(a.center.x * 1000) / 1000,
            Math.round(a.center.y * 1000) / 1000,
            Math.round(a.center.z * 1000) / 1000,
          ],
        };
      }),
    };
  }

  public dispose(): void {
    this.clearPieces();
    this.emitterApertureGeo.dispose();
    this.emitterApertureMat.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
    this.fieldGeo.dispose();
    for (const m of this.fieldMats) m.dispose();
    this.materialLib.dispose();
  }
}
