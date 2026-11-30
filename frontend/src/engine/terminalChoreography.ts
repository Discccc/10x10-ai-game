import * as THREE from 'three';
import { BOARD_CELL_SIZE } from './boardConstruction';
import {
  CLUSTER_CONFIG,
  evaluateClusterSteadyPiece,
  ORBIT_ANGULAR_SPEED,
  quinticEase,
  solveClusterCameraDistance,
  type ClusterPerturbationLayer,
  type HollowCubeClusterLayout,
} from './floatingCluster';
import { smoothstep } from './rippleDeconstruction';
import type { TerminalExitAction } from './terminalState';

/**
 * P2.7 — Formal Terminal Spatial Choreography, Camera External Safety Envelope,
 * Orbital Unfolding & Origin Continuity REV.01.
 *
 * Strictly implements all locked visual parameters (independent of P2.6 AI 4-tier speed):
 * - A1 Helical Flyby REV.05:
 *   - nominal diameter = 3.5 cells (5.60 u), axial length = 10 cells (16.0 u)
 *   - compactness = 55%, twist = 1 turn (2π rad), cluster motion intensity = 60%
 *   - camera follow lag = 120ms, gaze follow = 85%, closeup target vertical fill = 115%,
 *     closeup target rightward offset = +10%, strict external safety margin >= 2.25 cells (3.60 u)
 * - A3 Inverse Fabrication:
 *   - duration = 650ms, start delay = 100ms, grid recovery highlight = 45%, matrix stagger = 70ms
 * - B Orbital Unfolding:
 *   - Phase 1 (Helical Flyby + Unfolding) = 1800ms
 *   - Phase 2 (RESULT_TRANSITION right-shift + panel stagger) = 1000ms (total = 2800ms)
 *   - extra unfolding rotation = 135°, result cluster horizontal center = 72%, vertical height = 72%
 *   - continuous 25s/rev orbit around live moving center
 * - D Origin Continuity REV.01:
 *   - unified Drawer Retraction = 450ms (smooth left X translation of entire panel),
 *     followed by smooth cluster recenter while orbiting continuously
 */
export const TERMINAL_CHOREOGRAPHY_CONFIG = Object.freeze({
  a1HelicalFlyby: Object.freeze({
    nominalDiameterCells: 3.5,
    nominalRadiusWorld: (3.5 * BOARD_CELL_SIZE) * 0.5, // 2.80 u
    axialLengthCells: 10.0,
    axialLengthWorld: 10.0 * BOARD_CELL_SIZE, // 16.0 u
    compactness: 0.55,
    twistTurns: 1.0,
    clusterMotionIntensity: 0.60,
    cameraFollowLagMs: 120,
    gazeFollowRatio: 0.85,
    closeupVerticalFillTarget: 1.15,
    closeupRightOffsetTarget: 0.10,
    minExternalClearanceCells: 2.25,
    minExternalClearanceWorld: 2.25 * BOARD_CELL_SIZE, // 3.60 u
    nearClipSafetyPaddingWorld: 1.5,
  }),
  a3InverseFabrication: Object.freeze({
    durationMs: 650,
    startDelayMs: 100,
    gridRecoveryHighlight: 0.45,
    matrixStaggerMs: 70,
  }),
  bOrbitalUnfolding: Object.freeze({
    phase1DurationMs: 1800,
    phase2DurationMs: 1000,
    totalDurationMs: 2800,
    extraUnfoldingRotationDeg: 135,
    resultClusterHeightRatio: 0.72,
    resultClusterScreenXRatio: 0.72,
    orbitPeriodSec: CLUSTER_CONFIG.orbitPeriodSec, // 25.0s exact main UI reuse
    panelStaggerDelayMs: 150,
  }),
  dOriginContinuity: Object.freeze({
    drawerRetractionMs: 450,
    recenterCompletionMs: 320,
  }),
  reducedMotion: Object.freeze({
    phase1DurationMs: 420,
    phase2DurationMs: 280,
    drawerRetractionMs: 180,
    recenterCompletionMs: 140,
  }),
});

export interface ExternalSafetyCheckResult {
  readonly safeCameraPos: THREE.Vector3;
  readonly clamped: boolean;
  readonly minSurfaceDistanceWorld: number;
  readonly minSurfaceDistanceCells: number;
  readonly nearestPieceIndex: number;
  readonly nearClipViolation: boolean;
  readonly interiorPenetration: boolean;
  readonly axisRadialDistanceWorld: number;
  readonly requiredAxisRadiusWorld: number;
}

export interface TerminalCameraSafetyAudit {
  readonly minSurfaceDistanceWorld: number;
  readonly minSurfaceDistanceCells: number;
  readonly requiredMinClearanceCells: number;
  readonly nearClipViolations: number;
  readonly interiorPenetrationCount: number;
  readonly safetyClampEvents: number;
  readonly safetyOverrideApplied: boolean;
  readonly peakCloseupVerticalFillRatio: number;
  readonly targetCloseupVerticalFillRatio: number;
  readonly peakCloseupHorizontalOffsetRatio: number;
  readonly targetCloseupHorizontalOffsetRatio: number;
  readonly resizeEventsHandled: number;
  readonly resultClusterMeasuredHeightRatio: number;
  readonly resultClusterMeasuredScreenXRatio: number;
}

export interface HelicalPieceSeed {
  readonly slotIndex: number;
  readonly pieceId: string;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly startEnvBoost: number;
  readonly boundingRadius: number;
  readonly strandU: number; // [-0.5, +0.5] along 10-cell helical axis
  readonly baseTheta: number; // initial azimuth around helix axis
  readonly radialLayerRatio: number; // sculpted radial stratification around 3.5-cell nominal diameter
  readonly spinAxis: THREE.Vector3;
  readonly spinDir: number;
}

export interface TerminalChoreographyStepOutput {
  readonly inverseFabricationProgress: number; // [0..1] across [100ms, 750ms]
  readonly hudFadeOpacity: number; // 1 -> 0 cleanly during Inverse Fabrication
  readonly clusterCenterX: number;
  readonly clusterCenterY: number;
  readonly clusterCenterZ: number;
  readonly galleryRevealShouldTrigger: boolean;
  readonly panelRevealShouldTrigger: boolean;
  readonly phase1Complete: boolean;
  readonly phase2Complete: boolean;
  readonly drawerComplete: boolean;
  readonly exitComplete: boolean;
  readonly isFlybyPeak: boolean;
  readonly isUnfoldingStarted: boolean;
}

