import * as THREE from 'three';
import {
  BOARD_CELL_SIZE,
  BOARD_GRID_SIZE,
  logicalToWorldCellCenter,
} from './boardConstruction';
import type {
  BackendCreateGameResponse,
  BackendDecision,
  BackendMove,
  BackendPieceShape,
  LlmBinding,
  QModelIdentity,
} from './gameApiClient';
import { smoothstep } from './rippleDeconstruction';
import type { FormalGameMode } from './wallBlueprint';

/**
 * MC-009-P3.1 — Authoritative X-RAY Spatial Transformation & View Switching Configuration.
 *
 * Strictly distinguishes confirmation tiers (per §30):
 * - `confirmed`: User-confirmed design specs (DD-034 / DD-035 / §08.5).
 * - `prototypeBaseline`: Accepted prototype default baselines (subject to empirical verification).
 * - `provisional`: Engineering/layout defaults open to tuning in P3.2–P3.4.
 */
export const XRAY_CONFIG = Object.freeze({
  confirmed: Object.freeze({
    cameraElevationDeg: 90.0,
    /** Tiny off-zenith epsilon keeping -Z strictly upward (row 0 top) without gimbal flip */
    cameraEffectiveElevationDeg: 89.92,
    layoutDefault: Object.freeze({ leftPct: 14, centerPct: 53, rightPct: 25, gutterPct: 8 }),
    layoutExpanded: Object.freeze({ leftPct: 10, centerPct: 42, rightPct: 40, gutterPct: 8 }),
    drawerTransitionMs: 420,
    planarSnapDurationMs: 290,
    breathingWaveBatchIntervalMs: 45,
    breathingWaveCellCycleMs: 260,
    breathingWaveIntensity: 0.75,
    breathingWaveBaseDurationMs: 440,
    /** 10-cell center-out symmetric pairs: (5,6)->(4,7)->(3,8)->(2,9)->(1,10) in 0-based indices */
    breathingWaveOrderPairs: Object.freeze([
      Object.freeze([4, 5] as const),
      Object.freeze([3, 6] as const),
      Object.freeze([2, 7] as const),
      Object.freeze([1, 8] as const),
      Object.freeze([0, 9] as const),
    ]),
  }),
  prototypeBaseline: Object.freeze({
    enterScanDurationMs: 800,
    enterScanIntensity: 0.65,
    exitCollapseDurationMs: 650,
    exitGlitchDensity: 0.85,
    exitReferenceWidthPx: 960,
    exitReferenceHeightPx: 540,
    exitHorizontalOffsetPxAt960: 15,
    exitHorizontalOffsetViewportRatio: 15 / 960,
    exitFragmentScale: 1.0,
    exitMorphologyRatios: Object.freeze({
      square: 0.2,
      shortRect: 0.4,
      strip: 0.25,
      irregular: 0.15,
    }),
  }),
  provisional: Object.freeze({
    rightSplitTopPct: 60,
    rightSplitBottomPct: 40,
    boardFlattenScaleY: 0.08,
    occupiedFlattenScaleY: 0.06,
    reducedMotionEnterMs: 280,
    reducedMotionExitMs: 280,
    reducedMotionDrawerMs: 140,
    reducedMotionPlanarSnapMs: 90,
    reducedMotionBreathingWaveMs: 180,
  }),
});

export type XRayViewState = 'NORMAL' | 'ENTERING_XRAY' | 'XRAY' | 'EXITING_XRAY';

export interface XRayBoardScreenRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Pure read-only observation context derived exclusively from the single authoritative
 * backend session & AiOrchestrator (B5 handoff boundary for P3.2 Q-analysis & P3.3 LLM Trace).
 */
export interface XRayObservationContext {
  readonly gameId: string | null;
  readonly lifecycleId: string | null;
  readonly mode: FormalGameMode | null;
  readonly model: QModelIdentity | null;
  readonly llm: LlmBinding | null;
  readonly stateVersion: number | null;
  readonly successfulSteps: number;
  readonly controlRevision: number | null;
  readonly runState: BackendCreateGameResponse['run_state'] | null;
  readonly score: number;
  readonly occupiedCells: number;
  readonly availablePieces: readonly (BackendPieceShape | null)[];
  readonly decisionId: string | null;
  readonly decisionStateVersion: number | null;
  readonly decisionStatus: BackendDecision['status'] | null;
  readonly decisionSelectedAction: BackendMove | null;
  readonly decisionDurationMs: number | null;
  readonly decisionFailureCode: string | null;
  readonly decisionFailureMessage: string | null;
  readonly lastCommitDecisionId: string | null;
  readonly lastCommitFromVersion: number | null;
  readonly lastCommitStateVersion: number | null;
  readonly lastCommitAction: BackendMove | null;
  readonly hasModelBindingFailure: boolean;
  readonly gameOver: boolean;
}

