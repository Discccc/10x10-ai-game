import * as THREE from 'three';
import { CELL_SIZE, DESIRED_SEAM_GAP } from './polyominoGeometry';
import {
  evaluateClusterSteadyPiece,
  type ClusterPerturbationLayer,
  type ClusterRuntimePlan,
  type ClusterSlotDefinition,
  type HollowCubeClusterLayout,
} from './floatingCluster';
import { smoothstep } from './rippleDeconstruction';

/**
 * Exact half-width/half-height of an extruded unit cell in piece-local space
 * (matching `polyominoGeometry.ts`: outer cell width = CELL_SIZE - DESIRED_SEAM_GAP = 0.942).
 */
export const CELL_OBB_HALF_XY = (CELL_SIZE - DESIRED_SEAM_GAP) * 0.5;

/**
 * Centralized F1.4 Spatial Disturbance configuration.
 *
 * Strictly separates:
 * - CONFIRMED formal design parameters (locked by project lead; must not be altered silently):
 *   - `radiusCssPx = 50`
 *   - `translationStrength = 1.5`
 *   - `rotationTorqueStrength = 2.5`
 * - TENTATIVE engineering calibration parameters (tuned for Three.js zero-G feel & OBB safety;
 *   exposed via dev control API for iterative calibration and explicitly marked tentative in reports).
 */
export interface DisturbanceConfig {
  // === CONFIRMED formal parameters ===
  /** Screen-space influence radius from real projected piece cell silhouette (CSS px) */
  readonly radiusCssPx: number;
  /** Visual intensity multiplier for spatial repulsion translation */
  readonly translationStrength: number;
  /** Visual intensity multiplier for 3-axis rotational torque */
  readonly rotationTorqueStrength: number;

  // === TENTATIVE engineering calibration parameters ===
  /** Base continuous repulsion acceleration at proximity weight = 1 (world units / s^2) */
  readonly baseRepelAccel: number;
  /** Base cursor-sweep momentum coupling acceleration per world-unit/s pointer speed */
  readonly baseSweepAccel: number;
  /** Base 3-axis rotational angular acceleration scale (rad / s^2 per unit torque) */
  readonly baseTorqueAccel: number;
  /** Downward world -Y bias mixed into static repulsion for layered downward spatial parting */
  readonly downwardPushRatio: number;
  /** Extra coupling multiplier when cursor sweeps downward (camera-down / world -Y) */
  readonly downwardSweepBoost: number;
  /** Depth recession (-Z away from camera) bias in static repulsion */
  readonly depthPushRatio: number;
  /** Front-face Z lever arm (world units) turning tangential cursor sweeps into natural 3D pitch/yaw */
  readonly frontFaceLeverZ: number;
  /** Radial softening core (CSS px) preventing direction flip when cursor crosses exact cell center */
  readonly radialSoftCorePx: number;
  /** Soft saturation ceiling for effective cursor speed (world units / s) */
  readonly cursorSpeedSatWorld: number;

  // === TENTATIVE inertia, damping & live-orbit recovery parameters ===
  /** Linear recovery spring stiffness returning offsetPos -> 0 on live orbiting track (s^-2) */
  readonly linearStiffness: number;
  /** Linear viscous damping coefficient (near-critically damped, zero bounce, s^-1) */
  readonly linearDamping: number;
  /** Angular recovery spring stiffness returning rotVec -> 0 on live orbiting orientation (s^-2) */
  readonly angularStiffness: number;
  /** Angular viscous damping coefficient (smooth zero-G rotational settling, s^-1) */
  readonly angularDamping: number;
  /** Hard maximum linear disturbance displacement from live orbital track (world units) */
  readonly maxLinearOffset: number;
  /** Hard maximum rotational disturbance angle from live orbital orientation (degrees) */
  readonly maxAngularOffsetDeg: number;
  /** Maximum instantaneous linear velocity magnitude (world units / s) */
  readonly maxLinearSpeed: number;
  /** Maximum instantaneous angular velocity magnitude (rad / s) */
  readonly maxAngularSpeedRad: number;
  /** Maximum passive recovery speed when pointer is not driving the piece (world units / s) */
  readonly maxRecoverySpeed: number;
  /** Physics integration sub-steps per rendered frame (frame-rate independent stability) */
  readonly subSteps: number;

  // === TENTATIVE depth & occlusion gating parameters ===
  /** Extended CSS px neighborhood radius for smooth continuous front-layer reference depth */
  readonly depthRefRadiusCssPx: number;
  /** Soft-max temperature beta weighting nearer pieces in front-layer reference depth */
  readonly depthRefSoftmaxBeta: number;
  /** Relative depth behind front layer where occlusion attenuation begins (world units) */
  readonly depthGateStartZ: number;
  /** Relative depth behind front layer where occluded rear pieces attenuate to 0 (world units) */
  readonly depthGateCutoffZ: number;
  /** Minimum hemisphere factor for unobstructed deep rear-side pieces */
  readonly rearHemisphereFloor: number;

  // === TENTATIVE geometric safety parameters ===
  /** Target minimum exact 3D OBB surface-to-surface clearance enforced by runtime guard (world units) */
  readonly obbSafetyMargin: number;
  /** Protected minimum piece-center radius around hollow dark interior (world units) */
  readonly minInnerCavityRadius: number;
  /** Protected minimum real-cell center radius around hollow dark interior (world units) */
  readonly minInnerCellRadius: number;
  /** Number of lightweight pairwise OBB separation passes per frame (active pairs only) */
  readonly safetyResolveIterations: number;
}

export type DisturbanceConfigPatch = Partial<DisturbanceConfig>;

export const DEFAULT_DISTURBANCE_CONFIG: DisturbanceConfig = Object.freeze({
  // Confirmed formal design parameters
  radiusCssPx: 50,
  translationStrength: 1.5,
  rotationTorqueStrength: 2.5,

  // Tentative force & torque base calibration
  baseRepelAccel: 9.2,
  baseSweepAccel: 1.75,
  baseTorqueAccel: 6.4,
  downwardPushRatio: 0.36,
  downwardSweepBoost: 1.52,
  depthPushRatio: 0.44,
  frontFaceLeverZ: 0.46,
  radialSoftCorePx: 14,
  cursorSpeedSatWorld: 24,

  // Tentative inertia & near-critically-damped recovery (zero bounce, ~1.2–1.5s smooth settle)
  linearStiffness: 12.2,
  linearDamping: 6.8, // zeta ~= 0.97 -> smooth zero-G settle with <0.01% overshoot
  angularStiffness: 9.2,
  angularDamping: 5.6, // zeta ~= 0.92 -> gentle lingering rotational inertia, zero wobble
  maxLinearOffset: 0.9,
  maxAngularOffsetDeg: 30,
  maxLinearSpeed: 7.2,
  maxAngularSpeedRad: 5.8,
  maxRecoverySpeed: 3.6,
  subSteps: 4,

  // Tentative continuous depth & occlusion gate
  depthRefRadiusCssPx: 78,
  depthRefSoftmaxBeta: 0.85,
  depthGateStartZ: 1.55,
  depthGateCutoffZ: 5.1,
  rearHemisphereFloor: 0.22,

  // Tentative geometric safety guard
  obbSafetyMargin: 0.055,
  minInnerCavityRadius: 3.55,
  minInnerCellRadius: 3.05,
  safetyResolveIterations: 4,
});

export interface PieceDisturbanceMetrics {
  readonly pieceId: string;
  readonly proximityWeight: number;
  readonly depthWeight: number;
  readonly totalWeight: number;
  readonly surfaceDistCssPx: number;
  readonly linearOffset: number;
  readonly angularOffsetDeg: number;
  readonly linearSpeed: number;
  readonly angularSpeedRad: number;
}

export interface DisturbanceDiagnostics {
  readonly enabled: boolean;
  readonly reducedMotionSuppressed: boolean;
  readonly pointerActive: boolean;
  readonly pointerCss: readonly [number, number] | null;
  readonly pointerSpeedCssPxPerSec: number;
  readonly frontReferenceZ: number | null;
  readonly affectedPieceIds: readonly string[];
  readonly displacedPieceIds: readonly string[];
  readonly activePieceCount: number;
  readonly displacedPieceCount: number;
  readonly currentMaxLinearOffset: number;
  readonly currentMaxAngularOffsetDeg: number;
  readonly peakLinearOffset: number;
  readonly peakAngularOffsetDeg: number;
  readonly recoveryState: 'settled' | 'disturbing' | 'recovering';
  readonly safetyCorrectionsCount: number;
  readonly topPieces: readonly PieceDisturbanceMetrics[];
}

export interface ObbPairContact {
  readonly pieceA: string;
  readonly pieceB: string;
  readonly signedGap: number;
  readonly centerDist: number;
}

export interface ObbAuditSummary {
  readonly totalPieces: number;
  readonly totalCells: number;
  readonly obbOverlappingPiecePairs: number;
  readonly obbOverlappingCellPairs: number;
  readonly minObbSurfaceGap: number;
  readonly minObbPair: readonly [string, string] | null;
  readonly minCellCenterDist: number;
  readonly minCellCenterPair: readonly [string, string] | null;
  readonly minPieceCenterRadius: number;
  readonly minInnerCellRadius: number;
  readonly projectedHeightRatio: number;
  readonly projectedWidthRatio: number;
  readonly clippedViewport: boolean;
  readonly worstContacts: readonly ObbPairContact[];
}