const ZERO_PERTURBATION: ClusterPerturbationLayer = Object.freeze({
  offsetPos: new THREE.Vector3(0, 0, 0),
  offsetQuat: new THREE.Quaternion(),
  linearVel: new THREE.Vector3(0, 0, 0),
  angularVel: new THREE.Vector3(0, 0, 0),
});

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _projPt = new THREE.Vector3();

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

/**
 * Solves exact camera Z distance so the rotating main UI Rev.2 hollow rounded cube
 * projects to `targetHeightRatio` (72% in P2.7 RESULT_IDLE) while keeping full unclipped margins
 * when shifted right to 72% screen horizontal center across 1280×800, 1440×900, and 1920×1080.
 */
export function solveResultClusterFraming(
  layout: HollowCubeClusterLayout,
  fovDeg: number,
  aspect: number
): {
  readonly clusterCameraZ: number;
  readonly resultCameraZ: number;
  readonly resultCenterWorldX: number;
  readonly safeScreenXRatio: number;
} {
  const safeAspect = Math.max(0.8, aspect);
  const clusterCameraZ = solveClusterCameraDistance(layout, fovDeg, safeAspect);
  const targetH = TERMINAL_CHOREOGRAPHY_CONFIG.bOrbitalUnfolding.resultClusterHeightRatio;
  const targetScreenX = TERMINAL_CHOREOGRAPHY_CONFIG.bOrbitalUnfolding.resultClusterScreenXRatio;
  const targetNdcX = targetScreenX * 2 - 1; // +0.44 for 72%
  const halfTanY = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const halfTanX = halfTanY * safeAspect;

  // Binary-search exact resultCameraZ using real 100-cell corners so orbit-average projected
  // height hits exact 72.0% (and right-shifted cube at 72% X stays cleanly inside screen!)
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
  const angleSamples = 24;

  const measureAtZ = (camZ: number, centerX: number) => {
    let sumH = 0;
    let maxRightNdc = -Infinity;
    for (let a = 0; a < angleSamples; a++) {
      orbitQuat.setFromAxisAngle(layout.orbitAxis, (a / angleSamples) * Math.PI * 2);
      let minY = Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < samplePoints.length; k++) {
        rotated.copy(samplePoints[k]).applyQuaternion(orbitQuat);
        const depth = Math.max(1.0, camZ - rotated.z);
        const ndcY = rotated.y / (depth * halfTanY);
        const ndcX = (rotated.x + centerX) / (depth * halfTanX);
        if (ndcY < minY) minY = ndcY;
        if (ndcY > maxY) maxY = ndcY;
        if (ndcX > maxRightNdc) maxRightNdc = ndcX;
      }
      sumH += (maxY - minY) * 0.5;
    }
    return { avgHeightRatio: sumH / angleSamples, maxRightNdc };
  };

  let lo = layout.maxRadialExtent + 6.0;
  let hi = 95.0;
  for (let iter = 0; iter < 20; iter++) {
    const mid = (lo + hi) * 0.5;
    const centerX = targetNdcX * mid * halfTanX;
    const m = measureAtZ(mid, centerX);
    if (m.avgHeightRatio > targetH || m.maxRightNdc > 0.985) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const resultCameraZ = hi;
  const resultCenterWorldX = targetNdcX * resultCameraZ * halfTanX;
  return {
    clusterCameraZ,
    resultCameraZ,
    resultCenterWorldX,
    safeScreenXRatio: targetScreenX,
  };
}

/**
 * Pure per-frame External Safety Envelope validator & clamp.
 * Guarantees camera NEVER penetrates inside the 28-piece cluster or helix cylinder,
 * NEVER triggers near-plane clipping, and maintains >= 2.25 cells (3.60 u) surface clearance.
 * Safety strictly overrides close-up framing if any viewport/angle would intrude.
 */