export interface XRayUiSnapshot {
  readonly viewState: XRayViewState;
  readonly active: boolean;
  readonly transitionProgress: number;
  readonly blueFilterStrength: number;
  readonly drawerExpanded: boolean;
  readonly drawerProgress: number;
  readonly canToggle: boolean;
  readonly canEnter: boolean;
  readonly canExit: boolean;
  readonly reducedMotion: boolean;
  readonly collapseSeed: number;
  readonly boardScreenRect?: XRayBoardScreenRect | null;
  readonly observation: XRayObservationContext;
}

export interface XRayDiagnostics {
  readonly viewState: XRayViewState;
  readonly transitionProgress: number;
  readonly xrayVisualFactor: number;
  readonly drawerExpanded: boolean;
  readonly drawerProgress: number;
  readonly enterCount: number;
  readonly exitCount: number;
  readonly lastEnterDurationMs: number | null;
  readonly lastExitDurationMs: number | null;
  readonly planarSnapCount: number;
  readonly breathingWaveCount: number;
  readonly breathingWaveLastDeduplicatedIntersections: number;
  readonly cameraElevationDeg: number;
  readonly boardScaleY: number;
  readonly occupiedScaleY: number;
  readonly postPassActive: boolean;
  readonly postPassRenderTargetAllocated: boolean;
  readonly postPassWidth: number;
  readonly postPassHeight: number;
  readonly fragmentMorphologyCounts: Readonly<Record<CollapseFragmentKind, number>>;
  readonly observation: XRayObservationContext;
}

export const EMPTY_XRAY_OBSERVATION: XRayObservationContext = Object.freeze({
  gameId: null,
  lifecycleId: null,
  mode: null,
  model: null,
  llm: null,
  stateVersion: null,
  successfulSteps: 0,
  controlRevision: null,
  runState: null,
  score: 0,
  occupiedCells: 0,
  availablePieces: Object.freeze([null, null, null] as const),
  decisionId: null,
  decisionStateVersion: null,
  decisionStatus: null,
  decisionSelectedAction: null,
  decisionDurationMs: null,
  decisionFailureCode: null,
  decisionFailureMessage: null,
  lastCommitDecisionId: null,
  lastCommitFromVersion: null,
  lastCommitStateVersion: null,
  lastCommitAction: null,
  hasModelBindingFailure: false,
  gameOver: false,
});

export function buildXRayObservationContext(
  session: BackendCreateGameResponse | null,
  occupiedCells: number
): XRayObservationContext {
  if (!session) return EMPTY_XRAY_OBSERVATION;
  const failCode = session.decision?.failure?.code ?? session.last_failure?.failure?.code ?? null;
  return {
    gameId: session.game_id,
    lifecycleId: session.lifecycle_id,
    mode: session.mode,
    model: session.model ?? null,
    llm: session.llm ?? null,
    stateVersion: session.state_version,
    successfulSteps: session.successful_steps,
    controlRevision: session.control_revision,
    runState: session.run_state,
    score: session.state.score,
    occupiedCells,
    availablePieces: session.state.available_pieces,
    decisionId: session.decision?.decision_id ?? null,
    decisionStateVersion: session.decision?.state_version ?? null,
    decisionStatus: session.decision?.status ?? null,
    decisionSelectedAction: session.decision?.selected_action ?? null,
    decisionDurationMs: session.decision?.decision_duration_ms ?? null,
    decisionFailureCode: failCode,
    decisionFailureMessage: session.decision?.failure?.message ?? null,
    lastCommitDecisionId: session.last_commit?.decision_id ?? null,
    lastCommitFromVersion: session.last_commit?.from_version ?? null,
    lastCommitStateVersion: session.last_commit?.state_version ?? null,
    lastCommitAction: session.last_commit?.action ?? null,
    hasModelBindingFailure:
      session.run_state === 'failed' && failCode === 'model_binding_invalid',
    gameOver: session.state.game_over,
  };
}

/**
 * Projects the exact 4 world corners of the real 10×10 board plane into viewport CSS pixels
 * so the interactive Q-value heatmap overlay aligns 1:1 across 1920×1080, 1440×900, 1280×800,
 * drawer expansion (420ms), and resize without duplicating WebGL geometry.
 */
