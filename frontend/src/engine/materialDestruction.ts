import * as THREE from 'three';
import {
  BOARD_CELL_SIZE,
  logicalToWorldCellCenter,
} from './boardConstruction';
import type { GameplayMaterialId, OpticalFabricationSystem } from './opticalFabrication';
import { BEVEL_THICKNESS, DESIRED_SEAM_GAP, RELIEF_DEPTHS } from './polyominoGeometry';

export type DestructionMaterialId = GameplayMaterialId | 'unknown';

export interface AluminumDestructionParams {
  /** Confirmed: 32 blocks per cell (4×4×2 precision segmentation) */
  readonly blockCount: number;
  /** Confirmed: 700 ms */
  readonly durationMs: number;
  /** Confirmed: 1.35 cells */
  readonly spreadCells: number;
  /** Confirmed (DD-020): 0.40 cells */
  readonly liftCells: number;
  /** Confirmed: 360 deg */
  readonly maxTumbleDeg: number;
  /** Confirmed: 0.9g */
  readonly gravityG: number;
  /** Confirmed: 0.40 */
  readonly friction: number;
  /** Confirmed (DD-020): 65% */
  readonly flashIntensity: number;
  /** Engineering trial: fadeout start normalized progress */
  readonly fadeStart: number;
}

export interface GraphiteDestructionParams {
  /** Confirmed: 800 particles per cell */
  readonly particleCount: number;
  /** Confirmed: 0.040 cells */
  readonly particleSizeCells: number;
  /** Confirmed: 80% mist/fog intensity */
  readonly mistIntensity: number;
  /** Confirmed: 900 ms */
  readonly durationMs: number;
  /** Latest prompt reconciliation: 1.25 cells (historical DD-020 had 1.50 cells) */
  readonly spreadCells: number;
  /** Confirmed (DD-020): 0.65 cells */
  readonly liftCells: number;
  /** Confirmed: 0.65 air damping */
  readonly airDamping: number;
  /** Confirmed (DD-020): 65% */
  readonly flashIntensity: number;
  /** Engineering trial: fadeout start normalized progress */
  readonly fadeStart: number;
}

export interface ObsidianDestructionParams {
  /** Confirmed: 18 irregular sharp shards per cell */
  readonly shardCount: number;
  /** P2.5 Rev.1 trial: post-detachment target shard visual scale (0.65 = 65%; Baseline = 1.00) */
  readonly shardVisualScale: number;
  /** Confirmed: 120 ms crack network formation (included inside durationMs) */
  readonly crackDurationMs: number;
  /** P2.5 Rev.1 trial: crack hairline luminance (0.35 = 35%; Baseline = 0.60) */
  readonly crackBrightness: number;
  /** Confirmed: 1100 ms total duration (crack + separation) */
  readonly durationMs: number;
  /** P2.5 Rev.1 trial: horizontal spread radius (0.95 cells; Baseline = 1.40 cells) */
  readonly spreadCells: number;
  /** P2.5 Rev.1 trial: vertical pop lift (0.34 cells; Baseline = 0.45 cells) */
  readonly liftCells: number;
  /** P2.5 Rev.1 trial: max tumble rotation (360 deg; Baseline = 540 deg) */
  readonly maxTumbleDeg: number;
  /** Confirmed: 0.55 friction */
  readonly friction: number;
  /** P2.5 Rev.1 trial: controlled shard specular/reflection strength (0.50 = 50%; Baseline = 1.00) */
  readonly facetReflectivity: number;
  /** P2.5 Rev.1 trial: shard surface micro-roughness (0.24 satin volcanic glass; Baseline = 0.04 mirror) */
  readonly shardRoughness: number;
  /** Engineering trial: fadeout start normalized progress */
  readonly fadeStart: number;
}

export interface CarbonFiberDestructionParams {
  /** Latest prompt baseline: 24 directional curved bundles per cell (historical DD-020 had 80) */
  readonly bundleCount: number;
  /** Engineering trial: visual sub-strands sculpted per bundle (1..4) */
  readonly strandsPerBundle: number;
  /** Latest prompt baseline: 1000 ms (historical DD-020 had 900 ms) */
  readonly durationMs: number;
  /** Latest prompt baseline: 1.20 cells (historical DD-020 had 0.55 cells) */
  readonly bundleLengthCells: number;
  /** Engineering trial: legible 3D width in cells (0.028 default, tunable) */
  readonly bundleWidthCells: number;
  /** Engineering trial: radial stress release spread in cells */
  readonly spreadCells: number;
  /** Engineering trial: upward stress lift in cells */
  readonly liftCells: number;
  /** Latest prompt baseline: 0.70 elastic rebound damping */
  readonly reboundDamping: number;
  /** Confirmed (DD-020): 65% release highlight */
  readonly highlightIntensity: number;
  /** Engineering trial: fadeout start normalized progress */
  readonly fadeStart: number;
}

export interface MaterialDestructionConfig {
  readonly aluminum: AluminumDestructionParams;
  readonly graphite: GraphiteDestructionParams;
  readonly obsidian: ObsidianDestructionParams;
  readonly carbon_fiber: CarbonFiberDestructionParams;
}

export interface MaterialDestructionConfigPatch {
  readonly aluminum?: Partial<AluminumDestructionParams>;
  readonly graphite?: Partial<GraphiteDestructionParams>;
  readonly obsidian?: Partial<ObsidianDestructionParams>;
  readonly carbon_fiber?: Partial<CarbonFiberDestructionParams>;
}

/** Preserved P2.5 original obsidian destruction parameters for live A/B baseline comparison in Lab. */
export const OBSIDIAN_BASELINE_PARAMS: ObsidianDestructionParams = Object.freeze({
  shardCount: 18,
  shardVisualScale: 1.0,
  crackDurationMs: 120,
  crackBrightness: 0.6,
  durationMs: 1100,
  spreadCells: 1.4,
  liftCells: 0.45,
  maxTumbleDeg: 540,
  friction: 0.55,
  facetReflectivity: 1.0,
  shardRoughness: 0.04,
  fadeStart: 0.68,
});

/** P2.5 Rev.1 refined obsidian destruction defaults (compact, restrained satin-glass shards). */
export const OBSIDIAN_REV1_PARAMS: ObsidianDestructionParams = Object.freeze({
  shardCount: 18,
  shardVisualScale: 0.65,
  crackDurationMs: 120,
  crackBrightness: 0.35,
  durationMs: 1100,
  spreadCells: 0.95,
  liftCells: 0.34,
  maxTumbleDeg: 360,
  friction: 0.55,
  facetReflectivity: 0.5,
  shardRoughness: 0.24,
  fadeStart: 0.64,
});

export const MATERIAL_DESTRUCTION_DEFAULTS: MaterialDestructionConfig = Object.freeze({
  aluminum: Object.freeze({
    blockCount: 32,
    durationMs: 700,
    spreadCells: 1.35,
    liftCells: 0.4,
    maxTumbleDeg: 360,
    gravityG: 0.9,
    friction: 0.4,
    flashIntensity: 0.65,
    fadeStart: 0.62,
  }),
  graphite: Object.freeze({
    particleCount: 800,
    particleSizeCells: 0.04,
    mistIntensity: 0.8,
    durationMs: 900,
    spreadCells: 1.25,
    liftCells: 0.65,
    airDamping: 0.65,
    flashIntensity: 0.65,
    fadeStart: 0.46,
  }),
  obsidian: OBSIDIAN_REV1_PARAMS,
  carbon_fiber: Object.freeze({
    bundleCount: 24,
    strandsPerBundle: 3,
    durationMs: 1000,
    bundleLengthCells: 1.2,
    bundleWidthCells: 0.036,
    spreadCells: 1.55,
    liftCells: 0.55,
    reboundDamping: 0.7,
    highlightIntensity: 0.65,
    fadeStart: 0.66,
  }),
});

export interface MaterialDestructionDiagnostics {
  readonly active: boolean;
  readonly activeAluminumBlocks: number;
  readonly activeGraphiteParticles: number;
  readonly activeGraphiteMistPuffs: number;
  readonly activeObsidianCracks: number;
  readonly activeObsidianShards: number;
  readonly activeCarbonBundles: number;
  readonly activeUnknownCells: number;
  readonly totalActiveElements: number;
  readonly peakActiveElements: number;
  readonly totalCellsSpawned: number;
  readonly spawnedByMaterial: Readonly<Record<DestructionMaterialId, number>>;
  readonly graphiteDensityScale: number;
  readonly poolUtilization: {
    readonly aluminumPct: number;
    readonly graphitePct: number;
    readonly obsidianPct: number;
    readonly carbonPct: number;
  };
}

// Placed cell world footprints derived directly from polyominoGeometry.ts + humanPlacement.ts
const CELL_FOOTPRINT = (1 - DESIRED_SEAM_GAP) * BOARD_CELL_SIZE; // 1.5072 u
const CELL_HEIGHT_BY_MAT: Readonly<Record<DestructionMaterialId, number>> = {
  graphite: (RELIEF_DEPTHS[0] + BEVEL_THICKNESS * 2) * BOARD_CELL_SIZE, // 0.6784 u
  aluminum: (RELIEF_DEPTHS[1] + BEVEL_THICKNESS * 2) * BOARD_CELL_SIZE, // 0.8704 u
  carbon_fiber: (RELIEF_DEPTHS[1] + BEVEL_THICKNESS * 2) * BOARD_CELL_SIZE, // 0.8704 u
  obsidian: (RELIEF_DEPTHS[2] + BEVEL_THICKNESS * 2) * BOARD_CELL_SIZE, // 1.0624 u
  unknown: (RELIEF_DEPTHS[1] + BEVEL_THICKNESS * 2) * BOARD_CELL_SIZE, // 0.8704 u
};

// Deterministic hash PRNG in [0, 1)
function detHash(seed: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Patches a cloned MeshPhysicalMaterial with per-instance opacity (`aInstAlpha`) and
 * crisp monochrome specular/emissive flash (`aInstFlash`), preserving 100% of Three.js IBL PBR!
 */
function enhanceInstancedPhysicalMaterial(
  base: THREE.MeshPhysicalMaterial,
  cacheKey: string
): THREE.MeshPhysicalMaterial {
  const mat = base.clone();
  mat.vertexColors = false;
  mat.transparent = true;
  mat.opacity = 1;
  mat.depthWrite = true;
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aInstAlpha;
        attribute float aInstFlash;
        varying float vInstAlpha;
        varying float vInstFlash;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vInstAlpha = aInstAlpha;
        vInstFlash = aInstFlash;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vInstAlpha;
        varying float vInstFlash;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.86, 0.89, 0.95) * vInstFlash * 0.58;`
      )
      .replace(
        '#include <dithering_fragment>',
        `gl_FragColor.a *= clamp(vInstAlpha, 0.0, 1.0);
        if (gl_FragColor.a < 0.015) discard;
        #include <dithering_fragment>`
      );
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Dedicated obsidian volcanic-glass shard physical material enhancer (P2.5 Rev.1).
 * Preserves deep volcanic obsidian darkness while replacing blinding full-face white specular
 * sheets with controlled grazing fracture-edge reflections and a photographic highlight soft-knee.
 * When `uObsReflectivity` is set to 1.0 (Baseline preset), reproduces original P2.5 glare behavior
 * cleanly for direct A/B comparison without touching scene lights, global exposure, or other materials.
 */