export function enforceExternalCameraSafetyEnvelope(params: {
  readonly candidateCameraPos: THREE.Vector3;
  readonly clusterCenter: THREE.Vector3;
  readonly axisBottom: THREE.Vector3;
  readonly axisTop: THREE.Vector3;
  readonly piecePositions: readonly THREE.Vector3[];
  readonly pieceBoundingRadii: readonly number[];
  readonly cameraNear: number;
  readonly minExternalClearanceWorld?: number;
  readonly outSafePos?: THREE.Vector3;
}): ExternalSafetyCheckResult {
  const minClear =
    params.minExternalClearanceWorld ??
    TERMINAL_CHOREOGRAPHY_CONFIG.a1HelicalFlyby.minExternalClearanceWorld;
  const nearFloor =
    params.cameraNear + TERMINAL_CHOREOGRAPHY_CONFIG.a1HelicalFlyby.nearClipSafetyPaddingWorld;
  const safePos = (params.outSafePos ?? new THREE.Vector3()).copy(params.candidateCameraPos);

  // Compute live cluster outer envelope around the axis segment
  const seg = _tmpVecA.subVectors(params.axisTop, params.axisBottom);
  const segLenSq = Math.max(1e-6, seg.lengthSq());
  let maxRadialPieceExtent = 0;
  for (let i = 0; i < params.piecePositions.length; i++) {
    const p = params.piecePositions[i];
    const t = THREE.MathUtils.clamp(
      _tmpVecB.subVectors(p, params.axisBottom).dot(seg) / segLenSq,
      0,
      1
    );
    const closest = _tmpVecC.copy(params.axisBottom).addScaledVector(seg, t);
    const rad = p.distanceTo(closest) + params.pieceBoundingRadii[i];
    if (rad > maxRadialPieceExtent) maxRadialPieceExtent = rad;
  }

  const requiredAxisRadius = maxRadialPieceExtent + minClear;
  let clamped = false;

  const measureCurrent = () => {
    let minSurf = Infinity;
    let nearestIdx = 0;
    for (let i = 0; i < params.piecePositions.length; i++) {
      const d = safePos.distanceTo(params.piecePositions[i]) - params.pieceBoundingRadii[i];
      if (d < minSurf) {
        minSurf = d;
        nearestIdx = i;
      }
    }
    const tCam = THREE.MathUtils.clamp(
      _tmpVecB.subVectors(safePos, params.axisBottom).dot(seg) / segLenSq,
      0,
      1
    );
    const closestOnAxis = _tmpVecC.copy(params.axisBottom).addScaledVector(seg, tCam);
    const radialDist = safePos.distanceTo(closestOnAxis);
    const camInAxialSpan =
      _tmpVecB.subVectors(safePos, params.axisBottom).dot(seg) >= -minClear * Math.sqrt(segLenSq) &&
      _tmpVecB.subVectors(safePos, params.axisTop).dot(seg) <= minClear * Math.sqrt(segLenSq);
    return { minSurf, nearestIdx, radialDist, closestOnAxis: closestOnAxis.clone(), camInAxialSpan };
  };

  for (let iter = 0; iter < 5; iter++) {
    const m = measureCurrent();
    const needsSurfacePush = m.minSurf < minClear || m.minSurf < nearFloor;
    const needsRadialPush = m.camInAxialSpan && m.radialDist < requiredAxisRadius;
    if (!needsSurfacePush && !needsRadialPush) break;

    clamped = true;
    const targetClear = Math.max(minClear, nearFloor) + 0.08;
    const pushDir = new THREE.Vector3().subVectors(safePos, params.clusterCenter);
    if (pushDir.lengthSq() < 1e-4) {
      pushDir.set(0, 0.2, 1);
    }
    pushDir.normalize();

    let pushDist = 0;
    if (needsSurfacePush) {
      pushDist = Math.max(pushDist, targetClear - m.minSurf);
    }
    if (needsRadialPush) {
      pushDist = Math.max(pushDist, requiredAxisRadius - m.radialDist + 0.08);
    }
    safePos.addScaledVector(pushDir, pushDist);
  }

  const finalCheck = measureCurrent();
  return {
    safeCameraPos: safePos,
    clamped,
    minSurfaceDistanceWorld: finalCheck.minSurf,
    minSurfaceDistanceCells: finalCheck.minSurf / BOARD_CELL_SIZE,
    nearestPieceIndex: finalCheck.nearestIdx,
    nearClipViolation: finalCheck.minSurf <= params.cameraNear + 0.25,
    interiorPenetration:
      finalCheck.minSurf <= 0 ||
      (finalCheck.camInAxialSpan && finalCheck.radialDist < maxRadialPieceExtent),
    axisRadialDistanceWorld: finalCheck.radialDist,
    requiredAxisRadiusWorld: requiredAxisRadius,
  };
}

/**
 * Runtime controller driving P2.7 Phase 1 (`TERMINAL_ASCENSION`), Phase 2 (`RESULT_TRANSITION`),
 * `RESULT_IDLE` continuous 25s orbit at 72%/72%, and `RESULT_EXIT_TRANSITION` (450ms Drawer Retraction
 * + smooth recenter) on the EXACT 28 persistent PieceEntity objects.
 */
export class TerminalChoreographyPlan {
  public readonly reducedMotion: boolean;
  public readonly phase1DurationSec: number;
  public readonly phase2DurationSec: number;
  public readonly totalDurationSec: number;
  public readonly panelStaggerDelaySec: number;
  public readonly drawerRetractionSec: number;
  public readonly recenterCompletionSec: number;

  public readonly layout: HollowCubeClusterLayout;
  public readonly seeds: readonly HelicalPieceSeed[];
  public readonly startCamPos: THREE.Vector3;
  public readonly startLookAt: THREE.Vector3;

  // Live viewport-adaptive framing (recomputed cleanly by handleResize without resetting clock!)
  public aspect: number;
  public fovDeg: number;
  public clusterCameraZ: number;
  public resultCameraZ: number;
  public resultCenterWorldX: number;
  public safeScreenXRatio: number;

  // Live simulation clocks (independent of P2.6 aiSpeed!)
  public phase1ElapsedSec = 0;
  public phase2ElapsedSec = 0;
  public exitElapsedSec = 0;
  public orbitAngle = 0;
  public microTime = 0;
  public activeExitAction: TerminalExitAction | null = null;
  private exitStartCenterX = 0;
  private exitStartCamZ = 0;

  // Smoothly lagged camera runtime state (120ms follow lag + 85% gaze follow)
  public readonly liveCamPos = new THREE.Vector3();
  public readonly liveLookAt = new THREE.Vector3();
  public readonly liveClusterCenter = new THREE.Vector3();
  private readonly livePiecePosScratch: THREE.Vector3[];
  private readonly livePieceQuatScratch: THREE.Quaternion[];
  private readonly pieceRadii: number[];
  private readonly axisBottomScratch = new THREE.Vector3();
  private readonly axisTopScratch = new THREE.Vector3();
  private readonly desiredCamPosScratch = new THREE.Vector3();
  private readonly desiredLookAtScratch = new THREE.Vector3();
  private readonly steadyPosScratch = new THREE.Vector3();
  private readonly steadyQuatScratch = new THREE.Quaternion();

  // Camera safety & framing live audit accumulators
  private minSurfaceDistanceWorld = Infinity;
  private nearClipViolations = 0;
  private interiorPenetrationCount = 0;
  private safetyClampEvents = 0;
  private peakCloseupVerticalFillRatio = 0;
  private peakCloseupHorizontalOffsetRatio = 0;
  private resizeEventsHandled = 0;
  private resultClusterMeasuredHeightRatio = 0;
  private resultClusterMeasuredScreenXRatio = 0;

  // Peak vertical ascent height of helix center before gliding into (0, 0, 0)
  private readonly peakAscentY = 20.0;