export interface PieceScreenTarget {
  readonly pieceId: string;
  readonly role: ClusterSlotDefinition['role'];
  readonly cellCount: number;
  readonly aspectRatio: number;
  readonly centerCss: readonly [number, number];
  readonly centerWorldZ: number;
  readonly cellCssPoints: readonly (readonly [number, number, number])[];
}

interface PieceDisturbanceState {
  /** World-space rotation vector in so(3): direction = axis, magnitude = angle (rad) */
  readonly rotVec: THREE.Vector3;
  readonly linearForce: THREE.Vector3;
  readonly angularTorque: THREE.Vector3;
  readonly basePos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly livePos: THREE.Vector3;
  readonly liveQuat: THREE.Quaternion;
  readonly contactWorld: THREE.Vector3;
  readonly dirFromCursor: THREE.Vector3;
  readonly invMassLinear: number;
  readonly invInertiaRot: number;
  readonly personality: number;
  proximityWeight: number;
  depthWeight: number;
  totalWeight: number;
  surfaceDistCssPx: number;
  contactZ: number;
  pxPerWorld: number;
}

// ============================================================================
// Exact 15-Axis Separating Axis Theorem (SAT) OBB–OBB Solver (Zero GC)
// ============================================================================

interface SatScratch {
  readonly basisA: Float64Array; // 9 floats: A0x,A0y,A0z, A1x,A1y,A1z, A2x,A2y,A2z
  readonly basisB: Float64Array;
  readonly R: Float64Array; // 9 floats: R[p*3 + q] = Ap · Bq
  readonly absR: Float64Array; // 9 floats: |R| + eps
  readonly axisOut: THREE.Vector3;
}

const _satScratch: SatScratch = {
  basisA: new Float64Array(9),
  basisB: new Float64Array(9),
  R: new Float64Array(9),
  absR: new Float64Array(9),
  axisOut: new THREE.Vector3(),
};

function fillBasisFromQuaternion(q: THREE.Quaternion, out: Float64Array): void {
  const x = q.x;
  const y = q.y;
  const z = q.z;
  const w = q.w;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  // Column 0 (local +X)
  out[0] = 1 - (yy + zz);
  out[1] = xy + wz;
  out[2] = xz - wy;
  // Column 1 (local +Y)
  out[3] = xy - wz;
  out[4] = 1 - (xx + zz);
  out[5] = yz + wx;
  // Column 2 (local +Z)
  out[6] = xz + wy;
  out[7] = yz - wx;
  out[8] = 1 - (xx + yy);
}

function precomputePairRotation(basisA: Float64Array, basisB: Float64Array, R: Float64Array, absR: Float64Array): void {
  const eps = 1e-6;
  for (let p = 0; p < 3; p++) {
    const ax = basisA[p * 3];
    const ay = basisA[p * 3 + 1];
    const az = basisA[p * 3 + 2];
    for (let q = 0; q < 3; q++) {
      const dot = ax * basisB[q * 3] + ay * basisB[q * 3 + 1] + az * basisB[q * 3 + 2];
      const idx = p * 3 + q;
      R[idx] = dot;
      absR[idx] = Math.abs(dot) + eps;
    }
  }
}

/**
 * Evaluates exact 15-axis SAT signed separation gap between two unit-cell OBBs.
 * - Return > 0: strictly separated (conservative lower bound on exact surface distance in world units).
 * - Return <= 0: intersecting; `-return` is the exact MTV penetration depth, and `outAxis` points A -> B.
 */
function evaluateCellObbSat(
  ax: number,
  ay: number,
  az: number,
  aHalfZ: number,
  bx: number,
  by: number,
  bz: number,
  bHalfZ: number,
  basisA: Float64Array,
  basisB: Float64Array,
  R: Float64Array,
  absR: Float64Array,
  outAxis: THREE.Vector3
): number {
  const a0 = CELL_OBB_HALF_XY;
  const a1 = CELL_OBB_HALF_XY;
  const a2 = aHalfZ;
  const b0 = CELL_OBB_HALF_XY;
  const b1 = CELL_OBB_HALF_XY;
  const b2 = bHalfZ;

  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;

  // Express translation vector d = cB - cA in A's orthonormal basis
  const t0 = dx * basisA[0] + dy * basisA[1] + dz * basisA[2];
  const t1 = dx * basisA[3] + dy * basisA[4] + dz * basisA[5];
  const t2 = dx * basisA[6] + dy * basisA[7] + dz * basisA[8];

  let maxGap = -Infinity;
  let bestAxisX = 1;
  let bestAxisY = 0;
  let bestAxisZ = 0;

  const considerAxis = (gap: number, ux: number, uy: number, uz: number, projSign: number) => {
    if (gap > maxGap) {
      maxGap = gap;
      const s = projSign >= 0 ? 1 : -1;
      bestAxisX = ux * s;
      bestAxisY = uy * s;
      bestAxisZ = uz * s;
    }
  };

  // 1. Face axes A0, A1, A2
  let ra = a0;
  let rb = b0 * absR[0] + b1 * absR[1] + b2 * absR[2];
  considerAxis(Math.abs(t0) - (ra + rb), basisA[0], basisA[1], basisA[2], t0);

  ra = a1;
  rb = b0 * absR[3] + b1 * absR[4] + b2 * absR[5];
  considerAxis(Math.abs(t1) - (ra + rb), basisA[3], basisA[4], basisA[5], t1);

  ra = a2;
  rb = b0 * absR[6] + b1 * absR[7] + b2 * absR[8];
  considerAxis(Math.abs(t2) - (ra + rb), basisA[6], basisA[7], basisA[8], t2);

  // 2. Face axes B0, B1, B2
  let proj = t0 * R[0] + t1 * R[3] + t2 * R[6];
  ra = a0 * absR[0] + a1 * absR[3] + a2 * absR[6];
  rb = b0;
  considerAxis(Math.abs(proj) - (ra + rb), basisB[0], basisB[1], basisB[2], proj);

  proj = t0 * R[1] + t1 * R[4] + t2 * R[7];
  ra = a0 * absR[1] + a1 * absR[4] + a2 * absR[7];
  rb = b1;
  considerAxis(Math.abs(proj) - (ra + rb), basisB[3], basisB[4], basisB[5], proj);

  proj = t0 * R[2] + t1 * R[5] + t2 * R[8];
  ra = a0 * absR[2] + a1 * absR[5] + a2 * absR[8];
  rb = b2;
  considerAxis(Math.abs(proj) - (ra + rb), basisB[6], basisB[7], basisB[8], proj);

  // 3. Nine edge cross-product axes L_{p,q} = Ap × Bq (normalized to exact world-unit distance)
  const testCross = (
    p: number,
    q: number,
    projVal: number,
    raVal: number,
    rbVal: number
  ) => {
    const rpq = R[p * 3 + q];
    const lenSq = 1 - rpq * rpq;
    if (lenSq < 1e-5) return; // Parallel axes already covered by face axes above
    const invLen = 1 / Math.sqrt(lenSq);
    const gap = (Math.abs(projVal) - (raVal + rbVal)) * invLen;
    if (gap > maxGap) {
      const apx = basisA[p * 3];
      const apy = basisA[p * 3 + 1];
      const apz = basisA[p * 3 + 2];
      const bqx = basisB[q * 3];
      const bqy = basisB[q * 3 + 1];
      const bqz = basisB[q * 3 + 2];
      let cx = (apy * bqz - apz * bqy) * invLen;
      let cy = (apz * bqx - apx * bqz) * invLen;
      let cz = (apx * bqy - apy * bqx) * invLen;
      // Ensure separating normal consistently points from A -> B
      if (cx * dx + cy * dy + cz * dz < 0) {
        cx = -cx;
        cy = -cy;
        cz = -cz;
      }
      maxGap = gap;
      bestAxisX = cx;
      bestAxisY = cy;
      bestAxisZ = cz;
    }
  };

  // A0 × B0, A0 × B1, A0 × B2
  testCross(0, 0, t2 * R[3] - t1 * R[6], a1 * absR[6] + a2 * absR[3], b1 * absR[2] + b2 * absR[1]);
  testCross(0, 1, t2 * R[4] - t1 * R[7], a1 * absR[7] + a2 * absR[4], b0 * absR[2] + b2 * absR[0]);
  testCross(0, 2, t2 * R[5] - t1 * R[8], a1 * absR[8] + a2 * absR[5], b0 * absR[1] + b1 * absR[0]);

  // A1 × B0, A1 × B1, A1 × B2
  testCross(1, 0, t0 * R[6] - t2 * R[0], a0 * absR[6] + a2 * absR[0], b1 * absR[5] + b2 * absR[4]);
  testCross(1, 1, t0 * R[7] - t2 * R[1], a0 * absR[7] + a2 * absR[1], b0 * absR[5] + b2 * absR[3]);
  testCross(1, 2, t0 * R[8] - t2 * R[2], a0 * absR[8] + a2 * absR[2], b0 * absR[4] + b1 * absR[3]);

  // A2 × B0, A2 × B1, A2 × B2
  testCross(2, 0, t1 * R[0] - t0 * R[3], a0 * absR[3] + a1 * absR[0], b1 * absR[8] + b2 * absR[7]);
  testCross(2, 1, t1 * R[1] - t0 * R[4], a0 * absR[4] + a1 * absR[1], b0 * absR[8] + b2 * absR[6]);
  testCross(2, 2, t1 * R[2] - t0 * R[5], a0 * absR[5] + a1 * absR[2], b0 * absR[7] + b1 * absR[6]);

  outAxis.set(bestAxisX, bestAxisY, bestAxisZ);
  return maxGap;
}

