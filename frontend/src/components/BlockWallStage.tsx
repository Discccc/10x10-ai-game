import { useEffect, useRef, useState } from 'react';
import {
  BlockWallEngine,
  type BackendPieceShape,
  type BoardConstructionDiagnostics,
  type BoardCoordinateVerification,
  type CalibrationDiagnosticOptions,
  type ClearanceFullConfig,
  type ClearanceFullConfigPatch,
  type ClearanceLabScenarioId,
  type ClearanceSystemDiagnostics,
  type ClusterDiagnostics,
  type ClusterLayoutAuditReport,
  type ClusterLayoutMode,
  type CornerTelemetryDiagnostics,
  type CreateGameApiResult,
  type DeconstructOrigin,
  type DisturbanceConfig,
  type DisturbanceConfigPatch,
  type DisturbanceDiagnostics,
  type EngineTelemetry,
  type EnvironmentDiagnostics,
  type EnvironmentProfileMode,
  type EnvironmentTrackingDebugOptions,
  type EvolutionLabDiagnostics,
  type EvolutionLabSnapshot,
  type FormalGameMode,
  type GameplayLayoutDebugMode,
  type GameplayMaterialId,
  type GameplaySpatialLayoutAudit,
  type GameplayTelemetryEvent,
  type GameplayTelemetrySnapshot,
  type HoveredPieceInfo,
  type LlmStudioDiagnostics,
  type LlmStudioSnapshot,
  type LlmValidationCheck,
  type LogicalBoardCoord,
  type MatchSessionStatusSnapshot,
  type ModeEntryScreenProjection,
  type ModeSelectionStateSnapshot,
  type NarrativeConfig,
  type NarrativeConfigPatch,
  type NarrativeDiagnostics,
  type NarrativeFrameSnapshot,
  type ObbAuditSummary,
  type OrbitalReturnHintFrame,
  type OrbitalReturnZoneDiagnostics,
  type PeripheralMappingAuditRow,
  type PeripheralPoseDiagnostics,
  type Phase23Diagnostics,
  type PieceScreenTarget,
  type PieceSpatialSnapshot,
  type QModelId,
  type TerminalExitAction,
  type TerminalSystemDiagnostics,
  type TerminalUiSnapshot,
  type TransitionTimelineMetrics,
  type TypographyConfig,
  type TypographyConfigPatch,
  type TypographyDiagnostics,
  type TypographyPresetId,
  type HeroTypographyDiagnostics,
  type HeroTypographyFrameSnapshot,
  type R2DTypographyParameters,
  type WallState,
  type XRayDiagnostics,
  type XRayUiSnapshot,
} from '../engine/BlockWallEngine';
import { MODE_ENTRY_PIECES, type ModeEntryPieceMapping } from '../engine/wallBlueprint';
import type { LlmPersonalDataConfirmAction } from '../engine/llmStudio';
import { CLUSTER_CONFIG } from '../engine/floatingCluster';
import { MODE_SELECTION_CONFIG } from '../engine/modeSelection';
import {
  BOARD_CONSTRUCTION_CONFIG,
  PERIPHERAL_ORIENTATION_CONFIG,
} from '../engine/boardConstruction';
import { GAMEPLAY_LAYOUT_CONFIG } from '../engine/gameplayLayout';
import { CORNER_TELEMETRY_CONFIG } from '../engine/cornerTelemetry';
import { RESONANCE_BOOT_CONFIG } from '../engine/resonanceBoot';
import { OPTICAL_FABRICATION_CONFIG } from '../engine/opticalFabrication';
import { ENVIRONMENT_FOUNDATION_CONFIG } from '../engine/environmentFoundation';
import { R2D_TYPOGRAPHY_CONFIG } from '../engine/heroTypography';