  constructor(params: {
    readonly layout: HollowCubeClusterLayout;
    readonly pieceIds: readonly string[];
    readonly startPositions: readonly THREE.Vector3[];
    readonly startQuaternions: readonly THREE.Quaternion[];
    readonly startEnvBoosts: readonly number[];
    readonly pieceBoundingRadii: readonly number[];
    readonly startCamPos: THREE.Vector3;
    readonly startLookAt: THREE.Vector3;
    readonly aspect: number;
    readonly fovDeg: number;
    readonly reducedMotion: boolean;
  }) {
    this.layout = params.layout;
    this.reducedMotion = params.reducedMotion;
    this.startCamPos = params.startCamPos.clone();
    this.startLookAt = params.startLookAt.clone();
    this.liveCamPos.copy(params.startCamPos);
    this.liveLookAt.copy(params.startLookAt);
    this.aspect = params.aspect;
    this.fovDeg = params.fovDeg;

    const rm = TERMINAL_CHOREOGRAPHY_CONFIG.reducedMotion;
    const bCfg = TERMINAL_CHOREOGRAPHY_CONFIG.bOrbitalUnfolding;
    const dCfg = TERMINAL_CHOREOGRAPHY_CONFIG.dOriginContinuity;

    this.phase1DurationSec = (params.reducedMotion ? rm.phase1DurationMs : bCfg.phase1DurationMs) / 1000;
    this.phase2DurationSec = (params.reducedMotion ? rm.phase2DurationMs : bCfg.phase2DurationMs) / 1000;
    this.totalDurationSec = this.phase1DurationSec + this.phase2DurationSec;
    this.panelStaggerDelaySec = (params.reducedMotion ? 40 : bCfg.panelStaggerDelayMs) / 1000;
    this.drawerRetractionSec = (params.reducedMotion ? rm.drawerRetractionMs : dCfg.drawerRetractionMs) / 1000;
    this.recenterCompletionSec = (params.reducedMotion ? rm.recenterCompletionMs : dCfg.recenterCompletionMs) / 1000;

    const framing = solveResultClusterFraming(params.layout, params.fovDeg, params.aspect);
    this.clusterCameraZ = framing.clusterCameraZ;
    this.resultCameraZ = framing.resultCameraZ;
    this.resultCenterWorldX = framing.resultCenterWorldX;
    this.safeScreenXRatio = framing.safeScreenXRatio;

    // Order all 28 pieces smoothly around their perimeter azimuth & corner height into an organic rising helical strand
    const count = params.pieceIds.length;
    const indices = Array.from({ length: count }, (_, i) => i);
    indices.sort((a, b) => {
      const pa = params.startPositions[a];
      const pb = params.startPositions[b];
      const angA = Math.atan2(pa.z, pa.x);
      const angB = Math.atan2(pb.z, pb.x);
      if (Math.abs(angA - angB) > 1e-4) return angA - angB;
      return pa.y - pb.y;
    });

    const rankByIndex = new Int32Array(count);
    for (let rank = 0; rank < count; rank++) {
      rankByIndex[indices[rank]] = rank;
    }

    const seeds: HelicalPieceSeed[] = new Array(count);
    const liveScratch: THREE.Vector3[] = new Array(count);
    const liveQuatScratch: THREE.Quaternion[] = new Array(count);
    const radii: number[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const pos = params.startPositions[i];
      const id = params.pieceIds[i];
      const rankNorm = count > 1 ? rankByIndex[i] / (count - 1) : 0.5;
      // Distribute across [-0.5, +0.5] along 10-cell helical axis; slight deterministic stratification avoids co-planar clumping
      const jitterU = (deterministicUnit(id, 701) - 0.5) * 0.035;
      const strandU = THREE.MathUtils.clamp(rankNorm - 0.5 + jitterU, -0.5, 0.5);
      const baseTheta = Math.atan2(pos.z, pos.x);
      // Compactness 55% => disciplined outer/inner cylindrical layering around 3.5-cell nominal diameter
      const layerNoise = (deterministicUnit(id, 709) - 0.5) * 0.44;
      const radialLayerRatio = 1.0 + layerNoise * (1 - TERMINAL_CHOREOGRAPHY_CONFIG.a1HelicalFlyby.compactness * 0.5);

      const spinAxis = new THREE.Vector3(
        deterministicUnit(id, 719) - 0.5,
        0.55 + deterministicUnit(id, 727) * 0.65,
        deterministicUnit(id, 733) - 0.5
      ).normalize();

      seeds[i] = {
        slotIndex: i,
        pieceId: id,
        startPos: pos.clone(),
        startQuat: params.startQuaternions[i].clone().normalize(),
        startEnvBoost: params.startEnvBoosts[i],
        boundingRadius: params.pieceBoundingRadii[i],
        strandU,
        baseTheta,
        radialLayerRatio,
        spinAxis,
        spinDir: i % 2 === 0 ? 1 : -1,
      };
      liveScratch[i] = pos.clone();
      liveQuatScratch[i] = params.startQuaternions[i].clone();
      radii[i] = params.pieceBoundingRadii[i];
    }

    this.seeds = seeds;
    this.livePiecePosScratch = liveScratch;
    this.livePieceQuatScratch = liveQuatScratch;
    this.pieceRadii = radii;
  }

  /**
   * Recomputes viewport-dependent result framing & flyby horizontal framing WITHOUT resetting
   * animation clocks, camera damping, or helical trajectory (handles dynamic mid-animation resize!).
   */
  public handleResize(aspect: number, fovDeg: number): void {
    this.aspect = Math.max(0.8, aspect);
    this.fovDeg = fovDeg;
    const framing = solveResultClusterFraming(this.layout, this.fovDeg, this.aspect);
    this.clusterCameraZ = framing.clusterCameraZ;
    this.resultCameraZ = framing.resultCameraZ;
    this.resultCenterWorldX = framing.resultCenterWorldX;
    this.safeScreenXRatio = framing.safeScreenXRatio;
    this.resizeEventsHandled += 1;
  }

  public startExitTransition(action: TerminalExitAction): void {
    this.activeExitAction = action;
    this.exitElapsedSec = 0;
    this.exitStartCenterX = this.liveClusterCenter.x;
    this.exitStartCamZ = this.liveCamPos.z;
  }

