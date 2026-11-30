import * as THREE from 'three';
import { BOARD_SIZE, type BlueprintPiece } from './wallBlueprint';
import { CELL_SIZE } from './polyominoGeometry';
import { smoothstep } from './rippleDeconstruction';
import type { Phase2PerimeterSlot } from './modeSelection';
import type { ClusterSlotDefinition } from './floatingCluster';
import { auditClusterObbSafety, CELL_OBB_HALF_XY } from './spatialDisturbance';

/**
 * Phase 2.1 — Board Construction & Differential Landing Configuration.
 *
 * Strictly separates:
 * - CONFIRMED design parameters:
 *   - 10×10 logical grid, 11 horizontal + 11 vertical = 22 unique equidistant grid lines, 100 empty cells.
 *   - 28 original blueprint pieces reused (24 edge pieces + 4 corner stabilizers: TL P02, TR P10, BL P24, BR P21).
 *   - 12 opposing edge pairs triggering independent parallel resonance strictly after both opposing pieces finish landing.
 *   - `matrixActivationDurationMs = 1000` (exact 1000ms for full-grid ignition, 100-cell growth & material settling).
 *   - Differential Landing applies STRICTLY to the 28 peripheral board-construction pieces (NEVER to gameplay placement
 *     or 400ms AI Impulse Transfer!).
 * - TENTATIVE engineering parameters (first-pass visual & timing calibration; explicitly marked tentative):
 *   - `boardCellSize = 1.60` (16×16 world board footprint centered inside ±11.15 perimeter)
 *   - `landingPhaseTargetMs = 2000`, `landingDelayWindowMs = 1020`, `landingRandomness = 0.85`
 *   - `pieceDropDurationMinMs = 360`, `pieceDropDurationMaxMs = 620`
 *   - `landingAllocation = { A: 14, B: 8, C: 4, D: 2 }` (4 Type-C flips strictly 1 per edge)
 *   - `pairResonanceDurationMs = 480`, `pairPostLandBeatMs = 40`
 *   - First-pass symmetric deduplicated 12-pair -> 22-line mapping (kept strictly independent from Phase 2 elimination groups)
 */
export const BOARD_CONSTRUCTION_CONFIG = Object.freeze({
  confirmed: Object.freeze({
    gridSize: BOARD_SIZE, // 10
    horizontalLineCount: BOARD_SIZE + 1, // 11
    verticalLineCount: BOARD_SIZE + 1, // 11
    totalGridLineCount: (BOARD_SIZE + 1) * 2, // 22
    cellCount: BOARD_SIZE * BOARD_SIZE, // 100
    opposingPairCount: 12,
    cornerPieceIds: Object.freeze({
      TL: 'P02',
      TR: 'P10',
      BL: 'P24',
      BR: 'P21',
    }),
    matrixActivationDurationMs: 1000,
    differentialLandingScope: 'PHASE_2_1_PERIPHERAL_ONLY' as const,
  }),
  tentative: Object.freeze({
    boardCellSize: 1.6,
    boardPlaneY: 0.0,
    gridLineWidth: 0.032,
    gridLineActiveWidthMultiplier: 2.35,
    gridLineHorizontalY: 0.008,
    gridLineVerticalY: 0.011,
    cellPlateSize: 1.46,
    cellPlateDepth: 0.056,
    cellPlateBevelSize: 0.024,
    cellPlateBevelThickness: 0.018,
    cellFinalCenterY: -0.046,
    cellBirthCenterY: -0.24,
    cellBirthScaleXZ: 0.06,
    cellBirthScaleY: 0.24,
    cellGrowthDirection: 'center-out' as const,
    landingPhaseTargetMs: 1850,
    landingDelayWindowMs: 1160,
    landingOpeningClusterPower: 1.48,
    landingRandomness: 0.85,
    pieceDropDurationMinMs: 360,
    pieceDropDurationMaxMs: 620,
    landingAllocation: Object.freeze({
      A: 14,
      B: 8,
      C: 4,
      D: 2,
    }),
    typeAPreHeightRange: Object.freeze([2.15, 3.25] as const),
    typeABounceHeightRange: Object.freeze([0.075, 0.135] as const),
    typeADropEndRatio: 0.76,
    typeBPreHeightRange: Object.freeze([2.25, 3.35] as const),
    typeBEdgeCantDegRange: Object.freeze([14.0, 18.5] as const),
    typeBEdgeContactRatio: 0.66,
    typeCPreHeightRange: Object.freeze([3.85, 4.45] as const),
    typeCFlipRad: Math.PI * 2, // Exact 360° 3D rigid-body flip (zero continuous rolling)
    typeCFlipCompleteRatio: 0.86,
    typeDPreHeightRange: Object.freeze([2.35, 3.15] as const),
    typeDYawOffsetDegRange: Object.freeze([15.0, 19.5] as const),
    typeDYawContactRatio: 0.64,
    contactRippleDurationMs: 280,
    contactFlashDurationMs: 210,
    pairPostLandBeatMs: 40,
    pairResonanceDurationMs: 480,
    pairLeanInwardDist: 0.24,
    pairLeanTiltRad: 0.055,
    reducedMotionLandingScale: 0.28,
    reducedMotionResonanceScale: 0.34,
    reducedMotionActivationMs: 320,
  }),
});

export const BOARD_GRID_SIZE = BOARD_CONSTRUCTION_CONFIG.confirmed.gridSize;
export const BOARD_CELL_SIZE = BOARD_CONSTRUCTION_CONFIG.tentative.boardCellSize;
export const BOARD_TOTAL_SPAN = BOARD_GRID_SIZE * BOARD_CELL_SIZE; // 16.0
export const BOARD_HALF_SPAN = BOARD_TOTAL_SPAN * 0.5; // 8.0

/**
 * Phase 2.1 Rev.1 (Task A) — Controlled Rest Orientation & Dual-Pose Configuration.
 *
 * Strictly separates:
 * - CONFIRMED locked parameters (from user P2.1 Rev.1 task & 2026-11-25 latest handoff):
 *   - `elongatedMaxDeg = 15` (strictly tighter than historical 45° hard ceiling, which MUST NOT be used)
 *   - `normalMaxDeg = 30`
 *   - `compactMaxDeg = 40`
 *   - `participationRatio = 0.75` (75%)
 *   - Pure planar yaw around board normal (+Y), zero piece-center translation, 28 original pieces preserved.
 * - TENTATIVE engineering choices (explicitly reported in P2.1 Rev.1 acceptance report):
 *   - Deterministic seed `20261125` (zero per-frame randomization).
 *   - Denominator = all 28 peripheral pieces (`21 / 28 = 75.00%`), stratified cleanly so BOTH
 *     edge resonance units (`18 / 24 = 75.00%`: TOP 5, RIGHT 4, BOTTOM 5, LEFT 4) and
 *     corner stabilizers (`3 / 4 = 75.00%`: TL P02, TR P10, BL P24; BR P21 holds 0° neutral heading
 *     for future gyroscope/compute activation) independently satisfy 75.00%.
 *   - Shape classification thresholds based on real bounding box & aspect ratio:
 *     - `elongated`: `aspectRatio >= 2.0` (6 pieces: P01, P03, P04, P06, P17, P18) -> max ±15°
 *     - `normal`: `aspectRatio < 2.0 && maxSpan >= 3` (8 pieces: P08, P09, P11, P14, P15, P16, P19, P23) -> max ±30°
 *     - `compact`: `aspectRatio < 2.0 && maxSpan <= 2` (14 pieces: 2×2 & 1×1 including 4 corners) -> max ±40°
 *   - Non-zero deadzones (`7.5° / 12.0° / 16.0°`) so selected randomized pieces never appear accidentally straight.
 *   - Corner cap `30.0°` (strictly inside `±40°` compact cap) to preserve corner telemetry projection clarity.
 *   - Calibration completes within confirmed `260ms` A Magnetic Alignment window; recovery restores exact original restOrientation.
 */
export const PERIPHERAL_ORIENTATION_CONFIG = Object.freeze({
  confirmed: Object.freeze({
    elongatedMaxDeg: 15.0,
    normalMaxDeg: 30.0,
    compactMaxDeg: 40.0,
    participationRatio: 0.75,
    rotationAxis: 'BOARD_NORMAL_Y' as const,
  }),
  tentative: Object.freeze({
    seed: 20261125,
    denominatorScope: 'ALL_28_STRATIFIED_18_EDGE_3_CORNER' as const,
    elongatedMinAspect: 2.0,
    normalMinMaxSpan: 3,
    elongatedMinActiveDeg: 7.5,
    normalMinActiveDeg: 12.0,
    compactMinActiveDeg: 16.0,
    angleUtilizationMaxRatio: 0.96,
    cornerMaxDegCap: 30.0,
    edgeSideQuotas: Object.freeze({
      TOP: 5,
      RIGHT: 4,
      BOTTOM: 5,
      LEFT: 4,
    }),
    participatingCornerZones: Object.freeze(['TL', 'TR', 'BL'] as const),
    calibrationDurationMs: 260, // Matches confirmed A Magnetic Alignment 260ms window (zero extra wait)
    recoveryDurationMs: 360,
    reducedMotionCalibrationDurationMs: 90,
    reducedMotionRecoveryDurationMs: 110,
    auxiliaryVibeAmpDeg: 2.4,
    auxiliaryVibeDurationMs: 340,
  }),
});

export type PieceShapeCategory = 'elongated' | 'normal' | 'compact';
export type PeripheralPosePhase = 'rest' | 'calibrating' | 'regular' | 'recovering';

export interface PieceShapeClassification {
  readonly category: PieceShapeCategory;
  readonly bboxCols: number;
  readonly bboxRows: number;
  readonly maxSpan: number;
  readonly minSpan: number;
  readonly aspectRatio: number;
  readonly cellCount: number;
  readonly fillRatio: number;
  readonly maxAllowedDeg: number;
  readonly minActiveDeg: number;
}

export interface PeripheralOrientationRecord {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly role: Phase2PerimeterSlot['role'];
  readonly zone: Phase2PerimeterSlot['zone'];
  readonly orderInZone: number;
  readonly shape: PieceShapeClassification;
  readonly participatesInRandom: boolean;
  readonly regularResonanceOrientation: THREE.Quaternion;
  readonly restOrientation: THREE.Quaternion;
  readonly restYawRad: number;
  readonly restYawDeg: number;
}

export interface PeripheralPosePieceAudit {
  readonly pieceId: string;
  readonly role: Phase2PerimeterSlot['role'];
  readonly zone: Phase2PerimeterSlot['zone'];
  readonly orderInZone: number;
  readonly shapeCategory: PieceShapeCategory;
  readonly bbox: string;
  readonly aspectRatio: number;
  readonly cellCount: number;
  readonly maxAllowedDeg: number;
  readonly participatesInRandom: boolean;
  readonly regularResonanceQuat: readonly [number, number, number, number];
  readonly restQuat: readonly [number, number, number, number];
  readonly restYawDeg: number;
  readonly liveYawDeg: number;
  readonly posePhase: PeripheralPosePhase;
  readonly isAuxiliaryVibrating: boolean;
  readonly centerPosError: number;
  readonly errorFromRegularDeg: number;
  readonly errorFromRestDeg: number;
  readonly withinAngleCap: boolean;
  readonly minBoardClearance: number;
}

export interface PeripheralPoseDiagnostics {
  readonly totalPieces: number;
  readonly participatingCount: number;
  readonly participationRatio: number;
  readonly edgeTotal: number;
  readonly edgeParticipatingCount: number;
  readonly cornerTotal: number;
  readonly cornerParticipatingCount: number;
  readonly denominatorScope: string;
  readonly seed: number;
  readonly categoryCounts: Readonly<Record<PieceShapeCategory, number>>;
  readonly allWithinAngleCaps: boolean;
  readonly maxCenterPosError: number;
  readonly maxRestRecoveryErrorDeg: number;
  readonly minBoardClearance: number;
  readonly obbOverlappingPiecePairs: number;
  readonly minObbSurfaceGap: number;
  readonly minObbPair: readonly [string, string] | null;
  readonly diagnosticCycle: {
    readonly active: boolean;
    readonly stage: 'idle' | 'rest_hold' | 'calibrating' | 'regular_hold' | 'recovering' | 'completed';
    readonly elapsedMs: number;
    readonly primaryPieceIds: readonly string[];
    readonly auxiliaryPieceIds: readonly string[];
    readonly maxPrimaryCalibrationErrorDeg: number;
    readonly maxPrimaryRecoveryErrorDeg: number;
    readonly auxiliaryStraightenedAny: boolean;
  };
  readonly pieces: readonly PeripheralPosePieceAudit[];
}

export type DifferentialLandingBehavior = 'A' | 'B' | 'C' | 'D';
export type GridLineAxis = 'vertical' | 'horizontal';

export interface LogicalBoardCoord {
  readonly row: number;
  readonly col: number;
}

export interface BoardCoordinateVerification {
  readonly valid: boolean;
  readonly checkedCells: number;
  readonly maxRoundTripError: number;
  readonly outOfBoundsRejected: boolean;
  readonly horizontalLineCount: number;
  readonly verticalLineCount: number;
  readonly lineSpacing: number;
  readonly maxSpacingError: number;
  readonly boardHalfSpan: number;
}

export interface DifferentialLandingProfile {
  readonly pieceId: string;
  readonly slotIndex: number;
  readonly role: Phase2PerimeterSlot['role'];
  readonly zone: Phase2PerimeterSlot['zone'];
  readonly orderInZone: number;
  readonly behavior: DifferentialLandingBehavior;
  readonly stagingPos: THREE.Vector3;
  readonly stagingQuat: THREE.Quaternion;
  readonly finalPos: THREE.Vector3;
  /** P2.1 Rev.1 dual-pose rest orientation (naturally achieved at end of Differential Landing) */
  readonly finalQuat: THREE.Quaternion;
  readonly regularResonanceQuat: THREE.Quaternion;
  readonly restQuat: THREE.Quaternion;
  readonly restYawDeg: number;
  readonly shapeCategory: PieceShapeCategory;
  readonly participatesInRandom: boolean;
  readonly delaySec: number;
  readonly durationSec: number;
  readonly landEndSec: number;
  readonly bouncePeakY: number;
  readonly edgeCantRad: number;
  readonly edgeCantAxis: THREE.Vector3;
  readonly edgeFootprintHalfSpan: number;
  readonly flipAxis: THREE.Vector3;
  readonly flipClearanceRadius: number;
  readonly yawOffsetRad: number;
  readonly contactRingRadius: number;
}

export interface OpposingResonancePair {
  readonly pairId: string;
  readonly axis: GridLineAxis; // 'vertical' = TOP<->BOTTOM drawing vertical X-fixed lines; 'horizontal' = LEFT<->RIGHT drawing horizontal Z-fixed lines
  readonly index: number; // 0..5
  readonly slotIndexA: number;
  readonly slotIndexB: number;
  readonly pieceIdA: string;
  readonly pieceIdB: string;
  readonly zoneA: 'TOP' | 'LEFT';
  readonly zoneB: 'BOTTOM' | 'RIGHT';
  readonly inwardDirA: THREE.Vector3;
  readonly inwardDirB: THREE.Vector3;
  readonly exclusiveLineIndices: readonly number[];
  readonly sharedCenterLineIndex: number | null; // 5 for pairs 2 & 3 (trigger-once deduplicated!)
}

export interface GridLineOwnership {
  readonly lineId: string;
  readonly axis: GridLineAxis;
  readonly index: number; // 0..10
  readonly worldCoord: number; // fixed X for vertical line, fixed Z for horizontal line
  readonly ownerPairIndex: number; // 0..11 inside opposingPairs
  readonly secondaryPairIndex: number | null; // for shared center line 5
  readonly triggerSec: number;
  readonly drawStartSec: number;
  readonly drawEndSec: number;
  readonly isOuterFrame: boolean;
}

export interface BoardConstructionPieceTrack {
  readonly profile: DifferentialLandingProfile;
  readonly startPos: THREE.Vector3;
  readonly startQuat: THREE.Quaternion;
  readonly delaySec: number;
  readonly durationSec: number;
  readonly landEndSec: number;
  readonly contactTimeSec: number;
}

export interface OpposingPairRuntime {
  readonly pair: OpposingResonancePair;
  readonly triggerSec: number;
  readonly resonanceEndSec: number;
  readonly landEndASec: number;
  readonly landEndBSec: number;
  readonly ownsSharedCenterLine: boolean;
}