export interface StageEngineActions {
  readonly expandCluster: () => boolean;
  readonly returnToCompactCluster: () => boolean;
  readonly selectModeEntry: (mode: FormalGameMode) => boolean;
  readonly setSelectedMode: (mode: FormalGameMode) => boolean;
  readonly closeModePanel: () => boolean;
  readonly confirmSelectedMode: () => boolean;
  readonly enterEvolutionLab: () => boolean;
  readonly exitEvolutionLab: () => boolean;
  readonly retryEvolutionCatalog: () => void;
  readonly hoverEvolutionModel: (modelId: QModelId | null) => void;
  readonly selectEvolutionModel: (modelId: QModelId) => boolean;
  readonly confirmEvolutionModel: () => Promise<boolean>;
  readonly enterLlmStudio: () => boolean;
  readonly exitLlmStudio: () => boolean;
  readonly retryLlmCatalog: () => void;
  readonly selectLlmProvider: (providerId: string) => boolean;
  readonly selectLlmCatalogModel: (modelId: string) => boolean;
  readonly setLlmModelId: (value: string) => void;
  readonly setLlmUseCustomBaseUrl: (enabled: boolean) => void;
  readonly setLlmCustomBaseUrl: (value: string) => void;
  readonly setLlmAllowCustomEndpoint: (allowed: boolean) => void;
  readonly setLlmApiKey: (value: string) => void;
  readonly commitLlmApiKeyBlur: () => void;
  readonly setLlmRememberKey: (checked: boolean) => Promise<void>;
  readonly startEditLlmSavedKey: () => void;
  readonly setLlmDraftApiKey: (value: string) => void;
  readonly cancelEditLlmSavedKey: () => void;
  readonly saveEditedLlmKey: () => Promise<boolean>;
  readonly clearCurrentLlmCredential: () => Promise<void>;
  readonly requestLlmDataConfirmAction: (action: LlmPersonalDataConfirmAction) => void;
  readonly cancelLlmDataConfirmAction: () => void;
  readonly confirmLlmDataAction: () => Promise<void>;
  readonly setLlmReasoningEffort: (effort: string | null) => void;
  readonly setLlmAllowBillableProbe: (allowed: boolean) => void;
  readonly validateLlmConfiguration: (check: LlmValidationCheck) => Promise<boolean>;
  readonly requestLlmUnifiedValidation: () => Promise<boolean>;
  readonly requestLlmToolsValidation: () => boolean;
  readonly confirmLlmBillableValidation: () => Promise<boolean>;
  readonly cancelLlmBillableConfirm: () => void;
  readonly confirmLlmConfiguration: () => Promise<boolean>;
  readonly changeModelFromGameplay: () => boolean;
  readonly initializeMatch: () => Promise<CreateGameApiResult>;
  readonly projectGameplayPoint: (x: number, y: number, z: number) => readonly [number, number];
  readonly restartMatch: () => void;
  readonly toggleAiPause: () => void;
  readonly stepAiOnce: () => void;
  readonly cycleAiSpeed: () => void;
  readonly enterXRay: () => boolean;
  readonly exitXRay: () => boolean;
  readonly toggleXRay: () => boolean;
  readonly setXRayDrawerExpanded: (expanded: boolean) => boolean;
  readonly recoverAiSession: () => void;
  readonly retryMoveState: () => void;
  readonly triggerTerminalExit: (action: TerminalExitAction) => Promise<boolean>;
  readonly reconstructToWall: () => boolean;
  // F1.6.1 Spatial Narrative & Dev Parameter Lab actions
  readonly getNarrativeConfig: () => NarrativeConfig;
  readonly updateNarrativeConfig: (patch: NarrativeConfigPatch) => NarrativeConfig;
  readonly resetNarrativeConfig: () => NarrativeConfig;
  readonly setNarrativeScrollProgress: (progress: number, immediate?: boolean) => void;
  readonly playNarrativePreview: (direction: 'forward' | 'reverse', durationSec?: number) => void;
  readonly stopNarrativePreview: () => void;
  readonly setTimeScale: (scale: number) => void;
  readonly setNarrativeInspectionCamera: (yawDeg: number, pitchDeg: number) => void;
  // P2.5 Material Destruction & Resonance Clearance Dev Lab actions
  readonly getClearanceConfig: () => ClearanceFullConfig;
  readonly updateClearanceConfig: (patch: ClearanceFullConfigPatch) => ClearanceFullConfig;
  readonly resetClearanceConfig: () => ClearanceFullConfig;
  readonly exportClearanceConfigJson: () => string;
  readonly getClearanceDiagnostics: () => ClearanceSystemDiagnostics;
  readonly runClearanceLabScenario: (scenarioId: ClearanceLabScenarioId) => boolean;
  readonly replayClearanceLabScenario: () => boolean;
  readonly exitClearanceLab: () => void;
}

