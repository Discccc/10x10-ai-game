import * as THREE from 'three';
import { InitializeFeedback } from './initializeFeedback';
import {
  BOARD_SIZE,
  MODE_ENTRY_BY_PIECE_ID,
  WALL_BLUEPRINT,
  validateBlueprint,
  type BlueprintPiece,
  type FormalGameMode,
  type MaterialTier,
} from './wallBlueprint';
import { buildPolyominoGeometry, CELL_SIZE } from './polyominoGeometry';
import { createMonochromeMaterials, type MaterialBundle } from './monochromeMaterials';
import {
  buildReverseReconstruction,
  buildRippleChoreography,
  CAMERA_PULLBACK_RATIO,
  evaluatePieceDeconstruction,
  evaluatePieceReconstruction,
  smoothstep,
  type DeconstructOrigin,
  type PieceSpatialSnapshot,
  type ReverseReconstructionPlan,
  type RippleChoreography,
  type WallState,
} from './rippleDeconstruction';
import {
  buildClusterLayoutAudit,
  buildClusterRuntimePlan,
  buildHollowCubeClusterLayout,
  buildUnifiedClusterTransitionPlan,
  CLUSTER_CONFIG,
  evaluateClusterFormingPiece,
  evaluateUnifiedCameraProgress,
  evaluateUnifiedTransitionPiece,
  ORBIT_ANGULAR_SPEED,
  quinticEase,
  solveClusterCameraDistance,
  type ClusterLayoutAuditReport,
  type ClusterLayoutMode,
  type ClusterRuntimePlan,
  type HollowCubeClusterLayout,
  type UnifiedClusterTransitionPlan,
} from './floatingCluster';

import {
  auditClusterObbSafety,
  CELL_OBB_HALF_XY,
  SpatialDisturbanceController,
  type DisturbanceConfig,
  type DisturbanceConfigPatch,
  type DisturbanceDiagnostics,
  type ObbAuditSummary,
  type PieceScreenTarget,
} from './spatialDisturbance';
import {
  buildModeEntryAnchors,
  buildOrbitalReturnPlan,
  buildPhase2PerimeterLayout,
  buildPhase2TransitionPlan,
  buildSpatialExpansionPlan,
  createModeEntrySurfaceInlay,
  evaluateExpandedOrdinaryPiece,
  evaluateExpansionEntryTrack,
  evaluateExpansionOrdinaryPiece,
  evaluateOrbitalReturnEntryTrack,
  evaluateOrbitalReturnOrdinaryPiece,
  evaluateOrbitalReturnZone,
  evaluatePhase2HandoffPiece,
  evaluatePhase2TransitionPiece,
  evaluateSeatedModeEntry,
  EXPANDED_ORBIT_ANGULAR_SPEED,
  MODE_ENTRY_ID_SET,
  MODE_SELECTION_CONFIG,
  summarizePerimeterLayout,
  type ExpansionRuntimePlan,
  type ModeEntryAnchor,
  type ModeEntryInlayMesh,
  type ModeEntryScreenProjection,
  type ModeSelectionStateSnapshot,
  type OrbitalReturnPlan,
  type OrbitalReturnZoneDiagnostics,
  type Phase2PerimeterSlot,
  type Phase2TransitionPlan,
} from './modeSelection';
import {
  assignDifferentialLandingProfiles,
  BOARD_CONSTRUCTION_CONFIG,
  BoardConstructionVisuals,
  buildBoardConstructionDiagnostics,
  buildBoardConstructionPlan,
  buildControlledRestOrientations,
  buildOpposingResonancePairs,
  evaluateBoardPiecePose,
  logicalToWorldCellCenter as boardLogicalToWorldCellCenter,
  BOARD_CELL_SIZE,
  BOARD_HALF_SPAN,
  PERIPHERAL_ORIENTATION_CONFIG,
  PeripheralPoseController,
  verifyBoardCoordinateMapping,
  worldToLogicalCell as boardWorldToLogicalCell,
  type BoardConstructionDiagnostics,
  type BoardConstructionPlan,
  type BoardCoordinateVerification,
  type CalibrationDiagnosticOptions,
  type DifferentialLandingBehavior,
  type DifferentialLandingProfile,
  type LogicalBoardCoord,
  type OpposingResonancePair,
  type PeripheralOrientationRecord,
  type PeripheralPoseDiagnostics,
  type PieceShapeCategory,
} from './boardConstruction';
import {
  auditGameplaySpatialLayout,
  computeGameplayCameraFraming,
  GAMEPLAY_LAYOUT_CONFIG,
  GameplayLayoutDebugOverlay,
  type GameplayLayoutDebugMode,
  type GameplaySpatialLayoutAudit,
} from './gameplayLayout';
import {
  CORNER_TELEMETRY_CONFIG,
  CornerTelemetrySystem,
  type CornerTelemetryDiagnostics,
  type GameplaySystemState,
  type GameplayTelemetryEvent,
  type GameplayTelemetrySnapshot,
  type LlmExecutionPhase,
  type QDecisionPhase,
} from './cornerTelemetry';
import {
  countOccupiedBoardCells,
  createRealGameSession,
  closeRealGameSession,
  fetchLlmProviderCatalog,
  fetchQModelCatalog,
  formatPlayerLlmError,
  formatSafeBackendError,
  getRealGameSession,
  submitRealHumanMove,
  validateLlmConfig,
  type BackendCreateGameResponse,
  type BackendCommit,
  type BackendGameStateSnapshot,
  type BackendMove,
  type BackendPieceShape,
  type CreateGameApiResult,
  type GameApiErrorCode,
  type LlmBinding,
  type LlmSessionConfigInput,
  type LlmValidationCheck,
  type LlmValidationRequest,
  type QModelCatalogItem,
  type QModelCatalogResponse,
  type QModelId,
  type QModelIdentity,
} from './gameApiClient';
import {
  LlmStudioStateManager,
  verifyCreatedLlmSessionBinding,
  type LlmPersonalDataConfirmAction,
  type LlmStudioDiagnostics,
  type LlmStudioSnapshot,
} from './llmStudio';
import {
  createDefaultLlmConfigStorageAdapter,
  createMockSecureDesktopStorageAdapter,
  type LlmConfigStorageAdapter,
  type LlmCredentialScope,
} from './llmConfigStorage';
import {
  EVOLUTION_LAB_CONFIG,
  EvolutionLabStateManager,
  FieldResonanceRuntime,
  createEvolutionHandoffPlan,
  createEvolutionScanPlan,
  evaluateEvolutionHandoff,
  verifyCreatedSessionModelIdentity,
  type EvolutionHandoffPlan,
  type EvolutionLabDiagnostics,
  type EvolutionLabSnapshot,
  type EvolutionScanPlan,
} from './evolutionLab';
import { AiOrchestrator, type AiControlState } from './aiOrchestrator';
import { AI_SPEEDS, IMPULSE_TRANSFER, type AiSpeed } from './impulseTransfer';
import {
  RESONANCE_BOOT_CONFIG,
  ResonanceBootSystem,
  type ResonanceBootDiagnostics,
} from './resonanceBoot';
import {
  OPTICAL_FABRICATION_CONFIG,
  OpticalFabricationSystem,
  type GameplayMaterialId,
  type OpticalFabricationDiagnostics,
} from './opticalFabrication';
import { HumanPlacementSystem, type CellMaterial } from './humanPlacement';
import {
  MATERIAL_DESTRUCTION_DEFAULTS,
  MaterialDestructionSystem,
  type DestructionMaterialId,
  type MaterialDestructionConfig,
  type MaterialDestructionConfigPatch,
  type MaterialDestructionDiagnostics,
} from './materialDestruction';
import {
  PERIPHERAL_GROUP_LINES,
  PERIPHERAL_LINE_TO_GROUP,
  RESONANCE_CLEARANCE_DEFAULTS,
  ResonanceClearanceSystem,
  type ClearanceDiagnostics,
  type ClearanceEventInput,
  type PeripheralMappingAuditRow,
  type ResonanceClearanceConfig,
  type ResonanceClearanceConfigPatch,
} from './resonanceClearance';
import {
  buildClearanceLabFixture,
  CLEARANCE_LAB_SCENARIOS,
  type ClearanceLabScenarioId,
} from './clearanceLabScenarios';
import {
  ENVIRONMENT_FOUNDATION_CONFIG,
  EnvironmentFoundationSystem,
  type BaseStudioLightRig,
  type EnvironmentChannelLevels,
  type EnvironmentDiagnostics,
  type EnvironmentLifecycleMode,
  type EnvironmentProfileMode,
  type EnvironmentTrackingDebugOptions,
} from './environmentFoundation';
import {
  DEFAULT_NARRATIVE_CONFIG,
  SpatialNarrativeController,
  type NarrativeActId,
  type NarrativeConfig,
  type NarrativeConfigPatch,
  type NarrativeDiagnostics,
  type NarrativeEasingCurve,
} from './spatialNarrative';
import { LayeredDofRenderer } from './layeredDofPass';
import type {
  EditorialDisplayFontId,
  EditorialFontWeight,
  NarrativeFrameSnapshot,
  TypographyConfig,
  TypographyConfigPatch,
  TypographyDiagnostics,
  TypographyPresetId,
} from './editorialTypography';
import {
  TerminalExitMutex,
  TerminalLifecycleController,
  type FrozenTerminalSnapshot,
  type TerminalExitAction,
  type TerminalExitMutexDiagnostics,
  type TerminalGateDiagnostics,
  type TerminalLifecyclePhase,
  type TerminalUiSnapshot,
} from './terminalState';
import {
  TERMINAL_CHOREOGRAPHY_CONFIG,
  TerminalChoreographyPlan,
  type TerminalCameraSafetyAudit,
} from './terminalChoreography';
import {
  CONVERGENT_WAKE_CONFIG,
  ConvergentWakeSystem,
  type ConvergentWakeDiagnostics,
  type WakeBoardSourceCell,
} from './convergentWake';
import {
  buildXRayObservationContext,
  computeXRayCameraFraming,
  projectXRayBoardScreenRect,
  XRAY_CONFIG,
  XRayBreathingWaveSystem,
  XRayViewController,
  type XRayBoardScreenRect,
  type XRayDiagnostics,
  type XRayObservationContext,
  type XRayUiSnapshot,
  type XRayViewState,
} from './xrayView';
import { XRayPostPass } from './xrayPostPass';
import {
  type HeroTypographyDiagnostics,
  type HeroTypographyFrameSnapshot,
  type R2DTypographyParameters,
} from './heroTypography';

export type {
  BackendCreateGameResponse,
  BackendPieceShape,
  BoardConstructionDiagnostics,
  BoardCoordinateVerification,
  CalibrationDiagnosticOptions,
  CellMaterial,
  ClearanceDiagnostics,
  ClearanceEventInput,
  ClearanceLabScenarioId,
  ClusterLayoutAuditReport,
  ClusterLayoutMode,
  CornerTelemetryDiagnostics,
  CreateGameApiResult,
  DeconstructOrigin,
  DestructionMaterialId,
  DifferentialLandingBehavior,
  DisturbanceConfig,
  DisturbanceConfigPatch,
  DisturbanceDiagnostics,
  EditorialDisplayFontId,
  EditorialFontWeight,
  EnvironmentChannelLevels,
  EnvironmentDiagnostics,
  EnvironmentLifecycleMode,
  EnvironmentProfileMode,
  EnvironmentTrackingDebugOptions,
  FormalGameMode,
  GameApiErrorCode,
  GameplayLayoutDebugMode,
  GameplayMaterialId,
  GameplaySpatialLayoutAudit,
  GameplaySystemState,
  GameplayTelemetryEvent,
  GameplayTelemetrySnapshot,
  LlmExecutionPhase,
  LogicalBoardCoord,
  MaterialDestructionConfig,
  MaterialDestructionConfigPatch,
  MaterialDestructionDiagnostics,
  ModeEntryScreenProjection,
  ModeSelectionStateSnapshot,
  NarrativeActId,
  NarrativeConfig,
  NarrativeConfigPatch,
  NarrativeDiagnostics,
  NarrativeEasingCurve,
  NarrativeFrameSnapshot,
  ObbAuditSummary,
  OpticalFabricationDiagnostics,
  OrbitalReturnZoneDiagnostics,
  PeripheralMappingAuditRow,
  PeripheralOrientationRecord,
  PeripheralPoseDiagnostics,
  Phase2PerimeterSlot,
  PieceScreenTarget,
  PieceShapeCategory,
  PieceSpatialSnapshot,
  QDecisionPhase,
  ResonanceBootDiagnostics,
  ResonanceClearanceConfig,
  ResonanceClearanceConfigPatch,
  TypographyConfig,
  TypographyConfigPatch,
  TypographyDiagnostics,
  TypographyPresetId,
  HeroTypographyDiagnostics,
  HeroTypographyFrameSnapshot,
  R2DTypographyParameters,
  WallState,
  FrozenTerminalSnapshot,
  TerminalExitAction,
  TerminalExitMutexDiagnostics,
  TerminalGateDiagnostics,
  TerminalLifecyclePhase,
  TerminalUiSnapshot,
  TerminalCameraSafetyAudit,
  ConvergentWakeDiagnostics,
  EvolutionLabDiagnostics,
  EvolutionLabSnapshot,
  LlmBinding,
  LlmStudioDiagnostics,
  LlmStudioSnapshot,
  LlmValidationCheck,
  QModelCatalogItem,
  QModelCatalogResponse,
  QModelId,
  QModelIdentity,
  XRayDiagnostics,
  XRayObservationContext,
  XRayUiSnapshot,
  XRayViewState,
};

export interface TerminalSystemDiagnostics {
  readonly wallState: WallState;
  readonly phase: TerminalLifecyclePhase;
  readonly runCount: number;
  readonly snapshot: FrozenTerminalSnapshot | null;
  readonly gate: TerminalGateDiagnostics;
  readonly cameraAudit: TerminalCameraSafetyAudit | null;
  readonly wake: ConvergentWakeDiagnostics;
  readonly exitMutex: TerminalExitMutexDiagnostics;
  readonly panelRevealActive: boolean;
  readonly drawerRetracting: boolean;
  readonly hudOpacity: number;
  readonly precreatedStandbyGameId: string | null;
  readonly rendererMemory: {
    readonly geometries: number;
    readonly textures: number;
    readonly programs: number;
    readonly drawCalls: number;
    readonly triangles: number;
  };
}

export interface ClearanceFullConfig {
  readonly resonance: ResonanceClearanceConfig;
  readonly materials: MaterialDestructionConfig;
}

export interface ClearanceFullConfigPatch {
  readonly resonance?: ResonanceClearanceConfigPatch;
  readonly materials?: MaterialDestructionConfigPatch;
}

export interface ClearanceSystemDiagnostics {
  readonly resonance: ClearanceDiagnostics;
  readonly destruction: MaterialDestructionDiagnostics;
  readonly inputLockedByClear: boolean;
  readonly clearAnimating: boolean;
  readonly labActive: boolean;
  readonly labLastScenario: ClearanceLabScenarioId;
  readonly fallbackRecoveredCount: number;
  readonly recoveryStatus: 'none' | 'degraded_snapshot_sync' | 'clear_animation_skipped_on_recovery';
  readonly parallelFabricationRunning: boolean;
}

export interface MatchSessionStatusSnapshot {
  readonly phase: 'idle' | 'booting' | 'fabricating' | 'refilling' | 'ready' | 'error';
  readonly mode: FormalGameMode | null;
  readonly model: QModelIdentity | null;
  readonly llm: LlmBinding | null;
  readonly gameId: string | null;
  readonly isSimulated: boolean;
  readonly errorCode: GameApiErrorCode | null;
  readonly errorMessage: string | null;
  readonly apiRttMs: number | null;
  readonly availablePiecesCount: number;
  readonly batchCount: number;
  readonly initializeFeedback?: boolean;
  readonly moveStatus: 'idle' | 'submitting' | 'checking' | 'unsynced';
  readonly moveMessage: string | null;
  readonly ai?: AiControlState & { readonly speed: AiSpeed };
}

interface MoveRecovery {
  readonly session: BackendCreateGameResponse;
  readonly move: BackendMove;
  readonly material: GameplayMaterialId;
  readonly mayHaveCommitted: boolean;
}

interface AcceptedPlacement {
  readonly move: BackendMove;
  readonly material: GameplayMaterialId;
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly refreshed: boolean;
  readonly scoreDelta?: number;
  readonly skipClearAnimation?: boolean;
}

function samePiece(a: BackendPieceShape | null, b: BackendPieceShape | null): boolean {
  if (!a || !b) return a === b;
  return a.length === b.length && a.every(([r, c]) => b.some(([row, col]) => row === r && col === c));
}

// A GET snapshot contains no step/version ID. Attribute recovery only when the
// exact expected single-slot removal or batch transition is visible and the
// changed board cells are consistent with the requested footprint and full lines.
function inspectRecoveredMove(
  before: BackendGameStateSnapshot,
  after: BackendGameStateSnapshot,
  move: BackendMove
): { readonly rows: number[]; readonly cols: number[]; readonly refreshed: boolean } | null {
  const piece = before.available_pieces[move.piece_index];
  if (!piece) return null;
  const otherSlots = before.available_pieces.filter((_, index) => index !== move.piece_index);
  const refreshed = otherSlots.every((shape) => shape === null);
  if (refreshed ? after.available_pieces.some((shape) => shape === null) :
      after.available_pieces[move.piece_index] !== null ||
        !before.available_pieces.every((shape, index) =>
          index === move.piece_index || samePiece(shape, after.available_pieces[index]))) return null;

  const rows: number[] = [];
  const cols: number[] = [];
  const staged = before.board.map((row) => [...row]);
  for (const [r, c] of piece) staged[move.anchor_row + r][move.anchor_col + c] = 1;
  for (let i = 0; i < staged.length; i++) {
    if (staged[i].every((cell) => cell === 1) && after.board[i].every((cell) => cell === 0)) rows.push(i);
    if (staged.every((row) => row[i] === 1) && after.board.every((row) => row[i] === 0)) cols.push(i);
  }
  if (after.score < before.score || !staged.every((row, r) => row.every((cell, c) =>
    after.board[r][c] === (rows.includes(r) || cols.includes(c) ? 0 : cell)))) return null;
  return { rows, cols, refreshed };
}

export interface TaskATimingMetrics {
  readonly confirmToHandoffMs: number | null;
  readonly handoffToFirstDropMs: number | null;
  readonly confirmToFirstDropMs: number | null;
  readonly handoffToStandbyMs: number | null;
  readonly confirmToStandbyMs: number | null;
  readonly configuredPhase2DurationMs: number;
  readonly configuredAutoHandoffAdvanceMs: number;
}

export interface Phase23Diagnostics {
  readonly state: WallState;
  readonly taskATiming: TaskATimingMetrics;
  readonly matchSession: MatchSessionStatusSnapshot;
  readonly resonanceBoot: ResonanceBootDiagnostics;
  readonly opticalFabrication: OpticalFabricationDiagnostics;
}

export interface HoveredPieceInfo {
  readonly id: string;
  readonly cellCount: number;
  readonly materialTier: MaterialTier;
}

export interface EngineTelemetry {
  readonly state: WallState;
  readonly pieceCount: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly pixelRatio: number;
  readonly fps: number;
  readonly hoveredPiece: HoveredPieceInfo | null;
  readonly deconstructOrigin: DeconstructOrigin | null;
  readonly deconstructProgress: number;
  readonly deconstructDuration: number;
  readonly deconstructRunCount: number;
  readonly clusterFormProgress: number;
  readonly clusterFormDuration: number;
  readonly clusterOrbitAngleDeg: number;
  readonly clusterOrbitPeriodSec: number;
  readonly clusterCameraZ: number;
  readonly reconstructProgress: number;
  readonly reconstructDuration: number;
  readonly reconstructRunCount: number;
  readonly cameraZ: number;
  readonly cameraFov: number;
}

export interface ClusterDiagnostics {
  readonly layoutMode: ClusterLayoutMode;
  readonly slotCount: number;
  readonly minCenterRadiusFromOrigin: number;
  readonly minInnerCellRadiusStatic: number;
  readonly maxRadialExtent: number;
  readonly layoutMinCellClearance: number;
  readonly orbitAxis: readonly [number, number, number];
  readonly orbitPeriodSec: number;
  readonly targetViewportHeightRatio: number;
  readonly clusterCameraZ: number;
}

export interface TransitionTimelineMetrics {
  readonly mode: 'unified_overlap' | 'standalone_f1_2' | 'idle';
  readonly originPieceId: string | null;
  readonly clickTimeMs: number;
  readonly firstPieceFormStartMs: number | null;
  readonly lastPieceDeconstructEndMs: number | null;
  readonly firstPieceShellArriveMs: number | null;
  readonly lastPieceShellArriveMs: number | null;
  readonly clusterIdleStartMs: number | null;
  readonly actualDeconstructSpanMs: number | null;
  readonly actualFormingSpanMs: number | null;
  readonly actualOverlapMs: number | null;
  readonly actualTotalDurationMs: number | null;
  readonly waitingPieceCount: number;
  readonly deconstructingPieceCount: number;
  readonly formingPieceCount: number;
  readonly orbitingPieceCount: number;
}

interface PieceEntity {
  readonly piece: BlueprintPiece;
  readonly pivot: THREE.Group;
  readonly bodyMesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhysicalMaterial>;
  readonly grooveMesh: THREE.Mesh | null;
  readonly inlay: ModeEntryInlayMesh | null;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly boundingRadius: number;
  readonly baseEnvIntensity: number;
  // Sub-stepped second-order spring state for hover lift & tip (active strictly in WALL_IDLE)
  liftZ: number;
  velZ: number;
  tiltX: number;
  velTiltX: number;
  tiltY: number;
  velTiltY: number;
  envBoost: number;
  reconstructStartScale: number;
}

interface PointerDownRecord {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly time: number;
}

const SPRING_K = 165;
const SPRING_C = 20;
const HOVER_LIFT_Z = 0.54;
const HOVER_TIP_RAD = 0.13;
const WALL_TILT_Y_RAD = 0.118;
const WALL_TILT_X_RAD = 0.088;
const CAMERA_PARALLAX_X = 0.34;
const CAMERA_PARALLAX_Y = 0.24;
const CAMERA_FOV = 26;
const FRONT_RELIEF_OFFSET_Z = 0.66;
const CLICK_MAX_DRAG_PX = 6;

export interface OrbitalReturnHintFrame {
  readonly visible: boolean;
  readonly hovered: boolean;
  readonly cssX: number;
  readonly cssY: number;
}

export interface BlockWallEngineOptions {
  readonly canvas: HTMLCanvasElement;
  readonly onHoverChange?: (piece: HoveredPieceInfo | null) => void;
  readonly onStateChange?: (state: WallState, origin: DeconstructOrigin | null) => void;
  readonly onModeSelectionChange?: (snapshot: ModeSelectionStateSnapshot) => void;
  readonly onEvolutionLabChange?: (snapshot: EvolutionLabSnapshot) => void;
  readonly onLlmStudioChange?: (snapshot: LlmStudioSnapshot) => void;
  readonly onXRayChange?: (snapshot: XRayUiSnapshot) => void;
  readonly onModeEntriesFrame?: (projections: readonly ModeEntryScreenProjection[]) => void;
  readonly onOrbitalReturnHintFrame?: (hint: OrbitalReturnHintFrame) => void;
  readonly onGameplayTelemetryChange?: (snapshot: GameplayTelemetrySnapshot) => void;
  readonly onMatchSessionChange?: (snapshot: MatchSessionStatusSnapshot) => void;
  readonly onTerminalUiChange?: (snapshot: TerminalUiSnapshot) => void;
  readonly onHudOpacityChange?: (opacity: number) => void;
  readonly onNarrativeChange?: (snapshot: NarrativeDiagnostics) => void;
  readonly onNarrativeFrame?: (frame: NarrativeFrameSnapshot) => void;
  readonly onHeroTypographyFrame?: (frame: HeroTypographyFrameSnapshot) => void;
  readonly onReady?: () => void;
}

/**
 * Standalone Three.js engine for F1.1–F1.2 (10×10 Monolith Wall + First-Click Ripple Deconstruction).
 * Owns the single WebGLRenderer, studio lighting, persistent polyomino entity pool,
 * damped global wall tilt, subtle camera parallax, hover spring lift, and distance-driven
 * 3D curved-arc ripple deconstruction with camera breathing and reversible wall reset.
 */
export class BlockWallEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly wallGroup: THREE.Group;
  private readonly materialBundle: MaterialBundle;
  private readonly environmentFoundation: EnvironmentFoundationSystem;
  private readonly entities: PieceEntity[] = [];
  private readonly entityPositionRefs: THREE.Vector3[] = [];
  private readonly entityBoundingRadii: number[] = [];
  private readonly envMacroCenterScratch = new THREE.Vector3(0, 0, 0);
  private envMacroCenterActive: THREE.Vector3 | null = null;
  private envTargetRadiusOverride: number | null = null;
  private readonly narrative: SpatialNarrativeController;
  private readonly layeredDof: LayeredDofRenderer;
  private readonly bgPivotScratch: THREE.Object3D[] = [];
  private narrativeShaderMeshes: THREE.Group | null = null;
  private narrativeShadersSubmitted = false;
  private reducedMotionShadersSubmitted = false;
  private activeDofStrength = 0;
  private activeDofBlurRadiusPx = 0;
  private activeHeroIndex = -1;
  private lastFrameDrawCalls = 0;
  private lastFrameTriangles = 0;
  private pendingExpandAfterScrollReturn = false;
  private lastPublishedNarrativeKey = '';
  private lastNarrativeFrameActive = false;
  private readonly onNarrativeChange?: (snapshot: NarrativeDiagnostics) => void;
  private readonly onNarrativeFrame?: (frame: NarrativeFrameSnapshot) => void;
  private readonly onHeroTypographyFrame?: (frame: HeroTypographyFrameSnapshot) => void;
  private heroTypoOpacity = 0;
  private heroTypoFloatSec = 0;
  private heroTypoWasActive = false;
  private heroTypoReentering = false;
  private readonly pickables: THREE.Mesh[] = [];
  private readonly meshToEntity = new Map<THREE.Object3D, PieceEntity>();
  private backPlaneMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly targetPointer = new THREE.Vector2(0, 0);
  private readonly smoothPointer = new THREE.Vector2(0, 0);
  private readonly scratchVec3 = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();

  private readonly onHoverChange?: (piece: HoveredPieceInfo | null) => void;
  private readonly onStateChange?: (state: WallState, origin: DeconstructOrigin | null) => void;
  private readonly onModeSelectionChange?: (snapshot: ModeSelectionStateSnapshot) => void;
  private readonly onEvolutionLabChange?: (snapshot: EvolutionLabSnapshot) => void;
  private readonly onLlmStudioChange?: (snapshot: LlmStudioSnapshot) => void;
  private readonly onXRayChange?: (snapshot: XRayUiSnapshot) => void;
  private readonly onModeEntriesFrame?: (projections: readonly ModeEntryScreenProjection[]) => void;
  private readonly onOrbitalReturnHintFrame?: (hint: OrbitalReturnHintFrame) => void;
  private readonly onMatchSessionChange?: (snapshot: MatchSessionStatusSnapshot) => void;
  private readonly onTerminalUiChange?: (snapshot: TerminalUiSnapshot) => void;
  private readonly onHudOpacityChange?: (opacity: number) => void;
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotionQuery: MediaQueryList;
  private readonly finePointerQuery: MediaQueryList;

  private wallState: WallState = 'WALL_IDLE';
  private pointerInside = false;
  private pointerDown: PointerDownRecord | null = null;
  private hoveredEntity: PieceEntity | null = null;
  private hoverLocalOffset = new THREE.Vector2(0, 0);
  private baseCameraZ = 26;
  private clusterCameraZ = 42;
  private currentCameraPullback = 0;

  // F1.2 deconstruction & reverse reconstruction state (zero per-frame heap allocation)
  private choreography: RippleChoreography | null = null;
  private deconstructElapsed = 0;
  private deconstructRunCount = 0;
  private deconstructStartWallRotX = 0;
  private deconstructStartWallRotY = 0;
  private deconstructStartCamX = 0;
  private deconstructStartCamY = 0;

  // F1.3 Zero-Gravity Hollow Rounded Cube cluster layout & runtime state
  // Both Rev.1 (cube-aligned baseline) and Rev.2 (Controlled Asymmetry default) are precomputed once
  // for zero-hitch dev/QA comparison switching without exposing UI debug controls.
  private readonly clusterLayoutRev1: HollowCubeClusterLayout;
  private readonly clusterLayoutRev2: HollowCubeClusterLayout;
  private clusterLayoutMode: ClusterLayoutMode = CLUSTER_CONFIG.asymmetry.defaultLayoutMode;
  private clusterLayout: HollowCubeClusterLayout;
  private clusterRuntime: ClusterRuntimePlan | null = null;
  private unifiedTransition: UnifiedClusterTransitionPlan | null = null;
  private autoTransitionToCluster = true;
  private timeScale = 1.0;
  private inspectionPaused = false;
  private inspectionOrbitAngleRad: number | null = null;

  // F1.4 Spatial Disturbance controller (active strictly during CLUSTER_IDLE & gentle ordinary-only in CLUSTER_EXPANDED)
  private readonly disturbance = new SpatialDisturbanceController();
  private canvasCssWidth = 0;
  private canvasCssHeight = 0;

  // F1.5 Spatial Expansion, 3 Mode Entries, Two-Beat Panel & Phase 2 Perimeter Handoff state
  private readonly modeEntryAnchors: readonly ModeEntryAnchor[];
  private readonly modeEntryAnchorByPieceId: ReadonlyMap<string, ModeEntryAnchor>;
  private readonly modeEntryAnchorByMode: ReadonlyMap<FormalGameMode, ModeEntryAnchor>;
  private readonly phase2PerimeterSlots: readonly Phase2PerimeterSlot[];
  private readonly peripheralOrientations: readonly PeripheralOrientationRecord[];
  private readonly peripheralPoseController: PeripheralPoseController;
  private readonly differentialLandingProfiles: readonly DifferentialLandingProfile[];
  private readonly opposingPairs: readonly OpposingResonancePair[];
  private readonly pieceToPairLookup: ReadonlyMap<
    number,
    { readonly pairIndex: number; readonly isEndA: boolean }
  >;
  private readonly boardVisuals: BoardConstructionVisuals;
  private readonly initializeFeedback = new InitializeFeedback();
  private readonly cornerTelemetry: CornerTelemetrySystem;
  private readonly resonanceBoot: ResonanceBootSystem;
  private readonly opticalFabrication: OpticalFabricationSystem;
  private readonly humanPlacement: HumanPlacementSystem;
  private readonly materialDestruction: MaterialDestructionSystem;
  private readonly resonanceClearance: ResonanceClearanceSystem;
  private readonly convergentWake: ConvergentWakeSystem;
  private readonly gameplayLayoutDebug: GameplayLayoutDebugOverlay;

  // MC-009-P3.1 X-RAY single-WebGL observation view controller, fullscreen post-pass & 2D Breathing Wave
  private readonly xrayController = new XRayViewController();
  private readonly xrayPostPass = new XRayPostPass();
  private readonly xrayWarmObjects = new WeakSet<THREE.Object3D>();
  private readonly xrayScreenObjects = new WeakSet<THREE.Object3D>();
  private readonly xrayFabricationBodies = new WeakSet<THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>>();
  private readonly xrayWarmQueue: THREE.Object3D[] = [];
  private readonly xrayScreenQueue: THREE.Object3D[] = [];
  private xrayWarmState: WallState | null = null;
  private xrayWarmComposite = false;
  private readonly xrayBreathingWave = new XRayBreathingWaveSystem();
  private readonly xrayCamPosScratch = new THREE.Vector3();
  private readonly xrayCamLookAtScratch = new THREE.Vector3();
  private xrayClockSec = 0;
  private xrayPlanarSnapCount = 0;
  private xrayBoardScreenRect: XRayBoardScreenRect | null = null;
  private lastPublishedXRayKey = '';

  // Phase 2.7 Terminal Lifecycle, Safety Gate, Choreography & Exit Mutex state
  private readonly terminalLifecycle = new TerminalLifecycleController();
  private readonly terminalExitMutex = new TerminalExitMutex();
  private terminalPlan: TerminalChoreographyPlan | null = null;
  private terminalPanelRevealActive = false;
  private terminalDrawerRetracting = false;
  private terminalExitPending = false;
  private terminalHumanHydrating = false;
  private terminalHumanHydrated = false;
  private terminalHydrateController: AbortController | null = null;
  private lastPublishedTerminalUiKey = '';
  private lastPublishedHudOpacity = 1;
  private precreatedStandbySession: BackendCreateGameResponse | null = null;
  private precreatedStandbyRttMs: number | null = null;
  private terminalExitHandoffMode: FormalGameMode | null = null;
  private terminalRunCount = 0;
  private lastTerminalCameraAudit: TerminalCameraSafetyAudit | null = null;
  private lastTerminalWakeDiag: ConvergentWakeDiagnostics | null = null;

  // Phase 2.5 Material Destruction & Resonance Clearance lifecycle & gating state
  private clearGenerationId = 0;
  private clearAnimating = false;
  private clearBoardLocked = false;
  private clearAuthoritativeBoard: BackendGameStateSnapshot['board'] | null = null;
  private clearAuthoritativeScore: number | null = null;
  private clearFallbackRecoveredCount = 0;
  private clearRecoveryStatus: 'none' | 'degraded_snapshot_sync' | 'clear_animation_skipped_on_recovery' = 'none';
  private clearLabActive = false;
  private clearLabLastScenario: ClearanceLabScenarioId = 'single_row_mixed';
  private clearLabSavedSnapshot: {
    readonly score: number;
    readonly occupiedCells: number;
    readonly gameState: GameplaySystemState;
    readonly isSimulated: boolean;
    readonly wallState: WallState;
  } | null = null;
  private clearLabRestoredCandidatesNeeded = false;
  private clearSingleCellTimerSec = -1;
  private clearSingleCellRow = -1;
  private clearSingleCellCol = -1;
  private clearSingleCellMat: GameplayMaterialId = 'aluminum';
  private boardPlan: BoardConstructionPlan | null = null;
  private autoStartBoardConstruction = true;

  // Phase 2.3 Task A camera tail handoff & empirical timing instrumentation
  private readonly phase2CamFinishStartPos = new THREE.Vector3();
  private readonly phase2CamFinishStartLookAt = new THREE.Vector3();
  private phase2CamFinishElapsedSec = 0;
  private phase2CamFinishDurationSec = 0;
  private taskAConfirmWallMs: number | null = null;
  private taskAHandoffWallMs: number | null = null;
  private taskAFirstDropWallMs: number | null = null;
  private taskAStandbyWallMs: number | null = null;

  // Phase 2.3 Tasks B/C/D match session & boot lifecycle state
  private matchInitInFlight = false;
  private matchAbortController: AbortController | null = null;
  private activeBackendSession: BackendCreateGameResponse | null = null;
  private pendingBackendSession: BackendCreateGameResponse | null = null;
  private unconfirmedClose: BackendCreateGameResponse | null = null;
  private ai: AiOrchestrator | null = null;
  private aiSpeed: AiSpeed = 1;
  private aiVisualVersion: number | null = null;
  private aiPeripheralIndex = -1;
  private matchGeneration = 0;
  private pendingBootIsSimulated = false;
  private pendingSimulatedPieces: readonly (BackendPieceShape | null)[] | null = null;
  private pendingSimulatedMaterials: readonly GameplayMaterialId[] | undefined = undefined;
  private matchSessionPhase: MatchSessionStatusSnapshot['phase'] = 'idle';
  private matchSessionErrorCode: GameApiErrorCode | null = null;
  private matchSessionErrorMessage: string | null = null;
  private matchSessionApiRttMs: number | null = null;
  private matchSessionIsSimulated = false;
  private humanStepCount = 0;
  private moveController: AbortController | null = null;
  private moveRecovery: MoveRecovery | null = null;
  private moveStatus: MatchSessionStatusSnapshot['moveStatus'] = 'idle';
  private moveMessage: string | null = null;
  private lastPublishedMatchSessionKey = '';
  private readonly entryHoverAmounts = new Map<string, number>();
  private readonly entryHoverSwayTime = new Map<string, number>();
  private readonly entrySelectedEmphasis = new Map<string, number>();
  private readonly projCornerScratch = new THREE.Vector3();
  private readonly lookAtScratch = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3(0, 0, 0.25);
  private expansionPlan: ExpansionRuntimePlan | null = null;
  private returnPlan: OrbitalReturnPlan | null = null;
  private phase2Plan: Phase2TransitionPlan | null = null;
  private expandedLiveTime = 0;
  private pointerCssX: number | null = null;
  private pointerCssY: number | null = null;
  private returnZoneHovered = false;
  private returnZoneHoverAmount = 0;
  private lastReturnHintVisible = false;
  private hoveredModeEntryId: string | null = null;
  private selectedMode: FormalGameMode | null = null;
  private confirmedMode: FormalGameMode | null = null;
  private panelShiftProgress = 0;
  private panelShiftTarget = 0;
  private lastModeProjectionsVisible = false;
  private lastPublishedModeKey = '';

  // MC-005.2-L4/L5 EVOLUTION LAB state, Field Resonance, Optical Scan & Authoritative Model Identity
  private readonly evolutionState = new EvolutionLabStateManager();
  private readonly fieldResonance = new FieldResonanceRuntime();
  private evolutionScanPlan: EvolutionScanPlan | null = null;
  private evolutionHandoffPlan: EvolutionHandoffPlan | null = null;
  private evolutionCatalogController: AbortController | null = null;
  private evolutionConfirmController: AbortController | null = null;
  private activeAuthoritativeModel: QModelIdentity | null = null;
  private lastPublishedEvolutionKey = '';
  private evolutionEnterCount = 0;
  private evolutionExitCount = 0;

  // Phase II MM-P2-FE-01 / 01.2 Universal LLM Studio state, Storage Adapter, Optical Scan & In-Memory Session Config
  private readonly llmState = new LlmStudioStateManager();
  private llmStorage: LlmConfigStorageAdapter = createDefaultLlmConfigStorageAdapter();
  private llmScanPlan: EvolutionScanPlan | null = null;
  private llmHandoffPlan: EvolutionHandoffPlan | null = null;
  private llmCatalogController: AbortController | null = null;
  private llmValidationController: AbortController | null = null;
  private llmConfirmController: AbortController | null = null;
  private activeAuthoritativeLlmBinding: LlmBinding | null = null;
  /** Strictly in-memory session config for Restart/Play Again; NEVER logged, stored, or exposed in diagnostics. */
  private activeLlmLaunchConfig: {
    readonly selection: Omit<LlmSessionConfigInput, 'api_key'>;
    readonly scope: LlmCredentialScope;
  } | null = null;
  private lastPublishedLlmStudioKey = '';
  private llmStudioEnterCount = 0;
  private llmStudioExitCount = 0;
  private evolutionLocalMotionScale = 1.0;
  private readonly evolutionEntryPosScratch = new THREE.Vector3();
  private readonly evolutionEntryQuatScratch = new THREE.Quaternion();

  // F1.3 Rev.1 empirical runtime timeline metrics (recorded on actual rendered frames)
  private timelineMode: 'unified_overlap' | 'standalone_f1_2' | 'idle' = 'idle';
  private timelineOriginPieceId: string | null = null;
  private transitionClickWallMs = 0;
  private timelineFirstFormStartMs: number | null = null;
  private timelineLastDeconstructEndMs: number | null = null;
  private timelineFirstShellArriveMs: number | null = null;
  private timelineLastShellArriveMs: number | null = null;
  private timelineClusterIdleStartMs: number | null = null;
  private timelineWaitingCount = 0;
  private timelineDeconstructingCount = 0;
  private timelineFormingCount = 0;
  private timelineOrbitingCount = 0;

  private reconstruction: ReverseReconstructionPlan | null = null;
  private reconstructElapsed = 0;
  private reconstructRunCount = 0;
  private reconstructStartPullback = 0;
  private reconstructStartWallRotX = 0;
  private reconstructStartWallRotY = 0;
  private readonly reconstructStartCamPos = new THREE.Vector3();
  private readonly reconstructStartLookAt = new THREE.Vector3();
  private reconstructStartBackOpacity = 0;

  private rafId = 0;
  private disposed = false;
  private lastFrameTime = 0;
  private fpsSamples: number[] = [];
  private currentFps = 0;
  private introProgress = 0;

  constructor(options: BlockWallEngineOptions) {
    this.canvas = options.canvas;
    this.onHoverChange = options.onHoverChange;
    this.onStateChange = options.onStateChange;
    this.onModeSelectionChange = options.onModeSelectionChange;
    this.onEvolutionLabChange = options.onEvolutionLabChange;
    this.onLlmStudioChange = options.onLlmStudioChange;
    this.onXRayChange = options.onXRayChange;
    this.onModeEntriesFrame = options.onModeEntriesFrame;
    this.onOrbitalReturnHintFrame = options.onOrbitalReturnHintFrame;
    this.onMatchSessionChange = options.onMatchSessionChange;
    this.onTerminalUiChange = options.onTerminalUiChange;
    this.onHudOpacityChange = options.onHudOpacityChange;
    this.onNarrativeChange = options.onNarrativeChange;
    this.onNarrativeFrame = options.onNarrativeFrame;
    this.onHeroTypographyFrame = options.onHeroTypographyFrame;

    const validation = validateBlueprint(WALL_BLUEPRINT);
    if (!validation.valid) {
      throw new Error(`Invalid 10×10 wall blueprint: ${validation.errors.join(' ')}`);
    }

    this.modeEntryAnchors = buildModeEntryAnchors();
    this.modeEntryAnchorByPieceId = new Map(this.modeEntryAnchors.map((a) => [a.pieceId, a]));
    this.modeEntryAnchorByMode = new Map(this.modeEntryAnchors.map((a) => [a.mode, a]));
    this.phase2PerimeterSlots = buildPhase2PerimeterLayout(WALL_BLUEPRINT);
    this.peripheralOrientations = buildControlledRestOrientations(
      this.phase2PerimeterSlots,
      WALL_BLUEPRINT
    );
    this.peripheralPoseController = new PeripheralPoseController(
      this.peripheralOrientations,
      this.phase2PerimeterSlots
    );
    this.differentialLandingProfiles = assignDifferentialLandingProfiles(
      this.phase2PerimeterSlots,
      WALL_BLUEPRINT,
      this.peripheralOrientations
    );
    this.opposingPairs = buildOpposingResonancePairs(this.phase2PerimeterSlots);
    const pairLookup = new Map<number, { readonly pairIndex: number; readonly isEndA: boolean }>();
    for (let pIdx = 0; pIdx < this.opposingPairs.length; pIdx++) {
      const pair = this.opposingPairs[pIdx];
      pairLookup.set(pair.slotIndexA, { pairIndex: pIdx, isEndA: true });
      pairLookup.set(pair.slotIndexB, { pairIndex: pIdx, isEndA: false });
    }
    this.pieceToPairLookup = pairLookup;
    this.boardVisuals = new BoardConstructionVisuals();
    this.cornerTelemetry = new CornerTelemetrySystem(
      this.phase2PerimeterSlots,
      this.peripheralOrientations,
      options.onGameplayTelemetryChange
    );
    for (const anchor of this.modeEntryAnchors) {
      this.entryHoverAmounts.set(anchor.pieceId, 0);
      this.entryHoverSwayTime.set(anchor.pieceId, 0);
      this.entrySelectedEmphasis.set(anchor.pieceId, 0);
    }

    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x08080a, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x08080a);

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 140);
    this.camera.position.set(0, 0, this.baseCameraZ);

    this.materialBundle = createMonochromeMaterials(this.renderer);
    this.scene.environment = this.materialBundle.envTexture;

    const baseLights = this.setupLighting();
    this.environmentFoundation = new EnvironmentFoundationSystem(this.scene, baseLights);

    this.wallGroup = new THREE.Group();
    this.scene.add(this.wallGroup);
    this.wallGroup.add(this.boardVisuals.group, this.initializeFeedback.mesh);
    this.wallGroup.add(this.cornerTelemetry.group);
    this.resonanceBoot = new ResonanceBootSystem(
      this.opposingPairs,
      this.phase2PerimeterSlots.map((s) => s.targetPos)
    );
    this.wallGroup.add(this.resonanceBoot.group);
    this.opticalFabrication = new OpticalFabricationSystem(this.materialBundle.envTexture);
    this.wallGroup.add(this.opticalFabrication.group);
    this.humanPlacement = new HumanPlacementSystem(this.opticalFabrication);
    this.wallGroup.add(this.humanPlacement.group);
    this.wallGroup.add(this.xrayBreathingWave.group);
    this.materialDestruction = new MaterialDestructionSystem(this.opticalFabrication);
    this.wallGroup.add(this.materialDestruction.group);
    this.resonanceClearance = new ResonanceClearanceSystem(
      this.phase2PerimeterSlots,
      this.peripheralOrientations,
      this.opposingPairs,
      this.materialDestruction
    );
    this.wallGroup.add(this.resonanceClearance.group);
    this.convergentWake = new ConvergentWakeSystem(this.materialBundle.envTexture);
    this.wallGroup.add(this.convergentWake.group);
    this.gameplayLayoutDebug = new GameplayLayoutDebugOverlay(
      this.phase2PerimeterSlots,
      this.materialBundle
    );
    this.wallGroup.add(this.gameplayLayoutDebug.group);

    this.buildPersistentEntityPool();
    this.clusterLayoutRev1 = buildHollowCubeClusterLayout(WALL_BLUEPRINT, 'rev1');
    this.clusterLayoutRev2 = buildHollowCubeClusterLayout(WALL_BLUEPRINT, 'rev2');
    this.clusterLayout =
      this.clusterLayoutMode === 'rev1' ? this.clusterLayoutRev1 : this.clusterLayoutRev2;
    this.narrative = new SpatialNarrativeController(WALL_BLUEPRINT, this.clusterLayout);
    this.layeredDof = new LayeredDofRenderer(
      this.canvas.clientWidth || 1440,
      this.canvas.clientHeight || 900
    );
    this.handleResize();

    this.llmState.setStorageCapabilities(this.llmStorage.getCapabilities());
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const mockMode = new URLSearchParams(window.location.search).get('mm_mock_storage');
      if (mockMode) {
        this.configureDevMockLlmStorage(mockMode);
      }
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.canvas);

    this.bindEvents();

    // Pre-compile both gallery lighting, wall baseline, and selective DOF shaders before first visible frame
    this.environmentFoundation.precompile(this.renderer, this.camera);
    this.layeredDof.precompile(this.renderer);
    this.renderer.compile(this.scene, this.camera);
    this.introProgress = this.reducedMotionQuery.matches ? 1 : 0;
    this.heroTypoOpacity = this.reducedMotionQuery.matches ? 1 : 0;
    this.heroTypoFloatSec = 0;
    this.heroTypoWasActive = this.heroTypoOpacity > 0.002;
    this.heroTypoReentering = false;

    options.onReady?.();
    this.emitHeroTypographyFrame();
    this.startLoop();
  }

  private setupLighting(): BaseStudioLightRig {
    // Primary upper-left studio key light sculpting bevel edges and casting subtle relief & deconstruction shadows
    const keyLight = new THREE.DirectionalLight(0xfafafa, 2.25);
    keyLight.position.set(-7.5, 9.5, 13.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    const shadowBound = 9.0;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    keyLight.shadow.radius = 2.6;
    this.scene.add(keyLight);

    // Grazing right-side rim light catching vertical canyon bevels
    const rimLight = new THREE.DirectionalLight(0xe6e6e8, 1.45);
    rimLight.position.set(10.5, -4.5, 6.5);
    this.scene.add(rimLight);

    // Subtle neutral zenith back-rim for upper edge definition
    const topRim = new THREE.DirectionalLight(0xebebed, 0.9);
    topRim.position.set(1, 11, -7);
    this.scene.add(topRim);

    // Quiet ambient fill so dark matte obsidian holds sculpted tonal nuance
    const hemi = new THREE.HemisphereLight(0x4c4c50, 0x0b0b0d, 0.58);
    this.scene.add(hemi);

    return {
      keyLight,
      rimLight,
      topRimLight: topRim,
      hemiLight: hemi,
    };
  }

  private buildPersistentEntityPool(): void {
    // Subdued recessed obsidian backing plate behind 10×10 seams (fades cleanly out during deconstruction)
    const backSpan = BOARD_SIZE * CELL_SIZE - 0.16;
    const backGeo = new THREE.PlaneGeometry(backSpan, backSpan);
    const backMat = new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 1,
    });
    const backPlane = new THREE.Mesh(backGeo, backMat);
    backPlane.position.z = -0.02;
    this.backPlaneMesh = backPlane;
    this.wallGroup.add(backPlane);

    for (const piece of WALL_BLUEPRINT) {
      const built = buildPolyominoGeometry(piece);
      // Clone per-piece material from tier template so hover/ripple envMapIntensity responds individually
      const pieceMaterial = this.materialBundle.materials[piece.materialTier].clone();
      const baseEnv = this.materialBundle.baseEnvIntensity[piece.materialTier];

      const pivot = new THREE.Group();
      pivot.position.set(built.centerX, built.centerY, 0);

      const bodyMesh = new THREE.Mesh(built.bodyGeometry, pieceMaterial);
      bodyMesh.name = piece.id;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      pivot.add(bodyMesh);

      let grooveMesh: THREE.Mesh | null = null;
      if (built.grooveGeometry) {
        const grooveMat =
          piece.materialTier === 'ceramic'
            ? this.materialBundle.grooveLight
            : this.materialBundle.grooveDark;
        grooveMesh = new THREE.Mesh(built.grooveGeometry, grooveMat);
        grooveMesh.raycast = () => {};
        pivot.add(grooveMesh);
      }

      const inlay = createModeEntrySurfaceInlay(piece, built.frontZ);
      if (inlay) {
        pivot.add(inlay.mesh);
      }

      this.wallGroup.add(pivot);

      const entity: PieceEntity = {
        piece,
        pivot,
        bodyMesh,
        grooveMesh,
        inlay,
        baseX: built.centerX,
        baseY: built.centerY,
        baseZ: 0,
        boundingRadius: built.boundingRadius,
        baseEnvIntensity: baseEnv,
        liftZ: 0,
        velZ: 0,
        tiltX: 0,
        velTiltX: 0,
        tiltY: 0,
        velTiltY: 0,
        envBoost: 0,
        reconstructStartScale: 1,
      };

      this.entities.push(entity);
      this.entityPositionRefs.push(pivot.position);
      this.entityBoundingRadii.push(built.boundingRadius);
      this.pickables.push(bodyMesh);
      this.meshToEntity.set(bodyMesh, entity);
    }
  }

  private bindEvents(): void {
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onHumanPointerUp);
    window.addEventListener('pointerleave', this.onPointerLeave);
    document.documentElement.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('blur', this.onPointerLeave);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('scroll', this.onWindowScroll, { passive: true });
    window.addEventListener('wheel', this.onWindowWheel, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    // Click detection is strictly scoped to the WebGL canvas so nav/UI clicks never trigger deconstruction
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.addEventListener('pointerup', this.onCanvasPointerUp);
    this.canvas.addEventListener('pointercancel', this.onCanvasPointerCancel);
    this.canvas.addEventListener('pointerleave', this.onCanvasPointerLeave);
  }

  private updatePointerFromClient(clientX: number, clientY: number): {
    readonly cssX: number;
    readonly cssY: number;
    readonly insideCanvas: boolean;
  } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    this.canvasCssWidth = rect.width;
    this.canvasCssHeight = rect.height;

    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const insideCanvas = cssX >= 0 && cssX <= rect.width && cssY >= 0 && cssY <= rect.height;

    this.pointerCssX = insideCanvas ? cssX : null;
    this.pointerCssY = insideCanvas ? cssY : null;

    const nx = (cssX / rect.width) * 2 - 1;
    const ny = -((cssY / rect.height) * 2 - 1);

    this.pointerNdc.set(nx, ny);
    this.targetPointer.set(
      THREE.MathUtils.clamp(nx, -1, 1),
      THREE.MathUtils.clamp(ny, -1, 1)
    );
    return { cssX, cssY, insideCanvas };
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.finePointerQuery.matches) return;
    const pointerInfo = this.updatePointerFromClient(e.clientX, e.clientY);
    if (!pointerInfo) return;

    this.pointerInside = pointerInfo.insideCanvas;
    if (this.wallState === 'GAME_READY') {
      if (this.humanPlacement.pointerId === e.pointerId) {
        if (e.buttons & 1) this.updateHumanDrag(pointerInfo.insideCanvas);
        else this.releaseHumanDrag(e.pointerId, true);
      } else if (this.humanPlacement.pointerId === null) {
        this.updateHumanCursor();
      }
      return;
    }
    if (this.wallState === 'WALL_IDLE') {
      this.updateRaycast();
    } else if (this.wallState === 'CLUSTER_IDLE') {
      this.disturbance.setPointerCss(
        pointerInfo.cssX,
        pointerInfo.cssY,
        pointerInfo.insideCanvas,
        performance.now(),
        this.timeScale
      );
    } else if (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') {
      this.updateModeEntryHover();
      if (this.wallState === 'CLUSTER_EXPANDED') {
        this.disturbance.setPointerCss(
          pointerInfo.cssX,
          pointerInfo.cssY,
          pointerInfo.insideCanvas,
          performance.now(),
          this.timeScale
        );
      } else {
        this.disturbance.clearPointer();
      }
    }
  };

  private readonly onCanvasPointerDown = (e: PointerEvent): void => {
    if (this.wallState === 'GAME_READY') {
      this.tryHumanPickup(e);
      return;
    }
    if (
      this.wallState !== 'WALL_IDLE' &&
      this.wallState !== 'CLUSTER_IDLE' &&
      this.wallState !== 'CLUSTER_EXPANDED' &&
      this.wallState !== 'MODE_PANEL_OPEN'
    ) {
      return;
    }
    if (e.target !== this.canvas) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this.pointerDown = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
    };
  };

  // A lost capture can be delivered during the next gesture for the same
  // mouse pointer. Continue tracking through window events until actual up,
  // cancellation, loss of buttons, or leaving the window.
  private readonly onHumanPointerUp = (e: PointerEvent): void => {
    if (this.humanPlacement.pointerId !== e.pointerId || e.button !== 0) return;
    const pointer = this.updatePointerFromClient(e.clientX, e.clientY);
    this.updateHumanDrag(Boolean(pointer?.insideCanvas));
    this.releaseHumanDrag(e.pointerId);
  };

  private readonly onCanvasPointerUp = (e: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;

    if (!down || down.pointerId !== e.pointerId) return;
    if (e.target !== this.canvas) return;

    // Reject drag gestures (pointer displacement exceeding threshold)
    const dragDistance = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (dragDistance > CLICK_MAX_DRAG_PX) return;

    const pointerInfo = this.updatePointerFromClient(e.clientX, e.clientY);
    if (!pointerInfo) return;

    if (this.wallState === 'WALL_IDLE') {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      if (hits.length === 0) return;

      const hit = hits[0];
      const entity = this.meshToEntity.get(hit.object);
      if (!entity) return;

      // Convert exact 3D hit point into wallGroup local coordinates so tilted wall doesn't skew ripple distances
      const originLocal = this.wallGroup.worldToLocal(hit.point.clone());
      this.startDeconstruction(entity, originLocal);
      return;
    }

    if (this.wallState === 'CLUSTER_IDLE') {
      // Section 11.2: Compact cluster home (progress <= 0.04) allows normal F1.5 click-to-expand;
      // while scrolled inside Acts 1–3, ordinary clicks/sweeps never hijack into mode selection.
      if (this.narrative.getSmoothScrollProgress() > 0.04) {
        return;
      }
      // DD-009: clicking the central cluster zone (either a cluster piece or the hollow central cavity)
      // triggers F1.5.1 Spatial Expansion directly from the live orbital + disturbed pose.
      const cx = this.canvasCssWidth * 0.5;
      const cy = this.canvasCssHeight * 0.5;
      const distFromCenter = Math.hypot(pointerInfo.cssX - cx, pointerInfo.cssY - cy);
      const centerRadiusPx =
        Math.min(this.canvasCssWidth, this.canvasCssHeight) *
        MODE_SELECTION_CONFIG.clusterCenterTriggerRadiusRatio;

      let hitClusterPiece = false;
      if (distFromCenter > centerRadiusPx) {
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        hitClusterPiece = this.raycaster.intersectObjects(this.pickables, false).length > 0;
      }

      if (distFromCenter <= centerRadiusPx || hitClusterPiece) {
        this.expandCluster();
      }
      return;
    }

    if (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') {
      // Raycast across ALL 28 pickables so front/back occlusion is 100% authentic.
      // Ordinary pieces NEVER trigger mode selection AND never allow Orbital Return to punch through!
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      if (hits.length > 0) {
        const entity = this.meshToEntity.get(hits[0].object);
        if (!entity) return;

        const mapping = MODE_ENTRY_BY_PIECE_ID[entity.piece.id];
        if (!mapping) return; // Strictly ignore ordinary pieces!

        if (this.wallState === 'CLUSTER_EXPANDED') {
          this.selectModeEntry(mapping.mode);
        } else {
          this.setSelectedMode(mapping.mode);
        }
        return;
      }

      // F1.5 Rev.1 Orbital Return: unobstructed click inside the dynamic safe central triangle
      // spanned by P14, P01, and P04 smoothly returns CLUSTER_EXPANDED -> CLUSTER_IDLE.
      if (this.wallState === 'CLUSTER_EXPANDED' && this.panelShiftProgress < 0.05) {
        const projections = this.computeModeEntryProjections(1.0);
        const zone = evaluateOrbitalReturnZone(projections, pointerInfo.cssX, pointerInfo.cssY);
        if (zone.pointerInSafeTriangle) {
          this.returnToCompactCluster();
        }
      }
    }
  };

  private readonly onCanvasPointerCancel = (e: PointerEvent): void => {
    this.pointerDown = null;
    if (this.humanPlacement.pointerId === e.pointerId) {
      this.releaseHumanDrag(e.pointerId, true);
    }
  };

  private readonly onCanvasPointerLeave = (): void => {
    this.pointerInside = false;
    this.pointerCssX = null;
    this.pointerCssY = null;
    this.disturbance.clearPointer();
    if (this.wallState === 'GAME_READY' && this.humanPlacement.pointerId === null) {
      this.updateHumanCursor();
    }
    if (this.wallState === 'WALL_IDLE') {
      this.setHoveredEntity(null);
    } else if (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') {
      this.setHoveredModeEntry(null);
      this.setReturnZoneHovered(false);
    }
  };

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
    this.pointerCssX = null;
    this.pointerCssY = null;
    this.pointerDown = null;
    this.targetPointer.set(0, 0);
    this.disturbance.clearPointer();
    if (this.humanPlacement.pointerId !== null) {
      this.releaseHumanDrag(this.humanPlacement.pointerId, true);
    } else if (this.wallState === 'GAME_READY') {
      this.updateHumanCursor();
    }
    if (this.wallState === 'WALL_IDLE') {
      this.setHoveredEntity(null);
    } else if (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') {
      this.setHoveredModeEntry(null);
      this.setReturnZoneHovered(false);
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (
      this.wallState === 'WALL_IDLE' ||
      this.wallState === 'WALL_RECONSTRUCTING' ||
      this.wallState === 'EVOLUTION_SCAN_ENTER' ||
      this.wallState === 'EVOLUTION_SCAN_EXIT' ||
      this.wallState === 'EVOLUTION_HANDOFF' ||
      this.wallState === 'LLM_SCAN_ENTER' ||
      this.wallState === 'LLM_SCAN_EXIT' ||
      this.wallState === 'LLM_HANDOFF' ||
      this.wallState === 'TERMINAL_ASCENSION' ||
      this.wallState === 'RESULT_TRANSITION' ||
      this.wallState === 'RESULT_EXIT_TRANSITION'
    ) {
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    const isEditableTarget = Boolean(
      target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
    );
    if (this.wallState === 'RESULT_IDLE') {
      if (e.key === 'Escape') {
        void this.triggerTerminalExit('return_to_origin');
      }
      return;
    }
    if (e.key === 'Escape') {
      if (this.wallState === 'LLM_STUDIO') {
        if (isEditableTarget && target) target.blur();
        this.exitLlmStudio();
      } else if (this.wallState === 'EVOLUTION_LAB') {
        this.exitEvolutionLab();
      } else if (this.wallState === 'MODE_PANEL_OPEN') {
        this.closeModePanel();
      } else {
        this.reconstructToWall();
      }
      return;
    }
    if (this.wallState === 'LLM_STUDIO' || isEditableTarget) {
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      this.reconstructToWall();
    }
  };

  private readonly onWindowScroll = (): void => {
    if (this.wallState !== 'CLUSTER_IDLE') return;
    if (this.narrative.isPreviewPlaying() || this.pendingExpandAfterScrollReturn) return;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const p = maxScroll > 4 ? THREE.MathUtils.clamp(window.scrollY / maxScroll, 0, 1) : 0;
    this.narrative.setRawScrollProgress(p, false);
  };

  private readonly onWindowWheel = (e: WheelEvent): void => {
    // Strictly passive listener: NEVER hijacks native browser wheel scrolling.
    if (this.wallState === 'WALL_IDLE') {
      if (this.narrative.getConfig().autoDeconstructOnWallWheel && e.deltaY > 18) {
        this.triggerDeconstructAtPiece('P14');
      }
      return;
    }
    if (this.wallState === 'CLUSTER_IDLE') {
      // Manual user wheel immediately yields control from any automated preview playback
      if (this.narrative.isPreviewPlaying()) {
        this.narrative.stopPreviewPlayback();
      }
      if (this.pendingExpandAfterScrollReturn) {
        this.pendingExpandAfterScrollReturn = false;
      }
    }
  };

  private syncNativeScrollToProgress(progress: number): void {
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (maxScroll > 4) {
      const targetY = Math.round(THREE.MathUtils.clamp(progress, 0, 1) * maxScroll);
      if (Math.abs(window.scrollY - targetY) > 1) {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      }
    } else if (window.scrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  private clearNarrativeStateForExit(): void {
    this.pendingExpandAfterScrollReturn = false;
    this.activeDofStrength = 0;
    this.activeDofBlurRadiusPx = 0;
    this.activeHeroIndex = -1;
    this.envTargetRadiusOverride = null;
    this.environmentFoundation.setHeroCloseLight(null, 0);
    this.narrative.resetRuntimeProgress();
    if (window.scrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    this.publishNarrativeChange(true);
  }

  private publishNarrativeChange(force = false): void {
    if (!this.onNarrativeChange) return;
    const active = this.wallState === 'CLUSTER_IDLE';
    const diag = this.narrative.getDiagnostics(active);
    const key = [
      diag.active ? '1' : '0',
      diag.currentAct,
      Math.round(diag.smoothScrollProgress * 200),
      Math.round(diag.dofBlurRadiusPx * 10),
      diag.heroPieceId,
      diag.previewPlaying ? '1' : '0',
    ].join('|');
    if (!force && key === this.lastPublishedNarrativeKey) return;
    this.lastPublishedNarrativeKey = key;
    this.onNarrativeChange(diag);
  }

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.disposed) {
      this.lastFrameTime = performance.now();
      this.startLoop();
      this.ai?.wake();
    }
  };

  private setWallState(next: WallState, origin: DeconstructOrigin | null): void {
    if (this.wallState === next) return;
    this.wallState = next;
    if (next !== 'GAME_READY') this.initializeFeedback.update(0, false);
    this.updateCanvasCursor();
    this.onStateChange?.(next, origin);
    this.publishModeSelectionChange();
    this.publishEvolutionLabChange();
    this.publishLlmStudioChange();
  }

  private updateCanvasCursor(): void {
    if (this.wallState === 'WALL_IDLE' && this.hoveredEntity) {
      this.canvas.style.cursor = 'pointer';
    } else if (
      (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') &&
      this.hoveredModeEntryId
    ) {
      this.canvas.style.cursor = 'pointer';
    } else if (this.wallState === 'CLUSTER_EXPANDED' && this.returnZoneHovered) {
      this.canvas.style.cursor = 'pointer';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  private setHoveredModeEntry(pieceId: string | null): void {
    if (this.hoveredModeEntryId === pieceId) return;
    this.hoveredModeEntryId = pieceId;
    this.updateCanvasCursor();
    this.publishModeSelectionChange();
  }

  private setReturnZoneHovered(hovered: boolean): void {
    if (this.returnZoneHovered === hovered) return;
    this.returnZoneHovered = hovered;
    this.updateCanvasCursor();
    this.publishModeSelectionChange();
  }

  private updateModeEntryHover(): void {
    if (
      (this.wallState !== 'CLUSTER_EXPANDED' && this.wallState !== 'MODE_PANEL_OPEN') ||
      !this.pointerInside ||
      !this.finePointerQuery.matches
    ) {
      this.setHoveredModeEntry(null);
      this.setReturnZoneHovered(false);
      return;
    }

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    if (hits.length > 0) {
      this.setReturnZoneHovered(false);
      const frontEntity = this.meshToEntity.get(hits[0].object);
      if (frontEntity && MODE_ENTRY_BY_PIECE_ID[frontEntity.piece.id]) {
        this.setHoveredModeEntry(frontEntity.piece.id);
      } else {
        this.setHoveredModeEntry(null);
      }
      return;
    }

    this.setHoveredModeEntry(null);
    if (this.wallState === 'CLUSTER_EXPANDED' && this.panelShiftProgress < 0.05) {
      const projections = this.computeModeEntryProjections(1.0);
      const zone = evaluateOrbitalReturnZone(projections, this.pointerCssX, this.pointerCssY);
      this.setReturnZoneHovered(zone.pointerInSafeTriangle);
    } else {
      this.setReturnZoneHovered(false);
    }
  }

  private publishModeSelectionChange(force = false): void {
    if (!this.onModeSelectionChange) return;
    const key = [
      this.wallState,
      this.hoveredModeEntryId ?? '',
      this.returnZoneHovered ? '1' : '0',
      this.selectedMode ?? '',
      this.confirmedMode ?? '',
    ].join('|');
    if (!force && key === this.lastPublishedModeKey) return;
    this.lastPublishedModeKey = key;
    this.onModeSelectionChange(this.getModeSelectionState());
  }

  private setHoveredEntity(next: PieceEntity | null): void {
    if (this.hoveredEntity === next) return;
    this.hoveredEntity = next;
    this.updateCanvasCursor();
    if (this.onHoverChange) {
      this.onHoverChange(
        next
          ? {
              id: next.piece.id,
              cellCount: next.piece.cells.length,
              materialTier: next.piece.materialTier,
            }
          : null
      );
    }
  }

  private updateRaycast(): void {
    if (
      this.wallState !== 'WALL_IDLE' ||
      !this.pointerInside ||
      !this.finePointerQuery.matches
    ) {
      this.setHoveredEntity(null);
      return;
    }

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);

    if (hits.length > 0) {
      const hit = hits[0];
      const entity = this.meshToEntity.get(hit.object) ?? null;
      if (entity) {
        const localPoint = entity.pivot.worldToLocal(hit.point.clone());
        this.hoverLocalOffset.set(
          THREE.MathUtils.clamp(localPoint.x * 0.55, -1, 1),
          THREE.MathUtils.clamp(localPoint.y * 0.55, -1, 1)
        );
      }
      this.setHoveredEntity(entity);
    } else {
      this.setHoveredEntity(null);
    }
  }

  private startDeconstruction(originEntity: PieceEntity, originLocal: THREE.Vector3): void {
    if (this.wallState !== 'WALL_IDLE') return;

    // Ensure intro scale is settled cleanly before starting spatial deconstruction
    this.introProgress = 1;
    this.wallGroup.scale.setScalar(1);

    // Snapshot every entity's exact current transform (including live hover lift/tilt) for zero-jump continuity
    const planInputs = this.entities.map((entity) => ({
      piece: entity.piece,
      baseX: entity.baseX,
      baseY: entity.baseY,
      baseZ: entity.baseZ,
      boundingRadius: entity.boundingRadius,
      currentPos: entity.pivot.position,
      currentRot: entity.pivot.rotation,
      currentEnvBoost: entity.envBoost,
    }));

    const reducedMotion = this.reducedMotionQuery.matches;
    this.disturbance.reset(this.clusterRuntime);
    this.choreography = buildRippleChoreography(
      planInputs,
      originEntity.piece.id,
      originLocal,
      reducedMotion
    );
    this.deconstructElapsed = 0;
    this.deconstructRunCount += 1;

    // Snapshot current wall tilt & camera parallax so both relax smoothly into centered vantage
    this.deconstructStartWallRotX = this.wallGroup.rotation.x;
    this.deconstructStartWallRotY = this.wallGroup.rotation.y;
    this.deconstructStartCamX = this.camera.position.x;
    this.deconstructStartCamY = this.camera.position.y;

    // Reset live empirical timeline metrics at exact click trigger
    this.timelineOriginPieceId = originEntity.piece.id;
    this.transitionClickWallMs = performance.now();
    this.timelineFirstFormStartMs = null;
    this.timelineLastDeconstructEndMs = null;
    this.timelineFirstShellArriveMs = null;
    this.timelineLastShellArriveMs = null;
    this.timelineClusterIdleStartMs = null;
    this.timelineWaitingCount = this.entities.length;
    this.timelineDeconstructingCount = 0;
    this.timelineFormingCount = 0;
    this.timelineOrbitingCount = 0;

    if (this.autoTransitionToCluster) {
      // F1.3 Rev.1: Single continuous overlapping pipeline (per-piece wave release -> C1 Hermite forming -> live orbit)
      const built = buildUnifiedClusterTransitionPlan(
        this.choreography,
        this.clusterLayout,
        reducedMotion,
        this.deconstructStartWallRotX,
        this.deconstructStartWallRotY,
        this.deconstructStartCamX,
        this.deconstructStartCamY
      );
      this.unifiedTransition = built.unifiedPlan;
      this.clusterRuntime = built.clusterRuntime;
      this.timelineMode = 'unified_overlap';
    } else {
      // Standalone F1.2 regression mode: stops cleanly at WALL_DECONSTRUCTED
      this.unifiedTransition = null;
      this.clusterRuntime = null;
      this.timelineMode = 'standalone_f1_2';
    }

    // Clear hover cleanly so hover springs never fight deconstruction transforms
    this.setHoveredEntity(null);
    this.setWallState('WALL_DECONSTRUCTING', this.choreography.origin);
  }

  /**
   * Internal verification & slow-motion inspection helper: scales simulation delta time
   * without altering rendering FPS (default 1.0; clamped to [0.1, 2.0]).
   */
  public setTimeScale(scale: number): void {
    this.timeScale = THREE.MathUtils.clamp(Number.isFinite(scale) ? scale : 1.0, 0.1, 2.0);
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  /**
   * Dev/QA verification toggle between Rev.1 (cube-aligned baseline) and Rev.2 (Controlled Asymmetry).
   * Not exposed in the visible user UI; updates camera distance and live CLUSTER_IDLE layout cleanly.
   */
  public setClusterLayoutMode(mode: ClusterLayoutMode): void {
    this.clusterLayoutMode = mode;
    this.clusterLayout = mode === 'rev1' ? this.clusterLayoutRev1 : this.clusterLayoutRev2;
    this.narrative.syncClusterLayout(this.clusterLayout);

    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width && height) {
      this.clusterCameraZ = solveClusterCameraDistance(
        this.clusterLayout,
        this.camera.fov,
        width / height
      );
    }

    if (this.clusterRuntime && this.wallState === 'CLUSTER_IDLE') {
      this.disturbance.reset(this.clusterRuntime);
      this.clusterRuntime = {
        ...this.clusterRuntime,
        layout: this.clusterLayout,
      };
      this.currentCameraPullback =
        this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
      this.camera.position.set(0, 0, this.clusterCameraZ);
      this.camera.lookAt(0, 0, 0);
    }
  }

  public getClusterLayoutMode(): ClusterLayoutMode {
    return this.clusterLayoutMode;
  }

  /**
   * Dev/QA inspection helper for exact same-phase / static-pose screenshots comparing Rev.1 vs Rev.2.
   * When `pauseMotion` is true, holds the cluster at `orbitAngleDeg` with zero micro-drift/micro-spin
   * so static base orientations can be verified cleanly; pass `(null, false)` to resume live motion.
   */
  public setClusterInspectionPose(orbitAngleDeg: number | null, pauseMotion: boolean): void {
    this.inspectionPaused = pauseMotion;
    if (!pauseMotion) this.ai?.wake();
    this.inspectionOrbitAngleRad =
      orbitAngleDeg !== null && Number.isFinite(orbitAngleDeg)
        ? THREE.MathUtils.degToRad(orbitAngleDeg)
        : null;
    if (this.clusterRuntime && this.inspectionOrbitAngleRad !== null) {
      this.clusterRuntime.orbitAngle = this.inspectionOrbitAngleRad;
    }
  }

  public getClusterLayoutAudit(): ClusterLayoutAuditReport {
    return buildClusterLayoutAudit(this.clusterLayout, WALL_BLUEPRINT);
  }

  // === F1.4 Spatial Disturbance Dev/QA Control & Audit API (zero visible UI controls) ===

  public setDisturbanceEnabled(enabled: boolean): void {
    this.disturbance.setEnabled(enabled);
  }

  public isDisturbanceEnabled(): boolean {
    return this.disturbance.isEnabled();
  }

  public getDisturbanceConfig(): DisturbanceConfig {
    return this.disturbance.getConfig();
  }

  public updateDisturbanceConfig(patch: DisturbanceConfigPatch): DisturbanceConfig {
    return this.disturbance.updateConfig(patch);
  }

  public resetDisturbanceConfig(): DisturbanceConfig {
    return this.disturbance.resetConfig();
  }

  public getDisturbanceDiagnostics(): DisturbanceDiagnostics {
    return this.disturbance.getDiagnostics(this.clusterLayout, this.clusterRuntime);
  }

  public auditClusterGeometry(): ObbAuditSummary {
    const positions = this.entities.map((e) => e.pivot.position);
    const quaternions = this.entities.map((e) => e.pivot.quaternion);
    const scales = this.entities.map((e) => e.pivot.scale.x);
    return auditClusterObbSafety(
      this.clusterLayout.slots,
      positions,
      quaternions,
      this.camera,
      scales
    );
  }

  // === F1.5 Spatial Expansion, Mode Selection & Phase 2 Handoff Control API ===

  /**
   * Starts F1.5.1 + F1.5.2 Spatial Expansion seamlessly from the live orbital + F1.4 disturbed pose
   * of all 28 real blueprint pieces (zero jump, zero Group scaling, zero camera zoom fake).
   */
  public expandCluster(): boolean {
    if (this.wallState !== 'CLUSTER_IDLE' || !this.clusterRuntime) return false;

    // Section 11.2: If currently scrolled inside Acts 1–3, return continuously along the
    // narrative path back to Compact Cube first, then seamlessly open F1.5 Mode Selection.
    if (this.narrative.getSmoothScrollProgress() > 0.04) {
      this.pendingExpandAfterScrollReturn = true;
      const returnDur = this.reducedMotionQuery.matches
        ? 0.28
        : Math.max(0.65, this.narrative.getSmoothScrollProgress() * 1.4);
      this.narrative.startPreviewPlayback('reverse', returnDur);
      return true;
    }

    this.clearNarrativeStateForExit();

    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;

    this.expansionPlan = buildSpatialExpansionPlan(
      this.clusterRuntime.layout,
      livePositions,
      liveQuaternions,
      this.clusterRuntime.orbitAngle,
      this.clusterRuntime.microTime,
      this.modeEntryAnchors,
      reducedMotion
    );

    // Clear F1.4 active perturbation buffers cleanly (live residuals are captured in expansionPlan for 0-jump fade!)
    this.disturbance.reset(this.clusterRuntime);
    this.environmentFoundation.clearDebugPoseOverride();
    this.returnPlan = null;
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.selectedMode = null;
    this.confirmedMode = null;
    this.panelShiftProgress = 0;
    this.panelShiftTarget = 0;
    this.expandedLiveTime = 0;
    this.phase2Plan = null;
    this.pointerDown = null;

    for (const anchor of this.modeEntryAnchors) {
      this.entryHoverAmounts.set(anchor.pieceId, 0);
      this.entryHoverSwayTime.set(anchor.pieceId, 0);
      this.entrySelectedEmphasis.set(anchor.pieceId, 0);
    }

    this.setWallState('CLUSTER_EXPANDING', null);
    return true;
  }

  /**
   * F1.5 Rev.1 Orbital Return: smoothly returns `CLUSTER_EXPANDED -> MODE_RETURNING -> CLUSTER_IDLE`
   * directly into the continuously running F1.3 Rev.2 25s compact orbit (NEVER resets to monolith wall,
   * NEVER snaps to a saved pre-expand snapshot, NEVER resets orbit phase).
   */
  public returnToCompactCluster(): boolean {
    if (
      this.wallState !== 'CLUSTER_EXPANDED' ||
      !this.clusterRuntime ||
      this.panelShiftProgress > 0.05
    ) {
      return false;
    }

    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    const liveScales = this.entities.map((e) => e.pivot.scale.x);
    const liveEnvBoosts = this.entities.map((e) => e.envBoost);
    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;

    this.returnPlan = buildOrbitalReturnPlan(
      this.clusterRuntime.layout,
      livePositions,
      liveQuaternions,
      liveScales,
      liveEnvBoosts,
      this.clusterRuntime.orbitAngle,
      this.clusterRuntime.microTime,
      reducedMotion
    );

    this.disturbance.reset(this.clusterRuntime);
    this.expansionPlan = null;
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.selectedMode = null;
    this.pointerDown = null;
    for (const anchor of this.modeEntryAnchors) {
      this.entryHoverAmounts.set(anchor.pieceId, 0);
      this.entryHoverSwayTime.set(anchor.pieceId, 0);
      this.entrySelectedEmphasis.set(anchor.pieceId, 0);
    }
    this.emitHiddenReturnHintIfNeeded();

    this.setWallState('MODE_RETURNING', null);
    return true;
  }

  /**
   * Returns exact dynamic central-triangle Orbital Return geometry, safety clearances,
   * occlusion status, and a verified unobstructed blank CSS point for diagnostics & testing.
   */
  public getOrbitalReturnZoneDiagnostics(): OrbitalReturnZoneDiagnostics {
    const active = this.wallState === 'CLUSTER_EXPANDED' && this.panelShiftProgress < 0.05;
    const projections = this.computeModeEntryProjections(active ? 1.0 : 0);
    const zone = evaluateOrbitalReturnZone(projections, this.pointerCssX, this.pointerCssY);

    const width = this.canvasCssWidth || this.canvas.clientWidth || 1440;
    const height = this.canvasCssHeight || this.canvas.clientHeight || 900;

    const raycastCss = (cssX: number, cssY: number): string | null => {
      const ndc = new THREE.Vector2((cssX / width) * 2 - 1, -((cssY / height) * 2 - 1));
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false);
      if (hits.length === 0) return null;
      return this.meshToEntity.get(hits[0].object)?.piece.id ?? 'unknown';
    };

    const occludedByPieceId =
      active && this.pointerCssX !== null && this.pointerCssY !== null
        ? raycastCss(this.pointerCssX, this.pointerCssY)
        : null;

    let suggestedBlankCss: readonly [number, number] = zone.centroidCss;
    if (active && zone.validTriangle) {
      // Test centroid first, then concentric offsets inside the safe inner triangle for an unobstructed void
      const candidateOffsets: readonly (readonly [number, number])[] = [
        [0, 0],
        [0, -18],
        [0, 18],
        [-22, 0],
        [22, 0],
        [-18, -16],
        [18, -16],
        [-18, 16],
        [18, 16],
        [0, -34],
        [0, 34],
        [-36, 0],
        [36, 0],
      ];
      for (const [dx, dy] of candidateOffsets) {
        const cx = zone.centroidCss[0] + dx;
        const cy = zone.centroidCss[1] + dy;
        const check = evaluateOrbitalReturnZone(projections, cx, cy);
        if (check.pointerInSafeTriangle && raycastCss(cx, cy) === null) {
          suggestedBlankCss = [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10];
          break;
        }
      }
    }

    return {
      active,
      pointerHovered: this.returnZoneHovered,
      pointerInSafeTriangle: zone.pointerInSafeTriangle,
      occludedByPieceId,
      centroidCss: zone.centroidCss,
      suggestedBlankCss,
      triangleVerticesCss: zone.triangleVerticesCss,
      innerSafeVerticesCss: zone.innerSafeVerticesCss,
      barycentricMargin: MODE_SELECTION_CONFIG.orbitalReturnBarycentricMargin,
      entrySafePaddingPx: MODE_SELECTION_CONFIG.orbitalReturnEntrySafePaddingPx,
      minClearanceToEntryBoxPx: zone.minClearanceToEntryBoxPx,
      triangleAreaPx2: zone.triangleAreaPx2,
    };
  }

  /**
   * F1.5.4 Two-Beat entry: clicking a real mode entry triggers Beat 1 (centrifugal spread + right-shift)
   * and opens the left monochrome Mode Selection Panel with the clicked mode pre-selected.
   * Never launches gameplay directly or invokes backend AI APIs.
   */
  public selectModeEntry(mode: FormalGameMode): boolean {
    if (this.wallState !== 'CLUSTER_EXPANDED' && this.wallState !== 'MODE_PANEL_OPEN') {
      return false;
    }
    if (!this.modeEntryAnchorByMode.has(mode)) return false;

    this.selectedMode = mode;
    this.panelShiftTarget = 1;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.emitHiddenReturnHintIfNeeded();
    this.disturbance.clearPointer();

    if (this.wallState === 'CLUSTER_EXPANDED') {
      this.setWallState('MODE_PANEL_OPEN', null);
    } else {
      this.publishModeSelectionChange();
    }
    return true;
  }

  /** Switches the pre-selected mode inside MODE_PANEL_OPEN without launching or creating new resources. */
  public setSelectedMode(mode: FormalGameMode): boolean {
    if (this.wallState !== 'MODE_PANEL_OPEN') return false;
    if (!this.modeEntryAnchorByMode.has(mode)) return false;
    if (mode !== 'q_learning') {
      this.abortEvolutionRequestsAndReset(true);
    }
    if (this.selectedMode === mode) return true;
    this.selectedMode = mode;
    this.publishModeSelectionChange();
    return true;
  }

  /** Closes the left Mode Selection Panel and smoothly glides the 3D sculpture back to centered CLUSTER_EXPANDED. */
  public closeModePanel(): boolean {
    if (this.wallState !== 'MODE_PANEL_OPEN') return false;
    this.abortEvolutionRequestsAndReset(true);
    this.panelShiftTarget = 0;
    this.selectedMode = null;
    this.setWallState('CLUSTER_EXPANDED', null);
    return true;
  }

  /**
   * Independent Confirm action (F1.5.5 + L4.1 + MM-P2-FE-01):
   * - Linear Q-learning: enters EVOLUTION LAB (`EVOLUTION_SCAN_ENTER -> EVOLUTION_LAB`) with ZERO premature game creation.
   * - LLM Agent: enters LLM STUDIO (`LLM_SCAN_ENTER -> LLM_STUDIO`) with ZERO premature game creation.
   * - Human Player: preserves direct Phase 2 Centrifugal Release + Spiral Descent with strict model_id / llm isolation.
   */
  public confirmSelectedMode(): boolean {
    if (this.wallState !== 'MODE_PANEL_OPEN' || !this.selectedMode) return false;
    if (this.selectedMode === 'q_learning') {
      this.abortLlmStudioRequestsAndReset(true);
      return this.enterEvolutionLab();
    }
    if (this.selectedMode === 'llm') {
      this.abortEvolutionRequestsAndReset(true);
      return this.enterLlmStudio();
    }
    // Strict §15 isolation: clear any prior Q-learning or LLM studio state before starting Human
    this.abortEvolutionRequestsAndReset(true);
    this.abortLlmStudioRequestsAndReset(true);
    return this.startPhase2TransitionForMode(this.selectedMode, false);
  }

  // === MC-005.2-L4/L5 EVOLUTION LAB Control, Catalog, Field Resonance & Authoritative Confirm API ===

  private isEvolutionWallState(): boolean {
    return (
      this.wallState === 'EVOLUTION_SCAN_ENTER' ||
      this.wallState === 'EVOLUTION_LAB' ||
      this.wallState === 'EVOLUTION_SCAN_EXIT' ||
      this.wallState === 'EVOLUTION_HANDOFF'
    );
  }

  private getCurrentEvolutionScanState(): {
    readonly scanMode: EvolutionLabSnapshot['scanMode'];
    readonly scanProgress: number;
  } {
    if (this.wallState === 'EVOLUTION_SCAN_ENTER' && this.evolutionScanPlan) {
      const dur = this.evolutionScanPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.evolutionScanPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'enter', scanProgress: p };
    }
    if (this.wallState === 'EVOLUTION_SCAN_EXIT' && this.evolutionScanPlan) {
      const dur = this.evolutionScanPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.evolutionScanPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'exit', scanProgress: p };
    }
    if (this.wallState === 'EVOLUTION_HANDOFF' && this.evolutionHandoffPlan) {
      const dur = this.evolutionHandoffPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.evolutionHandoffPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'handoff', scanProgress: p };
    }
    return { scanMode: 'none', scanProgress: 0 };
  }

  public getEvolutionLabState(): EvolutionLabSnapshot {
    const active = this.isEvolutionWallState();
    const interactive = this.wallState === 'EVOLUTION_LAB';
    const { scanMode, scanProgress } = this.getCurrentEvolutionScanState();
    return this.evolutionState.getSnapshot({
      active,
      interactive,
      scanMode,
      scanProgress,
      resonanceActive: this.fieldResonance.isActive(),
      reducedMotion: this.reducedMotionQuery.matches,
    });
  }

  public getEvolutionLabConfig(): typeof EVOLUTION_LAB_CONFIG {
    return EVOLUTION_LAB_CONFIG;
  }

  public getEvolutionLabDiagnostics(): EvolutionLabDiagnostics {
    const snap = this.getEvolutionLabState();
    const resDiag = this.fieldResonance.getDiagnostics();
    return {
      catalogStatus: snap.catalogStatus,
      defaultModelId: snap.defaultModelId,
      selectedModelId: snap.selectedModelId,
      submittingModelId: snap.submittingModelId,
      authoritativeModelId: this.activeAuthoritativeModel?.model_id ?? null,
      authoritativeModelSha256: this.activeAuthoritativeModel?.sha256 ?? null,
      confirmPhase: snap.confirmPhase,
      scanMode: snap.scanMode,
      scanProgress: snap.scanProgress,
      selectionSeq: snap.selectionSeq,
      resonanceSeq: snap.resonanceSeq,
      resonanceActive: resDiag.active,
      resonancePeakRadialSpread: resDiag.peakRadialSpread,
      resonancePeakRotationDeg: resDiag.peakRotationDeg,
      resonancePeakHighlight: resDiag.peakHighlight,
      resonanceRunCount: resDiag.runCount,
      localMotionScaleApplied: Math.round(this.evolutionLocalMotionScale * 1000) / 1000,
      handoffReturnDelayMs: EVOLUTION_LAB_CONFIG.handoffReturnDelayMs,
      enterCount: this.evolutionEnterCount,
      exitCount: this.evolutionExitCount,
      catalogFetchCount: this.evolutionState.catalogFetchCount,
      lateConfirmResponsesDiscarded: this.evolutionState.lateConfirmResponsesDiscarded,
      lateCatalogResponsesDiscarded: this.evolutionState.lateCatalogResponsesDiscarded,
      mismatchedSessionsClosed: this.evolutionState.mismatchedSessionsClosed,
    };
  }

  private publishEvolutionLabChange(force = false): void {
    if (!this.onEvolutionLabChange) return;
    const snap = this.getEvolutionLabState();
    const key = [
      snap.active ? 1 : 0,
      snap.interactive ? 1 : 0,
      snap.scanMode,
      Math.round(snap.scanProgress * 100),
      snap.catalogStatus,
      snap.catalogErrorMessage ?? '',
      snap.defaultModelId ?? '',
      snap.defaultModelAvailable ? 1 : 0,
      snap.availableCount,
      snap.selectedModelId ?? '',
      snap.selectedModelAvailable ? 1 : 0,
      snap.hoveredModelId ?? '',
      snap.selectionSeq,
      snap.resonanceSeq,
      snap.resonanceActive ? 1 : 0,
      snap.confirmPhase,
      snap.submittingModelId ?? '',
      snap.confirmErrorMessage ?? '',
      snap.canConfirm ? 1 : 0,
      snap.canBack ? 1 : 0,
    ].join('|');
    if (!force && key === this.lastPublishedEvolutionKey) return;
    this.lastPublishedEvolutionKey = key;
    this.onEvolutionLabChange(snap);
  }

  private abortEvolutionRequestsAndReset(clearAuthoritativeModel: boolean): void {
    if (this.evolutionCatalogController) {
      this.evolutionCatalogController.abort();
      this.evolutionCatalogController = null;
    }
    if (this.evolutionConfirmController) {
      if (this.disposed) {
        this.evolutionConfirmController.abort();
      }
      this.evolutionConfirmController = null;
    }
    this.evolutionScanPlan = null;
    this.evolutionHandoffPlan = null;
    this.fieldResonance.reset();
    this.evolutionLocalMotionScale = 1.0;
    this.evolutionState.resetAllTransientState();
    if (clearAuthoritativeModel) {
      this.activeAuthoritativeModel = null;
    }
    this.publishEvolutionLabChange(true);
  }

  /**
   * L4.1 + L4.5 Forward Optical Scan (`MODE_PANEL_OPEN -> EVOLUTION_SCAN_ENTER (1100ms) -> EVOLUTION_LAB`).
   * Strictly reuses the live 28-piece cluster & continuous orbit phase; creates ZERO game sessions.
   */
  public enterEvolutionLab(): boolean {
    if (
      this.wallState !== 'MODE_PANEL_OPEN' ||
      this.selectedMode !== 'q_learning' ||
      !this.clusterRuntime
    ) {
      return false;
    }

    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.pointerDown = null;
    this.disturbance.clearPointer();
    this.fieldResonance.reset();
    this.evolutionHandoffPlan = null;
    this.evolutionScanPlan = createEvolutionScanPlan('enter', reducedMotion);
    this.evolutionEnterCount += 1;

    this.setWallState('EVOLUTION_SCAN_ENTER', null);
    void this.loadEvolutionCatalog();
    return true;
  }

  public retryEvolutionCatalog(): void {
    if (this.wallState !== 'EVOLUTION_LAB') return;
    void this.loadEvolutionCatalog();
  }

  private async loadEvolutionCatalog(): Promise<void> {
    if (this.evolutionCatalogController) {
      this.evolutionCatalogController.abort();
    }
    const ctrl = new AbortController();
    this.evolutionCatalogController = ctrl;
    const gen = this.evolutionState.beginCatalogLoad();
    this.publishEvolutionLabChange(true);

    const res = await fetchQModelCatalog({ signal: ctrl.signal });
    if (this.disposed || this.evolutionCatalogController !== ctrl || ctrl.signal.aborted) {
      if (gen !== this.evolutionState.catalogGeneration) {
        this.evolutionState.lateCatalogResponsesDiscarded += 1;
      }
      return;
    }
    this.evolutionCatalogController = null;

    if (!this.isEvolutionWallState()) {
      this.evolutionState.lateCatalogResponsesDiscarded += 1;
      return;
    }

    if (!res.ok) {
      const msg = res.detail ? `${res.message} · ${res.detail}` : res.message;
      this.evolutionState.applyCatalogFailure(gen, msg, res.code === 'SCHEMA_MISMATCH');
      this.publishEvolutionLabChange(true);
      return;
    }

    this.evolutionState.applyCatalogSuccess(gen, res.catalog);
    this.publishEvolutionLabChange(true);
  }

  public hoverEvolutionModel(modelId: QModelId | null): void {
    if (this.wallState !== 'EVOLUTION_LAB') return;
    if (this.evolutionState.setHoveredModel(modelId)) {
      this.publishEvolutionLabChange();
    }
  }

  public selectEvolutionModel(modelId: QModelId): boolean {
    if (this.wallState !== 'EVOLUTION_LAB') return false;
    const outcome = this.evolutionState.selectModel(modelId);
    if (!outcome.changed) return false;
    if (outcome.triggerResonance) {
      this.fieldResonance.trigger(this.reducedMotionQuery.matches);
    }
    this.publishEvolutionLabChange(true);
    return true;
  }

  /**
   * L4.5 Reverse Optical Scan (`EVOLUTION_LAB -> EVOLUTION_SCAN_EXIT (1100ms) -> MODE_PANEL_OPEN`).
   * Preserves live cluster orbit phase, cancels in-flight requests cleanly, and creates ZERO game sessions.
   */
  public exitEvolutionLab(): boolean {
    if (this.wallState !== 'EVOLUTION_LAB' || !this.clusterRuntime) {
      return false;
    }

    if (this.evolutionCatalogController) {
      this.evolutionCatalogController.abort();
      this.evolutionCatalogController = null;
    }
    if (this.evolutionConfirmController) {
      if (this.disposed) {
        this.evolutionConfirmController.abort();
      }
      this.evolutionConfirmController = null;
    }
    this.evolutionState.cancelInFlightConfirm();
    this.evolutionState.setHoveredModel(null);
    this.fieldResonance.reset();

    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.evolutionHandoffPlan = null;
    this.evolutionScanPlan = createEvolutionScanPlan('exit', reducedMotion);
    this.evolutionExitCount += 1;
    this.selectedMode = 'q_learning';
    this.panelShiftTarget = 1;
    this.panelShiftProgress = 1;

    this.setWallState('EVOLUTION_SCAN_EXIT', null);
    return true;
  }

  /**
   * L5 Authoritative Confirm (`CONFIRM MODEL`):
   * 1. Atomically captures selected valid model_id & blocks duplicate submission.
   * 2. Calls real `POST /api/games` with explicit `{ mode: "q_learning", model_id }`.
   * 3. Verifies authoritative response `session.model.model_id === requestedModelId` before handoff.
   * 4. Closes discarded sessions on late response or identity mismatch; never blindly retries unknown outcomes.
   * 5. On verified success, enters 750ms `EVOLUTION_HANDOFF` (`101.25ms` return delay) -> existing Phase 2 board construction -> `BOARD_STANDBY`.
   */
  public async confirmEvolutionModel(): Promise<boolean> {
    if (this.wallState !== 'EVOLUTION_LAB' || !this.clusterRuntime) {
      return false;
    }
    const start = this.evolutionState.beginConfirm();
    if (!start.ok) return false;

    if (this.evolutionConfirmController) {
      this.evolutionConfirmController.abort();
    }
    const ctrl = new AbortController();
    this.evolutionConfirmController = ctrl;
    this.publishEvolutionLabChange(true);

    const result = await createRealGameSession('q_learning', {
      modelId: start.modelId,
      signal: ctrl.signal,
    });

    // Strict §13.7 late-response & lifecycle-change isolation: discard & DELETE any orphaned session!
    const stillValid =
      !this.disposed &&
      this.wallState === 'EVOLUTION_LAB' &&
      this.evolutionConfirmController === ctrl &&
      start.generation === this.evolutionState.confirmGeneration;

    if (!stillValid) {
      if (result.ok) {
        void closeRealGameSession(result.session);
      }
      this.evolutionState.lateConfirmResponsesDiscarded += 1;
      return false;
    }

    this.evolutionConfirmController = null;

    if (!result.ok) {
      if (result.code === 'TIMEOUT' || result.code === 'NETWORK_UNREACHABLE') {
        this.evolutionState.completeConfirmFailure(
          start.generation,
          'unknown',
          '建局请求超时或网络中断，服务端结果未知；未自动重发以避免孤儿会话，请核查服务后手动确认。'
        );
      } else {
        const msg =
          result.backendCode === 'model_unavailable'
            ? `模型 ${start.modelId} 当前不可用（503 model_unavailable），请选择其他可用模型或刷新目录。`
            : result.detail
              ? `建局失败：${result.message} · ${result.detail}`
              : `建局失败：${result.message}`;
        this.evolutionState.completeConfirmFailure(start.generation, 'error', msg);
      }
      this.publishEvolutionLabChange(true);
      return false;
    }

    const identityCheck = verifyCreatedSessionModelIdentity(start.modelId, result.session, start.item);
    if (!identityCheck.ok) {
      // §13.5: Immediately clean up mismatched discarded session and stay recoverable in EVOLUTION LAB
      void closeRealGameSession(result.session);
      this.evolutionState.completeConfirmMismatch(start.generation, identityCheck.reason);
      this.publishEvolutionLabChange(true);
      return false;
    }

    // Verified authoritative session! Store immutable authoritative model & precreated standby session
    this.evolutionState.completeConfirmVerified(start.generation);
    if (this.precreatedStandbySession) {
      const oldPre = this.precreatedStandbySession;
      this.precreatedStandbySession = null;
      this.precreatedStandbyRttMs = null;
      void closeRealGameSession(oldPre);
    }
    this.precreatedStandbySession = result.session;
    this.precreatedStandbyRttMs = result.rttMs;
    this.activeAuthoritativeModel = identityCheck.model;

    // Safely hand off any in-progress Field Resonance residual into 750ms Optical Handoff (101.25ms return delay)
    const residualEnv = this.fieldResonance.isActive()
      ? this.fieldResonance.step(0).envelope
      : 0;
    this.fieldResonance.reset();
    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.evolutionHandoffPlan = createEvolutionHandoffPlan(
      this.computePanelShiftWorldX() * 1.1,
      EVOLUTION_LAB_CONFIG.labShellRadiusScale,
      residualEnv,
      reducedMotion
    );
    this.evolutionScanPlan = null;
    this.setWallState('EVOLUTION_HANDOFF', null);
    this.publishMatchSession(true);
    return true;
  }

  // === Phase II MM-P2-FE-01 Universal LLM Studio Control, Validation & Authoritative Confirm API ===

  private isLlmStudioWallState(): boolean {
    return (
      this.wallState === 'LLM_SCAN_ENTER' ||
      this.wallState === 'LLM_STUDIO' ||
      this.wallState === 'LLM_SCAN_EXIT' ||
      this.wallState === 'LLM_HANDOFF'
    );
  }

  private getCurrentLlmScanState(): {
    readonly scanMode: LlmStudioSnapshot['scanMode'];
    readonly scanProgress: number;
  } {
    if (this.wallState === 'LLM_SCAN_ENTER' && this.llmScanPlan) {
      const dur = this.llmScanPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.llmScanPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'enter', scanProgress: p };
    }
    if (this.wallState === 'LLM_SCAN_EXIT' && this.llmScanPlan) {
      const dur = this.llmScanPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.llmScanPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'exit', scanProgress: p };
    }
    if (this.wallState === 'LLM_HANDOFF' && this.llmHandoffPlan) {
      const dur = this.llmHandoffPlan.durationSec;
      const p = dur > 0 ? THREE.MathUtils.clamp(this.llmHandoffPlan.elapsed / dur, 0, 1) : 1;
      return { scanMode: 'handoff', scanProgress: p };
    }
    return { scanMode: 'none', scanProgress: 0 };
  }

  public getLlmStudioState(): LlmStudioSnapshot {
    const active = this.isLlmStudioWallState();
    const interactive = this.wallState === 'LLM_STUDIO';
    const { scanMode, scanProgress } = this.getCurrentLlmScanState();
    return this.llmState.getSnapshot({
      active,
      interactive,
      scanMode,
      scanProgress,
      resonanceActive: this.fieldResonance.isActive(),
      reducedMotion: this.reducedMotionQuery.matches,
    });
  }

  public getLlmStudioDiagnostics(): LlmStudioDiagnostics {
    const snap = this.getLlmStudioState();
    return {
      catalogStatus: snap.catalogStatus,
      providerCount: snap.providers.length,
      selectedProviderId: snap.selectedProviderId,
      modelId: snap.modelId,
      isCatalogModel: snap.isCatalogModel,
      resolvedEndpointKind: snap.resolvedEndpointKind,
      hasApiKey: snap.hasApiKey,
      allowCustomEndpoint: snap.allowCustomEndpoint,
      allowBillableProbe: snap.allowBillableProbe,
      reasoningEffort: snap.reasoningEffort,
      staticStatus: snap.staticStatus,
      connectionStatus: snap.connectionStatus,
      toolsStatus: snap.toolsStatus,
      reasoningCheck: snap.reasoningCheck,
      validationStale: snap.validationStale,
      confirmPhase: snap.confirmPhase,
      scanMode: snap.scanMode,
      scanProgress: snap.scanProgress,
      catalogFetchCount: this.llmState.catalogFetchCount,
      validationRunCount: this.llmState.validationRunCount,
      lateCatalogResponsesDiscarded: this.llmState.lateCatalogResponsesDiscarded,
      lateValidationResponsesDiscarded: this.llmState.lateValidationResponsesDiscarded,
      lateConfirmResponsesDiscarded: this.llmState.lateConfirmResponsesDiscarded,
      lateStorageResponsesDiscarded: this.llmState.lateStorageResponsesDiscarded,
      mismatchedSessionsClosed: this.llmState.mismatchedSessionsClosed,
      credentialScopeKey: snap.credentialScopeKey,
      credentialSource: snap.credentialSource,
      storagePersistenceMode: snap.storageCapabilities.persistenceMode,
      authoritativeBinding: this.activeAuthoritativeLlmBinding,
    };
  }

  /**
   * Strictly DEV-only test hook for verifying simulated desktop storage modes offline.
   * Compiled out in production builds (`import.meta.env.PROD`) so test mocks never ship.
   */
  public configureDevMockLlmStorage(mode: string): boolean {
    if (!import.meta.env.DEV) return false;
    if (mode === 'browser_default') {
      this.llmStorage = createDefaultLlmConfigStorageAdapter();
    } else if (mode === 'secure') {
      this.llmStorage = createMockSecureDesktopStorageAdapter({
        securePersistenceAvailable: true,
      }).adapter;
    } else if (mode === 'secure_preloaded') {
      this.llmStorage = createMockSecureDesktopStorageAdapter({
        securePersistenceAvailable: true,
        initialPreferences: {
          version: 1,
          lastProviderId: 'openai',
          providers: {
            openai: {
              modelId: 'gpt-5-mini',
              useCustomBaseUrl: false,
              customBaseUrl: null,
              reasoningEffort: 'medium',
            },
          },
        },
        initialPersistentCredentials: {
          'openai::https://api.openai.com/v1': 'phase2-offline-only',
        },
      }).adapter;
    } else if (mode === 'unavailable') {
      this.llmStorage = createMockSecureDesktopStorageAdapter({
        securePersistenceAvailable: false,
      }).adapter;
    } else if (mode === 'save_fail') {
      this.llmStorage = createMockSecureDesktopStorageAdapter({
        securePersistenceAvailable: true,
        failSavePersistent: true,
      }).adapter;
    } else if (mode === 'decrypt_fail') {
      this.llmStorage = createMockSecureDesktopStorageAdapter({
        securePersistenceAvailable: true,
        failDecryptScopes: ['deepseek::https://api.deepseek.com'],
        initialPersistentCredentials: {
          'deepseek::https://api.deepseek.com': 'phase2-offline-only',
        },
      }).adapter;
    } else {
      return false;
    }
    this.llmState.setStorageCapabilities(this.llmStorage.getCapabilities());
    if (this.wallState === 'LLM_STUDIO') {
      void this.inspectCurrentLlmCredentialScope();
    }
    this.publishLlmStudioChange(true);
    return true;
  }

  private publishLlmStudioChange(force = false): void {
    if (!this.onLlmStudioChange) return;
    const snap = this.getLlmStudioState();
    const key = [
      snap.active ? 1 : 0,
      snap.interactive ? 1 : 0,
      snap.scanMode,
      Math.round(snap.scanProgress * 100),
      snap.catalogStatus,
      snap.catalogErrorMessage ?? '',
      snap.providers.length,
      snap.selectedProviderId ?? '',
      snap.modelId,
      snap.useCustomBaseUrl ? 1 : 0,
      snap.customBaseUrl,
      snap.resolvedEndpointKind,
      snap.allowCustomEndpoint ? 1 : 0,
      snap.hasApiKey ? 1 : 0,
      snap.apiKeyLength,
      snap.apiKeyClearSeq,
      snap.securityNotice ?? '',
      snap.credentialScopeKey ?? '',
      snap.storageCapabilities.persistenceMode,
      snap.storageCapabilities.securePersistenceAvailable ? 1 : 0,
      snap.credentialSource,
      snap.credentialLookupBusy ? 1 : 0,
      snap.credentialMutationBusy ? 1 : 0,
      snap.rememberKeyChecked ? 1 : 0,
      snap.editingSavedKey ? 1 : 0,
      snap.hasDraftApiKey ? 1 : 0,
      snap.storageNotice ? `${snap.storageNotice.tone}:${snap.storageNotice.message}` : '',
      snap.storedTempKeyCount,
      snap.storedPersistentKeyCount,
      snap.pendingDataConfirmAction ?? '',
      snap.capabilities.tool_calling ?? 'null',
      snap.capabilities.reasoning_options.join(','),
      snap.capabilitiesSource,
      snap.reasoningEffort ?? '',
      snap.allowBillableProbe ? 1 : 0,
      snap.pendingBillableConfirm ? 1 : 0,
      snap.activeValidationCheck ?? '',
      snap.staticStatus,
      snap.connectionStatus,
      snap.toolsStatus,
      snap.unifiedValidationStatus,
      snap.reasoningCheck,
      snap.validationStale ? 1 : 0,
      snap.validationErrorCode ?? '',
      snap.validationErrorMessage ?? '',
      snap.validationRttMs ?? '',
      snap.confirmPhase,
      snap.confirmErrorMessage ?? '',
      snap.canRunUnifiedValidation ? 1 : 0,
      snap.canConfirm ? 1 : 0,
      snap.selectionSeq,
      snap.resonanceSeq,
      snap.resonanceActive ? 1 : 0,
    ].join('|');
    if (!force && key === this.lastPublishedLlmStudioKey) return;
    this.lastPublishedLlmStudioKey = key;
    this.onLlmStudioChange(snap);
  }

  private abortLlmValidationController(): void {
    if (this.llmValidationController) {
      this.llmValidationController.abort();
      this.llmValidationController = null;
    }
    this.llmState.cancelInFlightValidation();
  }

  private abortLlmStudioRequestsAndReset(clearCredentialsAndBinding: boolean): void {
    if (this.llmCatalogController) {
      this.llmCatalogController.abort();
      this.llmCatalogController = null;
    }
    if (this.llmValidationController) {
      this.llmValidationController.abort();
      this.llmValidationController = null;
    }
    if (this.llmConfirmController) {
      if (this.disposed) {
        this.llmConfirmController.abort();
      }
      this.llmConfirmController = null;
    }
    this.llmScanPlan = null;
    this.llmHandoffPlan = null;
    this.fieldResonance.reset();
    this.evolutionLocalMotionScale = 1.0;
    this.llmState.resetAll(clearCredentialsAndBinding);
    if (clearCredentialsAndBinding) {
      this.activeAuthoritativeLlmBinding = null;
      this.activeLlmLaunchConfig = null;
    }
    this.publishLlmStudioChange(true);
  }

  public enterLlmStudio(): boolean {
    if (
      this.wallState !== 'MODE_PANEL_OPEN' ||
      this.selectedMode !== 'llm' ||
      !this.clusterRuntime
    ) {
      return false;
    }
    return this.startLlmStudioScanEnter();
  }

  private startLlmStudioScanEnter(): boolean {
    if (!this.clusterRuntime) return false;
    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.pointerDown = null;
    this.disturbance.clearPointer();
    this.fieldResonance.reset();
    this.llmHandoffPlan = null;
    this.llmScanPlan = createEvolutionScanPlan('enter', reducedMotion);
    this.llmStudioEnterCount += 1;

    this.setWallState('LLM_SCAN_ENTER', null);
    void this.loadLlmCatalog();
    return true;
  }

  public retryLlmCatalog(): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    void this.loadLlmCatalog();
  }

  private persistCurrentPreferencesFireAndForget(): void {
    const prefs = this.llmState.exportStoredPreferences();
    const generation = this.llmState.credentialOpGeneration;
    void this.llmStorage.savePreferences(prefs).then((result) => {
      if (
        result.status !== 'ok' && !this.disposed && this.wallState === 'LLM_STUDIO' &&
        generation === this.llmState.credentialOpGeneration
      ) {
        this.llmState.setStorageNotice({ tone: 'caution', message: result.messageZh });
        this.publishLlmStudioChange(true);
      }
    });
  }

  private async refreshLlmCredentialCounts(): Promise<void> {
    const counts = await this.llmStorage.getCredentialCounts();
    if (this.disposed) return;
    this.llmState.updateStoredCounts(counts);
    this.publishLlmStudioChange();
  }

  private async stashTypedKeyToSessionBeforeScopeSwitch(): Promise<void> {
    const scope = this.llmState.getActiveCredentialScope();
    const typedKey = this.llmState.getPrivateApiKeyForScope();
    const snapshot = this.getLlmStudioState();
    if (!scope || !typedKey || snapshot.credentialMutationBusy ||
        snapshot.credentialSource === 'persistent_encrypted') return;
    await this.llmStorage.saveSessionCredential(scope, typedKey);
    await this.refreshLlmCredentialCounts();
  }

  private async inspectCurrentLlmCredentialScope(): Promise<void> {
    const started = this.llmState.beginCredentialInspect();
    this.publishLlmStudioChange(true);
    if (!started) {
      void this.refreshLlmCredentialCounts();
      return;
    }
    const result = await this.llmStorage.inspectCredential(started.scope);
    if (this.disposed || !this.isLlmStudioWallState()) {
      this.llmState.lateStorageResponsesDiscarded += 1;
      return;
    }
    this.llmState.applyCredentialInspectResult(started.generation, started.scope.scopeKey, result);
    const counts = await this.llmStorage.getCredentialCounts();
    if (!this.disposed) {
      this.llmState.updateStoredCounts(counts);
    }
    this.publishLlmStudioChange(true);
  }

  private isCurrentLlmCredentialOperation(generation: number, scopeKey: string): boolean {
    return !this.disposed && this.wallState === 'LLM_STUDIO' &&
      generation === this.llmState.credentialOpGeneration &&
      this.llmState.getActiveCredentialScope()?.scopeKey === scopeKey;
  }

  private async ensureLlmCredentialReadyForRequest(): Promise<boolean> {
    const scope = this.llmState.getActiveCredentialScope();
    const snapshot = this.getLlmStudioState();
    if (!scope || snapshot.credentialMutationBusy || snapshot.editingSavedKey) return false;

    let generation = this.llmState.credentialOpGeneration;
    const configurationGeneration = this.llmState.validationGeneration;
    const stillCurrent = () => this.isCurrentLlmCredentialOperation(generation, scope.scopeKey) &&
      configurationGeneration === this.llmState.validationGeneration;
    const typed = this.llmState.getPrivateApiKeyForScope();
    if (typed) {
      if (snapshot.rememberKeyChecked && snapshot.credentialSource !== 'persistent_encrypted') {
        const saving = this.saveCurrentKeyPersistently();
        generation = this.llmState.credentialOpGeneration;
        if (!await saving) return false;
      } else if (snapshot.credentialSource !== 'persistent_encrypted') {
        const saved = await this.llmStorage.saveSessionCredential(scope, typed);
        if (saved.status !== 'ok') {
          if (stillCurrent()) {
            this.llmState.setStorageNotice({ tone: 'error', message: saved.messageZh });
            this.publishLlmStudioChange(true);
          }
          return false;
        }
      }
      return stillCurrent();
    }

    if (!this.llmState.needsCredentialResolve()) return false;
    const resolved = await this.llmStorage.resolveCredential(scope);
    if (!stillCurrent()) {
      this.llmState.lateStorageResponsesDiscarded += 1;
      return false;
    }

    if (resolved.status !== 'found') {
      const message =
        resolved.status === 'decrypt_failed' || resolved.status === 'unavailable'
          ? resolved.messageZh
          : '未找到与当前厂商和端点匹配的密钥，请重新输入。';
      this.llmState.applyClearedCurrentCredential({ tone: 'error', message });
      await this.refreshLlmCredentialCounts();
      this.publishLlmStudioChange(true);
      return false;
    }

    return this.llmState.hydrateResolvedApiKey(generation, scope.scopeKey, resolved.source, resolved.apiKey);
  }

  private async loadLlmCatalog(): Promise<void> {
    if (this.llmCatalogController) {
      this.llmCatalogController.abort();
    }
    const ctrl = new AbortController();
    this.llmCatalogController = ctrl;
    this.llmState.setStorageCapabilities(this.llmStorage.getCapabilities());
    const gen = this.llmState.beginCatalogLoad();
    this.publishLlmStudioChange(true);

    const [res, storedPrefs, counts] = await Promise.all([
      fetchLlmProviderCatalog({ signal: ctrl.signal }),
      this.llmStorage.loadPreferences(),
      this.llmStorage.getCredentialCounts(),
    ]);
    if (this.disposed || this.llmCatalogController !== ctrl || ctrl.signal.aborted) {
      if (gen !== this.llmState.catalogGeneration) {
        this.llmState.lateCatalogResponsesDiscarded += 1;
      }
      return;
    }
    this.llmCatalogController = null;

    if (!this.isLlmStudioWallState()) {
      this.llmState.lateCatalogResponsesDiscarded += 1;
      return;
    }

    this.llmState.setStorageCapabilities(this.llmStorage.getCapabilities());
    this.llmState.updateStoredCounts(counts);

    if (!res.ok) {
      this.llmState.applyCatalogFailure(
        gen,
        formatSafeBackendError(res),
        res.code === 'SCHEMA_MISMATCH'
      );
      this.publishLlmStudioChange(true);
      return;
    }

    this.llmState.loadStoredPreferences(storedPrefs);
    this.llmState.applyCatalogSuccess(gen, res.catalog);
    this.publishLlmStudioChange(true);
    void this.inspectCurrentLlmCredentialScope();
  }

  public selectLlmProvider(providerId: string): boolean {
    if (this.wallState !== 'LLM_STUDIO') return false;
    this.abortLlmValidationController();
    void this.stashTypedKeyToSessionBeforeScopeSwitch();
    const outcome = this.llmState.selectProvider(providerId);
    if (!outcome.changed) {
      this.publishLlmStudioChange();
      return false;
    }
    this.persistCurrentPreferencesFireAndForget();
    if (outcome.triggerResonance) {
      this.fieldResonance.trigger(this.reducedMotionQuery.matches);
    }
    this.publishLlmStudioChange(true);
    void this.inspectCurrentLlmCredentialScope();
    return true;
  }

  public selectLlmCatalogModel(modelId: string): boolean {
    if (this.wallState !== 'LLM_STUDIO') return false;
    this.abortLlmValidationController();
    if (!this.llmState.selectCatalogModel(modelId)) return false;
    this.persistCurrentPreferencesFireAndForget();
    this.fieldResonance.trigger(this.reducedMotionQuery.matches);
    this.publishLlmStudioChange(true);
    return true;
  }

  public setLlmModelId(value: string): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    if (this.llmState.setModelId(value)) {
      this.persistCurrentPreferencesFireAndForget();
      this.publishLlmStudioChange(true);
    }
  }

  public setLlmUseCustomBaseUrl(enabled: boolean): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    void this.stashTypedKeyToSessionBeforeScopeSwitch();
    if (this.llmState.setUseCustomBaseUrl(enabled)) {
      this.persistCurrentPreferencesFireAndForget();
      this.publishLlmStudioChange(true);
      void this.inspectCurrentLlmCredentialScope();
    }
  }

  public setLlmCustomBaseUrl(value: string): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    void this.stashTypedKeyToSessionBeforeScopeSwitch();
    if (this.llmState.setCustomBaseUrl(value)) {
      this.persistCurrentPreferencesFireAndForget();
      this.publishLlmStudioChange(true);
      void this.inspectCurrentLlmCredentialScope();
    }
  }

  public setLlmAllowCustomEndpoint(allowed: boolean): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    if (!allowed) this.abortLlmValidationController();
    if (this.llmState.setAllowCustomEndpoint(allowed)) {
      this.publishLlmStudioChange(true);
    }
  }

  public setLlmApiKey(value: string): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    if (this.llmState.setApiKey(value)) {
      this.publishLlmStudioChange(true);
    }
  }

  public commitLlmApiKeyBlur(): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    const scope = this.llmState.getActiveCredentialScope();
    const key = this.llmState.getPrivateApiKeyForScope();
    if (!scope || !key) return;
    const snap = this.getLlmStudioState();
    if (snap.credentialMutationBusy || snap.credentialSource === 'persistent_encrypted') return;
    if (snap.rememberKeyChecked && snap.storageCapabilities.securePersistenceAvailable) {
      void this.saveCurrentKeyPersistently();
      return;
    }
    void this.llmStorage.saveSessionCredential(scope, key).then(() => this.refreshLlmCredentialCounts());
  }

  private async saveCurrentKeyPersistently(): Promise<boolean> {
    const scope = this.llmState.getActiveCredentialScope();
    if (!scope || this.getLlmStudioState().credentialMutationBusy) return false;
    this.llmState.setCredentialMutationBusy(true);
    const generation = this.llmState.credentialOpGeneration;
    this.publishLlmStudioChange(true);

    let key = this.llmState.getPrivateApiKeyForScope();
    if (!key && this.llmState.needsCredentialResolve()) {
      const resolved = await this.llmStorage.resolveCredential(scope);
      if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return false;
      if (resolved.status === 'found') key = resolved.apiKey;
    }
    if (!key) {
      this.llmState.setCredentialMutationBusy(false);
      this.publishLlmStudioChange(true);
      return false;
    }

    const result = await this.llmStorage.savePersistentCredential(scope, key);
    if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return false;

    if (result.status === 'ok') {
      const simulated = this.llmStorage.getCapabilities().isSimulatedTestAdapter;
      this.llmState.markSavedCredentialSource(generation, scope.scopeKey, 'persistent_encrypted', true, {
        tone: 'ok',
        message: simulated ? '已保存至模拟加密存储（仅测试）。' : '密钥已加密保存于本机。',
      });
    } else {
      const temp = await this.llmStorage.saveSessionCredential(scope, key);
      if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return false;
      this.llmState.markSavedCredentialSource(generation, scope.scopeKey,
        temp.status === 'ok' ? 'session_temp' : 'none', false, { tone: 'caution', message: result.messageZh });
      await this.refreshLlmCredentialCounts();
      return temp.status === 'ok';
    }
    await this.refreshLlmCredentialCounts();
    return true;
  }

  public async setLlmRememberKey(checked: boolean): Promise<void> {
    if (this.wallState !== 'LLM_STUDIO') return;
    const snap = this.getLlmStudioState();
    if (snap.credentialMutationBusy || snap.editingSavedKey) return;
    if (checked && !snap.storageCapabilities.securePersistenceAvailable) {
      this.llmState.setStorageNotice({
        tone: 'caution',
        message:
          snap.storageCapabilities.unavailableReasonZh ??
          '当前环境未启用本机加密存储，密钥仅在本次运行期间记忆。',
      });
      this.publishLlmStudioChange(true);
      return;
    }

    const scope = this.llmState.getActiveCredentialScope();
    if (checked) {
      this.llmState.setRememberKeyPreference(true);
      this.publishLlmStudioChange(true);
      if (scope && (this.llmState.getPrivateApiKeyForScope() || snap.credentialSource === 'session_temp')) {
        await this.saveCurrentKeyPersistently();
      }
      return;
    }


    if (scope && snap.rememberKeyChecked && snap.credentialSource !== 'none') {
      this.llmState.setCredentialMutationBusy(true);
      const generation = this.llmState.credentialOpGeneration;
      this.publishLlmStudioChange(true);

      const result = await this.llmStorage.deletePersistentCredential(scope);
      if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return;
      if (result.status !== 'ok') {
        this.llmState.markSavedCredentialSource(generation, scope.scopeKey, snap.credentialSource, true, {
          tone: 'error', message: result.messageZh,
        });
      } else {
        const inspected = await this.llmStorage.inspectCredential(scope);
        if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return;
        const retained = inspected.status === 'found' && inspected.source === 'session_temp';
        this.llmState.markSavedCredentialSource(generation, scope.scopeKey, retained ? 'session_temp' : 'none', false, {
          tone: 'info',
          message: retained ? '已删除本机加密保存的密钥，当前仅在本次运行期间暂存。'
            : '已删除本机加密记录。该密钥无法继续暂存时，请重新输入。',
        });
      }
      await this.refreshLlmCredentialCounts();
      return;
    }

    if (this.llmState.setRememberKeyPreference(false)) {
      this.publishLlmStudioChange(true);
    }
  }

  public startEditLlmSavedKey(): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    if (this.llmState.startEditingSavedKey()) {
      this.publishLlmStudioChange(true);
    }
  }

  public setLlmDraftApiKey(value: string): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    if (this.llmState.setDraftApiKey(value)) {
      this.publishLlmStudioChange(true);
    }
  }

  public cancelEditLlmSavedKey(): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    if (this.llmState.cancelEditingSavedKey()) {
      this.publishLlmStudioChange(true);
    }
  }

  public async saveEditedLlmKey(): Promise<boolean> {
    if (this.wallState !== 'LLM_STUDIO') return false;
    const scope = this.llmState.getActiveCredentialScope();
    const draft = this.llmState.getPrivateDraftApiKeyForSave();
    if (!scope || !draft || this.getLlmStudioState().credentialMutationBusy) return false;
    const snap = this.getLlmStudioState();
    this.llmState.setCredentialMutationBusy(true);
    const gen = this.llmState.credentialOpGeneration;
    this.publishLlmStudioChange(true);

    const persist = snap.rememberKeyChecked && snap.storageCapabilities.securePersistenceAvailable;
    const result = persist
      ? await this.llmStorage.savePersistentCredential(scope, draft)
      : await this.llmStorage.saveSessionCredential(scope, draft);
    if (!this.isCurrentLlmCredentialOperation(gen, scope.scopeKey)) return false;
    if (result.status !== 'ok') {
      this.llmState.setCredentialMutationBusy(false);
      this.llmState.setStorageNotice({ tone: 'error', message: result.messageZh });
      this.publishLlmStudioChange(true);
      return false;
    }

    const simulated = this.llmStorage.getCapabilities().isSimulatedTestAdapter;
    this.llmState.commitEditedKeySuccess(gen, scope.scopeKey, draft,
      persist ? 'persistent_encrypted' : 'session_temp', {
        tone: 'ok',
        message: persist
          ? (simulated ? '已更新模拟加密存储中的密钥（仅测试）。' : '已更新本机加密保存的密钥。')
          : '已更新当前运行期间的临时密钥。',
      });

    await this.refreshLlmCredentialCounts();
    this.publishLlmStudioChange(true);
    return true;
  }

  public async clearCurrentLlmCredential(): Promise<void> {
    if (this.wallState !== 'LLM_STUDIO' || this.getLlmStudioState().credentialMutationBusy) return;
    this.abortLlmValidationController();
    const scope = this.llmState.getActiveCredentialScope();
    if (!scope) {
      this.llmState.applyClearedCurrentCredential(null);
      this.publishLlmStudioChange(true);
      return;
    }

    this.llmState.setCredentialMutationBusy(true);
    this.publishLlmStudioChange(true);
    const generation = this.llmState.credentialOpGeneration;
    const delRes = await this.llmStorage.deleteCredential(scope);
    if (!this.isCurrentLlmCredentialOperation(generation, scope.scopeKey)) return;

    if (this.activeLlmLaunchConfig?.scope.scopeKey === scope.scopeKey) this.activeLlmLaunchConfig = null;
    this.llmState.applyClearedCurrentCredential(delRes.status === 'ok'
      ? { tone: 'info', message: '已清除当前厂商及端点的本机密钥记录（不会在厂商平台撤销密钥）。' }
      : { tone: 'error', message: delRes.messageZh });
    await this.refreshLlmCredentialCounts();
    this.publishLlmStudioChange(true);
  }

  public requestLlmDataConfirmAction(action: LlmPersonalDataConfirmAction): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    if (this.llmState.openDataConfirmAction(action)) {
      this.publishLlmStudioChange(true);
    }
  }

  public cancelLlmDataConfirmAction(): void {
    if (this.llmState.cancelDataConfirmAction()) {
      this.publishLlmStudioChange(true);
    }
  }

  public async confirmLlmDataAction(): Promise<void> {
    if (this.wallState !== 'LLM_STUDIO' || this.getLlmStudioState().credentialMutationBusy) return;
    const action = this.getLlmStudioState().pendingDataConfirmAction;
    if (!action) return;
    this.llmState.cancelDataConfirmAction();
    this.abortLlmValidationController();

    this.llmState.setCredentialMutationBusy(true);
    this.publishLlmStudioChange(true);

    if (action === 'clear_all_keys') {
      const res = await this.llmStorage.clearAllCredentials();
      if (this.disposed) return;
      this.activeLlmLaunchConfig = null;
      this.llmState.applyClearedCurrentCredential(res.status === 'ok'
        ? { tone: 'info', message: '已清除本机全部已保存与暂存的密钥记录（不会在厂商平台撤销密钥）。' }
        : { tone: 'error', message: res.messageZh });
      await this.refreshLlmCredentialCounts();
      this.publishLlmStudioChange(true);
      return;
    }

    const res = await this.llmStorage.resetPreferences();
    if (this.disposed) return;
    this.llmState.setCredentialMutationBusy(false);
    if (res.status === 'ok') {
      this.llmState.applyPreferencesResetToDefaults();
      this.publishLlmStudioChange(true);
      void this.inspectCurrentLlmCredentialScope();
    } else {
      this.llmState.setStorageNotice({ tone: 'error', message: res.messageZh });
      this.publishLlmStudioChange(true);
    }
  }

  public setLlmReasoningEffort(effort: string | null): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    this.abortLlmValidationController();
    if (this.llmState.setReasoningEffort(effort)) {
      this.persistCurrentPreferencesFireAndForget();
      this.publishLlmStudioChange(true);
    }
  }

  public setLlmAllowBillableProbe(allowed: boolean): void {
    if (this.wallState !== 'LLM_STUDIO') return;
    if (this.llmState.setAllowBillableProbe(allowed)) {
      this.publishLlmStudioChange(true);
    }
  }

  private async executeLlmValidationRequest(
    check: LlmValidationCheck,
    start: { readonly generation: number; readonly request: LlmValidationRequest }
  ): Promise<boolean> {
    if (this.llmValidationController) {
      this.llmValidationController.abort();
    }
    const ctrl = new AbortController();
    this.llmValidationController = ctrl;
    this.publishLlmStudioChange(true);

    const res = await validateLlmConfig(start.request, { signal: ctrl.signal });
    const stillValid =
      !this.disposed &&
      this.wallState === 'LLM_STUDIO' &&
      this.llmValidationController === ctrl &&
      !ctrl.signal.aborted &&
      start.generation === this.llmState.validationGeneration;

    if (!stillValid) {
      if (start.generation !== this.llmState.validationGeneration) {
        this.llmState.lateValidationResponsesDiscarded += 1;
      }
      return false;
    }

    this.llmValidationController = null;

    if (!res.ok) {
      this.llmState.applyValidationFailure(
        start.generation,
        check,
        res.backendCode ?? res.code,
        formatPlayerLlmError(res)
      );
      this.publishLlmStudioChange(true);
      return false;
    }

    this.llmState.applyValidationSuccess(start.generation, check, res.result, res.rttMs);
    this.publishLlmStudioChange(true);
    return true;
  }

  public async validateLlmConfiguration(check: LlmValidationCheck): Promise<boolean> {
    if (this.wallState !== 'LLM_STUDIO') return false;
    if (check !== 'static') {
      const ready = await this.ensureLlmCredentialReadyForRequest();
      if (!ready || this.wallState !== 'LLM_STUDIO') return false;
    }
    const start = this.llmState.beginValidation(check);
    this.llmState.releaseResolvedKey();
    if (!start.ok) return false;
    return this.executeLlmValidationRequest(check, start);
  }

  /**
   * Player-facing unified validation entry (`VALIDATE MODEL · 验证模型`):
   * 1. Runs the backend static check without unlocking a saved credential.
   * 2. Only if static check succeeds, opens the explicit billable probe confirmation prompt
   *    (never auto-consents or fires a paid model call without explicit user confirmation).
   */
  public async requestLlmUnifiedValidation(): Promise<boolean> {
    if (this.wallState !== 'LLM_STUDIO') return false;
    if (!this.llmState.canRequestUnifiedValidation()) return false;
    const staticOk = await this.validateLlmConfiguration('static');
    if (!staticOk || this.disposed || this.wallState !== 'LLM_STUDIO') {
      return false;
    }
    if (this.llmState.openBillableConfirm()) {
      this.publishLlmStudioChange(true);
      return true;
    }
    return false;
  }

  /** Opens explicit billable confirmation from Advanced Diagnostics before running `tools` probe. */
  public requestLlmToolsValidation(): boolean {
    if (this.wallState !== 'LLM_STUDIO') return false;
    if (this.llmState.openBillableConfirm()) {
      this.publishLlmStudioChange(true);
      return true;
    }
    return false;
  }

  public cancelLlmBillableConfirm(): void {
    if (this.llmState.cancelBillableConfirm()) {
      this.publishLlmStudioChange(true);
    }
  }

  /** Executes one confirmed `tools` probe (`allow_billable: true`) strictly after explicit user click. */
  public async confirmLlmBillableValidation(): Promise<boolean> {
    if (this.wallState !== 'LLM_STUDIO') return false;
    const ready = await this.ensureLlmCredentialReadyForRequest();
    if (!ready || this.wallState !== 'LLM_STUDIO') return false;
    const start = this.llmState.confirmAndBeginToolsValidation();
    this.llmState.releaseResolvedKey();
    if (!start.ok) return false;
    return this.executeLlmValidationRequest('tools', start);
  }

  public exitLlmStudio(): boolean {
    if (this.wallState !== 'LLM_STUDIO' || !this.clusterRuntime || this.getLlmStudioState().credentialMutationBusy) {
      return false;
    }
    void this.stashTypedKeyToSessionBeforeScopeSwitch();
    this.persistCurrentPreferencesFireAndForget();

    if (this.llmCatalogController) {
      this.llmCatalogController.abort();
      this.llmCatalogController = null;
    }
    this.abortLlmValidationController();
    if (this.llmConfirmController) {
      if (this.disposed) {
        this.llmConfirmController.abort();
      }
      this.llmConfirmController = null;
    }
    this.llmState.cancelInFlightConfirm();
    this.fieldResonance.reset();

    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.llmHandoffPlan = null;
    this.llmScanPlan = createEvolutionScanPlan('exit', reducedMotion);
    this.llmStudioExitCount += 1;
    this.selectedMode = 'llm';
    this.panelShiftTarget = 1;
    this.panelShiftProgress = 1;

    this.setWallState('LLM_SCAN_EXIT', null);
    return true;
  }

  public async confirmLlmConfiguration(): Promise<boolean> {
    if (this.wallState !== 'LLM_STUDIO' || !this.clusterRuntime) {
      return false;
    }
    this.abortLlmValidationController();
    const ready = await this.ensureLlmCredentialReadyForRequest();
    if (!ready || this.wallState !== 'LLM_STUDIO') return false;
    this.persistCurrentPreferencesFireAndForget();
    const scope = this.llmState.getActiveCredentialScope();
    const start = this.llmState.beginConfirm();
    this.llmState.releaseResolvedKey();
    if (!start.ok || !scope) return false;

    if (this.llmConfirmController) {
      this.llmConfirmController.abort();
    }
    const ctrl = new AbortController();
    this.llmConfirmController = ctrl;
    this.publishLlmStudioChange(true);

    const result = await createRealGameSession('llm', {
      llm: start.config,
      signal: ctrl.signal,
    });

    const stillValid =
      !this.disposed &&
      this.wallState === 'LLM_STUDIO' &&
      this.llmConfirmController === ctrl &&
      start.generation === this.llmState.confirmGeneration;

    if (!stillValid) {
      if (result.ok) {
        void closeRealGameSession(result.session);
      }
      this.llmState.lateConfirmResponsesDiscarded += 1;
      return false;
    }

    this.llmConfirmController = null;

    if (!result.ok) {
      if (result.code === 'TIMEOUT' || result.code === 'NETWORK_UNREACHABLE') {
        this.llmState.completeConfirmFailure(
          start.generation,
          'unknown',
          '建局请求超时或网络中断，服务端结果未知；未自动重发以避免孤儿会话，请核查服务后手动重试。'
        );
      } else {
        this.llmState.completeConfirmFailure(
          start.generation,
          'error',
          `无法开始游戏：${formatPlayerLlmError(result)}`
        );
      }
      this.publishLlmStudioChange(true);
      return false;
    }

    const bindingCheck = verifyCreatedLlmSessionBinding(start.config, result.session);
    if (!bindingCheck.ok) {
      void closeRealGameSession(result.session);
      this.llmState.completeConfirmMismatch(start.generation, bindingCheck.reason);
      this.publishLlmStudioChange(true);
      return false;
    }

    this.llmState.completeConfirmVerified(start.generation);
    if (this.precreatedStandbySession) {
      const oldPre = this.precreatedStandbySession;
      this.precreatedStandbySession = null;
      this.precreatedStandbyRttMs = null;
      void closeRealGameSession(oldPre);
    }
    this.precreatedStandbySession = result.session;
    this.precreatedStandbyRttMs = result.rttMs;
    this.activeAuthoritativeLlmBinding = bindingCheck.binding;
    const { api_key: _requestKey, ...selection } = start.config;
    this.activeLlmLaunchConfig = { selection, scope };
    this.llmState.releaseResolvedKey(true);

    const residualEnv = this.fieldResonance.isActive()
      ? this.fieldResonance.step(0).envelope
      : 0;
    this.fieldResonance.reset();
    const reducedMotion = this.reducedMotionQuery.matches || this.clusterRuntime.reducedMotion;
    this.llmHandoffPlan = createEvolutionHandoffPlan(
      this.computePanelShiftWorldX() * 1.28,
      EVOLUTION_LAB_CONFIG.labShellRadiusScale,
      residualEnv,
      reducedMotion
    );
    this.llmScanPlan = null;
    this.setWallState('LLM_HANDOFF', null);
    this.publishMatchSession(true);
    return true;
  }

  /**
   * Active mid-game Change Model action for LLM & Q-learning sessions:
   * closes the active backend session cleanly (preventing stale response pollution),
   * exits X-RAY & gameplay visuals, and transitions straight into LLM STUDIO or EVOLUTION LAB.
   */
  public changeModelFromGameplay(): boolean {
    const mode = this.confirmedMode;
    if (mode !== 'llm' && mode !== 'q_learning') return false;
    if (
      this.wallState !== 'BOARD_STANDBY' &&
      this.wallState !== 'OPTICAL_FABRICATION' &&
      this.wallState !== 'GAME_READY'
    ) {
      return false;
    }

    const retainedLlmConfig = mode === 'llm' ? this.activeLlmLaunchConfig : null;
    this.abortAndResetMatchSession(false);
    this.boardPlan = null;
    this.boardVisuals.resetAndHide();
    this.cornerTelemetry.resetAndHide();
    this.peripheralPoseController.resetToRest();
    this.gameplayLayoutDebug.setMode('off');

    const reducedMotion = this.reducedMotionQuery.matches;
    const perturbations = this.clusterLayout.slots.map(() => ({
      offsetPos: new THREE.Vector3(0, 0, 0),
      offsetQuat: new THREE.Quaternion(),
      linearVel: new THREE.Vector3(0, 0, 0),
      angularVel: new THREE.Vector3(0, 0, 0),
    }));
    this.clusterRuntime = {
      layout: this.clusterLayout,
      formTracks: [],
      formTotalDuration: 0,
      reducedMotion,
      startCameraPullback: this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0,
      startWallRotX: 0,
      startWallRotY: 0,
      startCamX: 0,
      startCamY: 0,
      perturbations,
      formElapsed: 0,
      orbitAngle: this.clusterRuntime?.orbitAngle ?? 0,
      microTime: this.clusterRuntime?.microTime ?? 0,
    };
    this.currentCameraPullback =
      this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    this.selectedMode = mode;
    this.panelShiftTarget = 1;
    this.panelShiftProgress = 1;

    if (mode === 'llm') {
      if (retainedLlmConfig) {
        this.llmState.hydrateFromLaunchConfig(retainedLlmConfig.selection);
      }
      return this.startLlmStudioScanEnter();
    }

    // Q-learning: re-enter Evolution Lab smoothly
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.pointerDown = null;
    this.disturbance.clearPointer();
    this.fieldResonance.reset();
    this.evolutionHandoffPlan = null;
    this.evolutionScanPlan = createEvolutionScanPlan('enter', reducedMotion);
    this.evolutionEnterCount += 1;
    this.setWallState('EVOLUTION_SCAN_ENTER', null);
    void this.loadEvolutionCatalog();
    return true;
  }

  /**
   * Shared Phase 2 Centrifugal Release + Spiral Descent entrypoint reused by BOTH
   * F1.5.5 `confirmSelectedMode()` AND P2.7 `01 PLAY AGAIN` (Origin Continuity REV.01).
   */
  private startPhase2TransitionForMode(
    mode: FormalGameMode,
    preservePrecreatedStandby = false
  ): boolean {
    this.confirmedMode = mode;
    this.hoveredModeEntryId = null;
    this.pointerDown = null;
    this.disturbance.reset(this.clusterRuntime);

    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    const liveScales = this.entities.map((e) => e.pivot.scale.x);
    const reducedMotion = this.reducedMotionQuery.matches;
    const aspect =
      this.canvasCssHeight > 0
        ? this.canvasCssWidth / this.canvasCssHeight
        : this.camera.aspect || 1.6;

    this.abortAndResetMatchSession(preservePrecreatedStandby);
    this.environmentFoundation.extinguishForGameplay(reducedMotion);
    this.boardPlan = null;
    this.boardVisuals.resetAndHide();
    this.cornerTelemetry.resetAndHide();
    this.peripheralPoseController.resetToRest();
    this.gameplayLayoutDebug.setMode('off');
    this.phase2CamFinishElapsedSec = 0;
    this.phase2CamFinishDurationSec = 0;
    this.taskAConfirmWallMs = performance.now();
    this.taskAHandoffWallMs = null;
    this.taskAFirstDropWallMs = null;
    this.taskAStandbyWallMs = null;
    const gameplayCamera = computeGameplayCameraFraming(aspect);
    this.phase2Plan = buildPhase2TransitionPlan(
      mode,
      this.phase2PerimeterSlots,
      livePositions,
      liveQuaternions,
      liveScales,
      this.camera.position,
      this.currentLookAt,
      aspect,
      reducedMotion,
      this.differentialLandingProfiles,
      gameplayCamera
    );

    this.setWallState('PHASE2_TRANSITIONING', null);
    return true;
  }

  // === Phase 2.1 Board Construction & Differential Landing Control / Verification API ===

  /**
   * Controls whether `PHASE2_HANDOFF` automatically begins Phase 2.1 Board Construction.
   * Defaults to true for continuous end-to-end UX; automated F1.5/P2.1 QA tests can pause
   * at `PHASE2_HANDOFF` by setting `false` and then calling `startBoardConstruction()` explicitly.
   */
  public setAutoStartBoardConstruction(enabled: boolean): void {
    this.autoStartBoardConstruction = enabled;
  }

  public getAutoStartBoardConstruction(): boolean {
    return this.autoStartBoardConstruction;
  }

  /**
   * Starts Phase 2.1 Board Construction seamlessly from the live `PHASE2_HANDOFF` pose
   * of all 28 original blueprint pieces (0.0000 u continuity, zero entity recreation).
   */
  public startBoardConstruction(): boolean {
    if (this.wallState !== 'PHASE2_HANDOFF') return false;

    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    const reducedMotion = this.reducedMotionQuery.matches;

    this.boardPlan = buildBoardConstructionPlan(
      this.differentialLandingProfiles,
      this.opposingPairs,
      livePositions,
      liveQuaternions,
      reducedMotion
    );
    this.taskAHandoffWallMs = performance.now();
    this.taskAFirstDropWallMs = null;
    this.taskAStandbyWallMs = null;
    this.boardVisuals.resetAndHide();
    this.boardVisuals.update(this.boardPlan, false);
    this.setWallState('BOARD_CONSTRUCTING', null);
    return true;
  }

  public getBoardConstructionConfig(): typeof BOARD_CONSTRUCTION_CONFIG {
    return BOARD_CONSTRUCTION_CONFIG;
  }

  public getBoardConstructionDiagnostics(): BoardConstructionDiagnostics {
    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    return buildBoardConstructionDiagnostics(
      this.boardPlan,
      this.differentialLandingProfiles,
      this.boardVisuals,
      livePositions,
      liveQuaternions,
      this.wallState === 'BOARD_CONSTRUCTING',
      this.wallState === 'BOARD_STANDBY'
    );
  }

  public verifyBoardCoordinates(): BoardCoordinateVerification {
    return verifyBoardCoordinateMapping();
  }

  public logicalToWorldCellCenter(row: number, col: number): readonly [number, number, number] {
    const v = boardLogicalToWorldCellCenter(row, col, this.scratchVec3);
    return [v.x, v.y, v.z];
  }

  public worldToLogicalCell(x: number, z: number): LogicalBoardCoord | null {
    return boardWorldToLogicalCell(x, z);
  }

  // === Phase 2.1 Rev.1 Task A (Dual-Pose Orientation) & Task B (Gameplay Spatial Layout) Verification API ===

  public getPeripheralOrientationConfig(): typeof PERIPHERAL_ORIENTATION_CONFIG {
    return PERIPHERAL_ORIENTATION_CONFIG;
  }

  public getPeripheralPoseDiagnostics(): PeripheralPoseDiagnostics {
    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    return this.peripheralPoseController.buildDiagnostics(
      livePositions,
      liveQuaternions,
      this.clusterLayout.slots
    );
  }

  public startOrientationCalibrationDiagnostic(options?: CalibrationDiagnosticOptions) {
    if (this.wallState !== 'BOARD_STANDBY') return null;
    return this.peripheralPoseController.startCalibrationDiagnosticCycle(
      options,
      this.reducedMotionQuery.matches
    );
  }

  public calibratePrimaryPeripheralPieces(pieceIds: readonly string[], durationMs?: number): number {
    if (this.wallState !== 'BOARD_STANDBY') return 0;
    return this.peripheralPoseController.calibratePrimaryPieces(
      pieceIds,
      durationMs,
      this.reducedMotionQuery.matches
    );
  }

  public recoverPeripheralPiecesToRest(pieceIds?: readonly string[], durationMs?: number): number {
    if (this.wallState !== 'BOARD_STANDBY') return 0;
    return this.peripheralPoseController.recoverPiecesToRest(
      pieceIds,
      durationMs,
      this.reducedMotionQuery.matches
    );
  }

  public triggerAuxiliaryPeripheralFeedback(
    pieceIds: readonly string[],
    intensity = 0.7
  ): number {
    if (this.wallState !== 'BOARD_STANDBY') return 0;
    return this.peripheralPoseController.triggerAuxiliaryFeedback(
      pieceIds,
      intensity,
      this.reducedMotionQuery.matches
    );
  }

  public interruptOrientationDiagnostic(durationMs?: number): void {
    this.peripheralPoseController.interruptDiagnosticAndRecover(
      durationMs,
      this.reducedMotionQuery.matches
    );
  }

  public resetPeripheralOrientationsToRest(): void {
    this.peripheralPoseController.resetToRest();
  }

  public getGameplayLayoutConfig(): typeof GAMEPLAY_LAYOUT_CONFIG {
    return GAMEPLAY_LAYOUT_CONFIG;
  }

  /**
   * STRICTLY DEBUG-ONLY toggle for verifying Task B 3-slot 4×4 candidate boxes, irregular samples,
   * elliptical downward light footprints, and 4-corner telemetry reservations. Defaults to `'off'`.
   */
  public setGameplayLayoutDebugMode(mode: GameplayLayoutDebugMode): void {
    this.gameplayLayoutDebug.setMode(mode);
  }

  public getGameplayLayoutDebugMode(): GameplayLayoutDebugMode {
    return this.gameplayLayoutDebug.getMode();
  }

  public auditGameplaySpatialLayout(): GameplaySpatialLayoutAudit {
    const width = this.canvasCssWidth || this.canvas.clientWidth || 1440;
    const height = this.canvasCssHeight || this.canvas.clientHeight || 900;
    const livePositions = this.entities.map((e) => e.pivot.position);
    const liveQuaternions = this.entities.map((e) => e.pivot.quaternion);
    return auditGameplaySpatialLayout(
      this.camera,
      this.currentLookAt,
      width,
      height,
      this.renderer.getPixelRatio(),
      this.clusterLayout.slots,
      livePositions,
      liveQuaternions,
      this.phase2PerimeterSlots,
      this.gameplayLayoutDebug
    );
  }

  // === Phase 2.2 Embedded Corner Telemetry (Optical V1.1 + Magnetic Gyroscope V1.0) & Global HUD API ===

  public getCornerTelemetryConfig(): typeof CORNER_TELEMETRY_CONFIG {
    return CORNER_TELEMETRY_CONFIG;
  }

  public getGameplayTelemetrySnapshot(): GameplayTelemetrySnapshot {
    return this.cornerTelemetry.getSnapshot();
  }

  public getCornerTelemetryDiagnostics(): CornerTelemetryDiagnostics {
    return this.cornerTelemetry.getDiagnostics();
  }

  /** Authoritative event ingestion entrypoint for real gameplay / backend state transitions. */
  public dispatchGameplayTelemetryEvent(event: GameplayTelemetryEvent): void {
    this.cornerTelemetry.dispatchEvent(event, false);
  }

  /**
   * STRICTLY DEBUG-ONLY telemetry simulation injector for engineering & visual acceptance testing.
   * Always flags the snapshot & HUD with `isSimulatedDebug: true` (`SIM`) until cleared.
   */
  public dispatchTelemetryDebugEvent(event: GameplayTelemetryEvent): void {
    this.cornerTelemetry.dispatchEvent(event, true);
  }

  /** Clears any DEBUG simulation and restores authentic real `BOARD_STANDBY` telemetry (zero fake data). */
  public clearTelemetryDebugSimulation(): void {
    this.cornerTelemetry.dispatchEvent(
      { type: 'RESET_REAL_STANDBY', mode: this.confirmedMode },
      false
    );
  }

  /** Reserved Resonance Boot wakeup hook (for Phase 2.3 match initialization sequence). */
  public triggerResonanceBootWakeup(durationMs?: number): void {
    this.cornerTelemetry.dispatchEvent({ type: 'RESONANCE_BOOT_WAKEUP', durationMs }, false);
  }

  // === Phase 2.3 Resonance Boot (Task B), Optical Fabrication (Task C) & Real Backend Session (Task D) ===

  private static readonly DEFAULT_SIMULATED_PIECES: readonly BackendPieceShape[] = Object.freeze([
    // Slot 0: 4×3 6-cell asymmetric L-piece (exercises full 4-row max span inside 4×4 slot)
    Object.freeze([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
      [3, 2],
    ] as const),
    // Slot 1: 3×4 6-cell wide L-piece (exercises full 4-col max span inside 4×4 slot)
    Object.freeze([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 3],
      [2, 3],
    ] as const),
    // Slot 2: 2×3 5-cell P-pentomino
    Object.freeze([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 1],
      [1, 2],
    ] as const),
  ]);

  private publishMatchSession(force = false): void {
    if (!this.onMatchSessionChange) return;
    const snap = this.getMatchSessionStatus();
    const key = [
      snap.phase,
      snap.mode ?? '',
      snap.model?.model_id ?? '',
      snap.llm?.provider_id ?? '',
      snap.llm?.model_id ?? '',
      snap.llm?.endpoint_kind ?? '',
      snap.llm?.reasoning_effort ?? '',
      snap.gameId ?? '',
      snap.isSimulated ? 1 : 0,
      snap.errorCode ?? '',
      snap.errorMessage ?? '',
      snap.apiRttMs ?? '',
      snap.availablePiecesCount,
      snap.batchCount,
      snap.initializeFeedback,
      snap.moveStatus,
      snap.moveMessage ?? '',
      snap.ai?.runState,
      snap.ai?.changingControl,
      snap.ai?.singleStep,
      snap.ai?.checking,
      snap.ai?.error,
      snap.ai?.decision?.decision_id,
      snap.ai?.decision?.status,
      snap.ai?.speed,
    ].join('|');
    if (!force && key === this.lastPublishedMatchSessionKey) return;
    this.lastPublishedMatchSessionKey = key;
    this.onMatchSessionChange(snap);
    this.publishXRayChange();
  }

  private closeMatch(): ReturnType<typeof closeRealGameSession> | undefined {
    this.matchGeneration += 1;
    this.ai?.dispose();
    this.ai = null;
    this.aiSpeed = 1;
    this.aiVisualVersion = null;
    this.aiPeripheralIndex = -1;
    const closing = this.activeBackendSession ?? this.pendingBackendSession ?? this.unconfirmedClose;
    if (!closing) return;
    this.unconfirmedClose = closing;
    return closeRealGameSession(closing).then((result) => {
      if ((result.ok || result.httpStatus === 404) && this.unconfirmedClose === closing) {
        this.unconfirmedClose = null;
      }
      return result;
    });
  }

  private abortAndResetMatchSession(
    preservePrecreatedStandby = false,
    preserveAuthoritativeModel: QModelIdentity | null = null,
    preserveAuthoritativeLlm: LlmBinding | null = null
  ): ReturnType<typeof closeRealGameSession> | undefined {
    const closing = this.closeMatch();
    this.teardownXRayForHigherPriorityTransition();
    this.cancelClearanceAndLab(true);
    this.resetTerminalStateForMatchAbort();
    if (!preservePrecreatedStandby && this.precreatedStandbySession) {
      const staleStandby = this.precreatedStandbySession;
      this.precreatedStandbySession = null;
      this.precreatedStandbyRttMs = null;
      void closeRealGameSession(staleStandby);
    }
    if (preservePrecreatedStandby) {
      this.activeAuthoritativeModel =
        this.precreatedStandbySession?.model ?? this.activeAuthoritativeModel;
      this.activeAuthoritativeLlmBinding =
        this.precreatedStandbySession?.llm ?? this.activeAuthoritativeLlmBinding;
    } else {
      this.activeAuthoritativeModel = preserveAuthoritativeModel;
      this.activeAuthoritativeLlmBinding = preserveAuthoritativeLlm;
    }
    if (this.matchAbortController) {
      this.matchAbortController.abort();
      this.matchAbortController = null;
    }
    this.moveController?.abort();
    this.moveController = null;
    this.moveRecovery = null;
    this.moveStatus = 'idle';
    this.moveMessage = null;
    this.humanStepCount = 0;
    const captured = this.humanPlacement.pointerId;
    this.humanPlacement.reset();
    if (captured !== null && this.canvas.hasPointerCapture(captured)) {
      this.canvas.releasePointerCapture(captured);
    }
    this.matchInitInFlight = false;
    this.activeBackendSession = null;
    this.pendingBackendSession = null;
    this.pendingBootIsSimulated = false;
    this.pendingSimulatedPieces = null;
    this.pendingSimulatedMaterials = undefined;
    this.matchSessionPhase = 'idle';
    this.matchSessionErrorCode = null;
    this.matchSessionErrorMessage = null;
    this.matchSessionApiRttMs = null;
    this.matchSessionIsSimulated = false;
    this.resonanceBoot.resetAndHide();
    this.opticalFabrication.clearPieces();
    this.publishMatchSession(true);
    return closing;
  }

  private isClearBlockingInput(): boolean {
    return this.clearBoardLocked || this.clearLabActive;
  }

  private getDraggableSession(): BackendCreateGameResponse | null {
    const session = this.activeBackendSession;
    return this.wallState === 'GAME_READY' && !this.inspectionPaused && !this.matchSessionIsSimulated &&
      !this.isClearBlockingInput() &&
      !this.terminalLifecycle.isTerminalLocked() &&
      session?.mode === 'human' && !session.state.game_over &&
      this.moveStatus === 'idle' && !this.humanPlacement.busy ? session : null;
  }

  private updateHumanCursor(): void {
    const session = this.getDraggableSession();
    this.canvas.style.cursor = this.humanPlacement.pointerId !== null
      ? 'grabbing'
      : session && this.pointerInside && this.humanPlacement.pick(
        this.pointerNdc, this.camera, this.pickables, session.state
      ) ? 'grab' : 'default';
  }

  private tryHumanPickup(e: PointerEvent): void {
    if (e.target !== this.canvas || e.button !== 0 || e.pointerType !== 'mouse' ||
        !e.isPrimary || !this.finePointerQuery.matches) return;
    const session = this.getDraggableSession();
    const pointer = this.updatePointerFromClient(e.clientX, e.clientY);
    if (!session || !pointer?.insideCanvas || !this.humanPlacement.pick(
      this.pointerNdc, this.camera, this.pickables, session.state, e.pointerId
    )) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointerInside = true;
    this.setMoveStatus('idle', null);
    this.cornerTelemetry.dispatchEvent({ type: 'HUMAN_PICKUP', active: true }, false);
    this.updateHumanDrag(true);
    this.updateHumanCursor();
  }

  private updateHumanDrag(insideCanvas: boolean, updatePreview = true): void {
    const state = this.activeBackendSession?.state;
    if (state) {
      this.humanPlacement.point(
        this.pointerNdc, this.camera, state.board, insideCanvas, this.reducedMotionQuery.matches, updatePreview
      );
    }
  }

  private releaseHumanDrag(pointerId: number, cancelled = false): void {
    const reject = !cancelled && this.humanPlacement.hasInvalidPreview();
    const move = this.humanPlacement.release();
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    this.cornerTelemetry.dispatchEvent({ type: 'HUMAN_PICKUP', active: false }, false);
    const material = this.humanPlacement.getPendingMaterial();
    const session = this.activeBackendSession;
    if (!cancelled && move && material && session?.mode === 'human' && this.moveStatus === 'idle') {
      void this.submitHumanMove(session, move, material);
    } else {
      this.humanPlacement.returnToSlot(this.reducedMotionQuery.matches, reject, () => this.updateHumanCursor());
    }
    this.updateHumanCursor();
  }

  private setMoveStatus(status: MatchSessionStatusSnapshot['moveStatus'], message: string | null): void {
    this.moveStatus = status;
    this.moveMessage = message;
    this.publishMatchSession();
  }

  private async submitHumanMove(
    session: BackendCreateGameResponse, move: BackendMove, material: GameplayMaterialId
  ): Promise<void> {
    const controller = new AbortController();
    this.moveController = controller;
    this.setMoveStatus('submitting', null);
    const response = await submitRealHumanMove(session.game_id, move, { signal: controller.signal });
    if (this.moveController !== controller || this.disposed) return;
    this.moveController = null;

    if (!response.ok) {
      const definitelyRejected = response.code === 'HTTP_ERROR' &&
        [400, 404, 409, 422].includes(response.httpStatus ?? 0);
      this.moveRecovery = { session, move, material, mayHaveCommitted: !definitelyRejected };
      const message = response.detail ? `${response.message} · ${response.detail}` : response.message;
      await this.checkMoveState(message);
      return;
    }

    const { result } = response;
    if (result.success) {
      this.humanPlacement.snap(move, this.reducedMotionQuery.matches, () => {
        this.applyHumanSnapshot(
          { ...session, state: result.state, status: result.state.game_over ? 'finished' : 'running' },
          { move, material, rows: result.cleared_rows, cols: result.cleared_cols, refreshed: result.batch_refreshed,
            scoreDelta: result.score_gained }
        );
        this.setMoveStatus('idle', null);
        this.updateHumanCursor();
      });
    } else {
      // A rejected StepResult includes a definitive authoritative snapshot.
      this.humanPlacement.returnToSlot(this.reducedMotionQuery.matches, true, () => {
        this.applyHumanSnapshot({
          ...session, state: result.state, status: result.state.game_over ? 'finished' : session.status,
        });
        this.setMoveStatus('idle', result.error?.message ?? '后端拒绝了该动作');
        this.updateHumanCursor();
      });
    }
  }

  public retryMoveState(): void {
    if (this.moveStatus === 'unsynced' && this.moveRecovery) void this.checkMoveState();
  }

  private async checkMoveState(reason = '落子结果待确认'): Promise<void> {
    const recovery = this.moveRecovery;
    if (!recovery || this.moveController) return;
    const controller = new AbortController();
    this.moveController = controller;
    this.setMoveStatus('checking', reason);
    const response = await getRealGameSession(recovery.session.game_id, 'human', { signal: controller.signal });
    if (this.moveController !== controller || this.disposed) return;
    this.moveController = null;

    const observed = response.ok && recovery.mayHaveCommitted
      ? inspectRecoveredMove(recovery.session.state, response.session.state, recovery.move) : null;
    const reconciled = response.ok && (observed || !recovery.mayHaveCommitted);
    const settle = () => {
      if (response.ok) {
        if (observed && (observed.rows.length > 0 || observed.cols.length > 0)) {
          // Honest P2.5 §18 degradation: move committed during disconnect and piece was already returned,
          // so sync authoritative final board directly without faking a detached clear replay.
          this.clearRecoveryStatus = 'clear_animation_skipped_on_recovery';
          this.applyHumanSnapshot(response.session, {
            move: recovery.move,
            material: recovery.material,
            ...observed,
            skipClearAnimation: true,
          });
        } else if (observed) {
          this.clearRecoveryStatus = 'none';
          this.applyHumanSnapshot(response.session, {
            move: recovery.move,
            material: recovery.material,
            ...observed,
          });
        } else {
          this.clearRecoveryStatus = 'degraded_snapshot_sync';
          this.applyHumanSnapshot(response.session, undefined);
        }
      }
      if (reconciled) {
        this.moveRecovery = null;
        this.setMoveStatus('idle', observed ? '已核对后端状态，落子已生效' : reason);
      } else {
        const message = response.ok ? '快照无法确认此次落子。可再次核对或重开对局。' :
          (response.httpStatus === 404 ? '对局已失效，请重开对局。' : '无法同步对局。可再次核对或重开对局。');
        this.setMoveStatus('unsynced', message);
      }
      this.updateHumanCursor();
    };

    // Without an accepted StepResult, restore the held mesh and rebuild from
    // the snapshot, even if the read proves the write reached the backend.
    if (this.humanPlacement.getPendingMaterial()) {
      this.humanPlacement.returnToSlot(this.reducedMotionQuery.matches, !recovery.mayHaveCommitted, settle);
    } else {
      settle();
    }
  }

  private applyHumanSnapshot(
    session: BackendCreateGameResponse,
    accepted?: AcceptedPlacement,
  ): void {
    const previous = this.activeBackendSession?.state;
    this.activeBackendSession = session;
    this.applyPlacementSnapshot(session, previous, accepted);
  }

  private applyPlacementSnapshot(
    session: BackendCreateGameResponse,
    previous: BackendGameStateSnapshot | undefined,
    accepted?: AcceptedPlacement,
  ): void {
    const { state } = session;
    const human = session.mode === 'human';
    const stepCount = accepted && human ? ++this.humanStepCount : session.successful_steps;
    const placed = accepted && previous?.available_pieces[accepted.move.piece_index];
    const hasClears = Boolean(
      accepted &&
        !accepted.skipClearAnimation &&
        (accepted.rows.length > 0 || accepted.cols.length > 0)
    );

    const remaining = state.available_pieces.filter((piece) => piece !== null).length;
    const occupiedCells = countOccupiedBoardCells(state.board);
    const hasAnyCandidate = state.available_pieces.some((shape) => shape !== null);
    const needsBatch =
      hasAnyCandidate &&
      (Boolean(accepted?.refreshed) ||
        state.available_pieces.some(
          (shape, index) => shape !== null && !samePiece(shape, previous?.available_pieces[index] ?? null)
        ));

    if (hasClears && accepted && previous && placed) {
      // P2.5.1 — Build exact pre-clear visual snapshot so cleared cells complete resonance & destruction
      // instead of vanishing instantly when backend state.board already zeroed them!
      const preClearBoard = previous.board.map((row) => [...row]);
      for (const [r, c] of placed) {
        const rr = accepted.move.anchor_row + r;
        const cc = accepted.move.anchor_col + c;
        if (rr >= 0 && rr < BOARD_SIZE && cc >= 0 && cc < BOARD_SIZE) {
          preClearBoard[rr][cc] = 1;
        }
      }
      const preClearMaterials = this.humanPlacement.syncPreClearSnapshot(preClearBoard, {
        move: accepted.move,
        piece: placed,
        material: accepted.material,
      });
      const preClearOcc = countOccupiedBoardCells(preClearBoard);

      this.opticalFabrication.consumeSlot(accepted.move.piece_index);
      // Update STEP & pre-clear occupancy immediately; progressive score & occupancy retreat sync with clear!
      this.cornerTelemetry.dispatchEvent(
        {
          type: 'ACTION_ACCEPTED',
          stepCount,
          score: previous.score,
          scoreDelta: 0,
          linesCleared: accepted.rows.length + accepted.cols.length,
          occupiedCells: human ? preClearOcc : occupiedCells,
          humanRemainingCandidates: remaining,
          humanFabricationVisualZero: needsBatch,
        },
        false
      );
      if (human) this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'CLEARING' }, false);

      if (!human && this.xrayController.isInXRayOrEntering()) {
        this.startXRayBreathingClearance({
          clearedRows: accepted.rows,
          clearedCols: accepted.cols,
          authoritativeBoard: state.board,
          scoreGained: accepted.scoreDelta ?? Math.max(0, state.score - previous.score),
          totalScoreAfter: state.score,
          onSafeRelease: () => {
            if (this.terminalLifecycle.isDraining()) {
              this.terminalLifecycle.markEarlyRelease();
            }
            this.markAiVisualReady();
          },
          onComplete: () => {
            if (this.activeBackendSession?.state_version !== session.state_version) return;
            this.cornerTelemetry.dispatchEvent(
              {
                type: 'OCCUPANCY_SYNC',
                occupiedCells,
                score: state.score,
                isClearRetreat: false,
              },
              false
            );
          },
        });
      } else {
        this.startResonanceClearance({
          clearedRows: accepted.rows,
          clearedCols: accepted.cols,
          preClearMaterials,
          authoritativeBoard: state.board,
          scoreGained: accepted.scoreDelta ?? Math.max(0, state.score - previous.score),
          totalScoreBefore: previous.score,
          totalScoreAfter: state.score,
          sourceMode: session.mode,
          isSimulated: false,
          onSafeRelease: () => {
            if (this.terminalLifecycle.isDraining()) {
              // P2.7: Record Early Release timestamp for audit; NEVER unlocks terminal ascension!
              this.terminalLifecycle.markEarlyRelease();
            }
            if (!human) {
              this.markAiVisualReady();
              return;
            }
            this.cornerTelemetry.dispatchEvent(
              {
                type: 'OCCUPANCY_SYNC',
                occupiedCells,
                score: state.score,
                isClearRetreat: true,
              },
              false
            );
            if (state.game_over) {
              this.publishHumanGameState();
            }
          },
          onComplete: () => {
            if (!human && this.activeBackendSession?.state_version !== session.state_version) return;
            this.cornerTelemetry.dispatchEvent(
              {
                type: 'OCCUPANCY_SYNC',
                occupiedCells,
                score: state.score,
                isClearRetreat: false,
              },
              false
            );
            this.publishHumanGameState();
          },
        });
      }

      // P2.5.5 — Parallel 1000ms Optical Fabrication runs concurrently with resonance clearance!
      if (needsBatch) {
        this.startCandidateFabrication(state.available_pieces, {
          batchKey: `${session.game_id}:batch:${this.opticalFabrication.getDiagnostics().batchCount + 1}`,
          isSimulated: false,
        });
      } else {
        state.available_pieces.forEach((piece, index) => {
          if (!piece) this.opticalFabrication.consumeSlot(index);
        });
      }
      if (state.game_over && session.run_state !== 'failed' && !this.matchSessionIsSimulated) {
        this.registerAuthoritativeTerminalCommit(session, true, stepCount);
      }
      this.publishMatchSession();
      return;
    }

    // Non-clearing legal move / recovery / rejection: 100% preserved P2.4 fast path (zero extra wait!)
    this.humanPlacement.syncBoard(
      state.board,
      accepted && placed ? { move: accepted.move, piece: placed, material: accepted.material } : undefined
    );

    if (accepted) {
      this.opticalFabrication.consumeSlot(accepted.move.piece_index);
      this.cornerTelemetry.dispatchEvent(
        {
          type: 'ACTION_ACCEPTED',
          stepCount,
          score: state.score,
          scoreDelta: accepted.scoreDelta,
          linesCleared: accepted.rows.length + accepted.cols.length,
          occupiedCells,
          humanRemainingCandidates: remaining,
          humanFabricationVisualZero: needsBatch,
        },
        false
      );
    } else {
      this.cornerTelemetry.dispatchEvent({ type: 'OCCUPANCY_SYNC', occupiedCells, score: state.score }, false);
      this.cornerTelemetry.dispatchEvent(
        {
          type: 'HUMAN_CANDIDATES',
          remaining,
          fabricationVisualZero: needsBatch,
        },
        false
      );
    }
    this.publishHumanGameState();
    if (needsBatch) {
      this.startCandidateFabrication(state.available_pieces, {
        batchKey: `${session.game_id}:batch:${this.opticalFabrication.getDiagnostics().batchCount + 1}`,
        isSimulated: false,
      });
    } else {
      state.available_pieces.forEach((piece, index) => {
        if (!piece) this.opticalFabrication.consumeSlot(index);
      });
    }
    if (state.game_over && session.run_state !== 'failed' && !this.matchSessionIsSimulated) {
      this.registerAuthoritativeTerminalCommit(session, false, stepCount);
    }
    this.publishMatchSession();
  }

  private startAiSession(session: BackendCreateGameResponse): void {
    if (session.mode === 'human') return;
    const ai = new AiOrchestrator(session, {
      mayExecute: (decision) => {
        const slot = decision.selected_action?.piece_index;
        return slot !== undefined && !document.hidden && !this.inspectionPaused &&
          !this.terminalLifecycle.isTerminalLocked() &&
          this.wallState === 'GAME_READY' && !this.isClearBlockingInput() &&
          this.opticalFabrication.readyCandidate(slot) !== null;
      },
      onChange: (game, controls) => {
        if (this.ai !== ai) return;
        this.activeBackendSession = game;
        this.cornerTelemetry.dispatchEvent({
          type: 'AI_SESSION', runState: game.run_state, steps: game.successful_steps,
          occupiedCells: countOccupiedBoardCells(game.state.board),
          decision: controls.decision,
        }, false);
        if (
          game.state.game_over &&
          game.run_state === 'finished' &&
          !this.matchSessionIsSimulated &&
          !this.terminalLifecycle.isTerminalLocked() &&
          !this.humanPlacement.isMotionOrDragBusy()
        ) {
          this.registerAuthoritativeTerminalCommit(game, this.clearAnimating, game.successful_steps);
        }
        this.publishMatchSession();
      },
      onCommit: (receipt, previous) => {
        if (this.ai === ai) this.playAiCommit(ai, receipt, previous);
      },
    });
    this.ai = ai;
    ai.wake();
  }

  private playAiCommit(
    ai: AiOrchestrator, receipt: BackendCommit, previous: BackendCreateGameResponse,
  ): void {
    const { action, result } = receipt;
    const candidate = this.opticalFabrication.readyCandidate(action.piece_index);
    if (!candidate || !samePiece(candidate.shape, previous.state.available_pieces[action.piece_index])) {
      ai.stopOnVisualError();
      return;
    }
    const target = boardLogicalToWorldCellCenter(
      action.anchor_row + (candidate.bboxRows - 1) / 2, action.anchor_col + (candidate.bboxCols - 1) / 2,
    );
    // Convert prototype pixels at 900px height to the current projection, with a board-relative limit.
    const low = this.projectGameplayPoint(target.x, target.y, target.z);
    const high = this.projectGameplayPoint(target.x, target.y + 1, target.z);
    const projectedUnit = Math.max(1, Math.hypot(low[0] - high[0], low[1] - high[1]));
    const pixels = IMPULSE_TRANSFER.prototypeLift * this.canvasCssHeight / 900;
    const lift = THREE.MathUtils.clamp(pixels / projectedUnit, BOARD_CELL_SIZE * 0.32, BOARD_CELL_SIZE * 0.7);
    let bestDistance = Infinity;
    this.aiPeripheralIndex = -1;
    for (let i = 0; i < this.differentialLandingProfiles.length; i++) {
      const position = this.differentialLandingProfiles[i].finalPos;
      if (position.x >= -BOARD_HALF_SPAN || this.cornerTelemetry.isCornerSlotIndex(i)) continue;
      const distance = Math.abs(position.z - target.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        this.aiPeripheralIndex = i;
      }
    }
    const session: BackendCreateGameResponse = {
      ...previous, state: result.state, last_commit: receipt, state_version: receipt.state_version,
      status: result.state.game_over ? 'finished' : 'running', successful_steps: receipt.successful_steps,
    };
    const usePlanarSnap = this.xrayController.isInXRayOrEntering();
    if (usePlanarSnap) {
      this.xrayPlanarSnapCount += 1;
    }
    this.humanPlacement.transferAiPiece(candidate, action, this.aiSpeed, lift,
      this.reducedMotionQuery.matches, () => {
        if (this.ai !== ai) return;
        this.aiPeripheralIndex = -1;
        this.applyPlacementSnapshot(session, previous.state, {
          move: action, material: candidate.materialId, rows: result.cleared_rows, cols: result.cleared_cols,
          refreshed: result.batch_refreshed, scoreDelta: result.score_gained,
        });
        this.aiVisualVersion = receipt.state_version;
        this.markAiVisualReady();
      }, usePlanarSnap);
  }

  private markAiVisualReady(): void {
    if (!this.ai || this.aiVisualVersion === null || this.wallState !== 'GAME_READY' ||
        this.isClearBlockingInput()) return;
    this.ai.markVisualReady(this.aiVisualVersion);
    this.aiVisualVersion = null;
  }

  public toggleAiPause(): void { void this.ai?.togglePause(); }
  public stepAiOnce(): void { this.ai?.stepOnce(); }
  public recoverAiSession(): void { void this.ai?.recover(); }

  public cycleAiSpeed(): void {
    if (!this.ai) return;
    this.aiSpeed = AI_SPEEDS[(AI_SPEEDS.indexOf(this.aiSpeed) + 1) % AI_SPEEDS.length];
    this.publishMatchSession();
  }

  // === MC-009-P3.1 X-RAY Spatial Transformation & Authoritative View Switching API ===

  private isXRayModeEligible(): boolean {
    const mode = this.activeBackendSession?.mode ?? null;
    return mode === 'q_learning' || mode === 'llm';
  }

  private isXRaySessionEligible(): boolean {
    const s = this.activeBackendSession;
    return Boolean(
      s &&
        this.ai &&
        !this.matchSessionIsSimulated &&
        this.isXRayModeEligible() &&
        (this.wallState === 'GAME_READY' || this.wallState === 'OPTICAL_FABRICATION') &&
        (s.run_state === 'active' || s.run_state === 'paused') &&
        !s.state.game_over &&
        !this.terminalLifecycle.isTerminalLocked()
    );
  }

  public canEnterXRay(): boolean {
    return this.xrayController.getState() === 'NORMAL' && this.isXRaySessionEligible();
  }

  public canExitXRay(): boolean {
    return this.xrayController.getState() === 'XRAY';
  }

  public enterXRay(): boolean {
    if (!this.canEnterXRay()) return false;
    const ok = this.xrayController.enter(this.reducedMotionQuery.matches);
    if (ok) {
      this.publishXRayChange(true);
    }
    return ok;
  }

  public exitXRay(): boolean {
    if (!this.canExitXRay()) return false;
    const ok = this.xrayController.exit(this.reducedMotionQuery.matches);
    if (ok) {
      this.publishXRayChange(true);
    }
    return ok;
  }

  public toggleXRay(): boolean {
    const st = this.xrayController.getState();
    if (st === 'NORMAL') return this.enterXRay();
    if (st === 'XRAY') return this.exitXRay();
    return false;
  }

  public setXRayDrawerExpanded(expanded: boolean): boolean {
    const changed = this.xrayController.setDrawerExpanded(expanded);
    if (changed) {
      this.publishXRayChange(true);
    }
    return changed;
  }

  public getXRayConfig(): typeof XRAY_CONFIG {
    return XRAY_CONFIG;
  }

  public getXRayState(): XRayUiSnapshot {
    const viewState = this.xrayController.getState();
    const obs = buildXRayObservationContext(
      this.activeBackendSession,
      this.activeBackendSession ? countOccupiedBoardCells(this.activeBackendSession.state.board) : 0
    );
    const canEnter = this.canEnterXRay();
    const canExit = this.canExitXRay();
    return {
      viewState,
      active: viewState !== 'NORMAL',
      transitionProgress: Math.round(this.xrayController.getTransitionProgress() * 1000) / 1000,
      blueFilterStrength: Math.round(this.xrayController.getVisualFactor() * 1000) / 1000,
      drawerExpanded: this.xrayController.isDrawerExpanded(),
      drawerProgress: Math.round(this.xrayController.getDrawerProgress() * 1000) / 1000,
      canToggle: canEnter || canExit,
      canEnter,
      canExit,
      reducedMotion: this.reducedMotionQuery.matches,
      collapseSeed: this.xrayController.getCollapseSeed(),
      boardScreenRect: this.xrayBoardScreenRect,
      observation: obs,
    };
  }

  public getXRayDiagnostics(): XRayDiagnostics {
    const snap = this.getXRayState();
    const stats = this.xrayController.getStats();
    const postDiag = this.xrayPostPass.getDiagnostics();
    const factor = this.xrayController.getVisualFactor();
    const normalElev = GAMEPLAY_LAYOUT_CONFIG.tentative.cameraElevationDeg;
    const elev = THREE.MathUtils.lerp(normalElev, XRAY_CONFIG.confirmed.cameraElevationDeg, factor);
    return {
      viewState: snap.viewState,
      transitionProgress: snap.transitionProgress,
      xrayVisualFactor: Math.round(factor * 1000) / 1000,
      drawerExpanded: snap.drawerExpanded,
      drawerProgress: snap.drawerProgress,
      enterCount: stats.enterCount,
      exitCount: stats.exitCount,
      lastEnterDurationMs: stats.lastEnterDurationMs,
      lastExitDurationMs: stats.lastExitDurationMs,
      planarSnapCount: this.xrayPlanarSnapCount,
      breathingWaveCount: this.xrayBreathingWave.getRunCount(),
      breathingWaveLastDeduplicatedIntersections:
        this.xrayBreathingWave.getLastDeduplicatedIntersections(),
      cameraElevationDeg: Math.round(elev * 100) / 100,
      boardScaleY: Math.round(this.boardVisuals.group.scale.y * 1000) / 1000,
      occupiedScaleY:
        Math.round(THREE.MathUtils.lerp(1.0, XRAY_CONFIG.provisional.occupiedFlattenScaleY, factor) * 1000) /
        1000,
      postPassActive: this.xrayController.isActive(),
      postPassRenderTargetAllocated: postDiag.allocated,
      postPassWidth: postDiag.width,
      postPassHeight: postDiag.height,
      fragmentMorphologyCounts: postDiag.morphologyCounts,
      observation: snap.observation,
    };
  }

  private publishXRayChange(force = false): void {
    if (!this.onXRayChange) return;
    const snap = this.getXRayState();
    const obs = snap.observation;
    const key = [
      snap.viewState,
      Math.round(snap.transitionProgress * 100),
      snap.drawerExpanded ? 1 : 0,
      Math.round(snap.drawerProgress * 40),
      snap.canEnter ? 1 : 0,
      snap.canExit ? 1 : 0,
      snap.collapseSeed,
      obs.gameId ?? '',
      obs.lifecycleId ?? '',
      obs.model?.model_id ?? '',
      obs.llm?.provider_id ?? '',
      obs.llm?.model_id ?? '',
      obs.llm?.endpoint_kind ?? '',
      obs.llm?.reasoning_effort ?? '',
      obs.stateVersion ?? -1,
      obs.successfulSteps,
      obs.runState ?? '',
      obs.score,
      obs.occupiedCells,
      obs.decisionId ?? '',
      obs.decisionStateVersion ?? -1,
      obs.decisionStatus ?? '',
      obs.lastCommitDecisionId ?? '',
      obs.lastCommitFromVersion ?? -1,
      obs.hasModelBindingFailure ? 1 : 0,
      snap.boardScreenRect
        ? `${snap.boardScreenRect.left},${snap.boardScreenRect.top},${snap.boardScreenRect.width},${snap.boardScreenRect.height}`
        : 'none',
      obs.availablePieces.map((p) => (p ? p.length : 0)).join(','),
    ].join('|');
    if (!force && key === this.lastPublishedXRayKey) return;
    this.lastPublishedXRayKey = key;
    this.onXRayChange(snap);
  }

  /**
   * High-priority teardown used strictly on Restart, Exit, Mode Change, or authoritative
   * P2.7 Game Over takeover so normal 3D camera, board thickness, candidates & 28 peripheral
   * pieces are restored 100% cleanly before downstream choreography reads live poses.
   */
  private teardownXRayForHigherPriorityTransition(): void {
    const wasActive = this.xrayController.forceResetImmediate();
    this.xrayBoardScreenRect = null;
    this.xrayBreathingWave.cancelAndReset();
    this.boardVisuals.group.scale.set(1, 1, 1);
    this.humanPlacement.setXRayFlatten(0);
    this.opticalFabrication.setXRayVisualBlend(0);
    this.cornerTelemetry.setXRayRecession(0);
    if (wasActive && this.phase2Plan) {
      this.camera.position.copy(this.phase2Plan.targetCamPos);
      this.currentLookAt.copy(this.phase2Plan.targetLookAt);
      this.camera.lookAt(this.currentLookAt);
      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        const prof = this.differentialLandingProfiles[i];
        entity.pivot.position.copy(prof.finalPos);
        entity.pivot.quaternion.copy(prof.finalQuat);
        entity.pivot.scale.setScalar(1);
      }
    }
    this.publishXRayChange(true);
  }

  private startXRayBreathingClearance(options: {
    readonly clearedRows: readonly number[];
    readonly clearedCols: readonly number[];
    readonly authoritativeBoard: BackendGameStateSnapshot['board'];
    readonly scoreGained: number;
    readonly totalScoreAfter: number;
    readonly onSafeRelease: () => void;
    readonly onComplete: () => void;
  }): boolean {
    const gen = ++this.clearGenerationId;
    this.clearAnimating = true;
    this.clearBoardLocked = true;
    this.clearAuthoritativeBoard = options.authoritativeBoard.map((r) => [...r]);
    this.clearAuthoritativeScore = options.totalScoreAfter;
    this.humanPlacement.setClearLock(true);

    const started = this.xrayBreathingWave.start({
      clearedRows: options.clearedRows,
      clearedCols: options.clearedCols,
      totalScoreAfter: options.totalScoreAfter,
      scoreGained: options.scoreGained,
      reducedMotion: this.reducedMotionQuery.matches,
      onCellVisualDetach: (row, col) => {
        if (this.clearGenerationId !== gen) return;
        this.humanPlacement.hideCellDuringClear(row, col);
      },
      onScoreSync: (score, delta) => {
        if (this.clearGenerationId !== gen) return;
        this.cornerTelemetry.dispatchEvent(
          { type: 'CLEAR_SCORE_PULSE', score, scoreDelta: delta },
          false
        );
      },
      onBoardSafeRelease: () => {
        if (this.clearGenerationId !== gen) return;
        this.clearBoardLocked = false;
        this.humanPlacement.setClearLock(false);
        if (this.clearAuthoritativeBoard) {
          this.humanPlacement.commitPostClearBoard(this.clearAuthoritativeBoard);
        }
        options.onSafeRelease();
      },
      onComplete: () => {
        if (this.clearGenerationId !== gen) return;
        this.clearAnimating = false;
        this.clearBoardLocked = false;
        this.clearAuthoritativeBoard = null;
        this.clearAuthoritativeScore = null;
        this.humanPlacement.setClearLock(false);
        options.onComplete();
      },
    });
    if (!started) {
      this.recoverClearanceFailure(false);
    }
    return started;
  }

  /**
   * Reusable mode-agnostic Resonance Clearance orchestration entrypoint (P2.5.1–P2.5.5).
   * Shared by Human Player, Linear Q-learning, and LLM Agent without rewrite.
   */
  public startResonanceClearance(options: {
    readonly clearedRows: readonly number[];
    readonly clearedCols: readonly number[];
    readonly preClearMaterials: readonly (DestructionMaterialId | null)[];
    readonly authoritativeBoard: BackendGameStateSnapshot['board'];
    readonly scoreGained: number;
    readonly totalScoreBefore: number;
    readonly totalScoreAfter: number;
    readonly sourceMode: FormalGameMode | 'lab';
    readonly isSimulated: boolean;
    readonly onSafeRelease?: () => void;
    readonly onComplete?: () => void;
  }): boolean {
    const gen = ++this.clearGenerationId;
    this.clearAnimating = true;
    this.clearBoardLocked = true;
    this.clearAuthoritativeBoard = options.authoritativeBoard.map((r) => [...r]);
    this.clearAuthoritativeScore = options.totalScoreAfter;
    this.humanPlacement.setClearLock(true);
    this.updateHumanCursor();

    try {
      const started = this.resonanceClearance.startClearance({
        clearedRows: options.clearedRows,
        clearedCols: options.clearedCols,
        preClearMaterials: options.preClearMaterials,
        scoreGained: options.scoreGained,
        totalScoreBefore: options.totalScoreBefore,
        totalScoreAfter: options.totalScoreAfter,
        sourceMode: options.sourceMode,
        isSimulated: options.isSimulated,
        reducedMotion: this.reducedMotionQuery.matches,
        onCellVisualDetach: (row, col) => {
          if (this.clearGenerationId !== gen) return;
          this.humanPlacement.hideCellDuringClear(row, col);
        },
        onLineScorePulse: (displayScore, delta) => {
          if (this.clearGenerationId !== gen) return;
          this.cornerTelemetry.dispatchEvent(
            { type: 'CLEAR_SCORE_PULSE', score: displayScore, scoreDelta: delta },
            options.isSimulated
          );
        },
        onBoardSafeRelease: () => {
          if (this.clearGenerationId !== gen) return;
          this.clearBoardLocked = false;
          this.humanPlacement.setClearLock(false);
          if (this.clearAuthoritativeBoard) {
            this.humanPlacement.commitPostClearBoard(this.clearAuthoritativeBoard);
          }
          options.onSafeRelease?.();
          this.updateHumanCursor();
        },
        onComplete: () => {
          if (this.clearGenerationId !== gen) return;
          this.clearAnimating = false;
          this.clearBoardLocked = false;
          this.clearAuthoritativeBoard = null;
          this.clearAuthoritativeScore = null;
          this.humanPlacement.setClearLock(false);
          this.cornerTelemetry.setClearStabilizerPulse(0);
          options.onComplete?.();
          this.updateHumanCursor();
        },
      });
      if (!started) {
        this.recoverClearanceFailure(false);
      }
      return started;
    } catch (err) {
      console.error('[P2.5] Failed to start resonance clearance — recovering safely:', err);
      this.recoverClearanceFailure(true);
      return false;
    }
  }

  /** Safe fallback if any clearance visual/animation step throws: releases lock & syncs authoritative state. */
  private recoverClearanceFailure(countAsFallback = true): void {
    if (countAsFallback) this.clearFallbackRecoveredCount += 1;
    this.clearGenerationId += 1;
    this.resonanceClearance.cancelAndReset();
    this.xrayBreathingWave.cancelAndReset();
    this.materialDestruction.clearAll();
    this.cornerTelemetry.setClearStabilizerPulse(0);
    this.clearAnimating = false;
    this.clearBoardLocked = false;
    this.humanPlacement.setClearLock(false);
    const authBoard = this.clearAuthoritativeBoard ?? this.activeBackendSession?.state.board ?? null;
    const authScore = this.clearAuthoritativeScore ?? this.activeBackendSession?.state.score ?? null;
    this.clearAuthoritativeBoard = null;
    this.clearAuthoritativeScore = null;
    if (authBoard && !this.clearLabActive) {
      this.humanPlacement.commitPostClearBoard(authBoard);
      this.cornerTelemetry.dispatchEvent(
        {
          type: 'OCCUPANCY_SYNC',
          occupiedCells: countOccupiedBoardCells(authBoard),
          score: authScore ?? undefined,
        },
        false
      );
      this.publishHumanGameState();
    }
    this.updateHumanCursor();
    this.markAiVisualReady();
  }

  private cancelClearanceAndLab(exitLab: boolean): void {
    this.clearGenerationId += 1;
    this.clearAnimating = false;
    this.clearBoardLocked = false;
    this.clearAuthoritativeBoard = null;
    this.clearAuthoritativeScore = null;
    this.clearSingleCellTimerSec = -1;
    this.resonanceClearance.cancelAndReset();
    this.xrayBreathingWave.cancelAndReset();
    this.materialDestruction.clearAll();
    this.cornerTelemetry.setClearStabilizerPulse(0);
    this.humanPlacement.setClearLock(false);
    if (exitLab && this.clearLabActive) {
      this.exitClearanceLab();
    }
  }

  // === Phase 2.5 Hidden Parameter Lab & Isolated QA API (zero production UI exposure) ===

  public getClearanceConfig(): ClearanceFullConfig {
    return {
      resonance: this.resonanceClearance.getConfig(),
      materials: this.materialDestruction.getConfig(),
    };
  }

  public getClearanceDefaultConfig(): ClearanceFullConfig {
    return {
      resonance: { ...RESONANCE_CLEARANCE_DEFAULTS },
      materials: {
        aluminum: { ...MATERIAL_DESTRUCTION_DEFAULTS.aluminum },
        graphite: { ...MATERIAL_DESTRUCTION_DEFAULTS.graphite },
        obsidian: { ...MATERIAL_DESTRUCTION_DEFAULTS.obsidian },
        carbon_fiber: { ...MATERIAL_DESTRUCTION_DEFAULTS.carbon_fiber },
      },
    };
  }

  public updateClearanceConfig(patch: ClearanceFullConfigPatch): ClearanceFullConfig {
    if (patch.resonance) this.resonanceClearance.updateConfig(patch.resonance);
    if (patch.materials) this.materialDestruction.updateConfig(patch.materials);
    return this.getClearanceConfig();
  }

  public resetClearanceConfig(): ClearanceFullConfig {
    this.resonanceClearance.resetConfig();
    this.materialDestruction.resetConfig();
    return this.getClearanceConfig();
  }

  public exportClearanceConfigJson(): string {
    return JSON.stringify(
      {
        stage: 'P2.5 Material Destruction & Resonance System',
        config: this.getClearanceConfig(),
        peripheralMap: {
          lineToGroup: PERIPHERAL_LINE_TO_GROUP,
          groupLines: PERIPHERAL_GROUP_LINES,
          pairs: this.resonanceClearance.getPeripheralMappingTable(),
        },
        diagnostics: this.getClearanceDiagnostics(),
      },
      null,
      2
    );
  }

  public getPeripheralClearanceMap(): readonly PeripheralMappingAuditRow[] {
    return this.resonanceClearance.getPeripheralMappingTable();
  }

  public getClearanceLabScenarios() {
    return CLEARANCE_LAB_SCENARIOS;
  }

  public getClearanceDiagnostics(): ClearanceSystemDiagnostics {
    return {
      resonance: this.resonanceClearance.getDiagnostics(),
      destruction: this.materialDestruction.getDiagnostics(),
      inputLockedByClear: this.isClearBlockingInput(),
      clearAnimating: this.clearAnimating,
      labActive: this.clearLabActive,
      labLastScenario: this.clearLabLastScenario,
      fallbackRecoveredCount: this.clearFallbackRecoveredCount,
      recoveryStatus: this.clearRecoveryStatus,
      parallelFabricationRunning:
        this.clearAnimating && this.opticalFabrication.getDiagnostics().active,
    };
  }

  /**
   * Isolated P2.5 Lab preview: snapshots live gameplay board, materials & telemetry cleanly,
   * NEVER sends real backend API calls, and restores everything identically on exitClearanceLab().
   */
  public runClearanceLabScenario(scenarioId: ClearanceLabScenarioId): boolean {
    if (this.ai) return false;
    if (
      this.wallState !== 'BOARD_STANDBY' &&
      this.wallState !== 'GAME_READY' &&
      this.wallState !== 'OPTICAL_FABRICATION'
    ) {
      return false;
    }

    if (!this.clearLabActive) {
      const snap = this.cornerTelemetry.getSnapshot();
      this.clearLabSavedSnapshot = {
        score: snap.score,
        occupiedCells: snap.occupiedCells,
        gameState: snap.gameState,
        isSimulated: snap.isSimulatedDebug,
        wallState: this.wallState,
      };
      this.clearLabRestoredCandidatesNeeded = false;
      this.clearLabActive = true;
      this.humanPlacement.setClearLock(true);
    }

    this.clearLabLastScenario = scenarioId;
    this.clearGenerationId += 1;
    this.clearSingleCellTimerSec = -1;
    this.resonanceClearance.cancelAndReset();
    this.xrayBreathingWave.cancelAndReset();
    this.materialDestruction.clearAll();
    this.cornerTelemetry.setClearStabilizerPulse(0);

    const fixture = buildClearanceLabFixture(scenarioId);
    this.humanPlacement.enterLabPreview(fixture.preClearBoard, fixture.preClearMaterials);

    if (fixture.singleCellDirect) {
      // Single-cell close inspection: show intact cell briefly (180ms), then trigger its pure material destruction
      const { row, col, material } = fixture.singleCellDirect;
      this.clearSingleCellRow = row;
      this.clearSingleCellCol = col;
      this.clearSingleCellMat = material;
      this.clearSingleCellTimerSec = 0.18;
      this.clearAnimating = true;
      this.clearBoardLocked = true;
      this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'CLEARING' }, true);
      return true;
    }

    const baseScore = this.clearLabSavedSnapshot?.score ?? 0;
    const preOcc = countOccupiedBoardCells(fixture.preClearBoard);
    const postOcc = countOccupiedBoardCells(fixture.postClearBoard);
    this.cornerTelemetry.dispatchEvent(
      { type: 'OCCUPANCY_SYNC', occupiedCells: preOcc, score: baseScore },
      true
    );
    this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'CLEARING' }, true);

    const started = this.startResonanceClearance({
      clearedRows: fixture.clearedRows,
      clearedCols: fixture.clearedCols,
      preClearMaterials: fixture.preClearMaterials,
      authoritativeBoard: fixture.postClearBoard,
      scoreGained: fixture.scoreGained,
      totalScoreBefore: baseScore,
      totalScoreAfter: baseScore + fixture.scoreGained,
      sourceMode: 'lab',
      isSimulated: true,
      onSafeRelease: () => {
        this.cornerTelemetry.dispatchEvent(
          { type: 'OCCUPANCY_SYNC', occupiedCells: postOcc, isClearRetreat: true },
          true
        );
      },
      onComplete: () => {
        this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'READY' }, true);
      },
    });

    if (started && fixture.triggerParallelRefill && fixture.refillPieces) {
      this.clearLabRestoredCandidatesNeeded = true;
      this.opticalFabrication.startBatch(fixture.refillPieces, {
        batchKey: `LAB_PARALLEL_${Date.now()}`,
        reducedMotion: this.reducedMotionQuery.matches,
        materialOverrides: fixture.refillMaterials,
      });
    }

    return started;
  }

  public replayClearanceLabScenario(): boolean {
    return this.runClearanceLabScenario(this.clearLabLastScenario);
  }

  /** Exits isolated P2.5 Lab preview and restores the real board, materials & HUD untouched. */
  public exitClearanceLab(): void {
    if (!this.clearLabActive) return;
    this.clearGenerationId += 1;
    this.clearSingleCellTimerSec = -1;
    this.clearAnimating = false;
    this.clearBoardLocked = false;
    this.clearAuthoritativeBoard = null;
    this.clearAuthoritativeScore = null;
    this.resonanceClearance.cancelAndReset();
    this.xrayBreathingWave.cancelAndReset();
    this.materialDestruction.clearAll();
    this.cornerTelemetry.setClearStabilizerPulse(0);
    this.humanPlacement.exitLabPreview();
    this.humanPlacement.setClearLock(false);

    const saved = this.clearLabSavedSnapshot;
    this.clearLabSavedSnapshot = null;
    this.clearLabActive = false;

    if (this.clearLabRestoredCandidatesNeeded) {
      this.clearLabRestoredCandidatesNeeded = false;
      if (this.activeBackendSession) {
        this.opticalFabrication.startBatch(this.activeBackendSession.state.available_pieces, {
          batchKey: `${this.activeBackendSession.game_id}:restore:${Date.now()}`,
          reducedMotion: true,
        });
      } else {
        this.opticalFabrication.clearPieces();
      }
    }

    if (saved) {
      if (!saved.isSimulated && this.activeBackendSession) {
        const realState = this.activeBackendSession.state;
        this.cornerTelemetry.dispatchEvent(
          {
            type: 'RESTORE_REAL_TELEMETRY',
            occupiedCells: countOccupiedBoardCells(realState.board),
            score: realState.score,
            gameState: realState.game_over
              ? 'GAME_OVER'
              : this.activeBackendSession.status === 'running' || this.humanStepCount > 0
                ? 'PLAYING'
                : 'READY',
          },
          false
        );
      } else if (!saved.isSimulated) {
        this.cornerTelemetry.dispatchEvent({ type: 'RESET_REAL_STANDBY', mode: this.confirmedMode }, false);
      }
    }
    this.updateHumanCursor();
  }

  /** QA-only helper to exercise the animation-failure safe fallback boundary (§18). */
  public triggerClearanceFailureFallbackForQa(): boolean {
    if (!this.clearAnimating && !this.clearBoardLocked) return false;
    this.recoverClearanceFailure(true);
    return true;
  }

  private publishHumanGameState(): void {
    const session = this.activeBackendSession;
    if (session?.mode !== 'human') return;
    this.cornerTelemetry.dispatchEvent({
      type: 'SET_STATE',
      state: session.state.game_over ? 'GAME_OVER' :
        session.status === 'running' || this.humanStepCount > 0 ? 'PLAYING' : 'READY',
    }, false);
  }

  public async restartMatch(): Promise<void> {
    if (!this.activeBackendSession || this.matchSessionIsSimulated ||
        (this.wallState !== 'GAME_READY' && this.wallState !== 'OPTICAL_FABRICATION')) return;
    const mode = this.activeBackendSession.mode;
    // §14.4: Q-learning Restart strictly inherits the current match's authoritative bound model (never silent revert to default)
    const inheritedModel =
      mode === 'q_learning'
        ? (this.activeBackendSession.model ?? this.activeAuthoritativeModel)
        : null;
    const inheritedLlmBinding =
      mode === 'llm'
        ? (this.activeBackendSession.llm ?? this.activeAuthoritativeLlmBinding)
        : null;
    const closing = this.abortAndResetMatchSession(false, inheritedModel, inheritedLlmBinding);
    const generation = this.matchGeneration;
    this.matchInitInFlight = true;
    this.matchSessionPhase = 'booting';
    this.publishMatchSession();
    this.cornerTelemetry.dispatchEvent({ type: 'RESET_REAL_STANDBY', mode }, false);
    this.setWallState('BOARD_STANDBY', null);
    const closed = await closing;
    if (this.disposed || generation !== this.matchGeneration) return;
    this.matchInitInFlight = false;
    if (closed && !closed.ok && closed.httpStatus !== 404) {
      this.matchSessionPhase = 'error';
      this.matchSessionErrorCode = closed.code;
      this.matchSessionErrorMessage = '旧对局关闭未确认。';
      this.publishMatchSession();
      return;
    }
    void this.initializeMatch({ modelId: inheritedModel?.model_id ?? null });
  }

  public getHumanPlacementDiagnostics() {
    return {
      ...this.humanPlacement.getDiagnostics(),
      snapshot: this.activeBackendSession?.state ?? null,
      sessionStatus: this.activeBackendSession?.status ?? null,
      confirmedMoves: this.humanStepCount,
      moveStatus: this.moveStatus,
      aiTiming: this.ai?.getTiming() ?? null,
    };
  }

  /** Screen-space targets for browser QA. Coordinates are CSS pixels in the viewport. */
  public projectGameplayPoint(x: number, y: number, z: number): readonly [number, number] {
    this.wallGroup.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    const rect = this.canvas.getBoundingClientRect();
    const point = this.wallGroup.localToWorld(new THREE.Vector3(x, y, z)).project(this.camera);
    return [rect.left + (point.x + 1) * rect.width / 2, rect.top + (1 - point.y) * rect.height / 2];
  }

  private beginOpticalFabricationFromSession(): void {
    const reducedMotion = this.reducedMotionQuery.matches;
    const isSim = this.pendingBootIsSimulated;
    const pieces: readonly (BackendPieceShape | null)[] = isSim
      ? (this.pendingSimulatedPieces ?? BlockWallEngine.DEFAULT_SIMULATED_PIECES)
      : (this.pendingBackendSession?.state.available_pieces ?? [null, null, null]);

    const batchKey = isSim
      ? `SIM_${this.confirmedMode ?? 'human'}_${this.opticalFabrication.getDiagnostics().batchCount + 1}`
      : (this.pendingBackendSession?.game_id ?? `REAL_${Date.now()}`);

    if (!isSim && this.pendingBackendSession) {
      this.activeBackendSession = this.pendingBackendSession;
      this.humanPlacement.syncBoard(this.pendingBackendSession.state.board);
      const realOcc = countOccupiedBoardCells(this.pendingBackendSession.state.board);
      this.cornerTelemetry.dispatchEvent(
        { type: 'OCCUPANCY_SYNC', occupiedCells: realOcc },
        false
      );
    }

    const activeCount = pieces.filter((p) => p !== null && p.length > 0).length;
    this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'INITIALIZING' }, isSim);
    if (this.confirmedMode === 'human') {
      this.cornerTelemetry.dispatchEvent(
        { type: 'HUMAN_CANDIDATES', remaining: activeCount, fabricationVisualZero: true },
        isSim
      );
    }

    this.resonanceBoot.resetAndHide();
    this.opticalFabrication.startBatch(pieces, {
      batchKey,
      reducedMotion,
      materialOverrides: isSim ? this.pendingSimulatedMaterials : undefined,
    });

    this.matchSessionPhase = 'fabricating';
    this.matchSessionIsSimulated = isSim;
    this.publishMatchSession(true);
    this.setWallState('OPTICAL_FABRICATION', null);
    if (this.activeBackendSession && !isSim) {
      this.aiVisualVersion = this.activeBackendSession.state_version;
      this.startAiSession(this.activeBackendSession);
    }
  }

  /**
   * Formal Phase 2.3 Match Initialization (`BOARD_STANDBY -> RESONANCE_BOOT -> OPTICAL_FABRICATION -> GAME_READY`).
   * Strictly triggered by explicit user action (NEVER auto-invoked in BOARD_STANDBY).
   * Calls the REAL backend `POST /api/games`; on failure recovers honestly to `BOARD_STANDBY` without faking state.
   */
  private async resolveActiveLlmLaunch(): Promise<LlmSessionConfigInput | null> {
    const launch = this.activeLlmLaunchConfig;
    if (!launch) return null;
    const key = await this.llmStorage.resolveCredential(launch.scope);
    if (this.disposed || this.activeLlmLaunchConfig !== launch || key.status !== 'found') return null;
    return { ...launch.selection, api_key: key.apiKey };
  }

  public async initializeMatch(options?: {
    readonly seed?: number | null;
    readonly modelId?: QModelId | null;
    readonly llm?: LlmSessionConfigInput | null;
    readonly timeoutMs?: number;
  }): Promise<CreateGameApiResult> {
    if (this.wallState !== 'BOARD_STANDBY' || this.matchInitInFlight || !this.confirmedMode) {
      return {
        ok: false,
        code: 'ABORTED',
        message: '当前状态不可重复启动初始化',
      };
    }

    const mode = this.confirmedMode;
    const requestedModelId: QModelId | null =
      mode === 'q_learning'
        ? (options?.modelId ?? this.activeAuthoritativeModel?.model_id ?? null)
        : null;
    const requestedLlmSelection =
      mode === 'llm' ? (options?.llm ?? this.activeLlmLaunchConfig?.selection ?? null) : null;
    const reducedMotion = this.reducedMotionQuery.matches;
    const bootDurMs = reducedMotion
      ? RESONANCE_BOOT_CONFIG.tentative.reducedMotionDurationMs
      : RESONANCE_BOOT_CONFIG.tentative.durationMs;

    this.matchInitInFlight = true;
    this.activeBackendSession = null;
    this.pendingBackendSession = null;
    this.pendingBootIsSimulated = false;
    this.pendingSimulatedPieces = null;
    this.pendingSimulatedMaterials = undefined;
    this.matchSessionPhase = 'booting';
    this.matchSessionErrorCode = null;
    this.matchSessionErrorMessage = null;
    this.matchSessionApiRttMs = null;
    this.matchSessionIsSimulated = false;

    const controller = new AbortController();
    this.matchAbortController = controller;

    this.opticalFabrication.clearPieces();
    this.resonanceBoot.start(reducedMotion, bootDurMs);
    this.cornerTelemetry.dispatchEvent(
      { type: 'RESONANCE_BOOT_WAKEUP', durationMs: bootDurMs },
      false
    );
    this.publishMatchSession(true);
    this.setWallState('RESONANCE_BOOT', null);

    const closing = this.unconfirmedClose;
    let result: CreateGameApiResult | undefined;
    if (closing) {
      const closed = await closeRealGameSession(closing);
      if (closed.ok || closed.httpStatus === 404) {
        if (this.unconfirmedClose === closing) this.unconfirmedClose = null;
      } else {
        result = { ...closed, message: '旧对局关闭未确认' };
      }
    }
    if (!result) {
      if (controller.signal.aborted || this.disposed) {
        return { ok: false, code: 'ABORTED', message: '请求已取消' };
      }
      // Reuse freshly verified precreated standby session (from EVOLUTION LAB, LLM STUDIO, or P2.7 PLAY AGAIN)
      // when no explicit seed override is passed and model / LLM binding identity matches.
      const precreatedMatchesModel =
        mode !== 'q_learning' ||
        requestedModelId === null ||
        this.precreatedStandbySession?.model?.model_id === requestedModelId;
      const precreatedMatchesLlm =
        mode !== 'llm' ||
        requestedLlmSelection === null ||
        (this.precreatedStandbySession?.llm?.provider_id === requestedLlmSelection.provider_id &&
          this.precreatedStandbySession?.llm?.model_id === requestedLlmSelection.model_id.trim() &&
          (this.precreatedStandbySession?.llm?.reasoning_effort ?? null) ===
            (requestedLlmSelection.reasoning_effort ?? null));
      if (
        this.precreatedStandbySession &&
        this.precreatedStandbySession.mode === mode &&
        precreatedMatchesModel &&
        precreatedMatchesLlm &&
        options?.seed == null
      ) {
        const reused = this.precreatedStandbySession;
        const reusedRtt = this.precreatedStandbyRttMs ?? 0;
        this.precreatedStandbySession = null;
        this.precreatedStandbyRttMs = null;
        result = { ok: true, session: reused, rttMs: reusedRtt };
      } else {
        if (this.precreatedStandbySession) {
          const unused = this.precreatedStandbySession;
          this.precreatedStandbySession = null;
          this.precreatedStandbyRttMs = null;
          void closeRealGameSession(unused);
        }
        const llm = mode === 'llm' ? (options?.llm ?? await this.resolveActiveLlmLaunch()) : null;
        if (controller.signal.aborted || this.disposed) {
          return { ok: false, code: 'ABORTED', message: '请求已取消' };
        }
        result = mode === 'llm' && !llm
          ? { ok: false, code: 'HTTP_ERROR', backendCode: 'llm_unavailable', message: '密钥已清除或无法读取，请重新配置模型。' }
          : await createRealGameSession(mode, {
            seed: options?.seed,
            modelId: requestedModelId,
            llm,
            signal: controller.signal,
            timeoutMs: options?.timeoutMs,
          });
      }
    }

    // If user aborted / exited / disposed while request was in flight, exit quietly
    if (this.disposed || controller.signal.aborted || this.getState() !== 'RESONANCE_BOOT') {
      if (result.ok) void closeRealGameSession(result.session);
      return result;
    }

    this.matchAbortController = null;

    if (result.ok && mode === 'q_learning' && requestedModelId !== null) {
      const verified = verifyCreatedSessionModelIdentity(requestedModelId, result.session);
      if (!verified.ok) {
        void closeRealGameSession(result.session);
        result = {
          ok: false,
          code: 'SCHEMA_MISMATCH',
          message: verified.reason,
        };
      }
    }

    if (result.ok && mode === 'llm' && requestedLlmSelection !== null) {
      const verified = verifyCreatedLlmSessionBinding(requestedLlmSelection, result.session);
      if (!verified.ok) {
        void closeRealGameSession(result.session);
        result = {
          ok: false,
          code: 'SCHEMA_MISMATCH',
          message: verified.reason,
        };
      }
    }

    if (!result.ok) {
      // Honest recovery back to BOARD_STANDBY — NEVER fabricate formal game data!
      this.matchInitInFlight = false;
      this.pendingBackendSession = null;
      this.resonanceBoot.resetAndHide();
      this.opticalFabrication.clearPieces();
      this.cornerTelemetry.dispatchEvent({ type: 'RESET_REAL_STANDBY', mode }, false);
      if (mode === 'llm') {
        this.cornerTelemetry.dispatchEvent({ type: 'LLM_PHASE', phase: 'UNAVAILABLE' }, false);
      }
      this.matchSessionPhase = 'error';
      this.matchSessionErrorCode = result.code;
      this.matchSessionErrorMessage = formatSafeBackendError(result);
      this.matchSessionIsSimulated = false;
      this.publishMatchSession(true);
      this.setWallState('BOARD_STANDBY', null);
      return result;
    }

    this.activeAuthoritativeModel =
      mode === 'q_learning' ? (result.session.model ?? this.activeAuthoritativeModel) : null;
    this.activeAuthoritativeLlmBinding =
      mode === 'llm' ? (result.session.llm ?? this.activeAuthoritativeLlmBinding) : null;
    this.pendingBackendSession = result.session;
    this.matchSessionApiRttMs = result.rttMs;
    this.publishMatchSession(true);

    // If the 1400ms Resonance Boot wave already finished waiting on the network, proceed immediately!
    if (this.resonanceBoot.getDiagnostics().completed) {
      this.beginOpticalFabricationFromSession();
    }

    return result;
  }

  /**
   * STRICTLY DEBUG / QA VERIFICATION CHANNEL (always flagged `isSimulated: true` / `SIM` badge).
   * Runs the exact same Resonance Boot (1400ms) -> Optical Fabrication (1000ms) -> GAME_READY
   * pipeline using valid 1–6 cell polyomino shapes when testing visual choreography.
   */
  public startSimulatedBootSession(options?: {
    readonly pieces?: readonly (BackendPieceShape | null)[];
    readonly materials?: readonly GameplayMaterialId[];
    readonly durationMs?: number;
  }): boolean {
    if (
      (this.wallState !== 'BOARD_STANDBY' && this.wallState !== 'GAME_READY') ||
      this.matchInitInFlight ||
      (this.activeBackendSession?.mode === 'human' && (this.moveStatus !== 'idle' || this.humanPlacement.busy)) ||
      !this.confirmedMode
    ) {
      return false;
    }

    const reducedMotion = this.reducedMotionQuery.matches;
    const bootDurMs =
      options?.durationMs ??
      (reducedMotion
        ? RESONANCE_BOOT_CONFIG.tentative.reducedMotionDurationMs
        : RESONANCE_BOOT_CONFIG.tentative.durationMs);

    this.abortAndResetMatchSession();
    this.matchInitInFlight = true;
    this.activeBackendSession = null;
    this.pendingBackendSession = null;
    this.pendingBootIsSimulated = true;
    this.pendingSimulatedPieces = options?.pieces ?? BlockWallEngine.DEFAULT_SIMULATED_PIECES;
    this.pendingSimulatedMaterials = options?.materials;
    this.matchSessionPhase = 'booting';
    this.matchSessionErrorCode = null;
    this.matchSessionErrorMessage = null;
    this.matchSessionApiRttMs = null;
    this.matchSessionIsSimulated = true;

    this.opticalFabrication.clearPieces();
    this.resonanceBoot.start(reducedMotion, bootDurMs);
    this.cornerTelemetry.dispatchEvent(
      { type: 'RESONANCE_BOOT_WAKEUP', durationMs: bootDurMs },
      true
    );
    this.publishMatchSession(true);
    this.setWallState('RESONANCE_BOOT', null);
    return true;
  }

  /**
   * DEBUG optical refills retain their SIM identity. Real refills use the same
   * fabrication path with a snapshot received from the backend.
   * Cleanly disposes any prior batch meshes/geometries/materials before fabricating the new 1000ms batch.
   */
  public fabricateCandidateBatch(
    pieces: readonly (BackendPieceShape | null)[],
    options?: {
      readonly batchKey?: string;
      readonly materials?: readonly GameplayMaterialId[];
      readonly isSimulated?: boolean;
    }
  ): boolean {
    if (this.ai || this.moveStatus !== 'idle' || this.humanPlacement.busy) return false;
    const started = this.startCandidateFabrication(pieces, { ...options, isSimulated: true });
    if (started) {
      this.activeBackendSession = null;
      this.humanPlacement.reset();
      this.publishMatchSession();
    }
    return started;
  }

  private startCandidateFabrication(
    pieces: readonly (BackendPieceShape | null)[],
    options: {
      readonly batchKey?: string;
      readonly materials?: readonly GameplayMaterialId[];
      readonly isSimulated: boolean;
    }
  ): boolean {
    if (this.wallState !== 'GAME_READY' && this.wallState !== 'BOARD_STANDBY') {
      return false;
    }

    const isSim = options.isSimulated;
    const reducedMotion = this.reducedMotionQuery.matches;
    const activeCount = pieces.filter((p) => p !== null && p.length > 0).length;

    this.matchInitInFlight = true;
    this.matchSessionIsSimulated = isSim;
    this.matchSessionPhase = this.wallState === 'GAME_READY' ? 'refilling' : 'fabricating';
    this.matchSessionErrorCode = null;
    this.matchSessionErrorMessage = null;

    if (this.confirmedMode === 'human') {
      this.cornerTelemetry.dispatchEvent(
        { type: 'HUMAN_CANDIDATES', remaining: activeCount, fabricationVisualZero: true },
        isSim
      );
    }

    this.opticalFabrication.startBatch(pieces, {
      batchKey:
        options?.batchKey ??
        `${isSim ? 'SIM' : 'REAL'}_BATCH_${this.opticalFabrication.getDiagnostics().batchCount + 1}`,
      reducedMotion,
      materialOverrides: options?.materials,
    });
    this.publishMatchSession(true);
    this.setWallState('OPTICAL_FABRICATION', null);
    return true;
  }

  public getMatchSessionStatus(): MatchSessionStatusSnapshot {
    const fabDiag = this.opticalFabrication.getDiagnostics();
    const presentCount = fabDiag.slots.filter((s) => s.present).length;
    const authoritativeModel =
      this.confirmedMode === 'q_learning'
        ? (this.activeBackendSession?.model ??
            this.precreatedStandbySession?.model ??
            this.activeAuthoritativeModel)
        : null;
    const authoritativeLlm =
      this.confirmedMode === 'llm'
        ? (this.activeBackendSession?.llm ??
            this.precreatedStandbySession?.llm ??
            this.activeAuthoritativeLlmBinding)
        : null;
    return {
      phase: this.matchSessionPhase,
      mode: this.confirmedMode,
      model: authoritativeModel,
      llm: authoritativeLlm,
      gameId:
        this.activeBackendSession?.game_id ??
        this.precreatedStandbySession?.game_id ??
        (this.matchSessionIsSimulated ? 'SIM-DEBUG-SESSION' : null),
      isSimulated: this.matchSessionIsSimulated,
      errorCode: this.matchSessionErrorCode,
      errorMessage: this.matchSessionErrorMessage,
      apiRttMs: this.matchSessionApiRttMs,
      availablePiecesCount: presentCount,
      batchCount: fabDiag.batchCount,
      initializeFeedback: this.initializeFeedback.mesh.visible,
      moveStatus: this.moveStatus,
      moveMessage: this.moveMessage,
      ai: this.ai ? { ...this.ai.snapshot(), speed: this.aiSpeed } : undefined,
    };
  }

  public getResonanceBootConfig(): typeof RESONANCE_BOOT_CONFIG {
    return RESONANCE_BOOT_CONFIG;
  }

  public getOpticalFabricationConfig(): typeof OPTICAL_FABRICATION_CONFIG {
    return OPTICAL_FABRICATION_CONFIG;
  }

  public getPhase23Diagnostics(): Phase23Diagnostics {
    const r1 = (a: number | null, b: number | null): number | null =>
      a !== null && b !== null ? Math.round((b - a) * 10) / 10 : null;
    return {
      state: this.wallState,
      taskATiming: {
        confirmToHandoffMs: r1(this.taskAConfirmWallMs, this.taskAHandoffWallMs),
        handoffToFirstDropMs: r1(this.taskAHandoffWallMs, this.taskAFirstDropWallMs),
        confirmToFirstDropMs: r1(this.taskAConfirmWallMs, this.taskAFirstDropWallMs),
        handoffToStandbyMs: r1(this.taskAHandoffWallMs, this.taskAStandbyWallMs),
        confirmToStandbyMs: r1(this.taskAConfirmWallMs, this.taskAStandbyWallMs),
        configuredPhase2DurationMs: Math.round(MODE_SELECTION_CONFIG.phase2TransitionDurationSec * 1000),
        configuredAutoHandoffAdvanceMs: Math.round(MODE_SELECTION_CONFIG.phase2AutoHandoffAdvanceSec * 1000),
      },
      matchSession: this.getMatchSessionStatus(),
      resonanceBoot: this.resonanceBoot.getDiagnostics(),
      opticalFabrication: this.opticalFabrication.getDiagnostics(),
    };
  }

  public getModeSelectionConfig(): typeof MODE_SELECTION_CONFIG {
    return MODE_SELECTION_CONFIG;
  }

  public getModeSelectionState(): ModeSelectionStateSnapshot {
    const hoveredMapping = this.hoveredModeEntryId
      ? MODE_ENTRY_BY_PIECE_ID[this.hoveredModeEntryId]
      : null;

    let expansionProgress = 0;
    let expansionDurationSec: number = MODE_SELECTION_CONFIG.expansionDurationSec;
    if (this.expansionPlan) {
      expansionDurationSec = this.expansionPlan.durationSec;
      expansionProgress =
        expansionDurationSec > 0
          ? THREE.MathUtils.clamp(this.expansionPlan.elapsed / expansionDurationSec, 0, 1)
          : 1;
    } else if (
      this.wallState === 'CLUSTER_EXPANDED' ||
      this.wallState === 'MODE_PANEL_OPEN' ||
      this.wallState === 'EVOLUTION_SCAN_ENTER' ||
      this.wallState === 'EVOLUTION_LAB' ||
      this.wallState === 'EVOLUTION_SCAN_EXIT' ||
      this.wallState === 'EVOLUTION_HANDOFF' ||
      this.wallState === 'LLM_SCAN_ENTER' ||
      this.wallState === 'LLM_STUDIO' ||
      this.wallState === 'LLM_SCAN_EXIT' ||
      this.wallState === 'LLM_HANDOFF' ||
      this.wallState === 'PHASE2_TRANSITIONING' ||
      this.wallState === 'PHASE2_HANDOFF' ||
      this.wallState === 'BOARD_CONSTRUCTING' ||
      this.wallState === 'BOARD_STANDBY' ||
      this.wallState === 'RESONANCE_BOOT' ||
      this.wallState === 'OPTICAL_FABRICATION' ||
      this.wallState === 'GAME_READY'
    ) {
      expansionProgress = 1;
    }

    let phase2Progress = 0;
    let phase2DurationSec: number = MODE_SELECTION_CONFIG.phase2TransitionDurationSec;
    if (this.phase2Plan) {
      phase2DurationSec = this.phase2Plan.totalDurationSec;
      phase2Progress =
        this.wallState === 'PHASE2_HANDOFF' ||
        this.wallState === 'BOARD_CONSTRUCTING' ||
        this.wallState === 'BOARD_STANDBY' ||
        this.wallState === 'RESONANCE_BOOT' ||
        this.wallState === 'OPTICAL_FABRICATION' ||
        this.wallState === 'GAME_READY'
          ? 1
          : phase2DurationSec > 0
            ? THREE.MathUtils.clamp(this.phase2Plan.elapsed / phase2DurationSec, 0, 1)
            : 1;
    }

    let returnProgress = 0;
    let returnDurationSec: number = MODE_SELECTION_CONFIG.orbitalReturnDurationSec;
    if (this.returnPlan) {
      returnDurationSec = this.returnPlan.durationSec;
      returnProgress =
        returnDurationSec > 0
          ? THREE.MathUtils.clamp(this.returnPlan.elapsed / returnDurationSec, 0, 1)
          : 1;
    }

    return {
      expansionProgress: Math.round(expansionProgress * 1000) / 1000,
      expansionDurationSec: Math.round(expansionDurationSec * 1000) / 1000,
      returnProgress: Math.round(returnProgress * 1000) / 1000,
      returnDurationSec: Math.round(returnDurationSec * 1000) / 1000,
      returnZoneHovered: this.returnZoneHovered,
      panelShiftProgress: Math.round(this.panelShiftProgress * 1000) / 1000,
      panelOpen: this.wallState === 'MODE_PANEL_OPEN',
      hoveredEntryMode: hoveredMapping ? hoveredMapping.mode : null,
      hoveredEntryPieceId: hoveredMapping ? hoveredMapping.pieceId : null,
      selectedMode: this.selectedMode,
      confirmedMode: this.confirmedMode,
      phase2Progress: Math.round(phase2Progress * 1000) / 1000,
      phase2DurationSec: Math.round(phase2DurationSec * 1000) / 1000,
      perimeterSummary: summarizePerimeterLayout(this.phase2PerimeterSlots),
    };
  }

  public getPhase2PerimeterLayout(): readonly {
    readonly pieceId: string;
    readonly role: Phase2PerimeterSlot['role'];
    readonly zone: Phase2PerimeterSlot['zone'];
    readonly orderInZone: number;
    readonly cornerLabel: Phase2PerimeterSlot['cornerLabel'];
    readonly landingBehavior: DifferentialLandingBehavior;
    readonly targetPos: readonly [number, number, number];
    readonly stagingPos: readonly [number, number, number];
  }[] {
    return this.phase2PerimeterSlots.map((s, idx) => {
      const prof = this.differentialLandingProfiles[idx];
      return {
        pieceId: s.pieceId,
        role: s.role,
        zone: s.zone,
        orderInZone: s.orderInZone,
        cornerLabel: s.cornerLabel,
        landingBehavior: prof.behavior,
        targetPos: [
          Math.round(s.targetPos.x * 1000) / 1000,
          Math.round(s.targetPos.y * 1000) / 1000,
          Math.round(s.targetPos.z * 1000) / 1000,
        ],
        stagingPos: [
          Math.round(prof.stagingPos.x * 1000) / 1000,
          Math.round(prof.stagingPos.y * 1000) / 1000,
          Math.round(prof.stagingPos.z * 1000) / 1000,
        ],
      };
    });
  }

  public getModeEntryProjections(): readonly ModeEntryScreenProjection[] {
    return this.computeModeEntryProjections();
  }

  public getPieceScreenTargets(): readonly PieceScreenTarget[] {
    const positions = this.entities.map((e) => e.pivot.position);
    const quaternions = this.entities.map((e) => e.pivot.quaternion);
    return this.disturbance.getPieceScreenTargets(
      this.clusterLayout,
      positions,
      quaternions,
      this.camera,
      this.canvasCssWidth || this.canvas.clientWidth,
      this.canvasCssHeight || this.canvas.clientHeight
    );
  }

  /**
   * Internal verification & testing helper: triggers ripple deconstruction directly from
   * a named piece's geometric center without requiring synthetic DOM coordinates.
   */
  public triggerDeconstructAtPiece(pieceId: string): boolean {
    if (this.wallState !== 'WALL_IDLE') return false;
    const entity = this.entities.find((e) => e.piece.id === pieceId);
    if (!entity) return false;
    this.startDeconstruction(entity, new THREE.Vector3(entity.baseX, entity.baseY, 0.5));
    return true;
  }

  /**
   * Controls whether WALL_DECONSTRUCTED automatically transitions into F1.3 CLUSTER_FORMING.
   * Default is true for seamless live UX; automated F1.2 regression tests may disable it
   * temporarily to inspect the intermediate WALL_DECONSTRUCTED pose directly.
   */
  public setAutoTransitionToCluster(enabled: boolean): void {
    this.autoTransitionToCluster = enabled;
  }

  /**
   * Starts F1.3 Hollow Rounded Cube cluster formation seamlessly from every piece's
   * live runtime position and quaternion (zero teleport, zero entity rebuild).
   */
  public startClusterForming(): boolean {
    if (this.wallState !== 'WALL_DECONSTRUCTED') return false;

    const clusterInputs = this.entities.map((entity) => ({
      piece: entity.piece,
      baseX: entity.baseX,
      baseY: entity.baseY,
      boundingRadius: entity.boundingRadius,
      currentPos: entity.pivot.position,
      currentQuat: entity.pivot.quaternion,
      currentEnvBoost: entity.envBoost,
    }));

    this.disturbance.reset(this.clusterRuntime);
    const reducedMotion = this.reducedMotionQuery.matches;
    this.clusterRuntime = buildClusterRuntimePlan(
      this.clusterLayout,
      clusterInputs,
      reducedMotion,
      this.currentCameraPullback,
      this.wallGroup.rotation.x,
      this.wallGroup.rotation.y,
      this.camera.position.x,
      this.camera.position.y
    );

    if (this.backPlaneMesh) {
      this.backPlaneMesh.material.opacity = 0;
      this.backPlaneMesh.visible = false;
    }

    this.setHoveredEntity(null);
    this.setWallState('CLUSTER_FORMING', this.choreography?.origin ?? null);
    return true;
  }

  /**
   * Starts a continuous, precision-damped Reverse Reconstruction animation from every
   * piece's live current 3D position and quaternion orientation back into the exact
   * F1.1 Rev.2/Rev.4 10×10 monolith wall. Works seamlessly from WALL_DECONSTRUCTED,
   * mid-flight during WALL_DECONSTRUCTING, mid-forming during CLUSTER_FORMING, and
   * during live 25s orbit in CLUSTER_IDLE; ignores repeated calls while active.
   */
  public reconstructToWall(): boolean {
    if (this.wallState === 'WALL_IDLE' || this.wallState === 'WALL_RECONSTRUCTING') {
      return false;
    }

    const fromMidFlight =
      this.wallState === 'WALL_DECONSTRUCTING' ||
      (this.wallState === 'CLUSTER_FORMING' &&
        this.unifiedTransition !== null &&
        this.unifiedTransition.elapsed < this.unifiedTransition.lastDeconstructEndSec);

    // Snapshot every piece's LIVE final pose (including any active F1.4 disturbance offset, F1.5 scale,
    // right-shifted panel pose, or Phase 2 perimeter pose) BEFORE clearing state — guaranteeing zero jump!
    const reconstructInputs = this.entities.map((entity) => {
      entity.reconstructStartScale = entity.pivot.scale.x;
      return {
        piece: entity.piece,
        baseX: entity.baseX,
        baseY: entity.baseY,
        baseZ: entity.baseZ,
        currentPos: entity.pivot.position,
        currentQuat: entity.pivot.quaternion,
        currentEnvBoost: entity.envBoost,
      };
    });

    // Cancel any active deconstruction, unified overlap, cluster orbit, F1.4 disturbance, F1.5, F1.6.1, L4/L5, LLM Studio, P2.1 & P2.3 state cleanly
    this.clearNarrativeStateForExit();
    this.abortEvolutionRequestsAndReset(true);
    this.abortLlmStudioRequestsAndReset(true);
    this.abortAndResetMatchSession();
    this.disturbance.reset(this.clusterRuntime);
    this.choreography = null;
    this.unifiedTransition = null;
    this.clusterRuntime = null;
    this.expansionPlan = null;
    this.returnPlan = null;
    this.phase2Plan = null;
    this.boardPlan = null;
    this.phase2CamFinishElapsedSec = 0;
    this.phase2CamFinishDurationSec = 0;
    this.boardVisuals.resetAndHide();
    this.cornerTelemetry.resetAndHide();
    this.peripheralPoseController.resetToRest();
    this.gameplayLayoutDebug.setMode('off');
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.selectedMode = null;
    this.confirmedMode = null;
    this.panelShiftProgress = 0;
    this.panelShiftTarget = 0;
    this.pointerDown = null;
    this.emitHiddenModeProjectionsIfNeeded();
    this.emitHiddenReturnHintIfNeeded();

    const reducedMotion = this.reducedMotionQuery.matches;
    this.environmentFoundation.extinguishToWall(reducedMotion);
    this.reconstruction = buildReverseReconstruction(
      reconstructInputs,
      reducedMotion,
      fromMidFlight
    );
    this.reconstructElapsed = 0;
    this.reconstructRunCount += 1;

    // Snapshot live camera position, lookAt target, pullback, wall tilt & backing-plate opacity for zero jump
    this.reconstructStartPullback = this.currentCameraPullback;
    this.reconstructStartWallRotX = this.wallGroup.rotation.x;
    this.reconstructStartWallRotY = this.wallGroup.rotation.y;
    this.reconstructStartCamPos.copy(this.camera.position);
    this.reconstructStartLookAt.copy(this.currentLookAt);
    this.reconstructStartBackOpacity = this.backPlaneMesh
      ? this.backPlaneMesh.visible
        ? this.backPlaneMesh.material.opacity
        : 0
      : 0;

    this.setHoveredEntity(null);
    this.setWallState('WALL_RECONSTRUCTING', null);
    return true;
  }

  /**
   * Internal engineering reset (for automated test setup & clean disposal only).
   * Immediately restores the exact initial 10×10 wall state using the same
   * persistent entity pool without animation. Never bound as the default user reset.
   */
  public resetToWallImmediate(): void {
    this.clearNarrativeStateForExit();
    this.abortEvolutionRequestsAndReset(true);
    this.abortLlmStudioRequestsAndReset(true);
    this.abortAndResetMatchSession();
    this.environmentFoundation.resetImmediateToWall();
    this.disturbance.reset(this.clusterRuntime);
    this.choreography = null;
    this.deconstructElapsed = 0;
    this.unifiedTransition = null;
    this.clusterRuntime = null;
    this.expansionPlan = null;
    this.returnPlan = null;
    this.phase2Plan = null;
    this.boardPlan = null;
    this.phase2CamFinishElapsedSec = 0;
    this.phase2CamFinishDurationSec = 0;
    this.boardVisuals.resetAndHide();
    this.cornerTelemetry.resetAndHide();
    this.peripheralPoseController.resetToRest();
    this.gameplayLayoutDebug.setMode('off');
    this.hoveredModeEntryId = null;
    this.returnZoneHovered = false;
    this.returnZoneHoverAmount = 0;
    this.selectedMode = null;
    this.confirmedMode = null;
    this.panelShiftProgress = 0;
    this.panelShiftTarget = 0;
    this.expandedLiveTime = 0;
    this.reconstruction = null;
    this.reconstructElapsed = 0;
    this.currentCameraPullback = 0;
    this.pointerDown = null;
    this.inspectionPaused = false;
    this.inspectionOrbitAngleRad = null;
    this.timelineMode = 'idle';
    this.timelineOriginPieceId = null;
    this.timelineFirstFormStartMs = null;
    this.timelineLastDeconstructEndMs = null;
    this.timelineFirstShellArriveMs = null;
    this.timelineLastShellArriveMs = null;
    this.timelineClusterIdleStartMs = null;
    this.timelineWaitingCount = this.entities.length;
    this.timelineDeconstructingCount = 0;
    this.timelineFormingCount = 0;
    this.timelineOrbitingCount = 0;
    for (const anchor of this.modeEntryAnchors) {
      this.entryHoverAmounts.set(anchor.pieceId, 0);
      this.entryHoverSwayTime.set(anchor.pieceId, 0);
      this.entrySelectedEmphasis.set(anchor.pieceId, 0);
    }
    this.emitHiddenModeProjectionsIfNeeded();
    this.emitHiddenReturnHintIfNeeded();

    this.smoothPointer.set(0, 0);
    this.targetPointer.set(0, 0);
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    this.camera.position.set(0, 0, this.baseCameraZ);
    this.currentLookAt.set(0, 0, 0.25);
    this.camera.lookAt(this.currentLookAt);

    if (this.backPlaneMesh) {
      this.backPlaneMesh.visible = true;
      this.backPlaneMesh.material.opacity = 1;
    }

    for (const entity of this.entities) {
      entity.liftZ = 0;
      entity.velZ = 0;
      entity.tiltX = 0;
      entity.velTiltX = 0;
      entity.tiltY = 0;
      entity.velTiltY = 0;
      entity.envBoost = 0;
      entity.reconstructStartScale = 1;

      entity.pivot.position.set(entity.baseX, entity.baseY, entity.baseZ);
      entity.pivot.quaternion.identity();
      entity.pivot.scale.setScalar(1);
      entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
      entity.bodyMesh.material.emissive.setScalar(0);
      if (entity.inlay) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
        entity.inlay.mesh.material.envMapIntensity = entity.inlay.baseEnvIntensity;
      }
    }

    this.setHoveredEntity(null);
    this.introProgress = 1;
    this.heroTypoOpacity = 1;
    this.heroTypoFloatSec = 0;
    this.heroTypoReentering = false;
    this.heroTypoWasActive = true;
    this.setWallState('WALL_IDLE', null);
    this.emitHeroTypographyFrame();
  }

  /** @deprecated Prefer reconstructToWall() for smooth user reset or resetToWallImmediate() for tests. */
  public resetToWall(): void {
    this.resetToWallImmediate();
  }

  /**
   * Exposes the current spatial pose of all N entities for F1.3 handoff and automated verification.
   */
  public getSpatialSnapshot(): readonly PieceSpatialSnapshot[] {
    return this.entities.map((entity) => ({
      id: entity.piece.id,
      cellCount: entity.piece.cells.length,
      materialTier: entity.piece.materialTier,
      reliefTier: entity.piece.reliefTier,
      boundingRadius: entity.boundingRadius,
      wallPosition: [entity.baseX, entity.baseY, entity.baseZ],
      currentPosition: [
        entity.pivot.position.x,
        entity.pivot.position.y,
        entity.pivot.position.z,
      ],
      currentRotation: [
        entity.pivot.rotation.x,
        entity.pivot.rotation.y,
        entity.pivot.rotation.z,
      ],
      currentQuaternion: [
        entity.pivot.quaternion.x,
        entity.pivot.quaternion.y,
        entity.pivot.quaternion.z,
        entity.pivot.quaternion.w,
      ],
    }));
  }

  public getState(): WallState {
    return this.wallState;
  }

  private handleResize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height) return;

    this.canvasCssWidth = width;
    this.canvasCssHeight = height;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.layeredDof.resize(width, height, dpr);
    this.materialDestruction.setViewportMetrics(height, dpr, this.camera.fov);

    const aspect = width / height;
    this.camera.aspect = aspect;

    // Frame the 10×10 square monolith as an immersive Facet-Glass-scale centerpiece (F1.1 Rev.2 baseline)
    const wallExtent = BOARD_SIZE * CELL_SIZE;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const targetFillRatio = aspect < 1 ? 0.84 : 0.855;
    const distForHeight = wallExtent / (2 * Math.tan(vFovRad / 2) * targetFillRatio);
    const distForWidth =
      wallExtent / (2 * Math.tan(vFovRad / 2) * aspect * Math.min(0.88, targetFillRatio));

    this.baseCameraZ = Math.max(distForHeight, distForWidth) + FRONT_RELIEF_OFFSET_Z;
    this.clusterCameraZ = solveClusterCameraDistance(
      this.clusterLayout,
      this.camera.fov,
      aspect
    );

    if (this.phase2Plan) {
      computeGameplayCameraFraming(
        aspect,
        this.phase2Plan.targetCamPos,
        this.phase2Plan.targetLookAt
      );
    }

    if (this.terminalPlan) {
      this.terminalPlan.handleResize(aspect, this.camera.fov);
    }

    if (
      (this.wallState === 'CLUSTER_IDLE' ||
        this.wallState === 'CLUSTER_EXPANDING' ||
        this.wallState === 'CLUSTER_EXPANDED' ||
        this.wallState === 'MODE_RETURNING' ||
        this.wallState === 'MODE_PANEL_OPEN' ||
        this.wallState === 'EVOLUTION_SCAN_ENTER' ||
        this.wallState === 'EVOLUTION_LAB' ||
        this.wallState === 'EVOLUTION_SCAN_EXIT' ||
        this.wallState === 'EVOLUTION_HANDOFF' ||
        this.wallState === 'LLM_SCAN_ENTER' ||
        this.wallState === 'LLM_STUDIO' ||
        this.wallState === 'LLM_SCAN_EXIT' ||
        this.wallState === 'LLM_HANDOFF') &&
      this.baseCameraZ > 0
    ) {
      this.currentCameraPullback = this.clusterCameraZ / this.baseCameraZ - 1;
      this.camera.position.set(0, 0, this.clusterCameraZ);
      this.currentLookAt.set(0, 0, 0);
      this.camera.lookAt(this.currentLookAt);
    } else if (
      this.wallState === 'TERMINAL_ASCENSION'
    ) {
      // Preserve live continuous flyby trajectory & safety envelope across mid-animation resize
    } else if (
      (this.wallState === 'RESULT_TRANSITION' ||
        this.wallState === 'RESULT_IDLE' ||
        this.wallState === 'RESULT_EXIT_TRANSITION') &&
      this.terminalPlan
    ) {
      const targetZ =
        this.wallState === 'RESULT_EXIT_TRANSITION'
          ? this.terminalPlan.liveCamPos.z
          : this.terminalPlan.resultCameraZ;
      this.camera.position.set(0, 0, targetZ);
      this.currentLookAt.set(0, 0, 0);
      this.camera.lookAt(this.currentLookAt);
    } else if (
      this.wallState === 'PHASE2_HANDOFF' ||
      this.wallState === 'BOARD_CONSTRUCTING' ||
      this.wallState === 'BOARD_STANDBY' ||
      this.wallState === 'RESONANCE_BOOT' ||
      this.wallState === 'OPTICAL_FABRICATION' ||
      this.wallState === 'GAME_READY'
    ) {
      computeGameplayCameraFraming(aspect, this.camera.position, this.currentLookAt);
      this.camera.lookAt(this.currentLookAt);
    } else {
      this.camera.position.z = this.baseCameraZ * (1 + this.currentCameraPullback);
    }
    this.camera.updateProjectionMatrix();
    if (this.humanPlacement.pointerId !== null && this.pointerCssX !== null && this.pointerCssY !== null) {
      this.pointerNdc.set(this.pointerCssX / width * 2 - 1, 1 - this.pointerCssY / height * 2);
      this.updateHumanDrag(this.pointerCssX <= width && this.pointerCssY <= height);
    }
  }


  private prepareNarrativeShaders(): void {
    const reducedMotion = this.reducedMotionQuery.matches;
    if (reducedMotion ? this.reducedMotionShadersSubmitted : this.narrativeShadersSubmitted) return;
    if (reducedMotion) {
      // Reduced motion can reach the gallery before the normal deconstruction warm-up window.
      if (document.visibilityState !== 'visible' || this.wallState !== 'WALL_IDLE') return;
    } else if (this.wallState !== 'WALL_DECONSTRUCTING' &&
      this.wallState !== 'CLUSTER_FORMING' && this.wallState !== 'CLUSTER_IDLE') return;
    if (!this.narrativeShaderMeshes) {
      if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) {
        this.narrativeShadersSubmitted = true;
        this.reducedMotionShadersSubmitted = true;
        return;
      }
      this.narrativeShaderMeshes = new THREE.Group();
      for (const { bodyMesh } of this.entities) {
        this.narrativeShaderMeshes.add(new THREE.Mesh(bodyMesh.geometry, bodyMesh.material));
      }
    }

    const submitted = this.environmentFoundation.precompileNextNarrativeVariant(
      this.renderer, this.camera, this.narrativeShaderMeshes,
      compile => this.layeredDof.precompileBackground(this.renderer, compile), reducedMotion
    );
    if (!submitted) return;
    this.narrativeShadersSubmitted = true;
    if (reducedMotion) this.reducedMotionShadersSubmitted = true;
    this.narrativeShaderMeshes = null;
  }

  private prepareXRayShaders(): void {
    const gameplay = this.wallState === 'BOARD_CONSTRUCTING' || this.wallState === 'BOARD_STANDBY' ||
      this.wallState === 'RESONANCE_BOOT' ||
      this.wallState === 'OPTICAL_FABRICATION' || this.wallState === 'GAME_READY';
    if (!gameplay || (this.confirmedMode !== 'q_learning' && this.confirmedMode !== 'llm')) {
      this.xrayWarmState = null;
      this.xrayWarmQueue.length = 0;
      this.xrayScreenQueue.length = 0;
      this.xrayPostPass.releaseWarmupTarget();
      return;
    }
    if (this.xrayController.isActive() || document.visibilityState !== 'visible' ||
      !this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    if (!this.xrayWarmComposite) {
      this.xrayPostPass.precompileComposite(this.renderer);
      this.xrayWarmComposite = true;
      return;
    }
    if (this.xrayWarmState !== this.wallState) {
      this.xrayWarmState = this.wallState;
      const add = (object: THREE.Object3D, screen = false) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
        if (!this.xrayWarmObjects.has(object) && !this.xrayWarmQueue.includes(object)) this.xrayWarmQueue.push(object);
        if (screen && !this.xrayScreenObjects.has(object) && !this.xrayScreenQueue.includes(object)) this.xrayScreenQueue.push(object);
      };
      this.boardVisuals.group.traverse(object => add(object));
      for (const cell of this.humanPlacement.group.children) {
        if (cell instanceof THREE.InstancedMesh) add(cell, true);
      }
      this.opticalFabrication.group.traverse(object => {
        if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshPhysicalMaterial) {
          this.xrayFabricationBodies.add(object);
        }
        add(object, true);
      });
      this.scene.traverseVisible(object => add(object));
    }
    if (this.xrayScreenQueue.length > 0) {
      for (const object of this.xrayScreenQueue.splice(0, 6)) {
        this.compileXRayObject(object);
        this.xrayScreenObjects.add(object);
      }
    } else if (this.xrayWarmQueue.length > 0) {
      const objects = this.xrayWarmQueue.splice(0, 6);
      this.xrayPostPass.precompileScene(this.renderer, () => {
        for (const object of objects) {
          this.compileXRayObject(object);
          this.xrayWarmObjects.add(object);
        }
      });
    }
  }

  private compileXRayObject(object: THREE.Object3D): void {
    this.renderer.compile(object, this.camera, this.scene);
    if (!(object instanceof THREE.Mesh) || !this.xrayFabricationBodies.has(object) || !object.material.transparent) return;

    // Fabricated PBR candidates become opaque just before GAME_READY; both outputs need that key.
    object.material.transparent = false;
    try {
      this.renderer.compile(object, this.camera, this.scene);
    } finally {
      object.material.transparent = true;
      object.material.needsUpdate = true;
    }
  }

  private startLoop(): void {
    if (this.rafId || this.disposed) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt)) * this.timeScale;

      if (rawDt > 0.001 && rawDt < 0.5) {
        this.fpsSamples.push(1 / rawDt);
        if (this.fpsSamples.length > 45) this.fpsSamples.shift();
        const avg =
          this.fpsSamples.reduce((acc, v) => acc + v, 0) / this.fpsSamples.length;
        this.currentFps = Math.round(avg);
      }

      this.stepSimulation(dt);
      const initializationFeedbackWasVisible = this.initializeFeedback.mesh.visible;
      this.initializeFeedback.update(now, this.wallState === 'GAME_READY' &&
        !this.xrayController.isActive() && !this.clearAnimating && !this.terminalLifecycle.isDraining());
      if (initializationFeedbackWasVisible && !this.initializeFeedback.mesh.visible) this.publishMatchSession();
      if (
        this.wallState === 'CLUSTER_IDLE' &&
        this.activeDofStrength > 0.002 &&
        this.activeHeroIndex >= 0 &&
        this.activeHeroIndex < this.entities.length
      ) {
        const heroEntity = this.entities[this.activeHeroIndex];
        this.bgPivotScratch.length = 0;
        for (let i = 0; i < this.entities.length; i++) {
          if (i !== this.activeHeroIndex) {
            this.bgPivotScratch.push(this.entities[i].pivot);
          }
        }
        const dofStats = this.layeredDof.render({
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          heroRoot: heroEntity.pivot,
          backgroundRoots: this.bgPivotScratch,
          opticalGroup: this.environmentFoundation.getOpticalGroup(),
          heroKeyLight: this.environmentFoundation.getHeroCloseSpot(),
          dofStrength: this.activeDofStrength,
          blurRadiusPx: this.activeDofBlurRadiusPx,
        });
        this.lastFrameDrawCalls = dofStats.drawCalls;
        this.lastFrameTriangles = dofStats.triangles;
      } else if (this.xrayController.isActive()) {
        const xState = this.xrayController.getState();
        const xStats = this.xrayPostPass.render({
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          mode: xState === 'EXITING_XRAY' ? 'collapse' : 'scan',
          progress: xState === 'XRAY' ? 1 : this.xrayController.getTransitionProgress(),
          reducedMotion: this.reducedMotionQuery.matches,
          timeSec: this.xrayClockSec,
          collapseSeed: this.xrayController.getCollapseSeed(),
          viewportCssWidth: this.canvasCssWidth || this.canvas.clientWidth || 1440,
        });
        this.lastFrameDrawCalls = xStats.drawCalls;
        this.lastFrameTriangles = xStats.triangles;
      } else {
        const transparentForHeroTypo =
          this.heroTypoOpacity > 0.002 &&
          (this.wallState === 'WALL_IDLE' ||
            this.wallState === 'WALL_DECONSTRUCTING' ||
            this.wallState === 'WALL_RECONSTRUCTING');
        if (transparentForHeroTypo) {
          const savedBg = this.scene.background;
          this.scene.background = null;
          this.renderer.setClearColor(0x08080a, 0);
          this.renderer.render(this.scene, this.camera);
          this.scene.background = savedBg;
          this.renderer.setClearColor(0x08080a, 1);
        } else {
          this.renderer.render(this.scene, this.camera);
        }
        this.lastFrameDrawCalls = this.renderer.info.render.calls;
        this.lastFrameTriangles = this.renderer.info.render.triangles;
      }
      this.prepareNarrativeShaders();
      this.prepareXRayShaders();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(dt: number): void {
    this.envMacroCenterActive = null;
    this.envTargetRadiusOverride = null;
    if (this.wallState !== 'CLUSTER_IDLE') {
      this.activeDofStrength = 0;
      this.activeDofBlurRadiusPx = 0;
      this.activeHeroIndex = -1;
      this.environmentFoundation.setHeroCloseLight(null, 0);
      if (this.lastNarrativeFrameActive) {
        this.lastNarrativeFrameActive = false;
        this.onNarrativeFrame?.({
          active: false,
          progress: 0,
          act: 'COMPACT_CUBE',
          reducedMotion: this.reducedMotionQuery.matches,
        });
      }
    }

    if (this.wallState === 'WALL_IDLE') {
      this.stepWallIdle(dt);
    } else if (
      (this.wallState === 'WALL_DECONSTRUCTING' || this.wallState === 'CLUSTER_FORMING') &&
      this.unifiedTransition
    ) {
      this.stepUnifiedClusterTransition(dt);
    } else if (this.wallState === 'WALL_DECONSTRUCTING') {
      this.stepRippleDeconstruction(dt);
    } else if (this.wallState === 'CLUSTER_FORMING') {
      this.stepClusterForming(dt);
    } else if (this.wallState === 'CLUSTER_IDLE') {
      this.stepClusterIdle(dt);
    } else if (this.wallState === 'CLUSTER_EXPANDING') {
      this.stepClusterExpanding(dt);
    } else if (this.wallState === 'CLUSTER_EXPANDED' || this.wallState === 'MODE_PANEL_OPEN') {
      this.stepClusterExpandedAndPanel(dt);
    } else if (
      this.wallState === 'EVOLUTION_SCAN_ENTER' ||
      this.wallState === 'EVOLUTION_LAB' ||
      this.wallState === 'EVOLUTION_SCAN_EXIT'
    ) {
      this.stepEvolutionScanAndLab(dt);
    } else if (this.wallState === 'EVOLUTION_HANDOFF') {
      this.stepEvolutionHandoff(dt);
    } else if (
      this.wallState === 'LLM_SCAN_ENTER' ||
      this.wallState === 'LLM_STUDIO' ||
      this.wallState === 'LLM_SCAN_EXIT'
    ) {
      this.stepLlmScanAndStudio(dt);
    } else if (this.wallState === 'LLM_HANDOFF') {
      this.stepLlmHandoff(dt);
    } else if (this.wallState === 'MODE_RETURNING') {
      this.stepModeReturning(dt);
    } else if (this.wallState === 'PHASE2_TRANSITIONING') {
      this.stepPhase2Transitioning(dt);
    } else if (this.wallState === 'PHASE2_HANDOFF') {
      this.stepPhase2Handoff(dt);
    } else if (this.wallState === 'BOARD_CONSTRUCTING') {
      this.stepBoardConstructing(dt);
    } else if (this.wallState === 'BOARD_STANDBY') {
      this.stepBoardStandby(dt);
    } else if (this.wallState === 'RESONANCE_BOOT') {
      this.stepResonanceBoot(dt);
    } else if (this.wallState === 'OPTICAL_FABRICATION') {
      this.stepOpticalFabrication(dt);
    } else if (this.wallState === 'GAME_READY') {
      this.stepGameReady(dt);
    } else if (this.wallState === 'TERMINAL_ASCENSION') {
      this.stepTerminalAscension(dt);
    } else if (this.wallState === 'RESULT_TRANSITION') {
      this.stepResultTransition(dt);
    } else if (this.wallState === 'RESULT_IDLE') {
      this.stepResultIdle(dt);
    } else if (this.wallState === 'RESULT_EXIT_TRANSITION') {
      this.stepResultExitTransition(dt);
    } else if (this.wallState === 'WALL_RECONSTRUCTING') {
      this.stepReverseReconstruction(dt);
    }
    // WALL_DECONSTRUCTED holds its exact pose only when autoTransitionToCluster is disabled for F1.2 testing

    // F1.6.0 / Rev.1 + F1.6.1 Dark Material Universe: single-loop decoupled environment lighting, depth & tracking step
    this.environmentFoundation.step(
      dt,
      this.entityPositionRefs,
      this.entityBoundingRadii,
      this.envMacroCenterActive,
      this.camera.position,
      this.reducedMotionQuery.matches,
      this.envTargetRadiusOverride
    );

    // MC-014A: Single-loop R2-D homepage typography lifecycle & float step (zero extra RAF, zero work outside homepage)
    this.stepHeroTypography(dt);
  }

  private emitHeroTypographyFrame(): void {
    this.onHeroTypographyFrame?.({
      visible: this.heroTypoOpacity > 0.002,
      opacity: this.heroTypoOpacity,
      floatTimeSec: this.heroTypoFloatSec,
      reducedMotion: this.reducedMotionQuery.matches,
      wallState: this.wallState,
    });
  }

  private stepHeroTypography(dt: number): void {
    const reducedMotion = this.reducedMotionQuery.matches;

    if (this.wallState === 'WALL_IDLE') {
      this.heroTypoReentering = false;
      if (reducedMotion) {
        this.heroTypoOpacity = 1;
      } else if (this.introProgress < 1) {
        // Settle cleanly behind the monolith once canvas fade-in is established (prevents bleed-through)
        this.heroTypoOpacity = smoothstep(0.32, 0.96, this.introProgress);
      } else if (this.heroTypoOpacity < 1) {
        this.heroTypoOpacity = Math.min(1, this.heroTypoOpacity + dt / 0.28);
      }

      if (!reducedMotion) {
        this.heroTypoFloatSec += dt;
      }

      this.heroTypoWasActive = this.heroTypoOpacity > 0.002;
      this.emitHeroTypographyFrame();
      return;
    }

    if (this.wallState === 'WALL_DECONSTRUCTING') {
      this.heroTypoReentering = false;
      const exitDur = reducedMotion ? 0.1 : 0.24;
      if (this.heroTypoOpacity > 0) {
        this.heroTypoOpacity = Math.max(0, this.heroTypoOpacity - dt / exitDur);
      }
      if (!reducedMotion && this.heroTypoOpacity > 0.002) {
        this.heroTypoFloatSec += dt;
      }
      if (this.heroTypoOpacity > 0.002 || this.heroTypoWasActive) {
        this.heroTypoWasActive = this.heroTypoOpacity > 0.002;
        this.emitHeroTypographyFrame();
      }
      return;
    }

    if (this.wallState === 'WALL_RECONSTRUCTING') {
      const recon = this.reconstruction;
      const globalP =
        recon && recon.totalDuration > 0
          ? THREE.MathUtils.clamp(this.reconstructElapsed / recon.totalDuration, 0, 1)
          : 0;
      if (globalP >= 0.84) {
        if (!this.heroTypoReentering) {
          this.heroTypoReentering = true;
          this.heroTypoFloatSec = 0;
        }
        this.heroTypoOpacity = reducedMotion ? 1 : smoothstep(0.84, 1.0, globalP);
        if (!reducedMotion) {
          this.heroTypoFloatSec += dt;
        }
      } else {
        this.heroTypoReentering = false;
        if (this.heroTypoOpacity > 0) {
          this.heroTypoOpacity = Math.max(0, this.heroTypoOpacity - dt / 0.18);
        }
      }
      if (this.heroTypoOpacity > 0.002 || this.heroTypoWasActive) {
        this.heroTypoWasActive = this.heroTypoOpacity > 0.002;
        this.emitHeroTypographyFrame();
      }
      return;
    }

    // All non-homepage states (CLUSTER_*, MODE_*, EVOLUTION_*, BOARD_*, GAME_READY, XRAY, TERMINAL_*, RESULT_*):
    // strictly hidden with zero per-frame work.
    this.heroTypoReentering = false;
    if (this.heroTypoOpacity !== 0 || this.heroTypoWasActive) {
      this.heroTypoOpacity = 0;
      this.heroTypoWasActive = false;
      this.emitHeroTypographyFrame();
    }
  }

  private stepWallIdle(dt: number): void {
    const reduceMotion = this.reducedMotionQuery.matches;

    // Subtle one-time monolith settle entrance (scale 0.965 -> 1.0 over 0.95s, expo-out)
    if (this.introProgress < 1) {
      this.introProgress = Math.min(1, this.introProgress + dt / 0.95);
    }
    const introEase =
      this.introProgress >= 1 ? 1 : 1 - Math.pow(2, -10 * this.introProgress);
    const introScale = reduceMotion ? 1 : 0.965 + 0.035 * introEase;
    this.wallGroup.scale.setScalar(introScale);

    // Damped global wall tilt & gentle camera parallax
    const pointerLerp = reduceMotion ? 1 : 1 - Math.exp(-dt * 6.5);
    const targetX = reduceMotion ? 0 : this.targetPointer.x;
    const targetY = reduceMotion ? 0 : this.targetPointer.y;
    this.smoothPointer.x += (targetX - this.smoothPointer.x) * pointerLerp;
    this.smoothPointer.y += (targetY - this.smoothPointer.y) * pointerLerp;

    this.wallGroup.rotation.y = this.smoothPointer.x * WALL_TILT_Y_RAD;
    this.wallGroup.rotation.x = -this.smoothPointer.y * WALL_TILT_X_RAD;

    this.currentCameraPullback = 0;
    this.camera.position.x = this.smoothPointer.x * CAMERA_PARALLAX_X;
    this.camera.position.y = this.smoothPointer.y * CAMERA_PARALLAX_Y;
    this.camera.position.z = this.baseCameraZ;
    this.currentLookAt.set(0, 0, 0.25);
    this.camera.lookAt(this.currentLookAt);

    // Sub-stepped second-order spring physics for hovered piece lift & tip
    const subSteps = 4;
    const h = dt / subSteps;
    const envLerp = 1 - Math.exp(-dt * 10);

    for (const entity of this.entities) {
      const isHovered = !reduceMotion && entity === this.hoveredEntity;
      const targetLiftZ = isHovered ? HOVER_LIFT_Z : 0;
      const targetTiltX = isHovered ? this.hoverLocalOffset.y * HOVER_TIP_RAD : 0;
      const targetTiltY = isHovered ? -this.hoverLocalOffset.x * HOVER_TIP_RAD : 0;
      const targetBoost = isHovered ? 1 : 0;

      if (reduceMotion) {
        entity.liftZ = 0;
        entity.tiltX = 0;
        entity.tiltY = 0;
      } else {
        for (let s = 0; s < subSteps; s++) {
          const az = (targetLiftZ - entity.liftZ) * SPRING_K - entity.velZ * SPRING_C;
          entity.velZ += az * h;
          entity.liftZ += entity.velZ * h;

          const ax = (targetTiltX - entity.tiltX) * SPRING_K - entity.velTiltX * SPRING_C;
          entity.velTiltX += ax * h;
          entity.tiltX += entity.velTiltX * h;

          const ay = (targetTiltY - entity.tiltY) * SPRING_K - entity.velTiltY * SPRING_C;
          entity.velTiltY += ay * h;
          entity.tiltY += entity.velTiltY * h;
        }
      }

      entity.pivot.position.set(entity.baseX, entity.baseY, entity.baseZ + entity.liftZ);
      entity.pivot.rotation.set(entity.tiltX, entity.tiltY, 0);

      entity.envBoost += (targetBoost - entity.envBoost) * envLerp;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + entity.envBoost * 0.68);
      entity.bodyMesh.material.emissive.setScalar(entity.envBoost * 0.032);
    }
  }

  /**
   * F1.3 Rev.1 unified single-controller transition:
   * Drives per-piece overlapping wave deconstruction -> C1 Hermite/SO(3) forming -> live orbital docking
   * alongside a single continuous camera curve from baseCameraZ -> clusterCameraZ (FOV = 26°).
   */
  private stepUnifiedClusterTransition(dt: number): void {
    const unified = this.unifiedTransition;
    const cluster = this.clusterRuntime;
    if (!unified || !cluster) return;

    unified.elapsed = Math.min(unified.totalDurationSec, unified.elapsed + dt);
    const elapsed = unified.elapsed;
    const globalP =
      unified.totalDurationSec > 0
        ? THREE.MathUtils.clamp(elapsed / unified.totalDurationSec, 0, 1)
        : 1;

    // Smoothly awaken continuous 25s orbital velocity across the overlapping transition
    if (!unified.reducedMotion) {
      const awakenStart = unified.totalDurationSec * CLUSTER_CONFIG.unifiedOrbitAwakenStartRatio;
      const awakenEnd = unified.totalDurationSec * CLUSTER_CONFIG.unifiedOrbitAwakenEndRatio;
      const orbitRamp = smoothstep(awakenStart, awakenEnd, elapsed);
      cluster.orbitAngle += ORBIT_ANGULAR_SPEED * orbitRamp * dt;
      cluster.microTime += dt;
    }
    cluster.formElapsed = Math.max(0, elapsed - unified.firstHandoffSec);

    // Fade recessed backing plate smoothly out during early wave release
    if (this.backPlaneMesh) {
      const fadeEnd = unified.reducedMotion ? 0.16 : 0.42;
      const opacity = 1 - smoothstep(0.05, fadeEnd, elapsed);
      this.backPlaneMesh.material.opacity = opacity;
      this.backPlaneMesh.visible = opacity > 0.01;
    }

    // Relax pre-click hover tilt & parallax back to centered architectural vantage along one curve
    const relaxDuration = unified.reducedMotion ? 0.22 : 0.65;
    const relaxT = smoothstep(0, relaxDuration, elapsed);
    this.wallGroup.rotation.x = unified.startWallRotX * (1 - relaxT);
    this.wallGroup.rotation.y = unified.startWallRotY * (1 - relaxT);
    this.camera.position.x = unified.startCamX * (1 - relaxT);
    this.camera.position.y = unified.startCamY * (1 - relaxT);

    // Single continuous C2 camera curve directly from baseCameraZ -> clusterCameraZ (zero plateau/re-kick)
    const targetPullback = this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
    const camCurve = evaluateUnifiedCameraProgress(globalP, unified.reducedMotion);
    this.currentCameraPullback = targetPullback * camCurve;
    this.camera.position.z = this.baseCameraZ * (1 + this.currentCameraPullback);
    this.currentLookAt.set(0, 0, 0.25 * (1 - camCurve));
    this.camera.lookAt(this.currentLookAt);

    // Evaluate all N pieces via ONE unified C1 controller (zero dual-system fighting)
    let waitingCount = 0;
    let deconstructingCount = 0;
    let formingCount = 0;
    let orbitingCount = 0;

    const { slots, orbitAxis } = cluster.layout;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const { phase, envBoost } = evaluateUnifiedTransitionPiece(
        slots[i],
        unified.tracks[i],
        cluster.perturbations[i],
        orbitAxis,
        cluster.orbitAngle,
        cluster.microTime,
        elapsed,
        unified.reducedMotion,
        this.scratchVec3,
        this.scratchQuat
      );

      if (phase === 'waiting') waitingCount += 1;
      else if (phase === 'deconstructing') deconstructingCount += 1;
      else if (phase === 'forming') formingCount += 1;
      else orbitingCount += 1;

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.48);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.02);
    }

    // Record true empirical frame timestamps (wall-clock ms relative to exact click trigger)
    const nowElapsedMs = Math.max(0, performance.now() - this.transitionClickWallMs);
    this.timelineWaitingCount = waitingCount;
    this.timelineDeconstructingCount = deconstructingCount;
    this.timelineFormingCount = formingCount;
    this.timelineOrbitingCount = orbitingCount;

    // F1.6.0 Progressive Lighting Reveal (Option B): trigger cleanly near ~85% cluster formation
    // so gallery lighting naturally overlaps final sculpture docking without pausing motion.
    const formDurationSec = Math.max(0.001, unified.totalDurationSec - unified.firstHandoffSec);
    const formProgress = THREE.MathUtils.clamp(
      (elapsed - unified.firstHandoffSec) / formDurationSec,
      0,
      1
    );
    this.envMacroCenterScratch.set(0, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    if (
      formProgress >=
      ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.revealTriggerFormProgress
    ) {
      this.environmentFoundation.triggerProgressiveReveal(unified.reducedMotion);
    }

    if (this.timelineFirstFormStartMs === null && formingCount + orbitingCount > 0) {
      this.timelineFirstFormStartMs = nowElapsedMs;
      this.setWallState('CLUSTER_FORMING', this.choreography?.origin ?? null);
    }
    if (
      this.timelineLastDeconstructEndMs === null &&
      waitingCount === 0 &&
      deconstructingCount === 0
    ) {
      this.timelineLastDeconstructEndMs = nowElapsedMs;
    }
    if (this.timelineFirstShellArriveMs === null && orbitingCount > 0) {
      this.timelineFirstShellArriveMs = nowElapsedMs;
    }
    if (
      this.timelineLastShellArriveMs === null &&
      orbitingCount === this.entities.length
    ) {
      this.timelineLastShellArriveMs = nowElapsedMs;
    }

    if (elapsed >= unified.totalDurationSec) {
      if (this.timelineLastDeconstructEndMs === null) {
        this.timelineLastDeconstructEndMs = nowElapsedMs;
      }
      if (this.timelineLastShellArriveMs === null) {
        this.timelineLastShellArriveMs = nowElapsedMs;
      }
      this.timelineClusterIdleStartMs = nowElapsedMs;
      this.unifiedTransition = null;
      this.setWallState('CLUSTER_IDLE', null);
    }
  }

  private stepRippleDeconstruction(dt: number): void {
    const choreo = this.choreography;
    if (!choreo) return;

    this.deconstructElapsed = Math.min(
      choreo.totalDuration,
      this.deconstructElapsed + dt
    );
    const elapsed = this.deconstructElapsed;
    const globalP =
      choreo.totalDuration > 0 ? THREE.MathUtils.clamp(elapsed / choreo.totalDuration, 0, 1) : 1;

    // Fade recessed backing plate smoothly out during early wave release
    if (this.backPlaneMesh) {
      const fadeEnd = choreo.reducedMotion ? 0.16 : 0.48;
      const opacity = 1 - smoothstep(0.06, fadeEnd, elapsed);
      this.backPlaneMesh.material.opacity = opacity;
      this.backPlaneMesh.visible = opacity > 0.01;
    }

    // Smoothly relax pre-click hover tilt & parallax back to centered architectural vantage
    const relaxDuration = choreo.reducedMotion ? 0.2 : 0.72;
    const relaxT = smoothstep(0, relaxDuration, elapsed);
    this.wallGroup.rotation.x = this.deconstructStartWallRotX * (1 - relaxT);
    this.wallGroup.rotation.y = this.deconstructStartWallRotY * (1 - relaxT);
    this.camera.position.x = this.deconstructStartCamX * (1 - relaxT);
    this.camera.position.y = this.deconstructStartCamY * (1 - relaxT);

    // Synchronized camera breathing pullback (front-loaded smoothly so corner waves stay framed, FOV strictly 26°)
    const smoothStart = smoothstep(0, 0.16, globalP);
    const expoPull = 1 - Math.pow(1 - globalP, 2.45);
    const camCurve = choreo.reducedMotion
      ? smoothstep(0, 1, globalP)
      : smoothstep(0, 1, globalP) * (1 - smoothStart) + expoPull * smoothStart;
    const pullbackScale = choreo.reducedMotion
      ? CAMERA_PULLBACK_RATIO * 0.65
      : CAMERA_PULLBACK_RATIO;
    this.currentCameraPullback = pullbackScale * camCurve;
    this.camera.position.z = this.baseCameraZ * (1 + this.currentCameraPullback);
    this.camera.lookAt(0, 0, 0.25);

    // Update all N rigid polyomino pieces along their individual distance-delayed 3D arcs
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const plan = choreo.plans[i];

      const { envBoost } = evaluatePieceDeconstruction(
        plan,
        elapsed,
        choreo.reducedMotion,
        this.scratchVec3,
        this.scratchEuler
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.rotation.copy(this.scratchEuler);
      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.52);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.022);
    }

    if (elapsed >= choreo.totalDuration) {
      this.setWallState('WALL_DECONSTRUCTED', choreo.origin);
      if (this.autoTransitionToCluster) {
        this.startClusterForming();
      }
    }
  }

  private stepClusterForming(dt: number): void {
    const cluster = this.clusterRuntime;
    if (!cluster) return;

    cluster.formElapsed = Math.min(cluster.formTotalDuration, cluster.formElapsed + dt);
    const formP =
      cluster.formTotalDuration > 0
        ? THREE.MathUtils.clamp(cluster.formElapsed / cluster.formTotalDuration, 0, 1)
        : 1;

    // Smoothly awaken continuous 25s orbital velocity during forming so handoff into CLUSTER_IDLE has zero seam
    if (!cluster.reducedMotion) {
      const orbitRamp = smoothstep(0.1, 0.92, formP);
      cluster.orbitAngle += ORBIT_ANGULAR_SPEED * orbitRamp * dt;
      cluster.microTime += dt;
    }

    // Relax any residual wall tilt / camera XY parallax to exact centered sculpture framing
    const centerT = quinticEase(Math.min(1, formP * 1.4));
    this.wallGroup.rotation.x = cluster.startWallRotX * (1 - centerT);
    this.wallGroup.rotation.y = cluster.startWallRotY * (1 - centerT);
    this.camera.position.x = cluster.startCamX * (1 - centerT);
    this.camera.position.y = cluster.startCamY * (1 - centerT);

    // Smoothly glide camera from F1.2 pullback to exact 70%-viewport-height Hollow Rounded Cube distance (FOV = 26°)
    const targetPullback = this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
    const camT = quinticEase(formP);
    this.currentCameraPullback =
      cluster.startCameraPullback + (targetPullback - cluster.startCameraPullback) * camT;
    this.camera.position.z = this.baseCameraZ * (1 + this.currentCameraPullback);
    this.camera.lookAt(0, 0, 0);

    const { slots, orbitAxis } = cluster.layout;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const { envBoost } = evaluateClusterFormingPiece(
        slots[i],
        cluster.formTracks[i],
        cluster.perturbations[i],
        orbitAxis,
        cluster.orbitAngle,
        cluster.microTime,
        cluster.formElapsed,
        cluster.reducedMotion,
        this.scratchVec3,
        this.scratchQuat
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.45);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.018);
    }

    this.envMacroCenterScratch.set(0, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    if (
      formP >= ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.revealTriggerFormProgress
    ) {
      this.environmentFoundation.triggerProgressiveReveal(cluster.reducedMotion);
    }

    if (cluster.formElapsed >= cluster.formTotalDuration) {
      this.setWallState('CLUSTER_IDLE', null);
    }
  }

  private stepClusterIdle(dt: number): void {
    const cluster = this.clusterRuntime;
    if (!cluster) return;

    const reduceMotion = this.reducedMotionQuery.matches || cluster.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;
    if (this.inspectionOrbitAngleRad !== null) {
      cluster.orbitAngle = this.inspectionOrbitAngleRad;
    } else if (!motionPaused) {
      // Exact time-driven 25-second full revolution independent of device frame rate
      cluster.orbitAngle += ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
    }

    const cssW = this.canvasCssWidth || this.canvas.clientWidth || 1440;
    const cssH = this.canvasCssHeight || this.canvas.clientHeight || 900;
    const aspect = cssH > 0 ? cssW / cssH : this.camera.aspect || 1.6;

    // Check foreground Hero Piece raycast priority ONLY when in Act 2 close-up so cursor never punches through hero
    let pointerOverHeroPiece = false;
    if (
      this.activeDofStrength > 0.05 &&
      this.pointerInside &&
      this.activeHeroIndex >= 0 &&
      this.activeHeroIndex < this.entities.length
    ) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const heroHits = this.raycaster.intersectObject(
        this.entities[this.activeHeroIndex].bodyMesh,
        false
      );
      pointerOverHeroPiece = heroHits.length > 0;
    }

    // Unified F1.6.1 Spatial Narrative evaluation (Compact Cube <-> Act 1 Helix <-> Act 2 Close-Up <-> Act 3 Open Portal)
    const narOut = this.narrative.step(
      dt,
      cluster.orbitAngle,
      cluster.microTime,
      ORBIT_ANGULAR_SPEED,
      this.clusterCameraZ,
      this.camera.fov,
      aspect,
      motionPaused,
      reduceMotion,
      pointerOverHeroPiece
    );

    if (this.narrative.isPreviewPlaying()) {
      this.syncNativeScrollToProgress(this.narrative.getRawScrollProgress());
    }

    const smoothP = this.narrative.getSmoothScrollProgress();

    // Maintain exact 70% projected sculpture framing (FOV strictly 26°; supports optional dev inspection orbit)
    this.wallGroup.rotation.set(0, 0, 0);
    this.currentCameraPullback =
      this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
    this.camera.position.copy(narOut.cameraPos);
    this.currentLookAt.copy(narOut.cameraLookAt);
    this.camera.lookAt(this.currentLookAt);

    // Layer 5 (F1.4 Spatial Disturbance reused uniformly across Compact Cube + Acts 1, 2, 3):
    // Evaluates 50 CSS px proximity, depth gate, inertia, damped recovery, camera clearance & exact 15-axis OBB safety.
    const useNarrativeBases = smoothP > 0.0001;
    this.disturbance.step(
      dt,
      cluster,
      this.camera,
      this.pickables,
      cssW,
      cssH,
      performance.now(),
      reduceMotion,
      this.inspectionPaused,
      undefined,
      1.0,
      1.0,
      useNarrativeBases
        ? {
            positions: narOut.basePositions,
            quaternions: narOut.baseQuaternions,
            pieceWeights: narOut.disturbanceWeights,
            enforceInnerCavity: narOut.enforceInnerCavity,
            minCameraClearance: 6.5,
          }
        : undefined
    );

    const debugOffset = this.environmentFoundation.getDebugOffset();
    const debugSpreadScale = this.environmentFoundation.getDebugSpreadScale();
    const hasDebugPose =
      debugSpreadScale !== 1.0 ||
      debugOffset.x !== 0 ||
      debugOffset.y !== 0 ||
      debugOffset.z !== 0;

    // Single authoritative transform write per piece (Base Narrative Pose + F1.4 Perturbation Layer)
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const pert = cluster.perturbations[i];
      this.scratchVec3.copy(narOut.basePositions[i]).add(pert.offsetPos);
      this.scratchQuat.copy(pert.offsetQuat).multiply(narOut.baseQuaternions[i]).normalize();

      if (hasDebugPose) {
        if (debugSpreadScale !== 1.0) {
          this.scratchVec3.multiplyScalar(debugSpreadScale);
        }
        this.scratchVec3.add(debugOffset);
      }

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(1);
      if (entity.envBoost > 0.0001) {
        entity.envBoost = 0;
        entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
        entity.bodyMesh.material.emissive.setScalar(0);
      }
    }

    // Store selective DOF state & Act 2 localized 40° hero close-up light
    this.activeDofStrength = narOut.dofStrength;
    this.activeDofBlurRadiusPx = narOut.dofBlurRadiusPx;
    this.activeHeroIndex = narOut.heroPieceIndex;
    this.environmentFoundation.setHeroCloseLight(
      this.entities[narOut.heroPieceIndex]?.pivot.position ?? narOut.heroWorldPos,
      narOut.heroLightWeight
    );

    // Ensure gallery environment is revealed (idempotent: never replays across Acts 1–3!)
    this.envMacroCenterScratch.copy(narOut.envMacroCenter).add(debugOffset);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.envTargetRadiusOverride = hasDebugPose ? null : narOut.envTargetRadiusOverride;
    this.environmentFoundation.triggerProgressiveReveal(reduceMotion);
    this.lastNarrativeFrameActive = true;
    this.onNarrativeFrame?.({
      active: true,
      progress: smoothP,
      act: narOut.act,
      reducedMotion: reduceMotion,
    });
    this.publishNarrativeChange(false);

    // Continuous handoff from the narrative acts into expanded mode selection.
    if (this.pendingExpandAfterScrollReturn && smoothP <= 0.015) {
      this.pendingExpandAfterScrollReturn = false;
      this.narrative.stopPreviewPlayback();
      this.narrative.setRawScrollProgress(0, true);
      this.syncNativeScrollToProgress(0);
      this.expandCluster();
    }
  }

  /** Computes viewport-safe Beat 1 world +X shift keeping right-shifted expanded sculpture unclipped. */
  private computePanelShiftWorldX(): number {
    const aspect =
      this.canvasCssHeight > 0
        ? this.canvasCssWidth / this.canvasCssHeight
        : this.camera.aspect || 1.6;
    const halfTanY = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const halfWidthAtZ0 = this.clusterCameraZ * halfTanY * aspect;
    return halfWidthAtZ0 * MODE_SELECTION_CONFIG.panelRightShiftHalfWidthRatio;
  }

  /**
   * F1.5.1 + F1.5.2 Spatial Expansion step (single motion authority):
   * - Expands the 25 ordinary pieces via real spatial shell spacing (NO Group scale, NO camera zoom!).
   * - Smoothly decelerates orbit velocity from 25s/rev -> 42s/rev.
   * - Sweeps P14 (upper-right), P01 (lower-left), and P04 (lower-right) along safe lateral 3D arcs
   *   directly from their live orbital + disturbed poses to the front asymmetric tilted triangle.
   */
  private stepClusterExpanding(dt: number): void {
    const cluster = this.clusterRuntime;
    const plan = this.expansionPlan;
    if (!cluster || !plan) return;

    plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
    const p = plan.durationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.durationSec, 0, 1) : 1;
    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;

    if (!reduceMotion && !this.inspectionPaused) {
      const angSpeed = THREE.MathUtils.lerp(
        ORBIT_ANGULAR_SPEED,
        EXPANDED_ORBIT_ANGULAR_SPEED,
        quinticEase(p)
      );
      cluster.orbitAngle += angSpeed * dt;
      cluster.microTime += dt;
    }

    // Camera stays strictly at clusterCameraZ (FOV 26°) — zero zoom faking!
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const entryTrackByIndex = new Map<number, (typeof plan.entryTracks)[number]>();
    for (const t of plan.entryTracks) {
      entryTrackByIndex.set(t.slotIndex, t);
    }

    const inlayAlpha = smoothstep(0.45, 0.96, p) * 0.56;
    const { slots, orbitAxis } = cluster.layout;

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const entryTrack = entryTrackByIndex.get(i);

      if (entryTrack) {
        evaluateExpansionEntryTrack(entryTrack, p, this.scratchVec3, this.scratchQuat);
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);

        // Subtle bevel catch as the 3 real mode entries glide forward into the studio key light
        const glideBoost = reduceMotion ? 0 : Math.sin(p * Math.PI) * 0.24;
        entity.envBoost = glideBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + glideBoost * 0.45);
        entity.bodyMesh.material.emissive.setScalar(glideBoost * 0.015);

        if (entity.inlay) {
          entity.inlay.mesh.visible = inlayAlpha > 0.01;
          entity.inlay.mesh.material.opacity = inlayAlpha;
          entity.inlay.mesh.material.envMapIntensity = entity.inlay.baseEnvIntensity;
        }
      } else {
        evaluateExpansionOrdinaryPiece(
          slots[i],
          plan.ordinaryStartResidual.get(i),
          orbitAxis,
          cluster.orbitAngle,
          cluster.microTime,
          p,
          reduceMotion,
          this.modeEntryAnchors,
          this.scratchVec3,
          this.scratchQuat
        );
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);
        entity.envBoost = 0;
        entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
        entity.bodyMesh.material.emissive.setScalar(0);
      }
    }

    this.envMacroCenterScratch.set(0, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.emitModeEntryProjections(smoothstep(0.55, 1.0, p));

    if (plan.elapsed >= plan.durationSec) {
      this.expansionPlan = null;
      this.expandedLiveTime = 0;
      this.setWallState('CLUSTER_EXPANDED', null);
      if (this.pointerInside && this.finePointerQuery.matches) {
        this.updateModeEntryHover();
      }
    }
  }

  /**
   * F1.5.2 + F1.5.3 + F1.5.4 unified steady expanded & panel-open controller (single authority):
   * - 25 ordinary pieces orbit calmly on the expanded hollow rounded cube (with optional subtle
   *   F1.4 disturbance strictly excluding the 3 mode entries and paused during entry hover / panel open).
   * - 3 real mode entries hold controlled idle micro-motion, exact 1.065× hover scale, 8s light-catching sway,
   *   monochrome specular highlight, and Beat 1 right-shift + selected mode sculptural emphasis.
   */
  private stepClusterExpandedAndPanel(dt: number): void {
    const cluster = this.clusterRuntime;
    if (!cluster) return;

    const cfg = MODE_SELECTION_CONFIG;
    const reduceMotion = this.reducedMotionQuery.matches || cluster.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (!motionPaused) {
      cluster.orbitAngle += EXPANDED_ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
      this.expandedLiveTime += dt;
    }

    // Smooth Beat 1 right-shift progression (0 = centered CLUSTER_EXPANDED, 1 = right-shifted MODE_PANEL_OPEN)
    const shiftDur = reduceMotion ? cfg.reducedMotionPanelShiftDurationSec : cfg.panelShiftDurationSec;
    const shiftStep = shiftDur > 0 ? dt / shiftDur : 1;
    if (this.panelShiftProgress < this.panelShiftTarget) {
      this.panelShiftProgress = Math.min(this.panelShiftTarget, this.panelShiftProgress + shiftStep);
    } else if (this.panelShiftProgress > this.panelShiftTarget) {
      this.panelShiftProgress = Math.max(this.panelShiftTarget, this.panelShiftProgress - shiftStep);
    }
    const shiftEase = quinticEase(this.panelShiftProgress);
    const worldOffsetX = this.computePanelShiftWorldX() * shiftEase;
    const shellScale = cfg.expandedShellRadiusScale * (1 + cfg.panelCentrifugalSpread * shiftEase);

    // Maintain fixed clusterCameraZ (FOV 26°): real spatial motion, zero zoom faking!
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    // Subtle spatial disturbance strictly for the 25 ordinary pieces in CLUSTER_EXPANDED
    // (0% weight on mode entries; suppressed while hovering an entry or while panel is open -> ZERO fighting!)
    const ordinaryDisturbWeight =
      this.wallState === 'CLUSTER_EXPANDED' && !this.hoveredModeEntryId && this.panelShiftProgress < 0.05
        ? cfg.expandedOrdinaryDisturbanceScale
        : 0;

    this.disturbance.step(
      dt,
      cluster,
      this.camera,
      this.pickables,
      this.canvasCssWidth || this.canvas.clientWidth,
      this.canvasCssHeight || this.canvas.clientHeight,
      performance.now(),
      reduceMotion,
      this.inspectionPaused,
      MODE_ENTRY_ID_SET,
      ordinaryDisturbWeight,
      shellScale
    );

    const hoverLerp = reduceMotion ? 1 : 1 - Math.exp(-dt * cfg.entryHoverResponseRate);
    const emphasisLerp = reduceMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    const panelOpenWeight = shiftEase;

    const returnHoverTarget =
      this.wallState === 'CLUSTER_EXPANDED' && this.returnZoneHovered && panelOpenWeight < 0.05 ? 1 : 0;
    this.returnZoneHoverAmount += (returnHoverTarget - this.returnZoneHoverAmount) * hoverLerp;

    const { slots, orbitAxis } = cluster.layout;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const anchor = this.modeEntryAnchorByPieceId.get(entity.piece.id);

      if (anchor) {
        const isHovered = this.hoveredModeEntryId === entity.piece.id;
        const prevHover = this.entryHoverAmounts.get(entity.piece.id) ?? 0;
        const nextHover = prevHover + ((isHovered ? 1 : 0) - prevHover) * hoverLerp;
        this.entryHoverAmounts.set(entity.piece.id, nextHover);

        const isSelected =
          this.wallState === 'MODE_PANEL_OPEN' && this.selectedMode === anchor.mode;
        const prevEmph = this.entrySelectedEmphasis.get(entity.piece.id) ?? 0;
        const nextEmph = prevEmph + ((isSelected ? 1 : 0) - prevEmph) * emphasisLerp;
        this.entrySelectedEmphasis.set(entity.piece.id, nextEmph);

        let swayTime = this.entryHoverSwayTime.get(entity.piece.id) ?? 0;
        if (!motionPaused && (nextHover > 0.02 || nextEmph * panelOpenWeight > 0.02)) {
          swayTime += dt;
          this.entryHoverSwayTime.set(entity.piece.id, swayTime);
        }

        const { scale, envBoost } = evaluateSeatedModeEntry(
          anchor,
          this.expandedLiveTime,
          nextHover,
          swayTime,
          shiftEase,
          worldOffsetX,
          nextEmph,
          panelOpenWeight,
          motionPaused,
          this.scratchVec3,
          this.scratchQuat,
          this.returnZoneHoverAmount
        );

        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(scale);

        entity.envBoost = envBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + envBoost * 0.65);
        entity.bodyMesh.material.emissive.setScalar(envBoost * 0.036);

        if (entity.inlay) {
          const highlight = Math.max(nextHover, nextEmph * panelOpenWeight);
          const panelFade =
            panelOpenWeight > 0.01 ? THREE.MathUtils.lerp(0.46, 0.98, nextEmph) : 0.7;
          const opacity = Math.min(0.98, Math.max(panelFade, 0.7 + highlight * 0.28));
          entity.inlay.mesh.visible = true;
          entity.inlay.mesh.material.opacity = opacity;
          entity.inlay.mesh.material.envMapIntensity =
            entity.inlay.baseEnvIntensity * (1 + highlight * 0.6);
        }
      } else {
        evaluateExpandedOrdinaryPiece(
          slots[i],
          cluster.perturbations[i],
          orbitAxis,
          cluster.orbitAngle,
          cluster.microTime,
          shellScale,
          worldOffsetX,
          motionPaused,
          this.modeEntryAnchors,
          this.scratchVec3,
          this.scratchQuat
        );
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);

        if (entity.envBoost > 0.0001) {
          entity.envBoost = 0;
          entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
          entity.bodyMesh.material.emissive.setScalar(0);
        }
      }
    }

    // Follow Beat-1 right-shift smoothly so gallery key spot & localized field track the sculpture
    // while keeping the left side behind the Mode Selection Panel dark.
    this.envMacroCenterScratch.set(worldOffsetX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;

    const projections = this.computeModeEntryProjections(1.0);
    if (this.onModeEntriesFrame) {
      this.lastModeProjectionsVisible = true;
      this.onModeEntriesFrame(projections);
    }

    // Restrained central optical hint: strictly positioned at dynamic live triangle centroid
    // and visible ONLY while hovering the valid unobstructed blank central zone in CLUSTER_EXPANDED.
    if (this.wallState === 'CLUSTER_EXPANDED' && panelOpenWeight < 0.05) {
      // Continuously re-verify occlusion as ordinary pieces slowly orbit behind the central zone
      if (this.pointerInside && this.finePointerQuery.matches) {
        this.updateModeEntryHover();
      }
      const zone = evaluateOrbitalReturnZone(projections, this.pointerCssX, this.pointerCssY);
      this.emitReturnHintFrame(
        zone.validTriangle && this.returnZoneHovered,
        this.returnZoneHovered,
        zone.centroidCss[0],
        zone.centroidCss[1]
      );
    } else {
      this.emitHiddenReturnHintIfNeeded();
    }
  }

  /**
   * MC-005.2-L4.2 / L4.4 / L4.5 single-authority EVOLUTION LAB 3D controller:
   * - Reuses the exact same 28 blueprint entities, single Three.js scene & live continuous `orbitAngle`.
   * - Maps locked 45% local zero-G motion intensity cleanly to per-piece `microBlend` (`1.0 <-> 0.45`)
   *   without modifying the 25s/42s base orbital periods.
   * - Applies non-accumulating 650ms Field Resonance (`+8%` radial spread, `+8°` orbital-axis offset, `35%` highlight).
   * - Smoothly blends the 3 mode entry pieces between seated `MODE_PANEL_OPEN` anchors and the unified
   *   28-piece sculptural shell during the 1100ms bidirectional Optical Scan.
   */
  private stepEvolutionScanAndLab(dt: number): void {
    const cluster = this.clusterRuntime;
    if (!cluster) return;

    const cfg = MODE_SELECTION_CONFIG;
    const labCfg = EVOLUTION_LAB_CONFIG;
    const reduceMotion = this.reducedMotionQuery.matches || cluster.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (!motionPaused) {
      cluster.orbitAngle += EXPANDED_ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
      this.expandedLiveTime += dt;
    }

    let labBlend = 1.0;
    let scanCompleted = false;
    let scanDirection: 'enter' | 'exit' | null = null;
    let opticalScanHighlight = 0;

    if (
      (this.wallState === 'EVOLUTION_SCAN_ENTER' || this.wallState === 'EVOLUTION_SCAN_EXIT') &&
      this.evolutionScanPlan
    ) {
      const plan = this.evolutionScanPlan;
      if (!this.inspectionPaused) {
        plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
      }
      const rawP = plan.durationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.durationSec, 0, 1) : 1;
      const easedP = quinticEase(rawP);
      scanDirection = plan.direction;
      labBlend = plan.direction === 'enter' ? easedP : 1 - easedP;
      opticalScanHighlight = reduceMotion
        ? 0
        : Math.sin(rawP * Math.PI) * labCfg.opticalScanIntensity * 0.28;
      scanCompleted = plan.elapsed >= plan.durationSec;
    }

    this.evolutionLocalMotionScale = THREE.MathUtils.lerp(
      1.0,
      labCfg.localZeroGMotionIntensity,
      labBlend
    );

    const panelShellScale = cfg.expandedShellRadiusScale * (1 + cfg.panelCentrifugalSpread);
    const baseShellScale = THREE.MathUtils.lerp(
      panelShellScale,
      labCfg.labShellRadiusScale,
      labBlend
    );
    const worldOffsetX = this.computePanelShiftWorldX() * (1 + 0.1 * labBlend);

    // L4.4 C Field Resonance (650ms non-accumulating impulse: +8% radial, +8° rotation, 35% highlight)
    const wasResonanceActive = this.fieldResonance.isActive();
    const res =
      this.wallState === 'EVOLUTION_LAB' && !this.inspectionPaused
        ? this.fieldResonance.step(dt)
        : { active: false, envelope: 0, radialSpread: 0, extraRotRad: 0, highlightBoost: 0 };

    const effectiveShellScale = baseShellScale * (1 + res.radialSpread);
    const effectiveOrbitAngle = cluster.orbitAngle + res.extraRotRad;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const { slots, orbitAxis } = cluster.layout;
    const inlayFade = 1 - smoothstep(0.0, 0.48, labBlend);
    const captionFade = 1 - smoothstep(0.0, 0.36, labBlend);

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const anchor = this.modeEntryAnchorByPieceId.get(entity.piece.id);

      // Evaluate unified orbital shell pose (with 45% local motion + non-accumulating Field Resonance)
      evaluateExpandedOrdinaryPiece(
        slots[i],
        null,
        orbitAxis,
        effectiveOrbitAngle,
        cluster.microTime,
        effectiveShellScale,
        worldOffsetX,
        motionPaused,
        labBlend > 0.85 ? [] : this.modeEntryAnchors,
        this.scratchVec3,
        this.scratchQuat,
        this.evolutionLocalMotionScale
      );

      if (anchor && labBlend < 0.999) {
        const isSelected = anchor.mode === 'q_learning';
        const swayTime = this.entryHoverSwayTime.get(entity.piece.id) ?? 0;
        const seated = evaluateSeatedModeEntry(
          anchor,
          this.expandedLiveTime,
          0,
          swayTime,
          1.0,
          worldOffsetX,
          isSelected ? 1 : 0,
          1.0,
          motionPaused,
          this.evolutionEntryPosScratch,
          this.evolutionEntryQuatScratch,
          0
        );
        entity.pivot.position.lerpVectors(
          this.evolutionEntryPosScratch,
          this.scratchVec3,
          labBlend
        );
        entity.pivot.quaternion
          .copy(this.evolutionEntryQuatScratch)
          .slerp(this.scratchQuat, labBlend)
          .normalize();
        entity.pivot.scale.setScalar(THREE.MathUtils.lerp(seated.scale, 1.0, labBlend));

        if (entity.inlay) {
          const op = inlayFade * (isSelected ? 0.92 : 0.46);
          entity.inlay.mesh.visible = op > 0.01;
          entity.inlay.mesh.material.opacity = op;
        }
      } else {
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);
        if (entity.inlay && entity.inlay.mesh.visible) {
          entity.inlay.mesh.visible = false;
          entity.inlay.mesh.material.opacity = 0;
        }
      }

      // Transient highlight: Field Resonance 35% peak + Optical Scan grazing sweep (strictly 0 when idle!)
      const totalBoost = Math.min(1.0, res.highlightBoost + opticalScanHighlight);
      entity.envBoost = totalBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + totalBoost * 1.45);
      entity.bodyMesh.material.emissive.setScalar(totalBoost * 0.11);
    }

    this.envMacroCenterScratch.set(worldOffsetX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;

    if (captionFade > 0.01) {
      this.emitModeEntryProjections(captionFade);
    } else {
      this.emitHiddenModeProjectionsIfNeeded();
    }
    this.emitHiddenReturnHintIfNeeded();

    if (scanDirection !== null) {
      this.publishEvolutionLabChange();
    } else if (wasResonanceActive && !this.fieldResonance.isActive()) {
      this.publishEvolutionLabChange();
    }

    if (scanCompleted && scanDirection !== null) {
      this.evolutionScanPlan = null;
      if (scanDirection === 'enter') {
        this.setWallState('EVOLUTION_LAB', null);
      } else {
        this.evolutionLocalMotionScale = 1.0;
        this.setWallState('MODE_PANEL_OPEN', null);
      }
    }
  }

  /**
   * L4.6 C Optical Handoff single-authority 3D step (`EVOLUTION_HANDOFF` — 750ms):
   * - Respects exact LAB 10 return delay `750 × 0.30 × 0.45 = 101.25ms` before recentering cluster.
   * - Continuously keeps `orbitAngle` advancing, closes Evolution Lab projection with 50% optical scan,
   *   and hands off with 0-frame pause directly into existing `startPhase2TransitionForMode('q_learning', true)`.
   */
  private stepEvolutionHandoff(dt: number): void {
    const cluster = this.clusterRuntime;
    const plan = this.evolutionHandoffPlan;
    if (!cluster || !plan) return;

    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (!this.inspectionPaused) {
      plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
    }
    if (!motionPaused) {
      cluster.orbitAngle += EXPANDED_ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
    }

    const sample = evaluateEvolutionHandoff(plan);
    this.evolutionLocalMotionScale = THREE.MathUtils.lerp(
      EVOLUTION_LAB_CONFIG.localZeroGMotionIntensity,
      1.0,
      sample.clusterReturnProgress
    );

    const resRadial = EVOLUTION_LAB_CONFIG.fieldResonanceRadialSpread * sample.residualResonanceDecay;
    const resRotRad = THREE.MathUtils.degToRad(
      EVOLUTION_LAB_CONFIG.fieldResonanceRotationDeg * sample.residualResonanceDecay
    );
    const shellScale = sample.shellScale * (1 + resRadial);
    const effectiveOrbitAngle = cluster.orbitAngle + resRotRad;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const { slots, orbitAxis } = cluster.layout;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      evaluateExpandedOrdinaryPiece(
        slots[i],
        null,
        orbitAxis,
        effectiveOrbitAngle,
        cluster.microTime,
        shellScale,
        sample.worldOffsetX,
        motionPaused,
        [],
        this.scratchVec3,
        this.scratchQuat,
        this.evolutionLocalMotionScale
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(1);
      entity.envBoost = sample.opticalSweepHighlight;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + sample.opticalSweepHighlight * 1.35);
      entity.bodyMesh.material.emissive.setScalar(sample.opticalSweepHighlight * 0.08);
      if (entity.inlay && entity.inlay.mesh.visible) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
      }
    }

    this.envMacroCenterScratch.set(sample.worldOffsetX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.emitHiddenModeProjectionsIfNeeded();
    this.emitHiddenReturnHintIfNeeded();
    this.publishEvolutionLabChange();

    if (sample.completed) {
      this.evolutionHandoffPlan = null;
      this.evolutionLocalMotionScale = 1.0;
      // Seamless zero-pause handoff directly into existing Phase 2 transition -> Board Construction -> BOARD_STANDBY!
      // `preservePrecreatedStandby = true` preserves the verified Q-learning session without auto-starting AI before INITIALIZE.
      this.startPhase2TransitionForMode('q_learning', true);
    }
  }

  /**
   * Phase II Universal LLM Studio 3D step (`LLM_SCAN_ENTER`, `LLM_STUDIO`, `LLM_SCAN_EXIT`):
   * Native architectural twin to Evolution Lab, shifting the real 28-piece sculpture rightwards
   * with 45% zero-G local motion intensity and Field Resonance pulse on provider/model change.
   */
  private stepLlmScanAndStudio(dt: number): void {
    const cluster = this.clusterRuntime;
    if (!cluster) return;

    const cfg = MODE_SELECTION_CONFIG;
    const labCfg = EVOLUTION_LAB_CONFIG;
    const reduceMotion = this.reducedMotionQuery.matches || cluster.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (!motionPaused) {
      cluster.orbitAngle += EXPANDED_ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
      this.expandedLiveTime += dt;
    }

    let studioBlend = 1.0;
    let scanCompleted = false;
    let scanDirection: 'enter' | 'exit' | null = null;
    let opticalScanHighlight = 0;

    if (
      (this.wallState === 'LLM_SCAN_ENTER' || this.wallState === 'LLM_SCAN_EXIT') &&
      this.llmScanPlan
    ) {
      const plan = this.llmScanPlan;
      if (!this.inspectionPaused) {
        plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
      }
      const rawP = plan.durationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.durationSec, 0, 1) : 1;
      const easedP = quinticEase(rawP);
      scanDirection = plan.direction;
      studioBlend = plan.direction === 'enter' ? easedP : 1 - easedP;
      opticalScanHighlight = reduceMotion
        ? 0
        : Math.sin(rawP * Math.PI) * labCfg.opticalScanIntensity * 0.28;
      scanCompleted = plan.elapsed >= plan.durationSec;
    }

    this.evolutionLocalMotionScale = THREE.MathUtils.lerp(
      1.0,
      labCfg.localZeroGMotionIntensity,
      studioBlend
    );

    const panelShellScale = cfg.expandedShellRadiusScale * (1 + cfg.panelCentrifugalSpread);
    const baseShellScale = THREE.MathUtils.lerp(
      panelShellScale,
      labCfg.labShellRadiusScale,
      studioBlend
    );
    // Shift sculpture slightly further right in LLM Studio so the two-pane studio workspace has clean negative space
    const worldOffsetX = this.computePanelShiftWorldX() * (1 + 0.28 * studioBlend);

    const wasResonanceActive = this.fieldResonance.isActive();
    const res =
      this.wallState === 'LLM_STUDIO' && !this.inspectionPaused
        ? this.fieldResonance.step(dt)
        : { active: false, envelope: 0, radialSpread: 0, extraRotRad: 0, highlightBoost: 0 };

    const effectiveShellScale = baseShellScale * (1 + res.radialSpread);
    const effectiveOrbitAngle = cluster.orbitAngle + res.extraRotRad;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const { slots, orbitAxis } = cluster.layout;
    const inlayFade = 1 - smoothstep(0.0, 0.48, studioBlend);
    const captionFade = 1 - smoothstep(0.0, 0.36, studioBlend);

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const anchor = this.modeEntryAnchorByPieceId.get(entity.piece.id);

      evaluateExpandedOrdinaryPiece(
        slots[i],
        null,
        orbitAxis,
        effectiveOrbitAngle,
        cluster.microTime,
        effectiveShellScale,
        worldOffsetX,
        motionPaused,
        studioBlend > 0.85 ? [] : this.modeEntryAnchors,
        this.scratchVec3,
        this.scratchQuat,
        this.evolutionLocalMotionScale
      );

      if (anchor && studioBlend < 0.999) {
        const isSelected = anchor.mode === 'llm';
        const swayTime = this.entryHoverSwayTime.get(entity.piece.id) ?? 0;
        const seated = evaluateSeatedModeEntry(
          anchor,
          this.expandedLiveTime,
          0,
          swayTime,
          1.0,
          worldOffsetX,
          isSelected ? 1 : 0,
          1.0,
          motionPaused,
          this.evolutionEntryPosScratch,
          this.evolutionEntryQuatScratch,
          0
        );
        entity.pivot.position.lerpVectors(
          this.evolutionEntryPosScratch,
          this.scratchVec3,
          studioBlend
        );
        entity.pivot.quaternion
          .copy(this.evolutionEntryQuatScratch)
          .slerp(this.scratchQuat, studioBlend)
          .normalize();
        entity.pivot.scale.setScalar(THREE.MathUtils.lerp(seated.scale, 1.0, studioBlend));

        if (entity.inlay) {
          const op = inlayFade * (isSelected ? 0.92 : 0.46);
          entity.inlay.mesh.visible = op > 0.01;
          entity.inlay.mesh.material.opacity = op;
        }
      } else {
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);
        if (entity.inlay && entity.inlay.mesh.visible) {
          entity.inlay.mesh.visible = false;
          entity.inlay.mesh.material.opacity = 0;
        }
      }

      const totalBoost = Math.min(1.0, res.highlightBoost + opticalScanHighlight);
      entity.envBoost = totalBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + totalBoost * 1.45);
      entity.bodyMesh.material.emissive.setScalar(totalBoost * 0.11);
    }

    this.envMacroCenterScratch.set(worldOffsetX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;

    if (captionFade > 0.01) {
      this.emitModeEntryProjections(captionFade);
    } else {
      this.emitHiddenModeProjectionsIfNeeded();
    }
    this.emitHiddenReturnHintIfNeeded();

    if (scanDirection !== null) {
      this.publishLlmStudioChange();
    } else if (wasResonanceActive && !this.fieldResonance.isActive()) {
      this.publishLlmStudioChange();
    }

    if (scanCompleted && scanDirection !== null) {
      this.llmScanPlan = null;
      if (scanDirection === 'enter') {
        this.setWallState('LLM_STUDIO', null);
      } else {
        this.evolutionLocalMotionScale = 1.0;
        this.setWallState('MODE_PANEL_OPEN', null);
      }
    }
  }

  private stepLlmHandoff(dt: number): void {
    const cluster = this.clusterRuntime;
    const plan = this.llmHandoffPlan;
    if (!cluster || !plan) return;

    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (!this.inspectionPaused) {
      plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
    }
    if (!motionPaused) {
      cluster.orbitAngle += EXPANDED_ORBIT_ANGULAR_SPEED * dt;
      cluster.microTime += dt;
    }

    const sample = evaluateEvolutionHandoff(plan);
    this.evolutionLocalMotionScale = THREE.MathUtils.lerp(
      EVOLUTION_LAB_CONFIG.localZeroGMotionIntensity,
      1.0,
      sample.clusterReturnProgress
    );

    const resRadial = EVOLUTION_LAB_CONFIG.fieldResonanceRadialSpread * sample.residualResonanceDecay;
    const resRotRad = THREE.MathUtils.degToRad(
      EVOLUTION_LAB_CONFIG.fieldResonanceRotationDeg * sample.residualResonanceDecay
    );
    const shellScale = sample.shellScale * (1 + resRadial);
    const effectiveOrbitAngle = cluster.orbitAngle + resRotRad;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const { slots, orbitAxis } = cluster.layout;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      evaluateExpandedOrdinaryPiece(
        slots[i],
        null,
        orbitAxis,
        effectiveOrbitAngle,
        cluster.microTime,
        shellScale,
        sample.worldOffsetX,
        motionPaused,
        [],
        this.scratchVec3,
        this.scratchQuat,
        this.evolutionLocalMotionScale
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(1);
      entity.envBoost = sample.opticalSweepHighlight;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + sample.opticalSweepHighlight * 1.35);
      entity.bodyMesh.material.emissive.setScalar(sample.opticalSweepHighlight * 0.08);
      if (entity.inlay && entity.inlay.mesh.visible) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
      }
    }

    this.envMacroCenterScratch.set(sample.worldOffsetX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.emitHiddenModeProjectionsIfNeeded();
    this.emitHiddenReturnHintIfNeeded();
    this.publishLlmStudioChange();

    if (sample.completed) {
      this.llmHandoffPlan = null;
      this.evolutionLocalMotionScale = 1.0;
      this.startPhase2TransitionForMode('llm', true);
    }
  }

  /**
   * F1.5 Rev.1 Orbital Return single-authority step (`MODE_RETURNING -> CLUSTER_IDLE`):
   * - Continuously accelerates the EXISTING `cluster.orbitAngle` from 42s/rev -> 25s/rev (zero phase reset!).
   * - Overlapping Release -> Orbital Capture -> Momentum Merge returns all 3 real mode entries
   *   directly onto their live moving F1.3 Rev.2 slots while contracting the 25 ordinary pieces cleanly.
   */
  private stepModeReturning(dt: number): void {
    const cluster = this.clusterRuntime;
    const plan = this.returnPlan;
    if (!cluster || !plan) return;

    if (!this.inspectionPaused) {
      plan.elapsed = Math.min(plan.durationSec, plan.elapsed + dt);
    }
    const p = plan.durationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.durationSec, 0, 1) : 1;
    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;

    if (!reduceMotion && !this.inspectionPaused) {
      const angSpeed = THREE.MathUtils.lerp(
        EXPANDED_ORBIT_ANGULAR_SPEED,
        ORBIT_ANGULAR_SPEED,
        quinticEase(p)
      );
      cluster.orbitAngle += angSpeed * dt;
      cluster.microTime += dt;
    }

    // Preserve exact F1.3 Rev.2 compact camera baseline (FOV 26°, Z = clusterCameraZ)
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.currentCameraPullback =
      this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
    this.camera.position.set(0, 0, this.clusterCameraZ);
    this.currentLookAt.set(0, 0, 0);
    this.camera.lookAt(this.currentLookAt);

    const entryTrackByIndex = new Map<number, (typeof plan.entryTracks)[number]>();
    for (const t of plan.entryTracks) {
      entryTrackByIndex.set(t.slotIndex, t);
    }

    const inlayAlpha = (1 - smoothstep(0.0, 0.28, p)) * 0.7;
    const captionFade = 1 - smoothstep(0.0, 0.24, p);
    const { slots, orbitAxis } = cluster.layout;

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const entryTrack = entryTrackByIndex.get(i);

      if (entryTrack) {
        const { scale, envBoost } = evaluateOrbitalReturnEntryTrack(
          slots[i],
          entryTrack,
          orbitAxis,
          cluster.orbitAngle,
          cluster.microTime,
          plan.elapsed,
          reduceMotion,
          this.scratchVec3,
          this.scratchQuat
        );

        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(scale);
        entity.envBoost = envBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + envBoost * 0.55);
        entity.bodyMesh.material.emissive.setScalar(envBoost * 0.025);

        if (entity.inlay) {
          const visible = inlayAlpha > 0.01;
          entity.inlay.mesh.visible = visible;
          entity.inlay.mesh.material.opacity = visible ? inlayAlpha : 0;
          entity.inlay.mesh.material.envMapIntensity = entity.inlay.baseEnvIntensity;
        }
      } else {
        evaluateOrbitalReturnOrdinaryPiece(
          slots[i],
          plan.ordinaryTracks.get(i),
          orbitAxis,
          cluster.orbitAngle,
          cluster.microTime,
          plan.elapsed,
          plan.durationSec,
          reduceMotion,
          this.scratchVec3,
          this.scratchQuat
        );
        entity.pivot.position.copy(this.scratchVec3);
        entity.pivot.quaternion.copy(this.scratchQuat);
        entity.pivot.scale.setScalar(1);
        if (entity.envBoost > 0.0001) {
          entity.envBoost = 0;
          entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
          entity.bodyMesh.material.emissive.setScalar(0);
        }
      }
    }

    this.envMacroCenterScratch.set(0, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    if (captionFade > 0.01) {
      this.emitModeEntryProjections(captionFade);
    } else {
      this.emitHiddenModeProjectionsIfNeeded();
    }
    this.emitHiddenReturnHintIfNeeded();

    if (plan.elapsed >= plan.durationSec) {
      // Finalize cleanly with ZERO teleport & ZERO residual material/inlay state
      this.returnPlan = null;
      this.emitHiddenModeProjectionsIfNeeded();
      for (const entity of this.entities) {
        entity.pivot.scale.setScalar(1);
        entity.envBoost = 0;
        entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
        entity.bodyMesh.material.emissive.setScalar(0);
        if (entity.inlay) {
          entity.inlay.mesh.visible = false;
          entity.inlay.mesh.material.opacity = 0;
        }
      }
      this.setWallState('CLUSTER_IDLE', null);
    }
  }

  /**
   * F1.5.5 Phase 2 Handoff transition (tentative ~3.0s Centrifugal Release + Spiral Descent):
   * Smoothly reorganizes all 28 original pieces into the 24-edge + 4-corner hollow square perimeter
   * while gliding the camera to the tentative 70° top-down open reaction-field vantage.
   */
  private stepPhase2Transitioning(dt: number): void {
    const plan = this.phase2Plan;
    if (!plan) return;

    plan.elapsed = Math.min(plan.totalDurationSec, plan.elapsed + dt);
    const p =
      plan.totalDurationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.totalDurationSec, 0, 1) : 1;
    // Task A: crisp cubic ease-in-out matching piece arrival curve (eliminates flat quintic tail freeze)
    const camEase = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

    // Smooth camera arc to 70° open zero-gravity reaction field framing (FOV strictly 26°)
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.lerpVectors(plan.startCamPos, plan.targetCamPos, camEase);
    this.lookAtScratch.lerpVectors(plan.startLookAt, plan.targetLookAt, camEase);
    this.currentLookAt.copy(this.lookAtScratch);
    this.camera.lookAt(this.currentLookAt);

    // Fade mode surface inlays out smoothly as pieces enter Centrifugal Release
    const inlayFade = 1 - smoothstep(0.0, 0.28, p);

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const track = plan.tracks[i];
      const { scale, envBoost } = evaluatePhase2TransitionPiece(
        track,
        plan.elapsed,
        plan.reducedMotion,
        this.scratchVec3,
        this.scratchQuat
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(scale);

      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.45);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.018);

      if (entity.inlay) {
        const op = inlayFade * 0.65;
        entity.inlay.mesh.visible = op > 0.01;
        entity.inlay.mesh.material.opacity = op;
      }
    }

    this.emitHiddenModeProjectionsIfNeeded();

    // Task A: seamless early overlap into differential landing when auto-construction is active,
    // leaving a crisp ~80ms airborne registration beat without a dead static pause!
    const handoffSec =
      this.autoStartBoardConstruction && !plan.reducedMotion
        ? Math.max(0.1, plan.totalDurationSec - MODE_SELECTION_CONFIG.phase2AutoHandoffAdvanceSec)
        : plan.totalDurationSec;

    if (plan.elapsed >= handoffSec) {
      plan.handoffTime = 0;
      const remainingCamSec = Math.max(0, plan.totalDurationSec - plan.elapsed);
      if (remainingCamSec > 0.001) {
        this.phase2CamFinishStartPos.copy(this.camera.position);
        this.phase2CamFinishStartLookAt.copy(this.currentLookAt);
        this.phase2CamFinishElapsedSec = 0;
        this.phase2CamFinishDurationSec = remainingCamSec;
      } else {
        this.phase2CamFinishElapsedSec = 0;
        this.phase2CamFinishDurationSec = 0;
      }
      this.setWallState('PHASE2_HANDOFF', null);
      if (this.autoStartBoardConstruction) {
        this.startBoardConstruction();
      }
    }
  }

  /**
   * Settled Phase 2 handoff boundary: all 28 original pieces hover quietly in their
   * elevated 24-edge (6 per side) + 4-corner staging poise ready for Phase 2.1 Differential Landing.
   */
  private stepPhase2Handoff(dt: number): void {
    this.environmentFoundation.enforceGameplayIsolation();
    const plan = this.phase2Plan;
    const reduceMotion = this.reducedMotionQuery.matches || (plan?.reducedMotion ?? false);
    const motionPaused = reduceMotion || this.inspectionPaused;

    if (plan && !motionPaused) {
      plan.handoffTime += dt;
    }
    const handoffTime = plan ? plan.handoffTime : 0;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    if (plan) {
      this.camera.position.copy(plan.targetCamPos);
      this.currentLookAt.copy(plan.targetLookAt);
      this.camera.lookAt(this.currentLookAt);
    }

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const slot = this.phase2PerimeterSlots[i];
      evaluatePhase2HandoffPiece(
        slot,
        handoffTime,
        motionPaused,
        this.scratchVec3,
        this.scratchQuat,
        this.differentialLandingProfiles[i]
      );
      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(1);

      if (entity.envBoost > 0.0001) {
        entity.envBoost = 0;
        entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
        entity.bodyMesh.material.emissive.setScalar(0);
      }
      if (entity.inlay && entity.inlay.mesh.visible) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
      }
    }

    this.emitHiddenModeProjectionsIfNeeded();
  }

  /**
   * Phase 2.1 Board Construction single-authority controller:
   * 1. Drives staggered 28-piece Differential Landing (Types A/B/C/D) directly from live PHASE2_HANDOFF poses.
   * 2. Drives parallel opposing-edge resonance strictly after both opposing pieces finish landing.
   * 3. Draws 11 horizontal + 11 vertical = 22 equidistant grid boundary lines.
   * 4. Executes exact 1000ms MATRIX ACTIVATION (unified grid ignition + 100 beveled cell growth).
   */
  private stepBoardConstructing(dt: number): void {
    this.environmentFoundation.enforceGameplayIsolation();
    const plan = this.boardPlan;
    if (!plan) return;

    if (!this.inspectionPaused) {
      plan.elapsed = Math.min(plan.totalDurationSec, plan.elapsed + dt);
    }

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    if (this.phase2Plan) {
      if (this.phase2CamFinishDurationSec > 0.001) {
        this.phase2CamFinishElapsedSec = Math.min(
          this.phase2CamFinishDurationSec,
          this.phase2CamFinishElapsedSec + dt
        );
        const cu = THREE.MathUtils.clamp(
          this.phase2CamFinishElapsedSec / this.phase2CamFinishDurationSec,
          0,
          1
        );
        const cEase = 1 - Math.pow(1 - cu, 3);
        this.camera.position.lerpVectors(
          this.phase2CamFinishStartPos,
          this.phase2Plan.targetCamPos,
          cEase
        );
        this.lookAtScratch.lerpVectors(
          this.phase2CamFinishStartLookAt,
          this.phase2Plan.targetLookAt,
          cEase
        );
        this.currentLookAt.copy(this.lookAtScratch);
        this.camera.lookAt(this.currentLookAt);
        if (cu >= 1) {
          this.phase2CamFinishDurationSec = 0;
        }
      } else {
        this.camera.position.copy(this.phase2Plan.targetCamPos);
        this.currentLookAt.copy(this.phase2Plan.targetLookAt);
        this.camera.lookAt(this.currentLookAt);
      }
    }

    const elapsed = plan.elapsed;
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const track = plan.pieceTracks[i];
      const pairLink = this.pieceToPairLookup.get(i);
      const pairRuntime = pairLink ? plan.pairRuntimes[pairLink.pairIndex] : null;

      const { envBoost } = evaluateBoardPiecePose(
        track,
        pairRuntime,
        pairLink ? pairLink.isEndA : false,
        elapsed,
        plan.activationStartSec,
        plan.activationDurationSec,
        plan.reducedMotion,
        this.scratchVec3,
        this.scratchQuat
      );

      if (
        this.taskAFirstDropWallMs === null &&
        track.startPos.y - this.scratchVec3.y > 0.12
      ) {
        this.taskAFirstDropWallMs = performance.now();
      }

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(1);

      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.65);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.032);

      if (entity.inlay && entity.inlay.mesh.visible) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
      }
    }

    this.boardVisuals.update(plan, false);
    this.emitHiddenModeProjectionsIfNeeded();

    if (plan.elapsed >= plan.totalDurationSec) {
      // Lock all 28 peripheral pieces cleanly to exact final restOrientation coordinates (0.0000 error)
      this.peripheralPoseController.resetToRest();
      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        const prof = this.differentialLandingProfiles[i];
        entity.pivot.position.copy(prof.finalPos);
        entity.pivot.quaternion.copy(prof.finalQuat);
        entity.pivot.scale.setScalar(1);
        entity.envBoost = 0;
        entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
        entity.bodyMesh.material.emissive.setScalar(0);
      }
      this.boardVisuals.update(plan, true);
      plan.standbyTime = 0;
      this.taskAStandbyWallMs = performance.now();
      this.cornerTelemetry.enterBoardStandby(this.confirmedMode);
      this.publishMatchSession(true);
      this.setWallState('BOARD_STANDBY', null);
    }
  }

  /**
   * Phase 2.2 final stopping boundary (`BOARD_STANDBY`):
   * Complete 10×10 empty board framed by all 28 original peripheral pieces (24 edge pieces in controlled
   * irregular restOrientation + 4 real corner pieces hosting Optical Telemetry V1.1 & Magnetic Gyroscope V1.0).
   * Displays authentic standby data ONLY (zero fake steps/score/occupancy/AI latency, zero premature API calls).
   */
  private stepBoardStandby(dt: number): void {
    this.environmentFoundation.enforceGameplayIsolation();
    const plan = this.boardPlan;
    const reduceMotion = this.reducedMotionQuery.matches;
    if (plan && !this.inspectionPaused) {
      plan.standbyTime += dt;
    }
    if (!this.inspectionPaused) {
      this.peripheralPoseController.step(dt, reduceMotion);
      this.stepClearanceSystems(dt, reduceMotion);
      this.cornerTelemetry.setClearStabilizerPulse(
        this.resonanceClearance.getCornerStabilizerPulse()
      );
      this.cornerTelemetry.step(dt, reduceMotion);
    }

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    // MC-009-P3.1: Orthogonal X-RAY view transformation (90° overhead camera + 3D->2D flattening)
    if (this.xrayController.isActive()) {
      this.xrayClockSec += dt;
      const stepRes = this.xrayController.step(dt, reduceMotion);
      if (stepRes.stateChanged || this.xrayController.isTransitioning()) {
        this.publishXRayChange(stepRes.stateChanged);
      }
    }
    const xrayFactor = this.xrayController.getVisualFactor();

    if (this.phase2Plan) {
      if (xrayFactor > 0.0001) {
        const aspect =
          this.canvasCssHeight > 0
            ? this.canvasCssWidth / this.canvasCssHeight
            : this.camera.aspect || 1.6;
        computeXRayCameraFraming(
          aspect,
          this.camera.fov,
          this.xrayController.getDrawerProgress(),
          this.xrayCamPosScratch,
          this.xrayCamLookAtScratch
        );
        this.camera.position.lerpVectors(
          this.phase2Plan.targetCamPos,
          this.xrayCamPosScratch,
          xrayFactor
        );
        this.currentLookAt.lerpVectors(
          this.phase2Plan.targetLookAt,
          this.xrayCamLookAtScratch,
          xrayFactor
        );
        this.camera.lookAt(this.currentLookAt);
        const nextRect = projectXRayBoardScreenRect(
          this.camera,
          this.canvasCssWidth,
          this.canvasCssHeight
        );
        const prevRect = this.xrayBoardScreenRect;
        const rectChanged =
          (nextRect === null) !== (prevRect === null) ||
          (nextRect !== null &&
            prevRect !== null &&
            (nextRect.left !== prevRect.left ||
              nextRect.top !== prevRect.top ||
              nextRect.width !== prevRect.width ||
              nextRect.height !== prevRect.height));
        if (rectChanged) {
          this.xrayBoardScreenRect = nextRect;
          this.publishXRayChange();
        }
      } else {
        if (this.xrayBoardScreenRect !== null) {
          this.xrayBoardScreenRect = null;
        }
        this.camera.position.copy(this.phase2Plan.targetCamPos);
        this.currentLookAt.copy(this.phase2Plan.targetLookAt);
        this.camera.lookAt(this.currentLookAt);
      }
    }

    // Continuous 3D -> 2D flattening of real board, occupied slabs, 3D candidates & corner projections
    this.boardVisuals.group.scale.set(
      1,
      THREE.MathUtils.lerp(1.0, XRAY_CONFIG.provisional.boardFlattenScaleY, xrayFactor),
      1
    );
    this.humanPlacement.setXRayFlatten(xrayFactor);
    this.opticalFabrication.setXRayVisualBlend(xrayFactor);
    this.cornerTelemetry.setXRayRecession(xrayFactor);

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const prof = this.differentialLandingProfiles[i];
      const { envBoost: poseBoost } = this.peripheralPoseController.evaluatePiecePose(
        i,
        this.scratchQuat
      );

      if (this.cornerTelemetry.isCornerSlotIndex(i)) {
        const { envBoost: teleBoost } = this.cornerTelemetry.evaluateCornerPiecePose(
          i,
          prof.finalPos,
          this.scratchQuat,
          reduceMotion,
          entity.pivot.position,
          entity.pivot.quaternion
        );
        const combinedBoost = Math.min(1.0, Math.max(poseBoost, teleBoost));
        entity.pivot.scale.setScalar(1);
        entity.envBoost = combinedBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + combinedBoost * 0.65);
        entity.bodyMesh.material.emissive.setScalar(combinedBoost * 0.032);
      } else {
        const resEval = this.resonanceClearance.evaluatePeripheralPiece(
          i,
          prof.finalPos,
          this.scratchQuat,
          entity.pivot.position,
          entity.pivot.quaternion
        );
        const impulse = i === this.aiPeripheralIndex ? this.humanPlacement.impulsePulse : 0;
        const combinedBoost = Math.min(1.0, Math.max(poseBoost, resEval.envBoost, impulse));
        entity.pivot.scale.setScalar(1);
        entity.envBoost = combinedBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + combinedBoost * 0.65);
        entity.bodyMesh.material.emissive.setScalar(combinedBoost * 0.036);
      }

      // Gently flatten & recess the 28 peripheral pieces in X-RAY so the 14/53/25/8 analysis board reads cleanly
      if (xrayFactor > 0.0001) {
        const pScale = THREE.MathUtils.lerp(1.0, 0.56, xrayFactor);
        const pScaleY = THREE.MathUtils.lerp(1.0, 0.1, xrayFactor);
        entity.pivot.scale.set(pScale, pScaleY, pScale);
        entity.pivot.position.x *= 1 + xrayFactor * 0.34;
        entity.pivot.position.z *= 1 + xrayFactor * 0.34;
        entity.pivot.position.y *= 1 - xrayFactor * 0.9;
        entity.bodyMesh.material.envMapIntensity *= 1 - xrayFactor * 0.65;
        entity.bodyMesh.material.emissive.multiplyScalar(1 - xrayFactor);
      }
    }

    if (plan) {
      this.boardVisuals.update(plan, true);
    }
    this.emitHiddenModeProjectionsIfNeeded();
  }

  private stepClearanceSystems(dt: number, reduceMotion: boolean): void {
    try {
      if (this.clearSingleCellTimerSec >= 0) {
        this.clearSingleCellTimerSec -= dt;
        if (this.clearSingleCellTimerSec < 0) {
          const gen = this.clearGenerationId;
          const r = this.clearSingleCellRow;
          const c = this.clearSingleCellCol;
          this.materialDestruction.spawnCell(r, c, this.clearSingleCellMat, {
            reducedMotion: reduceMotion,
            totalConcurrentGraphiteCells: 1,
            onDetach: () => {
              if (this.clearGenerationId !== gen) return;
              this.humanPlacement.hideCellDuringClear(r, c);
              this.clearBoardLocked = false;
            },
          });
        }
      }
      this.resonanceClearance.step(dt);
      this.xrayBreathingWave.step(dt);
      this.materialDestruction.step(dt, reduceMotion);
      if (this.clearLabActive && this.wallState === 'BOARD_STANDBY') {
        this.opticalFabrication.step(dt, reduceMotion);
      }
      if (
        this.clearLabActive &&
        this.clearSingleCellTimerSec < 0 &&
        !this.resonanceClearance.isActive() &&
        !this.materialDestruction.isActive() &&
        this.clearAnimating
      ) {
        this.clearAnimating = false;
        this.clearBoardLocked = false;
        this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'READY' }, true);
      }
    } catch (err) {
      console.error('[P2.5] Runtime clearance step error — invoking safe fallback:', err);
      this.recoverClearanceFailure(true);
    }
  }

  /**
   * Phase 2.3 Task B (`RESONANCE_BOOT`):
   * Runs low-intensity opposing-edge wakeup waves, center convergence ripple, and synchronized
   * 4-corner terminal wakeup while strictly preserving P2.1 Rev.1 random `restOrientation`.
   * Seamlessly enters `OPTICAL_FABRICATION` as soon as BOTH the boot wave finishes AND the real
   * backend session (or explicit DEBUG simulation) is ready.
   */
  private stepResonanceBoot(dt: number): void {
    this.environmentFoundation.enforceGameplayIsolation();
    const plan = this.boardPlan;
    const reduceMotion = this.reducedMotionQuery.matches;
    if (plan && !this.inspectionPaused) {
      plan.standbyTime += dt;
    }

    let bootCompleted = this.resonanceBoot.getDiagnostics().completed;
    if (!this.inspectionPaused) {
      this.peripheralPoseController.step(dt, reduceMotion);
      this.cornerTelemetry.step(dt, reduceMotion);
      const stepRes = this.resonanceBoot.step(dt);
      bootCompleted = stepRes.completed;
    }

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    if (this.phase2Plan) {
      this.camera.position.copy(this.phase2Plan.targetCamPos);
      this.currentLookAt.copy(this.phase2Plan.targetLookAt);
      this.camera.lookAt(this.currentLookAt);
    }

    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const prof = this.differentialLandingProfiles[i];
      const { envBoost: poseBoost } = this.peripheralPoseController.evaluatePiecePose(
        i,
        this.scratchQuat
      );

      if (this.cornerTelemetry.isCornerSlotIndex(i)) {
        const { envBoost: teleBoost } = this.cornerTelemetry.evaluateCornerPiecePose(
          i,
          prof.finalPos,
          this.scratchQuat,
          reduceMotion,
          entity.pivot.position,
          entity.pivot.quaternion
        );
        const combinedBoost = Math.min(1.0, Math.max(poseBoost, teleBoost));
        entity.pivot.scale.setScalar(1);
        entity.envBoost = combinedBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + combinedBoost * 0.65);
        entity.bodyMesh.material.emissive.setScalar(combinedBoost * 0.032);
      } else {
        // Strictly preserves P2.1 Rev.1 random restOrientation untouched while adding subtle inward breath!
        const { envBoost: bootBoost } = this.resonanceBoot.evaluateEdgePieceBootPulse(
          i,
          prof.finalPos,
          this.scratchQuat,
          entity.pivot.position,
          entity.pivot.quaternion
        );
        const combinedBoost = Math.min(1.0, Math.max(poseBoost, bootBoost));
        entity.pivot.scale.setScalar(1);
        entity.envBoost = combinedBoost;
        entity.bodyMesh.material.envMapIntensity =
          entity.baseEnvIntensity * (1 + combinedBoost * 0.65);
        entity.bodyMesh.material.emissive.setScalar(combinedBoost * 0.034);
      }
    }

    if (plan) {
      this.boardVisuals.update(plan, true);
    }
    this.emitHiddenModeProjectionsIfNeeded();

    const sessionReady = this.pendingBootIsSimulated || this.pendingBackendSession !== null;
    if (bootCompleted && sessionReady) {
      this.beginOpticalFabricationFromSession();
    }
  }

  /**
   * Phase 2.3 Task C (`OPTICAL_FABRICATION`):
   * Single fixed overhead optical emitter projects downward elliptical light fields onto the
   * Left Vertical 3 Slots, sequentially fabricating all 3 real 3D polyomino pieces within 1000ms.
   */
  private stepOpticalFabrication(dt: number): void {
    const reduceMotion = this.reducedMotionQuery.matches;
    this.stepBoardStandby(dt);

    if (this.inspectionPaused) return;
    this.humanPlacement.step(dt, reduceMotion);
    const fabRes = this.opticalFabrication.step(dt, reduceMotion);
    if (fabRes.completed) {
      const fabDiag = this.opticalFabrication.getDiagnostics();
      const presentCount = fabDiag.slots.filter((s) => s.present).length;
      const isSim = this.matchSessionIsSimulated;

      if (this.ai) {
        // The authoritative AI state is already published independently of manufacturing.
      } else if (this.clearAnimating) {
        this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'CLEARING' }, isSim);
      } else if (!isSim && this.activeBackendSession?.mode === 'human') {
        this.publishHumanGameState();
      } else {
        this.cornerTelemetry.dispatchEvent({ type: 'SET_STATE', state: 'READY' }, isSim);
      }
      if (this.confirmedMode === 'human') {
        this.cornerTelemetry.dispatchEvent(
          { type: 'HUMAN_CANDIDATES', remaining: presentCount, fabricationVisualZero: false },
          isSim
        );
      } else if (this.confirmedMode === 'llm' && !this.ai) {
        this.cornerTelemetry.dispatchEvent({ type: 'LLM_PHASE', phase: 'READY' }, isSim);
      }

      const completedInitialFabrication = this.matchSessionPhase === 'fabricating';
      this.matchInitInFlight = false;
      this.matchSessionPhase = 'ready';
      if (completedInitialFabrication && !isSim && this.activeBackendSession && !this.activeBackendSession.state.game_over) {
        this.initializeFeedback.start(performance.now(), reduceMotion);
      }
      this.publishMatchSession(true);
      this.setWallState('GAME_READY', null);
      this.updateHumanCursor();
      this.markAiVisualReady();
    }
  }

  /**
   * Ready board with fabricated candidates. Human placement runs on the
   * existing frame clock while the periphery maintains its resting poses.
   */
  private stepGameReady(dt: number): void {
    const reduceMotion = this.reducedMotionQuery.matches;
    this.stepBoardStandby(dt);
    if (!this.inspectionPaused) {
      this.opticalFabrication.step(dt, reduceMotion);
      if (this.humanPlacement.pointerId !== null) this.updateHumanDrag(this.pointerInside, false);
      this.humanPlacement.step(dt, reduceMotion);
      if (this.terminalLifecycle.isDraining()) {
        this.evaluateTerminalSafetyGateAndMaybeAscend();
      }
    }
  }

  // === Phase 2.7 Terminal Lifecycle, Safety Gate, Choreography, Convergent Wake & Origin Continuity ===

  private publishHudOpacity(opacity: number): void {
    const clamped = Math.round(THREE.MathUtils.clamp(opacity, 0, 1) * 1000) / 1000;
    if (Math.abs(clamped - this.lastPublishedHudOpacity) < 0.004) return;
    this.lastPublishedHudOpacity = clamped;
    this.onHudOpacityChange?.(clamped);
  }

  public getTerminalUiSnapshot(): TerminalUiSnapshot {
    const phase = this.terminalLifecycle.getPhase();
    const visible =
      this.wallState === 'RESULT_TRANSITION' ||
      this.wallState === 'RESULT_IDLE' ||
      this.wallState === 'RESULT_EXIT_TRANSITION';
    const interactive =
      this.wallState === 'RESULT_IDLE' &&
      phase === 'RESULT_IDLE' &&
      !this.terminalExitMutex.isLocked() &&
      !this.terminalExitPending;

    return {
      phase,
      visible,
      interactive,
      panelRevealActive: this.terminalPanelRevealActive,
      drawerRetracting: this.terminalDrawerRetracting,
      exitPending: this.terminalExitPending,
      activeExitAction: this.terminalExitMutex.getActiveAction(),
      exitErrorMessage: this.terminalExitMutex.getLastErrorMessage(),
      snapshot: this.terminalLifecycle.getSnapshot(),
      reducedMotion: this.reducedMotionQuery.matches,
    };
  }

  private publishTerminalUi(force = false): void {
    if (!this.onTerminalUiChange) return;
    const ui = this.getTerminalUiSnapshot();
    const key = [
      ui.phase,
      ui.visible ? 1 : 0,
      ui.interactive ? 1 : 0,
      ui.panelRevealActive ? 1 : 0,
      ui.drawerRetracting ? 1 : 0,
      ui.exitPending ? 1 : 0,
      ui.activeExitAction ?? '',
      ui.exitErrorMessage ?? '',
      ui.snapshot?.terminalKey ?? '',
      ui.snapshot?.successfulSteps ?? -1,
      ui.snapshot?.score ?? -1,
      ui.reducedMotion ? 1 : 0,
    ].join('|');
    if (!force && key === this.lastPublishedTerminalUiKey) return;
    this.lastPublishedTerminalUiKey = key;
    this.onTerminalUiChange(ui);
  }

  private resetTerminalStateForMatchAbort(): void {
    if (this.terminalHydrateController) {
      this.terminalHydrateController.abort();
      this.terminalHydrateController = null;
    }
    this.terminalHumanHydrating = false;
    this.terminalHumanHydrated = false;
    this.terminalLifecycle.cancelAndReset();
    this.terminalExitMutex.reset();
    this.convergentWake.clearAll();
    this.terminalPlan = null;
    this.terminalPanelRevealActive = false;
    this.terminalDrawerRetracting = false;
    this.terminalExitPending = false;
    this.terminalExitHandoffMode = null;
    this.publishHudOpacity(1);
    this.publishTerminalUi(true);
  }

  /**
   * Registers an authoritative terminal commit (`game_over === true && run_state !== 'failed'`),
   * locks all subsequent human/AI input immediately, and hydrates authoritative `successful_steps`
   * for Human mode via one read-only `GET /api/games/{id}` while draining (resolving OBS-01).
   */
  private registerAuthoritativeTerminalCommit(
    session: BackendCreateGameResponse,
    hadTerminalClearance: boolean,
    fallbackSteps: number
  ): void {
    if (!session.state.game_over || session.run_state === 'failed') return;
    const isHuman = session.mode === 'human';
    const commitRes = this.terminalLifecycle.commitAuthoritativeTerminal(
      session,
      this.matchGeneration,
      {
        hadTerminalClearance,
        fallbackSteps,
        stepsAuthoritative: !isHuman,
      }
    );
    if (!commitRes.accepted) return;

    this.updateHumanCursor();
    this.publishTerminalUi(true);

    if (isHuman) {
      this.terminalHumanHydrating = true;
      this.terminalHumanHydrated = false;
      this.terminalHydrateController?.abort();
      const ctrl = new AbortController();
      this.terminalHydrateController = ctrl;
      const boundGen = this.matchGeneration;
      const gameId = session.game_id;
      void getRealGameSession(gameId, 'human', { signal: ctrl.signal }).then((res) => {
        if (this.disposed || this.terminalHydrateController !== ctrl || boundGen !== this.matchGeneration) {
          return;
        }
        this.terminalHydrateController = null;
        this.terminalHumanHydrating = false;
        if (res.ok && res.session.state.game_over) {
          this.activeBackendSession = res.session;
          this.humanStepCount = res.session.successful_steps;
          this.terminalLifecycle.hydrateAuthoritativeSession(res.session, boundGen);
          if (!this.clearAnimating) {
            this.cornerTelemetry.dispatchEvent(
              {
                type: 'ACTION_ACCEPTED',
                stepCount: res.session.successful_steps,
                score: res.session.state.score,
                occupiedCells: countOccupiedBoardCells(res.session.state.board),
              },
              false
            );
          }
        }
        this.terminalHumanHydrated = true;
        this.publishTerminalUi(true);
      });
    } else {
      this.terminalHumanHydrating = false;
      this.terminalHumanHydrated = true;
    }
  }

  /**
   * Independent per-frame Terminal Visual Safety Gate evaluation (ZERO hardcoded timers!).
   * Launches `TERMINAL_ASCENSION` strictly once ALL 10 dynamic conditions pass.
   */
  private evaluateTerminalSafetyGateAndMaybeAscend(): void {
    const session = this.activeBackendSession;
    const destDiag = this.materialDestruction.getDiagnostics();
    const fabDiag = this.opticalFabrication.getDiagnostics();
    const snap = this.terminalLifecycle.getSnapshot();
    const isHuman = (snap?.mode ?? session?.mode) === 'human';

    const evaluation = this.terminalLifecycle.evaluateDrainingGate({
      authoritativeTerminalCommitted: Boolean(session?.state.game_over && snap?.gameOver),
      isErrorOrFailedState: session?.run_state === 'failed' || this.matchSessionPhase === 'error',
      noMoveOrAiExecuteInFlight: this.moveStatus === 'idle' && this.moveController === null,
      placementOrImpulseComplete: !this.humanPlacement.isMotionOrDragBusy(),
      resonanceClearanceInactive:
        !this.resonanceClearance.isActive() &&
        !this.xrayBreathingWave.isActive() &&
        !this.clearAnimating,
      materialDestructionDrained: !this.materialDestruction.isActive(),
      activeDestructionElements: destDiag.totalActiveElements,
      peripheralRecoverySettled: this.peripheralPoseController.isSettledAtRest(),
      contactRipplesFinished: !this.humanPlacement.hasActiveContactRipples(),
      opticalFabricationIdle: !fabDiag.active,
      authoritativeSnapshotSynced: snap !== null && (!isHuman || (!this.terminalHumanHydrating && this.terminalHumanHydrated)),
      lifecycleStillActive:
        !this.disposed &&
        this.wallState === 'GAME_READY' &&
        this.terminalLifecycle.getBoundGeneration() === this.matchGeneration,
    });

    if (evaluation.passed && this.terminalLifecycle.getPhase() === 'TERMINAL_VISUAL_SAFE') {
      this.startTerminalAscension();
    }
  }

  private startTerminalAscension(): void {
    const snap = this.terminalLifecycle.getSnapshot();
    if (!snap || !this.terminalLifecycle.beginAscension()) return;

    // Terminate AI orchestrator cleanly while keeping activeBackendSession until formal exit closes it
    this.teardownXRayForHigherPriorityTransition();
    this.ai?.dispose();
    this.ai = null;
    this.aiVisualVersion = null;
    this.aiPeripheralIndex = -1;
    this.clearLabActive = false;

    const aspect =
      this.canvasCssHeight > 0
        ? this.canvasCssWidth / this.canvasCssHeight
        : this.camera.aspect || 1.6;
    const reducedMotion = this.reducedMotionQuery.matches;

    const startPositions = this.entities.map((e) => e.pivot.position);
    const startQuaternions = this.entities.map((e) => e.pivot.quaternion);
    const startEnvBoosts = this.entities.map((e) => e.envBoost);
    const pieceIds = this.entities.map((e) => e.piece.id);

    this.terminalPlan = new TerminalChoreographyPlan({
      layout: this.clusterLayout,
      pieceIds,
      startPositions,
      startQuaternions,
      startEnvBoosts,
      pieceBoundingRadii: this.entityBoundingRadii,
      startCamPos: this.camera.position,
      startLookAt: this.currentLookAt,
      aspect,
      fovDeg: this.camera.fov,
      reducedMotion,
    });

    // Extract AUTHENTIC Convergent Wake sources strictly from frozen remaining board cells & unconsumed candidates
    const materialLedger = this.humanPlacement.getMaterialLedger();
    const boardSources: WakeBoardSourceCell[] = snap.remainingBoardCells.map(({ row, col }) => ({
      row,
      col,
      material: materialLedger[row * BOARD_SIZE + col] ?? 'unknown',
    }));
    const rawCandSources = this.opticalFabrication.getRemainingCandidateCellSources();
    const candidateSources = rawCandSources.filter(
      (cs) => snap.availablePieces[cs.slotIndex] !== null
    );

    this.convergentWake.start({
      boardSources,
      candidateSources,
      pieceStartPositions: startPositions,
      reducedMotion,
    });

    this.terminalPanelRevealActive = false;
    this.terminalDrawerRetracting = false;
    this.terminalExitPending = false;
    this.terminalRunCount += 1;
    this.lastTerminalCameraAudit = null;
    this.lastTerminalWakeDiag = null;
    this.canvas.style.cursor = 'default';
    this.setWallState('TERMINAL_ASCENSION', null);
    this.publishMatchSession(true);
    this.publishTerminalUi(true);
  }

  private writeTerminalPiecePose(
    index: number,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    baseEnvBoost: number,
    absorptionBoost: number
  ): void {
    const entity = this.entities[index];
    entity.pivot.position.copy(pos);
    entity.pivot.quaternion.copy(quat);
    entity.pivot.scale.setScalar(1);
    const totalBoost = Math.min(1.0, baseEnvBoost + absorptionBoost);
    entity.envBoost = totalBoost;
    entity.bodyMesh.material.envMapIntensity =
      entity.baseEnvIntensity * (1 + totalBoost * 0.72);
    entity.bodyMesh.material.emissive.setScalar(totalBoost * 0.042);
    if (entity.inlay && entity.inlay.mesh.visible) {
      entity.inlay.mesh.visible = false;
      entity.inlay.mesh.material.opacity = 0;
    }
  }

  private stepTerminalAscension(dt: number): void {
    const plan = this.terminalPlan;
    if (!plan) return;
    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;
    const effDt = this.inspectionPaused ? 0 : dt;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    const pieceBaseBoosts = new Float32Array(this.entities.length);
    const out = plan.stepPhase1(effDt, this.camera, (idx, pos, quat, envBoost) => {
      const entity = this.entities[idx];
      entity.pivot.position.copy(pos);
      entity.pivot.quaternion.copy(quat);
      pieceBaseBoosts[idx] = envBoost;
    });
    this.currentLookAt.copy(plan.liveLookAt);

    // Step Convergent Wake against LIVE moving 28 real piece positions
    const absorptionBoosts = this.convergentWake.step(effDt, this.entityPositionRefs, {
      onBoardCellDetached: (row, col) => {
        this.humanPlacement.hideCellForTerminalWake(row, col);
      },
      onCandidateSlotRetract: (slotIdx, p) => {
        this.opticalFabrication.setTerminalRetractProgress(slotIdx, p);
      },
    });

    for (let i = 0; i < this.entities.length; i++) {
      this.writeTerminalPiecePose(
        i,
        this.entities[i].pivot.position,
        this.entities[i].pivot.quaternion,
        pieceBaseBoosts[i],
        absorptionBoosts[i]
      );
    }

    // Step A3 Inverse Fabrication (100ms delay, 650ms duration, 45% grid highlight, 70ms matrix stagger)
    if (out.inverseFabricationProgress > 0.001) {
      this.terminalLifecycle.markTimeline('T7_inverseFabricationStartMs');
    }
    this.boardVisuals.updateInverseFabrication(
      out.inverseFabricationProgress,
      this.boardPlan,
      TERMINAL_CHOREOGRAPHY_CONFIG.a3InverseFabrication
    );
    this.cornerTelemetry.setInverseRetract(out.inverseFabricationProgress);
    if (out.inverseFabricationProgress < 0.999) {
      this.cornerTelemetry.step(effDt, reduceMotion);
    } else {
      this.terminalLifecycle.markTimeline('T9_inverseFabricationEndMs');
      this.cornerTelemetry.resetAndHide();
    }
    this.publishHudOpacity(out.hudFadeOpacity);

    const wakeDiag = this.convergentWake.getDiagnostics();
    if (wakeDiag.activeParticles > 0 && wakeDiag.activeParticles >= wakeDiag.peakActiveParticles) {
      this.terminalLifecycle.markTimeline('T8_convergentWakePeakMs');
    }
    if (out.isFlybyPeak) {
      this.terminalLifecycle.markTimeline('T10_helicalFlybyPeakMs');
    }
    if (out.isUnfoldingStarted) {
      this.terminalLifecycle.markTimeline('T11_orbitalUnfoldingStartMs');
    }

    // Smoothly awaken main UI Dark Material Universe gallery lighting during Orbital Unfolding
    this.envMacroCenterScratch.set(out.clusterCenterX, out.clusterCenterY, out.clusterCenterZ);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    if (out.galleryRevealShouldTrigger) {
      this.environmentFoundation.triggerProgressiveReveal(reduceMotion);
    }

    if (out.phase1Complete) {
      this.lastTerminalWakeDiag = this.convergentWake.getDiagnostics();
      this.boardVisuals.resetAndHide();
      this.cornerTelemetry.resetAndHide();
      this.humanPlacement.reset();
      this.opticalFabrication.clearPieces();
      this.publishHudOpacity(0);
      this.terminalLifecycle.enterResultTransition();
      this.setWallState('RESULT_TRANSITION', null);
      this.publishTerminalUi(true);
    }
  }

  private stepResultTransition(dt: number): void {
    const plan = this.terminalPlan;
    if (!plan) return;
    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;
    const effDt = this.inspectionPaused ? 0 : dt;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    const absorptionBoosts = this.convergentWake.step(effDt, this.entityPositionRefs);
    const out = plan.stepPhase2(effDt, this.camera, (idx, pos, quat, envBoost) => {
      this.writeTerminalPiecePose(idx, pos, quat, envBoost, absorptionBoosts[idx]);
    });
    this.currentLookAt.copy(plan.liveLookAt);

    this.envMacroCenterScratch.set(out.clusterCenterX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.environmentFoundation.triggerProgressiveReveal(reduceMotion);

    if (out.panelRevealShouldTrigger && !this.terminalPanelRevealActive) {
      this.terminalPanelRevealActive = true;
      this.terminalLifecycle.markTimeline('T13_resultPanelStaggerStartMs');
      this.publishTerminalUi(true);
    }

    if (out.phase2Complete) {
      this.lastTerminalWakeDiag = this.convergentWake.getDiagnostics();
      this.convergentWake.clearAll();
      this.terminalPanelRevealActive = true;
      this.terminalLifecycle.enterResultIdle();
      this.setWallState('RESULT_IDLE', null);
      this.publishTerminalUi(true);
    }
  }

  private stepResultIdle(dt: number): void {
    const plan = this.terminalPlan;
    if (!plan) return;
    const reduceMotion = this.reducedMotionQuery.matches || plan.reducedMotion;
    const effDt = this.inspectionPaused ? 0 : dt;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    const out = plan.stepResultIdle(effDt, this.camera, (idx, pos, quat, envBoost) => {
      this.writeTerminalPiecePose(idx, pos, quat, envBoost, 0);
    });
    this.currentLookAt.copy(plan.liveLookAt);

    this.envMacroCenterScratch.set(out.clusterCenterX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;
    this.environmentFoundation.triggerProgressiveReveal(reduceMotion);
  }

  private stepResultExitTransition(dt: number): void {
    const plan = this.terminalPlan;
    if (!plan) return;
    const effDt = this.inspectionPaused ? 0 : dt;

    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);

    const out = plan.stepExitTransition(effDt, this.camera, (idx, pos, quat, envBoost) => {
      this.writeTerminalPiecePose(idx, pos, quat, envBoost, 0);
    });
    this.currentLookAt.copy(plan.liveLookAt);

    this.envMacroCenterScratch.set(out.clusterCenterX, 0, 0);
    this.envMacroCenterActive = this.envMacroCenterScratch;

    if (out.drawerComplete) {
      this.terminalLifecycle.markTimeline('T16_drawerRetractionCompleteMs');
    }

    if (out.exitComplete) {
      this.completeTerminalExitHandoff();
    }
  }

  /**
   * Formal unified P2.7 exit trigger (`01 PLAY AGAIN`, `02 CHANGE MODE`, `03 RETURN TO ORIGIN`).
   * Protected by `TerminalExitMutex`; guarantees clean backend lifecycle handling, honest error
   * recovery on Play Again creation failure, unified 450ms Drawer Retraction, and zero-jump handoff.
   */
  public async triggerTerminalExit(action: TerminalExitAction): Promise<boolean> {
    const snap = this.terminalLifecycle.getSnapshot();
    const plan = this.terminalPlan;
    if (this.wallState !== 'RESULT_IDLE' || !snap || !plan) {
      if (this.terminalExitMutex.isLocked()) {
        this.terminalExitMutex.tryAcquire(action);
      }
      return false;
    }

    if (!this.terminalExitMutex.tryAcquire(action)) {
      return false;
    }

    this.terminalExitPending = true;
    this.publishTerminalUi(true);

    if (action === 'play_again') {
      const mode = snap.mode;
      const closing = this.closeMatch();
      const closed = await closing;
      if (this.disposed || this.wallState !== 'RESULT_IDLE') {
        this.terminalExitPending = false;
        this.terminalExitMutex.reset();
        return false;
      }
      if (closed && !closed.ok && closed.httpStatus !== 404) {
        this.terminalExitPending = false;
        this.terminalExitMutex.releaseWithError(
          closed.detail ? `旧对局关闭未确认 · ${closed.detail}` : '旧对局关闭未确认，请重试或选择其他出口。'
        );
        this.publishTerminalUi(true);
        return false;
      }
      this.activeBackendSession = null;
      this.pendingBackendSession = null;

      // Play Again inherits the finished match's authoritative model and resolves its exact credential only when needed.
      const inheritedModelId: QModelId | null =
        mode === 'q_learning'
          ? (snap.model?.model_id ?? this.activeAuthoritativeModel?.model_id ?? null)
          : null;
      const inheritedLlmConfig = mode === 'llm' ? await this.resolveActiveLlmLaunch() : null;
      if (this.disposed || this.wallState !== 'RESULT_IDLE') {
        this.terminalExitPending = false;
        this.terminalExitMutex.reset();
        return false;
      }
      if (mode === 'llm' && !inheritedLlmConfig) {
        this.terminalExitPending = false;
        this.terminalExitMutex.releaseWithError('密钥已清除或无法读取，请选择切换模型并重新配置。');
        this.publishTerminalUi(true);
        return false;
      }

      // Create brand-new authoritative backend session BEFORE entering BOARD_STANDBY (NO auto AI start!)
      const created = await createRealGameSession(mode, {
        modelId: inheritedModelId,
        llm: inheritedLlmConfig,
      });
      if (this.disposed || this.wallState !== 'RESULT_IDLE') {
        if (created.ok) void closeRealGameSession(created.session);
        this.terminalExitPending = false;
        this.terminalExitMutex.reset();
        return false;
      }
      if (!created.ok) {
        this.terminalExitPending = false;
        const msg = `新对局创建失败 · ${formatSafeBackendError(created)}`;
        this.terminalExitMutex.releaseWithError(msg);
        this.publishTerminalUi(true);
        return false;
      }
      if (mode === 'q_learning' && inheritedModelId !== null) {
        const verified = verifyCreatedSessionModelIdentity(inheritedModelId, created.session);
        if (!verified.ok) {
          void closeRealGameSession(created.session);
          this.terminalExitPending = false;
          this.terminalExitMutex.releaseWithError(`新对局模型核验失败 · ${verified.reason}`);
          this.publishTerminalUi(true);
          return false;
        }
      }
      if (mode === 'llm' && inheritedLlmConfig !== null) {
        const verified = verifyCreatedLlmSessionBinding(inheritedLlmConfig, created.session);
        if (!verified.ok) {
          void closeRealGameSession(created.session);
          this.terminalExitPending = false;
          this.terminalExitMutex.releaseWithError(`新对局 LLM 绑定核验失败 · ${verified.reason}`);
          this.publishTerminalUi(true);
          return false;
        }
      }

      this.activeAuthoritativeModel =
        mode === 'q_learning' ? (created.session.model ?? snap.model ?? null) : null;
      this.activeAuthoritativeLlmBinding =
        mode === 'llm' ? (created.session.llm ?? snap.llm ?? null) : null;
      this.precreatedStandbySession = created.session;
      this.precreatedStandbyRttMs = created.rttMs;
      this.terminalExitHandoffMode = mode;
    } else if (action === 'change_model' && (snap.mode === 'llm' || snap.mode === 'q_learning')) {
      // CHANGE MODEL: close finished session cleanly, preserve mode target to enter LLM Studio / Evolution Lab directly
      void this.closeMatch();
      if (this.precreatedStandbySession) {
        const staleStandby = this.precreatedStandbySession;
        this.precreatedStandbySession = null;
        this.precreatedStandbyRttMs = null;
        void closeRealGameSession(staleStandby);
      }
      this.activeBackendSession = null;
      this.pendingBackendSession = null;
      this.terminalExitHandoffMode = snap.mode;
    } else {
      // CHANGE MODE & RETURN TO ORIGIN: close old session cleanly, create ZERO new games, clear Q model & LLM credentials!
      void this.closeMatch();
      this.abortEvolutionRequestsAndReset(true);
      this.abortLlmStudioRequestsAndReset(true);
      this.activeBackendSession = null;
      this.pendingBackendSession = null;
      this.terminalExitHandoffMode = null;
    }

    // Begin unified 450ms Drawer Retraction + smooth recenter
    this.terminalLifecycle.beginExitTransition();
    this.terminalDrawerRetracting = true;
    plan.startExitTransition(action);
    this.setWallState('RESULT_EXIT_TRANSITION', null);
    this.publishTerminalUi(true);
    return true;
  }

  private completeTerminalExitHandoff(): void {
    const plan = this.terminalPlan;
    if (!plan) return;
    const action = plan.activeExitAction;
    const handoffMode = this.terminalExitHandoffMode;
    const liveOrbitAngle = plan.orbitAngle;
    const liveMicroTime = plan.microTime;
    const reducedMotion = this.reducedMotionQuery.matches || plan.reducedMotion;

    this.lastTerminalCameraAudit = plan.getCameraSafetyAudit();
    if (!this.lastTerminalWakeDiag) {
      this.lastTerminalWakeDiag = this.convergentWake.getDiagnostics();
    }

    this.convergentWake.clearAll();
    this.terminalPlan = null;
    this.terminalPanelRevealActive = false;
    this.terminalDrawerRetracting = false;
    this.terminalExitPending = false;
    this.terminalExitHandoffMode = null;
    this.publishHudOpacity(1);
    this.terminalLifecycle.finishExitToGameplayActive();
    this.terminalExitMutex.completeAndRelease();
    this.publishTerminalUi(true);

    if (action === 'play_again' && handoffMode) {
      // Reuse existing Phase 2 transition -> BOARD_CONSTRUCTING -> BOARD_STANDBY with fresh session ready!
      this.startPhase2TransitionForMode(handoffMode, true);
      return;
    }

    if (action === 'change_model' && (handoffMode === 'llm' || handoffMode === 'q_learning')) {
      const perturbations = this.clusterLayout.slots.map(() => ({
        offsetPos: new THREE.Vector3(0, 0, 0),
        offsetQuat: new THREE.Quaternion(),
        linearVel: new THREE.Vector3(0, 0, 0),
        angularVel: new THREE.Vector3(0, 0, 0),
      }));
      this.clusterRuntime = {
        layout: this.clusterLayout,
        formTracks: [],
        formTotalDuration: 0,
        reducedMotion,
        startCameraPullback: this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0,
        startWallRotX: 0,
        startWallRotY: 0,
        startCamX: 0,
        startCamY: 0,
        perturbations,
        formElapsed: 0,
        orbitAngle: liveOrbitAngle,
        microTime: liveMicroTime,
      };
      this.currentCameraPullback =
        this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
      this.camera.position.set(0, 0, this.clusterCameraZ);
      this.currentLookAt.set(0, 0, 0);
      this.camera.lookAt(this.currentLookAt);
      this.selectedMode = handoffMode;
      this.panelShiftTarget = 1;
      this.panelShiftProgress = 1;

      if (handoffMode === 'llm') {
        if (this.activeLlmLaunchConfig) {
          this.llmState.hydrateFromLaunchConfig(this.activeLlmLaunchConfig.selection);
        }
        this.startLlmStudioScanEnter();
      } else {
        this.wallState = 'MODE_PANEL_OPEN';
        this.enterEvolutionLab();
      }
      return;
    }

    if (action === 'change_mode') {
      // Hand off directly to main UI F1.3 Rev.2 ClusterRuntimePlan -> existing expandCluster()!
      const perturbations = this.clusterLayout.slots.map(() => ({
        offsetPos: new THREE.Vector3(0, 0, 0),
        offsetQuat: new THREE.Quaternion(),
        linearVel: new THREE.Vector3(0, 0, 0),
        angularVel: new THREE.Vector3(0, 0, 0),
      }));
      this.clusterRuntime = {
        layout: this.clusterLayout,
        formTracks: [],
        formTotalDuration: 0,
        reducedMotion,
        startCameraPullback: this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0,
        startWallRotX: 0,
        startWallRotY: 0,
        startCamX: 0,
        startCamY: 0,
        perturbations,
        formElapsed: 0,
        orbitAngle: liveOrbitAngle,
        microTime: liveMicroTime,
      };
      this.currentCameraPullback =
        this.baseCameraZ > 0 ? this.clusterCameraZ / this.baseCameraZ - 1 : 0;
      this.camera.position.set(0, 0, this.clusterCameraZ);
      this.currentLookAt.set(0, 0, 0);
      this.camera.lookAt(this.currentLookAt);
      this.wallState = 'CLUSTER_IDLE';
      this.expandCluster();
      return;
    }

    // 03 RETURN TO ORIGIN: hand off directly to existing F1.2 Rev.3 Reverse Reconstruction -> WALL_IDLE!
    this.reconstructToWall();
  }

  public getTerminalConfig() {
    return {
      choreography: TERMINAL_CHOREOGRAPHY_CONFIG,
      convergentWake: CONVERGENT_WAKE_CONFIG,
    };
  }

  public getTerminalDiagnostics(): TerminalSystemDiagnostics {
    return {
      wallState: this.wallState,
      phase: this.terminalLifecycle.getPhase(),
      runCount: this.terminalRunCount,
      snapshot: this.terminalLifecycle.getSnapshot(),
      gate: this.terminalLifecycle.getDiagnostics(),
      cameraAudit: this.terminalPlan
        ? this.terminalPlan.getCameraSafetyAudit()
        : this.lastTerminalCameraAudit,
      wake: this.convergentWake.isActive()
        ? this.convergentWake.getDiagnostics()
        : (this.lastTerminalWakeDiag ?? this.convergentWake.getDiagnostics()),
      exitMutex: this.terminalExitMutex.getDiagnostics(),
      panelRevealActive: this.terminalPanelRevealActive,
      drawerRetracting: this.terminalDrawerRetracting,
      hudOpacity: this.lastPublishedHudOpacity,
      precreatedStandbyGameId: this.precreatedStandbySession?.game_id ?? null,
      rendererMemory: {
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        programs: this.renderer.info.programs?.length ?? 0,
        drawCalls: this.lastFrameDrawCalls || this.renderer.info.render.calls,
        triangles: this.lastFrameTriangles || this.renderer.info.render.triangles,
      },
    };
  }

  /** Projects the 3 real mode entry pieces into viewport CSS coordinates for zero-re-render spatial captions. */
  private computeModeEntryProjections(visibilityFade = 1.0): ModeEntryScreenProjection[] {
    const width = this.canvasCssWidth || this.canvas.clientWidth || 1440;
    const height = this.canvasCssHeight || this.canvas.clientHeight || 900;
    const active =
      this.wallState === 'CLUSTER_EXPANDING' ||
      this.wallState === 'CLUSTER_EXPANDED' ||
      this.wallState === 'MODE_RETURNING' ||
      this.wallState === 'MODE_PANEL_OPEN';

    this.camera.updateMatrixWorld();
    const out: ModeEntryScreenProjection[] = [];

    for (const anchor of this.modeEntryAnchors) {
      const slotIdx = this.clusterLayout.slots.findIndex((s) => s.pieceId === anchor.pieceId);
      const entity = slotIdx >= 0 ? this.entities[slotIdx] : undefined;
      const slot = slotIdx >= 0 ? this.clusterLayout.slots[slotIdx] : undefined;

      if (!entity || !slot) continue;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      const sc = entity.pivot.scale.x;
      const pos = entity.pivot.position;
      const quat = entity.pivot.quaternion;
      const hz = slot.halfThickness;

      for (let c = 0; c < slot.localCellOffsets.length; c++) {
        const o = slot.localCellOffsets[c];
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sy = -1; sy <= 1; sy += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
              this.projCornerScratch
                .set(
                  (o.x + sx * CELL_OBB_HALF_XY) * sc,
                  (o.y + sy * CELL_OBB_HALF_XY) * sc,
                  (o.z + sz * hz) * sc
                )
                .applyQuaternion(quat)
                .add(pos)
                .project(this.camera);
              const px = (this.projCornerScratch.x * 0.5 + 0.5) * width;
              const py = (0.5 - this.projCornerScratch.y * 0.5) * height;
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (py < minY) minY = py;
              if (py > maxY) maxY = py;
            }
          }
        }
      }

      const centerCssX = (minX + maxX) * 0.5;
      const centerCssY = (minY + maxY) * 0.5;

      // Project the center of the solid surface-inlay patch (guaranteed interior solid cell on irregular polyomino!)
      if (entity.inlay) {
        this.projCornerScratch
          .copy(entity.inlay.mesh.position)
          .multiplyScalar(sc)
          .applyQuaternion(quat)
          .add(pos)
          .project(this.camera);
      } else {
        this.projCornerScratch.copy(pos).project(this.camera);
      }
      const hitCssX = (this.projCornerScratch.x * 0.5 + 0.5) * width;
      const hitCssY = (0.5 - this.projCornerScratch.y * 0.5) * height;

      const hovered = this.hoveredModeEntryId === anchor.pieceId;
      const selected =
        this.wallState === 'MODE_PANEL_OPEN' && this.selectedMode === anchor.mode;

      const labelCssX = THREE.MathUtils.clamp(centerCssX + anchor.labelOffsetCss[0], 110, width - 110);
      const labelCssY = THREE.MathUtils.clamp(maxY + anchor.labelOffsetCss[1], 76, height - 74);

      const panelOpacity =
        this.wallState === 'MODE_PANEL_OPEN' ? (selected ? 0.95 : 0.42) : 1.0;
      const opacity = active ? visibilityFade * panelOpacity : 0;

      out.push({
        pieceId: anchor.pieceId,
        mode: anchor.mode,
        modeLabel: anchor.modeLabel,
        indexLabel: anchor.indexLabel,
        subtitle: anchor.subtitle,
        selectionSlot: anchor.selectionSlot,
        visible: active && opacity > 0.01,
        opacity: Math.round(opacity * 1000) / 1000,
        hovered,
        selected,
        centerCssX: Math.round(centerCssX * 10) / 10,
        centerCssY: Math.round(centerCssY * 10) / 10,
        hitCssX: Math.round(hitCssX * 10) / 10,
        hitCssY: Math.round(hitCssY * 10) / 10,
        labelCssX: Math.round(labelCssX * 10) / 10,
        labelCssY: Math.round(labelCssY * 10) / 10,
        screenBox: {
          minX: Math.round(minX * 10) / 10,
          maxX: Math.round(maxX * 10) / 10,
          minY: Math.round(minY * 10) / 10,
          maxY: Math.round(maxY * 10) / 10,
          width: Math.round((maxX - minX) * 10) / 10,
          height: Math.round((maxY - minY) * 10) / 10,
        },
        scale: Math.round(sc * 10000) / 10000,
      });
    }

    return out;
  }

  private emitModeEntryProjections(visibilityFade: number): void {
    if (!this.onModeEntriesFrame) return;
    this.lastModeProjectionsVisible = true;
    this.onModeEntriesFrame(this.computeModeEntryProjections(visibilityFade));
  }

  private emitHiddenModeProjectionsIfNeeded(): void {
    if (!this.lastModeProjectionsVisible || !this.onModeEntriesFrame) return;
    this.lastModeProjectionsVisible = false;
    this.onModeEntriesFrame(this.computeModeEntryProjections(0));
  }

  private emitReturnHintFrame(
    visible: boolean,
    hovered: boolean,
    cssX: number,
    cssY: number
  ): void {
    if (!this.onOrbitalReturnHintFrame) return;
    if (!visible && !this.lastReturnHintVisible) return;
    this.lastReturnHintVisible = visible;
    this.onOrbitalReturnHintFrame({ visible, hovered, cssX, cssY });
  }

  private emitHiddenReturnHintIfNeeded(): void {
    if (!this.lastReturnHintVisible || !this.onOrbitalReturnHintFrame) return;
    this.lastReturnHintVisible = false;
    this.onOrbitalReturnHintFrame({ visible: false, hovered: false, cssX: 0, cssY: 0 });
  }

  private stepReverseReconstruction(dt: number): void {
    const recon = this.reconstruction;
    if (!recon) return;

    this.reconstructElapsed = Math.min(recon.totalDuration, this.reconstructElapsed + dt);
    const elapsed = this.reconstructElapsed;
    const globalP =
      recon.totalDuration > 0 ? THREE.MathUtils.clamp(elapsed / recon.totalDuration, 0, 1) : 1;

    // Smoothly return any residual wall tilt to exact neutral center
    const centerT = smoothstep(0, 0.55, globalP);
    this.wallGroup.rotation.x = this.reconstructStartWallRotX * (1 - centerT);
    this.wallGroup.rotation.y = this.reconstructStartWallRotY * (1 - centerT);

    // Synchronized camera push-in back to exact F1.1 Rev.2 85.5% framing (FOV strictly 26°).
    // Interpolates from the exact live start camera position & lookAt (seamlessly handling both
    // F1.2–F1.4 Z-axis pullback AND F1.5.5 70° top-down Phase 2 handoff camera!).
    const camP = Math.pow(globalP, 0.88);
    const camQuintic = camP * camP * camP * (camP * (camP * 6 - 15) + 10);
    const camEase = recon.reducedMotion ? smoothstep(0, 1, globalP) : camQuintic;
    this.currentCameraPullback = this.reconstructStartPullback * (1 - camEase);
    this.camera.position.set(
      THREE.MathUtils.lerp(this.reconstructStartCamPos.x, 0, centerT),
      THREE.MathUtils.lerp(this.reconstructStartCamPos.y, 0, camEase),
      THREE.MathUtils.lerp(this.reconstructStartCamPos.z, this.baseCameraZ, camEase)
    );
    this.lookAtScratch.set(
      THREE.MathUtils.lerp(this.reconstructStartLookAt.x, 0, camEase),
      THREE.MathUtils.lerp(this.reconstructStartLookAt.y, 0, camEase),
      THREE.MathUtils.lerp(this.reconstructStartLookAt.z, 0.25, camEase)
    );
    this.currentLookAt.copy(this.lookAtScratch);
    this.camera.lookAt(this.currentLookAt);

    // Restore recessed obsidian backing plate smoothly as blocks close into the 10×10 seams
    if (this.backPlaneMesh) {
      const fadeIn = recon.reducedMotion
        ? smoothstep(0.3, 0.85, globalP)
        : smoothstep(0.62, 0.96, globalP);
      const opacity =
        this.reconstructStartBackOpacity + (1 - this.reconstructStartBackOpacity) * fadeIn;
      this.backPlaneMesh.material.opacity = opacity;
      this.backPlaneMesh.visible = opacity > 0.01;
    }

    const scaleResetT = smoothstep(0, 0.42, globalP);
    const inlayFade = 1 - smoothstep(0, 0.24, globalP);

    // Update all N rigid pieces along individual cubic Bézier seating arcs & shortest-arc quaternions
    for (let i = 0; i < this.entities.length; i++) {
      const entity = this.entities[i];
      const plan = recon.plans[i];

      const { envBoost } = evaluatePieceReconstruction(
        plan,
        elapsed,
        recon.reducedMotion,
        this.scratchVec3,
        this.scratchQuat
      );

      entity.pivot.position.copy(this.scratchVec3);
      entity.pivot.quaternion.copy(this.scratchQuat);
      entity.pivot.scale.setScalar(
        THREE.MathUtils.lerp(entity.reconstructStartScale, 1.0, scaleResetT)
      );
      entity.envBoost = envBoost;
      entity.bodyMesh.material.envMapIntensity =
        entity.baseEnvIntensity * (1 + envBoost * 0.45);
      entity.bodyMesh.material.emissive.setScalar(envBoost * 0.018);

      if (entity.inlay && entity.inlay.mesh.visible) {
        const op = entity.inlay.mesh.material.opacity * inlayFade;
        entity.inlay.mesh.material.opacity = op;
        if (op <= 0.01 || inlayFade <= 0.01) {
          entity.inlay.mesh.visible = false;
          entity.inlay.mesh.material.opacity = 0;
        }
      }
    }

    if (elapsed >= recon.totalDuration) {
      this.finishReconstructionToIdle();
    }
  }

  private finishReconstructionToIdle(): void {
    this.reconstruction = null;
    this.reconstructElapsed = 0;
    this.currentCameraPullback = 0;

    // Keep smoothPointer gently synced from neutral so hover parallax resumes without snapping
    this.smoothPointer.set(0, 0);
    this.wallGroup.rotation.set(0, 0, 0);
    this.wallGroup.scale.setScalar(1);
    this.camera.position.set(0, 0, this.baseCameraZ);
    this.currentLookAt.set(0, 0, 0.25);
    this.camera.lookAt(this.currentLookAt);

    if (this.backPlaneMesh) {
      this.backPlaneMesh.visible = true;
      this.backPlaneMesh.material.opacity = 1;
    }

    for (const entity of this.entities) {
      entity.liftZ = 0;
      entity.velZ = 0;
      entity.tiltX = 0;
      entity.velTiltX = 0;
      entity.tiltY = 0;
      entity.velTiltY = 0;
      entity.envBoost = 0;
      entity.reconstructStartScale = 1;

      entity.pivot.position.set(entity.baseX, entity.baseY, entity.baseZ);
      entity.pivot.quaternion.identity();
      entity.pivot.scale.setScalar(1);
      entity.bodyMesh.material.envMapIntensity = entity.baseEnvIntensity;
      entity.bodyMesh.material.emissive.setScalar(0);
      if (entity.inlay) {
        entity.inlay.mesh.visible = false;
        entity.inlay.mesh.material.opacity = 0;
        entity.inlay.mesh.material.envMapIntensity = entity.inlay.baseEnvIntensity;
      }
    }

    this.heroTypoReentering = false;
    this.setWallState('WALL_IDLE', null);

    // Re-evaluate raycast seamlessly if pointer is currently resting on the wall
    if (this.pointerInside && this.finePointerQuery.matches) {
      this.updateRaycast();
    }
  }

  // === F1.6.0 Dark Material Universe Environment Diagnostics & Dev/QA Tracking API (zero visible UI) ===

  public getEnvironmentConfig(): typeof ENVIRONMENT_FOUNDATION_CONFIG {
    return ENVIRONMENT_FOUNDATION_CONFIG;
  }

  public getEnvironmentDiagnostics(): EnvironmentDiagnostics {
    return this.environmentFoundation.getDiagnostics();
  }

  /**
   * Dev/QA A/B inspection toggle between frozen `'f160_baseline'` and `'f160_rev1'` spatial depth refinement.
   * Zero visible product UI; allows exact same-phase comparison and instant rollback.
   */
  public setEnvironmentProfile(profile: EnvironmentProfileMode): void {
    this.environmentFoundation.setProfile(profile);
  }

  public getEnvironmentProfile(): EnvironmentProfileMode {
    return this.environmentFoundation.getProfile();
  }

  /**
   * Dev/QA verification helper for BG-02.3 dynamic tracking, damping, adaptive cone coverage,
   * and 0/255 negative space across left/center/right horizontal cluster positions.
   * Never exposed as a user-facing product control; automatically cleared when leaving CLUSTER_IDLE.
   */
  public setEnvironmentDebugClusterPose(options: EnvironmentTrackingDebugOptions | null): void {
    this.environmentFoundation.setDebugPoseOverride(options);
  }

  public clearEnvironmentDebugClusterPose(): void {
    this.environmentFoundation.clearDebugPoseOverride();
  }

  // === F1.6.1 Spatial Narrative & Dev Parameter Laboratory API (zero default visible UI) ===

  public getNarrativeDefaultConfig(): NarrativeConfig {
    return DEFAULT_NARRATIVE_CONFIG;
  }

  public getNarrativeConfig(): NarrativeConfig {
    return this.narrative.getConfig();
  }

  public updateNarrativeConfig(patch: NarrativeConfigPatch): NarrativeConfig {
    const updated = this.narrative.updateConfig(patch);
    this.publishNarrativeChange(true);
    return updated;
  }

  public resetNarrativeConfig(): NarrativeConfig {
    const reset = this.narrative.resetConfig();
    this.publishNarrativeChange(true);
    return reset;
  }

  public exportNarrativeConfigJson(): string {
    return JSON.stringify(
      {
        stage: 'F1.6.1 Spatial Narrative (Engineering Trial Defaults)',
        config: this.narrative.getConfig(),
        diagnostics: this.getNarrativeDiagnostics(),
      },
      null,
      2
    );
  }

  public getNarrativeDiagnostics(): NarrativeDiagnostics {
    return this.narrative.getDiagnostics(this.wallState === 'CLUSTER_IDLE');
  }

  public setNarrativeScrollProgress(progress: number, immediate = false): void {
    if (this.wallState !== 'CLUSTER_IDLE') return;
    this.narrative.stopPreviewPlayback();
    this.pendingExpandAfterScrollReturn = false;
    this.narrative.setRawScrollProgress(progress, immediate);
    this.syncNativeScrollToProgress(this.narrative.getRawScrollProgress());
    this.publishNarrativeChange(true);
  }

  public playNarrativePreview(direction: 'forward' | 'reverse', durationSec = 10.0): void {
    if (this.wallState !== 'CLUSTER_IDLE') return;
    this.pendingExpandAfterScrollReturn = false;
    this.narrative.startPreviewPlayback(direction, durationSec);
    this.publishNarrativeChange(true);
  }

  public stopNarrativePreview(): void {
    this.narrative.stopPreviewPlayback();
    this.publishNarrativeChange(true);
  }

  public setNarrativeInspectionCamera(yawDeg: number, pitchDeg: number): void {
    this.narrative.setInspectionCameraAngles(yawDeg, pitchDeg);
    this.publishNarrativeChange(true);
  }

  public getClusterDiagnostics(): ClusterDiagnostics {
    const ax = this.clusterLayout.orbitAxis;
    return {
      layoutMode: this.clusterLayout.layoutMode,
      slotCount: this.clusterLayout.slots.length,
      minCenterRadiusFromOrigin:
        Math.round(this.clusterLayout.minCenterRadiusFromOrigin * 1000) / 1000,
      minInnerCellRadiusStatic:
        Math.round(this.clusterLayout.minInnerCellRadiusStatic * 1000) / 1000,
      maxRadialExtent: Math.round(this.clusterLayout.maxRadialExtent * 1000) / 1000,
      layoutMinCellClearance:
        Math.round(this.clusterLayout.layoutMinCellClearance * 1000) / 1000,
      orbitAxis: [
        Math.round(ax.x * 10000) / 10000,
        Math.round(ax.y * 10000) / 10000,
        Math.round(ax.z * 10000) / 10000,
      ],
      orbitPeriodSec: CLUSTER_CONFIG.orbitPeriodSec,
      targetViewportHeightRatio: CLUSTER_CONFIG.targetViewportHeightRatio,
      clusterCameraZ: Math.round(this.clusterCameraZ * 100) / 100,
    };
  }

  public getTransitionTimeline(): TransitionTimelineMetrics {
    const round1 = (v: number | null): number | null =>
      v === null ? null : Math.round(v * 10) / 10;
    const firstForm = this.timelineFirstFormStartMs;
    const lastDecon = this.timelineLastDeconstructEndMs;
    const lastArrive = this.timelineLastShellArriveMs;
    const idleStart = this.timelineClusterIdleStartMs;

    const overlap =
      firstForm !== null && lastDecon !== null ? Math.max(0, lastDecon - firstForm) : null;
    const formingSpan =
      firstForm !== null && lastArrive !== null ? Math.max(0, lastArrive - firstForm) : null;

    return {
      mode: this.timelineMode,
      originPieceId: this.timelineOriginPieceId,
      clickTimeMs: 0,
      firstPieceFormStartMs: round1(firstForm),
      lastPieceDeconstructEndMs: round1(lastDecon),
      firstPieceShellArriveMs: round1(this.timelineFirstShellArriveMs),
      lastPieceShellArriveMs: round1(lastArrive),
      clusterIdleStartMs: round1(idleStart),
      actualDeconstructSpanMs: round1(lastDecon),
      actualFormingSpanMs: round1(formingSpan),
      actualOverlapMs: round1(overlap),
      actualTotalDurationMs: round1(idleStart),
      waitingPieceCount: this.timelineWaitingCount,
      deconstructingPieceCount: this.timelineDeconstructingCount,
      formingPieceCount: this.timelineFormingCount,
      orbitingPieceCount: this.timelineOrbitingCount,
    };
  }

  public getTelemetry(): EngineTelemetry {
    const choreo = this.choreography;
    const unified = this.unifiedTransition;
    const cluster = this.clusterRuntime;
    const recon = this.reconstruction;

    let deconstructProgress = 0;
    let deconstructDuration = 0;
    if (unified) {
      deconstructDuration = unified.lastDeconstructEndSec;
      deconstructProgress =
        deconstructDuration > 0
          ? THREE.MathUtils.clamp(unified.elapsed / deconstructDuration, 0, 1)
          : 1;
    } else if (
      this.wallState === 'WALL_DECONSTRUCTED' ||
      this.wallState === 'CLUSTER_FORMING' ||
      this.wallState === 'CLUSTER_IDLE'
    ) {
      deconstructProgress = 1;
      deconstructDuration = choreo ? choreo.totalDuration : 0;
    } else if (choreo && choreo.totalDuration > 0) {
      deconstructProgress = THREE.MathUtils.clamp(
        this.deconstructElapsed / choreo.totalDuration,
        0,
        1
      );
      deconstructDuration = choreo.totalDuration;
    }

    let clusterFormProgress = 0;
    let clusterFormDuration = 0;
    if (this.wallState === 'CLUSTER_IDLE') {
      clusterFormProgress = 1;
      clusterFormDuration = cluster ? cluster.formTotalDuration : 0;
    } else if (unified) {
      clusterFormDuration = Math.max(0.001, unified.totalDurationSec - unified.firstHandoffSec);
      clusterFormProgress = THREE.MathUtils.clamp(
        (unified.elapsed - unified.firstHandoffSec) / clusterFormDuration,
        0,
        1
      );
    } else if (cluster && cluster.formTotalDuration > 0) {
      clusterFormDuration = cluster.formTotalDuration;
      clusterFormProgress = THREE.MathUtils.clamp(
        cluster.formElapsed / cluster.formTotalDuration,
        0,
        1
      );
    }

    const reconstructProgress =
      recon && recon.totalDuration > 0
        ? THREE.MathUtils.clamp(this.reconstructElapsed / recon.totalDuration, 0, 1)
        : 0;

    const orbitAngleDeg = cluster
      ? Math.round(((THREE.MathUtils.radToDeg(cluster.orbitAngle) % 360) + 360) % 360 * 100) /
        100
      : 0;

    return {
      state: this.wallState,
      pieceCount: this.entities.length,
      drawCalls: this.lastFrameDrawCalls || this.renderer.info.render.calls,
      triangles: this.lastFrameTriangles || this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
      fps: this.currentFps,
      hoveredPiece: this.hoveredEntity
        ? {
            id: this.hoveredEntity.piece.id,
            cellCount: this.hoveredEntity.piece.cells.length,
            materialTier: this.hoveredEntity.piece.materialTier,
          }
        : null,
      deconstructOrigin: choreo ? choreo.origin : null,
      deconstructProgress: Math.round(deconstructProgress * 1000) / 1000,
      deconstructDuration: Math.round(deconstructDuration * 1000) / 1000,
      deconstructRunCount: this.deconstructRunCount,
      clusterFormProgress: Math.round(clusterFormProgress * 1000) / 1000,
      clusterFormDuration: Math.round(clusterFormDuration * 1000) / 1000,
      clusterOrbitAngleDeg: orbitAngleDeg,
      clusterOrbitPeriodSec: CLUSTER_CONFIG.orbitPeriodSec,
      clusterCameraZ: Math.round(this.clusterCameraZ * 100) / 100,
      reconstructProgress: Math.round(reconstructProgress * 1000) / 1000,
      reconstructDuration: recon ? Math.round(recon.totalDuration * 1000) / 1000 : 0,
      reconstructRunCount: this.reconstructRunCount,
      cameraZ: Math.round(this.camera.position.z * 100) / 100,
      cameraFov: this.camera.fov,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abortEvolutionRequestsAndReset(true);
    this.abortLlmStudioRequestsAndReset(true);
    void this.closeMatch();

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onHumanPointerUp);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('blur', this.onPointerLeave);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('scroll', this.onWindowScroll);
    window.removeEventListener('wheel', this.onWindowWheel);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.removeEventListener('pointerup', this.onCanvasPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onCanvasPointerCancel);
    this.canvas.removeEventListener('pointerleave', this.onCanvasPointerLeave);

    this.resizeObserver.disconnect();

    for (const entity of this.entities) {
      entity.bodyMesh.geometry.dispose();
      entity.bodyMesh.material.dispose();
      entity.grooveMesh?.geometry.dispose();
      if (entity.inlay) {
        entity.inlay.mesh.geometry.dispose();
        entity.inlay.mesh.material.dispose();
        entity.inlay.texture.dispose();
      }
    }

    if (this.backPlaneMesh) {
      this.backPlaneMesh.geometry.dispose();
      this.backPlaneMesh.material.dispose();
      this.backPlaneMesh = null;
    }

    if (this.matchAbortController) {
      this.matchAbortController.abort();
      this.matchAbortController = null;
    }
    if (this.terminalHydrateController) {
      this.terminalHydrateController.abort();
      this.terminalHydrateController = null;
    }
    if (this.precreatedStandbySession) {
      const stale = this.precreatedStandbySession;
      this.precreatedStandbySession = null;
      void closeRealGameSession(stale);
    }

    this.resonanceBoot.dispose();
    this.moveController?.abort();
    this.moveController = null;
    this.convergentWake.dispose();
    this.xrayBreathingWave.dispose();
    this.xrayPostPass.dispose();
    this.resonanceClearance.dispose();
    this.materialDestruction.dispose();
    this.humanPlacement.dispose();
    this.opticalFabrication.dispose();
    this.cornerTelemetry.dispose();
    this.gameplayLayoutDebug.dispose();
    this.initializeFeedback.dispose();
    this.boardVisuals.dispose();
    this.layeredDof.dispose();
    this.environmentFoundation.dispose();
    this.materialBundle.dispose();
    this.heroTypoOpacity = 0;
    this.heroTypoWasActive = false;
    this.emitHeroTypographyFrame();
    this.renderer.dispose();
  }
}