export interface BoardConstructionPlan {
  readonly reducedMotion: boolean;
  readonly pieceTracks: readonly BoardConstructionPieceTrack[];
  readonly pairRuntimes: readonly OpposingPairRuntime[];
  readonly lineOwnerships: readonly GridLineOwnership[];
  readonly firstPieceLandStartSec: number;
  readonly lastPieceLandEndSec: number;
  readonly firstPairTriggerSec: number;
  readonly lastPairResonanceEndSec: number;
  readonly activationStartSec: number;
  readonly activationDurationSec: number;
  readonly totalDurationSec: number;
  elapsed: number;
  standbyTime: number;
}

export interface BoardConstructionDiagnostics {
  readonly active: boolean;
  readonly phase: 'IDLE' | 'DIFFERENTIAL_LANDING' | 'OPPOSING_RESONANCE' | 'MATRIX_ACTIVATION' | 'BOARD_STANDBY';
  readonly elapsedMs: number;
  readonly totalDurationMs: number;
  readonly activationStartMs: number;
  readonly activationDurationMs: number;
  readonly activationProgress: number;
  readonly behaviorCounts: Readonly<Record<DifferentialLandingBehavior, number>>;
  readonly typeCEdgeZones: readonly string[];
  readonly landedPieceCount: number;
  readonly triggeredPairCount: number;
  readonly completedPairCount: number;
  readonly activeGridLineCount: number;
  readonly completedGridLineCount: number;
  readonly visibleCellCount: number;
  readonly fullyGrownCellCount: number;
  readonly parallelOverlapMs: number;
  readonly allPairsObeyPostLandGate: boolean;
  readonly firstPairTriggerMs: number;
  readonly lastPieceLandEndMs: number;
  readonly maxFinalPosError: number;
  readonly maxFinalQuatErrorDeg: number;
  readonly pairTimeline: readonly {
    readonly pairId: string;
    readonly pieceIdA: string;
    readonly pieceIdB: string;
    readonly landEndAMs: number;
    readonly landEndBMs: number;
    readonly triggerMs: number;
    readonly resonanceEndMs: number;
    readonly gateDeltaMs: number;
    readonly lineIndices: readonly number[];
  }[];
  readonly pieceProfiles: readonly {
    readonly pieceId: string;
    readonly role: string;
    readonly zone: string;
    readonly behavior: DifferentialLandingBehavior;
    readonly stagingHeightY: number;
    readonly delayMs: number;
    readonly durationMs: number;
    readonly landEndMs: number;
    readonly bouncePeakY: number;
    readonly edgeCantDeg: number;
    readonly flipDeg: number;
    readonly yawOffsetDeg: number;
  }[];
}

/** Deterministic FNV-1a unit hash in [0, 1). */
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

/** Deterministic world coordinate for grid boundary line `index ∈ [0, 10]`. */
export function gridLineIndexToWorldCoord(index: number): number {
  return -BOARD_HALF_SPAN + index * BOARD_CELL_SIZE;
}

/**
 * Deterministic canonical mapping: logical `(row, col) ∈ [0..9]×[0..9]` -> world XZ cell center.
 * Independent of camera angle: `row 0` is `-Z` (top), `row 9` is `+Z` (bottom),
 * `col 0` is `-X` (left), `col 9` is `+X` (right), matching Python `board[row][col]`.
 */
export function logicalToWorldCellCenter(
  row: number,
  col: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const x = -BOARD_HALF_SPAN + (col + 0.5) * BOARD_CELL_SIZE;
  const z = -BOARD_HALF_SPAN + (row + 0.5) * BOARD_CELL_SIZE;
  return out.set(x, BOARD_CONSTRUCTION_CONFIG.tentative.boardPlaneY, z);
}

/**
 * Deterministic inverse mapping: world `(x, z)` -> logical `(row, col) ∈ [0..9]×[0..9]` or `null` outside board.
 */
export function worldToLogicalCell(x: number, z: number): LogicalBoardCoord | null {
  const eps = 1e-6;
  if (
    x < -BOARD_HALF_SPAN - eps ||
    x > BOARD_HALF_SPAN + eps ||
    z < -BOARD_HALF_SPAN - eps ||
    z > BOARD_HALF_SPAN + eps
  ) {
    return null;
  }
  const col = Math.min(
    BOARD_GRID_SIZE - 1,
    Math.max(0, Math.floor((x + BOARD_HALF_SPAN) / BOARD_CELL_SIZE))
  );
  const row = Math.min(
    BOARD_GRID_SIZE - 1,
    Math.max(0, Math.floor((z + BOARD_HALF_SPAN) / BOARD_CELL_SIZE))
  );
  return { row, col };
}

/** Verifies deterministic 10×10 board coordinate mapping and equidistant 22-line grid integrity. */
export function verifyBoardCoordinateMapping(): BoardCoordinateVerification {
  let maxRoundTripError = 0;
  let checkedCells = 0;
  const tmp = new THREE.Vector3();

  for (let row = 0; row < BOARD_GRID_SIZE; row++) {
    for (let col = 0; col < BOARD_GRID_SIZE; col++) {
      logicalToWorldCellCenter(row, col, tmp);
      const back = worldToLogicalCell(tmp.x, tmp.z);
      checkedCells += 1;
      if (!back || back.row !== row || back.col !== col) {
        maxRoundTripError = Infinity;
      } else {
        const expectedX = -BOARD_HALF_SPAN + (col + 0.5) * BOARD_CELL_SIZE;
        const expectedZ = -BOARD_HALF_SPAN + (row + 0.5) * BOARD_CELL_SIZE;
        const err = Math.hypot(tmp.x - expectedX, tmp.z - expectedZ);
        if (err > maxRoundTripError) maxRoundTripError = err;
      }
    }
  }

  const outOfBoundsRejected =
    worldToLogicalCell(-BOARD_HALF_SPAN - 0.05, 0) === null &&
    worldToLogicalCell(BOARD_HALF_SPAN + 0.05, 0) === null &&
    worldToLogicalCell(0, -BOARD_HALF_SPAN - 0.05) === null &&
    worldToLogicalCell(0, BOARD_HALF_SPAN + 0.05) === null;

  let maxSpacingError = 0;
  for (let i = 0; i < BOARD_GRID_SIZE; i++) {
    const d = gridLineIndexToWorldCoord(i + 1) - gridLineIndexToWorldCoord(i);
    const err = Math.abs(d - BOARD_CELL_SIZE);
    if (err > maxSpacingError) maxSpacingError = err;
  }

  return {
    valid:
      checkedCells === 100 &&
      maxRoundTripError < 1e-9 &&
      outOfBoundsRejected &&
      maxSpacingError < 1e-9,
    checkedCells,
    maxRoundTripError,
    outOfBoundsRejected,
    horizontalLineCount: BOARD_CONSTRUCTION_CONFIG.confirmed.horizontalLineCount,
    verticalLineCount: BOARD_CONSTRUCTION_CONFIG.confirmed.verticalLineCount,
    lineSpacing: BOARD_CELL_SIZE,
    maxSpacingError,
    boardHalfSpan: BOARD_HALF_SPAN,
  };
}

/**
 * Classifies a real polyomino Piece strictly from its geometric bounding box, aspect ratio,
 * and spatial footprint, binding it to the locked P2.1 Rev.1 rest-angle limits:
 * - `elongated` (`aspect >= 2.0`): max ±15° (strictly tighter than historical 45° cap)
 * - `normal` (`aspect < 2.0 && maxSpan >= 3`): max ±30°
 * - `compact` (`aspect < 2.0 && maxSpan <= 2`): max ±40°
 */
export function classifyPieceShape(piece: BlueprintPiece): PieceShapeClassification {
  const conf = PERIPHERAL_ORIENTATION_CONFIG.confirmed;
  const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;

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
  const bboxRows = maxR - minR + 1;
  const bboxCols = maxC - minC + 1;
  const maxSpan = Math.max(bboxCols, bboxRows);
  const minSpan = Math.min(bboxCols, bboxRows);
  const aspectRatio = Math.round((maxSpan / Math.max(1, minSpan)) * 1000) / 1000;
  const cellCount = piece.cells.length;
  const fillRatio = Math.round((cellCount / Math.max(1, bboxCols * bboxRows)) * 1000) / 1000;

  if (aspectRatio >= tent.elongatedMinAspect) {
    return {
      category: 'elongated',
      bboxCols,
      bboxRows,
      maxSpan,
      minSpan,
      aspectRatio,
      cellCount,
      fillRatio,
      maxAllowedDeg: conf.elongatedMaxDeg,
      minActiveDeg: tent.elongatedMinActiveDeg,
    };
  }
  if (maxSpan >= tent.normalMinMaxSpan) {
    return {
      category: 'normal',
      bboxCols,
      bboxRows,
      maxSpan,
      minSpan,
      aspectRatio,
      cellCount,
      fillRatio,
      maxAllowedDeg: conf.normalMaxDeg,
      minActiveDeg: tent.normalMinActiveDeg,
    };
  }
  return {
    category: 'compact',
    bboxCols,
    bboxRows,
    maxSpan,
    minSpan,
    aspectRatio,
    cellCount,
    fillRatio,
    maxAllowedDeg: conf.compactMaxDeg,
    minActiveDeg: tent.compactMinActiveDeg,
  };
}

/**
 * Generates deterministic, geometrically safe dual-pose orientation records
 * (`regularResonanceOrientation` & `restOrientation`) for all 28 peripheral pieces.
 *
 * Guarantees:
 * - Zero movement of any piece center (preserves all 28 original positions & 12 opposing pairs).
 * - Exact 75.00% participation (`21 / 28`, stratified `18 / 24` edges + `3 / 4` corners).
 * - Strict adherence to `±15°` (elongated), `±30°` (normal), `±40°` (compact) caps.
 * - Non-zero minimum deadzones so selected randomized pieces visibly break mechanical alignment.
 * - Pure planar yaw around board normal `+Y` (stable seating on reference plane).
 */
export function buildControlledRestOrientations(
  perimeterSlots: readonly Phase2PerimeterSlot[],
  pieces: readonly BlueprintPiece[]
): readonly PeripheralOrientationRecord[] {
  const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;
  const seed = tent.seed;
  const pieceById = new Map(pieces.map((p) => [p.id, p]));

  // 1. Stratified deterministic selection:
  //    - 18/24 edge pieces (TOP: 5, RIGHT: 4, BOTTOM: 5, LEFT: 4) = 75.00% of edges
  //    - 3/4 corner pieces (TL P02, TR P10, BL P24; BR P21 holds 0° neutral heading) = 75.00% of corners
  //    - Total: 21/28 = 75.00% of all peripheral pieces
  const selectedIds = new Set<string>();
  const edgeZones = ['TOP', 'RIGHT', 'BOTTOM', 'LEFT'] as const;
  for (const zone of edgeZones) {
    const quota = tent.edgeSideQuotas[zone];
    const inZone = perimeterSlots
      .filter((s) => s.zone === zone)
      .sort((a, b) => deterministicUnit(a.pieceId, seed + 17) - deterministicUnit(b.pieceId, seed + 17));
    for (let k = 0; k < quota && k < inZone.length; k++) {
      selectedIds.add(inZone[k].pieceId);
    }
  }
  const cornerZoneSet = new Set<string>(tent.participatingCornerZones);
  for (const s of perimeterSlots) {
    if (s.role === 'corner' && cornerZoneSet.has(s.zone)) {
      selectedIds.add(s.pieceId);
    }
  }

  // 2. Assign deterministic planar yaw offsets strictly inside [minActiveDeg, capDeg]
  //    with balanced alternating signs along each edge to avoid uniform "domino lean".
  const upVec = new THREE.Vector3(0, 1, 0);
  const records: PeripheralOrientationRecord[] = new Array(perimeterSlots.length);

  for (let i = 0; i < perimeterSlots.length; i++) {
    const slot = perimeterSlots[i];
    const piece = pieceById.get(slot.pieceId)!;
    const shape = classifyPieceShape(piece);
    const participatesInRandom = selectedIds.has(slot.pieceId);
    const regularResonanceOrientation = slot.targetQuat.clone().normalize();

    let restYawDeg = 0;
    if (participatesInRandom) {
      const uMag = deterministicUnit(slot.pieceId, seed + 73);
      const upperDeg =
        slot.role === 'corner'
          ? Math.min(shape.maxAllowedDeg, tent.cornerMaxDegCap)
          : shape.maxAllowedDeg * tent.angleUtilizationMaxRatio;
      const magDeg = THREE.MathUtils.lerp(shape.minActiveDeg, upperDeg, uMag);

      let sign = 1;
      if (slot.role === 'corner') {
        sign = slot.zone === 'TL' ? 1 : slot.zone === 'TR' ? -1 : 1;
      } else {
        const baseSign =
          (slot.orderInZone % 2 === 0 ? 1 : -1) *
          (slot.zone === 'TOP' || slot.zone === 'RIGHT' ? 1 : -1);
        const organicFlip = deterministicUnit(slot.pieceId, seed + 131) < 0.28 ? -1 : 1;
        sign = baseSign * organicFlip;
      }

      // Hard clamp strictly within locked category cap
      restYawDeg = THREE.MathUtils.clamp(
        Math.round(magDeg * sign * 100) / 100,
        -shape.maxAllowedDeg,
        shape.maxAllowedDeg
      );
    }

    const restYawRad = THREE.MathUtils.degToRad(restYawDeg);
    const restOrientation =
      Math.abs(restYawRad) > 1e-7
        ? new THREE.Quaternion()
            .setFromAxisAngle(upVec, restYawRad)
            .multiply(regularResonanceOrientation)
            .normalize()
        : regularResonanceOrientation.clone();

    records[i] = {
      pieceId: slot.pieceId,
      slotIndex: slot.slotIndex,
      role: slot.role,
      zone: slot.zone,
      orderInZone: slot.orderInZone,
      shape,
      participatesInRandom,
      regularResonanceOrientation,
      restOrientation,
      restYawRad,
      restYawDeg,
    };
  }

  return records;
}

/**
 * Computes exact flat XZ footprint extents AND exact perpendicular clearance spans for rotated
 * pieces under Type B edge-first cant and Type C 360° rigid-body flip (guaranteeing minRelY >= 0).
 */
function computePieceFlatExtents(
  piece: BlueprintPiece,
  targetQuat: THREE.Quaternion,
  cantAxis?: THREE.Vector3,
  cantRad?: number,
  flipAxis?: THREE.Vector3
): {
  readonly halfX: number;
  readonly halfZ: number;
  readonly maxRadial: number;
  readonly exactCantHalfSpan: number;
  readonly exactFlipClearance: number;
} {
  let sumX = 0;
  let sumY = 0;
  for (const { row, col } of piece.cells) {
    sumX += col + 0.5;
    sumY += BOARD_SIZE - 1 - row + 0.5;
  }
  const cx = sumX / piece.cells.length;
  const cy = sumY / piece.cells.length;

  let maxAbsX = 0.5;
  let maxAbsZ = 0.5;
  let maxRadial = 0.7;
  let maxCantDropRatio = 0.5;
  let maxFlipPerp = 0.7;
  const v = new THREE.Vector3();
  const cantSign = cantRad !== undefined && cantRad < 0 ? -1 : 1;

  for (const { row, col } of piece.cells) {
    const lx = (col + 0.5 - cx) * CELL_SIZE;
    const ly = (BOARD_SIZE - 1 - row + 0.5 - cy) * CELL_SIZE;
    for (const sx of [-0.471, 0.471]) {
      for (const sy of [-0.471, 0.471]) {
        // Test bottom-face vertices (z = 0 in local extrusion space -> y = 0 after flatUpQuat)
        v.set(lx + sx, ly + sy, 0).applyQuaternion(targetQuat);
        if (Math.abs(v.x) > maxAbsX) maxAbsX = Math.abs(v.x);
        if (Math.abs(v.z) > maxAbsZ) maxAbsZ = Math.abs(v.z);
        const r = Math.hypot(v.x, v.z);
        if (r > maxRadial) maxRadial = r;

        if (cantAxis) {
          // Under Rodrigues rotation by cantRad around horizontal unit axis u=(ux, 0, uz),
          // y' = (u × p)_y * sin(cantRad) = (uz * px - ux * pz) * sin(cantRad).
          // Lowest corner has the most negative y', so lift = max(-(uz*px - ux*pz) * sign(cantRad)) * sin(|cantRad|).
          const crossY = cantAxis.z * v.x - cantAxis.x * v.z;
          const dropLever = -crossY * cantSign;
          if (dropLever > maxCantDropRatio) maxCantDropRatio = dropLever;
        }
        if (flipAxis) {
          // Perpendicular distance to horizontal flipAxis in XZ plane
          const along = v.x * flipAxis.x + v.z * flipAxis.z;
          const perp = Math.hypot(v.x - flipAxis.x * along, v.z - flipAxis.z * along);
          if (perp > maxFlipPerp) maxFlipPerp = perp;
        }
      }
    }
  }

  return {
    halfX: maxAbsX,
    halfZ: maxAbsZ,
    maxRadial,
    exactCantHalfSpan: maxCantDropRatio,
    exactFlipClearance: maxFlipPerp + 0.24,
  };
}