  /**
   * Advances Phase 1 (`TERMINAL_ASCENSION`: 0..1800ms):
   * - Continuous 3-component Helical Flyby REV.05 (immediate vertical pull + centripetal radial draw + 1-turn swirl)
   * - Smooth 135° Orbital Unfolding straight into exact main UI Rev.2 hollow rounded cube at 1800ms
   * - Continuous follow camera (120ms lag, 85% gaze follow) with live External Safety Envelope
   */
  public stepPhase1(
    dt: number,
    camera: THREE.PerspectiveCamera,
    writePiece: (index: number, pos: THREE.Vector3, quat: THREE.Quaternion, envBoost: number) => void
  ): TerminalChoreographyStepOutput {
    const a1 = TERMINAL_CHOREOGRAPHY_CONFIG.a1HelicalFlyby;
    const a3 = TERMINAL_CHOREOGRAPHY_CONFIG.a3InverseFabrication;
    const bCfg = TERMINAL_CHOREOGRAPHY_CONFIG.bOrbitalUnfolding;

    this.phase1ElapsedSec = Math.min(this.phase1DurationSec, this.phase1ElapsedSec + dt);
    if (this.phase1DurationSec - this.phase1ElapsedSec < 1e-6) {
      this.phase1ElapsedSec = this.phase1DurationSec;
    }
    const tSec = this.phase1ElapsedSec;
    const p = this.phase1DurationSec > 0 ? THREE.MathUtils.clamp(tSec / this.phase1DurationSec, 0, 1) : 1;

    // 1. Advance live 25s orbit clock + exact 135° extra unfolding angular impulse across unfolding window [0.58, 1.0]
    if (!this.reducedMotion) {
      const orbitAwaken = smoothstep(0.45, 0.92, p);
      let omega = ORBIT_ANGULAR_SPEED * orbitAwaken;
      const unfoldStart = 0.56;
      const unfoldEnd = 1.0;
      if (p > unfoldStart && p < unfoldEnd) {
        // Raised cosine window whose integral over [unfoldStart, unfoldEnd] equals exact 135° (3π/4 rad)
        const uUnfold = (p - unfoldStart) / (unfoldEnd - unfoldStart);
        const extraRad = THREE.MathUtils.degToRad(bCfg.extraUnfoldingRotationDeg);
        const windowDurSec = Math.max(0.05, (unfoldEnd - unfoldStart) * this.phase1DurationSec);
        const bellRate = (extraRad / windowDurSec) * (1 - Math.cos(2 * Math.PI * uUnfold));
        omega += bellRate;
      }
      this.orbitAngle += omega * dt;
      this.microTime += dt;
    }

    // 2. Live moving cluster center: rises cleanly from y=0 -> peakAscentY (~52% of Phase 1), then glides into (0, 0, 0)
    const riseCurve = Math.sin(Math.pow(p, 0.82) * Math.PI);
    const centerY = this.reducedMotion ? 4.0 * Math.sin(p * Math.PI) : this.peakAscentY * Math.pow(Math.max(0, riseCurve), 0.88);
    // Subtle organic lateral curve before settling strictly to X = 0 at 1800ms
    const centerX = this.reducedMotion ? 0 : Math.sin(p * Math.PI) * 0.85 * (1 - smoothstep(0.68, 1.0, p));
    const centerZ = this.reducedMotion ? 0 : -Math.sin(p * Math.PI) * 1.4 * (1 - smoothstep(0.65, 1.0, p));
    this.liveClusterCenter.set(centerX, centerY, centerZ);

    // 3. Evaluate all 28 real pieces simultaneously (ZERO horizontal pre-alignment pause!)
    const formBlend = smoothstep(0.0, 0.46, p);
    const formEase = 1 - Math.pow(1 - formBlend, 2.35);
    const unfoldBlend = quinticEase(smoothstep(0.56, 1.0, p));
    const helixEnvelope = Math.sin(Math.min(1, p / 0.96) * Math.PI);

    const nominalR = a1.nominalRadiusWorld; // 2.80 u (3.5 cells diameter)
    const axialLen = a1.axialLengthWorld; // 16.0 u (10 cells height)
    const swirlTurnRad = Math.PI * 2 * a1.twistTurns; // 1 full turn
    const globalSwirl = this.reducedMotion ? 0 : p * Math.PI * 2 * (0.95 * a1.clusterMotionIntensity + 0.45);
    const microBlend = smoothstep(0.72, 1.0, p);

    for (let i = 0; i < this.seeds.length; i++) {
      const seed = this.seeds[i];
      const slot = this.layout.slots[i];

      // Exact target Rev.2 hollow cube pose in cluster-local space
      evaluateClusterSteadyPiece(
        slot,
        ZERO_PERTURBATION,
        this.layout.orbitAxis,
        this.orbitAngle,
        this.microTime,
        microBlend,
        this.reducedMotion,
        this.steadyPosScratch,
        this.steadyQuatScratch
      );
      this.steadyPosScratch.add(this.liveClusterCenter);

      // Continuous 3-component Helical Flyby REV.05 position (vertical pull + centripetal radial draw + tangential swirl)
      const startR = Math.max(0.5, Math.hypot(seed.startPos.x, seed.startPos.z));
      const targetHelixR = nominalR * seed.radialLayerRatio;
      const liveR = THREE.MathUtils.lerp(startR, targetHelixR, formEase);

      // Tangential swirl: continuous 1-turn twist along axial strand + live spin
      const liveTheta =
        seed.baseTheta +
        swirlTurnRad * (seed.strandU + 0.5) * formEase +
        globalSwirl * (0.65 + 0.35 * formEase);

      // Vertical pull: all 28 pieces immediately ascend together into the 10-cell slender strand
      const strandLocalY = seed.strandU * axialLen * (0.28 + 0.72 * formEase);
      const liftStartWeight = 1 - formEase;
      const helixX = this.liveClusterCenter.x + Math.cos(liveTheta) * liveR;
      const helixZ = this.liveClusterCenter.z + Math.sin(liveTheta) * liveR;
      const helixY =
        seed.startPos.y * liftStartWeight + (this.liveClusterCenter.y + strandLocalY) * (1 - liftStartWeight * 0.92);

      // Smooth C2 blend from live rising helix -> live rotating Rev.2 hollow rounded cube (0.0000 u seam at p=1!)
      _tmpVecA.set(helixX, helixY, helixZ);
      _tmpVecA.lerp(this.steadyPosScratch, unfoldBlend);

      // Continuous sculptural tumble during ascent, unfolding smoothly into exact Rev.2 shell orientation
      const spinAngle = this.reducedMotion
        ? 0
        : seed.spinDir * a1.clusterMotionIntensity * Math.PI * 1.15 * formEase * (1 - unfoldBlend * 0.45);
      _tmpQuatA.setFromAxisAngle(seed.spinAxis, spinAngle);
      _tmpQuatB.copy(seed.startQuat).premultiply(_tmpQuatA).normalize();
      _tmpQuatB.slerp(this.steadyQuatScratch, quinticEase(smoothstep(0.42, 1.0, p))).normalize();

      const envBoost = this.reducedMotion
        ? 0
        : Math.max(seed.startEnvBoost * (1 - smoothstep(0, 0.2, p)), helixEnvelope * 0.24);

      this.livePiecePosScratch[i].copy(_tmpVecA);
      this.livePieceQuatScratch[i].copy(_tmpQuatB);
      writePiece(i, _tmpVecA, _tmpQuatB, envBoost);
    }

    // 4. Camera follow + External Cinematic Flyby Close-Up (115% vertical fill, +10% right offset)
    const halfTanY = Math.tan(THREE.MathUtils.degToRad(this.fovDeg * 0.5));
    const halfTanX = halfTanY * this.aspect;
    // Distance yielding ~115% vertical fill of the 16u + piece radius (~17.4u) elongated helix
    const effectiveHelixSpanY = axialLen + 1.4;
    const flybyDistIdeal = effectiveHelixSpanY / (2 * halfTanY * a1.closeupVerticalFillTarget);
    // Keep camera strictly outside the helix on an external sweeping arc
    const flybyPeakWeight = Math.sin(smoothstep(0.18, 0.86, p) * Math.PI);
    const camSettle = quinticEase(smoothstep(0.0, 1.0, p));

    // Smooth sweeping crane arc from high oblique gameplay camera -> external close-up flyby -> front hero gallery camera
    const baseCamX = THREE.MathUtils.lerp(this.startCamPos.x, 0, camSettle);
    const baseCamY =
      THREE.MathUtils.lerp(this.startCamPos.y, 0, Math.pow(camSettle, 0.85)) +
      this.liveClusterCenter.y * 0.34 * flybyPeakWeight;
    const flybyAzimuth = (0.34 - p * 0.34) * (this.reducedMotion ? 0.2 : 1.0);
    const desiredDist = THREE.MathUtils.lerp(
      this.startCamPos.distanceTo(this.startLookAt),
      this.resultCameraZ,
      camSettle
    );
    const blendedDist = THREE.MathUtils.lerp(desiredDist, flybyDistIdeal, flybyPeakWeight * 0.85);

    this.desiredCamPosScratch.set(
      baseCamX + Math.sin(flybyAzimuth) * blendedDist * 0.28 * flybyPeakWeight,
      THREE.MathUtils.lerp(baseCamY, this.liveClusterCenter.y + 1.2, flybyPeakWeight * 0.62),
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(this.startCamPos.z, this.resultCameraZ, camSettle),
        this.liveClusterCenter.z + Math.cos(flybyAzimuth) * blendedDist,
        flybyPeakWeight * 0.82
      )
    );