export function projectXRayBoardScreenRect(
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number
): XRayBoardScreenRect | null {
  if (viewportWidth <= 0 || viewportHeight <= 0) return null;
  camera.updateMatrixWorld();
  const halfSpan = BOARD_GRID_SIZE * BOARD_CELL_SIZE * 0.5;
  const corners = [
    new THREE.Vector3(-halfSpan, 0.04, -halfSpan),
    new THREE.Vector3(halfSpan, 0.04, -halfSpan),
    new THREE.Vector3(halfSpan, 0.04, halfSpan),
    new THREE.Vector3(-halfSpan, 0.04, halfSpan),
  ];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pt of corners) {
    pt.project(camera);
    const sx = (pt.x * 0.5 + 0.5) * viewportWidth;
    const sy = (-pt.y * 0.5 + 0.5) * viewportHeight;
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 40 || height < 40) return null;
  // Quantize to 0.5px to keep crisp edges and prevent noise re-renders
  const q = (v: number) => Math.round(v * 2) / 2;
  return {
    left: q(minX),
    top: q(minY),
    width: q(width),
    height: q(height),
  };
}

/**
 * Computes exact analytical 90° top-down camera framing for the real Three.js 10×10 board
 * so it projects cleanly as a perfect square centered inside the `53%` (default) or `42%`
 * (drawer expanded) central analysis aperture across 1920×1080, 1440×900, and 1280×800.
 */
export function computeXRayCameraFraming(
  aspect: number,
  fovDeg: number,
  drawerProgress: number,
  outPos = new THREE.Vector3(),
  outLookAt = new THREE.Vector3()
): {
  readonly position: THREE.Vector3;
  readonly lookAt: THREE.Vector3;
  readonly distance: number;
  readonly elevationDeg: number;
  readonly centerScreenXRatio: number;
} {
  const safeAspect = Math.max(0.85, aspect);
  const t = THREE.MathUtils.clamp(drawerProgress, 0, 1);

  // Exact horizontal centers of the 53% (18%..71% -> 44.5%) and 42% (14%..56% -> 35.0%) center columns
  const centerScreenXRatio = THREE.MathUtils.lerp(0.445, 0.35, t);
  const centerWidthRatio = THREE.MathUtils.lerp(0.53, 0.42, t);

  const boardWorldSpan = BOARD_GRID_SIZE * BOARD_CELL_SIZE; // 16.0 u
  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));

  // Keep square board comfortably inside BOTH vertical clearance (66%..60%H for top/bottom HUD)
  // and horizontal column width (84% of center aperture width)
  const targetHeightFrac = THREE.MathUtils.lerp(0.66, 0.58, t);
  const maxBoardHeightFracFromWidth = (centerWidthRatio * 0.84) * safeAspect;
  const boardHeightFrac = Math.min(targetHeightFrac, maxBoardHeightFracFromWidth);

  const visibleHeightWorld = boardWorldSpan / Math.max(0.32, boardHeightFrac);
  const distance = visibleHeightWorld / (2 * halfFovTan);
  const visibleWidthWorld = visibleHeightWorld * safeAspect;

  // Screen NDC x = (centerScreenXRatio - 0.5) * 2. Moving camera lookAtX to the right shifts board left on screen!
  const lookAtX = (0.5 - centerScreenXRatio) * visibleWidthWorld;
  const lookAtZ = 0.0;

  const elevDeg = XRAY_CONFIG.confirmed.cameraEffectiveElevationDeg;
  const elevRad = THREE.MathUtils.degToRad(elevDeg);
  outLookAt.set(lookAtX, 0, lookAtZ);
  outPos.set(
    lookAtX,
    Math.sin(elevRad) * distance,
    Math.cos(elevRad) * distance + lookAtZ
  );

  return {
    position: outPos,
    lookAt: outLookAt,
    distance,
    elevationDeg: XRAY_CONFIG.confirmed.cameraElevationDeg,
    centerScreenXRatio,
  };
}

/**
 * Pure orthogonal X-RAY view state machine (strictly separated from backend `run_state`
 * and `decision.status`). Never pauses/resumes AI or modifies authoritative game state.
 */
export class XRayViewController {
  private state: XRayViewState = 'NORMAL';
  private transitionElapsedMs = 0;
  private transitionDurationMs: number = XRAY_CONFIG.prototypeBaseline.enterScanDurationMs;
  private drawerExpanded = false;
  private drawerProgress = 0;
  private enterCount = 0;
  private exitCount = 0;
  private lastEnterDurationMs: number | null = null;
  private lastExitDurationMs: number | null = null;
  private collapseSeed = 1;
  private transitionStartWallMs = 0;

  public getState(): XRayViewState {
    return this.state;
  }

  public isActive(): boolean {
    return this.state !== 'NORMAL';
  }

  public isInXRayOrEntering(): boolean {
    return this.state === 'ENTERING_XRAY' || this.state === 'XRAY';
  }