/**
 * Performs a comprehensive real-geometry 15-axis OBB SAT audit across all N pieces / 100 cells,
 * plus hollow inner cavity radius and optional camera viewport projection envelope check.
 */
export function auditClusterObbSafety(
  slots: readonly ClusterSlotDefinition[],
  worldPositions: readonly THREE.Vector3[],
  worldQuaternions: readonly THREE.Quaternion[],
  camera?: THREE.PerspectiveCamera,
  worldScales?: readonly number[]
): ObbAuditSummary {
  const count = slots.length;
  const bases: Float64Array[] = new Array(count);
  const worldCells: THREE.Vector3[][] = new Array(count);
  const broadRadii = new Float64Array(count);
  const scales = new Float64Array(count);

  let totalCells = 0;
  let minPieceCenterRadius = Infinity;
  let minInnerCellRadius = Infinity;

  for (let i = 0; i < count; i++) {
    const sc = worldScales ? worldScales[i] : 1;
    scales[i] = sc;

    const basis = new Float64Array(9);
    fillBasisFromQuaternion(worldQuaternions[i], basis);
    bases[i] = basis;

    const rCenter = worldPositions[i].length();
    if (rCenter < minPieceCenterRadius) minPieceCenterRadius = rCenter;

    const offs = slots[i].localCellOffsets;
    totalCells += offs.length;
    const cells: THREE.Vector3[] = new Array(offs.length);
    let maxR = 0;
    for (let c = 0; c < offs.length; c++) {
      const wc = offs[c]
        .clone()
        .multiplyScalar(sc)
        .applyQuaternion(worldQuaternions[i])
        .add(worldPositions[i]);
      cells[c] = wc;
      const cr = wc.length();
      if (cr < minInnerCellRadius) minInnerCellRadius = cr;
      const localR =
        (offs[c].length() + Math.hypot(CELL_OBB_HALF_XY, CELL_OBB_HALF_XY, slots[i].halfThickness)) *
        sc;
      if (localR > maxR) maxR = localR;
    }
    worldCells[i] = cells;
    broadRadii[i] = maxR;
  }

  let obbOverlappingPiecePairs = 0;
  let obbOverlappingCellPairs = 0;
  let minObbSurfaceGap = Infinity;
  let minObbPair: readonly [string, string] | null = null;
  let minCellCenterDist = Infinity;
  let minCellCenterPair: readonly [string, string] | null = null;
  const contacts: ObbPairContact[] = [];

  const R = new Float64Array(9);
  const absR = new Float64Array(9);
  const tmpAxis = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const pi = worldPositions[i];
    const cellsI = worldCells[i];
    const scI = scales[i];
    const hzI = slots[i].halfThickness * scI;

    for (let j = i + 1; j < count; j++) {
      const pj = worldPositions[j];
      const cellsJ = worldCells[j];
      const scJ = scales[j];
      const hzJ = slots[j].halfThickness * scJ;

      // Exact center-to-center cell distance (always computed for all pairs)
      let pairMinCenter = Infinity;
      for (let ci = 0; ci < cellsI.length; ci++) {
        const a = cellsI[ci];
        for (let cj = 0; cj < cellsJ.length; cj++) {
          const d = a.distanceTo(cellsJ[cj]);
          if (d < pairMinCenter) pairMinCenter = d;
        }
      }
      if (pairMinCenter < minCellCenterDist) {
        minCellCenterDist = pairMinCenter;
        minCellCenterPair = [slots[i].pieceId, slots[j].pieceId];
      }

      // Broad-phase exact bound before 15-axis SAT
      const broadDist = pi.distanceTo(pj);
      if (broadDist > broadRadii[i] + broadRadii[j] + 1.2) continue;

      precomputePairRotation(bases[i], bases[j], R, absR);

      let pairMinGap = Infinity;
      let pairHasOverlap = false;
      for (let ci = 0; ci < cellsI.length; ci++) {
        const a = cellsI[ci];
        for (let cj = 0; cj < cellsJ.length; cj++) {
          const b = cellsJ[cj];
          const rawGap = evaluateCellObbSat(
            a.x,
            a.y,
            a.z,
            hzI,
            b.x,
            b.y,
            b.z,
            hzJ,
            bases[i],
            bases[j],
            R,
            absR,
            tmpAxis
          );
          // Account conservatively for uniform hover scale > 1.0 on XY half-extents
          const extraXY = Math.max(0, (scI - 1) * CELL_OBB_HALF_XY) + Math.max(0, (scJ - 1) * CELL_OBB_HALF_XY);
          const gap = rawGap - extraXY * 1.4142;
          if (gap < pairMinGap) pairMinGap = gap;
          if (gap < 0) {
            obbOverlappingCellPairs += 1;
            pairHasOverlap = true;
          }
        }
      }

      if (pairHasOverlap) obbOverlappingPiecePairs += 1;
      if (pairMinGap < minObbSurfaceGap) {
        minObbSurfaceGap = pairMinGap;
        minObbPair = [slots[i].pieceId, slots[j].pieceId];
      }

      if (pairMinGap < 0.6) {
        contacts.push({
          pieceA: slots[i].pieceId,
          pieceB: slots[j].pieceId,
          signedGap: Math.round(pairMinGap * 10000) / 10000,
          centerDist: Math.round(pairMinCenter * 10000) / 10000,
        });
      }
    }
  }

  contacts.sort((a, b) => a.signedGap - b.signedGap);

  // Compute exact projected viewport envelope across all 800 real cell corners if camera provided
  let projectedHeightRatio = 0;
  let projectedWidthRatio = 0;
  let clippedViewport = false;

  if (camera) {
    camera.updateMatrixWorld();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const corner = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      const sc = scales[i];
      const hz = slots[i].halfThickness;
      const offs = slots[i].localCellOffsets;
      const p = worldPositions[i];
      const q = worldQuaternions[i];
      for (let c = 0; c < offs.length; c++) {
        const o = offs[c];
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sy = -1; sy <= 1; sy += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
              corner
                .set(
                  (o.x + sx * CELL_OBB_HALF_XY) * sc,
                  (o.y + sy * CELL_OBB_HALF_XY) * sc,
                  (o.z + sz * hz) * sc
                )
                .applyQuaternion(q)
                .add(p)
                .project(camera);
              if (corner.x < minX) minX = corner.x;
              if (corner.x > maxX) maxX = corner.x;
              if (corner.y < minY) minY = corner.y;
              if (corner.y > maxY) maxY = corner.y;
            }
          }
        }
      }
    }

    projectedWidthRatio = (maxX - minX) * 0.5;
    projectedHeightRatio = (maxY - minY) * 0.5;
    clippedViewport = minX < -1.0 || maxX > 1.0 || minY < -1.0 || maxY > 1.0;
  }

  return {
    totalPieces: count,
    totalCells,
    obbOverlappingPiecePairs,
    obbOverlappingCellPairs,
    minObbSurfaceGap: Math.round(minObbSurfaceGap * 10000) / 10000,
    minObbPair,
    minCellCenterDist: Math.round(minCellCenterDist * 10000) / 10000,
    minCellCenterPair,
    minPieceCenterRadius: Math.round(minPieceCenterRadius * 1000) / 1000,
    minInnerCellRadius: Math.round(minInnerCellRadius * 1000) / 1000,
    projectedHeightRatio: Math.round(projectedHeightRatio * 10000) / 10000,
    projectedWidthRatio: Math.round(projectedWidthRatio * 10000) / 10000,
    clippedViewport,
    worstContacts: contacts.slice(0, 8),
  };
}

// Deterministic per-piece FNV-1a helper (zero Math.random)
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

// Zero-GC scratch objects shared inside the F1.4 disturbance step
const _zeroPerturb: ClusterPerturbationLayer = {
  offsetPos: new THREE.Vector3(0, 0, 0),
  offsetQuat: new THREE.Quaternion(),
  linearVel: new THREE.Vector3(0, 0, 0),
  angularVel: new THREE.Vector3(0, 0, 0),
};
const _cellWorld = new THREE.Vector3();
const _cellNdc = new THREE.Vector3();
const _lever = new THREE.Vector3();
const _forceDir = new THREE.Vector3();
const _sweepWorld = new THREE.Vector3();
const _torqueTmp = new THREE.Vector3();
const _spinAxisWorld = new THREE.Vector3();
const _rotAxisTmp = new THREE.Vector3();
const _raycasterScratch = new THREE.Raycaster();
const _pointerNdcScratch = new THREE.Vector2();
const _basisScratch = new Float64Array(9);

