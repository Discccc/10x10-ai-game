import * as THREE from 'three';
import {
  BOARD_SIZE,
  MODE_ENTRY_BY_PIECE_ID,
  type BlueprintPiece,
  type FormalGameMode,
  type ModeSelectionSlot,
} from './wallBlueprint';
import { CELL_SIZE, RELIEF_DEPTHS, BEVEL_THICKNESS } from './polyominoGeometry';
import {
  smoothstep,
  type RippleChoreography,
} from './rippleDeconstruction';

export type ClusterLayoutMode = 'rev1' | 'rev2';

export type ClusterPieceRole = 'structural' | 'floating' | 'free';

export type CubeFaceId = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

/**
 * Centralized F1.3 Zero-Gravity Sculpture configuration.
 * - Confirmed targets: `targetViewportHeightRatio` (0.70), `orbitPeriodSec` (25.0).
 * - Rev.1 continuous overlapping pacing & single camera curve are preserved as protected baseline.
 * - Rev.2 `asymmetry` section centralizes Controlled Asymmetry grouping, 3D orientation offsets,
 *   normal/tangent drift bounds, elongated-piece non-alignment, and 100-cell geometric safety limits.
 */
export const CLUSTER_CONFIG = {
  // === Confirmed product/visual targets ===
  targetViewportHeightRatio: 0.7,
  orbitPeriodSec: 25.0,

  // === Tunable hollow rounded cube geometry (superellipsoid |x/R|^p + |y/R|^p + |z/R|^p = 1) ===
  superellipsoidPower: 6.5,
  shellHalfExtent: 4.55,
  shellDepthJitter: 0.18,
  minInnerCavityRadius: 3.45,
  layoutRelaxIterations: 90,
  /**
   * Minimum center-to-center distance between any two real unit cells belonging to different pieces.
   * Each extruded cell is ~0.94×0.94×0.58 (half-diagonal ~0.72), so 1.48 guarantees a clean
   * physical air gap even under worst-case corner-to-corner orientation + live micro-motion.
   */
  minCellCenterClearance: 1.48,

  // === Tunable tilted orbit axis (tilted toward upper-right to harmonize with future F1.5 triangle) ===
  orbitAxisTiltRightDeg: 15.0,
  orbitAxisLeanZDeg: 6.5,

  // === Tunable F1.2 -> F1.3 standalone manual forming transition (when autoTransitionToCluster === false) ===
  formDurationSec: 2.15,
  reducedMotionFormDurationSec: 0.44,
  formDelaySpreadSec: 0.22,
  formOutwardArcBoost: 1.45,

  // === F1.3 Rev.1 Tunable overlapping deconstruct -> form continuous pacing (default live flow) ===
  /** Distance exponent for ripple wave release delay (preserves crisp center/edge/corner wave readability) */
  overlapWaveExponent: 0.9,
  /** Seconds per curved distance unit for ripple propagation */
  overlapWavePropFactor: 0.092,
  /** Minimum wave sweep spread so center clicks retain unmistakable outward wave cadence */
  overlapWaveMinSpreadSec: 0.62,
  /** Soft upper cap on wave spread so corner clicks stay decisive without a sluggish tail */
  overlapWaveMaxSpreadSec: 0.74,
  /** Per-piece rigid wave-break duration prior to C1 handoff (light 1-cell vs heavy 6-cell pieces) */
  overlapReleaseDurationLightSec: 0.56,
  overlapReleaseDurationHeavySec: 0.68,
  /** Slight briskness multiplier for the clicked origin block so it visibly leads the convergence wave */
  overlapOriginReleaseScale: 0.9,
  /** Fraction of F1.2 wave-break arc completed before C1 handoff (clear 3D spacing without stopping) */
  overlapReleaseArcFraction: 0.72,
  /** Non-zero normalized exit slope s_A'(1) at handoff (carries live momentum directly into forming) */
  overlapReleaseExitSlope: 1.0,
  /** Per-piece C1 Hermite flight duration to the live orbiting hollow-cube shell (light vs heavy pieces) */
  overlapFormDurationLightSec: 1.14,
  overlapFormDurationHeavySec: 1.32,
  /** Far-wave catch-up factor so late-releasing perimeter pieces close cohesively (~2.3–2.5s total) */
  overlapFarWaveCatchup: 0.2,
  /** Ease-out time warp power w(u) = 1 - (1 - u)^p inside Segment B (exact C1 entry + C2 soft docking) */
  overlapFormWarpPower: 1.48,
  /** Minimum mid-flight radial clearance around hollow core so arcs skirt cleanly outside the dark center */
  overlapMinMidFlightRadius: 4.7,
  /** Target minimum 3D cell-center separation during mid-flight forming trajectory relaxation */
  overlapMinMidFlightCellClearance: 1.28,
  /** Single continuous camera motion curve exponent: quintic(p^gamma) from baseCameraZ -> clusterCameraZ */
  unifiedCameraCurvePower: 0.62,
  /** Continuous 25s orbit velocity awakening window (fraction of total unified transition duration) */
  unifiedOrbitAwakenStartRatio: 0.24,
  unifiedOrbitAwakenEndRatio: 0.88,
  /** Reduced-motion unified transition total duration */
  reducedMotionUnifiedDurationSec: 0.56,

  // === Tunable independent per-piece micro-motion (mass-weighted: heavy slower/steadier, light nimbler) ===
  driftAmpLight: 0.14,
  driftAmpHeavy: 0.068,
  driftFreqLightHz: 0.155,
  driftFreqHeavyHz: 0.085,
  localSpinAmpLightRad: 0.115,
  localSpinAmpHeavyRad: 0.052,
  localSpinFreqLightHz: 0.13,
  localSpinFreqHeavyHz: 0.072,
  sculpturalCantMinRad: 0.07,
  sculpturalCantMaxRad: 0.17,

  // === F1.3 Rev.2 Controlled Asymmetry configuration ("Cube-informed, not Cube-locked") ===
  asymmetry: {
    defaultLayoutMode: 'rev2' as ClusterLayoutMode,
    layoutSeed: 20261125,
    /** Visual-role grouping counts (11 Structural / 11 Floating / 6 Free ≈ 40% / 40% / 20%) */
    structuralCount: 11,
    floatingCount: 11,
    freeCount: 6,
    /** Exact total 3D geodesic orientation offset intervals from cubic base shell (degrees) */
    structuralAngleMinDeg: 8.5,
    structuralAngleMaxDeg: 14.8,
    floatingAngleMinDeg: 18.5,
    floatingAngleMaxDeg: 31.5,
    freeAngleMinDeg: 26.5,
    freeAngleMaxDeg: 43.5,
    /** Controlled normal & tangential spatial offsets normalized to unit cell size (CELL_SIZE = 1.0) */
    normalOffsetMinCells: 0.15,
    normalOffsetMaxCells: 0.45,
    tangentOffsetMinCells: 0.1,
    tangentOffsetMaxCells: 0.35,
    /** Per-role offset scaling so Structural anchors hold the cube silhouette while Free accents breathe */
    structuralNormalScale: 0.44,
    floatingNormalScale: 0.78,
    freeNormalScale: 1.0,
    structuralTangentScale: 0.48,
    floatingTangentScale: 0.82,
    freeTangentScale: 1.0,
    /** Hard cap on initial spatial offset from base superellipsoid slot (in unit cells) */
    maxSpatialOffsetCells: 0.62,
    /** Maximum total drift from base slot permitted during Stage-2 100-cell collision relaxation */
    maxRelaxedDriftCells: 0.92,
    /** Bounding-box aspect ratio threshold classifying directional / elongated pieces */
    elongatedAspectThreshold: 1.5,
    /** Minimum share of elongated pieces actively broken off cube-edge parallelism (target >= 1/3) */
    elongatedNonAlignedMinRatio: 0.54,
    /** Minimum local roll-axis weight for non-aligned elongated pieces (breaks parallel border frames) */
    elongatedMinRollAxisWeight: 0.64,
    /** Rev.2 100-cell 3D collision clearance target (preserving real air gaps across 25s micro-motion) */
    minCellCenterClearanceRev2: 1.5,
    /** Minimum inner hollow-cavity center radius (protects transparent hollow interior) */
    minInnerCavityRadiusRev2: 3.65,
    /** Minimum innermost real-cell radius during static Rev.2 layout */
    minInnerCellRadiusRev2: 3.05,
    /** Maximum angle trim allowed only if a piece pair remains tight after position relaxation */
    collisionMaxAngleTrimDeg: 6.0,
  },

  // === Safe projection envelope caps ===
  maxPeakViewportHeightRatio: 0.77,
  maxPeakViewportWidthRatio: 0.82,
} as const;

export const ORBIT_ANGULAR_SPEED = (Math.PI * 2) / CLUSTER_CONFIG.orbitPeriodSec;

export interface ClusterPieceInput {
  readonly piece: BlueprintPiece;
  readonly baseX: number;
  readonly baseY: number;
  readonly boundingRadius: number;
  readonly currentPos: THREE.Vector3;
  readonly currentQuat: THREE.Quaternion;
  readonly currentEnvBoost: number;
}

export interface ClusterSlotDefinition {
  readonly pieceId: string;
  readonly mode: FormalGameMode | null;
  readonly selectionSlot: ModeSelectionSlot | null;
  readonly massNorm: number;
  // F1.3 Rev.2 Controlled Asymmetry metadata (strictly visual-role classification, never game logic)
  readonly role: ClusterPieceRole;
  readonly face: CubeFaceId;
  readonly aspectRatio: number;
  readonly isElongated: boolean;
  readonly elongatedNonAligned: boolean;
  readonly orientationOffsetDeg: number;
  readonly normalOffsetCells: number;
  readonly tangentOffsetCells: number;
  readonly shellPos: THREE.Vector3;
  readonly shellNormal: THREE.Vector3;
  readonly shellQuat: THREE.Quaternion;
  readonly tangentU: THREE.Vector3;
  readonly tangentV: THREE.Vector3;
  /** Real piece cell centers in the piece's own local pivot coordinate frame (for exact collision checks). */
  readonly localCellOffsets: readonly THREE.Vector3[];
  readonly halfThickness: number;
  // Independent per-piece micro-motion parameters (deterministic, non-uniform phases & frequencies)
  readonly driftPhaseA: number;
  readonly driftPhaseB: number;
  readonly driftPhaseC: number;
  readonly driftFreqA: number;
  readonly driftFreqB: number;
  readonly driftAmp: number;
  readonly spinAxisA: THREE.Vector3;
  readonly spinAxisB: THREE.Vector3;
  readonly spinPhaseA: number;
  readonly spinPhaseB: number;
  readonly spinFreqA: number;
  readonly spinFreqB: number;
  readonly spinAmp: number;
}

export interface ClusterPieceLayoutAuditEntry {
  readonly pieceId: string;
  readonly cellCount: number;
  readonly materialTier: BlueprintPiece['materialTier'];
  readonly mode: FormalGameMode | null;
  readonly role: ClusterPieceRole;
  readonly face: CubeFaceId;
  readonly aspectRatio: number;
  readonly isElongated: boolean;
  readonly elongatedNonAligned: boolean;
  readonly orientationOffsetDeg: number;
  readonly normalOffsetCells: number;
  readonly tangentOffsetCells: number;
  readonly shellPos: readonly [number, number, number];
}

export interface ClusterLayoutAuditReport {
  readonly layoutMode: ClusterLayoutMode;
  readonly seed: number;
  readonly totalPieces: number;
  readonly roleCounts: Readonly<Record<ClusterPieceRole, number>>;
  readonly faceCounts: Readonly<Record<CubeFaceId, number>>;
  readonly angleRangeDegByRole: Readonly<
    Record<ClusterPieceRole, { readonly min: number; readonly max: number; readonly avg: number }>
  >;
  readonly elongatedTotal: number;
  readonly elongatedNonAlignedCount: number;
  readonly elongatedNonAlignedRatio: number;
  readonly minCenterRadiusFromOrigin: number;
  readonly minInnerCellRadiusStatic: number;
  readonly layoutMinCellClearance: number;
  readonly pieces: readonly ClusterPieceLayoutAuditEntry[];
}

/**
 * Reserved Layer-5 perturbation state per piece for future F1.4 mouse repulsion & 3-axis torque.
 * Kept strictly at identity/zero during F1.3 so F1.4 can layer cleanly onto live orbital trajectories.
 */
export interface ClusterPerturbationLayer {
  readonly offsetPos: THREE.Vector3;
  readonly offsetQuat: THREE.Quaternion;
  readonly linearVel: THREE.Vector3;
  readonly angularVel: THREE.Vector3;
}

export interface ClusterFormTrack {
  readonly pieceId: string;
  readonly delay: number;
  readonly duration: number;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startEnvBoost: number;
  readonly outwardNormal: THREE.Vector3;
  readonly lateralVec: THREE.Vector3;
  readonly arcLift: number;
  readonly lateralSwirl: number;
}

export interface HollowCubeClusterLayout {
  readonly layoutMode: ClusterLayoutMode;
  readonly slots: readonly ClusterSlotDefinition[];
  readonly orbitAxis: THREE.Vector3;
  readonly maxRadialExtent: number;
  readonly minCenterRadiusFromOrigin: number;
  readonly minInnerCellRadiusStatic: number;
  readonly layoutMinCellClearance: number;
}

export interface ClusterRuntimePlan {
  readonly layout: HollowCubeClusterLayout;
  readonly formTracks: readonly ClusterFormTrack[];
  readonly formTotalDuration: number;
  readonly reducedMotion: boolean;
  readonly startCameraPullback: number;
  readonly startWallRotX: number;
  readonly startWallRotY: number;
  readonly startCamX: number;
  readonly startCamY: number;
  readonly perturbations: readonly ClusterPerturbationLayer[];
  // Live orbital clock state (time-driven, continuous across CLUSTER_FORMING -> CLUSTER_IDLE)
  formElapsed: number;
  orbitAngle: number;
  microTime: number;
}