  public isTransitioning(): boolean {
    return this.state === 'ENTERING_XRAY' || this.state === 'EXITING_XRAY';
  }

  public getTransitionProgress(): number {
    if (this.state === 'NORMAL') return 0;
    if (this.state === 'XRAY') return 1;
    if (this.transitionDurationMs <= 0) return 1;
    return THREE.MathUtils.clamp(this.transitionElapsedMs / this.transitionDurationMs, 0, 1);
  }

  /** Continuous visual factor in [0, 1]: 0 = NORMAL 3D, 1 = XRAY 2D. */
  public getVisualFactor(): number {
    if (this.state === 'NORMAL') return 0;
    if (this.state === 'XRAY') return 1;
    const p = this.getTransitionProgress();
    const eased = smoothstep(0, 1, p);
    return this.state === 'ENTERING_XRAY' ? eased : 1 - eased;
  }

  public isDrawerExpanded(): boolean {
    return this.drawerExpanded;
  }

  public getDrawerProgress(): number {
    return this.drawerProgress;
  }

  public getCollapseSeed(): number {
    return this.collapseSeed;
  }

  public getStats() {
    return {
      enterCount: this.enterCount,
      exitCount: this.exitCount,
      lastEnterDurationMs: this.lastEnterDurationMs,
      lastExitDurationMs: this.lastExitDurationMs,
    };
  }

  public enter(reducedMotion: boolean, nowMs = performance.now()): boolean {
    if (this.state !== 'NORMAL') return false;
    this.state = 'ENTERING_XRAY';
    this.transitionElapsedMs = 0;
    this.transitionDurationMs = reducedMotion
      ? XRAY_CONFIG.provisional.reducedMotionEnterMs
      : XRAY_CONFIG.prototypeBaseline.enterScanDurationMs;
    this.transitionStartWallMs = nowMs;
    this.enterCount += 1;
    return true;
  }

  public exit(reducedMotion: boolean, nowMs = performance.now()): boolean {
    if (this.state !== 'XRAY') return false;
    this.state = 'EXITING_XRAY';
    this.transitionElapsedMs = 0;
    this.transitionDurationMs = reducedMotion
      ? XRAY_CONFIG.provisional.reducedMotionExitMs
      : XRAY_CONFIG.prototypeBaseline.exitCollapseDurationMs;
    this.transitionStartWallMs = nowMs;
    this.collapseSeed = (this.collapseSeed + 1) % 9973 + 1;
    this.exitCount += 1;
    return true;
  }

  public setDrawerExpanded(expanded: boolean): boolean {
    if (this.state !== 'XRAY' && this.state !== 'ENTERING_XRAY') return false;
    if (this.drawerExpanded === expanded) return false;
    this.drawerExpanded = expanded;
    return true;
  }

  /** High-priority immediate teardown (Restart / Exit / Mode Change / Authoritative Terminal Takeover). */
  public forceResetImmediate(): boolean {
    const wasActive = this.state !== 'NORMAL' || this.drawerExpanded || this.drawerProgress > 0;
    this.state = 'NORMAL';
    this.transitionElapsedMs = 0;
    this.drawerExpanded = false;
    this.drawerProgress = 0;
    return wasActive;
  }

  public step(
    dtSec: number,
    reducedMotion: boolean,
    nowMs = performance.now()
  ): { readonly stateChanged: boolean; readonly previousState: XRayViewState } {
    const prev = this.state;

    // Step 420ms Adaptive Detail Drawer space reallocation smoothly (independent of LIVE/PAUSED!)
    const drawerTarget = this.state === 'XRAY' && this.drawerExpanded ? 1 : 0;
    const drawerDurSec =
      (reducedMotion
        ? XRAY_CONFIG.provisional.reducedMotionDrawerMs
        : XRAY_CONFIG.confirmed.drawerTransitionMs) / 1000;
    if (this.drawerProgress !== drawerTarget) {
      const stepDelta = drawerDurSec > 0 ? dtSec / drawerDurSec : 1;
      if (this.drawerProgress < drawerTarget) {
        this.drawerProgress = Math.min(drawerTarget, this.drawerProgress + stepDelta);
      } else {
        this.drawerProgress = Math.max(drawerTarget, this.drawerProgress - stepDelta);
      }
    }

    if (this.state === 'ENTERING_XRAY' || this.state === 'EXITING_XRAY') {
      this.transitionElapsedMs = Math.min(
        this.transitionDurationMs,
        this.transitionElapsedMs + dtSec * 1000
      );
      if (this.transitionElapsedMs >= this.transitionDurationMs) {
        const measured = Math.round(nowMs - this.transitionStartWallMs);
        if (this.state === 'ENTERING_XRAY') {
          this.state = 'XRAY';
          this.lastEnterDurationMs = measured;
        } else {
          this.state = 'NORMAL';
          this.drawerExpanded = false;
          this.drawerProgress = 0;
          this.lastExitDurationMs = measured;
        }
        this.transitionElapsedMs = 0;
      }
    }

    return { stateChanged: this.state !== prev, previousState: prev };
  }
}