/**
 * F1.4 Spatial Disturbance Controller.
 *
 * Operates strictly as Layer-5 on top of `ClusterRuntimePlan.perturbations` inside `CLUSTER_IDLE`:
 * - Never modifies `slot.shellPos` / `slot.shellQuat` or fights the orbital controller.
 * - Evaluates exact 50 CSS px screen-space proximity against every real projected cell OBB
 *   (ensuring elongated pieces like 4×1 bars respond cleanly at their tips and edges).
 * - Applies continuous soft-max front-layer depth gating so front and adjacent pieces yield
 *   naturally while occluded rear-side pieces are never pushed through the sculpture.
 * - Integrates world-space linear offset + so(3) world-space rotation vector with 4-substep
 *   near-critically-damped recovery onto the continuously advancing 25s live orbital trajectory.
 * - Enforces hollow inner-cavity protection and lightweight exact 15-axis cell-OBB separation.
 */
export class SpatialDisturbanceController {
  private config: DisturbanceConfig = { ...DEFAULT_DISTURBANCE_CONFIG };
  private enabled = true;
  private reducedMotionSuppressed = false;

  // Pointer tracking in Canvas CSS pixel coordinates (DPR-independent)
  private pointerActive = false;
  private pointerCssX = 0;
  private pointerCssY = 0;
  private hasPrevPointer = false;
  private prevPointerCssX = 0;
  private prevPointerCssY = 0;
  private lastPointerEventMs = 0;
  private smoothVelCssX = 0;
  private smoothVelCssY = 0;

  // Persistent per-piece simulation buffers (allocated once when layout size changes)
  private states: PieceDisturbanceState[] = [];
  private cellWorldCache: THREE.Vector3[][] = [];
  private basisCache: Float64Array[] = [];
  private broadRadii = new Float64Array(0);
  private layoutSignature = '';

  // Diagnostics & peak tracking
  private frontReferenceZ: number | null = null;
  private peakLinearOffset = 0;
  private peakAngularOffsetDeg = 0;
  private safetyCorrectionsCount = 0;
  private currentMaxLinearOffset = 0;
  private currentMaxAngularOffsetDeg = 0;
  private recoveryState: 'settled' | 'disturbing' | 'recovering' = 'settled';

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearPointer();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getConfig(): DisturbanceConfig {
    return { ...this.config };
  }

  public updateConfig(patch: DisturbanceConfigPatch): DisturbanceConfig {
    const next: Record<string, number> = { ...this.config };
    for (const [k, v] of Object.entries(patch)) {
      if (typeof v === 'number' && Number.isFinite(v) && k in next) {
        next[k] = v;
      }
    }
    this.config = next as unknown as DisturbanceConfig;
    return this.getConfig();
  }

  public resetConfig(): DisturbanceConfig {
    this.config = { ...DEFAULT_DISTURBANCE_CONFIG };
    return this.getConfig();
  }

  /**
   * Updates pointer position in Canvas-local CSS pixels (independent of DPR).
   * Uses event-interval EMA velocity smoothing so 60Hz mice on 260Hz displays produce silky,
   * frame-rate-independent swipe momentum without pulsing.
   */
  public setPointerCss(
    cssX: number,
    cssY: number,
    insideCanvas: boolean,
    nowMs: number,
    timeScale = 1.0
  ): void {
    if (!insideCanvas) {
      this.clearPointer();
      return;
    }

    if (this.hasPrevPointer) {
      const rawEventDtSec = (nowMs - this.lastPointerEventMs) / 1000;
      const effectiveDt = THREE.MathUtils.clamp(rawEventDtSec * Math.max(0.1, timeScale), 0.004, 0.085);
      const instVx = (cssX - this.prevPointerCssX) / effectiveDt;
      const instVy = (cssY - this.prevPointerCssY) / effectiveDt;
      // Blend briskly so sudden swipes feel immediate yet smooth across uneven OS mouse packets
      const alpha = rawEventDtSec > 0.09 ? 0.65 : 0.42;
      this.smoothVelCssX += (instVx - this.smoothVelCssX) * alpha;
      this.smoothVelCssY += (instVy - this.smoothVelCssY) * alpha;
    } else {
      this.smoothVelCssX = 0;
      this.smoothVelCssY = 0;
      this.hasPrevPointer = true;
    }

    this.pointerActive = true;
    this.pointerCssX = cssX;
    this.pointerCssY = cssY;
    this.prevPointerCssX = cssX;
    this.prevPointerCssY = cssY;
    this.lastPointerEventMs = nowMs;
  }

  public clearPointer(): void {
    this.pointerActive = false;
    this.hasPrevPointer = false;
    this.smoothVelCssX = 0;
    this.smoothVelCssY = 0;
    this.frontReferenceZ = null;
  }

  /** Resets all transient velocities, rotation vectors, and peak telemetry (e.g. on R/Esc reset). */
  public reset(clusterRuntime?: ClusterRuntimePlan | null): void {
    this.clearPointer();
    this.peakLinearOffset = 0;
    this.peakAngularOffsetDeg = 0;
    this.safetyCorrectionsCount = 0;
    this.currentMaxLinearOffset = 0;
    this.currentMaxAngularOffsetDeg = 0;
    this.recoveryState = 'settled';

    for (let i = 0; i < this.states.length; i++) {
      const st = this.states[i];
      st.rotVec.set(0, 0, 0);
      st.linearForce.set(0, 0, 0);
      st.angularTorque.set(0, 0, 0);
      st.proximityWeight = 0;
      st.depthWeight = 0;
      st.totalWeight = 0;
      st.surfaceDistCssPx = Infinity;
    }

    if (clusterRuntime) {
      for (let i = 0; i < clusterRuntime.perturbations.length; i++) {
        const p = clusterRuntime.perturbations[i];
        p.offsetPos.set(0, 0, 0);
        p.offsetQuat.identity();
        p.linearVel.set(0, 0, 0);
        p.angularVel.set(0, 0, 0);
      }
    }
  }

  private ensureBuffers(layout: HollowCubeClusterLayout): void {
    const sig = `${layout.layoutMode}:${layout.slots.length}`;
    if (this.layoutSignature === sig && this.states.length === layout.slots.length) return;

    this.layoutSignature = sig;
    const count = layout.slots.length;
    this.states = new Array(count);
    this.cellWorldCache = new Array(count);
    this.basisCache = new Array(count);
    this.broadRadii = new Float64Array(count);

    for (let i = 0; i < count; i++) {
      const slot = layout.slots[i];
      const roleScale =
        slot.role === 'free' ? 1.14 : slot.role === 'structural' ? 0.88 : 1.0;
      const personality = 0.92 + deterministicUnit(slot.pieceId, 607) * 0.16;

      this.states[i] = {
        rotVec: new THREE.Vector3(),
        linearForce: new THREE.Vector3(),
        angularTorque: new THREE.Vector3(),
        basePos: new THREE.Vector3(),
        baseQuat: new THREE.Quaternion(),
        livePos: new THREE.Vector3(),
        liveQuat: new THREE.Quaternion(),
        contactWorld: new THREE.Vector3(),
        dirFromCursor: new THREE.Vector3(),
        invMassLinear: THREE.MathUtils.lerp(1.22, 0.72, slot.massNorm) * roleScale * personality,
        invInertiaRot: THREE.MathUtils.lerp(1.28, 0.68, slot.massNorm) * roleScale * personality,
        personality,
        proximityWeight: 0,
        depthWeight: 0,
        totalWeight: 0,
        surfaceDistCssPx: Infinity,
        contactZ: 0,
        pxPerWorld: 55,
      };

      const offs = slot.localCellOffsets;
      this.cellWorldCache[i] = offs.map(() => new THREE.Vector3());
      this.basisCache[i] = new Float64Array(9);

      let maxR = 0;
      for (let c = 0; c < offs.length; c++) {
        const cr = offs[c].length() + Math.hypot(CELL_OBB_HALF_XY, CELL_OBB_HALF_XY, slot.halfThickness);
        if (cr > maxR) maxR = cr;
      }
      this.broadRadii[i] = maxR;
    }
  }