/** Deterministic FNV-1a hash in [0, 1) keyed by piece ID + salt (zero Math.random). */
function deterministicUnit(id: string, salt: number): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** C2-smooth quintic curve for zero-jerk forming onset & seamless orbital handoff. */
export function quinticEase(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Builds the normalized tilted orbit axis (tilted toward upper-right). */
export function createOrbitAxis(): THREE.Vector3 {
  const tiltRad = THREE.MathUtils.degToRad(CLUSTER_CONFIG.orbitAxisTiltRightDeg);
  const leanZRad = THREE.MathUtils.degToRad(CLUSTER_CONFIG.orbitAxisLeanZDeg);
  return new THREE.Vector3(
    Math.sin(tiltRad),
    Math.cos(tiltRad) * Math.cos(leanZRad),
    Math.sin(leanZRad)
  ).normalize();
}

/**
 * Projects a non-zero 3D vector onto the superellipsoid (rounded cube) shell
 * `|x/R|^p + |y/R|^p + |z/R|^p = 1` with optional radial offset.
 */
function projectToRoundedCubeShell(
  dir: THREE.Vector3,
  halfExtent: number,
  power: number,
  outPos: THREE.Vector3
): THREE.Vector3 {
  const ax = Math.abs(dir.x);
  const ay = Math.abs(dir.y);
  const az = Math.abs(dir.z);
  const lpNorm = Math.pow(
    Math.pow(ax, power) + Math.pow(ay, power) + Math.pow(az, power),
    1 / power
  );
  const scale = lpNorm > 1e-6 ? halfExtent / lpNorm : halfExtent;
  return outPos.set(dir.x * scale, dir.y * scale, dir.z * scale);
}

/** Computes the exact outward unit normal of the superellipsoid at surface point `p`. */
function computeSuperellipsoidNormal(
  p: THREE.Vector3,
  power: number,
  outNormal: THREE.Vector3
): THREE.Vector3 {
  const exp = power - 1;
  const nx = Math.sign(p.x) * Math.pow(Math.max(1e-6, Math.abs(p.x)), exp);
  const ny = Math.sign(p.y) * Math.pow(Math.max(1e-6, Math.abs(p.y)), exp);
  const nz = Math.sign(p.z) * Math.pow(Math.max(1e-6, Math.abs(p.z)), exp);
  outNormal.set(nx, ny, nz);
  if (outNormal.lengthSq() < 1e-8) {
    outNormal.set(0, 0, 1);
  } else {
    outNormal.normalize();
  }
  return outNormal;
}

/** Computes exact local-space 3D centers of every cell inside a piece (matching polyominoGeometry.ts). */
function computePieceLocalCellOffsets(piece: BlueprintPiece): {
  offsets: THREE.Vector3[];
  halfThickness: number;
} {
  let sumX = 0;
  let sumY = 0;
  for (const { row, col } of piece.cells) {
    sumX += col + 0.5;
    sumY += BOARD_SIZE - 1 - row + 0.5;
  }
  const originX = sumX / piece.cells.length;
  const originY = sumY / piece.cells.length;
  const totalDepth = RELIEF_DEPTHS[piece.reliefTier] + BEVEL_THICKNESS * 2;
  const midZ = totalDepth * 0.5;

  const offsets = piece.cells.map(
    ({ row, col }) =>
      new THREE.Vector3(
        (col + 0.5 - originX) * CELL_SIZE,
        (BOARD_SIZE - 1 - row + 0.5 - originY) * CELL_SIZE,
        midZ
      )
  );
  return { offsets, halfThickness: totalDepth * 0.5 };
}

/**
 * Generates N architectural seed directions distributed cleanly across all 6 faces
 * and 12 rounded edges/8 corners of a hollow rounded cube (avoiding regular grids
 * while ensuring unmistakable cubic silhouette from every angle).
 */
function generateRoundedCubeSeeds(count: number): THREE.Vector3[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const seeds: THREE.Vector3[] = [];

  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    // Slight golden-spiral phase offset so faces read balanced horizontally & vertically
    const theta = goldenAngle * i + 0.42;
    const raw = new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius);

    // Pull directions gently toward the 6 cubic face/edge zones to reinforce cubic architecture
    // without creating a rigid grid.
    const ax = Math.abs(raw.x);
    const ay = Math.abs(raw.y);
    const az = Math.abs(raw.z);
    if (ax >= ay && ax >= az) {
      raw.x = Math.sign(raw.x) * (0.72 + 0.28 * ax);
    } else if (ay >= ax && ay >= az) {
      raw.y = Math.sign(raw.y) * (0.72 + 0.28 * ay);
    } else {
      raw.z = Math.sign(raw.z) * (0.72 + 0.28 * az);
    }
    raw.normalize();
    seeds.push(raw);
  }

  return seeds;
}

/**
 * Builds the pure cubic base shell orientation (front face +Z outward along normal,
 * edges aligned to 90° cube-face axes) used as the reference frame for Rev.2
 * `targetQuaternion = baseShellQuaternion × localOrientationOffset`.
 */
function buildBaseCubicOrientation(
  pieceId: string,
  normal: THREE.Vector3,
  outTangentU: THREE.Vector3,
  outTangentV: THREE.Vector3
): THREE.Quaternion {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  const cubeRef =
    ay >= ax && ay >= az ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  outTangentU.crossVectors(cubeRef, normal).normalize();
  outTangentV.crossVectors(normal, outTangentU).normalize();

  const basisMat = new THREE.Matrix4().makeBasis(outTangentU, outTangentV, normal);
  const baseQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);
  const quarterStep = Math.floor(deterministicUnit(pieceId, 211) * 4) * (Math.PI * 0.5);
  const quarterQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    quarterStep
  );
  return baseQuat.multiply(quarterQuat).normalize();
}

/**
 * Builds the Rev.1 cube-aligned shell orientation (90° architectural quantization + subtle ±7° roll & 4–10° cant).
 * Kept bit-for-bit identical for apples-to-apples Rev.1 vs Rev.2 dev comparison.
 */
function buildShellOrientation(
  pieceId: string,
  normal: THREE.Vector3,
  outTangentU: THREE.Vector3,
  outTangentV: THREE.Vector3
): THREE.Quaternion {
  const baseQuat = buildBaseCubicOrientation(pieceId, normal, outTangentU, outTangentV);

  const microRoll = (deterministicUnit(pieceId, 217) - 0.5) * 0.24;
  const rollQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    microRoll
  );

  const cantMag =
    CLUSTER_CONFIG.sculpturalCantMinRad +
    deterministicUnit(pieceId, 223) *
      (CLUSTER_CONFIG.sculpturalCantMaxRad - CLUSTER_CONFIG.sculpturalCantMinRad);
  const cantAz = deterministicUnit(pieceId, 229) * Math.PI * 2;
  const cantAxis = new THREE.Vector3(Math.cos(cantAz), Math.sin(cantAz), 0).normalize();
  const cantQuat = new THREE.Quaternion().setFromAxisAngle(cantAxis, cantMag);

  return baseQuat.multiply(rollQuat).multiply(cantQuat).normalize();
}

function classifyDominantFace(pos: THREE.Vector3): CubeFaceId {
  const ax = Math.abs(pos.x);
  const ay = Math.abs(pos.y);
  const az = Math.abs(pos.z);
  if (ax >= ay && ax >= az) return pos.x >= 0 ? '+X' : '-X';
  if (ay >= ax && ay >= az) return pos.y >= 0 ? '+Y' : '-Y';
  return pos.z >= 0 ? '+Z' : '-Z';
}

function computePieceAspectRatio(piece: BlueprintPiece): number {
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const { row, col } of piece.cells) {
    if (row < minR) minR = row;
    if (row > maxR) maxR = row;
    if (col < minC) minC = col;
    if (col > maxC) maxC = col;
  }
  const h = maxR - minR + 1;
  const w = maxC - minC + 1;
  return Math.max(w, h) / Math.max(1, Math.min(w, h));
}

function deterministicSeededUnit(id: string, salt: number, seed: number): number {
  return deterministicUnit(id, (salt ^ Math.imul(seed, 2654435761)) >>> 0);
}

/**
 * Deterministically assigns each piece to one of 3 visual-role tiers
 * (11 Structural / 11 Floating / 6 Free by default), balanced cleanly across all 6 cube faces
 * while reserving elongated beams for bold diagonal non-alignment.
 */