/**
 * Deterministically assigns the 4 Differential Landing physical behaviors (`A:14, B:8, C:4, D:2`)
 * across all 28 peripheral pieces:
 * - Type C (4): strictly 1 compact piece on each of the 4 edges (`TOP`, `RIGHT`, `BOTTOM`, `LEFT`)
 *   performing a full 360° 3D rigid-body flip with wide neighbor clearance.
 * - Type D (2): 2 elongated pieces on complementary edges performing damped heading/yaw alignment.
 * - Type B (8): 6 edge pieces + 2 diagonal corners (`TL`, `BR`) performing edge-first contact + posture leveling.
 * - Type A (14): direct gravity drop + at most ONE crisp minimal rigid micro-bounce.
 *
 * Also computes each piece's elevated `stagingPos` & `stagingQuat` so `PHASE2_HANDOFF` hovers
 * cleanly in pre-landing poise and transitions to `BOARD_CONSTRUCTING` with 0.0000 u teleport!
 */
export function assignDifferentialLandingProfiles(
  perimeterSlots: readonly Phase2PerimeterSlot[],
  pieces: readonly BlueprintPiece[],
  orientationRecords?: readonly PeripheralOrientationRecord[]
): readonly DifferentialLandingProfile[] {
  const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
  const pieceById = new Map(pieces.map((p) => [p.id, p]));
  const orientations =
    orientationRecords ?? buildControlledRestOrientations(perimeterSlots, pieces);
  const behaviorBySlot = new Array<DifferentialLandingBehavior>(perimeterSlots.length).fill('A');

  const edgeZones = ['TOP', 'RIGHT', 'BOTTOM', 'LEFT'] as const;
  // Use regular orientation for consistent A/B/C/D role allocation (preserving exact P2.1 A14/B8/C4/D2 piece IDs!)
  const extentsBySlot = perimeterSlots.map((slot) =>
    computePieceFlatExtents(pieceById.get(slot.pieceId)!, slot.targetQuat)
  );

  // 1. Pick strictly 4 Type-C pieces (1 per edge): prefer compact asymmetric 2–3 cell pieces
  // so every 360° 3D rigid-body flip has a clearly legible tumbling silhouette AND wide neighbor clearance.
  for (const zone of edgeZones) {
    const candidates = perimeterSlots
      .filter((s) => s.zone === zone)
      .sort((a, b) => {
        const pa = pieceById.get(a.pieceId)!;
        const pb = pieceById.get(b.pieceId)!;
        const scoreLen = (n: number) => (n >= 2 && n <= 3 ? 0 : n === 1 ? 1 : 2);
        const sa = scoreLen(pa.cells.length);
        const sb = scoreLen(pb.cells.length);
        if (sa !== sb) return sa - sb;
        if (pa.cells.length !== pb.cells.length) return pa.cells.length - pb.cells.length;
        const ra = extentsBySlot[a.slotIndex].maxRadial;
        const rb = extentsBySlot[b.slotIndex].maxRadial;
        if (Math.abs(ra - rb) > 0.05) return ra - rb;
        return deterministicUnit(a.pieceId, 911) - deterministicUnit(b.pieceId, 911);
      });
    if (candidates[0]) {
      behaviorBySlot[candidates[0].slotIndex] = 'C';
    }
  }

  // 2. Pick strictly 2 Type-D pieces (1 on RIGHT, 1 on LEFT — preferring elongated pieces so heading correction reads crisply)
  for (const zone of ['RIGHT', 'LEFT'] as const) {
    const candidates = perimeterSlots
      .filter((s) => s.zone === zone && behaviorBySlot[s.slotIndex] === 'A')
      .sort((a, b) => {
        const ea = extentsBySlot[a.slotIndex];
        const eb = extentsBySlot[b.slotIndex];
        const ratioA = Math.max(ea.halfX, ea.halfZ) / Math.max(0.4, Math.min(ea.halfX, ea.halfZ));
        const ratioB = Math.max(eb.halfX, eb.halfZ) / Math.max(0.4, Math.min(eb.halfX, eb.halfZ));
        if (Math.abs(ratioB - ratioA) > 0.05) return ratioB - ratioA;
        return deterministicUnit(a.pieceId, 929) - deterministicUnit(b.pieceId, 929);
      });
    if (candidates[0]) {
      behaviorBySlot[candidates[0].slotIndex] = 'D';
    }
  }

  // 3. Pick strictly 8 Type-B pieces: 2 diagonal corners (TL, BR) + 2 TOP + 2 BOTTOM + 1 RIGHT + 1 LEFT
  const typeBQuotas: ReadonlyArray<{ readonly zone: Phase2PerimeterSlot['zone']; readonly count: number }> = [
    { zone: 'TL', count: 1 },
    { zone: 'BR', count: 1 },
    { zone: 'TOP', count: 2 },
    { zone: 'BOTTOM', count: 2 },
    { zone: 'RIGHT', count: 1 },
    { zone: 'LEFT', count: 1 },
  ];

  for (const quota of typeBQuotas) {
    const candidates = perimeterSlots
      .filter((s) => s.zone === quota.zone && behaviorBySlot[s.slotIndex] === 'A')
      .sort((a, b) => {
        // Favor well-separated slots along the edge for balanced visual silhouette
        const scoreA = deterministicUnit(a.pieceId, 947) + (a.orderInZone % 2 === 0 ? 0.12 : 0);
        const scoreB = deterministicUnit(b.pieceId, 947) + (b.orderInZone % 2 === 0 ? 0.12 : 0);
        return scoreB - scoreA;
      });
    for (let k = 0; k < quota.count && k < candidates.length; k++) {
      behaviorBySlot[candidates[k].slotIndex] = 'B';
    }
  }

  // Remaining 14 pieces stay Type A (exact A14 / B8 / C4 / D2 = 28)

  // Compute staggered, strongly organic (85% deterministic scatter) release timings while guaranteeing
  // genuine early opposing pairs finish well before late pieces so parallel grid-beam construction shines!
  // We give each opposing pair an organic pair-wave seed plus strong per-piece scatter so paired pieces
  // don't land in lockstep yet several pairs finish early (~0.62-0.95s) while others land up to ~1.65s!
  const pairEarlyBias = new Map<string, number>();
  const opposingPairs = buildOpposingResonancePairs(perimeterSlots);
  for (const pair of opposingPairs) {
    // Deterministic shuffled pair order across all 12 pairs (not monotonic left->right!)
    const hPair = deterministicUnit(pair.pairId, 1013);
    pairEarlyBias.set(pair.pieceIdA, hPair);
    pairEarlyBias.set(pair.pieceIdB, hPair);
  }

  const upVec = new THREE.Vector3(0, 1, 0);
  const profiles: DifferentialLandingProfile[] = new Array(perimeterSlots.length);

  // Precompute normalized [0, 1] staggered release order so the organic 85%-random scatter spans the
  // full landingDelayWindowMs cleanly (~1.8–2.0s total landing phase) with rich parallel resonance overlap.
  const rawOrders = perimeterSlots.map((slot) => {
    const hDelay = deterministicUnit(slot.pieceId, 1129);
    const pairTier = pairEarlyBias.get(slot.pieceId) ?? deterministicUnit(slot.pieceId, 1181);
    return THREE.MathUtils.lerp(pairTier, hDelay, cfg.landingRandomness);
  });
  let minOrder = Infinity;
  let maxOrder = -Infinity;
  for (const r of rawOrders) {
    if (r < minOrder) minOrder = r;
    if (r > maxOrder) maxOrder = r;
  }
  const orderSpan = Math.max(1e-6, maxOrder - minOrder);

  for (let i = 0; i < perimeterSlots.length; i++) {
    const slot = perimeterSlots[i];
    const orient = orientations[i];
    const piece = pieceById.get(slot.pieceId)!;
    const behavior = behaviorBySlot[i];
    const ext = computePieceFlatExtents(piece, orient.restOrientation);

    const hHeight = deterministicUnit(slot.pieceId, 1103);
    const hDur = deterministicUnit(slot.pieceId, 1117);
    const hSign = deterministicUnit(slot.pieceId, 1151) < 0.5 ? -1 : 1;
    const hParam = deterministicUnit(slot.pieceId, 1163);

    const normOrder = (rawOrders[i] - minOrder) / orderSpan;
    // Gently front-load the opening group (preserving exact deterministic order & 85% organic scatter)
    // so the first group visibly begins descending immediately out of the airborne square (~80-100ms poise).
    const shapedOrder = Math.pow(normOrder, cfg.landingOpeningClusterPower);
    const delaySec = shapedOrder * (cfg.landingDelayWindowMs / 1000);

    // Behavior-specific realistic drop duration inside [360ms, 620ms]
    let durMs = 420;
    if (behavior === 'A') {
      durMs = THREE.MathUtils.lerp(cfg.pieceDropDurationMinMs, 455, hDur);
    } else if (behavior === 'B') {
      durMs = THREE.MathUtils.lerp(460, 545, hDur);
    } else if (behavior === 'C') {
      durMs = THREE.MathUtils.lerp(540, cfg.pieceDropDurationMaxMs, hDur);
    } else {
      durMs = THREE.MathUtils.lerp(445, 525, hDur);
    }
    const durationSec = durMs / 1000;

    // Behavior-specific staging altitude & pre-landing pose woven seamlessly around restOrientation
    // so controlled rest yaw lands organically without any separate post-landing collective rotation!
    let preHeight = 2.5;
    let bouncePeakY = 0;
    let edgeCantRad = 0;
    const edgeCantAxis = new THREE.Vector3(1, 0, 0);
    let edgeFootprintHalfSpan = 0.6;
    const flipAxis = new THREE.Vector3(1, 0, 0);
    let flipClearanceRadius = 0.9;
    let yawOffsetRad = 0;

    const stagingQuat = orient.restOrientation.clone();

    if (behavior === 'A') {
      preHeight = THREE.MathUtils.lerp(cfg.typeAPreHeightRange[0], cfg.typeAPreHeightRange[1], hHeight);
      bouncePeakY = THREE.MathUtils.lerp(cfg.typeABounceHeightRange[0], cfg.typeABounceHeightRange[1], hParam);
      // Subtle zero-G attitude poise (3°–5°) that straightens cleanly into restOrientation before flat touchdown
      const poiseAxis = new THREE.Vector3(hSign, 0, hParam - 0.5).normalize();
      const poiseQuat = new THREE.Quaternion().setFromAxisAngle(poiseAxis, THREE.MathUtils.degToRad(3.5 + hParam * 2.0));
      stagingQuat.premultiply(poiseQuat).normalize();
    } else if (behavior === 'B') {
      preHeight = THREE.MathUtils.lerp(cfg.typeBPreHeightRange[0], cfg.typeBPreHeightRange[1], hHeight);
      const cantDeg = THREE.MathUtils.lerp(cfg.typeBEdgeCantDegRange[0], cfg.typeBEdgeCantDegRange[1], hParam);
      edgeCantRad = THREE.MathUtils.degToRad(cantDeg) * hSign;

      // Tilt cleanly along the piece's edge-parallel axis and solve EXACT lowest-vertex lift on restOrientation
      if (slot.zone === 'TOP' || slot.zone === 'BOTTOM') {
        edgeCantAxis.set(1, 0, 0);
      } else if (slot.zone === 'LEFT' || slot.zone === 'RIGHT') {
        edgeCantAxis.set(0, 0, 1);
      } else {
        edgeCantAxis.set(0.7071, 0, hSign * 0.7071).normalize();
      }
      const cantExt = computePieceFlatExtents(
        piece,
        orient.restOrientation,
        edgeCantAxis,
        edgeCantRad
      );
      edgeFootprintHalfSpan = cantExt.exactCantHalfSpan;
      const cantQuat = new THREE.Quaternion().setFromAxisAngle(edgeCantAxis, edgeCantRad);
      stagingQuat.premultiply(cantQuat).normalize();
    } else if (behavior === 'C') {
      preHeight = THREE.MathUtils.lerp(cfg.typeCPreHeightRange[0], cfg.typeCPreHeightRange[1], hHeight);
      // Genuine 3D flip axis parallel to the piece's edge, tumbling directly into restOrientation!
      if (slot.zone === 'TOP') {
        flipAxis.set(1, 0, 0.14).normalize();
      } else if (slot.zone === 'BOTTOM') {
        flipAxis.set(-1, 0, 0.14).normalize();
      } else if (slot.zone === 'LEFT') {
        flipAxis.set(0.14, 0, -1).normalize();
      } else {
        flipAxis.set(0.14, 0, 1).normalize();
      }
      const flipExt = computePieceFlatExtents(
        piece,
        orient.restOrientation,
        undefined,
        undefined,
        flipAxis
      );
      flipClearanceRadius = flipExt.exactFlipClearance;
    } else {
      // Type D: deliberate heading offset (±15°–19.5°) relative to restOrientation -> damped correction into restOrientation
      preHeight = THREE.MathUtils.lerp(cfg.typeDPreHeightRange[0], cfg.typeDPreHeightRange[1], hHeight);
      const yawDeg = THREE.MathUtils.lerp(cfg.typeDYawOffsetDegRange[0], cfg.typeDYawOffsetDegRange[1], hParam);
      yawOffsetRad = THREE.MathUtils.degToRad(yawDeg) * (slot.zone === 'RIGHT' ? 1 : -1);
      const yawQuat = new THREE.Quaternion().setFromAxisAngle(upVec, yawOffsetRad);
      stagingQuat.premultiply(yawQuat).normalize();
    }

    const stagingPos = new THREE.Vector3(
      slot.targetPos.x,
      slot.targetPos.y + preHeight,
      slot.targetPos.z
    );

    profiles[i] = {
      pieceId: slot.pieceId,
      slotIndex: slot.slotIndex,
      role: slot.role,
      zone: slot.zone,
      orderInZone: slot.orderInZone,
      behavior,
      stagingPos,
      stagingQuat,
      finalPos: slot.targetPos.clone(),
      finalQuat: orient.restOrientation.clone(),
      regularResonanceQuat: orient.regularResonanceOrientation.clone(),
      restQuat: orient.restOrientation.clone(),
      restYawDeg: orient.restYawDeg,
      shapeCategory: orient.shape.category,
      participatesInRandom: orient.participatesInRandom,
      delaySec,
      durationSec,
      landEndSec: delaySec + durationSec,
      bouncePeakY,
      edgeCantRad,
      edgeCantAxis,
      edgeFootprintHalfSpan,
      flipAxis,
      flipClearanceRadius,
      yawOffsetRad,
      contactRingRadius: Math.max(0.9, ext.maxRadial * 1.05),
    };
  }

  return profiles;
}

/**
 * Establishes the exact 12 opposing edge pairs (6 vertical TOP<->BOTTOM + 6 horizontal LEFT<->RIGHT)
 * matching exact opposing X or Z coordinates from F1.5's perimeter layout, plus the tentative symmetric
 * deduplicated mapping to 11 vertical + 11 horizontal = 22 unique equidistant grid boundary lines.
 */