  /**
   * Advances Layer-5 spatial disturbance physics for one rendered frame inside `CLUSTER_IDLE`
   * (including F1.6.1 Scroll Narrative Acts 1–3 via optional `externalBases`, `pieceWeights`,
   * and `enforceInnerCavity` controls). Zero per-frame heap allocations.
   */
  public step(
    dt: number,
    cluster: ClusterRuntimePlan,
    camera: THREE.PerspectiveCamera,
    pickables: THREE.Mesh[],
    cssWidth: number,
    cssHeight: number,
    nowMs: number,
    reducedMotion: boolean,
    microPaused: boolean,
    excludedPieceIds?: ReadonlySet<string>,
    strengthScale = 1.0,
    radialShellScale = 1.0,
    externalBases?: {
      readonly positions: readonly THREE.Vector3[];
      readonly quaternions: readonly THREE.Quaternion[];
      readonly pieceWeights?: readonly number[];
      readonly enforceInnerCavity?: boolean;
      readonly minCameraClearance?: number;
    }
  ): void {
    const layout = cluster.layout;
    this.ensureBuffers(layout);
    const count = layout.slots.length;
    const cfg = this.config;

    this.reducedMotionSuppressed = reducedMotion;

    // Under prefers-reduced-motion, keep sculpture serene with zero inertial spatial disturbance
    if (reducedMotion) {
      this.reset(cluster);
      return;
    }

    // Decay pointer velocity cleanly whenever the mouse stops moving between events
    if (this.pointerActive) {
      const idleMs = nowMs - this.lastPointerEventMs;
      if (idleMs > 32) {
        const velDecay = Math.exp(-dt * 18);
        this.smoothVelCssX *= velDecay;
        this.smoothVelCssY *= velDecay;
        if (Math.abs(this.smoothVelCssX) < 1) this.smoothVelCssX = 0;
        if (Math.abs(this.smoothVelCssY) < 1) this.smoothVelCssY = 0;
      }
    } else {
      this.smoothVelCssX = 0;
      this.smoothVelCssY = 0;
    }

    camera.updateMatrixWorld();
    const halfTanY = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const camZ = camera.position.z;

    // 1. Evaluate every piece's LIVE undisturbed pose (either Compact Cube Layers 1–4 or Narrative externalBases)
    for (let i = 0; i < count; i++) {
      const slot = layout.slots[i];
      const st = this.states[i];
      const pert = cluster.perturbations[i];

      if (excludedPieceIds && excludedPieceIds.has(slot.pieceId)) {
        pert.offsetPos.set(0, 0, 0);
        pert.offsetQuat.identity();
        pert.linearVel.set(0, 0, 0);
        pert.angularVel.set(0, 0, 0);
        st.rotVec.set(0, 0, 0);
        st.proximityWeight = 0;
        st.depthWeight = 0;
        st.totalWeight = 0;
        st.surfaceDistCssPx = Infinity;
        st.linearForce.set(0, 0, 0);
        st.angularTorque.set(0, 0, 0);
        continue;
      }

      if (externalBases) {
        st.basePos.copy(externalBases.positions[i]);
        st.baseQuat.copy(externalBases.quaternions[i]);
      } else {
        evaluateClusterSteadyPiece(
          slot,
          _zeroPerturb,
          layout.orbitAxis,
          cluster.orbitAngle,
          cluster.microTime,
          microPaused ? 0 : 1.0,
          microPaused,
          st.basePos,
          st.baseQuat
        );
      }

      if (radialShellScale !== 1.0) {
        st.basePos.multiplyScalar(radialShellScale);
      }

      st.livePos.copy(st.basePos).add(pert.offsetPos);
      st.liveQuat.copy(pert.offsetQuat).multiply(st.baseQuat).normalize();
      st.proximityWeight = 0;
      st.depthWeight = 0;
      st.totalWeight = 0;
      st.surfaceDistCssPx = Infinity;
      st.linearForce.set(0, 0, 0);
      st.angularTorque.set(0, 0, 0);
    }

    // 2. Screen-space 50 CSS px cell-silhouette proximity + continuous front-layer depth gating
    const canInteract =
      this.enabled && this.pointerActive && strengthScale > 1e-4 && cssWidth > 0 && cssHeight > 0;
    let anyInfluenced = false;

    if (canInteract) {
      const radiusPx = cfg.radiusCssPx;
      const refRadiusPx = Math.max(radiusPx, cfg.depthRefRadiusCssPx);
      const mx = this.pointerCssX;
      const my = this.pointerCssY;

      let refWeightSum = 0;
      let refWeightedZ = 0;
      let anyNearCluster = false;

      // Project every real cell of every piece to measure true edge/silhouette distance in CSS px
      for (let i = 0; i < count; i++) {
        const slot = layout.slots[i];
        if (excludedPieceIds && excludedPieceIds.has(slot.pieceId)) continue;
        const st = this.states[i];
        const offs = slot.localCellOffsets;
        const hz = slot.halfThickness;

        fillBasisFromQuaternion(st.liveQuat, _basisScratch);

        let bestEdgeDist = Infinity;
        let activeWeightSum = 0;
        let activeContactX = 0;
        let activeContactY = 0;
        let activeContactZ = 0;
        let activeDirX = 0;
        let activeDirY = 0;
        let closestCellZ = st.livePos.z;
        let closestPxPerWorld = 55;

        for (let c = 0; c < offs.length; c++) {
          _cellWorld.copy(offs[c]).applyQuaternion(st.liveQuat).add(st.livePos);
          const worldZ = _cellWorld.z;
          const depthFromCam = Math.max(2.0, camZ - worldZ);
          const pxPerWorld = cssHeight / (2 * depthFromCam * halfTanY);

          _cellNdc.copy(_cellWorld).project(camera);
          const cellCssX = (_cellNdc.x * 0.5 + 0.5) * cssWidth;
          const cellCssY = (0.5 - _cellNdc.y * 0.5) * cssHeight;

          const dxCss = cellCssX - mx;
          const dyCss = cellCssY - my;
          const centerDistPx = Math.hypot(dxCss, dyCss);

          // Exact directional support radius of the rotated 3D cell OBB along cursor-to-cell screen direction
          let dirUx = 1;
          let dirUy = 0;
          if (centerDistPx > 1e-3) {
            dirUx = dxCss / centerDistPx;
            dirUy = -dyCss / centerDistPx; // Convert CSS +Y down -> World +Y up
          }
          const worldSupport =
            CELL_OBB_HALF_XY * Math.abs(_basisScratch[0] * dirUx + _basisScratch[1] * dirUy) +
            CELL_OBB_HALF_XY * Math.abs(_basisScratch[3] * dirUx + _basisScratch[4] * dirUy) +
            hz * Math.abs(_basisScratch[6] * dirUx + _basisScratch[7] * dirUy);
          const cellRadiusPx = worldSupport * pxPerWorld;
          const edgeDistPx = Math.max(0, centerDistPx - cellRadiusPx);

          if (edgeDistPx < bestEdgeDist) {
            bestEdgeDist = edgeDistPx;
            closestCellZ = worldZ;
            closestPxPerWorld = pxPerWorld;
          }

          if (edgeDistPx < radiusPx) {
            const u = edgeDistPx / radiusPx;
            const oneMinusU2 = 1 - u * u;
            const cw = oneMinusU2 * oneMinusU2; // C1/C2 smooth bell falloff (1 at surface -> 0 at 50px)
            activeWeightSum += cw;
            activeContactX += _cellWorld.x * cw;
            activeContactY += _cellWorld.y * cw;
            activeContactZ += _cellWorld.z * cw;

            // Softened radial direction away from cursor in World XY
            const softLen = Math.hypot(dxCss, dyCss, cfg.radialSoftCorePx);
            activeDirX += (dxCss / softLen) * cw;
            activeDirY += (-dyCss / softLen) * cw;
          }
        }

        st.surfaceDistCssPx = bestEdgeDist;
        st.contactZ = closestCellZ;
        st.pxPerWorld = closestPxPerWorld;

        // Contribute to smooth continuous front-layer reference depth within extended neighborhood
        if (bestEdgeDist < refRadiusPx) {
          anyNearCluster = true;
          const refProx = 1 - smoothstep(0, refRadiusPx, bestEdgeDist);
          const expWeight = refProx * Math.exp(cfg.depthRefSoftmaxBeta * closestCellZ);
          refWeightSum += expWeight;
          refWeightedZ += expWeight * closestCellZ;
        }

        if (bestEdgeDist < radiusPx && activeWeightSum > 1e-6) {
          const uBest = bestEdgeDist / radiusPx;
          const m = 1 - uBest * uBest;
          st.proximityWeight = m * m;
          const invSum = 1 / activeWeightSum;
          st.contactWorld.set(
            activeContactX * invSum,
            activeContactY * invSum,
            activeContactZ * invSum
          );
          st.dirFromCursor.set(activeDirX * invSum, activeDirY * invSum, 0);
        }
      }

      // Optional raycast front-surface anchor blended continuously (zero pop when crossing piece edges)
      if (anyNearCluster) {
        _pointerNdcScratch.set((mx / cssWidth) * 2 - 1, -((my / cssHeight) * 2 - 1));
        _raycasterScratch.setFromCamera(_pointerNdcScratch, camera);
        const hits = _raycasterScratch.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const hitZ = hits[0].point.z;
          const hitWeight = 0.85 * Math.exp(cfg.depthRefSoftmaxBeta * hitZ);
          refWeightSum += hitWeight;
          refWeightedZ += hitWeight * hitZ;
        }
      }

      this.frontReferenceZ = refWeightSum > 1e-8 ? refWeightedZ / refWeightSum : null;

      // Compute continuous depth/occlusion gate + true 3D repulsion force & 3-axis rotational torque
      for (let i = 0; i < count; i++) {
        const slot = layout.slots[i];
        if (excludedPieceIds && excludedPieceIds.has(slot.pieceId)) continue;
        const st = this.states[i];
        if (st.proximityWeight <= 1e-5) continue;

        let depthW = 1.0;
        if (this.frontReferenceZ !== null) {
          const behindFront = Math.max(0, this.frontReferenceZ - st.contactZ);
          const occlusionW = 1 - smoothstep(cfg.depthGateStartZ, cfg.depthGateCutoffZ, behindFront);
          const hemiW =
            cfg.rearHemisphereFloor +
            (1 - cfg.rearHemisphereFloor) * smoothstep(-4.8, -0.4, st.contactZ);
          depthW = occlusionW * hemiW;
        }

        st.depthWeight = depthW;
        const pieceWeight = externalBases?.pieceWeights ? (externalBases.pieceWeights[i] ?? 1.0) : 1.0;
        const totalW = st.proximityWeight * depthW * strengthScale * pieceWeight;
        st.totalWeight = totalW;
        if (totalW <= 1e-4) continue;

        anyInfluenced = true;

        // A. True 3D static repulsion direction: away from cursor in XY + downward spatial layering (-Y) + depth recession (-Z)
        _forceDir.set(
          st.dirFromCursor.x,
          st.dirFromCursor.y - cfg.downwardPushRatio,
          -cfg.depthPushRatio
        );
        const dirLen = _forceDir.length();
        if (dirLen > 1e-5) {
          _forceDir.multiplyScalar(1 / dirLen);
        }

        // B. Cursor velocity sweep impulse converted to world units/s at the piece's exact depth
        const invPx = 1 / Math.max(10, st.pxPerWorld);
        let vxWorld = this.smoothVelCssX * invPx;
        let vyWorld = -this.smoothVelCssY * invPx; // CSS down (+Y) -> World down (-Y)

        // Smooth tanh saturation so rapid flicks feel crisp and tactile without exploding
        const rawSpeed = Math.hypot(vxWorld, vyWorld);
        if (rawSpeed > 1e-4) {
          const satSpeed =
            cfg.cursorSpeedSatWorld * Math.tanh(rawSpeed / cfg.cursorSpeedSatWorld);
          const sRatio = satSpeed / rawSpeed;
          vxWorld *= sRatio;
          vyWorld *= sRatio;
        }

        // Emphasize tactile downward spatial parting when cursor sweeps downward
        const downBoost = vyWorld < 0 ? cfg.downwardSweepBoost : 1.0;
        const swipeSpeed = Math.hypot(vxWorld, vyWorld);
        _sweepWorld.set(
          vxWorld,
          vyWorld * downBoost,
          -swipeSpeed * (vyWorld < 0 ? 0.28 : 0.16)
        );

        // Combine static repulsion + cursor sweep momentum, scaled by confirmed `translationStrength` (1.5×)
        const linScale = cfg.translationStrength * totalW * st.invMassLinear;
        st.linearForce.set(
          (_forceDir.x * cfg.baseRepelAccel + _sweepWorld.x * cfg.baseSweepAccel) * linScale,
          (_forceDir.y * cfg.baseRepelAccel + _sweepWorld.y * cfg.baseSweepAccel) * linScale,
          (_forceDir.z * cfg.baseRepelAccel + _sweepWorld.z * cfg.baseSweepAccel) * linScale
        );

        // C. Genuine 3D rigid-body lever-arm torque: tau = r_lever × F_drive
        // Lever arm points from piece pivot -> active contact cell + front-face +Z offset toward camera
        _lever
          .subVectors(st.contactWorld, st.livePos)
          .addScaledVector(THREE.Object3D.DEFAULT_UP, 0);
        _lever.z += cfg.frontFaceLeverZ;

        // Drive vector for torque blends repulsion + sweep (normalized relative to base scales)
        _torqueTmp.set(
          _forceDir.x * 0.85 + _sweepWorld.x * 0.24,
          _forceDir.y * 0.85 + _sweepWorld.y * 0.24,
          _forceDir.z * 0.85 + _sweepWorld.z * 0.24
        );
        st.angularTorque.crossVectors(_lever, _torqueTmp);

        // Subtle per-piece natural 3D asymmetry cross-coupling so centered 1×1 pieces never feel mechanical
        _spinAxisWorld.copy(slot.spinAxisA).applyQuaternion(st.liveQuat);
        const driveMag = _torqueTmp.length();
        st.angularTorque.addScaledVector(_spinAxisWorld, driveMag * 0.14 * (st.personality - 0.86));

        const rotScale = cfg.rotationTorqueStrength * cfg.baseTorqueAccel * totalW * st.invInertiaRot;
        st.angularTorque.multiplyScalar(rotScale);
      }
    } else {
      this.frontReferenceZ = null;
    }