function enhanceObsidianShardMaterial(
  base: THREE.MeshPhysicalMaterial,
  reflectivityUniform: { value: number }
): THREE.MeshPhysicalMaterial {
  const mat = base.clone();
  mat.color = new THREE.Color('#0d0f14');
  mat.vertexColors = false;
  mat.transparent = true;
  mat.opacity = 1;
  mat.depthWrite = true;
  mat.customProgramCacheKey = () => 'p25_obs_inst_pbr_rev1_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uObsReflectivity = reflectivityUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aInstAlpha;
        attribute float aInstFlash;
        varying float vInstAlpha;
        varying float vInstFlash;
        varying vec3 vObsWorldNormal;
        varying vec3 vObsViewDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vInstAlpha = aInstAlpha;
        vInstFlash = aInstFlash;
        mat3 obsInstRot = mat3(instanceMatrix);
        vec4 obsWorldPos = modelMatrix * (instanceMatrix * vec4(transformed, 1.0));
        vObsWorldNormal = normalize(mat3(modelMatrix) * (obsInstRot * objectNormal));
        vObsViewDir = normalize(cameraPosition - obsWorldPos.xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uObsReflectivity;
        varying float vInstAlpha;
        varying float vInstFlash;
        varying vec3 vObsWorldNormal;
        varying vec3 vObsViewDir;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 obsN = normalize(vObsWorldNormal);
        vec3 obsV = normalize(vObsViewDir);
        float obsGrazing = pow(1.0 - clamp(abs(dot(obsN, obsV)), 0.0, 1.0), 2.3);
        float obsBaselineMix = smoothstep(0.84, 0.99, uObsReflectivity);
        // Edge-concentrated fracture glint in Rev.1; full-face glint restored in Baseline (1.0)
        float obsEdgeWeight = mix(0.14 + 0.86 * obsGrazing, 1.0, obsBaselineMix);
        float obsFlashGain = mix(0.30, 0.58, obsBaselineMix);
        totalEmissiveRadiance += vec3(0.76, 0.80, 0.88) * vInstFlash * obsEdgeWeight * obsFlashGain;`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          // Restrained highlight shoulder for dark volcanic glass: suppresses blinding flat-face whiteouts
          // during tumble while keeping deep dark obsidian body and crisp beveled rim highlights intact.
          float obsBaseBlend = smoothstep(0.86, 0.99, uObsReflectivity);
          if (obsBaseBlend < 0.99) {
            float luma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            float kneeStart = mix(0.18, 0.52, uObsReflectivity);
            float kneeCap = mix(0.38, 0.74, uObsReflectivity);
            if (luma > kneeStart) {
              float excess = luma - kneeStart;
              float span = max(0.06, kneeCap - kneeStart);
              float compressed = kneeStart + span * (1.0 - exp(-excess / span));
              float ratio = mix(compressed / max(luma, 1e-4), 1.0, obsBaseBlend);
              gl_FragColor.rgb *= ratio;
            }
          }
        }
        gl_FragColor.a *= clamp(vInstAlpha, 0.0, 1.0);
        if (gl_FragColor.a < 0.015) discard;
        #include <dithering_fragment>`
      );
  };
  mat.needsUpdate = true;
  return mat;
}

interface Vec2 {
  readonly x: number;
  readonly y: number;
}

interface VoronoiShardTemplate {
  readonly id: number;
  readonly centroidX: number;
  readonly centroidZ: number;
  readonly area: number;
  readonly radialDist: number;
  readonly geometry: THREE.BufferGeometry;
}

interface VoronoiTemplateSet {
  readonly shardCount: number;
  readonly shards: readonly VoronoiShardTemplate[];
  readonly crackPositions: Float32Array;
  readonly crackRadialDist: Float32Array;
  readonly crackVertexCount: number;
}

/** Exact Sutherland-Hodgman half-plane clip: keep points where (p - mid) · dir <= 0 */
function clipPolygonHalfPlane(
  poly: readonly Vec2[],
  midX: number,
  midY: number,
  dirX: number,
  dirY: number
): Vec2[] {
  if (poly.length === 0) return [];
  const out: Vec2[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const da = (a.x - midX) * dirX + (a.y - midY) * dirY;
    const db = (b.x - midX) * dirX + (b.y - midY) * dirY;
    const aIn = da <= 1e-6;
    const bIn = db <= 1e-6;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    } else if (!aIn && bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      out.push(b);
    }
  }
  return out;
}

function buildVoronoiObsidianTemplate(shardCount: number): VoronoiTemplateSet {
  const count = Math.max(8, Math.min(28, Math.round(shardCount)));
  const half = CELL_FOOTPRINT * 0.5;
  const height = CELL_HEIGHT_BY_MAT.obsidian;

  // Generate well-spaced radial fracture sites (inner impact core + sharp angular fracture rings)
  const sites: Vec2[] = [];
  const innerCount = Math.max(3, Math.round(count * 0.22));
  const midCount = Math.max(4, Math.round(count * 0.39));
  const outerCount = Math.max(1, count - innerCount - midCount);

  for (let i = 0; i < innerCount; i++) {
    const ang = (i / innerCount) * Math.PI * 2 + detHash(101 + i * 17) * 0.55;
    const rad = half * (0.14 + detHash(203 + i * 29) * 0.16);
    sites.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad });
  }
  for (let i = 0; i < midCount; i++) {
    const ang = ((i + 0.35) / midCount) * Math.PI * 2 + (detHash(307 + i * 31) - 0.5) * 0.42;
    const rad = half * (0.44 + detHash(409 + i * 37) * 0.18);
    sites.push({
      x: THREE.MathUtils.clamp(Math.cos(ang) * rad, -half * 0.84, half * 0.84),
      y: THREE.MathUtils.clamp(Math.sin(ang) * rad, -half * 0.84, half * 0.84),
    });
  }
  for (let i = 0; i < outerCount; i++) {
    const ang = ((i + 0.15) / outerCount) * Math.PI * 2 + (detHash(521 + i * 43) - 0.5) * 0.36;
    const rad = half * (0.76 + detHash(613 + i * 47) * 0.22);
    sites.push({
      x: THREE.MathUtils.clamp(Math.cos(ang) * rad, -half * 0.92, half * 0.92),
      y: THREE.MathUtils.clamp(Math.sin(ang) * rad, -half * 0.92, half * 0.92),
    });
  }

  const baseSquare: Vec2[] = [
    { x: -half, y: -half },
    { x: half, y: -half },
    { x: half, y: half },
    { x: -half, y: half },
  ];

  const shards: VoronoiShardTemplate[] = [];
  const crackSegs: number[] = [];
  const crackDists: number[] = [];
  const seenEdges = new Set<string>();
  const maxRad = half * Math.SQRT2;
  const edgeSnap = (v: number) => Math.round(v * 200);

  for (let i = 0; i < sites.length; i++) {
    let poly: Vec2[] = baseSquare;
    const si = sites[i];
    for (let j = 0; j < sites.length; j++) {
      if (i === j) continue;
      const sj = sites[j];
      const midX = (si.x + sj.x) * 0.5;
      const midY = (si.y + sj.y) * 0.5;
      const dirX = sj.x - si.x;
      const dirY = sj.y - si.y;
      poly = clipPolygonHalfPlane(poly, midX, midY, dirX, dirY);
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;

    // Compute exact polygon centroid and signed area
    let cx = 0;
    let cy = 0;
    let area2 = 0;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const cross = a.x * b.y - b.x * a.y;
      area2 += cross;
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
    }
    if (Math.abs(area2) < 1e-5) continue;
    cx /= 3 * area2;
    cy /= 3 * area2;

    // Collect shared interior fracture edges (guaranteed 100% geometric match with extruded shards!)
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const onOuterBorder =
        (Math.abs(a.x - half) < 0.01 && Math.abs(b.x - half) < 0.01) ||
        (Math.abs(a.x + half) < 0.01 && Math.abs(b.x + half) < 0.01) ||
        (Math.abs(a.y - half) < 0.01 && Math.abs(b.y - half) < 0.01) ||
        (Math.abs(a.y + half) < 0.01 && Math.abs(b.y + half) < 0.01);
      if (onOuterBorder) continue;

      const ka = `${edgeSnap(a.x)},${edgeSnap(a.y)}`;
      const kb = `${edgeSnap(b.x)},${edgeSnap(b.y)}`;
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);

      // Subdivide each crack segment into 2 segments for smooth center-out propagation gradient
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const da = Math.hypot(a.x, a.y) / maxRad;
      const dm = Math.hypot(mx, my) / maxRad;
      const db = Math.hypot(b.x, b.y) / maxRad;

      crackSegs.push(a.x, 0, a.y, mx, 0, my, mx, 0, my, b.x, 0, b.y);
      crackDists.push(da, dm, dm, db);
    }

    // Build sharp-faceted extruded 3D shard centered at its own centroid (cx, height/2, cy)
    // Slight 1.8% inward seam inset exposes crisp glassy fracture bevels right on separation
    const shape = new THREE.Shape();
    for (let k = 0; k < poly.length; k++) {
      const px = (poly[k].x - cx) * 0.982;
      const py = -(poly[k].y - cy) * 0.982; // Extrude X-Y -> rotateX(-PI/2) maps +Y -> -Z, so negate to preserve Z!
      if (k === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();

    const bevelT = 0.032;
    const extrudeDepth = Math.max(0.12, height - bevelT * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: 0.018,
      bevelSegments: 1, // Razor-sharp volcanic glass facet bevels
    });
    geo.translate(0, 0, -extrudeDepth * 0.5);
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();

    shards.push({
      id: shards.length,
      centroidX: cx,
      centroidZ: cy,
      area: Math.abs(area2) * 0.5,
      radialDist: Math.hypot(cx, cy) / maxRad,
      geometry: geo,
    });
  }

  return {
    shardCount: shards.length,
    shards,
    crackPositions: new Float32Array(crackSegs),
    crackRadialDist: new Float32Array(crackDists),
    crackVertexCount: crackDists.length,
  };
}

// ============================================================================
// Segmented 3D Multi-Strand Curved Carbon Fiber Tow Geometry
// ============================================================================