export interface BlockWallControlApi {
  readonly getState: () => WallState;
  readonly getTelemetry: () => EngineTelemetry;
  readonly getSpatialSnapshot: () => readonly PieceSpatialSnapshot[];
  readonly getModeEntryPieces: () => readonly ModeEntryPieceMapping[];
  readonly getClusterDiagnostics: () => ClusterDiagnostics;
  readonly getClusterConfig: () => typeof CLUSTER_CONFIG;
  readonly getClusterLayoutAudit: () => ClusterLayoutAuditReport;
  readonly setClusterLayoutMode: (mode: ClusterLayoutMode) => void;
  readonly getClusterLayoutMode: () => ClusterLayoutMode;
  readonly setClusterInspectionPose: (orbitAngleDeg: number | null, pauseMotion: boolean) => void;
  readonly setDisturbanceEnabled: (enabled: boolean) => void;
  readonly isDisturbanceEnabled: () => boolean;
  readonly getDisturbanceConfig: () => DisturbanceConfig;
  readonly updateDisturbanceConfig: (patch: DisturbanceConfigPatch) => DisturbanceConfig;
  readonly resetDisturbanceConfig: () => DisturbanceConfig;
  readonly getDisturbanceDiagnostics: () => DisturbanceDiagnostics;
  readonly auditClusterGeometry: () => ObbAuditSummary;
  readonly getPieceScreenTargets: () => readonly PieceScreenTarget[];
  readonly getTransitionTimeline: () => TransitionTimelineMetrics;
  readonly setAutoTransitionToCluster: (enabled: boolean) => void;
  readonly setTimeScale: (scale: number) => void;
  readonly getTimeScale: () => number;
  readonly startClusterForming: () => boolean;
  readonly triggerDeconstructAtPiece: (pieceId: string) => boolean;
  readonly reconstructToWall: () => boolean;
  readonly resetToWallImmediate: () => void;
  // F1.5 Spatial Expansion, Mode Selection, Rev.1 Orbital Return & Phase 2 Handoff API
  readonly expandCluster: () => boolean;
  readonly returnToCompactCluster: () => boolean;
  readonly getOrbitalReturnZoneDiagnostics: () => OrbitalReturnZoneDiagnostics;
  readonly selectModeEntry: (mode: FormalGameMode) => boolean;
  readonly setSelectedMode: (mode: FormalGameMode) => boolean;
  readonly closeModePanel: () => boolean;
  readonly confirmSelectedMode: () => boolean;
  readonly getModeSelectionConfig: () => typeof MODE_SELECTION_CONFIG;
  readonly getModeSelectionState: () => ModeSelectionStateSnapshot;
  readonly getModeEntryProjections: () => readonly ModeEntryScreenProjection[];
  readonly getPhase2PerimeterLayout: () => ReturnType<BlockWallEngine['getPhase2PerimeterLayout']>;
  // Phase 2.1 Board Construction & Differential Landing QA / Verification API
  readonly setAutoStartBoardConstruction: (enabled: boolean) => void;
  readonly getAutoStartBoardConstruction: () => boolean;
  readonly startBoardConstruction: () => boolean;
  readonly getBoardConstructionConfig: () => typeof BOARD_CONSTRUCTION_CONFIG;
  readonly getBoardConstructionDiagnostics: () => BoardConstructionDiagnostics;
  readonly verifyBoardCoordinates: () => BoardCoordinateVerification;
  readonly logicalToWorldCellCenter: (row: number, col: number) => readonly [number, number, number];
  readonly worldToLogicalCell: (x: number, z: number) => LogicalBoardCoord | null;
  // Phase 2.1 Rev.1 Task A (Dual-Pose Orientation) & Task B (Gameplay Spatial Layout) QA / Verification API
  readonly getPeripheralOrientationConfig: () => typeof PERIPHERAL_ORIENTATION_CONFIG;
  readonly getPeripheralPoseDiagnostics: () => PeripheralPoseDiagnostics;
  readonly startOrientationCalibrationDiagnostic: (
    options?: CalibrationDiagnosticOptions
  ) => ReturnType<BlockWallEngine['startOrientationCalibrationDiagnostic']>;
  readonly calibratePrimaryPeripheralPieces: (
    pieceIds: readonly string[],
    durationMs?: number
  ) => number;
  readonly recoverPeripheralPiecesToRest: (
    pieceIds?: readonly string[],
    durationMs?: number
  ) => number;
  readonly triggerAuxiliaryPeripheralFeedback: (
    pieceIds: readonly string[],
    intensity?: number
  ) => number;
  readonly interruptOrientationDiagnostic: (durationMs?: number) => void;
  readonly resetPeripheralOrientationsToRest: () => void;
  readonly getGameplayLayoutConfig: () => typeof GAMEPLAY_LAYOUT_CONFIG;
  readonly setGameplayLayoutDebugMode: (mode: GameplayLayoutDebugMode) => void;
  readonly getGameplayLayoutDebugMode: () => GameplayLayoutDebugMode;
  readonly auditGameplaySpatialLayout: () => GameplaySpatialLayoutAudit;
  // Phase 2.2 Embedded Corner Telemetry & Global HUD QA / Verification API
  readonly getCornerTelemetryConfig: () => typeof CORNER_TELEMETRY_CONFIG;
  readonly getGameplayTelemetrySnapshot: () => GameplayTelemetrySnapshot;
  readonly getCornerTelemetryDiagnostics: () => CornerTelemetryDiagnostics;
  readonly dispatchGameplayTelemetryEvent: (event: GameplayTelemetryEvent) => void;
  readonly dispatchTelemetryDebugEvent: (event: GameplayTelemetryEvent) => void;
  readonly clearTelemetryDebugSimulation: () => void;
  readonly triggerResonanceBootWakeup: (durationMs?: number) => void;
  // Phase 2.3 Resonance Boot, Optical Fabrication & Real Backend Session API
  readonly initializeMatch: (options?: {
    readonly seed?: number | null;
    readonly timeoutMs?: number;
  }) => Promise<CreateGameApiResult>;
  readonly startSimulatedBootSession: (options?: {
    readonly pieces?: readonly (BackendPieceShape | null)[];
    readonly materials?: readonly GameplayMaterialId[];
    readonly durationMs?: number;
  }) => boolean;
  readonly fabricateCandidateBatch: (
    pieces: readonly (BackendPieceShape | null)[],
    options?: {
      readonly batchKey?: string;
      readonly materials?: readonly GameplayMaterialId[];
      readonly isSimulated?: boolean;
    }
  ) => boolean;
  readonly getMatchSessionStatus: () => MatchSessionStatusSnapshot;
  readonly getPhase23Diagnostics: () => Phase23Diagnostics;
  readonly getHumanPlacementDiagnostics: () => ReturnType<BlockWallEngine['getHumanPlacementDiagnostics']>;
  readonly projectGameplayPoint: (x: number, y: number, z: number) => readonly [number, number];
  readonly getResonanceBootConfig: () => typeof RESONANCE_BOOT_CONFIG;
  readonly getOpticalFabricationConfig: () => typeof OPTICAL_FABRICATION_CONFIG;
  // F1.6.0 / Rev.1 Dark Material Universe Environment Foundation QA / Dynamic Tracking Verification API
  readonly getEnvironmentConfig: () => typeof ENVIRONMENT_FOUNDATION_CONFIG;
  readonly getEnvironmentDiagnostics: () => EnvironmentDiagnostics;
  readonly setEnvironmentProfile: (profile: EnvironmentProfileMode) => void;
  readonly getEnvironmentProfile: () => EnvironmentProfileMode;
  readonly setEnvironmentDebugClusterPose: (options: EnvironmentTrackingDebugOptions | null) => void;
  readonly clearEnvironmentDebugClusterPose: () => void;
  // F1.6.1 Spatial Narrative & Dev Parameter Laboratory QA / Verification API
  readonly getNarrativeDefaultConfig: () => NarrativeConfig;
  readonly getNarrativeConfig: () => NarrativeConfig;
  readonly updateNarrativeConfig: (patch: NarrativeConfigPatch) => NarrativeConfig;
  readonly resetNarrativeConfig: () => NarrativeConfig;
  readonly exportNarrativeConfigJson: () => string;
  readonly getNarrativeDiagnostics: () => NarrativeDiagnostics;
  readonly setNarrativeScrollProgress: (progress: number, immediate?: boolean) => void;
  readonly playNarrativePreview: (direction: 'forward' | 'reverse', durationSec?: number) => void;
  readonly stopNarrativePreview: () => void;
  readonly setNarrativeInspectionCamera: (yawDeg: number, pitchDeg: number) => void;
  readonly setNarrativeLabOpen: (open: boolean) => void;
  // F1.6.2 / Rev.1 Editorial Typography Calibration & QA API
  readonly getTypographyConfig: () => TypographyConfig;
  readonly updateTypographyConfig: (patch: TypographyConfigPatch) => TypographyConfig;
  readonly applyTypographyPreset: (presetId: TypographyPresetId) => TypographyConfig;
  readonly resetTypographyConfig: () => TypographyConfig;
  readonly getTypographyDiagnostics: () => TypographyDiagnostics;
  // MC-014A R2-D NOCTURNAL LIGATURE Homepage Typography Read-Only QA / Verification API
  readonly getHeroTypographyConfig: () => R2DTypographyParameters;
  readonly getHeroTypographyDiagnostics: () => HeroTypographyDiagnostics;
  // Phase 2.5 Material Destruction & Resonance Clearance QA / Hidden Lab API
  readonly getClearanceDefaultConfig: () => ClearanceFullConfig;
  readonly getClearanceConfig: () => ClearanceFullConfig;
  readonly updateClearanceConfig: (patch: ClearanceFullConfigPatch) => ClearanceFullConfig;
  readonly resetClearanceConfig: () => ClearanceFullConfig;
  readonly exportClearanceConfigJson: () => string;
  readonly getClearanceDiagnostics: () => ClearanceSystemDiagnostics;
  readonly getPeripheralClearanceMap: () => readonly PeripheralMappingAuditRow[];
  readonly getClearanceLabScenarios: () => ReturnType<BlockWallEngine['getClearanceLabScenarios']>;
  readonly runClearanceLabScenario: (scenarioId: ClearanceLabScenarioId) => boolean;
  readonly replayClearanceLabScenario: () => boolean;
  readonly exitClearanceLab: () => void;
  readonly setClearanceLabOpen: (open: boolean) => void;
  readonly triggerClearanceFailureFallbackForQa: () => boolean;
  readonly restartHumanMatch: () => void;
  // Phase 2.7 Game Over / Orbital Interception & Origin Continuity QA / Verification API
  readonly getTerminalConfig: () => ReturnType<BlockWallEngine['getTerminalConfig']>;
  readonly getTerminalDiagnostics: () => TerminalSystemDiagnostics;
  readonly getTerminalUiSnapshot: () => TerminalUiSnapshot;
  readonly triggerTerminalExit: (action: TerminalExitAction) => Promise<boolean>;
  // MC-005.2-L4/L5 EVOLUTION LAB Read-Only Diagnostics & Controls
  readonly getEvolutionLabConfig: () => ReturnType<BlockWallEngine['getEvolutionLabConfig']>;
  readonly getEvolutionLabState: () => EvolutionLabSnapshot;
  readonly getEvolutionLabDiagnostics: () => EvolutionLabDiagnostics;
  readonly retryEvolutionCatalog: () => void;
  // Phase II MM-P2-FE-01 Universal LLM Studio Read-Only Diagnostics (ZERO secret exposure)
  readonly getLlmStudioState: () => LlmStudioSnapshot;
  readonly getLlmStudioDiagnostics: () => LlmStudioDiagnostics;
  readonly retryLlmCatalog: () => void;
  readonly changeModelFromGameplay: () => boolean;
  // MC-009-P3.1 X-RAY Read-Only Diagnostics & Controls
  readonly getXRayConfig: () => ReturnType<BlockWallEngine['getXRayConfig']>;
  readonly getXRayState: () => XRayUiSnapshot;
  readonly getXRayDiagnostics: () => XRayDiagnostics;
  readonly enterXRay: () => boolean;
  readonly exitXRay: () => boolean;
  readonly toggleXRay: () => boolean;
  readonly setXRayDrawerExpanded: (expanded: boolean) => boolean;
}