    // 3. Sub-stepped semi-implicit Euler integration with soft-wall resistance & damped live-orbit recovery
    const subSteps = Math.max(1, Math.round(cfg.subSteps));
    const h = dt / subSteps;
    const maxLin = cfg.maxLinearOffset;
    const maxAngRad = THREE.MathUtils.degToRad(cfg.maxAngularOffsetDeg);
    const maxLinSpd = cfg.maxLinearSpeed;
    const maxAngSpd = cfg.maxAngularSpeedRad;
    const maxRecSpd = cfg.maxRecoverySpeed;

    for (let i = 0; i < count; i++) {
      const st = this.states[i];
      const pert = cluster.perturbations[i];
      const driven = st.totalWeight > 1e-4;

      // Fast-path skip completely settled undisturbed pieces
      if (
        !driven &&
        pert.offsetPos.lengthSq() < 1e-10 &&
        pert.linearVel.lengthSq() < 1e-10 &&
        st.rotVec.lengthSq() < 1e-10 &&
        pert.angularVel.lengthSq() < 1e-10
      ) {
        pert.offsetPos.set(0, 0, 0);
        pert.offsetQuat.identity();
        pert.linearVel.set(0, 0, 0);
        pert.angularVel.set(0, 0, 0);
        st.rotVec.set(0, 0, 0);
        continue;
      }

      const fx = st.linearForce.x;
      const fy = st.linearForce.y;
      const fz = st.linearForce.z;
      const tx = st.angularTorque.x;
      const ty = st.angularTorque.y;
      const tz = st.angularTorque.z;

      for (let s = 0; s < subSteps; s++) {
        // Progressive soft-wall stiffness boost near boundary so offsets saturate gracefully without hard bounce
        const offLen = pert.offsetPos.length();
        const linWall = offLen > maxLin * 0.72 ? 1 + Math.pow((offLen - maxLin * 0.72) / (maxLin * 0.28), 2) * 3.2 : 1;

        const ax = fx - cfg.linearStiffness * linWall * pert.offsetPos.x - cfg.linearDamping * pert.linearVel.x;
        const ay = fy - cfg.linearStiffness * linWall * pert.offsetPos.y - cfg.linearDamping * pert.linearVel.y;
        const az = fz - cfg.linearStiffness * linWall * pert.offsetPos.z - cfg.linearDamping * pert.linearVel.z;

        pert.linearVel.x += ax * h;
        pert.linearVel.y += ay * h;
        pert.linearVel.z += az * h;

        const speedCap = driven ? maxLinSpd : maxRecSpd;
        const vLenSq = pert.linearVel.lengthSq();
        if (vLenSq > speedCap * speedCap) {
          pert.linearVel.multiplyScalar(speedCap / Math.sqrt(vLenSq));
        }

        pert.offsetPos.x += pert.linearVel.x * h;
        pert.offsetPos.y += pert.linearVel.y * h;
        pert.offsetPos.z += pert.linearVel.z * h;

        const newOffSq = pert.offsetPos.lengthSq();
        if (newOffSq > maxLin * maxLin) {
          const newOff = Math.sqrt(newOffSq);
          pert.offsetPos.multiplyScalar(maxLin / newOff);
          // Cancel outward velocity component at hard ceiling
          const outDot = pert.linearVel.dot(pert.offsetPos) / maxLin;
          if (outDot > 0) {
            pert.linearVel.addScaledVector(pert.offsetPos, -outDot / maxLin);
          }
        }

        // Angular so(3) spring-damper integration
        const angLen = st.rotVec.length();
        const angWall = angLen > maxAngRad * 0.72 ? 1 + Math.pow((angLen - maxAngRad * 0.72) / (maxAngRad * 0.28), 2) * 3.0 : 1;

        const rax = tx - cfg.angularStiffness * angWall * st.rotVec.x - cfg.angularDamping * pert.angularVel.x;
        const ray = ty - cfg.angularStiffness * angWall * st.rotVec.y - cfg.angularDamping * pert.angularVel.y;
        const raz = tz - cfg.angularStiffness * angWall * st.rotVec.z - cfg.angularDamping * pert.angularVel.z;

        pert.angularVel.x += rax * h;
        pert.angularVel.y += ray * h;
        pert.angularVel.z += raz * h;

        const wLenSq = pert.angularVel.lengthSq();
        if (wLenSq > maxAngSpd * maxAngSpd) {
          pert.angularVel.multiplyScalar(maxAngSpd / Math.sqrt(wLenSq));
        }

        st.rotVec.x += pert.angularVel.x * h;
        st.rotVec.y += pert.angularVel.y * h;
        st.rotVec.z += pert.angularVel.z * h;

        const newAngSq = st.rotVec.lengthSq();
        if (newAngSq > maxAngRad * maxAngRad) {
          const newAng = Math.sqrt(newAngSq);
          st.rotVec.multiplyScalar(maxAngRad / newAng);
          const outAngDot = pert.angularVel.dot(st.rotVec) / maxAngRad;
          if (outAngDot > 0) {
            pert.angularVel.addScaledVector(st.rotVec, -outAngDot / maxAngRad);
          }
        }
      }

      // Snap sub-epsilon residual to exact zero once settled (guarantees zero long-term accumulation)
      if (
        !driven &&
        pert.offsetPos.lengthSq() < 1e-8 &&
        pert.linearVel.lengthSq() < 1e-7 &&
        st.rotVec.lengthSq() < 1e-8 &&
        pert.angularVel.lengthSq() < 1e-7
      ) {
        pert.offsetPos.set(0, 0, 0);
        pert.linearVel.set(0, 0, 0);
        st.rotVec.set(0, 0, 0);
        pert.angularVel.set(0, 0, 0);
        pert.offsetQuat.identity();
      } else {
        this.syncOffsetQuat(st.rotVec, pert.offsetQuat);
      }
    }