export function buildOpposingResonancePairs(
  perimeterSlots: readonly Phase2PerimeterSlot[]
): readonly OpposingResonancePair[] {
  const byZoneOrder = new Map<string, Phase2PerimeterSlot>();
  for (const s of perimeterSlots) {
    if (s.role === 'edge') {
      byZoneOrder.set(`${s.zone}:${s.orderInZone}`, s);
    }
  }

  // First-pass symmetric deduplicated line assignment (explicitly TENTATIVE & independent of elimination):
  // Pair 0 -> [0, 1]
  // Pair 1 -> [2, 3]
  // Pair 2 -> [4] + shared center line [5] (trigger-once!)
  // Pair 3 -> [6] + shared center line [5] (trigger-once!)
  // Pair 4 -> [7, 8]
  // Pair 5 -> [9, 10]
  const pairLineTable: ReadonlyArray<{
    readonly exclusive: readonly number[];
    readonly sharedCenter: number | null;
  }> = [
    { exclusive: [0, 1], sharedCenter: null },
    { exclusive: [2, 3], sharedCenter: null },
    { exclusive: [4], sharedCenter: 5 },
    { exclusive: [6], sharedCenter: 5 },
    { exclusive: [7, 8], sharedCenter: null },
    { exclusive: [9, 10], sharedCenter: null },
  ];

  const pairs: OpposingResonancePair[] = [];

  // 6 Vertical pairs (TOP[k] <-> BOTTOM[5-k], left-to-right along X: x = -7.85 .. +7.85)
  for (let k = 0; k < 6; k++) {
    const topSlot = byZoneOrder.get(`TOP:${k}`);
    const botSlot = byZoneOrder.get(`BOTTOM:${5 - k}`);
    if (!topSlot || !botSlot) continue;
    const mapEntry = pairLineTable[k];
    pairs.push({
      pairId: `V${k}`,
      axis: 'vertical',
      index: k,
      slotIndexA: topSlot.slotIndex,
      slotIndexB: botSlot.slotIndex,
      pieceIdA: topSlot.pieceId,
      pieceIdB: botSlot.pieceId,
      zoneA: 'TOP',
      zoneB: 'BOTTOM',
      inwardDirA: new THREE.Vector3(0, 0, 1), // TOP leans +Z toward center
      inwardDirB: new THREE.Vector3(0, 0, -1), // BOTTOM leans -Z toward center
      exclusiveLineIndices: mapEntry.exclusive,
      sharedCenterLineIndex: mapEntry.sharedCenter,
    });
  }

  // 6 Horizontal pairs (LEFT[5-k] <-> RIGHT[k], top-to-bottom along Z: z = -7.85 .. +7.85)
  for (let k = 0; k < 6; k++) {
    const leftSlot = byZoneOrder.get(`LEFT:${5 - k}`);
    const rightSlot = byZoneOrder.get(`RIGHT:${k}`);
    if (!leftSlot || !rightSlot) continue;
    const mapEntry = pairLineTable[k];
    pairs.push({
      pairId: `H${k}`,
      axis: 'horizontal',
      index: k,
      slotIndexA: leftSlot.slotIndex,
      slotIndexB: rightSlot.slotIndex,
      pieceIdA: leftSlot.pieceId,
      pieceIdB: rightSlot.pieceId,
      zoneA: 'LEFT',
      zoneB: 'RIGHT',
      inwardDirA: new THREE.Vector3(1, 0, 0), // LEFT leans +X toward center
      inwardDirB: new THREE.Vector3(-1, 0, 0), // RIGHT leans -X toward center
      exclusiveLineIndices: mapEntry.exclusive,
      sharedCenterLineIndex: mapEntry.sharedCenter,
    });
  }

  return pairs;
}

/**
 * Snapshots every piece's LIVE runtime pose from `PHASE2_HANDOFF` (guaranteeing 0.0000 u jump!)
 * and computes the complete deterministic Phase 2.1 Board Construction plan:
 * 1. Staggered 28-piece Differential Landing (Types A/B/C/D).
 * 2. 12 Opposing Edge Pairs gated strictly by `max(landEndA, landEndB) + postLandBeat`.
 * 3. Deduplicated 22-line (11H + 11V) beam schedule.
 * 4. Exact 1000ms `MATRIX ACTIVATION` immediately after the final opposing pair finishes & all corners dock.
 */
export function buildBoardConstructionPlan(
  profiles: readonly DifferentialLandingProfile[],
  opposingPairs: readonly OpposingResonancePair[],
  livePositions: readonly THREE.Vector3[],
  liveQuaternions: readonly THREE.Quaternion[],
  reducedMotion: boolean
): BoardConstructionPlan {
  const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
  const conf = BOARD_CONSTRUCTION_CONFIG.confirmed;
  const landScale = reducedMotion ? cfg.reducedMotionLandingScale : 1.0;
  const resScale = reducedMotion ? cfg.reducedMotionResonanceScale : 1.0;

  const pieceTracks: BoardConstructionPieceTrack[] = new Array(profiles.length);
  let firstPieceLandStartSec = Infinity;
  let lastPieceLandEndSec = 0;
  let lastCornerLandEndSec = 0;

  for (let i = 0; i < profiles.length; i++) {
    const profile = profiles[i];
    const delaySec = profile.delaySec * landScale;
    const durationSec = Math.max(0.14, profile.durationSec * landScale);
    const landEndSec = delaySec + durationSec;

    // Exact physical moment of initial plane contact (used for contact ripple & specular bevel flash)
    let contactRatio = 0.85;
    if (profile.behavior === 'A') contactRatio = cfg.typeADropEndRatio;
    else if (profile.behavior === 'B') contactRatio = cfg.typeBEdgeContactRatio;
    else if (profile.behavior === 'C') contactRatio = cfg.typeCFlipCompleteRatio;
    else contactRatio = cfg.typeDYawContactRatio;

    const contactTimeSec = delaySec + durationSec * contactRatio;

    if (delaySec < firstPieceLandStartSec) firstPieceLandStartSec = delaySec;
    if (landEndSec > lastPieceLandEndSec) lastPieceLandEndSec = landEndSec;
    if (profile.role === 'corner' && landEndSec > lastCornerLandEndSec) {
      lastCornerLandEndSec = landEndSec;
    }

    pieceTracks[i] = {
      profile,
      startPos: livePositions[i].clone(),
      startQuat: liveQuaternions[i].clone().normalize(),
      delaySec,
      durationSec,
      landEndSec,
      contactTimeSec,
    };
  }

  const postLandBeatSec = (cfg.pairPostLandBeatMs / 1000) * resScale;
  const resonanceDurSec = (cfg.pairResonanceDurationMs / 1000) * resScale;

  // Compute strict post-landing trigger times for all 12 opposing pairs
  const rawTriggers = opposingPairs.map((pair) => {
    const landEndASec = pieceTracks[pair.slotIndexA].landEndSec;
    const landEndBSec = pieceTracks[pair.slotIndexB].landEndSec;
    const triggerSec = Math.max(landEndASec, landEndBSec) + postLandBeatSec;
    return { pair, landEndASec, landEndBSec, triggerSec };
  });

  // Resolve trigger-once ownership for shared center line 5 on each axis ('vertical' pairs 2&3, 'horizontal' pairs 2&3)
  const centerOwnerByAxis: Record<GridLineAxis, number> = {
    vertical: 2,
    horizontal: 8,
  };
  for (const axis of ['vertical', 'horizontal'] as const) {
    const idx2 = rawTriggers.findIndex((r) => r.pair.axis === axis && r.pair.index === 2);
    const idx3 = rawTriggers.findIndex((r) => r.pair.axis === axis && r.pair.index === 3);
    if (idx2 >= 0 && idx3 >= 0) {
      centerOwnerByAxis[axis] =
        rawTriggers[idx2].triggerSec <= rawTriggers[idx3].triggerSec ? idx2 : idx3;
    }
  }

  const pairRuntimes: OpposingPairRuntime[] = [];
  let firstPairTriggerSec = Infinity;
  let lastPairResonanceEndSec = 0;

  for (let pIdx = 0; pIdx < rawTriggers.length; pIdx++) {
    const item = rawTriggers[pIdx];
    const resonanceEndSec = item.triggerSec + resonanceDurSec;
    if (item.triggerSec < firstPairTriggerSec) firstPairTriggerSec = item.triggerSec;
    if (resonanceEndSec > lastPairResonanceEndSec) lastPairResonanceEndSec = resonanceEndSec;

    pairRuntimes.push({
      pair: item.pair,
      triggerSec: item.triggerSec,
      resonanceEndSec,
      landEndASec: item.landEndASec,
      landEndBSec: item.landEndBSec,
      ownsSharedCenterLine:
        item.pair.sharedCenterLineIndex !== null && centerOwnerByAxis[item.pair.axis] === pIdx,
    });
  }

  // Build exact 22 unique grid line ownerships (11 vertical + 11 horizontal, zero duplicates, zero gaps)
  const lineOwnerships: GridLineOwnership[] = [];
  for (const axis of ['vertical', 'horizontal'] as const) {
    for (let lineIdx = 0; lineIdx <= BOARD_GRID_SIZE; lineIdx++) {
      let ownerPairIdx = -1;
      let secondaryPairIdx: number | null = null;

      for (let pIdx = 0; pIdx < pairRuntimes.length; pIdx++) {
        const pr = pairRuntimes[pIdx];
        if (pr.pair.axis !== axis) continue;
        if (pr.pair.exclusiveLineIndices.includes(lineIdx)) {
          ownerPairIdx = pIdx;
          break;
        }
        if (pr.pair.sharedCenterLineIndex === lineIdx) {
          if (pr.ownsSharedCenterLine) ownerPairIdx = pIdx;
          else secondaryPairIdx = pIdx;
        }
      }

      const owner = pairRuntimes[Math.max(0, ownerPairIdx)];
      // Beam launches after a crisp 16% resonance wind-up and converges cleanly at center by 88%
      const drawStartSec = owner.triggerSec + resonanceDurSec * 0.16;
      const drawEndSec = owner.triggerSec + resonanceDurSec * 0.88;

      lineOwnerships.push({
        lineId: `${axis === 'vertical' ? 'V' : 'H'}_${lineIdx}`,
        axis,
        index: lineIdx,
        worldCoord: gridLineIndexToWorldCoord(lineIdx),
        ownerPairIndex: Math.max(0, ownerPairIdx),
        secondaryPairIndex: secondaryPairIdx,
        triggerSec: owner.triggerSec,
        drawStartSec,
        drawEndSec,
        isOuterFrame: lineIdx === 0 || lineIdx === BOARD_GRID_SIZE,
      });
    }
  }

  const activationStartSec = Math.max(lastPairResonanceEndSec, lastCornerLandEndSec);
  const activationDurationSec = reducedMotion
    ? cfg.reducedMotionActivationMs / 1000
    : conf.matrixActivationDurationMs / 1000; // Exact 1.000s (1000ms) confirmed!
  const totalDurationSec = activationStartSec + activationDurationSec;

  return {
    reducedMotion,
    pieceTracks,
    pairRuntimes,
    lineOwnerships,
    firstPieceLandStartSec,
    lastPieceLandEndSec,
    firstPairTriggerSec,
    lastPairResonanceEndSec,
    activationStartSec,
    activationDurationSec,
    totalDurationSec,
    elapsed: 0,
    standbyTime: 0,
  };
}

// Pre-allocated scratch objects for zero-GC per-frame Differential Landing evaluation
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _tmpAxis = new THREE.Vector3();

/**
 * Evaluates a single piece's Differential Landing + Opposing Resonance pose at `elapsed` (zero GC).
 * Strictly preserves exact zero-jump start pose at `elapsed <= delaySec` and exact zero-error
 * final convergence at `elapsed >= landEndSec` (except tiny causal inward resonance lean while firing).
 */
export function evaluateBoardPiecePose(
  track: BoardConstructionPieceTrack,
  pairRuntime: OpposingPairRuntime | null,
  isPairEndA: boolean,
  elapsed: number,
  activationStartSec: number,
  activationDurationSec: number,
  reducedMotion: boolean,
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion
): { readonly envBoost: number; readonly landed: boolean } {
  const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
  const p = track.profile;

  let envBoost = 0;
  let landed = false;

  if (elapsed <= track.delaySec) {
    // Still hovering cleanly in its pre-landing zero-G staging pose (0.0000 u continuity from PHASE2_HANDOFF!)
    outPos.copy(track.startPos);
    outQuat.copy(track.startQuat);
    return { envBoost: 0, landed: false };
  }

  if (elapsed < track.landEndSec) {
    const u = THREE.MathUtils.clamp((elapsed - track.delaySec) / track.durationSec, 0, 1);

    if (reducedMotion) {
      const s = u * u * (3 - 2 * u);
      outPos.lerpVectors(track.startPos, p.finalPos, s);
      outQuat.copy(track.startQuat).slerp(p.finalQuat, s).normalize();
      return { envBoost: 0, landed: false };
    }

    if (p.behavior === 'A') {
      // Type A: Direct accelerating gravity drop + at most ONE minimal rigid micro-bounce
      const dropEnd = cfg.typeADropEndRatio;
      if (u <= dropEnd) {
        const d = u / dropEnd;
        // Gravity acceleration (d^2.15) with clean rigid impact at d = 1
        const fallT = Math.pow(d, 2.15);
        outPos.set(
          THREE.MathUtils.lerp(track.startPos.x, p.finalPos.x, fallT),
          THREE.MathUtils.lerp(track.startPos.y, p.finalPos.y, fallT),
          THREE.MathUtils.lerp(track.startPos.z, p.finalPos.z, fallT)
        );
        outQuat.copy(track.startQuat).slerp(p.finalQuat, smoothstep(0, 0.85, d)).normalize();
      } else {
        // Strictly ONE crisp industrial micro-bounce (parabolic arc, zero jelly oscillation)
        const b = (u - dropEnd) / (1 - dropEnd);
        const bounceArc = 4 * b * (1 - b); // exact parabola peaking at 1.0 when b = 0.5, 0 at ends
        outPos.set(p.finalPos.x, p.finalPos.y + bounceArc * p.bouncePeakY, p.finalPos.z);
        outQuat.copy(p.finalQuat);
      }
    } else if (p.behavior === 'B') {
      // Type B: Descends with controlled 3D cant -> lowest edge contacts plane first -> damped rigid leveling
      const contactU = cfg.typeBEdgeContactRatio;
      const contactLiftY = p.edgeFootprintHalfSpan * Math.sin(Math.abs(p.edgeCantRad));

      if (u <= contactU) {
        const d = u / contactU;
        const fallT = Math.pow(d, 2.05);
        const targetContactY = p.finalPos.y + contactLiftY;
        outPos.set(
          THREE.MathUtils.lerp(track.startPos.x, p.finalPos.x, fallT),
          THREE.MathUtils.lerp(track.startPos.y, targetContactY, fallT),
          THREE.MathUtils.lerp(track.startPos.z, p.finalPos.z, fallT)
        );
        // Maintain deliberate cant into edge contact
        _tmpQuatA.setFromAxisAngle(p.edgeCantAxis, p.edgeCantRad);
        _tmpQuatB.copy(p.finalQuat).premultiply(_tmpQuatA).normalize();
        outQuat.copy(track.startQuat).slerp(_tmpQuatB, smoothstep(0, 0.45, d)).normalize();
      } else {
        // Edge pivoted on reference plane: damped rigid-body leveling (cant -> 0, Y -> finalPos.y smoothly)
        const l = (u - contactU) / (1 - contactU);
        const levelEase = 1 - Math.pow(1 - l, 2.8); // heavy damped mechanical settling, zero bounce
        const currentCant = p.edgeCantRad * (1 - levelEase);
        const currentLiftY = p.edgeFootprintHalfSpan * Math.sin(Math.abs(currentCant));
        outPos.set(p.finalPos.x, p.finalPos.y + currentLiftY, p.finalPos.z);
        _tmpQuatA.setFromAxisAngle(p.edgeCantAxis, currentCant);
        outQuat.copy(p.finalQuat).premultiply(_tmpQuatA).normalize();
      }
    } else if (p.behavior === 'C') {
      // Type C: Genuine 3D rigid-body 360° (2π) flip in mid-air -> clean flat landing (zero continuous rolling)
      const flipEnd = cfg.typeCFlipCompleteRatio;
      const flipU = THREE.MathUtils.clamp(u / flipEnd, 0, 1);
      // C1 smooth angular ramp peaking mid-air and decelerating cleanly into exact 2π = 0° flat posture
      const flipEase = flipU < 0.5
        ? 2 * flipU * flipU
        : 1 - Math.pow(-2 * flipU + 2, 2.35) * 0.5;
      const flipAngle = cfg.typeCFlipRad * flipEase;

      // Vertical descent reaching exact finalPos.y at u = flipEnd with guaranteed mid-flip floor clearance
      const baseFallT = Math.pow(Math.min(1, u / flipEnd), 1.85);
      const rawY = THREE.MathUtils.lerp(track.startPos.y, p.finalPos.y, baseFallT);
      const minClearY = p.finalPos.y + p.flipClearanceRadius * Math.abs(Math.sin(flipAngle));
      // Brief crisp rigid settle micro-rebound after completing exact 360° tumble (0 discontinuity at flipEnd)
      let postFlipY = Math.max(rawY, minClearY);
      if (u > flipEnd) {
        const b = (u - flipEnd) / (1 - flipEnd);
        postFlipY = p.finalPos.y + 4 * b * (1 - b) * 0.055;
      }

      outPos.set(
        THREE.MathUtils.lerp(track.startPos.x, p.finalPos.x, baseFallT),
        postFlipY,
        THREE.MathUtils.lerp(track.startPos.z, p.finalPos.z, baseFallT)
      );

      // Apply full continuous 3D flip rotation directly around flipAxis (NEVER canceled by shortest-arc slerp!)
      _tmpQuatA.setFromAxisAngle(p.flipAxis, flipAngle);
      outQuat.copy(p.finalQuat).premultiply(_tmpQuatA).normalize();
    } else {
      // Type D: Approaches with heading/yaw offset (±15°–19.5°) -> deliberate damped heading alignment
      const contactU = cfg.typeDYawContactRatio;
      const fallU = THREE.MathUtils.clamp(u / contactU, 0, 1);
      const fallT = Math.pow(fallU, 2.0);
      outPos.set(
        THREE.MathUtils.lerp(track.startPos.x, p.finalPos.x, fallT),
        THREE.MathUtils.lerp(track.startPos.y, p.finalPos.y, fallT),
        THREE.MathUtils.lerp(track.startPos.z, p.finalPos.z, fallT)
      );

      // Hold heading offset through descent, then execute crisp damped heading correction into lock
      const yawU = THREE.MathUtils.clamp((u - 0.52) / 0.48, 0, 1);
      const yawEase = 1 - Math.pow(1 - yawU, 2.75);
      const currentYaw = p.yawOffsetRad * (1 - yawEase);
      _tmpAxis.set(0, 1, 0);
      _tmpQuatA.setFromAxisAngle(_tmpAxis, currentYaw);
      outQuat.copy(p.finalQuat).premultiply(_tmpQuatA).normalize();
    }
  } else {
    // Fully landed at exact final perimeter position & orientation
    landed = true;
    outPos.copy(p.finalPos);
    outQuat.copy(p.finalQuat);
  }

  // Contact specular bevel flash (crisp monochrome flash right after initial plane touchdown)
  const flashDurSec = cfg.contactFlashDurationMs / 1000;
  const sinceContact = elapsed - track.contactTimeSec;
  if (!reducedMotion && sinceContact >= 0 && sinceContact < flashDurSec) {
    const f = sinceContact / flashDurSec;
    envBoost = Math.max(envBoost, Math.sin(f * Math.PI) * 0.72);
  }

  // Causal opposing-pair resonance lean + neutral specular pulse (strictly AFTER both pieces landed!)
  if (
    landed &&
    pairRuntime &&
    elapsed >= pairRuntime.triggerSec &&
    elapsed < pairRuntime.resonanceEndSec
  ) {
    const rU = (elapsed - pairRuntime.triggerSec) / (pairRuntime.resonanceEndSec - pairRuntime.triggerSec);
    // Quick crisp inward impulse peaking around 28%, settling smoothly back to 0 by 100%
    const leanEnv =
      rU < 0.28
        ? smoothstep(0, 0.28, rU)
        : 1 - smoothstep(0.28, 1.0, rU);

    if (!reducedMotion) {
      const inwardDir = isPairEndA ? pairRuntime.pair.inwardDirA : pairRuntime.pair.inwardDirB;
      outPos.addScaledVector(inwardDir, cfg.pairLeanInwardDist * leanEnv);

      // Tilt subtly inward toward center along the perpendicular horizontal axis
      _tmpAxis.set(-inwardDir.z, 0, inwardDir.x).normalize();
      _tmpQuatA.setFromAxisAngle(_tmpAxis, -cfg.pairLeanTiltRad * leanEnv);
      outQuat.premultiply(_tmpQuatA).normalize();
    }

    envBoost = Math.max(envBoost, leanEnv * 0.92);
  }

  // Subtle sympathetic bevel sheen on the 4 corner stabilizers during MATRIX ACTIVATION ignition
  if (
    landed &&
    p.role === 'corner' &&
    elapsed >= activationStartSec &&
    elapsed < activationStartSec + activationDurationSec
  ) {
    const aU = (elapsed - activationStartSec) / Math.max(0.001, activationDurationSec);
    if (!reducedMotion && aU < 0.55) {
      const cornerPulse = Math.sin((aU / 0.55) * Math.PI) * 0.65;
      envBoost = Math.max(envBoost, cornerPulse);
    }
  }

  return { envBoost: Math.min(1, envBoost), landed };
}