declare global {
  interface Window {
    __BLOCK_WALL_TELEMETRY__?: () => EngineTelemetry | null;
    __BLOCK_WALL_CONTROL__?: BlockWallControlApi;
  }
}

interface BlockWallStageProps {
  readonly onHoverChange: (piece: HoveredPieceInfo | null) => void;
  readonly onStateChange: (state: WallState, origin: DeconstructOrigin | null) => void;
  readonly onModeSelectionChange: (snapshot: ModeSelectionStateSnapshot) => void;
  readonly onEvolutionLabChange: (snapshot: EvolutionLabSnapshot) => void;
  readonly onLlmStudioChange: (snapshot: LlmStudioSnapshot) => void;
  readonly onXRayChange: (snapshot: XRayUiSnapshot) => void;
  readonly onGameplayTelemetryChange: (snapshot: GameplayTelemetrySnapshot) => void;
  readonly onMatchSessionChange: (snapshot: MatchSessionStatusSnapshot) => void;
  readonly onTerminalUiChange: (snapshot: TerminalUiSnapshot) => void;
  readonly onHudOpacityChange: (opacity: number) => void;
  readonly onNarrativeChange: (snapshot: NarrativeDiagnostics) => void;
  readonly onNarrativeFrame: (frame: NarrativeFrameSnapshot) => void;
  readonly onHeroTypographyFrame: (frame: HeroTypographyFrameSnapshot) => void;
  readonly onNarrativeLabToggle: (open: boolean) => void;
  readonly onClearanceLabToggle: (open: boolean) => void;
  readonly getTypographyConfig: () => TypographyConfig;
  readonly updateTypographyConfig: (patch: TypographyConfigPatch) => TypographyConfig;
  readonly applyTypographyPreset: (presetId: TypographyPresetId) => TypographyConfig;
  readonly resetTypographyConfig: () => TypographyConfig;
  readonly getTypographyDiagnostics: () => TypographyDiagnostics;
  readonly getHeroTypographyDiagnostics: () => HeroTypographyDiagnostics;
  readonly onActionsReady: (actions: StageEngineActions | null) => void;
}