    // 4. Lightweight real-time geometric safety guard: optional hollow cavity + exact 15-axis cell-OBB separation + camera near guard
    this.enforceRuntimeSafety(
      layout,
      cluster,
      excludedPieceIds,
      radialShellScale,
      externalBases ? Boolean(externalBases.enforceInnerCavity) : true,
      camera,
      externalBases?.minCameraClearance ?? 4.2
    );

    // 5. Update telemetry & recovery status
    let maxLinNow = 0;
    let maxAngNowDeg = 0;
    let anyDisplaced = false;

    for (let i = 0; i < count; i++) {
      const pert = cluster.perturbations[i];
      const st = this.states[i];
      const lin = pert.offsetPos.length();
      const angDeg = THREE.MathUtils.radToDeg(st.rotVec.length());
      if (lin > maxLinNow) maxLinNow = lin;
      if (angDeg > maxAngNowDeg) maxAngNowDeg = angDeg;
      if (lin > 0.002 || angDeg > 0.1) anyDisplaced = true;
    }

    this.currentMaxLinearOffset = maxLinNow;
    this.currentMaxAngularOffsetDeg = maxAngNowDeg;
    if (maxLinNow > this.peakLinearOffset) this.peakLinearOffset = maxLinNow;
    if (maxAngNowDeg > this.peakAngularOffsetDeg) this.peakAngularOffsetDeg = maxAngNowDeg;