function assignAsymmetryRoles(
  pieces: readonly BlueprintPiece[],
  faces: readonly CubeFaceId[],
  aspectRatios: readonly number[]
): {
  readonly roles: ClusterPieceRole[];
  readonly elongatedFlags: boolean[];
  readonly elongatedNonAlignedFlags: boolean[];
} {
  const count = pieces.length;
  const cfg = CLUSTER_CONFIG.asymmetry;
  const seed = cfg.layoutSeed;

  const totalConfigured = cfg.structuralCount + cfg.floatingCount + cfg.freeCount;
  const freeTarget = Math.min(
    count,
    totalConfigured === count
      ? cfg.freeCount
      : Math.max(1, Math.round((cfg.freeCount / totalConfigured) * count))
  );
  const structuralTarget = Math.min(
    count - freeTarget,
    totalConfigured === count
      ? cfg.structuralCount
      : Math.max(1, Math.round((cfg.structuralCount / totalConfigured) * count))
  );

  const roles: ClusterPieceRole[] = new Array<ClusterPieceRole>(count).fill('floating');
  const assigned = new Uint8Array(count);
  const elongatedFlags = aspectRatios.map((a) => a >= cfg.elongatedAspectThreshold);

  const faceOrder: readonly CubeFaceId[] = ['+Z', '+X', '+Y', '-Z', '-X', '-Y'];
  const byFace = new Map<CubeFaceId, number[]>();
  for (const f of faceOrder) byFace.set(f, []);
  for (let i = 0; i < count; i++) {
    byFace.get(faces[i])!.push(i);
  }

  // 1. Pick Free pieces (balanced 1 per cube face): favor 1x1 accents, slender bars, and crisp mid-size pieces;
  //    avoid 6-cell mode anchors or 5-cell back monolith so every face retains solid structural framing.
  let freePicked = 0;
  for (let pass = 0; pass < 3 && freePicked < freeTarget; pass++) {
    for (const f of faceOrder) {
      if (freePicked >= freeTarget) break;
      const candidates = byFace.get(f)!.filter((idx) => !assigned[idx]);
      if (candidates.length === 0) continue;
      let bestIdx = -1;
      let bestScore = -Infinity;
      for (const idx of candidates) {
        const piece = pieces[idx];
        const isMode = Boolean(MODE_ENTRY_BY_PIECE_ID[piece.id]);
        if (pass === 0 && (isMode || piece.cells.length >= 5)) continue;
        // Favor 1-2 cell floating satellites, 4x1/1x4/1x3 bars (for dramatic free diagonal break), and sleek glass/ceramic
        const smallBonus = piece.cells.length <= 2 ? 2.4 : piece.cells.length === 3 ? 1.15 : 0.25;
        const barBonus = aspectRatios[idx] >= 3.0 && piece.materialTier !== 'ceramic' ? 2.3 : aspectRatios[idx] >= 2.0 ? 0.9 : 0;
        const materialBonus = piece.materialTier === 'glass' ? 0.65 : piece.materialTier === 'ceramic' ? 0.35 : 0;
        const jitter = deterministicSeededUnit(piece.id, 401, seed) * 0.45;
        const score = smallBonus + barBonus + materialBonus + jitter;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      if (bestIdx !== -1) {
        roles[bestIdx] = 'free';
        assigned[bestIdx] = 1;
        freePicked += 1;
      }
    }
  }

  // 2. Pick Structural anchors (balanced ~2 per cube face): prioritize 6-cell mode anchors & weighty 4-5 cell slabs,
  //    while intentionally leaving slender bars (aspect >= 3.0 like 4x1 P03 & 1x3 P18) available for Floating diagonal cuts!
  let structuralPicked = 0;
  for (let pass = 0; pass < 4 && structuralPicked < structuralTarget; pass++) {
    for (const f of faceOrder) {
      if (structuralPicked >= structuralTarget) break;
      const candidates = byFace.get(f)!.filter((idx) => !assigned[idx]);
      if (candidates.length === 0) continue;
      let bestIdx = -1;
      let bestScore = -Infinity;
      for (const idx of candidates) {
        const piece = pieces[idx];
        const isMode = Boolean(MODE_ENTRY_BY_PIECE_ID[piece.id]);
        if (pass < 2 && aspectRatios[idx] >= 3.0) continue; // Keep slender bars free to break cube edges!
        const modeBonus = isMode ? 4.0 : 0;
        const massScore = piece.cells.length * 0.85;
        const compactBonus = aspectRatios[idx] <= 1.5 ? 0.55 : -0.35;
        const jitter = deterministicSeededUnit(piece.id, 419, seed) * 0.3;
        const score = modeBonus + massScore + compactBonus + jitter;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      if (bestIdx !== -1) {
        roles[bestIdx] = 'structural';
        assigned[bestIdx] = 1;
        structuralPicked += 1;
      }
    }
  }

  // 3. Remaining unassigned pieces are 'floating' (balanced across all 6 faces)
  // 4. Mark elongated pieces for active non-alignment: all Free/Floating elongated pieces break parallelism,
  //    plus promote additional elongated pieces if needed to guarantee >= elongatedNonAlignedMinRatio.
  const elongatedNonAlignedFlags = new Array<boolean>(count).fill(false);
  let elongatedTotal = 0;
  let nonAlignedCount = 0;
  const remainingElongated: number[] = [];

  for (let i = 0; i < count; i++) {
    if (!elongatedFlags[i]) continue;
    elongatedTotal += 1;
    if (roles[i] === 'free' || roles[i] === 'floating') {
      elongatedNonAlignedFlags[i] = true;
      nonAlignedCount += 1;
    } else {
      remainingElongated.push(i);
    }
  }

  const minNeeded = Math.ceil(elongatedTotal * cfg.elongatedNonAlignedMinRatio);
  if (nonAlignedCount < minNeeded && remainingElongated.length > 0) {
    remainingElongated.sort((a, b) => aspectRatios[b] - aspectRatios[a]);
    for (const idx of remainingElongated) {
      if (nonAlignedCount >= minNeeded) break;
      elongatedNonAlignedFlags[idx] = true;
      nonAlignedCount += 1;
    }
  }

  return { roles, elongatedFlags, elongatedNonAlignedFlags };
}

/**
 * Computes a deterministic true-3D `localOrientationOffset` quaternion combining Pitch, Yaw, and Roll
 * whose exact geodesic magnitude equals `angleDeg` (no mechanical per-axis max stacking).
 */
function buildLocalOrientationOffset(
  pieceId: string,
  role: ClusterPieceRole,
  elongatedNonAligned: boolean,
  pieceIndex: number,
  angleTrimDeg: number
): { readonly offsetQuat: THREE.Quaternion; readonly angleDeg: number } {
  const cfg = CLUSTER_CONFIG.asymmetry;
  const seed = cfg.layoutSeed;

  const uAngle = deterministicSeededUnit(pieceId, 431, seed);
  let minDeg: number;
  let maxDeg: number;
  if (role === 'structural') {
    minDeg = cfg.structuralAngleMinDeg;
    maxDeg = cfg.structuralAngleMaxDeg;
  } else if (role === 'floating') {
    minDeg = elongatedNonAligned
      ? THREE.MathUtils.lerp(cfg.floatingAngleMinDeg, cfg.floatingAngleMaxDeg, 0.35)
      : cfg.floatingAngleMinDeg;
    maxDeg = cfg.floatingAngleMaxDeg;
  } else {
    minDeg = elongatedNonAligned
      ? THREE.MathUtils.lerp(cfg.freeAngleMinDeg, cfg.freeAngleMaxDeg, 0.35)
      : cfg.freeAngleMinDeg;
    maxDeg = cfg.freeAngleMaxDeg;
  }

  const rawAngleDeg = THREE.MathUtils.lerp(minDeg, maxDeg, uAngle);
  const angleDeg = Math.max(role === 'structural' ? 6.0 : 14.0, rawAngleDeg - angleTrimDeg);

  // Build normalized 3D local rotation axis (X = local pitch, Y = local yaw, Z = in-plane roll)
  const uAz = deterministicSeededUnit(pieceId, 443, seed);
  const uRoll = deterministicSeededUnit(pieceId, 457, seed);
  const rollSign = ((pieceIndex + (deterministicSeededUnit(pieceId, 463, seed) > 0.5 ? 1 : 0)) % 2 === 0) ? 1 : -1;

  let rollWeight: number;
  if (elongatedNonAligned) {
    // Guarantee bold oblique roll off cube edges + genuine pitch/yaw depth tilt revealing beveled sides
    rollWeight = THREE.MathUtils.lerp(cfg.elongatedMinRollAxisWeight, 0.8, uRoll);
  } else if (role === 'structural') {
    rollWeight = THREE.MathUtils.lerp(0.42, 0.65, uRoll);
  } else {
    rollWeight = THREE.MathUtils.lerp(0.48, 0.74, uRoll);
  }

  const tiltPlaneRadius = Math.sqrt(Math.max(0.05, 1 - rollWeight * rollWeight));
  const pitchYawAz = uAz * Math.PI * 2;
  const localAxis = new THREE.Vector3(
    Math.cos(pitchYawAz) * tiltPlaneRadius,
    Math.sin(pitchYawAz) * tiltPlaneRadius,
    rollSign * rollWeight
  ).normalize();

  const offsetQuat = new THREE.Quaternion().setFromAxisAngle(
    localAxis,
    THREE.MathUtils.degToRad(angleDeg)
  );
  return { offsetQuat, angleDeg };
}

/**
 * Computes the deterministic, collision-relaxed Hollow Rounded Cube layout for ALL N blueprint pieces.
 * Supports both `'rev1'` (original cube-aligned baseline) and `'rev2'` (Controlled Asymmetry default)
 * for apples-to-apples dev comparison at identical camera angles and orbit phases.
 */
export function buildHollowCubeClusterLayout(
  pieces: readonly BlueprintPiece[],
  layoutMode: ClusterLayoutMode = CLUSTER_CONFIG.asymmetry.defaultLayoutMode
): HollowCubeClusterLayout {
  const count = pieces.length;
  const p = CLUSTER_CONFIG.superellipsoidPower;
  const R = CLUSTER_CONFIG.shellHalfExtent;
  const orbitAxis = createOrbitAxis();

  // 1. Precompute exact local cell offsets & mass per piece
  const cellData = pieces.map((piece) => computePieceLocalCellOffsets(piece));
  const masses = pieces.map((piece) => {
    const m = THREE.MathUtils.clamp((piece.cells.length - 1) / 5, 0, 1);
    return 0.72 + m * 0.78;
  });

  // 2. Generate N balanced seed positions on the hollow rounded cube shell
  const seedDirs = generateRoundedCubeSeeds(count);
  const seedPoints = seedDirs.map((dir) =>
    projectToRoundedCubeShell(dir, R, p, new THREE.Vector3())
  );

  // 3. Assign each piece to a seed point:
  //    - Anchor the 3 formal mode pieces (P14, P01, P04) on three well-separated prime shell faces
  //      matching their general upper-right / lower-left / lower-right spatial affinities.
  //    - Spread the 4 ash-ceramic blocks cleanly across distinct octants so light contrast reads from all 360°.
  //    - Assign remaining pieces by proximity to their 10x10 wall direction (minimizing F1.2 -> F1.3 arc crossings).
  const assignedSeedIdx = new Int32Array(count).fill(-1);
  const seedTaken = new Uint8Array(count);

  const pickBestAvailableSeed = (preferredDir: THREE.Vector3, avoidIndices: readonly number[]) => {
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let s = 0; s < count; s++) {
      if (seedTaken[s]) continue;
      const dir = seedDirs[s];
      let score = dir.dot(preferredDir) * 2.2;
      for (const aIdx of avoidIndices) {
        const d = seedPoints[s].distanceTo(seedPoints[aIdx]);
        score += Math.min(d / R, 1.8) * 0.95;
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = s;
      }
    }
    return bestIdx;
  };

  // 3a. Anchor 3 mode pieces on well-separated prominent shell zones matching both F1.2 neighborhood and future F1.5 triangle
  const modeAnchorDirs: Record<string, THREE.Vector3> = {
    P14: new THREE.Vector3(0.42, 0.54, 0.73).normalize(), // upper-right-front
    P01: new THREE.Vector3(-0.68, 0.36, 0.64).normalize(), // front-left (short smooth arc from top-left P01!)
    P04: new THREE.Vector3(0.76, -0.22, 0.61).normalize(), // right-front (short smooth arc from right P04!)
  };
  const modePickedSeeds: number[] = [];
  for (let i = 0; i < count; i++) {
    const pref = modeAnchorDirs[pieces[i].id];
    if (!pref) continue;
    const sIdx = pickBestAvailableSeed(pref, modePickedSeeds);
    assignedSeedIdx[i] = sIdx;
    seedTaken[sIdx] = 1;
    modePickedSeeds.push(sIdx);
  }

  // 3b. Spread ash-ceramic pieces across opposite octants so bright accents balance all faces
  const ceramicPickedSeeds: number[] = [];
  const ceramicOctants = [
    new THREE.Vector3(0.18, 0.85, 0.48).normalize(),
    new THREE.Vector3(-0.78, 0.32, -0.54).normalize(),
    new THREE.Vector3(0.15, -0.84, 0.52).normalize(),
    new THREE.Vector3(0.74, -0.18, -0.65).normalize(),
  ];
  let ceramicCount = 0;
  for (let i = 0; i < count; i++) {
    if (assignedSeedIdx[i] !== -1 || pieces[i].materialTier !== 'ceramic') continue;
    const pref = ceramicOctants[ceramicCount % ceramicOctants.length];
    ceramicCount += 1;
    const sIdx = pickBestAvailableSeed(pref, ceramicPickedSeeds);
    assignedSeedIdx[i] = sIdx;
    seedTaken[sIdx] = 1;
    ceramicPickedSeeds.push(sIdx);
  }

  // 3c. Assign remaining pieces nearest their 10×10 wall directional affinity (larger pieces first)
  const remainingIndices: number[] = [];
  for (let i = 0; i < count; i++) {
    if (assignedSeedIdx[i] === -1) remainingIndices.push(i);
  }
  remainingIndices.sort((a, b) => pieces[b].cells.length - pieces[a].cells.length);

  for (const i of remainingIndices) {
    const piece = pieces[i];
    let avgX = 0;
    let avgY = 0;
    for (const c of piece.cells) {
      avgX += c.col + 0.5 - BOARD_SIZE * 0.5;
      avgY += BOARD_SIZE * 0.5 - (c.row + 0.5);
    }
    avgX /= piece.cells.length;
    avgY /= piece.cells.length;
    const zSign = deterministicUnit(piece.id, 173) > 0.48 ? 1 : -1;
    const zBias = zSign * (0.45 + 0.55 * deterministicUnit(piece.id, 181));
    const pref = new THREE.Vector3(avgX / 5, avgY / 5, zBias).normalize();

    const sIdx = pickBestAvailableSeed(pref, []);
    assignedSeedIdx[i] = sIdx;
    seedTaken[sIdx] = 1;
  }

  // 3d. Deterministic 2-opt pairwise swap refinement among non-mode/non-ceramic pieces to minimize F1.2->F1.3 crossings
  const wallApprox: THREE.Vector3[] = pieces.map((piece) => {
    let ax = 0;
    let ay = 0;
    for (const c of piece.cells) {
      ax += c.col + 0.5 - BOARD_SIZE * 0.5;
      ay += BOARD_SIZE * 0.5 - (c.row + 0.5);
    }
    ax /= piece.cells.length;
    ay /= piece.cells.length;
    return new THREE.Vector3(ax * 1.25, ay * 1.08, (piece.reliefTier - 1) * 0.75);
  });
  for (let pass = 0; pass < 8; pass++) {
    let improved = false;
    for (let a = 0; a < remainingIndices.length; a++) {
      const ia = remainingIndices[a];
      for (let b = a + 1; b < remainingIndices.length; b++) {
        const ib = remainingIndices[b];
        const sa = assignedSeedIdx[ia];
        const sb = assignedSeedIdx[ib];
        const curCost =
          wallApprox[ia].distanceToSquared(seedPoints[sa]) +
          wallApprox[ib].distanceToSquared(seedPoints[sb]);
        const swapCost =
          wallApprox[ia].distanceToSquared(seedPoints[sb]) +
          wallApprox[ib].distanceToSquared(seedPoints[sa]);
        if (swapCost + 0.05 < curCost) {
          assignedSeedIdx[ia] = sb;
          assignedSeedIdx[ib] = sa;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  // 4. Initialize shell positions & orientations
  const positions: THREE.Vector3[] = new Array(count);
  const normals: THREE.Vector3[] = new Array(count);
  const tangentUs: THREE.Vector3[] = new Array(count);
  const tangentVs: THREE.Vector3[] = new Array(count);
  const quats: THREE.Quaternion[] = new Array(count);
  const depthBiases: number[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const piece = pieces[i];
    const depthBias = (deterministicUnit(piece.id, 193) - 0.5) * 2 * CLUSTER_CONFIG.shellDepthJitter;
    depthBiases[i] = depthBias;

    const pos = projectToRoundedCubeShell(
      seedDirs[assignedSeedIdx[i]],
      R + depthBias,
      p,
      new THREE.Vector3()
    );
    const nrm = computeSuperellipsoidNormal(pos, p, new THREE.Vector3());
    const tU = new THREE.Vector3();
    const tV = new THREE.Vector3();
    const q = buildShellOrientation(piece.id, nrm, tU, tV);

    positions[i] = pos;
    normals[i] = nrm;
    tangentUs[i] = tU;
    tangentVs[i] = tV;
    quats[i] = q;
  }

  // 5. Exact 100-cell 3D collision-relaxation solver constrained onto the hollow rounded cube shell!
  const worldCells: THREE.Vector3[][] = pieces.map((piece) =>
    piece.cells.map(() => new THREE.Vector3())
  );
  const forces: THREE.Vector3[] = pieces.map(() => new THREE.Vector3());
  const tmpDiff = new THREE.Vector3();
  const minClear = CLUSTER_CONFIG.minCellCenterClearance;
  const minClearSq = minClear * minClear;

  const updateWorldCells = () => {
    for (let i = 0; i < count; i++) {
      const localOffsets = cellData[i].offsets;
      const outArr = worldCells[i];
      const pi = positions[i];
      const qi = quats[i];
      for (let c = 0; c < localOffsets.length; c++) {
        outArr[c].copy(localOffsets[c]).applyQuaternion(qi).add(pi);
      }
    }
  };

  for (let iter = 0; iter < CLUSTER_CONFIG.layoutRelaxIterations; iter++) {
    updateWorldCells();
    for (let i = 0; i < count; i++) forces[i].set(0, 0, 0);

    // Cell-to-cell exact repulsion across all distinct piece pairs
    for (let i = 0; i < count; i++) {
      const cellsI = worldCells[i];
      for (let j = i + 1; j < count; j++) {
        const cellsJ = worldCells[j];
        let worstOverlap = 0;
        let pushX = 0;
        let pushY = 0;
        let pushZ = 0;

        for (let ci = 0; ci < cellsI.length; ci++) {
          const a = cellsI[ci];
          for (let cj = 0; cj < cellsJ.length; cj++) {
            const b = cellsJ[cj];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dz = b.z - a.z;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < minClearSq) {
              const d = Math.sqrt(Math.max(dSq, 1e-6));
              const ov = minClear - d;
              if (ov > worstOverlap) {
                worstOverlap = ov;
                pushX = dx / d;
                pushY = dy / d;
                pushZ = dz / d;
              }
            }
          }
        }

        if (worstOverlap > 0) {
          const invMi = 1 / masses[i];
          const invMj = 1 / masses[j];
          const invSum = invMi + invMj;
          const step = worstOverlap * 0.48;
          forces[i].x -= pushX * step * (invMi / invSum);
          forces[i].y -= pushY * step * (invMi / invSum);
          forces[i].z -= pushZ * step * (invMi / invSum);
          forces[j].x += pushX * step * (invMj / invSum);
          forces[j].y += pushY * step * (invMj / invSum);
          forces[j].z += pushZ * step * (invMj / invSum);
        }
      }
    }

    // Apply tangential displacement & re-project strictly onto the hollow rounded cube shell
    for (let i = 0; i < count; i++) {
      if (forces[i].lengthSq() > 1e-10) {
        // Project force primarily tangent to shell so pieces glide across faces cleanly
        const n = normals[i];
        const radialDot = forces[i].dot(n);
        tmpDiff.copy(forces[i]).addScaledVector(n, -radialDot * 0.72);
        positions[i].add(tmpDiff);
      }

      // Re-project onto superellipsoid shell preserving hollow interior cavity
      const targetR = R + depthBiases[i];
      projectToRoundedCubeShell(positions[i], targetR, p, positions[i]);
      if (positions[i].length() < CLUSTER_CONFIG.minInnerCavityRadius) {
        positions[i].setLength(CLUSTER_CONFIG.minInnerCavityRadius);
      }

      computeSuperellipsoidNormal(positions[i], p, normals[i]);
      quats[i] = buildShellOrientation(pieces[i].id, normals[i], tangentUs[i], tangentVs[i]);
    }
  }

  // 5b. Stage 2 (F1.3 Rev.2 Controlled Asymmetry):
  //     Relax rigid cube-surface lock by applying 3-tier visual-role grouping (11 Structural / 11 Floating / 6 Free),
  //     true 3D geodesic quaternion offsets (targetQuat = baseShellQuat * localOrientationOffset),
  //     elongated-piece non-alignment, controlled normal/tangential offsets, and exact 100-cell 3D relaxation.
  const faces = positions.map((pos) => classifyDominantFace(pos));
  const aspectRatios = pieces.map((piece) => computePieceAspectRatio(piece));
  const baseShellPositions = positions.map((pos) => pos.clone());
  const baseShellNormals = normals.map((n) => n.clone());
  const baseTangentUs = tangentUs.map((u) => u.clone());
  const baseTangentVs = tangentVs.map((v) => v.clone());

  const { roles, elongatedFlags, elongatedNonAlignedFlags } = assignAsymmetryRoles(
    pieces,
    faces,
    aspectRatios
  );

  const orientationOffsetsDeg = new Array<number>(count).fill(0);
  const angleTrimsDeg = new Float32Array(count);

  if (layoutMode === 'rev1') {
    // Measure Rev.1's actual tiny geodesic deviation from the pure cubic base frame for accurate comparison reporting
    const tmpTU = new THREE.Vector3();
    const tmpTV = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const pureBase = buildBaseCubicOrientation(pieces[i].id, normals[i], tmpTU, tmpTV);
      const dot = Math.min(1, Math.abs(pureBase.dot(quats[i])));
      orientationOffsetsDeg[i] = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
    }
  } else {
    const cfg = CLUSTER_CONFIG.asymmetry;
    const seed = cfg.layoutSeed;
    const desiredPositions: THREE.Vector3[] = new Array(count);
    const pureBaseQuats: THREE.Quaternion[] = new Array(count);

    const recomputePieceRev2Quat = (i: number) => {
      const { offsetQuat, angleDeg } = buildLocalOrientationOffset(
        pieces[i].id,
        roles[i],
        elongatedNonAlignedFlags[i],
        i,
        angleTrimsDeg[i]
      );
      orientationOffsetsDeg[i] = angleDeg;
      quats[i] = pureBaseQuats[i].clone().multiply(offsetQuat).normalize();
    };

    for (let i = 0; i < count; i++) {
      pureBaseQuats[i] = buildBaseCubicOrientation(
        pieces[i].id,
        baseShellNormals[i],
        baseTangentUs[i],
        baseTangentVs[i]
      );
      tangentUs[i].copy(baseTangentUs[i]);
      tangentVs[i].copy(baseTangentVs[i]);
      recomputePieceRev2Quat(i);

      // Controlled normal (+/- 0.15..0.45 cells) & tangential (0.10..0.35 cells) offset scaled by tier
      const role = roles[i];
      const nScale =
        role === 'structural'
          ? cfg.structuralNormalScale
          : role === 'floating'
            ? cfg.floatingNormalScale
            : cfg.freeNormalScale;
      const tScale =
        role === 'structural'
          ? cfg.structuralTangentScale
          : role === 'floating'
            ? cfg.floatingTangentScale
            : cfg.freeTangentScale;

      const uNorm = deterministicSeededUnit(pieces[i].id, 479, seed);
      const uSign = deterministicSeededUnit(pieces[i].id, 487, seed);
      const uTang = deterministicSeededUnit(pieces[i].id, 491, seed);
      const uPhi = deterministicSeededUnit(pieces[i].id, 499, seed);

      // Free pieces slightly favor proud outward poise (65% outward / 35% inward) so silhouette breaks read cleanly
      const outwardProb = role === 'free' ? 0.65 : 0.5;
      const normSign = uSign < outwardProb ? 1 : -1;
      const normMag =
        THREE.MathUtils.lerp(cfg.normalOffsetMinCells, cfg.normalOffsetMaxCells, uNorm) *
        nScale *
        CELL_SIZE;
      const tangMag =
        THREE.MathUtils.lerp(cfg.tangentOffsetMinCells, cfg.tangentOffsetMaxCells, uTang) *
        tScale *
        CELL_SIZE;
      const phi = uPhi * Math.PI * 2;

      const offsetVec = new THREE.Vector3()
        .addScaledVector(baseShellNormals[i], normSign * normMag)
        .addScaledVector(baseTangentUs[i], Math.cos(phi) * tangMag)
        .addScaledVector(baseTangentVs[i], Math.sin(phi) * tangMag);
      offsetVec.clampLength(0, cfg.maxSpatialOffsetCells * CELL_SIZE);

      desiredPositions[i] = baseShellPositions[i].clone().add(offsetVec);
      positions[i].copy(desiredPositions[i]);
    }

    // Stage-2 exact 100-cell 3D collision relaxation preserving tilted Rev.2 quaternions, spatial layering, & hollow core
    const minClearRev2 = cfg.minCellCenterClearanceRev2;
    const minClearRev2Sq = minClearRev2 * minClearRev2;
    const maxRelaxedDrift = cfg.maxRelaxedDriftCells * CELL_SIZE;

    const runRev2PositionRelaxation = (iterations: number) => {
      for (let iter = 0; iter < iterations; iter++) {
        updateWorldCells();
        for (let i = 0; i < count; i++) forces[i].set(0, 0, 0);

        for (let i = 0; i < count; i++) {
          const cellsI = worldCells[i];
          for (let j = i + 1; j < count; j++) {
            const cellsJ = worldCells[j];
            let worstOverlap = 0;
            let cellPushX = 0;
            let cellPushY = 0;
            let cellPushZ = 0;

            for (let ci = 0; ci < cellsI.length; ci++) {
              const a = cellsI[ci];
              for (let cj = 0; cj < cellsJ.length; cj++) {
                const b = cellsJ[cj];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dz = b.z - a.z;
                const dSq = dx * dx + dy * dy + dz * dz;
                if (dSq < minClearRev2Sq) {
                  const d = Math.sqrt(Math.max(dSq, 1e-6));
                  const ov = minClearRev2 - d;
                  if (ov > worstOverlap) {
                    worstOverlap = ov;
                    cellPushX = dx / d;
                    cellPushY = dy / d;
                    cellPushZ = dz / d;
                  }
                }
              }
            }

            if (worstOverlap > 0) {
              // Blend exact closest-cell direction with center-to-center direction to avoid multi-cell wedging
              const cdx = positions[j].x - positions[i].x;
              const cdy = positions[j].y - positions[i].y;
              const cdz = positions[j].z - positions[i].z;
              const cLen = Math.hypot(cdx, cdy, cdz);
              let px = cellPushX;
              let py = cellPushY;
              let pz = cellPushZ;
              if (cLen > 1e-4) {
                px = cellPushX * 0.45 + (cdx / cLen) * 0.55;
                py = cellPushY * 0.45 + (cdy / cLen) * 0.55;
                pz = cellPushZ * 0.45 + (cdz / cLen) * 0.55;
                const pLen = Math.hypot(px, py, pz);
                if (pLen > 1e-5) {
                  px /= pLen;
                  py /= pLen;
                  pz /= pLen;
                }
              }

              const invMi = 1 / masses[i];
              const invMj = 1 / masses[j];
              const invSum = invMi + invMj;
              const step = worstOverlap * 0.44;
              forces[i].x -= px * step * (invMi / invSum);
              forces[i].y -= py * step * (invMi / invSum);
              forces[i].z -= pz * step * (invMi / invSum);
              forces[j].x += px * step * (invMj / invSum);
              forces[j].y += py * step * (invMj / invSum);
              forces[j].z += pz * step * (invMj / invSum);
            }
          }
        }

        for (let i = 0; i < count; i++) {
          positions[i].add(forces[i]);

          // Gentle restoring pull toward the desired Rev.2 layered offset (keeps controlled asymmetry without drifting away)
          tmpDiff.subVectors(desiredPositions[i], positions[i]);
          positions[i].addScaledVector(tmpDiff, 0.045);

          // Keep every piece anchored within the cubic field envelope around its base shell slot
          tmpDiff.subVectors(positions[i], baseShellPositions[i]);
          if (tmpDiff.length() > maxRelaxedDrift) {
            tmpDiff.setLength(maxRelaxedDrift);
            positions[i].copy(baseShellPositions[i]).add(tmpDiff);
          }

          // Protect hollow dark interior cavity (both piece center and innermost tilted cell)
          if (positions[i].length() < cfg.minInnerCavityRadiusRev2) {
            positions[i].setLength(cfg.minInnerCavityRadiusRev2);
          }
          let worstInnerCellR = Infinity;
          const offs = cellData[i].offsets;
          for (let c = 0; c < offs.length; c++) {
            tmpDiff.copy(offs[c]).applyQuaternion(quats[i]).add(positions[i]);
            const cr = tmpDiff.length();
            if (cr < worstInnerCellR) worstInnerCellR = cr;
          }
          if (worstInnerCellR < cfg.minInnerCellRadiusRev2) {
            const pushOut = cfg.minInnerCellRadiusRev2 - worstInnerCellR;
            positions[i].addScaledVector(baseShellNormals[i], pushOut);
          }
        }
      }
    };

    runRev2PositionRelaxation(75);

    // Fallback safety pass: if any tilted pair still sits below 1.38 clearance, gently trim ONLY those
    // pieces' local orientation offset (up to collisionMaxAngleTrimDeg) and re-relax without scaling pieces.
    for (let trimPass = 0; trimPass < 3; trimPass++) {
      updateWorldCells();
      const tightPieces = new Uint8Array(count);
      let anyTight = false;
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          for (const a of worldCells[i]) {
            for (const b of worldCells[j]) {
              if (a.distanceTo(b) < 1.38) {
                tightPieces[i] = 1;
                tightPieces[j] = 1;
                anyTight = true;
              }
            }
          }
        }
      }
      if (!anyTight) break;
      let trimmedAny = false;
      for (let i = 0; i < count; i++) {
        if (tightPieces[i] && angleTrimsDeg[i] < cfg.collisionMaxAngleTrimDeg) {
          angleTrimsDeg[i] = Math.min(cfg.collisionMaxAngleTrimDeg, angleTrimsDeg[i] + 2.0);
          recomputePieceRev2Quat(i);
          trimmedAny = true;
        }
      }
      if (!trimmedAny) break;
      runRev2PositionRelaxation(25);
    }
  }

  // 6. Measure exact final layout diagnostics (hollow core radius, innermost cell, max extent, exact 100-cell clearance)
  updateWorldCells();
  let minCenterRadius = Infinity;
  let minInnerCellRadiusStatic = Infinity;
  let maxRadialExtent = 0;
  let layoutMinCellClearance = Infinity;

  for (let i = 0; i < count; i++) {
    const r = positions[i].length();
    if (r < minCenterRadius) minCenterRadius = r;
    for (const wc of worldCells[i]) {
      const cr = wc.length();
      if (cr < minInnerCellRadiusStatic) minInnerCellRadiusStatic = cr;
      const wr = cr + 0.72;
      if (wr > maxRadialExtent) maxRadialExtent = wr;
    }
    for (let j = i + 1; j < count; j++) {
      for (const a of worldCells[i]) {
        for (const b of worldCells[j]) {
          const d = a.distanceTo(b);
          if (d < layoutMinCellClearance) layoutMinCellClearance = d;
        }
      }
    }
  }

  // 7. Build immutable slot descriptors including Rev.2 audit metadata & independent micro-motion parameters
  const slots: ClusterSlotDefinition[] = pieces.map((piece, i) => {
    const massNorm = THREE.MathUtils.clamp((piece.cells.length - 1) / 5, 0, 1);
    const modeMapping = MODE_ENTRY_BY_PIECE_ID[piece.id];

    // Measure actual achieved normal & tangential spatial offsets relative to the base cubic shell slot
    const actualDelta = new THREE.Vector3().subVectors(positions[i], baseShellPositions[i]);
    const normalOffsetCells =
      layoutMode === 'rev1' ? 0 : actualDelta.dot(baseShellNormals[i]) / CELL_SIZE;
    const tangVec = actualDelta
      .clone()
      .addScaledVector(baseShellNormals[i], -actualDelta.dot(baseShellNormals[i]));
    const tangentOffsetCells = layoutMode === 'rev1' ? 0 : tangVec.length() / CELL_SIZE;

    const driftAmp = THREE.MathUtils.lerp(
      CLUSTER_CONFIG.driftAmpLight,
      CLUSTER_CONFIG.driftAmpHeavy,
      massNorm
    );
    const baseDriftFreq = THREE.MathUtils.lerp(
      CLUSTER_CONFIG.driftFreqLightHz,
      CLUSTER_CONFIG.driftFreqHeavyHz,
      massNorm
    );
    const driftFreqA = baseDriftFreq * (0.86 + deterministicUnit(piece.id, 241) * 0.28) * Math.PI * 2;
    const driftFreqB = baseDriftFreq * (0.64 + deterministicUnit(piece.id, 251) * 0.34) * Math.PI * 2;

    const spinAmp = THREE.MathUtils.lerp(
      CLUSTER_CONFIG.localSpinAmpLightRad,
      CLUSTER_CONFIG.localSpinAmpHeavyRad,
      massNorm
    );
    const baseSpinFreq = THREE.MathUtils.lerp(
      CLUSTER_CONFIG.localSpinFreqLightHz,
      CLUSTER_CONFIG.localSpinFreqHeavyHz,
      massNorm
    );
    const spinFreqA = baseSpinFreq * (0.82 + deterministicUnit(piece.id, 263) * 0.36) * Math.PI * 2;
    const spinFreqB = baseSpinFreq * (0.58 + deterministicUnit(piece.id, 271) * 0.34) * Math.PI * 2;

    // Distinct, non-uniform 3D spin axes per piece (positive & negative directions mixed deterministically)
    const spinAxisA = new THREE.Vector3(
      deterministicUnit(piece.id, 277) * 2 - 1,
      deterministicUnit(piece.id, 281) * 2 - 1,
      deterministicUnit(piece.id, 283) * 2 - 1
    ).normalize();
    const spinAxisB = new THREE.Vector3(
      deterministicUnit(piece.id, 293) * 2 - 1,
      deterministicUnit(piece.id, 307) * 2 - 1,
      deterministicUnit(piece.id, 311) * 2 - 1
    ).normalize();

    return {
      pieceId: piece.id,
      mode: modeMapping?.mode ?? null,
      selectionSlot: modeMapping?.selectionSlot ?? null,
      massNorm,
      role: roles[i],
      face: faces[i],
      aspectRatio: Math.round(aspectRatios[i] * 100) / 100,
      isElongated: elongatedFlags[i],
      elongatedNonAligned: layoutMode === 'rev2' && elongatedNonAlignedFlags[i],
      orientationOffsetDeg: Math.round(orientationOffsetsDeg[i] * 100) / 100,
      normalOffsetCells: Math.round(normalOffsetCells * 1000) / 1000,
      tangentOffsetCells: Math.round(tangentOffsetCells * 1000) / 1000,
      shellPos: positions[i],
      shellNormal: normals[i],
      shellQuat: quats[i],
      tangentU: tangentUs[i],
      tangentV: tangentVs[i],
      localCellOffsets: cellData[i].offsets,
      halfThickness: cellData[i].halfThickness,
      driftPhaseA: deterministicUnit(piece.id, 313) * Math.PI * 2,
      driftPhaseB: deterministicUnit(piece.id, 317) * Math.PI * 2,
      driftPhaseC: deterministicUnit(piece.id, 331) * Math.PI * 2,
      driftFreqA,
      driftFreqB,
      driftAmp,
      spinAxisA,
      spinAxisB,
      spinPhaseA: deterministicUnit(piece.id, 337) * Math.PI * 2,
      spinPhaseB: deterministicUnit(piece.id, 347) * Math.PI * 2,
      spinFreqA,
      spinFreqB,
      spinAmp,
    };
  });

  return {
    layoutMode,
    slots,
    orbitAxis,
    maxRadialExtent,
    minCenterRadiusFromOrigin: minCenterRadius,
    minInnerCellRadiusStatic,
    layoutMinCellClearance,
  };
}

/**
 * Builds a complete human- & machine-readable audit report of the active cluster layout
 * (grouping counts, angle ranges per tier, elongated non-alignment stats, and per-piece offsets).
 */
export function buildClusterLayoutAudit(
  layout: HollowCubeClusterLayout,
  pieces: readonly BlueprintPiece[]
): ClusterLayoutAuditReport {
  const roleCounts: Record<ClusterPieceRole, number> = {
    structural: 0,
    floating: 0,
    free: 0,
  };
  const faceCounts: Record<CubeFaceId, number> = {
    '+X': 0,
    '-X': 0,
    '+Y': 0,
    '-Y': 0,
    '+Z': 0,
    '-Z': 0,
  };
  const roleAngles: Record<ClusterPieceRole, number[]> = {
    structural: [],
    floating: [],
    free: [],
  };

  let elongatedTotal = 0;
  let elongatedNonAlignedCount = 0;

  const pieceEntries: ClusterPieceLayoutAuditEntry[] = layout.slots.map((slot, i) => {
    const piece = pieces[i];
    roleCounts[slot.role] += 1;
    faceCounts[slot.face] += 1;
    roleAngles[slot.role].push(slot.orientationOffsetDeg);
    if (slot.isElongated) elongatedTotal += 1;
    if (slot.elongatedNonAligned) elongatedNonAlignedCount += 1;

    return {
      pieceId: slot.pieceId,
      cellCount: piece.cells.length,
      materialTier: piece.materialTier,
      mode: slot.mode,
      role: slot.role,
      face: slot.face,
      aspectRatio: slot.aspectRatio,
      isElongated: slot.isElongated,
      elongatedNonAligned: slot.elongatedNonAligned,
      orientationOffsetDeg: slot.orientationOffsetDeg,
      normalOffsetCells: slot.normalOffsetCells,
      tangentOffsetCells: slot.tangentOffsetCells,
      shellPos: [
        Math.round(slot.shellPos.x * 100) / 100,
        Math.round(slot.shellPos.y * 100) / 100,
        Math.round(slot.shellPos.z * 100) / 100,
      ],
    };
  });

  const summarizeAngles = (arr: number[]) => {
    if (arr.length === 0) return { min: 0, max: 0, avg: 0 };
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    return {
      min: Math.round(min * 100) / 100,
      max: Math.round(max * 100) / 100,
      avg: Math.round(avg * 100) / 100,
    };
  };

  return {
    layoutMode: layout.layoutMode,
    seed: CLUSTER_CONFIG.asymmetry.layoutSeed,
    totalPieces: layout.slots.length,
    roleCounts,
    faceCounts,
    angleRangeDegByRole: {
      structural: summarizeAngles(roleAngles.structural),
      floating: summarizeAngles(roleAngles.floating),
      free: summarizeAngles(roleAngles.free),
    },
    elongatedTotal,
    elongatedNonAlignedCount,
    elongatedNonAlignedRatio:
      elongatedTotal > 0
        ? Math.round((elongatedNonAlignedCount / elongatedTotal) * 1000) / 1000
        : 0,
    minCenterRadiusFromOrigin: Math.round(layout.minCenterRadiusFromOrigin * 1000) / 1000,
    minInnerCellRadiusStatic: Math.round(layout.minInnerCellRadiusStatic * 1000) / 1000,
    layoutMinCellClearance: Math.round(layout.layoutMinCellClearance * 1000) / 1000,
    pieces: pieceEntries,
  };
}

/**
 * Solves the exact camera Z distance so the rotating Hollow Rounded Cube projects to
 * `CLUSTER_CONFIG.targetViewportHeightRatio` (70%) of viewport height across a full 360° orbit,
 * without scaling down individual pieces and without clipping on any desktop aspect ratio.
 */
export function solveClusterCameraDistance(
  layout: HollowCubeClusterLayout,
  fovDeg: number,
  aspect: number
): number {
  const halfTanY = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const halfTanX = halfTanY * Math.max(0.5, aspect);

  // Collect representative 3D extremal sample points (all 100 cell corners + micro-drift safety pad)
  const samplePoints: THREE.Vector3[] = [];
  const cornerSigns: readonly (readonly [number, number, number])[] = [
    [-0.47, -0.47, -0.32],
    [0.47, -0.47, -0.32],
    [-0.47, 0.47, -0.32],
    [0.47, 0.47, -0.32],
    [-0.47, -0.47, 0.32],
    [0.47, -0.47, 0.32],
    [-0.47, 0.47, 0.32],
    [0.47, 0.47, 0.32],
  ];
  const tmpPt = new THREE.Vector3();

  for (const slot of layout.slots) {
    for (const cell of slot.localCellOffsets) {
      for (const [sx, sy, sz] of cornerSigns) {
        tmpPt.set(cell.x + sx, cell.y + sy, cell.z + sz);
        tmpPt.applyQuaternion(slot.shellQuat).add(slot.shellPos);
        samplePoints.push(tmpPt.clone());
      }
    }
  }

  const orbitQuat = new THREE.Quaternion();
  const rotated = new THREE.Vector3();
  const angleSamples = 36;

  const measureAtCameraZ = (camZ: number) => {
    let sumHeightRatio = 0;
    let peakHeightRatio = 0;
    let peakWidthRatio = 0;

    for (let a = 0; a < angleSamples; a++) {
      const angle = (a / angleSamples) * Math.PI * 2;
      orbitQuat.setFromAxisAngle(layout.orbitAxis, angle);

      let minY = Infinity;
      let maxY = -Infinity;
      let minX = Infinity;
      let maxX = -Infinity;

      for (let k = 0; k < samplePoints.length; k++) {
        rotated.copy(samplePoints[k]).applyQuaternion(orbitQuat);
        const depth = Math.max(1.0, camZ - rotated.z);
        const ndcY = rotated.y / (depth * halfTanY);
        const ndcX = rotated.x / (depth * halfTanX);
        if (ndcY < minY) minY = ndcY;
        if (ndcY > maxY) maxY = ndcY;
        if (ndcX < minX) minX = ndcX;
        if (ndcX > maxX) maxX = ndcX;
      }

      const hRatio = (maxY - minY) * 0.5;
      const wRatio = (maxX - minX) * 0.5;
      sumHeightRatio += hRatio;
      if (hRatio > peakHeightRatio) peakHeightRatio = hRatio;
      if (wRatio > peakWidthRatio) peakWidthRatio = wRatio;
    }

    return {
      avgHeightRatio: sumHeightRatio / angleSamples,
      peakHeightRatio,
      peakWidthRatio,
    };
  };

  // Binary search exact distance hitting 70.0% orbit-average projected height while respecting safe margins
  let lo = layout.maxRadialExtent + 8.0;
  let hi = 95.0;
  for (let iter = 0; iter < 22; iter++) {
    const mid = (lo + hi) * 0.5;
    const m = measureAtCameraZ(mid);
    const tooLarge =
      m.avgHeightRatio > CLUSTER_CONFIG.targetViewportHeightRatio ||
      m.peakHeightRatio > CLUSTER_CONFIG.maxPeakViewportHeightRatio ||
      m.peakWidthRatio > CLUSTER_CONFIG.maxPeakViewportWidthRatio;
    if (tooLarge) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return hi;
}

/**
 * Builds the continuous F1.2 -> F1.3 forming & runtime orbit plan directly from the
 * live runtime positions and quaternions of all N pieces (zero teleport, zero rebuild).
 */
export function buildClusterRuntimePlan(
  layout: HollowCubeClusterLayout,
  inputs: readonly ClusterPieceInput[],
  reducedMotion: boolean,
  startCameraPullback: number,
  startWallRotX: number,
  startWallRotY: number,
  startCamX: number,
  startCamY: number
): ClusterRuntimePlan {
  const count = inputs.length;
  const formTracks: ClusterFormTrack[] = new Array(count);
  const perturbations: ClusterPerturbationLayer[] = new Array(count);
  let formTotalDuration = 0;

  for (let i = 0; i < count; i++) {
    const input = inputs[i];
    const slot = layout.slots[i];

    // Stagger subtly by shell depth & mass so inner/heavier structural ribs establish volume first
    const depthFactor = THREE.MathUtils.clamp((slot.shellPos.z + CLUSTER_CONFIG.shellHalfExtent) / (CLUSTER_CONFIG.shellHalfExtent * 2), 0, 1);
    const hDelay = deterministicUnit(input.piece.id, 353);
    const delay = reducedMotion
      ? depthFactor * 0.04
      : (depthFactor * 0.55 + (1 - slot.massNorm) * 0.25 + hDelay * 0.2) *
        CLUSTER_CONFIG.formDelaySpreadSec;
    const duration = reducedMotion
      ? CLUSTER_CONFIG.reducedMotionFormDurationSec
      : CLUSTER_CONFIG.formDurationSec * (0.86 + slot.massNorm * 0.16);

    if (delay + duration > formTotalDuration) {
      formTotalDuration = delay + duration;
    }

    // Compute an outward-curved arc normal so pieces skirt gracefully around the hollow core
    const midpoint = new THREE.Vector3()
      .addVectors(input.currentPos, slot.shellPos)
      .multiplyScalar(0.5);
    const outwardNormal =
      midpoint.lengthSq() > 0.25 ? midpoint.normalize() : slot.shellNormal.clone();

    const travelVec = new THREE.Vector3().subVectors(slot.shellPos, input.currentPos);
    const lateralVec = new THREE.Vector3().crossVectors(outwardNormal, travelVec);
    if (lateralVec.lengthSq() > 1e-4) {
      lateralVec.normalize();
    } else {
      lateralVec.copy(slot.tangentU);
    }

    const swirlSign = deterministicUnit(input.piece.id, 359) > 0.5 ? 1 : -1;
    const travelDist = travelVec.length();
    const arcLift = reducedMotion
      ? 0.12
      : CLUSTER_CONFIG.formOutwardArcBoost *
        THREE.MathUtils.clamp(travelDist / 6.0, 0.35, 1.15) *
        (1.06 - slot.massNorm * 0.22);
    const lateralSwirl = reducedMotion
      ? 0
      : swirlSign * (0.48 - slot.massNorm * 0.18) * THREE.MathUtils.clamp(travelDist / 5.5, 0.3, 1.0);

    formTracks[i] = {
      pieceId: input.piece.id,
      delay,
      duration,
      startPos: input.currentPos.clone(),
      startQuat: input.currentQuat.clone().normalize(),
      startEnvBoost: input.currentEnvBoost,
      outwardNormal,
      lateralVec,
      arcLift,
      lateralSwirl,
    };

    perturbations[i] = {
      offsetPos: new THREE.Vector3(0, 0, 0),
      offsetQuat: new THREE.Quaternion(),
      linearVel: new THREE.Vector3(0, 0, 0),
      angularVel: new THREE.Vector3(0, 0, 0),
    };
  }

  return {
    layout,
    formTracks,
    formTotalDuration,
    reducedMotion,
    startCameraPullback,
    startWallRotX,
    startWallRotY,
    startCamX,
    startCamY,
    perturbations,
    formElapsed: 0,
    orbitAngle: 0,
    microTime: 0,
  };
}

// Pre-allocated zero-GC scratch objects shared inside evaluation helpers
const _orbitQuat = new THREE.Quaternion();
const _spinQuatA = new THREE.Quaternion();
const _spinQuatB = new THREE.Quaternion();
const _localSpinQuat = new THREE.Quaternion();
const _targetPos = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _ctrl1 = new THREE.Vector3();
const _ctrl2 = new THREE.Vector3();

/**
 * Evaluates a single piece's live 5-layer orbital + independent micro-motion pose
 * (Cluster Global Orbit × [Shell Base + Local Drift + Reserved Perturbation Layer])
 * with zero per-frame heap allocations.
 */
export function evaluateClusterSteadyPiece(
  slot: ClusterSlotDefinition,
  perturbation: ClusterPerturbationLayer,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  microBlend: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): void {
  _orbitQuat.setFromAxisAngle(orbitAxis, orbitAngle);

  // Layer 2: Shell base position
  outPosition.copy(slot.shellPos);

  // Layer 3: Independent per-piece local drift (non-uniform phases & mass-weighted frequencies)
  const effectiveMicro = reducedMotion ? 0 : microBlend;
  if (effectiveMicro > 0.0001) {
    const radialBreath =
      Math.sin(microTime * slot.driftFreqA + slot.driftPhaseA) * slot.driftAmp * 0.65 * effectiveMicro;
    const driftU =
      Math.sin(microTime * slot.driftFreqB + slot.driftPhaseB) * slot.driftAmp * 0.78 * effectiveMicro;
    const driftV =
      Math.cos(microTime * (slot.driftFreqA * 0.73) + slot.driftPhaseC) *
      slot.driftAmp *
      0.72 *
      effectiveMicro;

    outPosition.addScaledVector(slot.shellNormal, radialBreath);
    outPosition.addScaledVector(slot.tangentU, driftU);
    outPosition.addScaledVector(slot.tangentV, driftV);
  }

  // Layer 1: Apply continuous global 25s tilted-axis revolution to base + local micro-drift
  outPosition.applyQuaternion(_orbitQuat);

  // Layer 5 (F1.4 Spatial Disturbance): additive world-space offset layered directly on live orbital track
  outPosition.add(perturbation.offsetPos);

  // Compose base orbital orientation: ClusterOrbit * ShellBase * LocalIndependentSpin
  outQuaternion.copy(_orbitQuat).multiply(slot.shellQuat);

  if (effectiveMicro > 0.0001) {
    const angA = Math.sin(microTime * slot.spinFreqA + slot.spinPhaseA) * slot.spinAmp * effectiveMicro;
    const angB = Math.cos(microTime * slot.spinFreqB + slot.spinPhaseB) * slot.spinAmp * 0.68 * effectiveMicro;
    _spinQuatA.setFromAxisAngle(slot.spinAxisA, angA);
    _spinQuatB.setFromAxisAngle(slot.spinAxisB, angB);
    _localSpinQuat.copy(_spinQuatA).multiply(_spinQuatB);
    outQuaternion.multiply(_localSpinQuat);
  }

  // Layer 5 (F1.4 Spatial Disturbance): premultiply world-space disturbance rotation onto live orientation
  outQuaternion.premultiply(perturbation.offsetQuat).normalize();
}

/**
 * Evaluates a single piece during the continuous F1.2 -> F1.3 forming phase (`CLUSTER_FORMING`).
 * Tracks the live gently awakening rotating shell target so handoff into `CLUSTER_IDLE` is C1-smooth
 * with zero sudden pause or secondary restart.
 */
export function evaluateClusterFormingPiece(
  slot: ClusterSlotDefinition,
  track: ClusterFormTrack,
  perturbation: ClusterPerturbationLayer,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  formElapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): { readonly progress: number; readonly envBoost: number } {
  const rawU = track.duration > 0 ? (formElapsed - track.delay) / track.duration : 1;
  const u = THREE.MathUtils.clamp(rawU, 0, 1);
  const t = quinticEase(u);

  // Smoothly wake individual micro-motion across the final 65% of forming so arrival is alive & seamless
  const microBlend = smoothstep(0.32, 1.0, u);

  evaluateClusterSteadyPiece(
    slot,
    perturbation,
    orbitAxis,
    orbitAngle,
    microTime,
    microBlend,
    reducedMotion,
    _targetPos,
    _targetQuat
  );

  // Cubic Bézier from exact F1.2 live pose -> live rotating shell slot, curving cleanly around the hollow core
  const dx = _targetPos.x - track.startPos.x;
  const dy = _targetPos.y - track.startPos.y;
  const dz = _targetPos.z - track.startPos.z;

  _ctrl1.set(
    track.startPos.x + dx * 0.3 + track.outwardNormal.x * track.arcLift + track.lateralVec.x * track.lateralSwirl,
    track.startPos.y + dy * 0.3 + track.outwardNormal.y * track.arcLift + track.lateralVec.y * track.lateralSwirl,
    track.startPos.z + dz * 0.3 + track.outwardNormal.z * track.arcLift + track.lateralVec.z * track.lateralSwirl
  );
  _ctrl2.set(
    _targetPos.x - dx * 0.22 + track.outwardNormal.x * (track.arcLift * 0.45),
    _targetPos.y - dy * 0.22 + track.outwardNormal.y * (track.arcLift * 0.45),
    _targetPos.z - dz * 0.22 + track.outwardNormal.z * (track.arcLift * 0.45)
  );

  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const b0 = mt2 * mt;
  const b1 = 3 * mt2 * t;
  const b2 = 3 * mt * t2;
  const b3 = t2 * t;

  outPosition.set(
    b0 * track.startPos.x + b1 * _ctrl1.x + b2 * _ctrl2.x + b3 * _targetPos.x,
    b0 * track.startPos.y + b1 * _ctrl1.y + b2 * _ctrl2.y + b3 * _targetPos.y,
    b0 * track.startPos.z + b1 * _ctrl1.z + b2 * _ctrl2.z + b3 * _targetPos.z
  );

  // Shortest-arc quaternion slerp from exact live F1.2 quaternion into live rotating shell orientation
  outQuaternion.copy(track.startQuat).slerp(_targetQuat, t);

  // Gently decay any carried F1.2 bevel highlight boost to neutral studio sheen
  const envBoost = track.startEnvBoost * mt2;

  return { progress: u, envBoost };
}

// ============================================================================
// F1.3 Rev.1 — Unified Per-Piece Overlapping Deconstruct -> Form Choreography
// ============================================================================

export type UnifiedPiecePhase = 'waiting' | 'deconstructing' | 'forming' | 'orbiting';

export interface UnifiedPieceTrack {
  readonly pieceId: string;
  readonly isOrigin: boolean;
  readonly releaseDelay: number;
  readonly releaseDuration: number;
  readonly handoffTime: number;
  readonly formDuration: number;
  readonly arriveTime: number;
  readonly releaseExitSlope: number;
  readonly formWarpPower: number;
  // Segment A: De Casteljau subdivided F1.2 wave-break quadratic Bézier
  readonly relStartPos: THREE.Vector3;
  readonly relControlPos: THREE.Vector3;
  readonly handoffPos: THREE.Vector3;
  readonly relStartRot: THREE.Euler;
  readonly relPeakRot: THREE.Euler;
  readonly handoffRot: THREE.Euler;
  readonly startEnvBoost: number;
  readonly handoffEnvBoost: number;
  // Segment B: Precomputed exact C1 Hermite tangents & Lie-algebra rotation state
  readonly handoffQuat: THREE.Quaternion;
  readonly handoffQuatInv: THREE.Quaternion;
  /** Reference relative quaternion (handoff -> predicted arrival) locking a single continuous SO(3) hemisphere across 180° */
  readonly arriveRelQuat: THREE.Quaternion;
  /** Pre-scaled Hermite position tangent (T_B / p) * v_H -> exact C1 position velocity match at u = 0 */
  readonly hermitePosTangent: THREE.Vector3;
  /** Pre-scaled Lie-algebra angular tangent (T_B / p) * Omega_local -> exact C1 angular velocity match at u = 0 */
  readonly hermiteRotTangent: THREE.Vector3;
  /** Zero-endpoint-derivative mid-flight radial clearance vector avoiding hollow core & crossings */
  readonly outwardBubbleVec: THREE.Vector3;
}

export interface UnifiedClusterTransitionPlan {
  readonly tracks: readonly UnifiedPieceTrack[];
  readonly firstHandoffSec: number;
  readonly lastDeconstructEndSec: number;
  readonly firstArriveSec: number;
  readonly totalDurationSec: number;
  readonly reducedMotion: boolean;
  readonly startWallRotX: number;
  readonly startWallRotY: number;
  readonly startCamX: number;
  readonly startCamY: number;
  elapsed: number;
}

/**
 * Segment A wave-release time curve:
 * - s_A(0) = 0, s_A'(0) = 0 (C1 smooth breakaway from seated monolith)
 * - s_A(1) = 1, s_A'(1) = exitSlope > 0 (carries crisp non-zero wave momentum into Segment B)
 */
export function releaseFlowEase(u: number, exitSlope: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return (3 - exitSlope) * t * t + (exitSlope - 2) * t * t * t;
}

/**
 * Single continuous C2-smooth camera curve from baseCameraZ (25.99) -> clusterCameraZ (38.07).
 * Unimodal velocity hump: crisp opening spatial expansion during wave break, gliding smoothly
 * without plateau or secondary kick-start into exact 70% Hollow Rounded Cube framing.
 */
export function evaluateUnifiedCameraProgress(p: number, reducedMotion: boolean): number {
  const clamped = THREE.MathUtils.clamp(p, 0, 1);
  if (reducedMotion) {
    return smoothstep(0, 1, clamped);
  }
  return quinticEase(Math.pow(clamped, CLUSTER_CONFIG.unifiedCameraCurvePower));
}

function evalQuadEuler(
  a: THREE.Euler,
  b: THREE.Euler,
  c: THREE.Euler,
  t: number,
  out: THREE.Euler
): THREE.Euler {
  const mt = 1 - t;
  const w0 = mt * mt;
  const w1 = 2 * mt * t;
  const w2 = t * t;
  return out.set(
    w0 * a.x + w1 * b.x + w2 * c.x,
    w0 * a.y + w1 * b.y + w2 * c.y,
    w0 * a.z + w1 * b.z + w2 * c.z
  );
}

/** Predicts cumulative orbit angle at time `t` along the smooth orbit awakening ramp. */
function predictOrbitAngleAtTime(t: number, totalDurationSec: number, reducedMotion: boolean): number {
  if (reducedMotion || totalDurationSec <= 0 || t <= 0) return 0;
  const awakenStart = totalDurationSec * CLUSTER_CONFIG.unifiedOrbitAwakenStartRatio;
  const awakenEnd = totalDurationSec * CLUSTER_CONFIG.unifiedOrbitAwakenEndRatio;
  const steps = 24;
  const dt = t / steps;
  let angle = 0;
  for (let k = 0; k < steps; k++) {
    const sampleT = (k + 0.5) * dt;
    const ramp = smoothstep(awakenStart, awakenEnd, sampleT);
    angle += ORBIT_ANGULAR_SPEED * ramp * dt;
  }
  return angle;
}

/**
 * Builds the F1.3 Rev.1 unified overlapping transition plan directly from the real-raycast
 * F1.2 RippleChoreography and the persistent HollowCubeClusterLayout.
 * Eliminates the global sequential barrier so near-click pieces curve seamlessly into the
 * hollow rounded cube while farther pieces are still completing wave deconstruction.
 */
export function buildUnifiedClusterTransitionPlan(
  choreo: RippleChoreography,
  layout: HollowCubeClusterLayout,
  reducedMotion: boolean,
  startWallRotX: number,
  startWallRotY: number,
  startCamX: number,
  startCamY: number
): {
  readonly unifiedPlan: UnifiedClusterTransitionPlan;
  readonly clusterRuntime: ClusterRuntimePlan;
} {
  const count = choreo.plans.length;
  const rawDelays = new Array<number>(count);
  let maxRawDelay = 0;

  // 1. Compute distance-driven ripple release delays preserving center/edge/corner wave readability
  for (let i = 0; i < count; i++) {
    const plan = choreo.plans[i];
    if (reducedMotion) {
      rawDelays[i] = plan.isOrigin ? 0 : plan.distance * 0.008;
    } else {
      const hJitter = (deterministicUnit(plan.pieceId, 37) - 0.5) * 0.028;
      rawDelays[i] = plan.isOrigin
        ? 0
        : Math.max(
            0.036,
            Math.pow(plan.distance, CLUSTER_CONFIG.overlapWaveExponent) *
              CLUSTER_CONFIG.overlapWavePropFactor +
              hJitter
          );
    }
    if (rawDelays[i] > maxRawDelay) maxRawDelay = rawDelays[i];
  }

  // Normalize gently into [minSpread, maxSpread] so center clicks retain unmistakable wave cadence
  // while diagonal corner clicks remain crisp and never drag out the tail.
  let delayScale = 1.0;
  if (!reducedMotion && maxRawDelay > 1e-4) {
    if (maxRawDelay < CLUSTER_CONFIG.overlapWaveMinSpreadSec) {
      delayScale = CLUSTER_CONFIG.overlapWaveMinSpreadSec / maxRawDelay;
    } else if (maxRawDelay > CLUSTER_CONFIG.overlapWaveMaxSpreadSec) {
      delayScale = CLUSTER_CONFIG.overlapWaveMaxSpreadSec / maxRawDelay;
    }
  }

  const releaseDelays = new Array<number>(count);
  const releaseDurations = new Array<number>(count);
  const handoffTimes = new Array<number>(count);
  const formDurations = new Array<number>(count);
  const arriveTimes = new Array<number>(count);

  let maxReleaseDelay = 0;
  for (let i = 0; i < count; i++) {
    releaseDelays[i] = rawDelays[i] * delayScale;
    if (releaseDelays[i] > maxReleaseDelay) maxReleaseDelay = releaseDelays[i];
  }

  let firstHandoffSec = Infinity;
  let lastDeconstructEndSec = 0;
  let firstArriveSec = Infinity;
  let totalDurationSec = 0;

  for (let i = 0; i < count; i++) {
    const plan = choreo.plans[i];
    const slot = layout.slots[i];
    const delayNorm = maxReleaseDelay > 1e-4 ? releaseDelays[i] / maxReleaseDelay : 0;

    let relDur: number;
    let formDur: number;
    if (reducedMotion) {
      relDur = 0.14;
      formDur = Math.max(0.32, CLUSTER_CONFIG.reducedMotionUnifiedDurationSec - releaseDelays[i] - relDur);
    } else {
      const baseRel = THREE.MathUtils.lerp(
        CLUSTER_CONFIG.overlapReleaseDurationLightSec,
        CLUSTER_CONFIG.overlapReleaseDurationHeavySec,
        slot.massNorm
      );
      relDur = plan.isOrigin ? baseRel * CLUSTER_CONFIG.overlapOriginReleaseScale : baseRel;

      const baseForm = THREE.MathUtils.lerp(
        CLUSTER_CONFIG.overlapFormDurationLightSec,
        CLUSTER_CONFIG.overlapFormDurationHeavySec,
        slot.massNorm
      );
      // Far-wave pieces gently catch up so the full sculpture closes cohesively
      formDur = baseForm * (1 - CLUSTER_CONFIG.overlapFarWaveCatchup * delayNorm);
    }

    const handoffTime = releaseDelays[i] + relDur;
    const arriveTime = handoffTime + formDur;

    releaseDurations[i] = relDur;
    handoffTimes[i] = handoffTime;
    formDurations[i] = formDur;
    arriveTimes[i] = arriveTime;

    if (handoffTime < firstHandoffSec) firstHandoffSec = handoffTime;
    if (handoffTime > lastDeconstructEndSec) lastDeconstructEndSec = handoffTime;
    if (arriveTime < firstArriveSec) firstArriveSec = arriveTime;
    if (arriveTime > totalDurationSec) totalDurationSec = arriveTime;
  }

  // 2. Build per-piece exact C1 Segment A + Segment B trajectories
  const r = reducedMotion ? 0.45 : CLUSTER_CONFIG.overlapReleaseArcFraction;
  const exitSlope = reducedMotion ? 0.65 : CLUSTER_CONFIG.overlapReleaseExitSlope;
  const warpPower = reducedMotion ? 1.15 : CLUSTER_CONFIG.overlapFormWarpPower;

  const tracks: UnifiedPieceTrack[] = new Array(count);
  const perturbations: ClusterPerturbationLayer[] = new Array(count);
  const tmpEulerPrev = new THREE.Euler();
  const tmpQuatPrev = new THREE.Quaternion();
  const tmpQuatStep = new THREE.Quaternion();
  const tmpOrbitQuat = new THREE.Quaternion();
  const tmpArrivePos = new THREE.Vector3();
  const tmpMidPos = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const plan = choreo.plans[i];
    const slot = layout.slots[i];
    const relDur = releaseDurations[i];
    const formDur = formDurations[i];

    // De Casteljau subdivision of F1.2 wave-break quadratic Bézier at fraction `r`
    const relStartPos = plan.startPos.clone();
    const relControlPos = new THREE.Vector3().lerpVectors(plan.startPos, plan.controlPos, r);
    const mt = 1 - r;
    const handoffPos = new THREE.Vector3(
      mt * mt * plan.startPos.x + 2 * mt * r * plan.controlPos.x + r * r * plan.endPos.x,
      mt * mt * plan.startPos.y + 2 * mt * r * plan.controlPos.y + r * r * plan.endPos.y,
      mt * mt * plan.startPos.z + 2 * mt * r * plan.controlPos.z + r * r * plan.endPos.z
    );

    // Exact analytical world-space exit velocity v_H = (2 * exitSlope / relDur) * (handoffPos - relControlPos)
    const handoffVel = new THREE.Vector3()
      .subVectors(handoffPos, relControlPos)
      .multiplyScalar((2 * exitSlope) / Math.max(relDur, 1e-4));

    // Pre-scaled Hermite position tangent: (T_B / p) * v_H guarantees exact C1 velocity match at u = 0+
    const hermitePosTangent = handoffVel.clone().multiplyScalar(formDur / warpPower);

    // Subdivided Segment A Euler peel + exact handoff quaternion & local-frame angular velocity
    const relStartRot = plan.startRot.clone();
    const relPeakRot = new THREE.Euler(
      THREE.MathUtils.lerp(plan.startRot.x, plan.peakRot.x, r),
      THREE.MathUtils.lerp(plan.startRot.y, plan.peakRot.y, r),
      THREE.MathUtils.lerp(plan.startRot.z, plan.peakRot.z, r)
    );
    const handoffRot = evalQuadEuler(plan.startRot, plan.peakRot, plan.endRot, r, new THREE.Euler());
    const handoffQuat = new THREE.Quaternion().setFromEuler(handoffRot).normalize();
    const handoffQuatInv = handoffQuat.clone().invert();

    // Exact finite-difference body-frame angular velocity at u = 1- (machine-precision match across handoff)
    const eps = 1e-4;
    const sPrev = releaseFlowEase(1 - eps, exitSlope);
    evalQuadEuler(relStartRot, relPeakRot, handoffRot, sPrev, tmpEulerPrev);
    tmpQuatPrev.setFromEuler(tmpEulerPrev).normalize();
    tmpQuatStep.copy(tmpQuatPrev).invert().multiply(handoffQuat);
    if (tmpQuatStep.w < 0) {
      tmpQuatStep.set(-tmpQuatStep.x, -tmpQuatStep.y, -tmpQuatStep.z, -tmpQuatStep.w);
    }
    const sinHalf = Math.hypot(tmpQuatStep.x, tmpQuatStep.y, tmpQuatStep.z);
    const hermiteRotTangent = new THREE.Vector3(0, 0, 0);
    if (sinHalf > 1e-8) {
      const angStep = 2 * Math.atan2(sinHalf, tmpQuatStep.w);
      const omegaScale = (angStep / (eps * relDur)) * (formDur / warpPower);
      hermiteRotTangent.set(
        (tmpQuatStep.x / sinHalf) * omegaScale,
        (tmpQuatStep.y / sinHalf) * omegaScale,
        (tmpQuatStep.z / sinHalf) * omegaScale
      );
    }

    // Compute zero-endpoint-derivative outward bubble vector so mid-flight arcs skirt cleanly outside
    // the hollow rounded cube center and separate lightly by piece mass (preventing interior crossings)
    const predictedOrbitAngle = predictOrbitAngleAtTime(
      arriveTimes[i],
      totalDurationSec,
      reducedMotion
    );
    tmpOrbitQuat.setFromAxisAngle(layout.orbitAxis, predictedOrbitAngle);
    tmpArrivePos.copy(slot.shellPos).applyQuaternion(tmpOrbitQuat);

    // Lock one continuous shortest-arc hemisphere for SO(3) interpolation so back-face (~180°) pieces
    // never suffer a +/-pi branch-cut flip while the live shell rotates during flight
    const predictedArriveQuat = tmpOrbitQuat.clone().multiply(slot.shellQuat).normalize();
    const arriveRelQuat = handoffQuatInv.clone().multiply(predictedArriveQuat).normalize();
    if (arriveRelQuat.w < 0) {
      arriveRelQuat.set(-arriveRelQuat.x, -arriveRelQuat.y, -arriveRelQuat.z, -arriveRelQuat.w);
    }

    // Evaluate the raw Hermite curve at multiple interior samples so the arc skirts cleanly
    // outside the hollow interior cavity everywhere along Segment B (not just s = 0.5)
    const minMidR = reducedMotion ? 3.8 : CLUSTER_CONFIG.overlapMinMidFlightRadius;
    let worstDeficit = 0;
    const worstDir = slot.shellNormal.clone().applyQuaternion(tmpOrbitQuat).normalize();
    const interiorSamples = [0.28, 0.4, 0.5, 0.6, 0.72];
    for (const ss of interiorSamples) {
      const ss2 = ss * ss;
      const ss3 = ss2 * ss;
      const mss = 1 - ss;
      const hh00 = 2 * ss3 - 3 * ss2 + 1;
      const hh10 = ss3 - 2 * ss2 + ss;
      const hh01 = -2 * ss3 + 3 * ss2;
      const bb = Math.max(0.25, 16 * ss2 * mss * mss);
      tmpMidPos.set(
        hh00 * handoffPos.x + hh10 * hermitePosTangent.x + hh01 * tmpArrivePos.x,
        hh00 * handoffPos.y + hh10 * hermitePosTangent.y + hh01 * tmpArrivePos.y,
        hh00 * handoffPos.z + hh10 * hermitePosTangent.z + hh01 * tmpArrivePos.z
      );
      const rSample = tmpMidPos.length();
      const neededPush = (minMidR - rSample) / bb;
      if (neededPush > worstDeficit) {
        worstDeficit = neededPush;
        if (rSample > 0.35) {
          worstDir.copy(tmpMidPos).multiplyScalar(1 / rSample);
        }
      }
    }
    const massLayerLift = reducedMotion ? 0.08 : 0.24 + (1 - slot.massNorm) * 0.42;
    const outwardBubbleVec = worstDir.multiplyScalar(Math.min(2.6, worstDeficit + massLayerLift));

    // Bevel reflection sheen carried smoothly across the handoff seam (exact match with Segment A u = 1)
    const handoffEnvBoost = reducedMotion
      ? 0
      : Math.min(1, Math.sin(0.82 * Math.PI) * (plan.isOrigin ? 0.44 : 0.26));

    tracks[i] = {
      pieceId: plan.pieceId,
      isOrigin: plan.isOrigin,
      releaseDelay: releaseDelays[i],
      releaseDuration: relDur,
      handoffTime: handoffTimes[i],
      formDuration: formDur,
      arriveTime: arriveTimes[i],
      releaseExitSlope: exitSlope,
      formWarpPower: warpPower,
      relStartPos,
      relControlPos,
      handoffPos,
      relStartRot,
      relPeakRot,
      handoffRot,
      startEnvBoost: plan.startEnvBoost,
      handoffEnvBoost,
      handoffQuat,
      handoffQuatInv,
      arriveRelQuat,
      hermitePosTangent,
      hermiteRotTangent,
      outwardBubbleVec,
    };

    perturbations[i] = {
      offsetPos: new THREE.Vector3(0, 0, 0),
      offsetQuat: new THREE.Quaternion(),
      linearVel: new THREE.Vector3(0, 0, 0),
      angularVel: new THREE.Vector3(0, 0, 0),
    };
  }

  // 3. Deterministic one-shot mid-flight trajectory separation pass on `outwardBubbleVec`:
  //    Adjusting ONLY `outwardBubbleVec` (multiplied by 16*s^2*(1-s)^2) preserves 100% exact
  //    6-DOF C1 continuity at BOTH handoffTime and arriveTime while preventing mid-air clipping!
  if (!reducedMotion) {
    const sampleCount = 16;
    const sampleTimes: number[] = new Array(sampleCount);
    const sampleOrbitAngles: number[] = new Array(sampleCount);
    for (let k = 0; k < sampleCount; k++) {
      const frac = (k + 0.5) / sampleCount;
      const st = firstHandoffSec + frac * Math.max(0.1, totalDurationSec - firstHandoffSec);
      sampleTimes[k] = st;
      sampleOrbitAngles[k] = predictOrbitAngleAtTime(st, totalDurationSec, false);
    }

    const minFlightClear = CLUSTER_CONFIG.overlapMinMidFlightCellClearance;
    const minFlightClearSq = minFlightClear * minFlightClear;
    const evalPos = new Array<THREE.Vector3>(count);
    const evalQuat = new Array<THREE.Quaternion>(count);
    const evalPhase = new Array<UnifiedPiecePhase>(count);
    const evalBubbleWeight = new Float32Array(count);
    const evalCells: THREE.Vector3[][] = layout.slots.map((s) =>
      s.localCellOffsets.map(() => new THREE.Vector3())
    );
    const pieceBroadRadii = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let maxCellR = 0;
      for (const off of layout.slots[i].localCellOffsets) {
        const r = off.length();
        if (r > maxCellR) maxCellR = r;
      }
      pieceBroadRadii[i] = maxCellR;
    }
    const bubbleDeltas = new Array<THREE.Vector3>(count);
    for (let i = 0; i < count; i++) {
      evalPos[i] = new THREE.Vector3();
      evalQuat[i] = new THREE.Quaternion();
      bubbleDeltas[i] = new THREE.Vector3();
    }
    const pairWorstOv = new Float32Array(count * count);
    const pairPushX = new Float32Array(count * count);
    const pairPushY = new Float32Array(count * count);
    const pairPushZ = new Float32Array(count * count);
    const pairWeightI = new Float32Array(count * count);
    const pairWeightJ = new Float32Array(count * count);

    for (let iter = 0; iter < 24; iter++) {
      for (let i = 0; i < count; i++) bubbleDeltas[i].set(0, 0, 0);
      pairWorstOv.fill(0);
      let anyOverlap = false;

      for (let k = 0; k < sampleCount; k++) {
        const st = sampleTimes[k];
        const ang = sampleOrbitAngles[k];

        for (let i = 0; i < count; i++) {
          const track = tracks[i];
          const res = evaluateUnifiedTransitionPiece(
            layout.slots[i],
            track,
            perturbations[i],
            layout.orbitAxis,
            ang,
            st,
            st,
            false,
            evalPos[i],
            evalQuat[i]
          );
          evalPhase[i] = res.phase;
          if (res.phase === 'forming') {
            const u = (st - track.handoffTime) / Math.max(track.formDuration, 1e-4);
            const s = 1 - Math.pow(1 - u, track.formWarpPower);
            const ms = 1 - s;
            evalBubbleWeight[i] = 16 * s * s * ms * ms;
          } else {
            evalBubbleWeight[i] = 0;
          }

          if (res.phase === 'forming' || res.phase === 'orbiting') {
            const offs = layout.slots[i].localCellOffsets;
            for (let c = 0; c < offs.length; c++) {
              evalCells[i][c].copy(offs[c]).applyQuaternion(evalQuat[i]).add(evalPos[i]);
            }
          }
        }

        for (let i = 0; i < count; i++) {
          if (evalPhase[i] !== 'forming' && evalPhase[i] !== 'orbiting') continue;
          const wi = evalBubbleWeight[i];
          const radI = pieceBroadRadii[i];
          const piX = evalPos[i].x;
          const piY = evalPos[i].y;
          const piZ = evalPos[i].z;
          for (let j = i + 1; j < count; j++) {
            if (evalPhase[j] !== 'forming' && evalPhase[j] !== 'orbiting') continue;
            const wj = evalBubbleWeight[j];
            if (wi < 0.02 && wj < 0.02) continue;

            // Broad-phase bounding-sphere early reject (exact, ~10x speedup)
            const broadLimit = radI + pieceBroadRadii[j] + minFlightClear;
            const bdx = evalPos[j].x - piX;
            const bdy = evalPos[j].y - piY;
            const bdz = evalPos[j].z - piZ;
            if (bdx * bdx + bdy * bdy + bdz * bdz >= broadLimit * broadLimit) continue;

            let worstOv = 0;
            const cellsI = evalCells[i];
            const cellsJ = evalCells[j];
            for (let ci = 0; ci < cellsI.length; ci++) {
              const a = cellsI[ci];
              for (let cj = 0; cj < cellsJ.length; cj++) {
                const b = cellsJ[cj];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dz = b.z - a.z;
                const dSq = dx * dx + dy * dy + dz * dz;
                if (dSq < minFlightClearSq) {
                  const d = Math.sqrt(Math.max(dSq, 1e-6));
                  const ov = minFlightClear - d;
                  if (ov > worstOv) {
                    worstOv = ov;
                  }
                }
              }
            }

            const idx = i * count + j;
            if (worstOv > pairWorstOv[idx]) {
              // Push along rigid-body center-to-center vector (fallback to shell destination separation)
              // so multi-cell polyominoes never invert repulsion direction when grazing!
              let cdx = evalPos[j].x - evalPos[i].x;
              let cdy = evalPos[j].y - evalPos[i].y;
              let cdz = evalPos[j].z - evalPos[i].z;
              let cLen = Math.hypot(cdx, cdy, cdz);
              if (cLen < 0.25) {
                cdx = layout.slots[j].shellPos.x - layout.slots[i].shellPos.x;
                cdy = layout.slots[j].shellPos.y - layout.slots[i].shellPos.y;
                cdz = layout.slots[j].shellPos.z - layout.slots[i].shellPos.z;
                cLen = Math.hypot(cdx, cdy, cdz);
              }
              const invC = cLen > 1e-5 ? 1 / cLen : 1;
              pairWorstOv[idx] = worstOv;
              pairPushX[idx] = cdx * invC;
              pairPushY[idx] = cdy * invC;
              pairPushZ[idx] = cdz * invC;
              pairWeightI[idx] = wi;
              pairWeightJ[idx] = wj;
            }
          }
        }

        // Gentle additive hollow-core guard so no piece ducks inside the dark central cavity mid-flight
        for (let i = 0; i < count; i++) {
          if (evalPhase[i] !== 'forming') continue;
          const wi = evalBubbleWeight[i];
          if (wi < 0.25) continue;
          const r = evalPos[i].length();
          if (r < 3.35 && r > 0.1) {
            const push = ((3.35 - r) * 0.14) / Math.max(0.28, wi);
            bubbleDeltas[i].addScaledVector(evalPos[i], push / r);
            anyOverlap = true;
          }
        }
      }

      // Apply each colliding pair ONCE using its worst instant (prevents multi-sample oscillation!)
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const idx = i * count + j;
          const ov = pairWorstOv[idx];
          if (ov <= 0) continue;
          anyOverlap = true;
          const wi = pairWeightI[idx];
          const wj = pairWeightJ[idx];
          const sumW = wi + wj + 1e-5;
          const shareI = wi / sumW;
          const shareJ = wj / sumW;
          const gain = ov * 0.45;
          const px = pairPushX[idx];
          const py = pairPushY[idx];
          const pz = pairPushZ[idx];
          if (wi >= 0.02) {
            const scaleI = (gain * shareI) / Math.max(0.2, wi);
            bubbleDeltas[i].x -= px * scaleI;
            bubbleDeltas[i].y -= py * scaleI;
            bubbleDeltas[i].z -= pz * scaleI;
          }
          if (wj >= 0.02) {
            const scaleJ = (gain * shareJ) / Math.max(0.2, wj);
            bubbleDeltas[j].x += px * scaleJ;
            bubbleDeltas[j].y += py * scaleJ;
            bubbleDeltas[j].z += pz * scaleJ;
          }
        }
      }

      if (!anyOverlap) break;
      for (let i = 0; i < count; i++) {
        if (bubbleDeltas[i].lengthSq() > 1e-8) {
          bubbleDeltas[i].clampLength(0, 0.55);
          tracks[i].outwardBubbleVec.add(bubbleDeltas[i]);
          tracks[i].outwardBubbleVec.clampLength(0, 3.8);
        }
      }
    }
  }

  const unifiedPlan: UnifiedClusterTransitionPlan = {
    tracks,
    firstHandoffSec,
    lastDeconstructEndSec,
    firstArriveSec,
    totalDurationSec,
    reducedMotion,
    startWallRotX,
    startWallRotY,
    startCamX,
    startCamY,
    elapsed: 0,
  };

  // Pre-seed the live ClusterRuntimePlan so early-arriving pieces and CLUSTER_IDLE share one orbit clock
  const clusterRuntime: ClusterRuntimePlan = {
    layout,
    formTracks: [],
    formTotalDuration: totalDurationSec - firstHandoffSec,
    reducedMotion,
    startCameraPullback: 0,
    startWallRotX,
    startWallRotY,
    startCamX,
    startCamY,
    perturbations,
    formElapsed: 0,
    orbitAngle: 0,
    microTime: 0,
  };

  return { unifiedPlan, clusterRuntime };
}