// ============================================================================
// XR.3 Breathing Wave (Plan B: Wave-Trailing Vanish, 45ms / 260ms / 75% / 440ms)
// ============================================================================

export interface BreathingWaveCellEntry {
  readonly row: number;
  readonly col: number;
  readonly key: number;
  readonly startDelayMs: number;
  readonly cycleDurationMs: number;
  readonly isIntersection: boolean;
  detached: boolean;
}

export interface BreathingWaveSchedule {
  readonly cells: readonly BreathingWaveCellEntry[];
  readonly totalDurationMs: number;
  readonly deduplicatedIntersections: number;
  readonly uniqueCellCount: number;
}

/**
 * Deterministically builds the XR.3 Breathing Wave cell schedule from authoritative
 * `clearedRows` and `clearedCols`. Center pair `(4, 5)` (1-based 5, 6) fires at `0ms`,
 * propagating outward at `45ms` intervals: `5,6 -> 4,7 -> 3,8 -> 2,9 -> 1,10`.
 * Intersecting cells are deduplicated strictly ONCE using the earliest arriving wave!
 */
export function buildBreathingWaveSchedule(
  clearedRows: readonly number[],
  clearedCols: readonly number[],
  reducedMotion = false
): BreathingWaveSchedule {
  const intervalMs = reducedMotion ? 16 : XRAY_CONFIG.confirmed.breathingWaveBatchIntervalMs;
  const cycleMs = reducedMotion
    ? Math.max(80, XRAY_CONFIG.provisional.reducedMotionBreathingWaveMs - 64)
    : XRAY_CONFIG.confirmed.breathingWaveCellCycleMs;

  const cellMap = new Map<number, { row: number; col: number; delayMs: number; hits: number }>();

  const registerCell = (row: number, col: number, alongIndex: number) => {
    if (row < 0 || row >= BOARD_GRID_SIZE || col < 0 || col >= BOARD_GRID_SIZE) return;
    // Distance from center pair (4, 5): 4/5 -> 0, 3/6 -> 1, 2/7 -> 2, 1/8 -> 3, 0/9 -> 4
    const batchStep = Math.floor(Math.abs(alongIndex - 4.5));
    const delayMs = batchStep * intervalMs;
    const key = row * BOARD_GRID_SIZE + col;
    const existing = cellMap.get(key);
    if (existing) {
      existing.hits += 1;
      if (delayMs < existing.delayMs) {
        existing.delayMs = delayMs;
      }
    } else {
      cellMap.set(key, { row, col, delayMs, hits: 1 });
    }
  };

  for (const row of clearedRows) {
    for (let col = 0; col < BOARD_GRID_SIZE; col++) {
      registerCell(row, col, col);
    }
  }
  for (const col of clearedCols) {
    for (let row = 0; row < BOARD_GRID_SIZE; row++) {
      registerCell(row, col, row);
    }
  }

  let deduplicatedIntersections = 0;
  let maxEndMs = 0;
  const cells: BreathingWaveCellEntry[] = [];
  for (const [key, item] of cellMap.entries()) {
    if (item.hits > 1) deduplicatedIntersections += 1;
    const endMs = item.delayMs + cycleMs;
    if (endMs > maxEndMs) maxEndMs = endMs;
    cells.push({
      row: item.row,
      col: item.col,
      key,
      startDelayMs: item.delayMs,
      cycleDurationMs: cycleMs,
      isIntersection: item.hits > 1,
      detached: false,
    });
  }

  return {
    cells,
    totalDurationMs: maxEndMs,
    deduplicatedIntersections,
    uniqueCellCount: cells.length,
  };
}

export interface BreathingWaveStartOptions {
  readonly clearedRows: readonly number[];
  readonly clearedCols: readonly number[];
  readonly totalScoreAfter: number;
  readonly scoreGained: number;
  readonly reducedMotion: boolean;
  readonly onCellVisualDetach: (row: number, col: number) => void;
  readonly onScoreSync?: (score: number, delta: number) => void;
  readonly onBoardSafeRelease: () => void;
  readonly onComplete: () => void;
}

/**
 * Single-WebGL pooled 2D Breathing Wave visual executor (1 InstancedMesh, 0 runtime allocations).
 * Detaches each real board cell strictly once right after the breathing crest passes (`u >= 0.56`),
 * then triggers `onBoardSafeRelease` & `onComplete` so `visual_ready_version` remains 100% genuine.
 */