    // Gaze follow (85%) + +10% rightward cluster framing offset during close-up flyby (look slightly left of cluster!)
    const rightOffsetWorld =
      a1.closeupRightOffsetTarget * 2 * blendedDist * halfTanX * flybyPeakWeight;
    const targetLookX =
      THREE.MathUtils.lerp(this.startLookAt.x, 0, camSettle) +
      (this.liveClusterCenter.x * a1.gazeFollowRatio - rightOffsetWorld) * (1 - smoothstep(0.82, 1.0, p));
    const targetLookY =
      THREE.MathUtils.lerp(this.startLookAt.y, 0, camSettle) +
      this.liveClusterCenter.y * a1.gazeFollowRatio * (1 - smoothstep(0.84, 1.0, p));
    const targetLookZ = THREE.MathUtils.lerp(this.startLookAt.z, 0, camSettle);
    this.desiredLookAtScratch.set(targetLookX, targetLookY, targetLookZ);

    // 120ms exponential camera follow lag (tightening gently at Phase 1 end for exact 0-jump Phase 2 handoff)
    const lagSec = Math.max(0.02, a1.cameraFollowLagMs / 1000);
    const endSnapTighten = smoothstep(0.84, 1.0, p);
    const alpha = this.reducedMotion
      ? 1
      : THREE.MathUtils.lerp(1 - Math.exp(-dt / lagSec), 1.0, endSnapTighten * 0.85);

    this.liveCamPos.lerp(this.desiredCamPosScratch, alpha);
    this.liveLookAt.lerp(this.desiredLookAtScratch, alpha);

    // Enforce exact Phase 1 end camera pose at p = 1.0 for seamless Phase 2 handoff
    if (p >= 0.999) {
      this.liveCamPos.set(0, 0, this.resultCameraZ);
      this.liveLookAt.set(0, 0, 0);
    }

    // Live per-frame External Safety Envelope (strictly overrides framing if needed!)
    const halfAxial = axialLen * 0.5 * (1 - unfoldBlend * 0.45);
    this.axisBottomScratch.set(this.liveClusterCenter.x, this.liveClusterCenter.y - halfAxial, this.liveClusterCenter.z);
    this.axisTopScratch.set(this.liveClusterCenter.x, this.liveClusterCenter.y + halfAxial, this.liveClusterCenter.z);

    const safety = enforceExternalCameraSafetyEnvelope({
      candidateCameraPos: this.liveCamPos,
      clusterCenter: this.liveClusterCenter,
      axisBottom: this.axisBottomScratch,
      axisTop: this.axisTopScratch,
      piecePositions: this.livePiecePosScratch,
      pieceBoundingRadii: this.pieceRadii,
      cameraNear: camera.near,
      outSafePos: this.liveCamPos,
    });

    if (safety.minSurfaceDistanceWorld < this.minSurfaceDistanceWorld) {
      this.minSurfaceDistanceWorld = safety.minSurfaceDistanceWorld;
    }
    if (safety.nearClipViolation) this.nearClipViolations += 1;
    if (safety.interiorPenetration) this.interiorPenetrationCount += 1;
    if (safety.clamped) this.safetyClampEvents += 1;

    camera.position.copy(this.liveCamPos);
    camera.lookAt(this.liveLookAt);
    camera.updateMatrixWorld();

    // Measure actual projected cluster vertical fill & horizontal offset during flyby window for honest audit
    if (p >= 0.35 && p <= 0.78) {
      const proj = this.measureProjectedClusterBounds(camera);
      if (proj.heightRatio > this.peakCloseupVerticalFillRatio) {
        this.peakCloseupVerticalFillRatio = proj.heightRatio;
      }
      if (proj.centerOffsetX > this.peakCloseupHorizontalOffsetRatio) {
        this.peakCloseupHorizontalOffsetRatio = proj.centerOffsetX;
      }
    }