export function BlockWallStage({
  onHoverChange,
  onStateChange,
  onModeSelectionChange,
  onEvolutionLabChange,
  onLlmStudioChange,
  onXRayChange,
  onGameplayTelemetryChange,
  onMatchSessionChange,
  onTerminalUiChange,
  onHudOpacityChange,
  onNarrativeChange,
  onNarrativeFrame,
  onHeroTypographyFrame,
  onNarrativeLabToggle,
  onClearanceLabToggle,
  getTypographyConfig,
  updateTypographyConfig,
  applyTypographyPreset,
  resetTypographyConfig,
  getTypographyDiagnostics,
  getHeroTypographyDiagnostics,
  onActionsReady,
}: BlockWallStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const returnHintRef = useRef<HTMLDivElement | null>(null);
  const onHoverRef = useRef(onHoverChange);
  const onStateRef = useRef(onStateChange);
  const onModeSelectionRef = useRef(onModeSelectionChange);
  const onEvolutionLabRef = useRef(onEvolutionLabChange);
  const onLlmStudioRef = useRef(onLlmStudioChange);
  const onXRayRef = useRef(onXRayChange);
  const onGameplayTelemetryRef = useRef(onGameplayTelemetryChange);
  const onMatchSessionRef = useRef(onMatchSessionChange);
  const onTerminalUiRef = useRef(onTerminalUiChange);
  const onHudOpacityRef = useRef(onHudOpacityChange);
  const onNarrativeRef = useRef(onNarrativeChange);
  const onNarrativeFrameRef = useRef(onNarrativeFrame);
  const onHeroTypographyFrameRef = useRef(onHeroTypographyFrame);
  const onNarrativeLabToggleRef = useRef(onNarrativeLabToggle);
  const onClearanceLabToggleRef = useRef(onClearanceLabToggle);
  const getTypographyConfigRef = useRef(getTypographyConfig);
  const updateTypographyConfigRef = useRef(updateTypographyConfig);
  const applyTypographyPresetRef = useRef(applyTypographyPreset);
  const resetTypographyConfigRef = useRef(resetTypographyConfig);
  const getTypographyDiagnosticsRef = useRef(getTypographyDiagnostics);
  const getHeroTypographyDiagnosticsRef = useRef(getHeroTypographyDiagnostics);
  const onActionsRef = useRef(onActionsReady);
  const [ready, setReady] = useState(false);

  onHoverRef.current = onHoverChange;
  onStateRef.current = onStateChange;
  onModeSelectionRef.current = onModeSelectionChange;
  onEvolutionLabRef.current = onEvolutionLabChange;
  onLlmStudioRef.current = onLlmStudioChange;
  onXRayRef.current = onXRayChange;
  onGameplayTelemetryRef.current = onGameplayTelemetryChange;
  onMatchSessionRef.current = onMatchSessionChange;
  onTerminalUiRef.current = onTerminalUiChange;
  onHudOpacityRef.current = onHudOpacityChange;
  onNarrativeRef.current = onNarrativeChange;
  onNarrativeFrameRef.current = onNarrativeFrame;
  onHeroTypographyFrameRef.current = onHeroTypographyFrame;
  onNarrativeLabToggleRef.current = onNarrativeLabToggle;
  onClearanceLabToggleRef.current = onClearanceLabToggle;
  getTypographyConfigRef.current = getTypographyConfig;
  updateTypographyConfigRef.current = updateTypographyConfig;
  applyTypographyPresetRef.current = applyTypographyPreset;
  resetTypographyConfigRef.current = resetTypographyConfig;
  getTypographyDiagnosticsRef.current = getTypographyDiagnostics;
  getHeroTypographyDiagnosticsRef.current = getHeroTypographyDiagnostics;
  onActionsRef.current = onActionsReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateModeLabelNodes = (projections: readonly ModeEntryScreenProjection[]) => {
      for (const proj of projections) {
        const el = labelNodeRefs.current[proj.pieceId];
        if (!el) continue;
        if (!proj.visible || proj.opacity <= 0.01) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          el.classList.remove('is-hovered', 'is-selected');
          continue;
        }
        el.style.visibility = 'visible';
        el.style.opacity = String(proj.opacity);
        el.style.transform = `translate3d(${proj.labelCssX}px, ${proj.labelCssY}px, 0) translateX(-50%)`;
        el.classList.toggle('is-hovered', proj.hovered);
        el.classList.toggle('is-selected', proj.selected);
      }
    };

    const updateOrbitalReturnHint = (hint: OrbitalReturnHintFrame) => {
      const el = returnHintRef.current;
      if (!el) return;
      if (!hint.visible) {
        el.classList.remove('is-visible');
        return;
      }
      el.style.transform = `translate3d(${hint.cssX}px, ${hint.cssY}px, 0) translate(-50%, -50%)`;
      el.classList.add('is-visible');
    };

    const engine = new BlockWallEngine({
      canvas,
      onHoverChange: (piece) => onHoverRef.current(piece),
      onStateChange: (state, origin) => onStateRef.current(state, origin),
      onModeSelectionChange: (snapshot) => onModeSelectionRef.current(snapshot),
      onEvolutionLabChange: (snapshot) => onEvolutionLabRef.current(snapshot),
      onLlmStudioChange: (snapshot) => onLlmStudioRef.current(snapshot),
      onXRayChange: (snapshot) => onXRayRef.current(snapshot),
      onGameplayTelemetryChange: (snapshot) => onGameplayTelemetryRef.current(snapshot),
      onMatchSessionChange: (snapshot) => onMatchSessionRef.current(snapshot),
      onTerminalUiChange: (snapshot) => onTerminalUiRef.current(snapshot),
      onHudOpacityChange: (opacity) => onHudOpacityRef.current(opacity),
      onNarrativeChange: (snapshot) => onNarrativeRef.current(snapshot),
      onNarrativeFrame: (frame) => onNarrativeFrameRef.current(frame),
      onHeroTypographyFrame: (frame) => onHeroTypographyFrameRef.current(frame),
      onModeEntriesFrame: updateModeLabelNodes,
      onOrbitalReturnHintFrame: updateOrbitalReturnHint,
      onReady: () => setReady(true),
    });

    onActionsRef.current({
      expandCluster: () => engine.expandCluster(),
      returnToCompactCluster: () => engine.returnToCompactCluster(),
      selectModeEntry: (mode) => engine.selectModeEntry(mode),
      setSelectedMode: (mode) => engine.setSelectedMode(mode),
      closeModePanel: () => engine.closeModePanel(),
      confirmSelectedMode: () => engine.confirmSelectedMode(),
      enterEvolutionLab: () => engine.enterEvolutionLab(),
      exitEvolutionLab: () => engine.exitEvolutionLab(),
      retryEvolutionCatalog: () => engine.retryEvolutionCatalog(),
      hoverEvolutionModel: (modelId) => engine.hoverEvolutionModel(modelId),
      selectEvolutionModel: (modelId) => engine.selectEvolutionModel(modelId),
      confirmEvolutionModel: () => engine.confirmEvolutionModel(),
      enterLlmStudio: () => engine.enterLlmStudio(),
      exitLlmStudio: () => engine.exitLlmStudio(),
      retryLlmCatalog: () => engine.retryLlmCatalog(),
      selectLlmProvider: (providerId) => engine.selectLlmProvider(providerId),
      selectLlmCatalogModel: (modelId) => engine.selectLlmCatalogModel(modelId),
      setLlmModelId: (value) => engine.setLlmModelId(value),
      setLlmUseCustomBaseUrl: (enabled) => engine.setLlmUseCustomBaseUrl(enabled),
      setLlmCustomBaseUrl: (value) => engine.setLlmCustomBaseUrl(value),
      setLlmAllowCustomEndpoint: (allowed) => engine.setLlmAllowCustomEndpoint(allowed),
      setLlmApiKey: (value) => engine.setLlmApiKey(value),
      commitLlmApiKeyBlur: () => engine.commitLlmApiKeyBlur(),
      setLlmRememberKey: (checked) => engine.setLlmRememberKey(checked),
      startEditLlmSavedKey: () => engine.startEditLlmSavedKey(),
      setLlmDraftApiKey: (value) => engine.setLlmDraftApiKey(value),
      cancelEditLlmSavedKey: () => engine.cancelEditLlmSavedKey(),
      saveEditedLlmKey: () => engine.saveEditedLlmKey(),
      clearCurrentLlmCredential: () => engine.clearCurrentLlmCredential(),
      requestLlmDataConfirmAction: (action) => engine.requestLlmDataConfirmAction(action),
      cancelLlmDataConfirmAction: () => engine.cancelLlmDataConfirmAction(),
      confirmLlmDataAction: () => engine.confirmLlmDataAction(),
      setLlmReasoningEffort: (effort) => engine.setLlmReasoningEffort(effort),
      setLlmAllowBillableProbe: (allowed) => engine.setLlmAllowBillableProbe(allowed),
      validateLlmConfiguration: (check) => engine.validateLlmConfiguration(check),
      requestLlmUnifiedValidation: () => engine.requestLlmUnifiedValidation(),
      requestLlmToolsValidation: () => engine.requestLlmToolsValidation(),
      confirmLlmBillableValidation: () => engine.confirmLlmBillableValidation(),
      cancelLlmBillableConfirm: () => engine.cancelLlmBillableConfirm(),
      confirmLlmConfiguration: () => engine.confirmLlmConfiguration(),
      changeModelFromGameplay: () => engine.changeModelFromGameplay(),
      initializeMatch: () => engine.initializeMatch(),
      projectGameplayPoint: (x, y, z) => engine.projectGameplayPoint(x, y, z),
      restartMatch: () => void engine.restartMatch(),
      toggleAiPause: () => engine.toggleAiPause(),
      stepAiOnce: () => engine.stepAiOnce(),
      cycleAiSpeed: () => engine.cycleAiSpeed(),
      enterXRay: () => engine.enterXRay(),
      exitXRay: () => engine.exitXRay(),
      toggleXRay: () => engine.toggleXRay(),
      setXRayDrawerExpanded: (expanded) => engine.setXRayDrawerExpanded(expanded),
      recoverAiSession: () => engine.recoverAiSession(),
      retryMoveState: () => engine.retryMoveState(),
      triggerTerminalExit: (action) => engine.triggerTerminalExit(action),
      reconstructToWall: () => engine.reconstructToWall(),
      getNarrativeConfig: () => engine.getNarrativeConfig(),
      updateNarrativeConfig: (patch) => engine.updateNarrativeConfig(patch),
      resetNarrativeConfig: () => engine.resetNarrativeConfig(),
      setNarrativeScrollProgress: (progress, immediate) =>
        engine.setNarrativeScrollProgress(progress, immediate),
      playNarrativePreview: (dir, dur) => engine.playNarrativePreview(dir, dur),
      stopNarrativePreview: () => engine.stopNarrativePreview(),
      setTimeScale: (scale) => engine.setTimeScale(scale),
      setNarrativeInspectionCamera: (yaw, pitch) => engine.setNarrativeInspectionCamera(yaw, pitch),
      getClearanceConfig: () => engine.getClearanceConfig(),
      updateClearanceConfig: (patch) => engine.updateClearanceConfig(patch),
      resetClearanceConfig: () => engine.resetClearanceConfig(),
      exportClearanceConfigJson: () => engine.exportClearanceConfigJson(),
      getClearanceDiagnostics: () => engine.getClearanceDiagnostics(),
      runClearanceLabScenario: (id) => engine.runClearanceLabScenario(id),
      replayClearanceLabScenario: () => engine.replayClearanceLabScenario(),
      exitClearanceLab: () => engine.exitClearanceLab(),
    });

    window.__BLOCK_WALL_TELEMETRY__ = () => engine.getTelemetry();
    window.__BLOCK_WALL_CONTROL__ = {
      getState: () => engine.getState(),
      getTelemetry: () => engine.getTelemetry(),
      getSpatialSnapshot: () => engine.getSpatialSnapshot(),
      getModeEntryPieces: () => MODE_ENTRY_PIECES,
      getClusterDiagnostics: () => engine.getClusterDiagnostics(),
      getClusterConfig: () => CLUSTER_CONFIG,
      getClusterLayoutAudit: () => engine.getClusterLayoutAudit(),
      setClusterLayoutMode: (mode: ClusterLayoutMode) => engine.setClusterLayoutMode(mode),
      getClusterLayoutMode: () => engine.getClusterLayoutMode(),
      setClusterInspectionPose: (orbitAngleDeg: number | null, pauseMotion: boolean) =>
        engine.setClusterInspectionPose(orbitAngleDeg, pauseMotion),
      setDisturbanceEnabled: (enabled: boolean) => engine.setDisturbanceEnabled(enabled),
      isDisturbanceEnabled: () => engine.isDisturbanceEnabled(),
      getDisturbanceConfig: () => engine.getDisturbanceConfig(),
      updateDisturbanceConfig: (patch: DisturbanceConfigPatch) =>
        engine.updateDisturbanceConfig(patch),
      resetDisturbanceConfig: () => engine.resetDisturbanceConfig(),
      getDisturbanceDiagnostics: () => engine.getDisturbanceDiagnostics(),
      auditClusterGeometry: () => engine.auditClusterGeometry(),
      getPieceScreenTargets: () => engine.getPieceScreenTargets(),
      getTransitionTimeline: () => engine.getTransitionTimeline(),
      setAutoTransitionToCluster: (enabled: boolean) =>
        engine.setAutoTransitionToCluster(enabled),
      setTimeScale: (scale: number) => engine.setTimeScale(scale),
      getTimeScale: () => engine.getTimeScale(),
      startClusterForming: () => engine.startClusterForming(),
      triggerDeconstructAtPiece: (pieceId: string) =>
        engine.triggerDeconstructAtPiece(pieceId),
      reconstructToWall: () => engine.reconstructToWall(),
      resetToWallImmediate: () => engine.resetToWallImmediate(),
      expandCluster: () => engine.expandCluster(),
      returnToCompactCluster: () => engine.returnToCompactCluster(),
      getOrbitalReturnZoneDiagnostics: () => engine.getOrbitalReturnZoneDiagnostics(),
      selectModeEntry: (mode: FormalGameMode) => engine.selectModeEntry(mode),
      setSelectedMode: (mode: FormalGameMode) => engine.setSelectedMode(mode),
      closeModePanel: () => engine.closeModePanel(),
      confirmSelectedMode: () => engine.confirmSelectedMode(),
      getModeSelectionConfig: () => engine.getModeSelectionConfig(),
      getModeSelectionState: () => engine.getModeSelectionState(),
      getModeEntryProjections: () => engine.getModeEntryProjections(),
      getPhase2PerimeterLayout: () => engine.getPhase2PerimeterLayout(),
      setAutoStartBoardConstruction: (enabled: boolean) =>
        engine.setAutoStartBoardConstruction(enabled),
      getAutoStartBoardConstruction: () => engine.getAutoStartBoardConstruction(),
      startBoardConstruction: () => engine.startBoardConstruction(),
      getBoardConstructionConfig: () => engine.getBoardConstructionConfig(),
      getBoardConstructionDiagnostics: () => engine.getBoardConstructionDiagnostics(),
      verifyBoardCoordinates: () => engine.verifyBoardCoordinates(),
      logicalToWorldCellCenter: (row: number, col: number) =>
        engine.logicalToWorldCellCenter(row, col),
      worldToLogicalCell: (x: number, z: number) => engine.worldToLogicalCell(x, z),
      getPeripheralOrientationConfig: () => engine.getPeripheralOrientationConfig(),
      getPeripheralPoseDiagnostics: () => engine.getPeripheralPoseDiagnostics(),
      startOrientationCalibrationDiagnostic: (options?: CalibrationDiagnosticOptions) =>
        engine.startOrientationCalibrationDiagnostic(options),
      calibratePrimaryPeripheralPieces: (pieceIds: readonly string[], durationMs?: number) =>
        engine.calibratePrimaryPeripheralPieces(pieceIds, durationMs),
      recoverPeripheralPiecesToRest: (pieceIds?: readonly string[], durationMs?: number) =>
        engine.recoverPeripheralPiecesToRest(pieceIds, durationMs),
      triggerAuxiliaryPeripheralFeedback: (pieceIds: readonly string[], intensity?: number) =>
        engine.triggerAuxiliaryPeripheralFeedback(pieceIds, intensity),
      interruptOrientationDiagnostic: (durationMs?: number) =>
        engine.interruptOrientationDiagnostic(durationMs),
      resetPeripheralOrientationsToRest: () => engine.resetPeripheralOrientationsToRest(),
      getGameplayLayoutConfig: () => engine.getGameplayLayoutConfig(),
      setGameplayLayoutDebugMode: (mode: GameplayLayoutDebugMode) =>
        engine.setGameplayLayoutDebugMode(mode),
      getGameplayLayoutDebugMode: () => engine.getGameplayLayoutDebugMode(),
      auditGameplaySpatialLayout: () => engine.auditGameplaySpatialLayout(),
      getCornerTelemetryConfig: () => engine.getCornerTelemetryConfig(),
      getGameplayTelemetrySnapshot: () => engine.getGameplayTelemetrySnapshot(),
      getCornerTelemetryDiagnostics: () => engine.getCornerTelemetryDiagnostics(),
      dispatchGameplayTelemetryEvent: (event: GameplayTelemetryEvent) =>
        engine.dispatchGameplayTelemetryEvent(event),
      dispatchTelemetryDebugEvent: (event: GameplayTelemetryEvent) =>
        engine.dispatchTelemetryDebugEvent(event),
      clearTelemetryDebugSimulation: () => engine.clearTelemetryDebugSimulation(),
      triggerResonanceBootWakeup: (durationMs?: number) =>
        engine.triggerResonanceBootWakeup(durationMs),
      initializeMatch: (options) => engine.initializeMatch(options),
      startSimulatedBootSession: (options) => engine.startSimulatedBootSession(options),
      fabricateCandidateBatch: (pieces, options) => engine.fabricateCandidateBatch(pieces, options),
      getMatchSessionStatus: () => engine.getMatchSessionStatus(),
      getPhase23Diagnostics: () => engine.getPhase23Diagnostics(),
      getHumanPlacementDiagnostics: () => engine.getHumanPlacementDiagnostics(),
      projectGameplayPoint: (x, y, z) => engine.projectGameplayPoint(x, y, z),
      getResonanceBootConfig: () => engine.getResonanceBootConfig(),
      getOpticalFabricationConfig: () => engine.getOpticalFabricationConfig(),
      getEnvironmentConfig: () => engine.getEnvironmentConfig(),
      getEnvironmentDiagnostics: () => engine.getEnvironmentDiagnostics(),
      setEnvironmentProfile: (profile) => engine.setEnvironmentProfile(profile),
      getEnvironmentProfile: () => engine.getEnvironmentProfile(),
      setEnvironmentDebugClusterPose: (options) => engine.setEnvironmentDebugClusterPose(options),
      clearEnvironmentDebugClusterPose: () => engine.clearEnvironmentDebugClusterPose(),
      getNarrativeDefaultConfig: () => engine.getNarrativeDefaultConfig(),
      getNarrativeConfig: () => engine.getNarrativeConfig(),
      updateNarrativeConfig: (patch) => engine.updateNarrativeConfig(patch),
      resetNarrativeConfig: () => engine.resetNarrativeConfig(),
      exportNarrativeConfigJson: () => engine.exportNarrativeConfigJson(),
      getNarrativeDiagnostics: () => engine.getNarrativeDiagnostics(),
      setNarrativeScrollProgress: (progress, immediate) =>
        engine.setNarrativeScrollProgress(progress, immediate),
      playNarrativePreview: (dir, dur) => engine.playNarrativePreview(dir, dur),
      stopNarrativePreview: () => engine.stopNarrativePreview(),
      setNarrativeInspectionCamera: (yaw, pitch) => engine.setNarrativeInspectionCamera(yaw, pitch),
      setNarrativeLabOpen: (open) => onNarrativeLabToggleRef.current(open),
      getTypographyConfig: () => getTypographyConfigRef.current(),
      updateTypographyConfig: (patch) => updateTypographyConfigRef.current(patch),
      applyTypographyPreset: (presetId) => applyTypographyPresetRef.current(presetId),
      resetTypographyConfig: () => resetTypographyConfigRef.current(),
      getTypographyDiagnostics: () => getTypographyDiagnosticsRef.current(),
      getHeroTypographyConfig: () => R2D_TYPOGRAPHY_CONFIG,
      getHeroTypographyDiagnostics: () => getHeroTypographyDiagnosticsRef.current(),
      getClearanceDefaultConfig: () => engine.getClearanceDefaultConfig(),
      getClearanceConfig: () => engine.getClearanceConfig(),
      updateClearanceConfig: (patch) => engine.updateClearanceConfig(patch),
      resetClearanceConfig: () => engine.resetClearanceConfig(),
      exportClearanceConfigJson: () => engine.exportClearanceConfigJson(),
      getClearanceDiagnostics: () => engine.getClearanceDiagnostics(),
      getPeripheralClearanceMap: () => engine.getPeripheralClearanceMap(),
      getClearanceLabScenarios: () => engine.getClearanceLabScenarios(),
      runClearanceLabScenario: (id) => engine.runClearanceLabScenario(id),
      replayClearanceLabScenario: () => engine.replayClearanceLabScenario(),
      exitClearanceLab: () => engine.exitClearanceLab(),
      setClearanceLabOpen: (open) => onClearanceLabToggleRef.current(open),
      triggerClearanceFailureFallbackForQa: () => engine.triggerClearanceFailureFallbackForQa(),
      restartHumanMatch: () => void engine.restartMatch(),
      getTerminalConfig: () => engine.getTerminalConfig(),
      getTerminalDiagnostics: () => engine.getTerminalDiagnostics(),
      getTerminalUiSnapshot: () => engine.getTerminalUiSnapshot(),
      triggerTerminalExit: (action) => engine.triggerTerminalExit(action),
      getEvolutionLabConfig: () => engine.getEvolutionLabConfig(),
      getEvolutionLabState: () => engine.getEvolutionLabState(),
      getEvolutionLabDiagnostics: () => engine.getEvolutionLabDiagnostics(),
      retryEvolutionCatalog: () => engine.retryEvolutionCatalog(),
      getLlmStudioState: () => engine.getLlmStudioState(),
      getLlmStudioDiagnostics: () => engine.getLlmStudioDiagnostics(),
      retryLlmCatalog: () => engine.retryLlmCatalog(),
      changeModelFromGameplay: () => engine.changeModelFromGameplay(),
      getXRayConfig: () => engine.getXRayConfig(),
      getXRayState: () => engine.getXRayState(),
      getXRayDiagnostics: () => engine.getXRayDiagnostics(),
      enterXRay: () => engine.enterXRay(),
      exitXRay: () => engine.exitXRay(),
      toggleXRay: () => engine.toggleXRay(),
      setXRayDrawerExpanded: (expanded: boolean) => engine.setXRayDrawerExpanded(expanded),
    };

    return () => {
      onActionsRef.current(null);
      delete window.__BLOCK_WALL_TELEMETRY__;
      delete window.__BLOCK_WALL_CONTROL__;
      engine.dispose();
    };
  }, []);

  return (
    <div className="wall-stage" aria-label="10×10 实时三维多格方块几何墙">
      <canvas
        ref={canvasRef}
        className={`wall-stage__canvas${ready ? ' is-ready' : ''}`}
      />
      {/* Restrained zero-card monochrome spatial captions bound directly to the 3 real mode entry Pieces */}
      <div className="mode-entry-labels" aria-hidden="true">
        {MODE_ENTRY_PIECES.map((entry) => {
          const indexMark =
            entry.mode === 'human' ? '01' : entry.mode === 'q_learning' ? '02' : '03';
          const subtitle =
            entry.mode === 'human'
              ? 'MANUAL SPATIAL PLAY'
              : entry.mode === 'q_learning'
                ? 'VALUE-BASED RL'
                : 'MULTI-PROVIDER LLM';
          return (
            <div
              key={entry.pieceId}
              ref={(node) => {
                labelNodeRefs.current[entry.pieceId] = node;
              }}
              className="mode-entry-label"
              data-piece-id={entry.pieceId}
              data-mode={entry.mode}
            >
              <span className="mode-entry-label__tick" />
              <div className="mode-entry-label__row">
                <span className="mode-entry-label__index">{indexMark}</span>
                <span className="mode-entry-label__name">{entry.modeLabel}</span>
              </div>
              <span className="mode-entry-label__sub">{subtitle}</span>
            </div>
          );
        })}
        {/* Whisper-quiet central optical return cue: strictly invisible unless hovering valid unobstructed blank center */}
        <div ref={returnHintRef} className="orbital-return-hint">
          <span className="orbital-return-hint__reticle" />
          <span className="orbital-return-hint__label">RETURN TO CLUSTER</span>
        </div>
      </div>
    </div>
  );
}