/**
 * Self-contained Three.js scene visual system for Phase 2.1 Board Construction:
 * - Single WebGL context, zero extra renderers, ultra-lean InstancedMesh pooling:
 *   - 1 InstancedMesh (44 half-segments) -> 22 unique equidistant grid lines (11H + 11V)
 *   - 1 InstancedMesh (100 beveled architectural plates) -> 100 independent empty cell surfaces
 *   - 1 InstancedMesh (24 transient coupler filaments, hidden when inactive -> 0 standby draw calls)
 *   - 1 InstancedMesh (28 monochrome touchdown ripple rings, hidden when inactive -> 0 standby draw calls)
 */
export class BoardConstructionVisuals {
  public readonly group = new THREE.Group();

  private readonly lineMesh: THREE.InstancedMesh;
  private readonly cellMesh: THREE.InstancedMesh;
  private readonly couplerMesh: THREE.InstancedMesh;
  private readonly rippleMesh: THREE.InstancedMesh;

  private readonly lineGeo: THREE.BufferGeometry;
  private readonly lineMat: THREE.MeshBasicMaterial;
  private readonly cellGeo: THREE.BufferGeometry;
  private readonly cellMat: THREE.MeshPhysicalMaterial;
  private readonly couplerGeo: THREE.BufferGeometry;
  private readonly couplerMat: THREE.MeshBasicMaterial;
  private readonly rippleGeo: THREE.BufferGeometry;
  private readonly rippleMat: THREE.MeshBasicMaterial;

  // Precomputed radial center-out distance norm [0, 1] for each of the 100 empty cells
  private readonly cellCenters: readonly THREE.Vector3[];
  private readonly cellRadialNorms: readonly number[];

  // Reusable zero-GC scratch objects
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();

  private readonly colLineHot = new THREE.Color('#f4f5f9');
  private readonly colLineIgnite = new THREE.Color('#f0f2f7');
  private readonly colLineOuter = new THREE.Color('#777a84');
  private readonly colLineInner = new THREE.Color('#4f515a');
  private readonly colCellBirth = new THREE.Color('#5a5d66');
  private readonly colCellSteadyA = new THREE.Color('#1a1b20');
  private readonly colCellSteadyB = new THREE.Color('#202228');

  // Cached live frame counters for diagnostics
  public activeGridLineCount = 0;
  public completedGridLineCount = 0;
  public visibleCellCount = 0;
  public fullyGrownCellCount = 0;