    // 5. A3 Inverse Fabrication schedule: 100ms delay, 650ms duration (scaled down only under reduced motion)
    const invDelaySec = (this.reducedMotion ? 30 : a3.startDelayMs) / 1000;
    const invDurSec = (this.reducedMotion ? 220 : a3.durationMs) / 1000;
    const inverseFabricationProgress = THREE.MathUtils.clamp((tSec - invDelaySec) / invDurSec, 0, 1);
    const hudFadeOpacity = 1 - smoothstep(0.0, 0.55, inverseFabricationProgress);

    return {
      inverseFabricationProgress,
      hudFadeOpacity,
      clusterCenterX: this.liveClusterCenter.x,
      clusterCenterY: this.liveClusterCenter.y,
      clusterCenterZ: this.liveClusterCenter.z,
      galleryRevealShouldTrigger: p >= 0.62,
      panelRevealShouldTrigger: false,
      phase1Complete: this.phase1ElapsedSec >= this.phase1DurationSec,
      phase2Complete: false,
      drawerComplete: false,
      exitComplete: false,
      isFlybyPeak: p >= 0.48 && p <= 0.62,
      isUnfoldingStarted: p >= 0.56,
    };
  }

  /**
   * Advances Phase 2 (`RESULT_TRANSITION`: 1800..2800ms, 1000ms):
   * Shifts the already-reconstructed main UI Rev.2 hollow rounded cube smoothly from center -> 72% screen X
   * at 72% viewport height while orbiting continuously around its live moving center at 25s/rev.
   */
  public stepPhase2(
    dt: number,
    camera: THREE.PerspectiveCamera,
    writePiece: (index: number, pos: THREE.Vector3, quat: THREE.Quaternion, envBoost: number) => void
  ): TerminalChoreographyStepOutput {
    this.phase2ElapsedSec = Math.min(this.phase2DurationSec, this.phase2ElapsedSec + dt);
    if (this.phase2DurationSec - this.phase2ElapsedSec < 1e-6) {
      this.phase2ElapsedSec = this.phase2DurationSec;
    }
    const p = this.phase2DurationSec > 0 ? THREE.MathUtils.clamp(this.phase2ElapsedSec / this.phase2DurationSec, 0, 1) : 1;

    if (!this.reducedMotion) {
      this.orbitAngle += ORBIT_ANGULAR_SPEED * dt;
      this.microTime += dt;
    }

    const shiftEase = quinticEase(p);
    const liveCenterX = this.resultCenterWorldX * shiftEase;
    this.liveClusterCenter.set(liveCenterX, 0, 0);

    this.liveCamPos.set(0, 0, this.resultCameraZ);
    this.liveLookAt.set(0, 0, 0);
    camera.position.copy(this.liveCamPos);
    camera.lookAt(this.liveLookAt);
    camera.updateMatrixWorld();

    this.evaluateCubeAtCenter(liveCenterX, writePiece);
    this.recordSteadySafetyAndProjection(camera, p >= 0.98);

    return {
      inverseFabricationProgress: 1,
      hudFadeOpacity: 0,
      clusterCenterX: liveCenterX,
      clusterCenterY: 0,
      clusterCenterZ: 0,
      galleryRevealShouldTrigger: true,
      panelRevealShouldTrigger: this.phase2ElapsedSec >= this.panelStaggerDelaySec,
      phase1Complete: true,
      phase2Complete: this.phase2ElapsedSec >= this.phase2DurationSec,
      drawerComplete: false,
      exitComplete: false,
      isFlybyPeak: false,
      isUnfoldingStarted: true,
    };
  }

  /**
   * Advances `RESULT_IDLE`: exact main UI Rev.2 hollow rounded cube at 72% X / 72% height,
   * orbiting continuously around its live center `(resultCenterWorldX, 0, 0)` at 25s/rev.
   */
  public stepResultIdle(
    dt: number,
    camera: THREE.PerspectiveCamera,
    writePiece: (index: number, pos: THREE.Vector3, quat: THREE.Quaternion, envBoost: number) => void
  ): TerminalChoreographyStepOutput {
    if (!this.reducedMotion) {
      this.orbitAngle += ORBIT_ANGULAR_SPEED * dt;
      this.microTime += dt;
    }

    const liveCenterX = this.resultCenterWorldX;
    this.liveClusterCenter.set(liveCenterX, 0, 0);
    this.liveCamPos.set(0, 0, this.resultCameraZ);
    this.liveLookAt.set(0, 0, 0);
    camera.position.copy(this.liveCamPos);
    camera.lookAt(this.liveLookAt);
    camera.updateMatrixWorld();

    this.evaluateCubeAtCenter(liveCenterX, writePiece);
    this.recordSteadySafetyAndProjection(camera, true);

    return {
      inverseFabricationProgress: 1,
      hudFadeOpacity: 0,
      clusterCenterX: liveCenterX,
      clusterCenterY: 0,
      clusterCenterZ: 0,
      galleryRevealShouldTrigger: true,
      panelRevealShouldTrigger: true,
      phase1Complete: true,
      phase2Complete: true,
      drawerComplete: false,
      exitComplete: false,
      isFlybyPeak: false,
      isUnfoldingStarted: true,
    };
  }

  /**
   * Advances `RESULT_EXIT_TRANSITION` (`Origin Continuity REV.01`):
   * 1. `0 .. 450ms`: Unified Drawer Retraction (entire left panel slides smoothly off-screen left)
   *    while cube begins gentle anticipatory recenter (`0% -> 28%`).
   * 2. `450 .. 770ms`: Smooth recenter completion (`28% -> 100%`) back to `(0, 0, 0)` & `clusterCameraZ`
   *    while orbiting continuously at 25s/rev, ready for 0.0000 u handoff into Play Again / Change Mode / Return to Origin!
   */
  public stepExitTransition(
    dt: number,
    camera: THREE.PerspectiveCamera,
    writePiece: (index: number, pos: THREE.Vector3, quat: THREE.Quaternion, envBoost: number) => void
  ): TerminalChoreographyStepOutput {
    const totalExitSec = this.drawerRetractionSec + this.recenterCompletionSec;
    this.exitElapsedSec = Math.min(totalExitSec, this.exitElapsedSec + dt);
    if (totalExitSec - this.exitElapsedSec < 1e-6) {
      this.exitElapsedSec = totalExitSec;
    }

    if (!this.reducedMotion) {
      this.orbitAngle += ORBIT_ANGULAR_SPEED * dt;
      this.microTime += dt;
    }

    // Smooth single C2 recenter curve starting gently during drawer slide and completing cleanly right after 450ms
    const recenterP = totalExitSec > 0 ? THREE.MathUtils.clamp(this.exitElapsedSec / totalExitSec, 0, 1) : 1;
    const recenterEase = quinticEase(smoothstep(0.18, 1.0, recenterP));
    const liveCenterX = THREE.MathUtils.lerp(this.exitStartCenterX, 0, recenterEase);
    const liveCamZ = THREE.MathUtils.lerp(this.exitStartCamZ, this.clusterCameraZ, recenterEase);

    this.liveClusterCenter.set(liveCenterX, 0, 0);
    this.liveCamPos.set(0, 0, liveCamZ);
    this.liveLookAt.set(0, 0, 0);
    camera.position.copy(this.liveCamPos);
    camera.lookAt(this.liveLookAt);
    camera.updateMatrixWorld();

    this.evaluateCubeAtCenter(liveCenterX, writePiece);

    return {
      inverseFabricationProgress: 1,
      hudFadeOpacity: 0,
      clusterCenterX: liveCenterX,
      clusterCenterY: 0,
      clusterCenterZ: 0,
      galleryRevealShouldTrigger: true,
      panelRevealShouldTrigger: true,
      phase1Complete: true,
      phase2Complete: true,
      drawerComplete: this.exitElapsedSec >= this.drawerRetractionSec,
      exitComplete: this.exitElapsedSec >= totalExitSec,
      isFlybyPeak: false,
      isUnfoldingStarted: true,
    };
  }

  private evaluateCubeAtCenter(
    centerX: number,
    writePiece: (index: number, pos: THREE.Vector3, quat: THREE.Quaternion, envBoost: number) => void
  ): void {
    const { slots, orbitAxis } = this.layout;
    for (let i = 0; i < slots.length; i++) {
      evaluateClusterSteadyPiece(
        slots[i],
        ZERO_PERTURBATION,
        orbitAxis,
        this.orbitAngle,
        this.microTime,
        1.0,
        this.reducedMotion,
        this.steadyPosScratch,
        this.steadyQuatScratch
      );
      this.steadyPosScratch.x += centerX;
      this.livePiecePosScratch[i].copy(this.steadyPosScratch);
      this.livePieceQuatScratch[i].copy(this.steadyQuatScratch);
      writePiece(i, this.steadyPosScratch, this.steadyQuatScratch, 0);
    }
  }

  private recordSteadySafetyAndProjection(
    camera: THREE.PerspectiveCamera,
    measureResultFraming: boolean
  ): void {
    let minSurf = Infinity;
    for (let i = 0; i < this.livePiecePosScratch.length; i++) {
      const d = this.liveCamPos.distanceTo(this.livePiecePosScratch[i]) - this.pieceRadii[i];
      if (d < minSurf) minSurf = d;
    }
    if (minSurf < this.minSurfaceDistanceWorld) {
      this.minSurfaceDistanceWorld = minSurf;
    }
    if (minSurf <= camera.near + 0.25) this.nearClipViolations += 1;
    if (minSurf <= 0) this.interiorPenetrationCount += 1;

    if (measureResultFraming) {
      const proj = this.measureProjectedClusterBounds(camera);
      this.resultClusterMeasuredHeightRatio = proj.heightRatio;
      this.resultClusterMeasuredScreenXRatio = proj.centerScreenX;
    }
  }

  private measureProjectedClusterBounds(camera: THREE.PerspectiveCamera): {
    readonly heightRatio: number;
    readonly centerScreenX: number;
    readonly centerOffsetX: number;
  } {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < this.livePiecePosScratch.length; i++) {
      const p = this.livePiecePosScratch[i];
      const q = this.livePieceQuatScratch[i];
      const slot = this.layout.slots[i];
      const hz = slot.halfThickness;
      for (let c = 0; c < slot.localCellOffsets.length; c++) {
        const off = slot.localCellOffsets[c];
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sy = -1; sy <= 1; sy += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
              _projPt
                .set(off.x + sx * 0.47, off.y + sy * 0.47, off.z + sz * hz)
                .applyQuaternion(q)
                .add(p)
                .project(camera);
              if (_projPt.y < minY) minY = _projPt.y;
              if (_projPt.y > maxY) maxY = _projPt.y;
              if (_projPt.x < minX) minX = _projPt.x;
              if (_projPt.x > maxX) maxX = _projPt.x;
            }
          }
        }
      }
    }
    const heightRatio = Math.max(0, (maxY - minY) * 0.5);
    const centerNdcX = (minX + maxX) * 0.5;
    const centerScreenX = (centerNdcX + 1) * 0.5;
    return {
      heightRatio,
      centerScreenX,
      centerOffsetX: centerScreenX - 0.5,
    };
  }

  public getCameraSafetyAudit(): TerminalCameraSafetyAudit {
    const a1 = TERMINAL_CHOREOGRAPHY_CONFIG.a1HelicalFlyby;
    const r3 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);
    return {
      minSurfaceDistanceWorld: r3(this.minSurfaceDistanceWorld),
      minSurfaceDistanceCells: r3(this.minSurfaceDistanceWorld / BOARD_CELL_SIZE),
      requiredMinClearanceCells: a1.minExternalClearanceCells,
      nearClipViolations: this.nearClipViolations,
      interiorPenetrationCount: this.interiorPenetrationCount,
      safetyClampEvents: this.safetyClampEvents,
      safetyOverrideApplied: this.safetyClampEvents > 0,
      peakCloseupVerticalFillRatio: r3(this.peakCloseupVerticalFillRatio),
      targetCloseupVerticalFillRatio: a1.closeupVerticalFillTarget,
      peakCloseupHorizontalOffsetRatio: r3(this.peakCloseupHorizontalOffsetRatio),
      targetCloseupHorizontalOffsetRatio: a1.closeupRightOffsetTarget,
      resizeEventsHandled: this.resizeEventsHandled,
      resultClusterMeasuredHeightRatio: r3(this.resultClusterMeasuredHeightRatio),
      resultClusterMeasuredScreenXRatio: r3(this.resultClusterMeasuredScreenXRatio),
    };
  }
}