    this.recoveryState = anyInfluenced
      ? 'disturbing'
      : anyDisplaced
        ? 'recovering'
        : 'settled';
  }

  private syncOffsetQuat(rotVec: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const theta = rotVec.length();
    if (theta > 1e-7) {
      _rotAxisTmp.copy(rotVec).multiplyScalar(1 / theta);
      outQuat.setFromAxisAngle(_rotAxisTmp, theta);
    } else {
      outQuat.identity();
    }
  }

  /**
   * Low-cost runtime geometric safety enforcement:
   * 1. Protects the hollow dark interior cavity (both piece center & innermost real cell).
   * 2. Resolves any close pair using exact 15-axis cell-OBB SAT (only checking pairs where at least
   *    one piece is actively displaced and within broad-phase proximity), preventing interpenetration
   *    without introducing a heavy rigid-body physics engine.
   */
  private enforceRuntimeSafety(
    layout: HollowCubeClusterLayout,
    cluster: ClusterRuntimePlan,
    excludedPieceIds?: ReadonlySet<string>,
    radialShellScale = 1.0,
    enforceInnerCavity = true,
    camera?: THREE.PerspectiveCamera,
    minCameraClearance = 4.2
  ): void {
    const count = layout.slots.length;
    const cfg = this.config;
    const margin = cfg.obbSafetyMargin;
    const maxLin = cfg.maxLinearOffset;
    const minCavityR = cfg.minInnerCavityRadius * radialShellScale;
    const minCellRTarget = cfg.minInnerCellRadius * radialShellScale;

    // Quick check: if no piece is displaced at all, skip OBB guard completely (0 cost in undisturbed orbit!)
    let anyActive = false;
    for (let i = 0; i < count; i++) {
      if (excludedPieceIds && excludedPieceIds.has(layout.slots[i].pieceId)) continue;
      const p = cluster.perturbations[i];
      if (p.offsetPos.lengthSq() > 1e-7 || this.states[i].rotVec.lengthSq() > 1e-7) {
        anyActive = true;
        break;
      }
    }
    if (!anyActive) return;

    const refreshPieceCells = (i: number) => {
      const st = this.states[i];
      const pert = cluster.perturbations[i];
      st.livePos.copy(st.basePos).add(pert.offsetPos);
      st.liveQuat.copy(pert.offsetQuat).multiply(st.baseQuat).normalize();
      fillBasisFromQuaternion(st.liveQuat, this.basisCache[i]);
      const offs = layout.slots[i].localCellOffsets;
      const wcArr = this.cellWorldCache[i];
      for (let c = 0; c < offs.length; c++) {
        wcArr[c].copy(offs[c]).applyQuaternion(st.liveQuat).add(st.livePos);
      }
    };

    for (let i = 0; i < count; i++) {
      if (excludedPieceIds && excludedPieceIds.has(layout.slots[i].pieceId)) continue;
      refreshPieceCells(i);
    }

    const iters = Math.max(1, Math.round(cfg.safetyResolveIterations));

    for (let iter = 0; iter < iters; iter++) {
      let anyCorrected = false;

      // A. Hollow interior cavity guard (compact cube only) + camera near-plane safety guard (all acts)
      for (let i = 0; i < count; i++) {
        if (excludedPieceIds && excludedPieceIds.has(layout.slots[i].pieceId)) continue;
        const st = this.states[i];
        const pert = cluster.perturbations[i];
        if (pert.offsetPos.lengthSq() < 1e-7 && st.rotVec.lengthSq() < 1e-7) continue;

        if (camera) {
          const camClearZ = camera.position.z - minCameraClearance;
          if (st.livePos.z > camClearZ) {
            pert.offsetPos.z -= st.livePos.z - camClearZ;
            if (pert.linearVel.z > 0) pert.linearVel.z = 0;
            refreshPieceCells(i);
            this.safetyCorrectionsCount += 1;
            anyCorrected = true;
          }
        }

        if (!enforceInnerCavity) continue;

        const rCenter = st.livePos.length();
        if (rCenter < minCavityR && rCenter > 1e-4) {
          const push = minCavityR - rCenter;
          const invR = 1 / rCenter;
          pert.offsetPos.x += st.livePos.x * invR * push;
          pert.offsetPos.y += st.livePos.y * invR * push;
          pert.offsetPos.z += st.livePos.z * invR * push;
          const inwardVel =
            (pert.linearVel.x * st.livePos.x +
              pert.linearVel.y * st.livePos.y +
              pert.linearVel.z * st.livePos.z) *
            invR;
          if (inwardVel < 0) {
            pert.linearVel.x -= st.livePos.x * invR * inwardVel;
            pert.linearVel.y -= st.livePos.y * invR * inwardVel;
            pert.linearVel.z -= st.livePos.z * invR * inwardVel;
          }
          refreshPieceCells(i);
          this.safetyCorrectionsCount += 1;
          anyCorrected = true;
        }

        // Check innermost real cell radius
        const wcArr = this.cellWorldCache[i];
        let minCellR = Infinity;
        let minCellIdx = 0;
        for (let c = 0; c < wcArr.length; c++) {
          const cr = wcArr[c].length();
          if (cr < minCellR) {
            minCellR = cr;
            minCellIdx = c;
          }
        }
        if (minCellR < minCellRTarget && minCellR > 1e-4) {
          const push = minCellRTarget - minCellR;
          const wc = wcArr[minCellIdx];
          const invR = 1 / minCellR;
          pert.offsetPos.x += wc.x * invR * push;
          pert.offsetPos.y += wc.y * invR * push;
          pert.offsetPos.z += wc.z * invR * push;
          refreshPieceCells(i);
          this.safetyCorrectionsCount += 1;
          anyCorrected = true;
        }
      }

      // B. Pairwise exact 15-axis cell-OBB separation resolver
      for (let i = 0; i < count; i++) {
        if (excludedPieceIds && excludedPieceIds.has(layout.slots[i].pieceId)) continue;
        const stI = this.states[i];
        const pertI = cluster.perturbations[i];
        const dispI = pertI.offsetPos.lengthSq() > 1e-7 || stI.rotVec.lengthSq() > 1e-7;
        const cellsI = this.cellWorldCache[i];
        const hzI = layout.slots[i].halfThickness;

        for (let j = i + 1; j < count; j++) {
          if (excludedPieceIds && excludedPieceIds.has(layout.slots[j].pieceId)) continue;
          const stJ = this.states[j];
          const pertJ = cluster.perturbations[j];
          const dispJ = pertJ.offsetPos.lengthSq() > 1e-7 || stJ.rotVec.lengthSq() > 1e-7;
          if (!dispI && !dispJ) continue;

          // Exact bounding-sphere broad-phase early reject
          const broadLimit = this.broadRadii[i] + this.broadRadii[j] + margin;
          const bdx = stJ.livePos.x - stI.livePos.x;
          const bdy = stJ.livePos.y - stI.livePos.y;
          const bdz = stJ.livePos.z - stI.livePos.z;
          if (bdx * bdx + bdy * bdy + bdz * bdz >= broadLimit * broadLimit) continue;

          precomputePairRotation(
            this.basisCache[i],
            this.basisCache[j],
            _satScratch.R,
            _satScratch.absR
          );

          const cellsJ = this.cellWorldCache[j];
          const hzJ = layout.slots[j].halfThickness;

          let worstGap = Infinity;
          let pushX = 0;
          let pushY = 0;
          let pushZ = 0;

          for (let ci = 0; ci < cellsI.length; ci++) {
            const a = cellsI[ci];
            for (let cj = 0; cj < cellsJ.length; cj++) {
              const b = cellsJ[cj];
              const gap = evaluateCellObbSat(
                a.x,
                a.y,
                a.z,
                hzI,
                b.x,
                b.y,
                b.z,
                hzJ,
                this.basisCache[i],
                this.basisCache[j],
                _satScratch.R,
                _satScratch.absR,
                _satScratch.axisOut
              );
              if (gap < worstGap) {
                worstGap = gap;
                pushX = _satScratch.axisOut.x;
                pushY = _satScratch.axisOut.y;
                pushZ = _satScratch.axisOut.z;
              }
            }
          }

          if (worstGap < margin) {
            const pen = (margin - worstGap) * 1.04;
            // Weight resolution more heavily on the actively displaced piece while allowing natural gentle neighbor yield
            const wi = dispI ? stI.invMassLinear * (dispJ ? 1.0 : 1.35) : stI.invMassLinear * 0.45;
            const wj = dispJ ? stJ.invMassLinear * (dispI ? 1.0 : 1.35) : stJ.invMassLinear * 0.45;
            const invSum = 1 / Math.max(1e-5, wi + wj);
            const shareI = wi * invSum;
            const shareJ = wj * invSum;

            pertI.offsetPos.x -= pushX * pen * shareI;
            pertI.offsetPos.y -= pushY * pen * shareI;
            pertI.offsetPos.z -= pushZ * pen * shareI;
            pertJ.offsetPos.x += pushX * pen * shareJ;
            pertJ.offsetPos.y += pushY * pen * shareJ;
            pertJ.offsetPos.z += pushZ * pen * shareJ;

            // Clamp back inside maxLinearOffset envelope
            if (pertI.offsetPos.lengthSq() > maxLin * maxLin) {
              pertI.offsetPos.setLength(maxLin);
            }
            if (pertJ.offsetPos.lengthSq() > maxLin * maxLin) {
              pertJ.offsetPos.setLength(maxLin);
            }

            // Damp relative closing velocity along separating normal (zero bounce, smooth gliding)
            const relVx = pertJ.linearVel.x - pertI.linearVel.x;
            const relVy = pertJ.linearVel.y - pertI.linearVel.y;
            const relVz = pertJ.linearVel.z - pertI.linearVel.z;
            const closingSpeed = relVx * pushX + relVy * pushY + relVz * pushZ;
            if (closingSpeed < 0) {
              const impulse = -closingSpeed * 0.92;
              pertI.linearVel.x -= pushX * impulse * shareI;
              pertI.linearVel.y -= pushY * impulse * shareI;
              pertI.linearVel.z -= pushZ * impulse * shareI;
              pertJ.linearVel.x += pushX * impulse * shareJ;
              pertJ.linearVel.y += pushY * impulse * shareJ;
              pertJ.linearVel.z += pushZ * impulse * shareJ;
            }

            // If still actually penetrating (gap < 0) due to strong angular tilt on a long piece, softly ease rotation
            if (worstGap < 0) {
              if (stI.rotVec.lengthSq() > 1e-6) {
                stI.rotVec.multiplyScalar(0.88);
                pertI.angularVel.multiplyScalar(0.7);
                this.syncOffsetQuat(stI.rotVec, pertI.offsetQuat);
              }
              if (stJ.rotVec.lengthSq() > 1e-6) {
                stJ.rotVec.multiplyScalar(0.88);
                pertJ.angularVel.multiplyScalar(0.7);
                this.syncOffsetQuat(stJ.rotVec, pertJ.offsetQuat);
              }
            }

            refreshPieceCells(i);
            refreshPieceCells(j);
            this.safetyCorrectionsCount += 1;
            anyCorrected = true;
          }
        }
      }

      if (!anyCorrected) break;
    }
  }

  public getDiagnostics(
    layout: HollowCubeClusterLayout,
    cluster: ClusterRuntimePlan | null
  ): DisturbanceDiagnostics {
    this.ensureBuffers(layout);
    const affectedPieceIds: string[] = [];
    const displacedPieceIds: string[] = [];
    const pieces: PieceDisturbanceMetrics[] = [];

    const count = layout.slots.length;
    for (let i = 0; i < count; i++) {
      const slot = layout.slots[i];
      const st = this.states[i];
      const pert = cluster ? cluster.perturbations[i] : _zeroPerturb;
      const linOff = pert.offsetPos.length();
      const angDeg = THREE.MathUtils.radToDeg(st.rotVec.length());

      if (st.totalWeight > 0.01) {
        affectedPieceIds.push(slot.pieceId);
      }
      if (linOff > 0.005 || angDeg > 0.25) {
        displacedPieceIds.push(slot.pieceId);
      }
      if (st.totalWeight > 0.01 || linOff > 0.005 || angDeg > 0.25) {
        pieces.push({
          pieceId: slot.pieceId,
          proximityWeight: Math.round(st.proximityWeight * 1000) / 1000,
          depthWeight: Math.round(st.depthWeight * 1000) / 1000,
          totalWeight: Math.round(st.totalWeight * 1000) / 1000,
          surfaceDistCssPx: Number.isFinite(st.surfaceDistCssPx)
            ? Math.round(st.surfaceDistCssPx * 10) / 10
            : -1,
          linearOffset: Math.round(linOff * 10000) / 10000,
          angularOffsetDeg: Math.round(angDeg * 100) / 100,
          linearSpeed: Math.round(pert.linearVel.length() * 1000) / 1000,
          angularSpeedRad: Math.round(pert.angularVel.length() * 1000) / 1000,
        });
      }
    }

    pieces.sort((a, b) => b.linearOffset + b.angularOffsetDeg * 0.03 - (a.linearOffset + a.angularOffsetDeg * 0.03));

    return {
      enabled: this.enabled,
      reducedMotionSuppressed: this.reducedMotionSuppressed,
      pointerActive: this.pointerActive,
      pointerCss: this.pointerActive
        ? [Math.round(this.pointerCssX * 10) / 10, Math.round(this.pointerCssY * 10) / 10]
        : null,
      pointerSpeedCssPxPerSec: Math.round(Math.hypot(this.smoothVelCssX, this.smoothVelCssY) * 10) / 10,
      frontReferenceZ:
        this.frontReferenceZ !== null ? Math.round(this.frontReferenceZ * 1000) / 1000 : null,
      affectedPieceIds,
      displacedPieceIds,
      activePieceCount: affectedPieceIds.length,
      displacedPieceCount: displacedPieceIds.length,
      currentMaxLinearOffset: Math.round(this.currentMaxLinearOffset * 10000) / 10000,
      currentMaxAngularOffsetDeg: Math.round(this.currentMaxAngularOffsetDeg * 100) / 100,
      peakLinearOffset: Math.round(this.peakLinearOffset * 10000) / 10000,
      peakAngularOffsetDeg: Math.round(this.peakAngularOffsetDeg * 100) / 100,
      recoveryState: this.recoveryState,
      safetyCorrectionsCount: this.safetyCorrectionsCount,
      topPieces: pieces.slice(0, 8),
    };
  }

  /**
   * Projects every piece's live center & individual cell centers into Canvas CSS pixels
   * for deterministic QA verification and video choreography (dev/QA helper only).
   */
  public getPieceScreenTargets(
    layout: HollowCubeClusterLayout,
    worldPositions: readonly THREE.Vector3[],
    worldQuaternions: readonly THREE.Quaternion[],
    camera: THREE.PerspectiveCamera,
    cssWidth: number,
    cssHeight: number
  ): readonly PieceScreenTarget[] {
    camera.updateMatrixWorld();
    const pt = new THREE.Vector3();
    const out: PieceScreenTarget[] = [];

    for (let i = 0; i < layout.slots.length; i++) {
      const slot = layout.slots[i];
      const p = worldPositions[i];
      const q = worldQuaternions[i];

      pt.copy(p).project(camera);
      const cx = (pt.x * 0.5 + 0.5) * cssWidth;
      const cy = (0.5 - pt.y * 0.5) * cssHeight;

      const cellPts: (readonly [number, number, number])[] = [];
      for (const off of slot.localCellOffsets) {
        pt.copy(off).applyQuaternion(q).add(p);
        const wz = pt.z;
        pt.project(camera);
        cellPts.push([
          Math.round(((pt.x * 0.5 + 0.5) * cssWidth) * 10) / 10,
          Math.round(((0.5 - pt.y * 0.5) * cssHeight) * 10) / 10,
          Math.round(wz * 1000) / 1000,
        ]);
      }

      out.push({
        pieceId: slot.pieceId,
        role: slot.role,
        cellCount: slot.localCellOffsets.length,
        aspectRatio: slot.aspectRatio,
        centerCss: [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10],
        centerWorldZ: Math.round(p.z * 1000) / 1000,
        cellCssPoints: cellPts,
      });
    }

    return out;
  }
}