export class XRayBreathingWaveSystem {
  public readonly group = new THREE.Group();
  private readonly geo: THREE.PlaneGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();
  private readonly cellCenter = new THREE.Vector3();

  private active = false;
  private elapsedMs = 0;
  private schedule: BreathingWaveSchedule | null = null;
  private options: BreathingWaveStartOptions | null = null;
  private safeReleased = false;
  private runCount = 0;
  private lastDeduplicatedIntersections = 0;

  constructor() {
    this.group.name = 'P31_XRayBreathingWave';
    this.geo = new THREE.PlaneGeometry(BOARD_CELL_SIZE * 0.94, BOARD_CELL_SIZE * 0.94);
    this.geo.rotateX(-Math.PI * 0.5);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 100);
    this.mesh.name = 'XRayBreathingWaveCells_100';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    for (let i = 0; i < 100; i++) {
      this.mesh.setMatrixAt(i, this.zeroMatrix);
      this.mesh.setColorAt(i, this.tmpColor.setRGB(0, 0, 0));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getRunCount(): number {
    return this.runCount;
  }

  public getLastDeduplicatedIntersections(): number {
    return this.lastDeduplicatedIntersections;
  }

  public start(options: BreathingWaveStartOptions): boolean {
    const schedule = buildBreathingWaveSchedule(
      options.clearedRows,
      options.clearedCols,
      options.reducedMotion
    );
    if (schedule.cells.length === 0) return false;
    this.schedule = schedule;
    this.options = options;
    this.elapsedMs = 0;
    this.safeReleased = false;
    this.active = true;
    this.runCount += 1;
    this.lastDeduplicatedIntersections = schedule.deduplicatedIntersections;
    this.mesh.visible = true;
    return true;
  }

  public cancelAndReset(): void {
    this.active = false;
    this.elapsedMs = 0;
    this.schedule = null;
    this.options = null;
    this.safeReleased = false;
    this.mesh.visible = false;
    for (let i = 0; i < 100; i++) {
      this.mesh.setMatrixAt(i, this.zeroMatrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public step(dtSec: number): void {
    if (!this.active || !this.schedule || !this.options) return;
    this.elapsedMs += dtSec * 1000;
    const intensity = XRAY_CONFIG.confirmed.breathingWaveIntensity; // 0.75
    let allDetached = true;

    for (let i = 0; i < 100; i++) {
      this.mesh.setMatrixAt(i, this.zeroMatrix);
    }

    for (let i = 0; i < this.schedule.cells.length; i++) {
      const cell = this.schedule.cells[i];
      const localMs = this.elapsedMs - cell.startDelayMs;
      if (localMs < 0) {
        allDetached = false;
        continue;
      }
      const u = THREE.MathUtils.clamp(localMs / cell.cycleDurationMs, 0, 1);

      // Plan B (Wave-Trailing Vanish): detach actual board cell right after the crest sweeps past!
      if (!cell.detached && u >= 0.54) {
        cell.detached = true;
        this.options.onCellVisualDetach(cell.row, cell.col);
      }
      if (!cell.detached) allDetached = false;

      if (u < 1) {
        // Smooth breathing luminance curve peaking cleanly at u = 0.42 then trailing to 0
        const glow =
          u < 0.42
            ? Math.sin((u / 0.42) * (Math.PI * 0.5))
            : Math.pow(Math.max(0, 1 - (u - 0.42) / 0.58), 1.65);
        const level = glow * intensity;
        logicalToWorldCellCenter(cell.row, cell.col, this.cellCenter);
        this.dummyPos.set(this.cellCenter.x, 0.14, this.cellCenter.z);
        const s = 0.92 + glow * 0.12;
        this.dummyScale.set(s, 1, s);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.mesh.setMatrixAt(i, this.dummyMatrix);
        // Crisp monochrome-bright / cool-white energy that integrates cleanly under the X-RAY blue filter
        this.tmpColor.setRGB(level * 0.62, level * 0.88, level * 1.15);
        this.mesh.setColorAt(i, this.tmpColor);
      }
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    if (allDetached && !this.safeReleased) {
      this.safeReleased = true;
      this.options.onScoreSync?.(this.options.totalScoreAfter, this.options.scoreGained);
      this.options.onBoardSafeRelease();
    }

    if (this.elapsedMs >= this.schedule.totalDurationMs) {
      const done = this.options.onComplete;
      this.cancelAndReset();
      done();
    }
  }

  public dispose(): void {
    this.cancelAndReset();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ============================================================================
// XR.7 Digital Reality Collapse — Deterministic Multi-Morphology Fragment Field
// Shared by BOTH WebGL XRayPostPass AND Live DOM XRayDomCollapseFilter!
// ============================================================================

export type CollapseFragmentKind = 'square' | 'shortRect' | 'strip' | 'irregular';

export interface CollapseFragment {
  readonly kind: CollapseFragmentKind;
  /** Normalized viewport coordinates [0, 1] */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Optional notch cutout for 'irregular' morphology */
  readonly notchX: number;
  readonly notchY: number;
  readonly notchW: number;
  readonly notchH: number;
  /** Horizontal displacement direction & magnitude in [-1, 1] */
  readonly shiftNorm: number;
  /** Activation window in collapse progress [0, 1] */
  readonly startT: number;
  readonly endT: number;
  /** Phase offset for local blue<->3D reality alternation */
  readonly altFreq: number;
  readonly altPhase: number;
  /** Seeded snow susceptibility [0, 1] */
  readonly snowWeight: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates 80 deterministic horizontal-biased multi-morphology fragments honoring the
 * accepted prototype ratios: 20% small squares (16), 40% short rects (32),
 * 25% varying horizontal strips (20), 15% notched irregular blocks (12).
 */
export function generateCollapseFragments(seed: number): readonly CollapseFragment[] {
  const rand = mulberry32(seed * 2654435761 + 17);
  const kinds: CollapseFragmentKind[] = [
    ...Array<CollapseFragmentKind>(16).fill('square'),
    ...Array<CollapseFragmentKind>(32).fill('shortRect'),
    ...Array<CollapseFragmentKind>(20).fill('strip'),
    ...Array<CollapseFragmentKind>(12).fill('irregular'),
  ];

  // Stratified coverage across the full 100% viewport (including HUD corners, panels & center board)
  const out: CollapseFragment[] = [];
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    const gridRow = Math.floor(i / 8);
    const gridCol = i % 8;
    const baseCx = (gridCol + 0.15 + rand() * 0.7) / 8;
    const baseCy = (gridRow + 0.15 + rand() * 0.7) / 10;

    let w = 0.08;
    let h = 0.08;
    let notchX = 0;
    let notchY = 0;
    let notchW = 0;
    let notchH = 0;

    if (kind === 'square') {
      const s = 0.042 + rand() * 0.036;
      w = s;
      h = s * (16 / 9); // visually square at 16:9
    } else if (kind === 'shortRect') {
      w = 0.085 + rand() * 0.11;
      h = 0.042 + rand() * 0.048;
    } else if (kind === 'strip') {
      // Varying horizontal strips (strictly NOT full-screen bars!)
      w = 0.19 + rand() * 0.24;
      h = 0.016 + rand() * 0.026;
    } else {
      // Irregular notched/fractured horizontal block
      w = 0.11 + rand() * 0.11;
      h = 0.055 + rand() * 0.055;
      const rightNotch = rand() > 0.5;
      notchW = w * (0.3 + rand() * 0.24);
      notchH = h * (0.35 + rand() * 0.25);
      notchX = rightNotch ? w - notchW : 0;
      notchY = rand() > 0.5 ? h - notchH : 0;
    }

    const x = THREE.MathUtils.clamp(baseCx - w * 0.5, 0, Math.max(0, 1 - w));
    const y = THREE.MathUtils.clamp(baseCy - h * 0.5, 0, Math.max(0, 1 - h));
    const dir = rand() > 0.5 ? 1 : -1;
    const mag = 0.42 + rand() * 0.58;
    const startT = 0.02 + rand() * 0.24;
    const endT = Math.min(0.98, startT + 0.52 + rand() * 0.28);

    out.push({
      kind,
      x,
      y,
      w,
      h,
      notchX,
      notchY,
      notchW,
      notchH,
      shiftNorm: dir * mag,
      startT,
      endT,
      altFreq: 7.5 + rand() * 8.5,
      altPhase: rand() * Math.PI * 2,
      snowWeight: 0.35 + rand() * 0.65,
    });
  }
  return out;
}

export function countCollapseMorphologies(
  fragments: readonly CollapseFragment[]
): Readonly<Record<CollapseFragmentKind, number>> {
  const counts: Record<CollapseFragmentKind, number> = {
    square: 0,
    shortRect: 0,
    strip: 0,
    irregular: 0,
  };
  for (const f of fragments) {
    counts[f.kind] += 1;
  }
  return counts;
}

/**
 * Rasterizes the live multi-morphology XR.7 collapse state at normalized progress `t ∈ [0, 1]`
 * into an RGBA byte buffer (`width × height`):
 * - R: Horizontal displacement encoded in [0..255] (`128` = 0 shift, `0` = -max, `255` = +max)
 * - G: Local X-RAY blue vs 3D monochrome world alternation weight (`0` = 3D normal, `255` = X-RAY blue)
 * - B: Restrained local digital snow noise weight (`0..255`)
 * - A: Active fragment coverage mask (`0..255`)
 *
 * Shared directly by BOTH WebGL `XRayPostPass` (via `DataTexture`) AND live DOM
 * `XRayDomCollapseFilter` (via SVG `<feDisplacementMap>` on `R` channel)!
 */
export function rasterizeCollapseFieldRgba(
  fragments: readonly CollapseFragment[],
  t: number,
  width: number,
  height: number,
  outRgba: Uint8Array,
  flipYForWebGL: boolean
): void {
  const baseBlue = Math.round(
    THREE.MathUtils.clamp(1 - smoothstep(0.18, 0.86, t), 0, 1) * 255
  );
  // Fill neutral background (no displacement, smoothly decaying base blue film, 0 snow)
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    outRgba[o] = 128;
    outRgba[o + 1] = baseBlue;
    outRgba[o + 2] = 0;
    outRgba[o + 3] = 0;
  }

  // Global envelope: ramps in 0..0.18, strong through 0.18..0.78, extinguishes cleanly by 1.0
  const envIn = smoothstep(0.0, 0.16, t);
  const envOut = 1 - smoothstep(0.76, 1.0, t);
  const globalEnv = envIn * envOut;
  if (globalEnv <= 0.002) return;

  const density = XRAY_CONFIG.prototypeBaseline.exitGlitchDensity;
  const activeLimit = Math.ceil(fragments.length * density);

  for (let idx = 0; idx < activeLimit; idx++) {
    const f = fragments[idx];
    if (t < f.startT || t > f.endT) continue;
    const localU = (t - f.startT) / Math.max(0.001, f.endT - f.startT);

    // Horizontal growth outward from fragment center, then crisp collapse
    const growX = localU < 0.25 ? smoothstep(0, 0.25, localU) : 1 - smoothstep(0.78, 1.0, localU) * 0.45;
    const effW = f.w * (0.35 + 0.65 * growX);
    const cx = f.x + f.w * 0.5;
    const x0Norm = THREE.MathUtils.clamp(cx - effW * 0.5, 0, 1);
    const x1Norm = THREE.MathUtils.clamp(cx + effW * 0.5, 0, 1);

    const px0 = Math.max(0, Math.floor(x0Norm * width));
    const px1 = Math.min(width - 1, Math.ceil(x1Norm * width));
    const py0 = Math.max(0, Math.floor(f.y * height));
    const py1 = Math.min(height - 1, Math.ceil((f.y + f.h) * height));

    // Horizontal displacement pulses crisply during middle fragmentation
    const shiftPulse = Math.sin(localU * Math.PI) * globalEnv;
    const shiftByte = Math.max(
      0,
      Math.min(255, Math.round(128 + f.shiftNorm * shiftPulse * 124))
    );

    // Local reality alternation: toggles crisply between X-RAY blue and recovering monochrome 3D
    const altWave = Math.sin(t * f.altFreq * Math.PI + f.altPhase);
    const blueMix =
      localU > 0.68
        ? Math.max(0, (1 - (localU - 0.68) / 0.32) * 0.45)
        : altWave > 0
          ? 0.92
          : 0.06;
    const blueByte = Math.round(blueMix * 255);

    // Restrained digital snow emerges primarily in the second half (50%–90%) as signal dies
    const snowEnv = smoothstep(0.38, 0.68, localU) * (1 - smoothstep(0.84, 1.0, localU));
    const snowByte = Math.round(snowEnv * f.snowWeight * globalEnv * 210);
    const maskByte = Math.round(shiftPulse * 255);

    const hasNotch = f.kind === 'irregular' && f.notchW > 0 && f.notchH > 0;
    const nX0 = Math.floor((f.x + f.notchX) * width);
    const nX1 = Math.ceil((f.x + f.notchX + f.notchW) * width);
    const nY0 = Math.floor((f.y + f.notchY) * height);
    const nY1 = Math.ceil((f.y + f.notchY + f.notchH) * height);

    for (let py = py0; py <= py1; py++) {
      const dstY = flipYForWebGL ? height - 1 - py : py;
      const rowOff = dstY * width;
      for (let px = px0; px <= px1; px++) {
        if (hasNotch && px >= nX0 && px <= nX1 && py >= nY0 && py <= nY1) {
          continue;
        }
        const o = (rowOff + px) * 4;
        outRgba[o] = shiftByte;
        outRgba[o + 1] = blueByte;
        outRgba[o + 2] = snowByte;
        outRgba[o + 3] = maskByte;
      }
    }
  }
}