  constructor() {
    const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
    this.group.name = 'Phase2_BoardConstructionGroup';
    this.group.visible = false;

    // 1. Pooled 44 half-segments for the 22 unique grid lines (2 opposing inward-growing beams per line)
    this.lineGeo = new THREE.BoxGeometry(1, 0.012, 1);
    this.lineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.lineMesh = new THREE.InstancedMesh(this.lineGeo, this.lineMat, 44);
    this.lineMesh.name = 'BoardGridLines_22x2';
    this.lineMesh.frustumCulled = false;
    this.lineMesh.raycast = () => {};

    // 2. Pooled 100 independent beveled architectural empty cell plates (1 draw call!)
    this.cellGeo = this.createBeveledCellPlateGeometry();
    this.cellMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.26,
      clearcoat: 0.44,
      clearcoatRoughness: 0.24,
      reflectivity: 0.72,
      envMapIntensity: 1.28,
    });
    this.cellMesh = new THREE.InstancedMesh(this.cellGeo, this.cellMat, 100);
    this.cellMesh.name = 'BoardEmptyCells_100';
    this.cellMesh.frustumCulled = false;
    this.cellMesh.receiveShadow = true;
    this.cellMesh.raycast = () => {};

    // 3. Pooled 24 transient monochrome emitter coupler filaments (edge piece -> outer grid rim during firing)
    this.couplerGeo = new THREE.PlaneGeometry(1, 1);
    this.couplerGeo.rotateX(-Math.PI * 0.5);
    this.couplerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.couplerMesh = new THREE.InstancedMesh(this.couplerGeo, this.couplerMat, 24);
    this.couplerMesh.name = 'OpposingCouplerFilaments_24';
    this.couplerMesh.frustumCulled = false;
    this.couplerMesh.visible = false;
    this.couplerMesh.raycast = () => {};

    // 4. Pooled 28 localized razor-fine monochrome contact ripple hairlines on the reference plane
    this.rippleGeo = new THREE.RingGeometry(0.962, 1.0, 48);
    this.rippleGeo.rotateX(-Math.PI * 0.5);
    this.rippleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.rippleMesh = new THREE.InstancedMesh(this.rippleGeo, this.rippleMat, 28);
    this.rippleMesh.name = 'LandingContactRipples_28';
    this.rippleMesh.frustumCulled = false;
    this.rippleMesh.visible = false;
    this.rippleMesh.raycast = () => {};

    // Precompute deterministic cell centers and radial norms [0, 1] from board center (4.5, 4.5)
    const centers: THREE.Vector3[] = [];
    const norms: number[] = [];
    const maxDist = Math.hypot(4.5, 4.5);
    for (let row = 0; row < BOARD_GRID_SIZE; row++) {
      for (let col = 0; col < BOARD_GRID_SIZE; col++) {
        centers.push(logicalToWorldCellCenter(row, col, new THREE.Vector3()));
        norms.push(Math.hypot(row - 4.5, col - 4.5) / maxDist);
      }
    }
    this.cellCenters = centers;
    this.cellRadialNorms = norms;

    // Initialize every instance matrix & color right at construction so USE_INSTANCING_COLOR compiles cleanly
    this.initializeInstanceBuffers(cfg.cellPlateSize);

    this.group.add(this.cellMesh);
    this.group.add(this.lineMesh);
    this.group.add(this.couplerMesh);
    this.group.add(this.rippleMesh);
  }

  private createBeveledCellPlateGeometry(): THREE.BufferGeometry {
    const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
    const halfInner = cfg.cellPlateSize * 0.5 - cfg.cellPlateBevelSize;
    const r = 0.065;
    const shape = new THREE.Shape();
    shape.moveTo(-halfInner + r, -halfInner);
    shape.lineTo(halfInner - r, -halfInner);
    shape.quadraticCurveTo(halfInner, -halfInner, halfInner, -halfInner + r);
    shape.lineTo(halfInner, halfInner - r);
    shape.quadraticCurveTo(halfInner, halfInner, halfInner - r, halfInner);
    shape.lineTo(-halfInner + r, halfInner);
    shape.quadraticCurveTo(-halfInner, halfInner, -halfInner, halfInner - r);
    shape.lineTo(-halfInner, -halfInner + r);
    shape.quadraticCurveTo(-halfInner, -halfInner, -halfInner + r, -halfInner);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: cfg.cellPlateDepth,
      bevelEnabled: true,
      bevelThickness: cfg.cellPlateBevelThickness,
      bevelSize: cfg.cellPlateBevelSize,
      bevelSegments: 2,
      curveSegments: 4,
    });
    // Center along extrusion Z then rotate flat into XZ plane (+Y up)
    const totalThickness = cfg.cellPlateDepth + cfg.cellPlateBevelThickness * 2;
    geo.translate(0, 0, -totalThickness * 0.5 + cfg.cellPlateBevelThickness);
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  private initializeInstanceBuffers(_unused: number): void {
    const black = new THREE.Color(0x000000);
    for (let i = 0; i < 44; i++) {
      this.lineMesh.setMatrixAt(i, this.zeroMatrix);
      this.lineMesh.setColorAt(i, this.colLineInner);
    }
    for (let i = 0; i < 100; i++) {
      this.cellMesh.setMatrixAt(i, this.zeroMatrix);
      this.cellMesh.setColorAt(i, this.colCellSteadyA);
    }
    for (let i = 0; i < 24; i++) {
      this.couplerMesh.setMatrixAt(i, this.zeroMatrix);
      this.couplerMesh.setColorAt(i, black);
    }
    for (let i = 0; i < 28; i++) {
      this.rippleMesh.setMatrixAt(i, this.zeroMatrix);
      this.rippleMesh.setColorAt(i, black);
    }
    this.markAllNeedsUpdate();
  }

  private markAllNeedsUpdate(): void {
    this.lineMesh.instanceMatrix.needsUpdate = true;
    if (this.lineMesh.instanceColor) this.lineMesh.instanceColor.needsUpdate = true;
    this.cellMesh.instanceMatrix.needsUpdate = true;
    if (this.cellMesh.instanceColor) this.cellMesh.instanceColor.needsUpdate = true;
    this.couplerMesh.instanceMatrix.needsUpdate = true;
    if (this.couplerMesh.instanceColor) this.couplerMesh.instanceColor.needsUpdate = true;
    this.rippleMesh.instanceMatrix.needsUpdate = true;
    if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
  }

  /** Cleanly hides and resets all board visuals (used on R/Esc reset back to 10×10 wall). */
  public resetAndHide(): void {
    this.group.visible = false;
    this.couplerMesh.visible = false;
    this.rippleMesh.visible = false;
    this.activeGridLineCount = 0;
    this.completedGridLineCount = 0;
    this.visibleCellCount = 0;
    this.fullyGrownCellCount = 0;
    this.initializeInstanceBuffers(0);
  }

  /**
   * Updates all Phase 2.1 board visual layers for the current `plan.elapsed` (zero per-frame GC).
   */
  public update(plan: BoardConstructionPlan, isStandby: boolean): void {
    const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
    const elapsed = isStandby ? plan.totalDurationSec : plan.elapsed;
    this.group.visible = true;

    const actStart = plan.activationStartSec;
    const actDur = Math.max(0.001, plan.activationDurationSec);
    const actU = THREE.MathUtils.clamp((elapsed - actStart) / actDur, 0, 1);

    // Unified Matrix Activation grid-line illumination curve (peaking crisply around 160ms, settling smoothly by 880ms)
    const activationLineFlare =
      !isStandby && elapsed >= actStart && actU < 0.92
        ? actU < 0.16
          ? smoothstep(0, 0.16, actU)
          : Math.pow(1 - (actU - 0.16) / 0.76, 1.85)
        : 0;

    // 1. Update 22 unique grid lines (44 inward-converging half-segments)
    let activeLines = 0;
    let completedLines = 0;
    this.dummyQuat.identity();

    for (let i = 0; i < plan.lineOwnerships.length; i++) {
      const line = plan.lineOwnerships[i];
      const segNegIdx = i * 2;
      const segPosIdx = i * 2 + 1;

      if (elapsed < line.drawStartSec) {
        this.lineMesh.setMatrixAt(segNegIdx, this.zeroMatrix);
        this.lineMesh.setMatrixAt(segPosIdx, this.zeroMatrix);
        continue;
      }

      activeLines += 1;
      const drawDur = Math.max(0.001, line.drawEndSec - line.drawStartSec);
      const rawDrawU = THREE.MathUtils.clamp((elapsed - line.drawStartSec) / drawDur, 0, 1);
      if (rawDrawU >= 1) completedLines += 1;

      // Crisp industrial ease-out beam convergence from ±8.0 -> 0.0
      const drawEase = 1 - Math.pow(1 - rawDrawU, 2.55);
      const halfLen = Math.max(0.02, BOARD_HALF_SPAN * drawEase);

      // Brief neutral flare during beam travel + secondary pulse if shared center line's partner fires + Matrix Activation ignition
      const travelFlare = rawDrawU < 1 ? Math.sin(rawDrawU * Math.PI) * 0.95 + 0.25 : 0;
      const postLockDecay =
        rawDrawU >= 1
          ? Math.max(0, 1 - (elapsed - line.drawEndSec) / 0.26)
          : 0;

      let secondaryPulse = 0;
      if (line.secondaryPairIndex !== null) {
        const secPair = plan.pairRuntimes[line.secondaryPairIndex];
        if (elapsed >= secPair.triggerSec && elapsed < secPair.resonanceEndSec) {
          const su = (elapsed - secPair.triggerSec) / (secPair.resonanceEndSec - secPair.triggerSec);
          secondaryPulse = Math.sin(su * Math.PI) * 0.55;
        }
      }

      const peakGlow = Math.min(1, Math.max(travelFlare, postLockDecay * 0.85, secondaryPulse, activationLineFlare));
      const baseWidth = line.isOuterFrame ? cfg.gridLineWidth * 1.28 : cfg.gridLineWidth;
      const width = baseWidth * (1 + (cfg.gridLineActiveWidthMultiplier - 1) * peakGlow * 0.72);

      const steadyCol = line.isOuterFrame ? this.colLineOuter : this.colLineInner;
      const flareTargetCol = activationLineFlare > travelFlare ? this.colLineIgnite : this.colLineHot;
      this.tmpColor.copy(steadyCol).lerp(flareTargetCol, peakGlow);

      const negCenter = -BOARD_HALF_SPAN + halfLen * 0.5;
      const posCenter = BOARD_HALF_SPAN - halfLen * 0.5;

      if (line.axis === 'vertical') {
        // Vertical line at fixed X = line.worldCoord, growing inward along Z from -8.0 & +8.0 -> 0.0
        this.dummyPos.set(line.worldCoord, cfg.gridLineVerticalY, negCenter);
        this.dummyScale.set(width, 1, halfLen);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segNegIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segNegIdx, this.tmpColor);

        this.dummyPos.set(line.worldCoord, cfg.gridLineVerticalY, posCenter);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segPosIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segPosIdx, this.tmpColor);
      } else {
        // Horizontal line at fixed Z = line.worldCoord, growing inward along X from -8.0 & +8.0 -> 0.0
        this.dummyPos.set(negCenter, cfg.gridLineHorizontalY, line.worldCoord);
        this.dummyScale.set(halfLen, 1, width);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segNegIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segNegIdx, this.tmpColor);

        this.dummyPos.set(posCenter, cfg.gridLineHorizontalY, line.worldCoord);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segPosIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segPosIdx, this.tmpColor);
      }
    }
    this.activeGridLineCount = activeLines;
    this.completedGridLineCount = completedLines;
    this.lineMesh.instanceMatrix.needsUpdate = true;
    if (this.lineMesh.instanceColor) this.lineMesh.instanceColor.needsUpdate = true;

    // 2. Update 24 transient emitter coupler filaments bridging resonating edge pieces -> board boundary
    let anyCouplerActive = false;
    if (!isStandby) {
      for (let pIdx = 0; pIdx < plan.pairRuntimes.length; pIdx++) {
        const pr = plan.pairRuntimes[pIdx];
        const idxA = pIdx * 2;
        const idxB = pIdx * 2 + 1;

        if (elapsed < pr.triggerSec || elapsed >= pr.resonanceEndSec) {
          this.couplerMesh.setMatrixAt(idxA, this.zeroMatrix);
          this.couplerMesh.setMatrixAt(idxB, this.zeroMatrix);
          continue;
        }

        anyCouplerActive = true;
        const rU = (elapsed - pr.triggerSec) / (pr.resonanceEndSec - pr.triggerSec);
        const alpha =
          rU < 0.22
            ? smoothstep(0, 0.22, rU)
            : Math.pow(1 - (rU - 0.22) / 0.78, 1.5);
        const bridgeSpan = 2.45; // bridges cleanly underneath rotated edge pieces (~±10.45) to outer grid rim (±8.0) along exact opposing coordinates
        const bridgeCenterOffset = BOARD_HALF_SPAN + bridgeSpan * 0.5;
        const posA = plan.pieceTracks[pr.pair.slotIndexA].profile.finalPos;
        const posB = plan.pieceTracks[pr.pair.slotIndexB].profile.finalPos;
        const beamW = 0.055 * (0.72 + 0.45 * alpha);

        this.tmpColor.setScalar(alpha * 0.58);

        if (pr.pair.axis === 'vertical') {
          this.dummyPos.set(posA.x, cfg.gridLineVerticalY + 0.004, -bridgeCenterOffset);
          this.dummyScale.set(beamW, 1, bridgeSpan);
          this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
          this.couplerMesh.setMatrixAt(idxA, this.dummyMatrix);
          this.couplerMesh.setColorAt(idxA, this.tmpColor);

          this.dummyPos.set(posB.x, cfg.gridLineVerticalY + 0.004, bridgeCenterOffset);
          this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
          this.couplerMesh.setMatrixAt(idxB, this.dummyMatrix);
          this.couplerMesh.setColorAt(idxB, this.tmpColor);
        } else {
          this.dummyPos.set(-bridgeCenterOffset, cfg.gridLineHorizontalY + 0.004, posA.z);
          this.dummyScale.set(bridgeSpan, 1, beamW);
          this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
          this.couplerMesh.setMatrixAt(idxA, this.dummyMatrix);
          this.couplerMesh.setColorAt(idxA, this.tmpColor);

          this.dummyPos.set(bridgeCenterOffset, cfg.gridLineHorizontalY + 0.004, posB.z);
          this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
          this.couplerMesh.setMatrixAt(idxB, this.dummyMatrix);
          this.couplerMesh.setColorAt(idxB, this.tmpColor);
        }
      }
    }
    this.couplerMesh.visible = anyCouplerActive;
    if (anyCouplerActive) {
      this.couplerMesh.instanceMatrix.needsUpdate = true;
      if (this.couplerMesh.instanceColor) this.couplerMesh.instanceColor.needsUpdate = true;
    }

    // 3. Update 28 localized touchdown contact ripple rings
    let anyRippleActive = false;
    const rippleDurSec = cfg.contactRippleDurationMs / 1000;
    if (!isStandby && !plan.reducedMotion) {
      for (let i = 0; i < plan.pieceTracks.length; i++) {
        const track = plan.pieceTracks[i];
        const since = elapsed - track.contactTimeSec;
        if (since < 0 || since >= rippleDurSec) {
          this.rippleMesh.setMatrixAt(i, this.zeroMatrix);
          continue;
        }
        anyRippleActive = true;
        const u = since / rippleDurSec;
        const expand = 1 - Math.pow(1 - u, 2.35);
        const radius = track.profile.contactRingRadius * THREE.MathUtils.lerp(0.54, 1.14, expand);
        const brightness = Math.pow(1 - u, 1.85) * 0.36;

        this.dummyPos.set(
          track.profile.finalPos.x,
          track.profile.finalPos.y + 0.007,
          track.profile.finalPos.z
        );
        this.dummyScale.set(radius, 1, radius);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.rippleMesh.setMatrixAt(i, this.dummyMatrix);
        this.tmpColor.setScalar(brightness);
        this.rippleMesh.setColorAt(i, this.tmpColor);
      }
    }
    this.rippleMesh.visible = anyRippleActive;
    if (anyRippleActive) {
      this.rippleMesh.instanceMatrix.needsUpdate = true;
      if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
    }

    // 4. Update 100 independent beveled empty cell surfaces during MATRIX ACTIVATION (1000ms) -> BOARD_STANDBY
    let visCells = 0;
    let fullCells = 0;

    if (elapsed >= actStart) {
      for (let idx = 0; idx < 100; idx++) {
        const radial = this.cellRadialNorms[idx];
        // Center-out staggered birth strictly inside [10%, 92%] of the 1000ms activation window
        const cellStartU = 0.10 + radial * 0.42;
        const cellDurU = 0.40;
        const rawCellU = isStandby
          ? 1
          : THREE.MathUtils.clamp((actU - cellStartU) / cellDurU, 0, 1);

        if (rawCellU <= 0.001) {
          this.cellMesh.setMatrixAt(idx, this.zeroMatrix);
          continue;
        }

        visCells += 1;
        if (rawCellU >= 0.999) fullCells += 1;

        // Genuine architectural materialization: scale 0.06 -> 1.0 & rise -0.24 -> -0.046 (NOT flat opacity fade!)
        const growEase = 1 - Math.pow(1 - rawCellU, 2.9);
        const sXZ = THREE.MathUtils.lerp(cfg.cellBirthScaleXZ, 1.0, growEase);
        const sY = THREE.MathUtils.lerp(cfg.cellBirthScaleY, 1.0, growEase);
        const posY = THREE.MathUtils.lerp(cfg.cellBirthCenterY, cfg.cellFinalCenterY, growEase);

        const center = this.cellCenters[idx];
        this.dummyPos.set(center.x, posY, center.z);
        this.dummyScale.set(sXZ, sY, sXZ);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.cellMesh.setMatrixAt(idx, this.dummyMatrix);

        // Subtle metallic birth sheen settling cleanly into refined architectural obsidian-graphite
        const steadyBase = (Math.floor(idx / 10) + (idx % 10)) % 2 === 0
          ? this.colCellSteadyA
          : this.colCellSteadyB;
        const birthSheen = rawCellU < 1 ? Math.sin(rawCellU * Math.PI) * 0.78 : 0;
        this.tmpColor.copy(steadyBase).lerp(this.colCellBirth, birthSheen);
        this.cellMesh.setColorAt(idx, this.tmpColor);
      }
      this.cellMesh.instanceMatrix.needsUpdate = true;
      if (this.cellMesh.instanceColor) this.cellMesh.instanceColor.needsUpdate = true;
    }

    this.visibleCellCount = visCells;
    this.fullyGrownCellCount = fullCells;
  }

  /**
   * P2.7-A3 Inverse Fabrication:
   * Retracts all 100 beveled architectural cells and 22 unique equidistant grid lines cleanly
   * (650ms total, 45% grid recovery highlight, 70ms controlled radial matrix stagger — NEVER flat opacity fade!).
   */
  public updateInverseFabrication(
    progress01: number,
    plan: BoardConstructionPlan | null,
    options?: {
      readonly gridRecoveryHighlight?: number;
      readonly matrixStaggerMs?: number;
      readonly durationMs?: number;
    }
  ): void {
    const p = THREE.MathUtils.clamp(progress01, 0, 1);
    if (p >= 0.999) {
      this.resetAndHide();
      return;
    }
    if (p <= 0.001) {
      return;
    }

    const cfg = BOARD_CONSTRUCTION_CONFIG.tentative;
    const highlightGain = options?.gridRecoveryHighlight ?? 0.45;
    const durMs = Math.max(100, options?.durationMs ?? 650);
    const staggerMs = Math.max(0, options?.matrixStaggerMs ?? 70);
    // Controlled radial matrix stagger across the board (70ms total spread, NOT 100 × 70ms!)
    const staggerSpanU = Math.min(0.28, staggerMs / durMs);

    this.group.visible = true;
    this.couplerMesh.visible = false;
    this.rippleMesh.visible = false;
    this.dummyQuat.identity();

    // 1. Retract 100 beveled architectural cells (outer -> inner staggered contraction + silver recovery sheen)
    let visCells = 0;
    let fullCells = 0;
    const cellRetractDurU = 0.56;
    for (let idx = 0; idx < 100; idx++) {
      const invRadial = 1 - this.cellRadialNorms[idx]; // outer cells lead retraction slightly
      const startU = invRadial * staggerSpanU;
      const cellU = THREE.MathUtils.clamp((p - startU) / cellRetractDurU, 0, 1);
      if (cellU >= 0.999) {
        this.cellMesh.setMatrixAt(idx, this.zeroMatrix);
        continue;
      }

      visCells += 1;
      if (cellU <= 0.001) fullCells += 1;

      const shrinkEase = cellU * cellU * (3 - 2 * cellU);
      const sXZ = THREE.MathUtils.lerp(1.0, cfg.cellBirthScaleXZ * 0.75, shrinkEase);
      const sY = THREE.MathUtils.lerp(1.0, cfg.cellBirthScaleY * 0.65, shrinkEase);
      const posY = THREE.MathUtils.lerp(cfg.cellFinalCenterY, cfg.cellBirthCenterY, shrinkEase);

      const center = this.cellCenters[idx];
      this.dummyPos.set(center.x, posY, center.z);
      this.dummyScale.set(sXZ, sY, sXZ);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.cellMesh.setMatrixAt(idx, this.dummyMatrix);

      const steadyBase =
        (Math.floor(idx / 10) + (idx % 10)) % 2 === 0
          ? this.colCellSteadyA
          : this.colCellSteadyB;
      const recoverySheen = Math.sin(cellU * Math.PI) * highlightGain * 0.32;
      this.tmpColor.copy(steadyBase).lerp(this.colCellBirth, recoverySheen);
      this.cellMesh.setColorAt(idx, this.tmpColor);
    }
    this.cellMesh.instanceMatrix.needsUpdate = true;
    if (this.cellMesh.instanceColor) this.cellMesh.instanceColor.needsUpdate = true;
    this.visibleCellCount = visCells;
    this.fullyGrownCellCount = fullCells;

    // 2. Retract 22 unique grid lines (44 half-segments): 45% recovery highlight pulse -> retract cleanly to 0
    const lineCount = plan ? plan.lineOwnerships.length : 22;
    const lineFlare = Math.sin(smoothstep(0.05, 0.75, p) * Math.PI) * highlightGain;
    const lineRetractU = smoothstep(0.32, 0.99, p);
    const retractEase = 1 - lineRetractU * lineRetractU * (3 - 2 * lineRetractU);
    const halfLen = BOARD_HALF_SPAN * retractEase;

    let activeLines = 0;
    for (let i = 0; i < lineCount; i++) {
      const segNegIdx = i * 2;
      const segPosIdx = i * 2 + 1;
      if (halfLen <= 0.015) {
        this.lineMesh.setMatrixAt(segNegIdx, this.zeroMatrix);
        this.lineMesh.setMatrixAt(segPosIdx, this.zeroMatrix);
        continue;
      }

      activeLines += 1;
      const isVertical = plan ? plan.lineOwnerships[i].axis === 'vertical' : i < 11;
      const coord = plan
        ? plan.lineOwnerships[i].worldCoord
        : -BOARD_HALF_SPAN + (i % 11) * BOARD_CELL_SIZE;
      const isOuter = plan ? plan.lineOwnerships[i].isOuterFrame : i % 11 === 0 || i % 11 === 10;

      const baseWidth = isOuter ? cfg.gridLineWidth * 1.28 : cfg.gridLineWidth;
      const width = baseWidth * (1 + lineFlare * 1.35) * Math.max(0.15, retractEase);
      const steadyCol = isOuter ? this.colLineOuter : this.colLineInner;
      this.tmpColor.copy(steadyCol).lerp(this.colLineIgnite, Math.min(1, lineFlare * 1.35));

      const negCenter = -BOARD_HALF_SPAN + halfLen * 0.5;
      const posCenter = BOARD_HALF_SPAN - halfLen * 0.5;

      if (isVertical) {
        this.dummyPos.set(coord, cfg.gridLineVerticalY, negCenter);
        this.dummyScale.set(width, 1, halfLen);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segNegIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segNegIdx, this.tmpColor);

        this.dummyPos.set(coord, cfg.gridLineVerticalY, posCenter);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segPosIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segPosIdx, this.tmpColor);
      } else {
        this.dummyPos.set(negCenter, cfg.gridLineHorizontalY, coord);
        this.dummyScale.set(halfLen, 1, width);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segNegIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segNegIdx, this.tmpColor);

        this.dummyPos.set(posCenter, cfg.gridLineHorizontalY, coord);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.lineMesh.setMatrixAt(segPosIdx, this.dummyMatrix);
        this.lineMesh.setColorAt(segPosIdx, this.tmpColor);
      }
    }
    this.activeGridLineCount = activeLines;
    this.completedGridLineCount = activeLines;
    this.lineMesh.instanceMatrix.needsUpdate = true;
    if (this.lineMesh.instanceColor) this.lineMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.lineGeo.dispose();
    this.lineMat.dispose();
    this.cellGeo.dispose();
    this.cellMat.dispose();
    this.couplerGeo.dispose();
    this.couplerMat.dispose();
    this.rippleGeo.dispose();
    this.rippleMat.dispose();
  }
}

/**
 * Produces a complete, honest Phase 2.1 diagnostic snapshot for automated verification & audit.
 */