function buildCarbonBundleGeometry(strandsPerBundle: number): THREE.BufferGeometry {
  const strands = Math.max(1, Math.min(4, Math.round(strandsPerBundle)));
  const lengthSegs = 12;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Cross-section offsets for 1..4 closely packed parallel carbon micro-filaments in one tow
  const strandOffsets: readonly [number, number][] =
    strands === 1
      ? [[0, 0]]
      : strands === 2
        ? [
            [-0.36, 0],
            [0.36, 0],
          ]
        : strands === 3
          ? [
              [-0.4, -0.22],
              [0.4, -0.22],
              [0, 0.34],
            ]
          : [
              [-0.38, -0.34],
              [0.38, -0.34],
              [0.38, 0.34],
              [-0.38, 0.34],
            ];

  const rad = strands === 1 ? 0.5 : 0.32;
  const crossPts: readonly [number, number][] = [
    [0, rad],
    [rad, 0],
    [0, -rad],
    [-rad, 0],
  ];

  let baseVert = 0;
  for (let st = 0; st < strandOffsets.length; st++) {
    const [oy, oz] = strandOffsets[st];
    for (let s = 0; s <= lengthSegs; s++) {
      const u = s / lengthSegs; // 0 (root) -> 1 (tip)
      // Slight aerodynamic taper at both tips of fiber bundle
      const taper = 0.65 + 0.35 * Math.sin(u * Math.PI);
      const x = u - 0.5;
      for (let c = 0; c < 4; c++) {
        const [cy, cz] = crossPts[c];
        positions.push(x, oy + cy * taper, oz + cz * taper);
        const nl = Math.hypot(cy, cz) || 1;
        normals.push(0, cy / nl, cz / nl);
        uvs.push(u, (st + c * 0.25) / strandOffsets.length);
      }
    }
    for (let s = 0; s < lengthSegs; s++) {
      const rowA = baseVert + s * 4;
      const rowB = baseVert + (s + 1) * 4;
      for (let c = 0; c < 4; c++) {
        const cn = (c + 1) % 4;
        indices.push(rowA + c, rowB + c, rowB + cn, rowA + c, rowB + cn, rowA + cn);
      }
    }
    baseVert += (lengthSegs + 1) * 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// ============================================================================
// Runtime Instance Pools
// ============================================================================

interface AluminumBlockState {
  active: boolean;
  elapsed: number;
  duration: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: THREE.Vector3;
  rotAxis: THREE.Vector3;
  rotAngle: number;
  rotSpeed: number;
  gravity: number;
  friction: number;
  flashPeak: number;
  fadeStart: number;
  halfH: number;
}

interface ObsidianCrackJob {
  active: boolean;
  row: number;
  col: number;
  center: THREE.Vector3;
  elapsed: number;
  crackDuration: number;
  brightness: number;
  symmetryIdx: number;
  seed: number;
  detached: boolean;
  onDetach?: () => void;
  mesh: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

interface ObsidianShardState {
  active: boolean;
  elapsed: number;
  duration: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  baseYaw: number;
  mirrorX: number;
  targetVisualScale: number;
  rotAxis: THREE.Vector3;
  rotAngle: number;
  rotSpeed: number;
  gravity: number;
  friction: number;
  reflectivity: number;
  fadeStart: number;
  halfH: number;
}

interface CarbonBundleState {
  active: boolean;
  elapsed: number;
  duration: number;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  bendAxis: THREE.Vector3;
  lengthWorld: number;
  widthWorld: number;
  spreadWorld: number;
  liftWorld: number;
  reboundDamping: number;
  highlight: number;
  fadeStart: number;
  seed: number;
  twistSpeed: number;
}

interface UnknownDissolveState {
  active: boolean;
  elapsed: number;
  duration: number;
  origin: THREE.Vector3;
}

const MAX_ALUMINUM_BLOCKS = 1920; // 60 full cells at 32 blocks/cell
const MAX_GRAPHITE_PARTICLES = 36000; // 45 full cells at 800 particles/cell
const MAX_GRAPHITE_MIST = 1440; // 60 cells × 24 dry dust puffs
const MAX_OBSIDIAN_CRACK_OVERLAYS = 40;
const MAX_OBSIDIAN_CELLS_PER_SHARD = 48;
const MAX_CARBON_BUNDLES = 3200; // 40 cells even at 80 bundles/cell, 133 cells at 24 bundles/cell
const MAX_UNKNOWN_CELLS = 100;

/**
 * Phase 2.5 (P2.5.4) — Four Distinct Industrial Material Destruction Systems.
 *
 * Single WebGL context, zero per-particle Mesh / independent rAF, pre-allocated object & GPU pools,
 * and 100% distinct physical morphologies:
 * 1. Brushed Aluminum (`aluminum`): 32 precision beveled 4×4×2 3D sub-blocks with rigid separation, tumble, gravity & floor friction.
 * 2. High-Purity Graphite (`graphite`): 800 dry dark-gray mineral powder particles + matte dust mist with exponential air drag (GPU Points).
 * 3. Obsidian (`obsidian`): 120ms center-out fracture crack network matching exact 18 extruded Voronoi 3D glass shards with sharp facet glint.
 * 4. Carbon Fiber (`carbon_fiber`): 24 directional curved multi-strand fiber bundles snapping outward under stress with elastic arch flex & damped recoil.
 */
export class MaterialDestructionSystem {
  public readonly group = new THREE.Group();

  private config: MaterialDestructionConfig;
  private clockSec = 0;
  private spawnSeq = 0;
  private pixelScale = 700;

  // --- 1. Brushed Aluminum (InstancedMesh + per-instance alpha/flash) ---
  private readonly aluGeo: THREE.BufferGeometry;
  private readonly aluMat: THREE.MeshPhysicalMaterial;
  private readonly aluMesh: THREE.InstancedMesh;
  private readonly aluAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly aluFlashAttr: THREE.InstancedBufferAttribute;
  private readonly aluPool: AluminumBlockState[] = [];
  private aluCursor = 0;
  private activeAluCount = 0;

  // --- 2. High-Purity Graphite (GPU Points powder + dry dust mist) ---
  private readonly graGeo: THREE.BufferGeometry;
  private readonly graMat: THREE.ShaderMaterial;
  private readonly graPoints: THREE.Points;
  private readonly graOriginArr: Float32Array;
  private readonly graVelArr: Float32Array;
  private readonly graMetaArr: Float32Array; // [birthSec, durSec, damping, sizeWorld]
  private readonly graVisualArr: Float32Array; // [shade, flash, fadeStart, liftWorld]
  private graCursor = 0;
  private graLiveEndSec = 0;
  private activeGraParticles = 0;
  private lastGraphiteDensityScale = 1.0;

  private readonly mistGeo: THREE.BufferGeometry;
  private readonly mistMat: THREE.ShaderMaterial;
  private readonly mistPoints: THREE.Points;
  private readonly mistOriginArr: Float32Array;
  private readonly mistVelArr: Float32Array;
  private readonly mistMetaArr: Float32Array; // [birthSec, durSec, mistStrength, sizeWorld]
  private mistCursor = 0;
  private mistLiveEndSec = 0;
  private activeMistPuffs = 0;

  // --- 3. Obsidian (Exact-match Voronoi Crack Network + 18 Sharp Extruded 3D Shards) ---
  private voronoi: VoronoiTemplateSet;
  private readonly obsReflectivityUniform = { value: OBSIDIAN_REV1_PARAMS.facetReflectivity };
  private readonly obsMat: THREE.MeshPhysicalMaterial;
  private obsShardMeshes: THREE.InstancedMesh[] = [];
  private obsAlphaAttrs: THREE.InstancedBufferAttribute[] = [];
  private obsFlashAttrs: THREE.InstancedBufferAttribute[] = [];
  private obsShardPools: ObsidianShardState[][] = [];
  private obsShardCursors: number[] = [];
  private obsCrackJobs: ObsidianCrackJob[] = [];
  private readonly obsCrackGroup = new THREE.Group();
  private activeObsCracks = 0;
  private activeObsShards = 0;

  // --- 4. Carbon Fiber (GPU Curved Multi-Strand Fiber Bundles with Elastic Stress Recoil) ---
  private cfGeo: THREE.BufferGeometry;
  private readonly cfMat: THREE.ShaderMaterial;
  private cfMesh: THREE.InstancedMesh;
  private cfFlexAttr: THREE.InstancedBufferAttribute;
  private cfAlphaAttr: THREE.InstancedBufferAttribute;
  private cfHighlightAttr: THREE.InstancedBufferAttribute;
  private readonly cfPool: CarbonBundleState[] = [];
  private cfCursor = 0;
  private activeCfBundles = 0;
  private builtCfStrands: number;

  // --- 5. Unknown Material Neutral Fallback ---
  private readonly unkGeo: THREE.BufferGeometry;
  private readonly unkMat: THREE.MeshPhysicalMaterial;
  private readonly unkMesh: THREE.InstancedMesh;
  private readonly unkAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly unkFlashAttr: THREE.InstancedBufferAttribute;
  private readonly unkPool: UnknownDissolveState[] = [];
  private unkCursor = 0;
  private activeUnkCells = 0;

  // Diagnostics & zero-GC scratch objects
  private peakActiveElements = 0;
  private totalCellsSpawned = 0;
  private readonly spawnedByMaterial: Record<DestructionMaterialId, number> = {
    aluminum: 0,
    graphite: 0,
    obsidian: 0,
    carbon_fiber: 0,
    unknown: 0,
  };

  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuat2 = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpRight = new THREE.Vector3(1, 0, 0);
  private readonly tmpCenter = new THREE.Vector3();

  constructor(fabrication: OpticalFabricationSystem) {
    this.group.name = 'Phase25_MaterialDestructionGroup';
    this.group.visible = false;
    this.config = this.cloneDefaults();
    this.builtCfStrands = this.config.carbon_fiber.strandsPerBundle;

    // ------------------------------------------------------------------
    // 1. Brushed Aluminum — Beveled 3D sub-block pool (4×4×2 precision)
    // ------------------------------------------------------------------
    this.aluGeo = this.createBeveledSubBlockGeometry();
    this.aluMat = enhanceInstancedPhysicalMaterial(
      fabrication.getBoardMaterial('aluminum'),
      'p25_alu_inst_pbr_v1'
    );
    this.aluAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ALUMINUM_BLOCKS), 1);
    this.aluAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.aluFlashAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ALUMINUM_BLOCKS), 1);
    this.aluFlashAttr.setUsage(THREE.DynamicDrawUsage);
    this.aluGeo.setAttribute('aInstAlpha', this.aluAlphaAttr);
    this.aluGeo.setAttribute('aInstFlash', this.aluFlashAttr);

    this.aluMesh = new THREE.InstancedMesh(this.aluGeo, this.aluMat, MAX_ALUMINUM_BLOCKS);
    this.aluMesh.name = 'Destruction_AluminumBlocks';
    this.aluMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.aluMesh.count = 0;
    this.aluMesh.visible = false;
    this.aluMesh.frustumCulled = false;
    this.aluMesh.raycast = () => {};
    this.group.add(this.aluMesh);

    for (let i = 0; i < MAX_ALUMINUM_BLOCKS; i++) {
      this.aluPool.push({
        active: false,
        elapsed: 0,
        duration: 0.7,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        rotAxis: new THREE.Vector3(1, 0, 0),
        rotAngle: 0,
        rotSpeed: 0,
        gravity: 8.8,
        friction: 0.4,
        flashPeak: 0.65,
        fadeStart: 0.62,
        halfH: 0.2,
      });
    }

    // ------------------------------------------------------------------
    // 2. High-Purity Graphite — GPU Radial Powder Points + Dry Dust Mist
    // ------------------------------------------------------------------
    this.graOriginArr = new Float32Array(MAX_GRAPHITE_PARTICLES * 3);
    this.graVelArr = new Float32Array(MAX_GRAPHITE_PARTICLES * 3);
    this.graMetaArr = new Float32Array(MAX_GRAPHITE_PARTICLES * 4);
    this.graVisualArr = new Float32Array(MAX_GRAPHITE_PARTICLES * 4);
    // Initialize all durations to 0 so unallocated particles discard cleanly
    for (let i = 0; i < MAX_GRAPHITE_PARTICLES; i++) {
      this.graMetaArr[i * 4 + 0] = -1000;
      this.graMetaArr[i * 4 + 1] = 0;
    }

    this.graGeo = new THREE.BufferGeometry();
    this.graGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.graOriginArr, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.graGeo.setAttribute(
      'aVel',
      new THREE.BufferAttribute(this.graVelArr, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.graGeo.setAttribute(
      'aMeta',
      new THREE.BufferAttribute(this.graMetaArr, 4).setUsage(THREE.DynamicDrawUsage)
    );
    this.graGeo.setAttribute(
      'aVisual',
      new THREE.BufferAttribute(this.graVisualArr, 4).setUsage(THREE.DynamicDrawUsage)
    );
    this.graMat = this.createGraphitePowderMaterial();
    this.graPoints = new THREE.Points(this.graGeo, this.graMat);
    this.graPoints.name = 'Destruction_GraphitePowder';
    this.graPoints.visible = false;
    this.graPoints.frustumCulled = false;
    this.graPoints.raycast = () => {};
    this.group.add(this.graPoints);

    this.mistOriginArr = new Float32Array(MAX_GRAPHITE_MIST * 3);
    this.mistVelArr = new Float32Array(MAX_GRAPHITE_MIST * 3);
    this.mistMetaArr = new Float32Array(MAX_GRAPHITE_MIST * 4);
    for (let i = 0; i < MAX_GRAPHITE_MIST; i++) {
      this.mistMetaArr[i * 4 + 0] = -1000;
      this.mistMetaArr[i * 4 + 1] = 0;
    }
    this.mistGeo = new THREE.BufferGeometry();
    this.mistGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.mistOriginArr, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.mistGeo.setAttribute(
      'aVel',
      new THREE.BufferAttribute(this.mistVelArr, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.mistGeo.setAttribute(
      'aMeta',
      new THREE.BufferAttribute(this.mistMetaArr, 4).setUsage(THREE.DynamicDrawUsage)
    );
    this.mistMat = this.createGraphiteMistMaterial();
    this.mistPoints = new THREE.Points(this.mistGeo, this.mistMat);
    this.mistPoints.name = 'Destruction_GraphiteMist';
    this.mistPoints.visible = false;
    this.mistPoints.frustumCulled = false;
    this.mistPoints.raycast = () => {};
    this.group.add(this.mistPoints);

    // ------------------------------------------------------------------
    // 3. Obsidian — Exact Voronoi Crack Network + 18 Glassy 3D Shards (P2.5 Rev.1 Refined)
    // ------------------------------------------------------------------
    this.obsMat = enhanceObsidianShardMaterial(
      fabrication.getBoardMaterial('obsidian'),
      this.obsReflectivityUniform
    );
    this.syncObsidianMaterialOptics();

    this.obsCrackGroup.name = 'Destruction_ObsidianCracks';
    this.group.add(this.obsCrackGroup);
    this.voronoi = buildVoronoiObsidianTemplate(this.config.obsidian.shardCount);
    this.buildObsidianPools();

    // ------------------------------------------------------------------
    // 4. Carbon Fiber — Curved Multi-Strand Stress Release Bundles
    // ------------------------------------------------------------------
    this.cfGeo = buildCarbonBundleGeometry(this.builtCfStrands);
    this.cfFlexAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARBON_BUNDLES), 1);
    this.cfFlexAttr.setUsage(THREE.DynamicDrawUsage);
    this.cfAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARBON_BUNDLES), 1);
    this.cfAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.cfHighlightAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CARBON_BUNDLES),
      1
    );
    this.cfHighlightAttr.setUsage(THREE.DynamicDrawUsage);
    this.cfGeo.setAttribute('aFlex', this.cfFlexAttr);
    this.cfGeo.setAttribute('aInstAlpha', this.cfAlphaAttr);
    this.cfGeo.setAttribute('aInstHighlight', this.cfHighlightAttr);

    this.cfMat = this.createCarbonBundleMaterial();
    this.cfMesh = new THREE.InstancedMesh(this.cfGeo, this.cfMat, MAX_CARBON_BUNDLES);
    this.cfMesh.name = 'Destruction_CarbonFiberBundles';
    this.cfMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cfMesh.count = 0;
    this.cfMesh.visible = false;
    this.cfMesh.frustumCulled = false;
    this.cfMesh.raycast = () => {};
    this.group.add(this.cfMesh);

    for (let i = 0; i < MAX_CARBON_BUNDLES; i++) {
      this.cfPool.push({
        active: false,
        elapsed: 0,
        duration: 1.0,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(1, 0, 0),
        bendAxis: new THREE.Vector3(0, 1, 0),
        lengthWorld: 1.2 * BOARD_CELL_SIZE,
        widthWorld: 0.028 * BOARD_CELL_SIZE,
        spreadWorld: 1.55 * BOARD_CELL_SIZE,
        liftWorld: 0.55 * BOARD_CELL_SIZE,
        reboundDamping: 0.7,
        highlight: 0.65,
        fadeStart: 0.66,
        seed: 0,
        twistSpeed: 0,
      });
    }

    // ------------------------------------------------------------------
    // 5. Neutral Fallback (`unknown` recovered cells)
    // ------------------------------------------------------------------
    this.unkGeo = new THREE.BoxGeometry(
      CELL_FOOTPRINT * 0.96,
      CELL_HEIGHT_BY_MAT.unknown * 0.96,
      CELL_FOOTPRINT * 0.96
    );
    const unkBase = new THREE.MeshPhysicalMaterial({
      color: 0x7e828c,
      roughness: 0.68,
      metalness: 0.22,
    });
    this.unkMat = enhanceInstancedPhysicalMaterial(unkBase, 'p25_unk_inst_pbr_v1');
    unkBase.dispose();
    this.unkAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNKNOWN_CELLS), 1);
    this.unkAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.unkFlashAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNKNOWN_CELLS), 1);
    this.unkFlashAttr.setUsage(THREE.DynamicDrawUsage);
    this.unkGeo.setAttribute('aInstAlpha', this.unkAlphaAttr);
    this.unkGeo.setAttribute('aInstFlash', this.unkFlashAttr);

    this.unkMesh = new THREE.InstancedMesh(this.unkGeo, this.unkMat, MAX_UNKNOWN_CELLS);
    this.unkMesh.name = 'Destruction_UnknownFallback';
    this.unkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unkMesh.count = 0;
    this.unkMesh.visible = false;
    this.unkMesh.frustumCulled = false;
    this.unkMesh.raycast = () => {};
    this.group.add(this.unkMesh);

    for (let i = 0; i < MAX_UNKNOWN_CELLS; i++) {
      this.unkPool.push({
        active: false,
        elapsed: 0,
        duration: 0.56,
        origin: new THREE.Vector3(),
      });
    }
  }

  private cloneDefaults(): MaterialDestructionConfig {
    return {
      aluminum: { ...MATERIAL_DESTRUCTION_DEFAULTS.aluminum },
      graphite: { ...MATERIAL_DESTRUCTION_DEFAULTS.graphite },
      obsidian: { ...MATERIAL_DESTRUCTION_DEFAULTS.obsidian },
      carbon_fiber: { ...MATERIAL_DESTRUCTION_DEFAULTS.carbon_fiber },
    };
  }

  private createBeveledSubBlockGeometry(): THREE.BufferGeometry {
    // Unit beveled rectangular industrial block (scaled cleanly to 4×4×2 grid segments)
    const shape = new THREE.Shape();
    const h = 0.43;
    const r = 0.06;
    shape.moveTo(-h + r, -h);
    shape.lineTo(h - r, -h);
    shape.quadraticCurveTo(h, -h, h, -h + r);
    shape.lineTo(h, h - r);
    shape.quadraticCurveTo(h, h, h - r, h);
    shape.lineTo(-h + r, h);
    shape.quadraticCurveTo(-h, h, -h, h - r);
    shape.lineTo(-h, -h + r);
    shape.quadraticCurveTo(-h, -h, -h + r, -h);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.84,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.065,
      bevelSegments: 2,
      curveSegments: 3,
    });
    geo.translate(0, 0, -0.42);
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  private createGraphitePowderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelScale: { value: 700 },
        uMist: { value: 0.8 },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute vec4 aMeta;   // x=birthSec, y=durSec, z=damping, w=sizeWorld
        attribute vec4 aVisual; // x=shade, y=flash, z=fadeStart, w=liftWorld
        uniform float uTime;
        uniform float uPixelScale;
        varying float vAlpha;
        varying float vShade;
        varying float vFlash;
        varying float vAge;

        void main() {
          float age = uTime - aMeta.x;
          float dur = aMeta.y;
          if (dur <= 0.001 || age < 0.0 || age >= dur) {
            vAlpha = 0.0;
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float t = age / dur;
          // Exact analytic exponential air drag: integral_0^age exp(-k*s) ds = (1 - exp(-k*age))/k
          float k = max(0.35, aMeta.z * 6.8);
          float dragDisp = (1.0 - exp(-k * age)) / k;
          vec3 pos = position + aVel * dragDisp;

          // Subtle dry-powder upward plume + gentle late settling without floor clipping
          float liftCurve = sin(min(1.0, t * 1.12) * 1.5707963) * (1.0 - 0.36 * t * t);
          pos.y = max(0.02, pos.y + aVisual.w * liftCurve - 0.22 * age * age);

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float sizeWorld = aMeta.w * (1.0 + t * 0.55);
          gl_PointSize = clamp((sizeWorld * uPixelScale) / max(1.0, -mvPos.z), 1.6, 13.0);

          float fadeIn = smoothstep(0.0, 0.05, t);
          float fadeOut = 1.0 - smoothstep(aVisual.z, 1.0, t);
          vAlpha = fadeIn * fadeOut;
          vShade = aVisual.x;
          vFlash = aVisual.y * (1.0 - smoothstep(0.0, 0.14, t));
          vAge = t;
        }
      `,
      fragmentShader: `
        uniform float uMist;
        varying float vAlpha;
        varying float vShade;
        varying float vFlash;
        varying float vAge;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          // Dry matte mineral powder grain: crisp dusty core softening slightly with age & mist
          float softness = mix(0.45, 0.92, clamp(vAge * uMist, 0.0, 1.0));
          float grain = 1.0 - smoothstep(1.0 - softness, 1.0, r);
          float baseLuma = mix(0.24, 0.50, vShade);
          vec3 col = vec3(baseLuma, baseLuma * 1.01, baseLuma * 1.04);
          col += vec3(0.42, 0.44, 0.48) * vFlash;
          float alpha = grain * vAlpha * mix(0.86, 0.54, vAge * uMist);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    });
  }

  private createGraphiteMistMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelScale: { value: 700 },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute vec4 aMeta; // x=birthSec, y=durSec, z=mistIntensity, w=sizeWorld
        uniform float uTime;
        uniform float uPixelScale;
        varying float vAlpha;

        void main() {
          float age = uTime - aMeta.x;
          float dur = aMeta.y;
          if (dur <= 0.001 || age < 0.0 || age >= dur || aMeta.z <= 0.01) {
            vAlpha = 0.0;
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          float t = age / dur;
          float drag = (1.0 - exp(-3.4 * age)) / 3.4;
          vec3 pos = position + aVel * drag;
          pos.y = max(0.08, pos.y + 0.35 * sin(t * 2.2));

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float sz = aMeta.w * mix(0.55, 1.65, sqrt(t));
          gl_PointSize = clamp((sz * uPixelScale) / max(1.0, -mvPos.z), 4.0, 72.0);

          float env = smoothstep(0.0, 0.16, t) * pow(1.0 - t, 1.35);
          vAlpha = env * aMeta.z * 0.24;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          float puff = pow(1.0 - r2, 2.1);
          gl_FragColor = vec4(0.31, 0.33, 0.37, puff * vAlpha);
        }
      `,
    });
  }

  /**
   * Synchronizes obsidian shard physical PBR roughness, clearcoat, specular, and envMap intensity
   * strictly from `config.obsidian` (zero impact on global exposure, scene lights, or other materials).
   */
  private syncObsidianMaterialOptics(): void {
    const cfg = this.config.obsidian;
    const refl = THREE.MathUtils.clamp(cfg.facetReflectivity, 0.1, 1.0);
    const rough = THREE.MathUtils.clamp(cfg.shardRoughness, 0.04, 0.58);

    this.obsReflectivityUniform.value = refl;
    this.obsMat.roughness = rough;
    this.obsMat.metalness = THREE.MathUtils.lerp(0.1, 0.16, refl);
    this.obsMat.clearcoat = THREE.MathUtils.lerp(0.22, 1.0, refl);
    this.obsMat.clearcoatRoughness = THREE.MathUtils.clamp(rough * 0.92 + 0.02, 0.025, 0.48);
    this.obsMat.specularIntensity = THREE.MathUtils.lerp(0.24, 1.0, refl);
    // Nonlinear curve: Baseline (1.0) => 2.95; Rev.1 (0.50) => ~0.95 (deep dark volcanic glass, no whiteouts)
    this.obsMat.envMapIntensity = THREE.MathUtils.lerp(0.28, 2.95, refl * refl);
    // Slightly deepen base albedo in refined mode so shards stay unmistakably black volcanic glass
    const baseLuma = THREE.MathUtils.lerp(0.052, 0.072, refl);
    this.obsMat.color.setRGB(baseLuma * 0.96, baseLuma, baseLuma * 1.14);
  }

  private createObsidianCrackMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: true,
      uniforms: {
        uProgress: { value: 0 },
        uBrightness: { value: OBSIDIAN_REV1_PARAMS.crackBrightness },
      },
      vertexShader: `
        attribute float aRadial;
        varying float vRadial;
        void main() {
          vRadial = aRadial;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uProgress;
        uniform float uBrightness;
        varying float vRadial;
        void main() {
          // Center-out hairline fracture propagation across exact Voronoi seams (restrained, non-neon)
          float front = uProgress * 1.16;
          float reveal = 1.0 - smoothstep(front - 0.16, front, vRadial);
          if (reveal <= 0.01) discard;
          float tipHot = exp(-pow(vRadial - front + 0.05, 2.0) * 58.0) * mix(0.16, 0.44, uBrightness);
          float baseWeight = mix(0.56, 0.84, uBrightness);
          float alpha = clamp((reveal * baseWeight + tipHot) * uBrightness * 1.08, 0.0, 0.88);
          vec3 col = mix(vec3(0.70, 0.74, 0.82), vec3(0.92, 0.95, 1.0), smoothstep(0.35, 0.72, uBrightness));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  private createCarbonBundleMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uKeyDir: { value: new THREE.Vector3(-0.45, 0.78, 0.42).normalize() },
        uRimDir: { value: new THREE.Vector3(0.62, 0.48, -0.62).normalize() },
      },
      vertexShader: `
        attribute float aFlex;
        attribute float aInstAlpha;
        attribute float aInstHighlight;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vHighlight;

        void main() {
          vUv = uv;
          vAlpha = aInstAlpha;
          vHighlight = aInstHighlight;

          // Longitudinal elastic arch flex along fiber bundle axis (x in [-0.5, 0.5])
          float u = position.x + 0.5;
          float arch = sin(u * 3.14159265) * aFlex;
          vec3 displaced = position;
          displaced.y += arch;

          // Approximate bent normal cleanly along arch slope
          float slope = cos(u * 3.14159265) * 3.14159265 * aFlex;
          vec3 bentNormal = normalize(vec3(normal.x - normal.y * slope, normal.y, normal.z));

          vec4 instPos = instanceMatrix * vec4(displaced, 1.0);
          vec4 worldPos = modelMatrix * instPos;
          mat3 instRot = mat3(instanceMatrix);
          vNormalWorld = normalize(mat3(modelMatrix) * (instRot * bentNormal));
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uKeyDir;
        uniform vec3 uRimDir;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vHighlight;

        void main() {
          if (vAlpha <= 0.015) discard;
          vec3 N = normalize(vNormalWorld);
          vec3 V = normalize(vViewDir);
          vec3 H1 = normalize(uKeyDir + V);
          vec3 H2 = normalize(uRimDir + V);

          // Woven dark-graphite carbon tow with crisp anisotropic lengthwise sheen (high legibility over dark board)
          float weave = 0.80 + 0.20 * sin(vUv.x * 46.0 + vUv.y * 12.0);
          float diff = max(0.0, dot(N, uKeyDir)) * 0.72 + 0.34;
          float specKey = pow(max(0.0, dot(N, H1)), 26.0) * 1.35;
          float specRim = pow(max(0.0, dot(N, H2)), 16.0) * 0.68;
          float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.4) * 0.58;

          vec3 baseCol = vec3(0.20, 0.215, 0.25) * weave * diff;
          vec3 sheen = vec3(0.84, 0.88, 0.96) * (specKey + specRim + fresnel);
          vec3 releaseFlash = vec3(0.90, 0.93, 0.98) * vHighlight * 0.56;

          gl_FragColor = vec4(baseCol + sheen + releaseFlash, clamp(vAlpha, 0.0, 1.0));
        }
      `,
    });
  }

  private disposeObsidianPools(): void {
    for (const mesh of this.obsShardMeshes) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.obsShardMeshes = [];
    this.obsAlphaAttrs = [];
    this.obsFlashAttrs = [];
    this.obsShardPools = [];
    this.obsShardCursors = [];

    for (const job of this.obsCrackJobs) {
      this.obsCrackGroup.remove(job.mesh);
      job.mesh.geometry.dispose();
      job.mesh.material.dispose();
    }
    this.obsCrackJobs = [];
    this.activeObsCracks = 0;
    this.activeObsShards = 0;
  }

  private buildObsidianPools(): void {
    this.disposeObsidianPools();
    const n = this.voronoi.shards.length;

    for (let s = 0; s < n; s++) {
      const geo = this.voronoi.shards[s].geometry.clone();
      const alphaAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(MAX_OBSIDIAN_CELLS_PER_SHARD),
        1
      );
      alphaAttr.setUsage(THREE.DynamicDrawUsage);
      const flashAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(MAX_OBSIDIAN_CELLS_PER_SHARD),
        1
      );
      flashAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aInstAlpha', alphaAttr);
      geo.setAttribute('aInstFlash', flashAttr);

      const mesh = new THREE.InstancedMesh(geo, this.obsMat, MAX_OBSIDIAN_CELLS_PER_SHARD);
      mesh.name = `Destruction_ObsidianShard_${s}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);

      this.obsShardMeshes.push(mesh);
      this.obsAlphaAttrs.push(alphaAttr);
      this.obsFlashAttrs.push(flashAttr);
      this.obsShardCursors.push(0);

      const pool: ObsidianShardState[] = [];
      for (let i = 0; i < MAX_OBSIDIAN_CELLS_PER_SHARD; i++) {
        pool.push({
          active: false,
          elapsed: 0,
          duration: 0.98,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          baseYaw: 0,
          mirrorX: 1,
          targetVisualScale: OBSIDIAN_REV1_PARAMS.shardVisualScale,
          rotAxis: new THREE.Vector3(1, 0, 0),
          rotAngle: 0,
          rotSpeed: 0,
          gravity: 8.5,
          friction: 0.55,
          reflectivity: 1.0,
          fadeStart: 0.68,
          halfH: CELL_HEIGHT_BY_MAT.obsidian * 0.5,
        });
      }
      this.obsShardPools.push(pool);
    }

    // Pooled matching crack-network line overlays
    for (let i = 0; i < MAX_OBSIDIAN_CRACK_OVERLAYS; i++) {
      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(this.voronoi.crackPositions), 3)
      );
      cGeo.setAttribute(
        'aRadial',
        new THREE.BufferAttribute(new Float32Array(this.voronoi.crackRadialDist), 1)
      );
      const cMat = this.createObsidianCrackMaterial();
      const lines = new THREE.LineSegments(cGeo, cMat);
      lines.name = `Destruction_ObsidianCrack_${i}`;
      lines.visible = false;
      lines.frustumCulled = false;
      lines.raycast = () => {};
      this.obsCrackGroup.add(lines);

      this.obsCrackJobs.push({
        active: false,
        row: 0,
        col: 0,
        center: new THREE.Vector3(),
        elapsed: 0,
        crackDuration: 0.12,
        brightness: 0.6,
        symmetryIdx: 0,
        seed: 0,
        detached: false,
        mesh: lines,
      });
    }
  }

  private rebuildCarbonBundleGeometry(): void {
    const newGeo = buildCarbonBundleGeometry(this.config.carbon_fiber.strandsPerBundle);
    newGeo.setAttribute('aFlex', this.cfFlexAttr);
    newGeo.setAttribute('aInstAlpha', this.cfAlphaAttr);
    newGeo.setAttribute('aInstHighlight', this.cfHighlightAttr);
    const oldGeo = this.cfGeo;
    this.cfGeo = newGeo;
    this.cfMesh.geometry = newGeo;
    oldGeo.dispose();
    this.builtCfStrands = this.config.carbon_fiber.strandsPerBundle;
  }

  public setViewportMetrics(viewportHeightCss: number, dpr: number, fovDeg: number): void {
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    this.pixelScale = (viewportHeightCss * dpr) / (2 * Math.tan(fovRad * 0.5));
    this.graMat.uniforms.uPixelScale.value = this.pixelScale;
    this.mistMat.uniforms.uPixelScale.value = this.pixelScale;
  }

  public getConfig(): MaterialDestructionConfig {
    return {
      aluminum: { ...this.config.aluminum },
      graphite: { ...this.config.graphite },
      obsidian: { ...this.config.obsidian },
      carbon_fiber: { ...this.config.carbon_fiber },
    };
  }

  public updateConfig(patch: MaterialDestructionConfigPatch): MaterialDestructionConfig {
    const prevShardCount = this.config.obsidian.shardCount;
    const prevStrands = this.config.carbon_fiber.strandsPerBundle;

    this.config = {
      aluminum: {
        ...this.config.aluminum,
        ...patch.aluminum,
        blockCount: THREE.MathUtils.clamp(
          Math.round(patch.aluminum?.blockCount ?? this.config.aluminum.blockCount),
          8,
          64
        ),
        durationMs: THREE.MathUtils.clamp(
          patch.aluminum?.durationMs ?? this.config.aluminum.durationMs,
          300,
          1600
        ),
        spreadCells: THREE.MathUtils.clamp(
          patch.aluminum?.spreadCells ?? this.config.aluminum.spreadCells,
          0.4,
          2.6
        ),
        liftCells: THREE.MathUtils.clamp(
          patch.aluminum?.liftCells ?? this.config.aluminum.liftCells,
          0.05,
          1.4
        ),
        maxTumbleDeg: THREE.MathUtils.clamp(
          patch.aluminum?.maxTumbleDeg ?? this.config.aluminum.maxTumbleDeg,
          0,
          720
        ),
        gravityG: THREE.MathUtils.clamp(
          patch.aluminum?.gravityG ?? this.config.aluminum.gravityG,
          0.2,
          2.0
        ),
        friction: THREE.MathUtils.clamp(
          patch.aluminum?.friction ?? this.config.aluminum.friction,
          0.05,
          0.95
        ),
        fadeStart: THREE.MathUtils.clamp(
          patch.aluminum?.fadeStart ?? this.config.aluminum.fadeStart,
          0.25,
          0.9
        ),
      },
      graphite: {
        ...this.config.graphite,
        ...patch.graphite,
        particleCount: THREE.MathUtils.clamp(
          Math.round(patch.graphite?.particleCount ?? this.config.graphite.particleCount),
          150,
          1200
        ),
        particleSizeCells: THREE.MathUtils.clamp(
          patch.graphite?.particleSizeCells ?? this.config.graphite.particleSizeCells,
          0.015,
          0.09
        ),
        mistIntensity: THREE.MathUtils.clamp(
          patch.graphite?.mistIntensity ?? this.config.graphite.mistIntensity,
          0,
          1
        ),
        durationMs: THREE.MathUtils.clamp(
          patch.graphite?.durationMs ?? this.config.graphite.durationMs,
          350,
          1800
        ),
        spreadCells: THREE.MathUtils.clamp(
          patch.graphite?.spreadCells ?? this.config.graphite.spreadCells,
          0.5,
          2.4
        ),
        liftCells: THREE.MathUtils.clamp(
          patch.graphite?.liftCells ?? this.config.graphite.liftCells,
          0.1,
          1.5
        ),
        airDamping: THREE.MathUtils.clamp(
          patch.graphite?.airDamping ?? this.config.graphite.airDamping,
          0.15,
          1.0
        ),
        fadeStart: THREE.MathUtils.clamp(
          patch.graphite?.fadeStart ?? this.config.graphite.fadeStart,
          0.2,
          0.85
        ),
      },
      obsidian: {
        ...this.config.obsidian,
        ...patch.obsidian,
        shardCount: THREE.MathUtils.clamp(
          Math.round(patch.obsidian?.shardCount ?? this.config.obsidian.shardCount),
          10,
          24
        ),
        shardVisualScale: THREE.MathUtils.clamp(
          patch.obsidian?.shardVisualScale ?? this.config.obsidian.shardVisualScale,
          0.35,
          1.15
        ),
        crackDurationMs: THREE.MathUtils.clamp(
          patch.obsidian?.crackDurationMs ?? this.config.obsidian.crackDurationMs,
          40,
          300
        ),
        crackBrightness: THREE.MathUtils.clamp(
          patch.obsidian?.crackBrightness ?? this.config.obsidian.crackBrightness,
          0.08,
          1.0
        ),
        durationMs: THREE.MathUtils.clamp(
          patch.obsidian?.durationMs ?? this.config.obsidian.durationMs,
          450,
          1800
        ),
        spreadCells: THREE.MathUtils.clamp(
          patch.obsidian?.spreadCells ?? this.config.obsidian.spreadCells,
          0.45,
          2.5
        ),
        liftCells: THREE.MathUtils.clamp(
          patch.obsidian?.liftCells ?? this.config.obsidian.liftCells,
          0.08,
          1.4
        ),
        maxTumbleDeg: THREE.MathUtils.clamp(
          patch.obsidian?.maxTumbleDeg ?? this.config.obsidian.maxTumbleDeg,
          45,
          900
        ),
        friction: THREE.MathUtils.clamp(
          patch.obsidian?.friction ?? this.config.obsidian.friction,
          0.1,
          0.95
        ),
        facetReflectivity: THREE.MathUtils.clamp(
          patch.obsidian?.facetReflectivity ?? this.config.obsidian.facetReflectivity,
          0.1,
          1.0
        ),
        shardRoughness: THREE.MathUtils.clamp(
          patch.obsidian?.shardRoughness ?? this.config.obsidian.shardRoughness,
          0.04,
          0.58
        ),
        fadeStart: THREE.MathUtils.clamp(
          patch.obsidian?.fadeStart ?? this.config.obsidian.fadeStart,
          0.3,
          0.9
        ),
      },
      carbon_fiber: {
        ...this.config.carbon_fiber,
        ...patch.carbon_fiber,
        bundleCount: THREE.MathUtils.clamp(
          Math.round(patch.carbon_fiber?.bundleCount ?? this.config.carbon_fiber.bundleCount),
          12,
          80
        ),
        strandsPerBundle: THREE.MathUtils.clamp(
          Math.round(
            patch.carbon_fiber?.strandsPerBundle ?? this.config.carbon_fiber.strandsPerBundle
          ),
          1,
          4
        ),
        durationMs: THREE.MathUtils.clamp(
          patch.carbon_fiber?.durationMs ?? this.config.carbon_fiber.durationMs,
          400,
          1800
        ),
        bundleLengthCells: THREE.MathUtils.clamp(
          patch.carbon_fiber?.bundleLengthCells ?? this.config.carbon_fiber.bundleLengthCells,
          0.4,
          1.8
        ),
        bundleWidthCells: THREE.MathUtils.clamp(
          patch.carbon_fiber?.bundleWidthCells ?? this.config.carbon_fiber.bundleWidthCells,
          0.012,
          0.06
        ),
        spreadCells: THREE.MathUtils.clamp(
          patch.carbon_fiber?.spreadCells ?? this.config.carbon_fiber.spreadCells,
          0.6,
          2.6
        ),
        liftCells: THREE.MathUtils.clamp(
          patch.carbon_fiber?.liftCells ?? this.config.carbon_fiber.liftCells,
          0.1,
          1.4
        ),
        reboundDamping: THREE.MathUtils.clamp(
          patch.carbon_fiber?.reboundDamping ?? this.config.carbon_fiber.reboundDamping,
          0.25,
          0.98
        ),
        fadeStart: THREE.MathUtils.clamp(
          patch.carbon_fiber?.fadeStart ?? this.config.carbon_fiber.fadeStart,
          0.3,
          0.9
        ),
      },
    };

    this.syncObsidianMaterialOptics();
    if (this.config.obsidian.shardCount !== prevShardCount) {
      this.voronoi = buildVoronoiObsidianTemplate(this.config.obsidian.shardCount);
      this.buildObsidianPools();
    }
    if (this.config.carbon_fiber.strandsPerBundle !== prevStrands) {
      this.rebuildCarbonBundleGeometry();
    }

    return this.getConfig();
  }

  public resetConfig(): MaterialDestructionConfig {
    return this.updateConfig(this.cloneDefaults());
  }

  /**
   * Returns exact detach delay (ms) after the destruction wavefront reaches a cell of `material`.
   * Obsidian holds its intact block during its 120ms crack network phase before physically separating!
   */
  public getDetachDelayMs(material: DestructionMaterialId, reducedMotion: boolean): number {
    if (material === 'obsidian') {
      return reducedMotion ? 45 : this.config.obsidian.crackDurationMs;
    }
    return 0;
  }

  /**
   * Spawns a single cell's authentic material destruction effect at logical `(row, col)`.
   * For `obsidian`, starts the 120ms fracture network on the intact cell and invokes `onDetach`
   * at the exact moment the 18 sharp 3D Voronoi shards physically separate!
   */
  public spawnCell(
    row: number,
    col: number,
    material: DestructionMaterialId,
    options: {
      readonly waveDirX?: number;
      readonly waveDirZ?: number;
      readonly totalConcurrentGraphiteCells?: number;
      readonly reducedMotion?: boolean;
      readonly onDetach?: () => void;
    } = {}
  ): void {
    this.group.visible = true;
    const seq = ++this.spawnSeq;
    const seedBase = ((row * 31 + col * 97 + seq * 131) ^ 0x45d9f3b) >>> 0;
    const reduced = Boolean(options.reducedMotion);
    const waveDirX = options.waveDirX ?? 0;
    const waveDirZ = options.waveDirZ ?? 0;

    logicalToWorldCellCenter(row, col, this.tmpCenter);
    this.totalCellsSpawned += 1;
    this.spawnedByMaterial[material] += 1;

    if (material === 'aluminum') {
      options.onDetach?.();
      this.spawnAluminumCell(this.tmpCenter, seedBase, waveDirX, waveDirZ, reduced);
    } else if (material === 'graphite') {
      options.onDetach?.();
      this.spawnGraphiteCell(
        this.tmpCenter,
        seedBase,
        waveDirX,
        waveDirZ,
        options.totalConcurrentGraphiteCells ?? 10,
        reduced
      );
    } else if (material === 'obsidian') {
      this.spawnObsidianCrack(row, col, this.tmpCenter, seedBase, reduced, options.onDetach);
    } else if (material === 'carbon_fiber') {
      options.onDetach?.();
      this.spawnCarbonFiberCell(this.tmpCenter, seedBase, waveDirX, waveDirZ, reduced);
    } else {
      options.onDetach?.();
      this.spawnUnknownCell(this.tmpCenter, reduced);
    }
  }

  private spawnAluminumCell(
    center: THREE.Vector3,
    seedBase: number,
    waveDirX: number,
    waveDirZ: number,
    reduced: boolean
  ): void {
    const cfg = this.config.aluminum;
    const durSec = (reduced ? Math.min(260, cfg.durationMs * 0.4) : cfg.durationMs) / 1000;
    const cellH = CELL_HEIGHT_BY_MAT.aluminum;

    // Derive crisp 3D grid subdivision matching blockCount (default 32 => exact 4×4×2!)
    let gx = 4;
    let gz = 4;
    let gy = 2;
    if (cfg.blockCount <= 16) {
      gx = 4;
      gz = 2;
      gy = 2;
    } else if (cfg.blockCount <= 24) {
      gx = 4;
      gz = 3;
      gy = 2;
    } else if (cfg.blockCount >= 48) {
      gx = 4;
      gz = 4;
      gy = 3;
    }

    const stepX = CELL_FOOTPRINT / gx;
    const stepZ = CELL_FOOTPRINT / gz;
    const stepY = cellH / gy;
    const spreadWorld = cfg.spreadCells * BOARD_CELL_SIZE * (reduced ? 0.32 : 1.0);
    const liftWorld = cfg.liftCells * BOARD_CELL_SIZE * (reduced ? 0.25 : 1.0);
    const gravWorld = cfg.gravityG * 9.81 * 0.85;
    const maxRad = THREE.MathUtils.degToRad(cfg.maxTumbleDeg) * (reduced ? 0.15 : 1.0);

    let spawned = 0;
    for (let iy = 0; iy < gy; iy++) {
      for (let iz = 0; iz < gz; iz++) {
        for (let ix = 0; ix < gx; ix++) {
          if (spawned >= cfg.blockCount) break;
          spawned += 1;

          const slot = this.aluPool[this.aluCursor++ % MAX_ALUMINUM_BLOCKS];
          const sId = seedBase + spawned * 53;

          const lx = ((ix + 0.5) / gx - 0.5) * CELL_FOOTPRINT;
          const lz = ((iz + 0.5) / gz - 0.5) * CELL_FOOTPRINT;
          const ly = (iy + 0.5) * stepY;

          slot.active = true;
          slot.elapsed = 0;
          slot.duration = durSec * (0.9 + detHash(sId + 3) * 0.16);
          slot.pos.set(center.x + lx, ly, center.z + lz);
          slot.scale.set(stepX * 0.96, stepY * 0.94, stepZ * 0.96);
          slot.halfH = stepY * 0.48;

          // Precision radial outward vector from 4×4×2 position + subtle wave direction bias
          const radialLen = Math.hypot(lx, lz);
          let nx = radialLen > 1e-4 ? lx / radialLen : Math.cos(detHash(sId + 7) * Math.PI * 2);
          let nz = radialLen > 1e-4 ? lz / radialLen : Math.sin(detHash(sId + 7) * Math.PI * 2);
          nx = nx * 0.88 + waveDirX * 0.22 + (detHash(sId + 11) - 0.5) * 0.18;
          nz = nz * 0.88 + waveDirZ * 0.22 + (detHash(sId + 13) - 0.5) * 0.18;
          const nLen = Math.hypot(nx, nz) || 1;
          nx /= nLen;
          nz /= nLen;

          const distFactor = 0.52 + 0.62 * (radialLen / (CELL_FOOTPRINT * 0.52)) + detHash(sId + 17) * 0.24;
          const horizSpeed = (spreadWorld / Math.max(0.25, durSec)) * distFactor;
          const topLayerBoost = iy === gy - 1 ? 1.25 : 0.72;
          const vy =
            Math.sqrt(2 * gravWorld * Math.max(0.08, liftWorld * topLayerBoost)) *
            (0.75 + detHash(sId + 19) * 0.45);

          slot.vel.set(nx * horizSpeed, vy, nz * horizSpeed);
          slot.rotAxis
            .set(
              (detHash(sId + 23) - 0.5) * 2,
              (detHash(sId + 29) - 0.5) * 1.4,
              (detHash(sId + 31) - 0.5) * 2
            )
            .normalize();
          slot.rotAngle = 0;
          slot.rotSpeed = (maxRad / Math.max(0.25, durSec)) * (0.45 + detHash(sId + 37) * 0.55);
          slot.gravity = gravWorld;
          slot.friction = cfg.friction;
          slot.flashPeak = cfg.flashIntensity;
          slot.fadeStart = cfg.fadeStart;
        }
      }
    }
  }

  private spawnGraphiteCell(
    center: THREE.Vector3,
    seedBase: number,
    waveDirX: number,
    waveDirZ: number,
    concurrentCells: number,
    reduced: boolean
  ): void {
    const cfg = this.config.graphite;
    const durSec = (reduced ? Math.min(300, cfg.durationMs * 0.38) : cfg.durationMs) / 1000;
    const cellH = CELL_HEIGHT_BY_MAT.graphite;

    // Preserve full 800/cell for standard 1–3 line clears; scale gracefully ONLY on huge multi-line stress!
    const budgetCap = Math.floor(MAX_GRAPHITE_PARTICLES / Math.max(1, concurrentCells));
    const targetCount = reduced
      ? Math.min(180, cfg.particleCount)
      : Math.min(cfg.particleCount, Math.max(240, budgetCap));
    this.lastGraphiteDensityScale = Math.round((targetCount / cfg.particleCount) * 1000) / 1000;

    const spreadWorld = cfg.spreadCells * BOARD_CELL_SIZE * (reduced ? 0.35 : 1.0);
    const liftWorld = cfg.liftCells * BOARD_CELL_SIZE * (reduced ? 0.25 : 1.0);
    const sizeWorld = cfg.particleSizeCells * BOARD_CELL_SIZE;
    const dragK = Math.max(0.35, cfg.airDamping * 6.8);
    // Solve v0 so total damped travel (v0 * (1 - exp(-k * dur)) / k) matches spreadWorld cleanly!
    const travelIntegral = (1 - Math.exp(-dragK * durSec)) / dragK;
    const baseSpeed = spreadWorld / Math.max(0.08, travelIntegral);

    for (let i = 0; i < targetCount; i++) {
      const idx = this.graCursor++ % MAX_GRAPHITE_PARTICLES;
      const sId = seedBase + i * 37;
      const ox = (detHash(sId + 1) - 0.5) * CELL_FOOTPRINT * 0.94;
      const oz = (detHash(sId + 2) - 0.5) * CELL_FOOTPRINT * 0.94;
      const oy = 0.04 + detHash(sId + 3) * (cellH * 0.92);

      const radial = Math.hypot(ox, oz);
      const theta =
        radial > 0.05
          ? Math.atan2(oz, ox) + (detHash(sId + 5) - 0.5) * 0.85
          : detHash(sId + 5) * Math.PI * 2;
      const speedMul = 0.22 + Math.pow(detHash(sId + 7), 0.72) * 1.12;
      const vx = Math.cos(theta) * baseSpeed * speedMul + waveDirX * baseSpeed * 0.14;
      const vz = Math.sin(theta) * baseSpeed * speedMul + waveDirZ * baseSpeed * 0.14;
      const vy = (detHash(sId + 11) - 0.25) * baseSpeed * 0.28;

      const p3 = idx * 3;
      this.graOriginArr[p3] = center.x + ox;
      this.graOriginArr[p3 + 1] = oy;
      this.graOriginArr[p3 + 2] = center.z + oz;

      this.graVelArr[p3] = vx;
      this.graVelArr[p3 + 1] = vy;
      this.graVelArr[p3 + 2] = vz;

      const p4 = idx * 4;
      const pDur = durSec * (0.76 + detHash(sId + 13) * 0.34);
      this.graMetaArr[p4] = this.clockSec;
      this.graMetaArr[p4 + 1] = pDur;
      this.graMetaArr[p4 + 2] = cfg.airDamping;
      this.graMetaArr[p4 + 3] = sizeWorld * (0.68 + detHash(sId + 17) * 0.72);

      this.graVisualArr[p4] = detHash(sId + 19);
      this.graVisualArr[p4 + 1] = cfg.flashIntensity;
      this.graVisualArr[p4 + 2] = cfg.fadeStart;
      this.graVisualArr[p4 + 3] = liftWorld * (0.45 + detHash(sId + 23) * 0.85);
    }

    (this.graGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.graGeo.attributes.aVel as THREE.BufferAttribute).needsUpdate = true;
    (this.graGeo.attributes.aMeta as THREE.BufferAttribute).needsUpdate = true;
    (this.graGeo.attributes.aVisual as THREE.BufferAttribute).needsUpdate = true;
    this.graLiveEndSec = Math.max(this.graLiveEndSec, this.clockSec + durSec * 1.15);
    this.graPoints.visible = true;

    // Secondary soft dry-graphite dust mist layer (80% mistIntensity)
    if (cfg.mistIntensity > 0.02) {
      const mistCount = reduced ? 8 : 24;
      for (let i = 0; i < mistCount; i++) {
        const idx = this.mistCursor++ % MAX_GRAPHITE_MIST;
        const sId = seedBase + 9001 + i * 41;
        const ox = (detHash(sId + 1) - 0.5) * CELL_FOOTPRINT * 0.72;
        const oz = (detHash(sId + 2) - 0.5) * CELL_FOOTPRINT * 0.72;
        const theta = detHash(sId + 3) * Math.PI * 2;
        const spd = spreadWorld * (0.45 + detHash(sId + 5) * 0.75);

        const p3 = idx * 3;
        this.mistOriginArr[p3] = center.x + ox;
        this.mistOriginArr[p3 + 1] = 0.24 + detHash(sId + 7) * 0.35;
        this.mistOriginArr[p3 + 2] = center.z + oz;

        this.mistVelArr[p3] = Math.cos(theta) * spd;
        this.mistVelArr[p3 + 1] = liftWorld * (0.45 + detHash(sId + 11) * 0.55);
        this.mistVelArr[p3 + 2] = Math.sin(theta) * spd;

        const p4 = idx * 4;
        const mDur = durSec * (0.85 + detHash(sId + 13) * 0.25);
        this.mistMetaArr[p4] = this.clockSec;
        this.mistMetaArr[p4 + 1] = mDur;
        this.mistMetaArr[p4 + 2] = cfg.mistIntensity;
        this.mistMetaArr[p4 + 3] = BOARD_CELL_SIZE * (0.28 + detHash(sId + 17) * 0.22);
      }
      (this.mistGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.mistGeo.attributes.aVel as THREE.BufferAttribute).needsUpdate = true;
      (this.mistGeo.attributes.aMeta as THREE.BufferAttribute).needsUpdate = true;
      this.mistLiveEndSec = Math.max(this.mistLiveEndSec, this.clockSec + durSec * 1.15);
      this.mistPoints.visible = true;
    }
  }

  private spawnObsidianCrack(
    row: number,
    col: number,
    center: THREE.Vector3,
    seedBase: number,
    reduced: boolean,
    onDetach?: () => void
  ): void {
    const cfg = this.config.obsidian;
    const crackDurSec = (reduced ? 45 : cfg.crackDurationMs) / 1000;
    const symIdx = Math.floor(detHash(seedBase + 19) * 8) % 8; // 4 rotations × 2 mirrors

    // Allocate free crack overlay slot
    let job = this.obsCrackJobs.find((j) => !j.active);
    if (!job) {
      // Recycle oldest crack overlay cleanly and ensure its cell detaches
      job = this.obsCrackJobs[0];
      if (!job.detached) {
        job.detached = true;
        job.onDetach?.();
      }
    }

    job.active = true;
    job.row = row;
    job.col = col;
    job.center.copy(center);
    job.elapsed = 0;
    job.crackDuration = Math.max(0.03, crackDurSec);
    job.brightness = cfg.crackBrightness;
    job.symmetryIdx = symIdx;
    job.seed = seedBase;
    job.detached = false;
    job.onDetach = onDetach;

    const rotYaw = (symIdx % 4) * (Math.PI * 0.5);
    const mirrorX = symIdx >= 4 ? -1 : 1;
    job.mesh.position.set(center.x, CELL_HEIGHT_BY_MAT.obsidian + 0.015, center.z);
    job.mesh.rotation.set(0, rotYaw, 0);
    job.mesh.scale.set(mirrorX, 1, 1);
    job.mesh.material.uniforms.uProgress.value = 0;
    job.mesh.material.uniforms.uBrightness.value = cfg.crackBrightness;
    job.mesh.visible = true;
  }

  private releaseObsidianShards(job: ObsidianCrackJob, reduced: boolean): void {
    const cfg = this.config.obsidian;
    // Crack formation (120ms) is INCLUDED inside total duration (1100ms) -> remaining separation = 980ms!
    const sepMs = Math.max(220, cfg.durationMs - cfg.crackDurationMs);
    const durSec = (reduced ? Math.min(340, sepMs * 0.36) : sepMs) / 1000;
    const spreadWorld = cfg.spreadCells * BOARD_CELL_SIZE * (reduced ? 0.3 : 1.0);
    const liftWorld = cfg.liftCells * BOARD_CELL_SIZE * (reduced ? 0.25 : 1.0);
    const maxRad = THREE.MathUtils.degToRad(cfg.maxTumbleDeg) * (reduced ? 0.14 : 1.0);
    const gravWorld = 8.4;

    const rotYaw = (job.symmetryIdx % 4) * (Math.PI * 0.5);
    const mirrorX = job.symmetryIdx >= 4 ? -1 : 1;
    const cosY = Math.cos(rotYaw);
    const sinY = Math.sin(rotYaw);
    const midY = CELL_HEIGHT_BY_MAT.obsidian * 0.5;

    for (let s = 0; s < this.voronoi.shards.length; s++) {
      const tpl = this.voronoi.shards[s];
      const pool = this.obsShardPools[s];
      const slot = pool[this.obsShardCursors[s]++ % MAX_OBSIDIAN_CELLS_PER_SHARD];
      const sId = job.seed + s * 61;

      // Apply exact same mirror + yaw transform as crack overlay -> 100% geometric seam match!
      const mx = tpl.centroidX * mirrorX;
      const mz = tpl.centroidZ;
      const rx = mx * cosY + mz * sinY;
      const rz = -mx * sinY + mz * cosY;

      slot.active = true;
      slot.elapsed = 0;
      slot.duration = durSec * (0.88 + detHash(sId + 3) * 0.2);
      slot.pos.set(job.center.x + rx, midY, job.center.z + rz);
      slot.baseYaw = rotYaw;
      slot.mirrorX = mirrorX;
      slot.targetVisualScale = cfg.shardVisualScale;
      slot.halfH = midY * 0.85;

      const radLen = Math.hypot(rx, rz);
      let nx = radLen > 1e-4 ? rx / radLen : Math.cos(detHash(sId + 5) * Math.PI * 2);
      let nz = radLen > 1e-4 ? rz / radLen : Math.sin(detHash(sId + 5) * Math.PI * 2);
      nx += (detHash(sId + 7) - 0.5) * 0.22;
      nz += (detHash(sId + 11) - 0.5) * 0.22;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;

      const speedScale = 0.48 + 0.72 * tpl.radialDist + detHash(sId + 13) * 0.3;
      const horizSpeed = (spreadWorld / Math.max(0.3, durSec)) * speedScale;
      const vy =
        Math.sqrt(2 * gravWorld * Math.max(0.08, liftWorld)) *
        (0.65 + (1 - tpl.radialDist * 0.45) * 0.65 + detHash(sId + 17) * 0.35);

      slot.vel.set(nx * horizSpeed, vy, nz * horizSpeed);
      slot.rotAxis
        .set(
          (detHash(sId + 23) - 0.5) * 2,
          (detHash(sId + 29) - 0.5) * 1.6,
          (detHash(sId + 31) - 0.5) * 2
        )
        .normalize();
      slot.rotAngle = 0;
      // Continuous angular velocity up to 540° (never collapses via shortest-arc quaternion!)
      slot.rotSpeed = (maxRad / Math.max(0.3, durSec)) * (0.55 + detHash(sId + 37) * 0.45);
      slot.gravity = gravWorld;
      slot.friction = cfg.friction;
      slot.reflectivity = cfg.facetReflectivity;
      slot.fadeStart = cfg.fadeStart;
    }
  }

  private spawnCarbonFiberCell(
    center: THREE.Vector3,
    seedBase: number,
    waveDirX: number,
    waveDirZ: number,
    reduced: boolean
  ): void {
    const cfg = this.config.carbon_fiber;
    const durSec = (reduced ? Math.min(320, cfg.durationMs * 0.36) : cfg.durationMs) / 1000;
    const count = reduced ? Math.min(12, cfg.bundleCount) : cfg.bundleCount;
    const lengthWorld = cfg.bundleLengthCells * BOARD_CELL_SIZE * (reduced ? 0.6 : 1.0);
    const widthWorld = cfg.bundleWidthCells * BOARD_CELL_SIZE;
    const spreadWorld = cfg.spreadCells * BOARD_CELL_SIZE * (reduced ? 0.35 : 1.0);
    const liftWorld = cfg.liftCells * BOARD_CELL_SIZE * (reduced ? 0.25 : 1.0);
    const cellH = CELL_HEIGHT_BY_MAT.carbon_fiber;

    for (let i = 0; i < count; i++) {
      const slot = this.cfPool[this.cfCursor++ % MAX_CARBON_BUNDLES];
      const sId = seedBase + i * 71;

      // Bidirectional twill-weave directional fan around cell with controlled 3D elevation
      const baseAngle = (i / count) * Math.PI * 2 + (detHash(sId + 1) - 0.5) * 0.35;
      const elev = THREE.MathUtils.degToRad(14 + detHash(sId + 3) * 44);
      const cosE = Math.cos(elev);
      const dx = Math.cos(baseAngle) * cosE + waveDirX * 0.14;
      const dz = Math.sin(baseAngle) * cosE + waveDirZ * 0.14;
      const dy = Math.sin(elev);

      slot.active = true;
      slot.elapsed = 0;
      slot.duration = durSec * (0.86 + detHash(sId + 5) * 0.24);
      slot.origin.set(
        center.x + (detHash(sId + 7) - 0.5) * CELL_FOOTPRINT * 0.58,
        0.16 + detHash(sId + 11) * (cellH * 0.68),
        center.z + (detHash(sId + 13) - 0.5) * CELL_FOOTPRINT * 0.58
      );
      slot.dir.set(dx, dy, dz).normalize();
      slot.bendAxis
        .set(-slot.dir.z, 0.35 * (detHash(sId + 17) - 0.5), slot.dir.x)
        .normalize();
      slot.lengthWorld = lengthWorld * (0.72 + detHash(sId + 19) * 0.46);
      slot.widthWorld = widthWorld * (0.82 + detHash(sId + 23) * 0.38);
      slot.spreadWorld = spreadWorld * (0.58 + detHash(sId + 29) * 0.62);
      slot.liftWorld = liftWorld * (0.5 + detHash(sId + 31) * 0.72);
      slot.reboundDamping = cfg.reboundDamping;
      slot.highlight = cfg.highlightIntensity;
      slot.fadeStart = cfg.fadeStart;
      slot.seed = detHash(sId + 37);
      slot.twistSpeed = (detHash(sId + 41) - 0.5) * (reduced ? 0.6 : 4.2);
    }
  }

  private spawnUnknownCell(center: THREE.Vector3, reduced: boolean): void {
    const slot = this.unkPool[this.unkCursor++ % MAX_UNKNOWN_CELLS];
    slot.active = true;
    slot.elapsed = 0;
    slot.duration = reduced ? 0.22 : 0.56;
    slot.origin.set(center.x, CELL_HEIGHT_BY_MAT.unknown * 0.5, center.z);
  }

  public step(dt: number, reducedMotion: boolean): void {
    this.clockSec += dt;

    // 1. Step Brushed Aluminum 4×4×2 rigid beveled blocks
    let aluVis = 0;
    for (let i = 0; i < MAX_ALUMINUM_BLOCKS; i++) {
      const b = this.aluPool[i];
      if (!b.active) continue;
      b.elapsed += dt;
      if (b.elapsed >= b.duration) {
        b.active = false;
        continue;
      }

      b.vel.y -= b.gravity * dt;
      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y < b.halfH) {
        b.pos.y = b.halfH;
        if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.26;
        const floorDrag = Math.max(0, 1 - b.friction * 5.8 * dt);
        b.vel.x *= floorDrag;
        b.vel.z *= floorDrag;
        b.rotSpeed *= Math.max(0.35, 1 - b.friction * 3.2 * dt);
      }
      b.rotAngle += b.rotSpeed * dt;

      const t = b.elapsed / b.duration;
      const alpha = 1 - THREE.MathUtils.smoothstep(t, b.fadeStart, 1.0);
      const flash = b.flashPeak * (1 - THREE.MathUtils.smoothstep(t, 0, 0.22));

      this.tmpQuat.setFromAxisAngle(b.rotAxis, b.rotAngle);
      this.tmpMat4.compose(b.pos, this.tmpQuat, b.scale);
      this.aluMesh.setMatrixAt(aluVis, this.tmpMat4);
      this.aluAlphaAttr.setX(aluVis, alpha);
      this.aluFlashAttr.setX(aluVis, flash);
      aluVis += 1;
    }
    this.activeAluCount = aluVis;
    this.aluMesh.count = aluVis;
    this.aluMesh.visible = aluVis > 0;
    if (aluVis > 0) {
      this.aluMesh.instanceMatrix.needsUpdate = true;
      this.aluAlphaAttr.needsUpdate = true;
      this.aluFlashAttr.needsUpdate = true;
    }

    // 2. Step High-Purity Graphite GPU powder + mist uniforms
    const graActive = this.clockSec < this.graLiveEndSec;
    const mistActive = this.clockSec < this.mistLiveEndSec;
    this.graPoints.visible = graActive;
    this.mistPoints.visible = mistActive;
    if (graActive) {
      this.graMat.uniforms.uTime.value = this.clockSec;
      this.graMat.uniforms.uMist.value = this.config.graphite.mistIntensity;
      // Count active particles accurately for honest diagnostics
      let liveGra = 0;
      for (let i = 0; i < MAX_GRAPHITE_PARTICLES; i++) {
        const bSec = this.graMetaArr[i * 4];
        const dSec = this.graMetaArr[i * 4 + 1];
        if (dSec > 0 && this.clockSec >= bSec && this.clockSec < bSec + dSec) {
          liveGra += 1;
        }
      }
      this.activeGraParticles = liveGra;
      if (liveGra === 0) {
        this.graPoints.visible = false;
        this.graLiveEndSec = 0;
      }
    } else {
      this.activeGraParticles = 0;
    }

    if (mistActive) {
      this.mistMat.uniforms.uTime.value = this.clockSec;
      let liveMist = 0;
      for (let i = 0; i < MAX_GRAPHITE_MIST; i++) {
        const bSec = this.mistMetaArr[i * 4];
        const dSec = this.mistMetaArr[i * 4 + 1];
        if (dSec > 0 && this.clockSec >= bSec && this.clockSec < bSec + dSec) {
          liveMist += 1;
        }
      }
      this.activeMistPuffs = liveMist;
      if (liveMist === 0) {
        this.mistPoints.visible = false;
        this.mistLiveEndSec = 0;
      }
    } else {
      this.activeMistPuffs = 0;
    }

    // 3. Step Obsidian Crack Networks (120ms pre-fracture) -> Exact 18 Voronoi 3D Shards
    let liveCracks = 0;
    for (let i = 0; i < this.obsCrackJobs.length; i++) {
      const job = this.obsCrackJobs[i];
      if (!job.active) continue;
      job.elapsed += dt;
      const p = THREE.MathUtils.clamp(job.elapsed / job.crackDuration, 0, 1);
      job.mesh.material.uniforms.uProgress.value = p;
      if (job.elapsed >= job.crackDuration) {
        job.active = false;
        job.mesh.visible = false;
        if (!job.detached) {
          job.detached = true;
          job.onDetach?.();
        }
        this.releaseObsidianShards(job, reducedMotion);
      } else {
        liveCracks += 1;
      }
    }
    this.activeObsCracks = liveCracks;

    let totalObsShards = 0;
    for (let s = 0; s < this.obsShardMeshes.length; s++) {
      const mesh = this.obsShardMeshes[s];
      const pool = this.obsShardPools[s];
      const alphaAttr = this.obsAlphaAttrs[s];
      const flashAttr = this.obsFlashAttrs[s];
      let vis = 0;

      for (let i = 0; i < pool.length; i++) {
        const sh = pool[i];
        if (!sh.active) continue;
        sh.elapsed += dt;
        if (sh.elapsed >= sh.duration) {
          sh.active = false;
          continue;
        }

        const t = sh.elapsed / sh.duration;

        // Smooth post-separation visual contraction:
        // At t = 0 (detachment), shards start at exact 1.00× matching the intact cell & crack seams
        // (zero pop or hole), then ease-out smoothly to targetVisualScale over ~220ms.
        const contractWindowSec = Math.min(0.22, sh.duration * 0.25);
        const contractK = THREE.MathUtils.clamp(sh.elapsed / Math.max(0.05, contractWindowSec), 0, 1);
        const contractEase = 1 - Math.pow(1 - contractK, 2.5);
        const scaleXZ = THREE.MathUtils.lerp(1.0, sh.targetVisualScale, contractEase);
        // Slightly taper vertical pillar height only when contracted (< 0.98) so shards read as
        // refined crystalline glass slivers while Baseline (1.00) stays strictly identical.
        const targetScaleY =
          sh.targetVisualScale < 0.98 ? sh.targetVisualScale * 0.82 : sh.targetVisualScale;
        const scaleY = THREE.MathUtils.lerp(1.0, targetScaleY, contractEase);
        const curHalfH = sh.halfH * scaleY;

        sh.vel.y -= sh.gravity * dt;
        sh.pos.addScaledVector(sh.vel, dt);
        if (sh.pos.y < curHalfH) {
          sh.pos.y = curHalfH;
          if (sh.vel.y < 0) sh.vel.y = -sh.vel.y * 0.22;
          const drag = Math.max(0, 1 - sh.friction * 6.2 * dt);
          sh.vel.x *= drag;
          sh.vel.z *= drag;
          sh.rotSpeed *= Math.max(0.3, 1 - sh.friction * 2.8 * dt);
        }
        sh.rotAngle += sh.rotSpeed * dt;

        const alpha = 1 - THREE.MathUtils.smoothstep(t, sh.fadeStart, 1.0);
        // Restrained fracture-edge glint synced to tumble angle (never floods broad flat faces in white)
        const isBaselineRefl = sh.reflectivity >= 0.95;
        const facetGlint = isBaselineRefl
          ? Math.pow(Math.abs(Math.sin(sh.rotAngle * 1.5 + s)), 6) *
            sh.reflectivity *
            0.42 *
            (1 - t * 0.65)
          : Math.pow(Math.abs(Math.sin(sh.rotAngle * 1.2 + s)), 8) *
            sh.reflectivity *
            0.22 *
            (1 - t * 0.72);

        this.tmpQuat.setFromAxisAngle(this.tmpUp, sh.baseYaw);
        this.tmpQuat2.setFromAxisAngle(sh.rotAxis, sh.rotAngle);
        this.tmpQuat.premultiply(this.tmpQuat2).normalize();
        this.tmpScale.set(sh.mirrorX * scaleXZ, scaleY, scaleXZ);
        this.tmpMat4.compose(sh.pos, this.tmpQuat, this.tmpScale);
        mesh.setMatrixAt(vis, this.tmpMat4);
        alphaAttr.setX(vis, alpha);
        flashAttr.setX(vis, facetGlint);
        vis += 1;
      }

      mesh.count = vis;
      mesh.visible = vis > 0;
      if (vis > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        alphaAttr.needsUpdate = true;
        flashAttr.needsUpdate = true;
      }
      totalObsShards += vis;
    }
    this.activeObsShards = totalObsShards;

    // 4. Step Carbon Fiber Stress Release — Fast Snap-Out + Elastic Arch Flex + Damped Recoil
    let cfVis = 0;
    for (let i = 0; i < MAX_CARBON_BUNDLES; i++) {
      const b = this.cfPool[i];
      if (!b.active) continue;
      b.elapsed += dt;
      if (b.elapsed >= b.duration) {
        b.active = false;
        continue;
      }

      const t = b.elapsed / b.duration;
      // Phase 1 (0 -> 0.28): violent stress release snap-out; Phase 2: elastic damped recoil & settle
      const snapEase = 1 - Math.pow(1 - Math.min(1, t / 0.34), 3.4);
      const postT = Math.max(0, t - 0.24) / 0.76;
      const dampRate = 2.6 + b.reboundDamping * 5.2;
      const elasticRecoil =
        postT > 0 ? Math.exp(-dampRate * postT) * Math.sin(postT * Math.PI * 3.0) * 0.14 : 0;

      const travel = b.spreadWorld * (snapEase - elasticRecoil * (1 - b.reboundDamping * 0.35));
      const liftArc = b.liftWorld * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.78);

      this.tmpPos
        .copy(b.origin)
        .addScaledVector(b.dir, travel);
      this.tmpPos.y = Math.max(0.08, this.tmpPos.y + liftArc * 0.45);

      // Dynamic fiber length extends rapidly from compressed weave tension -> full 1.2 cells, with recoil flex
      const lenScale = b.lengthWorld * (0.28 + 0.72 * snapEase) * (1 - Math.abs(elasticRecoil) * 0.32);
      const flexAmp =
        (0.21 + 0.14 * b.seed) *
        Math.exp(-dampRate * 0.62 * t) *
        Math.cos(t * Math.PI * 4.2 + b.seed * 6.28);

      // Align bundle local +X with directional release vector + subtle elastic pitch/twist
      this.tmpDir.copy(b.dir);
      this.tmpQuat.setFromUnitVectors(this.tmpRight, this.tmpDir);
      this.tmpAxis.copy(b.dir);
      this.tmpQuat2.setFromAxisAngle(this.tmpAxis, b.twistSpeed * b.elapsed);
      this.tmpQuat.premultiply(this.tmpQuat2).normalize();

      this.tmpScale.set(lenScale, b.widthWorld, b.widthWorld);
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.cfMesh.setMatrixAt(cfVis, this.tmpMat4);
      this.cfFlexAttr.setX(cfVis, flexAmp);
      this.cfAlphaAttr.setX(cfVis, 1 - THREE.MathUtils.smoothstep(t, b.fadeStart, 1.0));
      this.cfHighlightAttr.setX(cfVis, b.highlight * (1 - THREE.MathUtils.smoothstep(t, 0, 0.24)));
      cfVis += 1;
    }
    this.activeCfBundles = cfVis;
    this.cfMesh.count = cfVis;
    this.cfMesh.visible = cfVis > 0;
    if (cfVis > 0) {
      this.cfMesh.instanceMatrix.needsUpdate = true;
      this.cfFlexAttr.needsUpdate = true;
      this.cfAlphaAttr.needsUpdate = true;
      this.cfHighlightAttr.needsUpdate = true;
    }

    // 5. Step Unknown Material Neutral Fallback
    let unkVis = 0;
    for (let i = 0; i < MAX_UNKNOWN_CELLS; i++) {
      const u = this.unkPool[i];
      if (!u.active) continue;
      u.elapsed += dt;
      if (u.elapsed >= u.duration) {
        u.active = false;
        continue;
      }
      const t = u.elapsed / u.duration;
      const sc = 1 - t * 0.24;
      this.tmpPos.set(u.origin.x, u.origin.y + t * 0.35, u.origin.z);
      this.tmpQuat.identity();
      this.tmpScale.setScalar(sc);
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.unkMesh.setMatrixAt(unkVis, this.tmpMat4);
      this.unkAlphaAttr.setX(unkVis, 1 - t);
      this.unkFlashAttr.setX(unkVis, (1 - t) * 0.25);
      unkVis += 1;
    }
    this.activeUnkCells = unkVis;
    this.unkMesh.count = unkVis;
    this.unkMesh.visible = unkVis > 0;
    if (unkVis > 0) {
      this.unkMesh.instanceMatrix.needsUpdate = true;
      this.unkAlphaAttr.needsUpdate = true;
      this.unkFlashAttr.needsUpdate = true;
    }

    const total =
      this.activeAluCount +
      this.activeGraParticles +
      this.activeMistPuffs +
      this.activeObsCracks +
      this.activeObsShards +
      this.activeCfBundles +
      this.activeUnkCells;
    if (total > this.peakActiveElements) this.peakActiveElements = total;
    this.group.visible = total > 0;
  }

  public isActive(): boolean {
    return (
      this.activeAluCount > 0 ||
      this.activeGraParticles > 0 ||
      this.activeMistPuffs > 0 ||
      this.activeObsCracks > 0 ||
      this.activeObsShards > 0 ||
      this.activeCfBundles > 0 ||
      this.activeUnkCells > 0
    );
  }

  public clearAll(): void {
    for (const b of this.aluPool) b.active = false;
    this.aluMesh.count = 0;
    this.aluMesh.visible = false;
    this.activeAluCount = 0;

    for (let i = 0; i < MAX_GRAPHITE_PARTICLES; i++) {
      this.graMetaArr[i * 4 + 1] = 0;
    }
    (this.graGeo.attributes.aMeta as THREE.BufferAttribute).needsUpdate = true;
    this.graPoints.visible = false;
    this.graLiveEndSec = 0;
    this.activeGraParticles = 0;

    for (let i = 0; i < MAX_GRAPHITE_MIST; i++) {
      this.mistMetaArr[i * 4 + 1] = 0;
    }
    (this.mistGeo.attributes.aMeta as THREE.BufferAttribute).needsUpdate = true;
    this.mistPoints.visible = false;
    this.mistLiveEndSec = 0;
    this.activeMistPuffs = 0;

    for (const job of this.obsCrackJobs) {
      job.active = false;
      job.detached = true;
      job.onDetach = undefined;
      job.mesh.visible = false;
    }
    this.activeObsCracks = 0;

    for (let s = 0; s < this.obsShardMeshes.length; s++) {
      for (const sh of this.obsShardPools[s]) sh.active = false;
      this.obsShardMeshes[s].count = 0;
      this.obsShardMeshes[s].visible = false;
    }
    this.activeObsShards = 0;

    for (const b of this.cfPool) b.active = false;
    this.cfMesh.count = 0;
    this.cfMesh.visible = false;
    this.activeCfBundles = 0;

    for (const u of this.unkPool) u.active = false;
    this.unkMesh.count = 0;
    this.unkMesh.visible = false;
    this.activeUnkCells = 0;

    this.group.visible = false;
  }

  public getDiagnostics(): MaterialDestructionDiagnostics {
    const total =
      this.activeAluCount +
      this.activeGraParticles +
      this.activeMistPuffs +
      this.activeObsCracks +
      this.activeObsShards +
      this.activeCfBundles +
      this.activeUnkCells;
    const obsCap = Math.max(1, this.obsShardMeshes.length * MAX_OBSIDIAN_CELLS_PER_SHARD);
    const pct = (cur: number, cap: number) => Math.round((cur / cap) * 1000) / 10;

    return {
      active: total > 0,
      activeAluminumBlocks: this.activeAluCount,
      activeGraphiteParticles: this.activeGraParticles,
      activeGraphiteMistPuffs: this.activeMistPuffs,
      activeObsidianCracks: this.activeObsCracks,
      activeObsidianShards: this.activeObsShards,
      activeCarbonBundles: this.activeCfBundles,
      activeUnknownCells: this.activeUnkCells,
      totalActiveElements: total,
      peakActiveElements: this.peakActiveElements,
      totalCellsSpawned: this.totalCellsSpawned,
      spawnedByMaterial: { ...this.spawnedByMaterial },
      graphiteDensityScale: this.lastGraphiteDensityScale,
      poolUtilization: {
        aluminumPct: pct(this.activeAluCount, MAX_ALUMINUM_BLOCKS),
        graphitePct: pct(this.activeGraParticles, MAX_GRAPHITE_PARTICLES),
        obsidianPct: pct(this.activeObsShards, obsCap),
        carbonPct: pct(this.activeCfBundles, MAX_CARBON_BUNDLES),
      },
    };
  }

  public dispose(): void {
    this.clearAll();
    this.group.removeFromParent();
    this.aluGeo.dispose();
    this.aluMat.dispose();
    this.aluMesh.dispose();
    this.graGeo.dispose();
    this.graMat.dispose();
    this.mistGeo.dispose();
    this.mistMat.dispose();
    this.disposeObsidianPools();
    this.obsMat.dispose();
    this.cfGeo.dispose();
    this.cfMat.dispose();
    this.cfMesh.dispose();
    this.unkGeo.dispose();
    this.unkMat.dispose();
    this.unkMesh.dispose();
  }
}