// Additional pre-allocated scratch objects for zero-GC unified C1 evaluation
const _uEuler = new THREE.Euler();
const _qRel = new THREE.Quaternion();
const _expQuat = new THREE.Quaternion();
const _rotVecRel = new THREE.Vector3();
const _rotVecOut = new THREE.Vector3();
const _rotAxis = new THREE.Vector3();

/**
 * Unified single-controller evaluator for F1.3 Rev.1 overlapping transition.
 * Guarantees exact 6-DOF C1 continuity (position, velocity, quaternion, angular velocity) across
 * both Segment A -> Segment B (handoffTime) and Segment B -> Segment C (arriveTime) with zero GC.
 */
export function evaluateUnifiedTransitionPiece(
  slot: ClusterSlotDefinition,
  track: UnifiedPieceTrack,
  perturbation: ClusterPerturbationLayer,
  orbitAxis: THREE.Vector3,
  orbitAngle: number,
  microTime: number,
  elapsed: number,
  reducedMotion: boolean,
  outPosition: THREE.Vector3,
  outQuaternion: THREE.Quaternion
): { readonly phase: UnifiedPiecePhase; readonly envBoost: number } {
  // Phase 0: Seated in 10×10 monolith waiting for ripple wavefront
  if (elapsed <= track.releaseDelay) {
    outPosition.copy(track.relStartPos);
    outQuaternion.setFromEuler(track.relStartRot);
    return { phase: 'waiting', envBoost: track.startEnvBoost };
  }

  // Phase 1 (Segment A): Crisp rigid wave-break along subdivided F1.2 arc with non-zero exit momentum
  if (elapsed < track.handoffTime) {
    const u = (elapsed - track.releaseDelay) / Math.max(track.releaseDuration, 1e-4);
    const s = releaseFlowEase(u, track.releaseExitSlope);
    const ms = 1 - s;
    const w0 = ms * ms;
    const w1 = 2 * ms * s;
    const w2 = s * s;

    outPosition.set(
      w0 * track.relStartPos.x + w1 * track.relControlPos.x + w2 * track.handoffPos.x,
      w0 * track.relStartPos.y + w1 * track.relControlPos.y + w2 * track.handoffPos.y,
      w0 * track.relStartPos.z + w1 * track.relControlPos.z + w2 * track.handoffPos.z
    );

    evalQuadEuler(track.relStartRot, track.relPeakRot, track.handoffRot, s, _uEuler);
    outQuaternion.setFromEuler(_uEuler).normalize();

    const releaseCarry = track.startEnvBoost * ms * ms;
    const waveCrest = reducedMotion
      ? 0
      : Math.sin(u * 0.82 * Math.PI) * (track.isOrigin ? 0.44 : 0.26);
    return { phase: 'deconstructing', envBoost: Math.min(1, releaseCarry + waveCrest) };
  }

  // Phase 3 (Segment C): Already docked on hollow rounded cube -> seamlessly participates in live orbit & micro-motion
  if (elapsed >= track.arriveTime) {
    evaluateClusterSteadyPiece(
      slot,
      perturbation,
      orbitAxis,
      orbitAngle,
      microTime,
      1.0,
      reducedMotion,
      outPosition,
      outQuaternion
    );
    return { phase: 'orbiting', envBoost: 0 };
  }

  // Phase 2 (Segment B): Exact 6-DOF C1 Cubic Hermite / Lie-algebra SO(3) flight onto live moving shell slot
  const u = (elapsed - track.handoffTime) / Math.max(track.formDuration, 1e-4);
  const s = 1 - Math.pow(1 - u, track.formWarpPower);
  const s2 = s * s;
  const s3 = s2 * s;
  const ms = 1 - s;

  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const bubble = 16 * s2 * ms * ms;

  const microBlend = smoothstep(0.42, 1.0, u);
  evaluateClusterSteadyPiece(
    slot,
    perturbation,
    orbitAxis,
    orbitAngle,
    microTime,
    microBlend,
    reducedMotion,
    _targetPos,
    _targetQuat
  );

  outPosition.set(
    h00 * track.handoffPos.x +
      h10 * track.hermitePosTangent.x +
      h01 * _targetPos.x +
      bubble * track.outwardBubbleVec.x,
    h00 * track.handoffPos.y +
      h10 * track.hermitePosTangent.y +
      h01 * _targetPos.y +
      bubble * track.outwardBubbleVec.y,
    h00 * track.handoffPos.z +
      h10 * track.hermitePosTangent.z +
      h01 * _targetPos.z +
      bubble * track.outwardBubbleVec.z
  );

  // Branch-cut-free SO(3) geodesic aligned to pre-locked arrival hemisphere (zero 180° flip during live orbit!)
  _qRel.copy(track.handoffQuatInv).multiply(_targetQuat);
  if (_qRel.dot(track.arriveRelQuat) < 0) {
    _qRel.set(-_qRel.x, -_qRel.y, -_qRel.z, -_qRel.w);
  }
  const sinHalf = Math.hypot(_qRel.x, _qRel.y, _qRel.z);
  if (sinHalf > 1e-7) {
    const ang = 2 * Math.atan2(sinHalf, _qRel.w);
    const invSin = ang / sinHalf;
    _rotVecRel.set(_qRel.x * invSin, _qRel.y * invSin, _qRel.z * invSin);
  } else {
    _rotVecRel.set(0, 0, 0);
  }

  _rotVecOut.set(
    h10 * track.hermiteRotTangent.x + h01 * _rotVecRel.x,
    h10 * track.hermiteRotTangent.y + h01 * _rotVecRel.y,
    h10 * track.hermiteRotTangent.z + h01 * _rotVecRel.z
  );
  const theta = _rotVecOut.length();
  if (theta > 1e-7) {
    _rotAxis.copy(_rotVecOut).multiplyScalar(1 / theta);
    _expQuat.setFromAxisAngle(_rotAxis, theta);
    outQuaternion.copy(track.handoffQuat).multiply(_expQuat).normalize();
  } else {
    outQuaternion.copy(track.handoffQuat);
  }

  const envBoost = track.handoffEnvBoost * ms * ms;
  return { phase: 'forming', envBoost };
}