export function buildBoardConstructionDiagnostics(
  plan: BoardConstructionPlan | null,
  profiles: readonly DifferentialLandingProfile[],
  visuals: BoardConstructionVisuals,
  livePositions: readonly THREE.Vector3[],
  liveQuaternions: readonly THREE.Quaternion[],
  isConstructing: boolean,
  isStandby: boolean
): BoardConstructionDiagnostics {
  const behaviorCounts: Record<DifferentialLandingBehavior, number> = { A: 0, B: 0, C: 0, D: 0 };
  const typeCEdgeZones: string[] = [];

  for (const prof of profiles) {
    behaviorCounts[prof.behavior] += 1;
    if (prof.behavior === 'C') typeCEdgeZones.push(prof.zone);
  }

  let maxFinalPosError = 0;
  let maxFinalQuatErrorDeg = 0;
  if (isStandby || (plan && plan.elapsed >= plan.lastPieceLandEndSec)) {
    for (let i = 0; i < profiles.length; i++) {
      const dp = livePositions[i].distanceTo(profiles[i].finalPos);
      if (dp > maxFinalPosError) maxFinalPosError = dp;
      const dot = THREE.MathUtils.clamp(Math.abs(liveQuaternions[i].dot(profiles[i].finalQuat)), 0, 1);
      const deg = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
      if (deg > maxFinalQuatErrorDeg) maxFinalQuatErrorDeg = deg;
    }
  }

  const round1 = (v: number) => Math.round(v * 10) / 10;

  if (!plan) {
    return {
      active: false,
      phase: 'IDLE',
      elapsedMs: 0,
      totalDurationMs: 0,
      activationStartMs: 0,
      activationDurationMs: BOARD_CONSTRUCTION_CONFIG.confirmed.matrixActivationDurationMs,
      activationProgress: 0,
      behaviorCounts,
      typeCEdgeZones,
      landedPieceCount: 0,
      triggeredPairCount: 0,
      completedPairCount: 0,
      activeGridLineCount: 0,
      completedGridLineCount: 0,
      visibleCellCount: 0,
      fullyGrownCellCount: 0,
      parallelOverlapMs: 0,
      allPairsObeyPostLandGate: true,
      firstPairTriggerMs: 0,
      lastPieceLandEndMs: 0,
      maxFinalPosError: 0,
      maxFinalQuatErrorDeg: 0,
      pairTimeline: [],
      pieceProfiles: profiles.map((p) => ({
        pieceId: p.pieceId,
        role: p.role,
        zone: p.zone,
        behavior: p.behavior,
        stagingHeightY: round1(p.stagingPos.y - p.finalPos.y),
        delayMs: round1(p.delaySec * 1000),
        durationMs: round1(p.durationSec * 1000),
        landEndMs: round1(p.landEndSec * 1000),
        bouncePeakY: Math.round(p.bouncePeakY * 1000) / 1000,
        edgeCantDeg: round1(THREE.MathUtils.radToDeg(p.edgeCantRad)),
        flipDeg: p.behavior === 'C' ? 360 : 0,
        yawOffsetDeg: round1(THREE.MathUtils.radToDeg(p.yawOffsetRad)),
      })),
    };
  }

  const elapsed = isStandby ? plan.totalDurationSec : plan.elapsed;
  let landedPieceCount = 0;
  for (const t of plan.pieceTracks) {
    if (elapsed >= t.landEndSec) landedPieceCount += 1;
  }

  let triggeredPairCount = 0;
  let completedPairCount = 0;
  let allPairsObeyPostLandGate = true;
  const pairTimeline = plan.pairRuntimes.map((pr) => {
    if (elapsed >= pr.triggerSec) triggeredPairCount += 1;
    if (elapsed >= pr.resonanceEndSec) completedPairCount += 1;
    const gateDeltaMs = (pr.triggerSec - Math.max(pr.landEndASec, pr.landEndBSec)) * 1000;
    if (gateDeltaMs < -1e-3) allPairsObeyPostLandGate = false;

    const lineIndices = [
      ...pr.pair.exclusiveLineIndices,
      ...(pr.ownsSharedCenterLine && pr.pair.sharedCenterLineIndex !== null
        ? [pr.pair.sharedCenterLineIndex]
        : []),
    ];

    return {
      pairId: pr.pair.pairId,
      pieceIdA: pr.pair.pieceIdA,
      pieceIdB: pr.pair.pieceIdB,
      landEndAMs: round1(pr.landEndASec * 1000),
      landEndBMs: round1(pr.landEndBSec * 1000),
      triggerMs: round1(pr.triggerSec * 1000),
      resonanceEndMs: round1(pr.resonanceEndSec * 1000),
      gateDeltaMs: round1(gateDeltaMs),
      lineIndices,
    };
  });

  let phase: BoardConstructionDiagnostics['phase'] = 'IDLE';
  if (isStandby) {
    phase = 'BOARD_STANDBY';
  } else if (isConstructing) {
    if (elapsed >= plan.activationStartSec) phase = 'MATRIX_ACTIVATION';
    else if (triggeredPairCount > 0) phase = 'OPPOSING_RESONANCE';
    else phase = 'DIFFERENTIAL_LANDING';
  }

  const activationProgress = THREE.MathUtils.clamp(
    (elapsed - plan.activationStartSec) / Math.max(0.001, plan.activationDurationSec),
    0,
    1
  );

  const parallelOverlapMs = Math.max(
    0,
    (plan.lastPieceLandEndSec - plan.firstPairTriggerSec) * 1000
  );

  return {
    active: isConstructing || isStandby,
    phase,
    elapsedMs: round1(elapsed * 1000),
    totalDurationMs: round1(plan.totalDurationSec * 1000),
    activationStartMs: round1(plan.activationStartSec * 1000),
    activationDurationMs: round1(plan.activationDurationSec * 1000),
    activationProgress: Math.round(activationProgress * 1000) / 1000,
    behaviorCounts,
    typeCEdgeZones,
    landedPieceCount,
    triggeredPairCount,
    completedPairCount,
    activeGridLineCount: visuals.activeGridLineCount,
    completedGridLineCount: visuals.completedGridLineCount,
    visibleCellCount: visuals.visibleCellCount,
    fullyGrownCellCount: visuals.fullyGrownCellCount,
    parallelOverlapMs: round1(parallelOverlapMs),
    allPairsObeyPostLandGate,
    firstPairTriggerMs: round1(plan.firstPairTriggerSec * 1000),
    lastPieceLandEndMs: round1(plan.lastPieceLandEndSec * 1000),
    maxFinalPosError: Math.round(maxFinalPosError * 100000) / 100000,
    maxFinalQuatErrorDeg: Math.round(maxFinalQuatErrorDeg * 10000) / 10000,
    pairTimeline,
    pieceProfiles: plan.pieceTracks.map((t) => ({
      pieceId: t.profile.pieceId,
      role: t.profile.role,
      zone: t.profile.zone,
      behavior: t.profile.behavior,
      stagingHeightY: round1(t.startPos.y - t.profile.finalPos.y),
      delayMs: round1(t.delaySec * 1000),
      durationMs: round1(t.durationSec * 1000),
      landEndMs: round1(t.landEndSec * 1000),
      bouncePeakY: Math.round(t.profile.bouncePeakY * 1000) / 1000,
      edgeCantDeg: round1(THREE.MathUtils.radToDeg(t.profile.edgeCantRad)),
      flipDeg: t.profile.behavior === 'C' ? 360 : 0,
      yawOffsetDeg: round1(THREE.MathUtils.radToDeg(t.profile.yawOffsetRad)),
    })),
  };
}

// ============================================================================
// Phase 2.1 Rev.1 (Task A) — Dual-Pose Calibration & Recovery Infrastructure
// ============================================================================

interface PiecePoseTrack {
  readonly record: PeripheralOrientationRecord;
  readonly finalPos: THREE.Vector3;
  phase: PeripheralPosePhase;
  currentYawRad: number;
  fromYawRad: number;
  toYawRad: number;
  elapsedSec: number;
  durationSec: number;
  // Auxiliary coupling vibration (damped micro-oscillation strictly around restYawRad; NEVER straightens!)
  auxElapsedSec: number;
  auxDurationSec: number;
  auxIntensity: number;
  auxSign: number;
}

export interface CalibrationDiagnosticOptions {
  readonly primaryPieceIds?: readonly string[];
  readonly auxiliaryPieceIds?: readonly string[];
  readonly restHoldMs?: number;
  readonly calibrationMs?: number;
  readonly regularHoldMs?: number;
  readonly recoveryMs?: number;
}

interface DiagnosticCycleRuntime {
  active: boolean;
  stage: 'idle' | 'rest_hold' | 'calibrating' | 'regular_hold' | 'recovering' | 'completed';
  elapsedSec: number;
  restHoldSec: number;
  calibrationSec: number;
  regularHoldSec: number;
  recoverySec: number;
  primaryPieceIds: readonly string[];
  auxiliaryPieceIds: readonly string[];
  calibratedTriggered: boolean;
  recoveryTriggered: boolean;
  maxPrimaryCalibrationErrorDeg: number;
  maxPrimaryRecoveryErrorDeg: number;
  auxiliaryStraightenedAny: boolean;
}

const _poseUpAxis = new THREE.Vector3(0, 1, 0);
const _poseYawQuat = new THREE.Quaternion();
const _boardCheckCorner = new THREE.Vector3();

/**
 * Reusable dual-pose runtime controller for all 28 peripheral pieces in `BOARD_STANDBY`
 * (and ready for future Phase 2.2+ Resonance Clearance integration without building elimination yet):
 * - Maintains both `restOrientation` (controlled irregular yaw) and `regularResonanceOrientation` (exact axial yaw).
 * - Transitions ONLY designated primary-response pieces along the shortest planar yaw path within
 *   the confirmed `260ms` A Magnetic Alignment window (zero extra wait time).
 * - Supports seamless continuous mid-transition interruption & retargeting from live runtime yaw.
 * - Restores every calibrated piece to its EXACT SAME original `restOrientation` (never re-randomizes).
 * - Auxiliary neighbors receive damped vibration + subtle highlight strictly around `restOrientation`,
 *   never straightening into `regularResonanceOrientation`.
 */
export class PeripheralPoseController {
  private readonly records: readonly PeripheralOrientationRecord[];
  private readonly tracks: PiecePoseTrack[];
  private readonly indexByPieceId = new Map<string, number>();

  private diagnostic: DiagnosticCycleRuntime = {
    active: false,
    stage: 'idle',
    elapsedSec: 0,
    restHoldSec: 0.4,
    calibrationSec: PERIPHERAL_ORIENTATION_CONFIG.tentative.calibrationDurationMs / 1000,
    regularHoldSec: 0.65,
    recoverySec: PERIPHERAL_ORIENTATION_CONFIG.tentative.recoveryDurationMs / 1000,
    primaryPieceIds: [],
    auxiliaryPieceIds: [],
    calibratedTriggered: false,
    recoveryTriggered: false,
    maxPrimaryCalibrationErrorDeg: 0,
    maxPrimaryRecoveryErrorDeg: 0,
    auxiliaryStraightenedAny: false,
  };

  constructor(
    orientationRecords: readonly PeripheralOrientationRecord[],
    perimeterSlots: readonly Phase2PerimeterSlot[]
  ) {
    this.records = orientationRecords;
    this.tracks = orientationRecords.map((record, i) => {
      this.indexByPieceId.set(record.pieceId, i);
      return {
        record,
        finalPos: perimeterSlots[i].targetPos.clone(),
        phase: 'rest',
        currentYawRad: record.restYawRad,
        fromYawRad: record.restYawRad,
        toYawRad: record.restYawRad,
        elapsedSec: 0,
        durationSec: 0,
        auxElapsedSec: 0,
        auxDurationSec: 0,
        auxIntensity: 0,
        auxSign: i % 2 === 0 ? 1 : -1,
      };
    });
  }

  public getOrientationRecords(): readonly PeripheralOrientationRecord[] {
    return this.records;
  }

  /** Returns true when all 28 peripheral dual-pose tracks are completely settled in `rest` phase. */
  public isSettledAtRest(): boolean {
    for (const t of this.tracks) {
      if (t.phase !== 'rest') return false;
      if (t.auxDurationSec > 0 && t.auxIntensity > 0.01) return false;
    }
    return true;
  }

  /** Resets all 28 peripheral pieces cleanly to their exact original `restOrientation`. */
  public resetToRest(): void {
    this.diagnostic.active = false;
    this.diagnostic.stage = 'idle';
    this.diagnostic.elapsedSec = 0;
    this.diagnostic.calibratedTriggered = false;
    this.diagnostic.recoveryTriggered = false;
    for (const t of this.tracks) {
      t.phase = 'rest';
      t.currentYawRad = t.record.restYawRad;
      t.fromYawRad = t.record.restYawRad;
      t.toYawRad = t.record.restYawRad;
      t.elapsedSec = 0;
      t.durationSec = 0;
      t.auxElapsedSec = 0;
      t.auxDurationSec = 0;
      t.auxIntensity = 0;
    }
  }

  /**
   * Smoothly calibrates ONLY the specified primary-response pieces from their exact live orientation
   * toward `regularResonanceOrientation` (`yaw = 0`) along the shortest valid angular path.
   * Supports continuous mid-flight interruption without snapping.
   */
  public calibratePrimaryPieces(
    pieceIds: readonly string[],
    durationMs?: number,
    reducedMotion = false
  ): number {
    const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;
    const durMs =
      durationMs ??
      (reducedMotion ? tent.reducedMotionCalibrationDurationMs : tent.calibrationDurationMs);
    const durSec = Math.max(0.02, durMs / 1000);
    let count = 0;

    for (const id of pieceIds) {
      const idx = this.indexByPieceId.get(id);
      if (idx === undefined) continue;
      const t = this.tracks[idx];
      // Snapshot exact live yaw for C0/C1 seamless mid-transition interruption
      t.fromYawRad = t.currentYawRad;
      t.toYawRad = 0;
      t.elapsedSec = 0;
      t.durationSec = durSec;
      t.phase = 'calibrating';
      count += 1;
    }
    return count;
  }

  /**
   * Smoothly recovers specified pieces (or all non-rest pieces if omitted) from their exact live
   * orientation back to their EXACT SAME original `restOrientation` (never re-randomizes).
   */
  public recoverPiecesToRest(
    pieceIds?: readonly string[],
    durationMs?: number,
    reducedMotion = false
  ): number {
    const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;
    const durMs =
      durationMs ??
      (reducedMotion ? tent.reducedMotionRecoveryDurationMs : tent.recoveryDurationMs);
    const durSec = Math.max(0.02, durMs / 1000);
    let count = 0;

    const targetIndices: number[] = [];
    if (pieceIds && pieceIds.length > 0) {
      for (const id of pieceIds) {
        const idx = this.indexByPieceId.get(id);
        if (idx !== undefined) targetIndices.push(idx);
      }
    } else {
      for (let i = 0; i < this.tracks.length; i++) {
        if (
          this.tracks[i].phase !== 'rest' ||
          Math.abs(this.tracks[i].currentYawRad - this.tracks[i].record.restYawRad) > 1e-6
        ) {
          targetIndices.push(i);
        }
      }
    }

    for (const idx of targetIndices) {
      const t = this.tracks[idx];
      t.fromYawRad = t.currentYawRad;
      t.toYawRad = t.record.restYawRad;
      t.elapsedSec = 0;
      t.durationSec = durSec;
      t.phase = 'recovering';
      count += 1;
    }
    return count;
  }

  /**
   * Applies damped auxiliary coupling vibration + specular sheen strictly around each piece's
   * existing `restOrientation` (auxiliary pieces NEVER straighten to `regularResonanceOrientation`).
   */
  public triggerAuxiliaryFeedback(
    pieceIds: readonly string[],
    intensity = 0.7,
    reducedMotion = false
  ): number {
    if (reducedMotion) return 0;
    const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0.1, 1.0);
    const durSec = tent.auxiliaryVibeDurationMs / 1000;
    let count = 0;

    for (const id of pieceIds) {
      const idx = this.indexByPieceId.get(id);
      if (idx === undefined) continue;
      const t = this.tracks[idx];
      // Primary-response pieces take absolute precedence over auxiliary coupling
      if (t.phase === 'calibrating' || t.phase === 'regular') continue;
      t.auxElapsedSec = 0;
      t.auxDurationSec = durSec;
      t.auxIntensity = Math.max(t.auxIntensity, clampedIntensity);
      count += 1;
    }
    return count;
  }

  /**
   * Starts a self-contained P2.1 Rev.1 Task A diagnostic cycle demonstrating:
   * 1. Rest orientation hold (`rest_hold`)
   * 2. Selected primary pieces calibrating `restOrientation -> regularResonanceOrientation` within `260ms`
   *    (covering elongated, normal, and compact categories) while auxiliary neighbors vibrate without straightening
   * 3. Regular alignment hold (`regular_hold`)
   * 4. Smooth recovery back to exact original `restOrientation` (`recovering` -> `completed`)
   */
  public startCalibrationDiagnosticCycle(
    options?: CalibrationDiagnosticOptions,
    reducedMotion = false
  ): {
    readonly primaryPieceIds: readonly string[];
    readonly auxiliaryPieceIds: readonly string[];
    readonly totalDurationMs: number;
  } {
    this.resetToRest();
    const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;

    // Default curated representative set across all 4 edges & all 3 shape categories:
    // - Primary (participating pieces):
    //   P03 (TOP, elongated 4×1, +9.00°), P12 (TOP, compact 2×2, +30.44°),
    //   P23 (BOTTOM, normal 2×3, -18.14°), P25 (BOTTOM, compact 2×2, +22.17°),
    //   P09 (LEFT, normal 2×3, +24.57°), P15 (RIGHT, normal 2×3, -17.58°)
    // - Auxiliary tilted neighbors (damped vibration + highlight ONLY; stay tilted in restOrientation!):
    //   P06 (TOP, elongated 1×4, -8.38°), P08 (TOP, normal 2×3, -13.84°), P11 (LEFT, normal 2×3, -21.33°)
    const defaultPrimary = ['P03', 'P12', 'P23', 'P25', 'P09', 'P15'].filter((id) => {
      const idx = this.indexByPieceId.get(id);
      return idx !== undefined && this.tracks[idx].record.participatesInRandom;
    });
    const defaultAuxiliary = ['P06', 'P08', 'P11'].filter((id) => {
      const idx = this.indexByPieceId.get(id);
      return idx !== undefined && !defaultPrimary.includes(id);
    });

    const primaryIds =
      options?.primaryPieceIds && options.primaryPieceIds.length > 0
        ? [...options.primaryPieceIds]
        : defaultPrimary;
    const auxiliaryIds =
      options?.auxiliaryPieceIds && options.auxiliaryPieceIds.length > 0
        ? [...options.auxiliaryPieceIds]
        : defaultAuxiliary;

    const restHoldMs = options?.restHoldMs ?? (reducedMotion ? 160 : 450);
    const calibrationMs =
      options?.calibrationMs ??
      (reducedMotion ? tent.reducedMotionCalibrationDurationMs : tent.calibrationDurationMs);
    const regularHoldMs = options?.regularHoldMs ?? (reducedMotion ? 220 : 720);
    const recoveryMs =
      options?.recoveryMs ??
      (reducedMotion ? tent.reducedMotionRecoveryDurationMs : tent.recoveryDurationMs);

    this.diagnostic = {
      active: true,
      stage: 'rest_hold',
      elapsedSec: 0,
      restHoldSec: restHoldMs / 1000,
      calibrationSec: calibrationMs / 1000,
      regularHoldSec: regularHoldMs / 1000,
      recoverySec: recoveryMs / 1000,
      primaryPieceIds: primaryIds,
      auxiliaryPieceIds: auxiliaryIds,
      calibratedTriggered: false,
      recoveryTriggered: false,
      maxPrimaryCalibrationErrorDeg: 0,
      maxPrimaryRecoveryErrorDeg: 0,
      auxiliaryStraightenedAny: false,
    };

    return {
      primaryPieceIds: primaryIds,
      auxiliaryPieceIds: auxiliaryIds,
      totalDurationMs: restHoldMs + calibrationMs + regularHoldMs + recoveryMs,
    };
  }

  /** Stops any active diagnostic cycle and smoothly recovers all pieces to original `restOrientation`. */
  public interruptDiagnosticAndRecover(durationMs?: number, reducedMotion = false): void {
    this.diagnostic.active = false;
    this.diagnostic.stage = 'idle';
    this.recoverPiecesToRest(undefined, durationMs, reducedMotion);
  }

  /** Advances active dual-pose calibration/recovery tracks and diagnostic cycle (zero GC). */
  public step(dt: number, reducedMotion: boolean): void {
    // 1. Advance self-contained diagnostic sequence if active
    if (this.diagnostic.active) {
      const d = this.diagnostic;
      d.elapsedSec += dt;

      const tCalStart = d.restHoldSec;
      const tRegStart = tCalStart + d.calibrationSec;
      const tRecStart = tRegStart + d.regularHoldSec;
      const tEnd = tRecStart + d.recoverySec;

      if (d.elapsedSec < tCalStart) {
        d.stage = 'rest_hold';
      } else if (d.elapsedSec < tRegStart) {
        d.stage = 'calibrating';
        if (!d.calibratedTriggered) {
          d.calibratedTriggered = true;
          this.calibratePrimaryPieces(d.primaryPieceIds, d.calibrationSec * 1000, reducedMotion);
          this.triggerAuxiliaryFeedback(d.auxiliaryPieceIds, 0.7, reducedMotion);
        }
      } else if (d.elapsedSec < tRecStart) {
        d.stage = 'regular_hold';
      } else if (d.elapsedSec < tEnd) {
        d.stage = 'recovering';
        if (!d.recoveryTriggered) {
          d.recoveryTriggered = true;
          this.recoverPiecesToRest(d.primaryPieceIds, d.recoverySec * 1000, reducedMotion);
        }
      } else {
        d.stage = 'completed';
        d.active = false;
      }
    }

    // 2. Advance every piece's dual-pose yaw interpolation & auxiliary coupling vibration
    for (let i = 0; i < this.tracks.length; i++) {
      const t = this.tracks[i];

      if (t.phase === 'calibrating' || t.phase === 'recovering') {
        t.elapsedSec = Math.min(t.durationSec, t.elapsedSec + dt);
        const u = t.durationSec > 1e-6 ? THREE.MathUtils.clamp(t.elapsedSec / t.durationSec, 0, 1) : 1;
        // Crisp industrial cubic ease-out for magnetic alignment, smooth S-curve for rest recovery
        const ease =
          t.phase === 'calibrating'
            ? 1 - Math.pow(1 - u, 2.65)
            : u * u * (3 - 2 * u);
        t.currentYawRad = THREE.MathUtils.lerp(t.fromYawRad, t.toYawRad, ease);

        if (u >= 1) {
          t.currentYawRad = t.toYawRad;
          t.phase = t.phase === 'calibrating' ? 'regular' : 'rest';
        }
      }

      if (t.auxDurationSec > 0 && t.auxElapsedSec < t.auxDurationSec) {
        t.auxElapsedSec = Math.min(t.auxDurationSec, t.auxElapsedSec + dt);
        if (t.auxElapsedSec >= t.auxDurationSec) {
          t.auxIntensity = 0;
          t.auxDurationSec = 0;
        }
      }
    }

    // 3. Record live diagnostic verification metrics at regular_hold & completion
    if (this.diagnostic.stage === 'regular_hold') {
      let maxCalErr = 0;
      for (const id of this.diagnostic.primaryPieceIds) {
        const idx = this.indexByPieceId.get(id);
        if (idx === undefined) continue;
        const err = Math.abs(THREE.MathUtils.radToDeg(this.tracks[idx].currentYawRad));
        if (err > maxCalErr) maxCalErr = err;
      }
      this.diagnostic.maxPrimaryCalibrationErrorDeg = Math.round(maxCalErr * 10000) / 10000;

      for (const id of this.diagnostic.auxiliaryPieceIds) {
        const idx = this.indexByPieceId.get(id);
        if (idx === undefined) continue;
        const tr = this.tracks[idx];
        if (tr.phase === 'calibrating' || tr.phase === 'regular') {
          this.diagnostic.auxiliaryStraightenedAny = true;
        }
      }
    } else if (this.diagnostic.stage === 'completed') {
      let maxRecErr = 0;
      for (const id of this.diagnostic.primaryPieceIds) {
        const idx = this.indexByPieceId.get(id);
        if (idx === undefined) continue;
        const tr = this.tracks[idx];
        const err = Math.abs(THREE.MathUtils.radToDeg(tr.currentYawRad - tr.record.restYawRad));
        if (err > maxRecErr) maxRecErr = err;
      }
      this.diagnostic.maxPrimaryRecoveryErrorDeg = Math.round(maxRecErr * 10000) / 10000;
    }
  }

  /**
   * Writes the live pose of piece `slotIndex` into `outQuat` (zero GC) and returns highlight boost.
   */
  public evaluatePiecePose(
    slotIndex: number,
    outQuat: THREE.Quaternion
  ): { readonly envBoost: number; readonly liveYawRad: number } {
    const t = this.tracks[slotIndex];
    const tent = PERIPHERAL_ORIENTATION_CONFIG.tentative;
    let liveYawRad = t.currentYawRad;
    let envBoost = 0;

    if (t.phase === 'calibrating') {
      const u = t.durationSec > 1e-6 ? t.elapsedSec / t.durationSec : 1;
      envBoost = Math.max(envBoost, Math.sin(u * Math.PI) * 0.72 + 0.18);
    } else if (t.phase === 'regular') {
      envBoost = Math.max(envBoost, 0.42);
    } else if (t.phase === 'recovering') {
      const u = t.durationSec > 1e-6 ? t.elapsedSec / t.durationSec : 1;
      envBoost = Math.max(envBoost, (1 - u) * 0.32);
    }

    if (t.auxDurationSec > 0 && t.auxIntensity > 0) {
      const au = THREE.MathUtils.clamp(t.auxElapsedSec / t.auxDurationSec, 0, 1);
      const decay = Math.pow(1 - au, 1.85);
      const vibeRad =
        THREE.MathUtils.degToRad(tent.auxiliaryVibeAmpDeg) *
        t.auxIntensity *
        decay *
        Math.sin(au * Math.PI * 4) *
        t.auxSign;
      liveYawRad += vibeRad;
      envBoost = Math.max(envBoost, decay * t.auxIntensity * 0.48);
    }

    if (Math.abs(liveYawRad) > 1e-7) {
      _poseYawQuat.setFromAxisAngle(_poseUpAxis, liveYawRad);
      outQuat.copy(t.record.regularResonanceOrientation).premultiply(_poseYawQuat).normalize();
    } else {
      outQuat.copy(t.record.regularResonanceOrientation);
    }

    return { envBoost, liveYawRad };
  }

  /** Produces a complete per-piece orientation & geometric safety audit report. */
  public buildDiagnostics(
    livePositions: readonly THREE.Vector3[],
    liveQuaternions: readonly THREE.Quaternion[],
    clusterSlots: readonly ClusterSlotDefinition[]
  ): PeripheralPoseDiagnostics {
    const obb = auditClusterObbSafety(clusterSlots, livePositions, liveQuaternions);
    const categoryCounts: Record<PieceShapeCategory, number> = {
      elongated: 0,
      normal: 0,
      compact: 0,
    };

    let participatingCount = 0;
    let edgeTotal = 0;
    let edgeParticipatingCount = 0;
    let cornerTotal = 0;
    let cornerParticipatingCount = 0;
    let allWithinAngleCaps = true;
    let maxCenterPosError = 0;
    let maxRestRecoveryErrorDeg = 0;
    let globalMinBoardClearance = Infinity;

    const r4 = (v: number) => Math.round(v * 10000) / 10000;
    const qTuple = (q: THREE.Quaternion): readonly [number, number, number, number] => [
      r4(q.x),
      r4(q.y),
      r4(q.z),
      r4(q.w),
    ];

    const pieces: PeripheralPosePieceAudit[] = this.tracks.map((t, i) => {
      const rec = t.record;
      categoryCounts[rec.shape.category] += 1;
      if (rec.participatesInRandom) participatingCount += 1;
      if (rec.role === 'edge') {
        edgeTotal += 1;
        if (rec.participatesInRandom) edgeParticipatingCount += 1;
      } else {
        cornerTotal += 1;
        if (rec.participatesInRandom) cornerParticipatingCount += 1;
      }

      const withinAngleCap = Math.abs(rec.restYawDeg) <= rec.shape.maxAllowedDeg + 1e-6;
      if (!withinAngleCap) allWithinAngleCaps = false;

      const centerPosError = livePositions[i].distanceTo(t.finalPos);
      if (centerPosError > maxCenterPosError) maxCenterPosError = centerPosError;

      const dotReg = THREE.MathUtils.clamp(
        Math.abs(liveQuaternions[i].dot(rec.regularResonanceOrientation)),
        0,
        1
      );
      const errorFromRegularDeg = THREE.MathUtils.radToDeg(2 * Math.acos(dotReg));

      const dotRest = THREE.MathUtils.clamp(
        Math.abs(liveQuaternions[i].dot(rec.restOrientation)),
        0,
        1
      );
      const errorFromRestDeg = THREE.MathUtils.radToDeg(2 * Math.acos(dotRest));
      if (t.phase === 'rest' && errorFromRestDeg > maxRestRecoveryErrorDeg) {
        maxRestRecoveryErrorDeg = errorFromRestDeg;
      }

      // Exact board XZ boundary [-8, +8] clearance across all 8 OBB corners of every cell
      const cSlot = clusterSlots[i];
      let pieceMinBoardClearance = Infinity;
      for (let c = 0; c < cSlot.localCellOffsets.length; c++) {
        const off = cSlot.localCellOffsets[c];
        for (const sx of [-CELL_OBB_HALF_XY, CELL_OBB_HALF_XY]) {
          for (const sy of [-CELL_OBB_HALF_XY, CELL_OBB_HALF_XY]) {
            for (const sz of [-cSlot.halfThickness, cSlot.halfThickness]) {
              _boardCheckCorner
                .set(off.x + sx, off.y + sy, off.z + sz)
                .applyQuaternion(liveQuaternions[i])
                .add(livePositions[i]);
              const dx = Math.max(0, Math.abs(_boardCheckCorner.x) - BOARD_HALF_SPAN);
              const dz = Math.max(0, Math.abs(_boardCheckCorner.z) - BOARD_HALF_SPAN);
              const d = Math.hypot(dx, dz);
              if (d < pieceMinBoardClearance) pieceMinBoardClearance = d;
            }
          }
        }
      }
      if (pieceMinBoardClearance < globalMinBoardClearance) {
        globalMinBoardClearance = pieceMinBoardClearance;
      }

      return {
        pieceId: rec.pieceId,
        role: rec.role,
        zone: rec.zone,
        orderInZone: rec.orderInZone,
        shapeCategory: rec.shape.category,
        bbox: `${rec.shape.bboxCols}x${rec.shape.bboxRows}`,
        aspectRatio: rec.shape.aspectRatio,
        cellCount: rec.shape.cellCount,
        maxAllowedDeg: rec.shape.maxAllowedDeg,
        participatesInRandom: rec.participatesInRandom,
        regularResonanceQuat: qTuple(rec.regularResonanceOrientation),
        restQuat: qTuple(rec.restOrientation),
        restYawDeg: rec.restYawDeg,
        liveYawDeg: Math.round(THREE.MathUtils.radToDeg(t.currentYawRad) * 100) / 100,
        posePhase: t.phase,
        isAuxiliaryVibrating: t.auxDurationSec > 0 && t.auxIntensity > 0,
        centerPosError: Math.round(centerPosError * 100000) / 100000,
        errorFromRegularDeg: r4(errorFromRegularDeg),
        errorFromRestDeg: r4(errorFromRestDeg),
        withinAngleCap,
        minBoardClearance: r4(pieceMinBoardClearance),
      };
    });

    return {
      totalPieces: this.tracks.length,
      participatingCount,
      participationRatio: r4(participatingCount / Math.max(1, this.tracks.length)),
      edgeTotal,
      edgeParticipatingCount,
      cornerTotal,
      cornerParticipatingCount,
      denominatorScope: PERIPHERAL_ORIENTATION_CONFIG.tentative.denominatorScope,
      seed: PERIPHERAL_ORIENTATION_CONFIG.tentative.seed,
      categoryCounts,
      allWithinAngleCaps,
      maxCenterPosError: Math.round(maxCenterPosError * 100000) / 100000,
      maxRestRecoveryErrorDeg: r4(maxRestRecoveryErrorDeg),
      minBoardClearance: r4(globalMinBoardClearance),
      obbOverlappingPiecePairs: obb.obbOverlappingPiecePairs,
      minObbSurfaceGap: obb.minObbSurfaceGap,
      minObbPair: obb.minObbPair,
      diagnosticCycle: {
        active: this.diagnostic.active,
        stage: this.diagnostic.stage,
        elapsedMs: Math.round(this.diagnostic.elapsedSec * 1000 * 10) / 10,
        primaryPieceIds: this.diagnostic.primaryPieceIds,
        auxiliaryPieceIds: this.diagnostic.auxiliaryPieceIds,
        maxPrimaryCalibrationErrorDeg: this.diagnostic.maxPrimaryCalibrationErrorDeg,
        maxPrimaryRecoveryErrorDeg: this.diagnostic.maxPrimaryRecoveryErrorDeg,
        auxiliaryStraightenedAny: this.diagnostic.auxiliaryStraightenedAny,
      },
      pieces,
    };
  }
}
