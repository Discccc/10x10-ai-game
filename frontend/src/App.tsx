import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockWallStage, type StageEngineActions } from './components/BlockWallStage';
import { ClearanceParamLab } from './components/ClearanceParamLab';
import {
  EditorialTypographyLayer,
  type EditorialTypographyLayerHandle,
} from './components/EditorialTypographyLayer';
import { EvolutionLabOverlay } from './components/EvolutionLabOverlay';
import { GameplayHud } from './components/GameplayHud';
import { HeroOverlay } from './components/HeroOverlay';
import {
  HeroTypographyLayer,
  type HeroTypographyLayerHandle,
} from './components/HeroTypographyLayer';
import { LlmStudioOverlay } from './components/LlmStudioOverlay';
import { ModeSelectionPanel } from './components/ModeSelectionPanel';
import { NarrativeParamLab } from './components/NarrativeParamLab';
import { TerminalResultPanel } from './components/TerminalResultPanel';
import { XRayAnalysisOverlay } from './components/XRayAnalysisOverlay';
import {
  XR7_DOM_FILTER_ID,
  XRayDomCollapseFilter,
} from './components/XRayDomCollapseFilter';
import type {
  ClearanceFullConfig,
  ClearanceFullConfigPatch,
  ClearanceLabScenarioId,
  DeconstructOrigin,
  EvolutionLabSnapshot,
  FormalGameMode,
  GameplayTelemetrySnapshot,
  HeroTypographyDiagnostics,
  HeroTypographyFrameSnapshot,
  HoveredPieceInfo,
  LlmStudioSnapshot,
  LlmValidationCheck,
  MatchSessionStatusSnapshot,
  ModeSelectionStateSnapshot,
  NarrativeConfig,
  NarrativeConfigPatch,
  NarrativeDiagnostics,
  NarrativeFrameSnapshot,
  QModelId,
  TerminalExitAction,
  TerminalUiSnapshot,
  TypographyConfig,
  TypographyConfigPatch,
  TypographyDiagnostics,
  TypographyPresetId,
  WallState,
  XRayUiSnapshot,
} from './engine/BlockWallEngine';
import { BOARD_HALF_SPAN } from './engine/boardConstruction';
import { EMPTY_XRAY_OBSERVATION } from './engine/xrayView';
import {
  DEFAULT_TYPOGRAPHY_CONFIG,
  sanitizeTypographyConfigPatch,
  TYPOGRAPHY_PRESETS,
} from './engine/editorialTypography';
import { extractScientificTelemetry } from './engine/evolutionLab';
import { DEFAULT_NARRATIVE_CONFIG } from './engine/spatialNarrative';
import { MATERIAL_DESTRUCTION_DEFAULTS } from './engine/materialDestruction';
import { RESONANCE_CLEARANCE_DEFAULTS } from './engine/resonanceClearance';
import {
  computeResponsiveR2DLayout,
  R2D_TOTAL_LIGATURE_CONDUITS,
  R2D_TYPOGRAPHY_CONFIG,
} from './engine/heroTypography';
import {
  DEFAULT_BROWSER_STORAGE_CAPABILITIES,
  type LlmPersonalDataConfirmAction,
} from './engine/llmStudio';
import { WALL_BLUEPRINT } from './engine/wallBlueprint';

const INITIAL_CLEARANCE_CONFIG: ClearanceFullConfig = {
  resonance: { ...RESONANCE_CLEARANCE_DEFAULTS },
  materials: {
    aluminum: { ...MATERIAL_DESTRUCTION_DEFAULTS.aluminum },
    graphite: { ...MATERIAL_DESTRUCTION_DEFAULTS.graphite },
    obsidian: { ...MATERIAL_DESTRUCTION_DEFAULTS.obsidian },
    carbon_fiber: { ...MATERIAL_DESTRUCTION_DEFAULTS.carbon_fiber },
  },
};

const INITIAL_GAMEPLAY_TELEMETRY: GameplayTelemetrySnapshot = {
  active: false,
  mode: null,
  gameState: 'STANDBY',
  score: 0,
  scoreBonusDelta: null,
  scoreBonusSeq: 0,
  stepCount: 0,
  occupiedCells: 0,
  humanRemainingCandidates: null,
  humanFabricationVisualZero: false,
  humanPickingUp: false,
  qDecisionPhase: 'IDLE',
  qLastDecisionMs: null,
  llmPhase: 'READY',
  llmLastDecisionMs: null,
  llmAttemptIndex: null,
  resonanceBootActive: false,
  isSimulatedDebug: false,
};

const INITIAL_MATCH_SESSION: MatchSessionStatusSnapshot = {
  phase: 'idle',
  mode: null,
  model: null,
  llm: null,
  gameId: null,
  isSimulated: false,
  errorCode: null,
  errorMessage: null,
  apiRttMs: null,
  availablePiecesCount: 0,
  batchCount: 0,
  moveStatus: 'idle',
  moveMessage: null,
};

const INITIAL_EVOLUTION_LAB: EvolutionLabSnapshot = {
  active: false,
  interactive: false,
  scanMode: 'none',
  scanProgress: 0,
  catalogStatus: 'idle',
  catalogErrorMessage: null,
  manifestStatus: null,
  defaultModelId: null,
  defaultModelAvailable: false,
  availableCount: 0,
  totalCount: 0,
  models: [],
  selectedModelId: null,
  selectedModelAvailable: false,
  hoveredModelId: null,
  telemetry: extractScientificTelemetry(null),
  selectionSeq: 0,
  resonanceSeq: 0,
  resonanceActive: false,
  confirmPhase: 'idle',
  submittingModelId: null,
  confirmErrorMessage: null,
  canConfirm: false,
  canBack: false,
  reducedMotion: false,
};

const INITIAL_LLM_STUDIO: LlmStudioSnapshot = {
  active: false,
  interactive: false,
  scanMode: 'none',
  scanProgress: 0,
  catalogStatus: 'idle',
  catalogErrorMessage: null,
  providers: [],
  selectedProviderId: null,
  selectedProvider: null,
  modelId: '',
  isCatalogModel: false,
  isCustomProvider: false,
  useCustomBaseUrl: false,
  customBaseUrl: '',
  effectiveEndpointPreview: null,
  resolvedEndpointKind: 'official',
  requiresCustomEndpointConfirmation: false,
  allowCustomEndpoint: false,
  hasApiKey: false,
  apiKeyLength: 0,
  apiKeyClearSeq: 0,
  securityNotice: null,
  credentialScopeKey: null,
  storageCapabilities: DEFAULT_BROWSER_STORAGE_CAPABILITIES,
  credentialSource: 'none',
  credentialLookupBusy: false,
  credentialMutationBusy: false,
  rememberKeyChecked: false,
  editingSavedKey: false,
  hasDraftApiKey: false,
  storageNotice: null,
  storedTempKeyCount: 0,
  storedPersistentKeyCount: 0,
  pendingDataConfirmAction: null,
  capabilities: { tool_calling: null, reasoning_options: [] },
  capabilitiesSource: 'unknown',
  reasoningEffort: null,
  allowBillableProbe: false,
  pendingBillableConfirm: false,
  activeValidationCheck: null,
  staticStatus: 'not_checked',
  connectionStatus: 'not_checked',
  toolsStatus: 'not_checked',
  unifiedValidationStatus: 'unverified',
  reasoningCheck: 'not_checked',
  validationStale: false,
  validationErrorCode: null,
  validationErrorMessage: null,
  validationRttMs: null,
  confirmPhase: 'idle',
  confirmErrorMessage: null,
  modelIdValid: false,
  baseUrlValid: false,
  canRunStaticCheck: false,
  canRunConnectionCheck: false,
  canRunToolsCheck: false,
  canRunUnifiedValidation: false,
  canConfirm: false,
  canBack: false,
  selectionSeq: 0,
  resonanceSeq: 0,
  resonanceActive: false,
  reducedMotion: false,
};

const INITIAL_TERMINAL_UI: TerminalUiSnapshot = {
  phase: 'GAMEPLAY_ACTIVE',
  visible: false,
  interactive: false,
  panelRevealActive: false,
  drawerRetracting: false,
  exitPending: false,
  activeExitAction: null,
  exitErrorMessage: null,
  snapshot: null,
  reducedMotion: false,
};

const INITIAL_XRAY_UI: XRayUiSnapshot = {
  viewState: 'NORMAL',
  active: false,
  transitionProgress: 0,
  blueFilterStrength: 0,
  drawerExpanded: false,
  drawerProgress: 0,
  canToggle: false,
  canEnter: false,
  canExit: false,
  reducedMotion: false,
  collapseSeed: 1,
  observation: EMPTY_XRAY_OBSERVATION,
};

export function App() {
  const actionsRef = useRef<StageEngineActions | null>(null);
  const typographyLayerRef = useRef<EditorialTypographyLayerHandle | null>(null);
  const heroTypographyLayerRef = useRef<HeroTypographyLayerHandle | null>(null);
  const [hoveredPiece, setHoveredPiece] = useState<HoveredPieceInfo | null>(null);
  const [wallState, setWallState] = useState<WallState>('WALL_IDLE');
  const [deconstructOrigin, setDeconstructOrigin] = useState<DeconstructOrigin | null>(
    null
  );
  const [modeSelection, setModeSelection] = useState<ModeSelectionStateSnapshot | null>(
    null
  );
  const [evolutionLab, setEvolutionLab] = useState<EvolutionLabSnapshot>(INITIAL_EVOLUTION_LAB);
  const [llmStudio, setLlmStudio] = useState<LlmStudioSnapshot>(INITIAL_LLM_STUDIO);
  const [xrayUi, setXRayUi] = useState<XRayUiSnapshot>(INITIAL_XRAY_UI);
  const [gameplayTelemetry, setGameplayTelemetry] = useState<GameplayTelemetrySnapshot>(
    INITIAL_GAMEPLAY_TELEMETRY
  );
  const [matchSession, setMatchSession] = useState<MatchSessionStatusSnapshot>(
    INITIAL_MATCH_SESSION
  );
  const [terminalUi, setTerminalUi] = useState<TerminalUiSnapshot>(INITIAL_TERMINAL_UI);
  const [terminalHudOpacity, setTerminalHudOpacity] = useState<number>(1);
  const [narrativeDiag, setNarrativeDiag] = useState<NarrativeDiagnostics | null>(null);
  const [narrativeConfig, setNarrativeConfig] = useState<NarrativeConfig>(
    DEFAULT_NARRATIVE_CONFIG
  );
  const [typographyConfig, setTypographyConfig] = useState<TypographyConfig>(
    DEFAULT_TYPOGRAPHY_CONFIG
  );
  const typographyConfigRef = useRef<TypographyConfig>(typographyConfig);
  typographyConfigRef.current = typographyConfig;
  const [narrativeLabOpen, setNarrativeLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('lab') === '1';
  });
  const [clearanceLabOpen, setClearanceLabOpen] = useState<boolean>(false);
  const [clearanceConfig, setClearanceConfig] =
    useState<ClearanceFullConfig>(INITIAL_CLEARANCE_CONFIG);

  const isNarrativeScrollable = wallState === 'CLUSTER_IDLE';
  const isGameplayLabEligible =
    wallState === 'BOARD_STANDBY' ||
    wallState === 'OPTICAL_FABRICATION' ||
    wallState === 'GAME_READY';

  useEffect(() => {
    document.documentElement.classList.toggle('is-narrative-scrollable', isNarrativeScrollable);
    document.body.classList.toggle('is-narrative-scrollable', isNarrativeScrollable);
    if (!isNarrativeScrollable && window.scrollY !== 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    return () => {
      document.documentElement.classList.remove('is-narrative-scrollable');
      document.body.classList.remove('is-narrative-scrollable');
    };
  }, [isNarrativeScrollable]);

  // Dev-only shortcut: Shift+L toggles F1.6.1 Lab in CLUSTER_IDLE, or P2.5 Clearance Lab in gameplay states
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'L' || e.key === 'l')) {
        if (wallState === 'CLUSTER_IDLE') {
          e.preventDefault();
          setNarrativeLabOpen((prev) => !prev);
        } else if (isGameplayLabEligible) {
          e.preventDefault();
          setClearanceLabOpen((prev) => {
            if (prev) actionsRef.current?.exitClearanceLab();
            return !prev;
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wallState, isGameplayLabEligible]);

  const handleHoverChange = useCallback((piece: HoveredPieceInfo | null) => {
    setHoveredPiece(piece);
  }, []);

  const handleStateChange = useCallback(
    (state: WallState, origin: DeconstructOrigin | null) => {
      setWallState(state);
      setDeconstructOrigin(origin);
      if (state !== 'CLUSTER_IDLE') {
        setNarrativeLabOpen(false);
      }
      if (state !== 'BOARD_STANDBY' && state !== 'OPTICAL_FABRICATION' && state !== 'GAME_READY') {
        setClearanceLabOpen(false);
      }
    },
    []
  );

  const handleModeSelectionChange = useCallback((snapshot: ModeSelectionStateSnapshot) => {
    setModeSelection(snapshot);
  }, []);

  const handleEvolutionLabChange = useCallback((snapshot: EvolutionLabSnapshot) => {
    setEvolutionLab(snapshot);
  }, []);

  const handleLlmStudioChange = useCallback((snapshot: LlmStudioSnapshot) => {
    setLlmStudio(snapshot);
  }, []);

  const handleXRayChange = useCallback((snapshot: XRayUiSnapshot) => {
    setXRayUi(snapshot);
  }, []);

  const handleToggleXRay = useCallback(() => {
    actionsRef.current?.toggleXRay();
  }, []);

  const handleToggleXRayDrawer = useCallback(() => {
    actionsRef.current?.setXRayDrawerExpanded(!xrayUi.drawerExpanded);
  }, [xrayUi.drawerExpanded]);

  const handleGameplayTelemetryChange = useCallback((snapshot: GameplayTelemetrySnapshot) => {
    setGameplayTelemetry(snapshot);
  }, []);

  const handleMatchSessionChange = useCallback((snapshot: MatchSessionStatusSnapshot) => {
    setMatchSession(snapshot);
  }, []);

  const handleTerminalUiChange = useCallback((snapshot: TerminalUiSnapshot) => {
    setTerminalUi(snapshot);
  }, []);

  const handleHudOpacityChange = useCallback((opacity: number) => {
    setTerminalHudOpacity(opacity);
  }, []);

  const handleNarrativeChange = useCallback((snapshot: NarrativeDiagnostics) => {
    setNarrativeDiag(snapshot);
  }, []);

  const handleNarrativeFrame = useCallback((frame: NarrativeFrameSnapshot) => {
    typographyLayerRef.current?.applyFrame(frame);
  }, []);

  const handleHeroTypographyFrame = useCallback((frame: HeroTypographyFrameSnapshot) => {
    heroTypographyLayerRef.current?.applyFrame(frame);
  }, []);

  const handleGetHeroTypographyDiagnostics = useCallback((): HeroTypographyDiagnostics => {
    const diag = heroTypographyLayerRef.current?.getDiagnostics();
    if (diag) return diag;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;
    const layout = computeResponsiveR2DLayout(vw, vh, R2D_TYPOGRAPHY_CONFIG);
    return {
      directionId: R2D_TYPOGRAPHY_CONFIG.directionId,
      visible: false,
      opacity: 0,
      floatTimeSec: 0,
      floatLeftPx: 0,
      floatRightPx: 0,
      reducedMotion: false,
      viewportWidth: layout.viewportWidth,
      viewportHeight: layout.viewportHeight,
      monolithSizePx: layout.monolithSizePx,
      flankWidthPx: layout.flankWidthPx,
      planeScale: layout.planeScale,
      orbitScale: layout.orbitScale,
      effectivePerspectivePx: layout.perspectivePx,
      occlusionMode: R2D_TYPOGRAPHY_CONFIG.occlusionMode,
      occlusionOverlapPx: R2D_TYPOGRAPHY_CONFIG.occlusionOverlapPx,
      effectiveOverlapPx: layout.effectiveOverlapPx,
      uniqueA: R2D_TYPOGRAPHY_CONFIG.uniqueA,
      uniqueB: R2D_TYPOGRAPHY_CONFIG.uniqueB,
      intraLetterDislocation: R2D_TYPOGRAPHY_CONFIG.intraLetterDislocation,
      ligatureConduitCount: R2D_TOTAL_LIGATURE_CONDUITS,
      sweptFootRendered: true,
      opticalNeedleRendered: true,
      copyEn: R2D_TYPOGRAPHY_CONFIG.copyEn,
      copyZh: R2D_TYPOGRAPHY_CONFIG.copyZh,
    };
  }, []);

  const handleGetTypographyConfig = useCallback((): TypographyConfig => {
    return typographyConfigRef.current;
  }, []);

  const handleUpdateTypographyConfig = useCallback(
    (patch: TypographyConfigPatch): TypographyConfig => {
      const next = sanitizeTypographyConfigPatch(typographyConfigRef.current, patch);
      typographyConfigRef.current = next;
      setTypographyConfig(next);
      return next;
    },
    []
  );

  const handleResetTypographyConfig = useCallback((): TypographyConfig => {
    const next = { ...DEFAULT_TYPOGRAPHY_CONFIG };
    typographyConfigRef.current = next;
    setTypographyConfig(next);
    return next;
  }, []);

  const handleApplyTypographyPreset = useCallback(
    (presetId: TypographyPresetId): TypographyConfig => {
      const next = { ...TYPOGRAPHY_PRESETS[presetId] };
      typographyConfigRef.current = next;
      setTypographyConfig(next);
      return next;
    },
    []
  );

  const handleGetTypographyDiagnostics = useCallback((): TypographyDiagnostics => {
    const cfg = typographyConfigRef.current;
    return (
      typographyLayerRef.current?.getDiagnostics() ?? {
        active: false,
        progress: 0,
        presetId: cfg.presetId,
        fonts: {
          act1: cfg.act1Font,
          act2: cfg.act2Font,
          act3: cfg.act3Font,
        },
        act1: {
          visible: false,
          interactive: false,
          opacity: 0,
          translateYPx: DEFAULT_TYPOGRAPHY_CONFIG.travelDistancePx,
          phase: 'hidden',
        },
        act2: {
          visible: false,
          interactive: false,
          opacity: 0,
          translateYPx: DEFAULT_TYPOGRAPHY_CONFIG.travelDistancePx,
          phase: 'hidden',
        },
        act3: {
          visible: false,
          interactive: false,
          opacity: 0,
          translateYPx: DEFAULT_TYPOGRAPHY_CONFIG.travelDistancePx,
          phase: 'hidden',
        },
        githubInteractive: false,
      }
    );
  }, []);

  const handleNarrativeLabToggle = useCallback((open: boolean) => {
    setNarrativeLabOpen(open);
  }, []);

  const handleClearanceLabToggle = useCallback((open: boolean) => {
    setClearanceLabOpen(open);
    if (!open) {
      actionsRef.current?.exitClearanceLab();
    }
  }, []);

  const handleCloseClearanceLab = useCallback(() => {
    setClearanceLabOpen(false);
    actionsRef.current?.exitClearanceLab();
  }, []);

  const handleUpdateClearanceConfig = useCallback((patch: ClearanceFullConfigPatch) => {
    const next = actionsRef.current?.updateClearanceConfig(patch);
    if (next) setClearanceConfig(next);
  }, []);

  const handleResetClearanceConfig = useCallback(() => {
    const next = actionsRef.current?.resetClearanceConfig();
    if (next) setClearanceConfig(next);
  }, []);

  const handleExportClearanceJson = useCallback(() => {
    return actionsRef.current?.exportClearanceConfigJson() ?? '{}';
  }, []);

  const handleGetClearanceDiagnostics = useCallback(() => {
    return actionsRef.current?.getClearanceDiagnostics() ?? null;
  }, []);

  const handleRunClearanceScenario = useCallback((id: ClearanceLabScenarioId) => {
    actionsRef.current?.runClearanceLabScenario(id);
  }, []);

  const handleReplayClearanceScenario = useCallback(() => {
    actionsRef.current?.replayClearanceLabScenario();
  }, []);

  const handleActionsReady = useCallback((actions: StageEngineActions | null) => {
    actionsRef.current = actions;
    if (actions) {
      setNarrativeConfig(actions.getNarrativeConfig());
      setClearanceConfig(actions.getClearanceConfig());
    }
  }, []);

  const handlePanelSelectMode = useCallback((mode: FormalGameMode) => {
    actionsRef.current?.setSelectedMode(mode);
  }, []);

  const handlePanelBack = useCallback(() => {
    actionsRef.current?.closeModePanel();
  }, []);

  const handlePanelConfirm = useCallback(() => {
    actionsRef.current?.confirmSelectedMode();
  }, []);

  const handleEvolutionHoverModel = useCallback((modelId: QModelId | null) => {
    actionsRef.current?.hoverEvolutionModel(modelId);
  }, []);

  const handleEvolutionSelectModel = useCallback((modelId: QModelId) => {
    actionsRef.current?.selectEvolutionModel(modelId);
  }, []);

  const handleEvolutionConfirmModel = useCallback(() => {
    void actionsRef.current?.confirmEvolutionModel();
  }, []);

  const handleEvolutionBack = useCallback(() => {
    actionsRef.current?.exitEvolutionLab();
  }, []);

  const handleEvolutionRetryCatalog = useCallback(() => {
    actionsRef.current?.retryEvolutionCatalog();
  }, []);

  const handleLlmSelectProvider = useCallback((providerId: string) => {
    actionsRef.current?.selectLlmProvider(providerId);
  }, []);

  const handleLlmSelectCatalogModel = useCallback((modelId: string) => {
    actionsRef.current?.selectLlmCatalogModel(modelId);
  }, []);

  const handleLlmSetModelId = useCallback((value: string) => {
    actionsRef.current?.setLlmModelId(value);
  }, []);

  const handleLlmSetUseCustomBaseUrl = useCallback((enabled: boolean) => {
    actionsRef.current?.setLlmUseCustomBaseUrl(enabled);
  }, []);

  const handleLlmSetCustomBaseUrl = useCallback((value: string) => {
    actionsRef.current?.setLlmCustomBaseUrl(value);
  }, []);

  const handleLlmSetAllowCustomEndpoint = useCallback((allowed: boolean) => {
    actionsRef.current?.setLlmAllowCustomEndpoint(allowed);
  }, []);

  const handleLlmSetApiKey = useCallback((value: string) => {
    actionsRef.current?.setLlmApiKey(value);
  }, []);

  const handleLlmCommitApiKeyBlur = useCallback(() => {
    actionsRef.current?.commitLlmApiKeyBlur();
  }, []);

  const handleLlmSetRememberKey = useCallback((checked: boolean) => {
    void actionsRef.current?.setLlmRememberKey(checked);
  }, []);

  const handleLlmStartEditSavedKey = useCallback(() => {
    actionsRef.current?.startEditLlmSavedKey();
  }, []);

  const handleLlmSetDraftApiKey = useCallback((value: string) => {
    actionsRef.current?.setLlmDraftApiKey(value);
  }, []);

  const handleLlmCancelEditSavedKey = useCallback(() => {
    actionsRef.current?.cancelEditLlmSavedKey();
  }, []);

  const handleLlmSaveEditedKey = useCallback(() => {
    void actionsRef.current?.saveEditedLlmKey();
  }, []);

  const handleLlmClearCurrentKey = useCallback(() => {
    void actionsRef.current?.clearCurrentLlmCredential();
  }, []);

  const handleLlmRequestDataConfirm = useCallback((action: LlmPersonalDataConfirmAction) => {
    actionsRef.current?.requestLlmDataConfirmAction(action);
  }, []);

  const handleLlmCancelDataConfirm = useCallback(() => {
    actionsRef.current?.cancelLlmDataConfirmAction();
  }, []);

  const handleLlmConfirmDataAction = useCallback(() => {
    void actionsRef.current?.confirmLlmDataAction();
  }, []);

  const handleLlmSetReasoningEffort = useCallback((effort: string | null) => {
    actionsRef.current?.setLlmReasoningEffort(effort);
  }, []);

  const handleLlmValidate = useCallback((check: LlmValidationCheck) => {
    void actionsRef.current?.validateLlmConfiguration(check);
  }, []);

  const handleLlmUnifiedValidate = useCallback(() => {
    void actionsRef.current?.requestLlmUnifiedValidation();
  }, []);

  const handleLlmRequestToolsValidate = useCallback(() => {
    actionsRef.current?.requestLlmToolsValidation();
  }, []);

  const handleLlmConfirmBillable = useCallback(() => {
    void actionsRef.current?.confirmLlmBillableValidation();
  }, []);

  const handleLlmCancelBillable = useCallback(() => {
    actionsRef.current?.cancelLlmBillableConfirm();
  }, []);

  const handleLlmConfirm = useCallback(() => {
    void actionsRef.current?.confirmLlmConfiguration();
  }, []);

  const handleLlmBack = useCallback(() => {
    actionsRef.current?.exitLlmStudio();
  }, []);

  const handleLlmRetryCatalog = useCallback(() => {
    actionsRef.current?.retryLlmCatalog();
  }, []);

  const handleChangeModelFromGameplay = useCallback(() => {
    actionsRef.current?.changeModelFromGameplay();
  }, []);

  const projectInitializeAnchor = useCallback(() =>
    actionsRef.current?.projectGameplayPoint(0, 0, BOARD_HALF_SPAN), []);

  const handleInitializeMatch = useCallback(() => {
    void actionsRef.current?.initializeMatch();
  }, []);

  const handleGameplayExit = useCallback(() => {
    actionsRef.current?.reconstructToWall();
  }, []);

  const handleGameplayRestart = useCallback(() => {
    actionsRef.current?.restartMatch();
  }, []);

  const handleRetryMoveState = useCallback(() => {
    actionsRef.current?.retryMoveState();
  }, []);

  const handleTerminalExit = useCallback((action: TerminalExitAction) => {
    void actionsRef.current?.triggerTerminalExit(action);
  }, []);

  const handleUpdateNarrativeConfig = useCallback((patch: NarrativeConfigPatch) => {
    const updated = actionsRef.current?.updateNarrativeConfig(patch);
    if (updated) setNarrativeConfig(updated);
  }, []);

  const handleResetNarrativeConfig = useCallback(() => {
    const reset = actionsRef.current?.resetNarrativeConfig();
    if (reset) setNarrativeConfig(reset);
  }, []);

  const handleSetScrollProgress = useCallback((progress: number, immediate = false) => {
    actionsRef.current?.setNarrativeScrollProgress(progress, immediate);
  }, []);

  const handlePlayPreview = useCallback(
    (direction: 'forward' | 'reverse', durationSec = 10) => {
      actionsRef.current?.playNarrativePreview(direction, durationSec);
    },
    []
  );

  const handleStopPreview = useCallback(() => {
    actionsRef.current?.stopNarrativePreview();
  }, []);

  const handleSetTimeScale = useCallback((scale: number) => {
    actionsRef.current?.setTimeScale(scale);
  }, []);

  const handleSetInspectionCamera = useCallback((yawDeg: number, pitchDeg: number) => {
    actionsRef.current?.setNarrativeInspectionCamera(yawDeg, pitchDeg);
  }, []);

  const isTerminalWallState =
    wallState === 'TERMINAL_ASCENSION' ||
    wallState === 'RESULT_TRANSITION' ||
    wallState === 'RESULT_IDLE' ||
    wallState === 'RESULT_EXIT_TRANSITION';

  const showGameplayHud =
    wallState === 'BOARD_STANDBY' ||
    wallState === 'RESONANCE_BOOT' ||
    wallState === 'OPTICAL_FABRICATION' ||
    wallState === 'GAME_READY' ||
    (wallState === 'TERMINAL_ASCENSION' && terminalHudOpacity > 0.01);

  return (
    <main
      id="top"
      className={`app-shell${isNarrativeScrollable ? ' is-narrative-scrollable' : ''}`}
    >
      <HeroTypographyLayer ref={heroTypographyLayerRef} />
      <BlockWallStage
        onHoverChange={handleHoverChange}
        onStateChange={handleStateChange}
        onModeSelectionChange={handleModeSelectionChange}
        onEvolutionLabChange={handleEvolutionLabChange}
        onLlmStudioChange={handleLlmStudioChange}
        onXRayChange={handleXRayChange}
        onGameplayTelemetryChange={handleGameplayTelemetryChange}
        onMatchSessionChange={handleMatchSessionChange}
        onTerminalUiChange={handleTerminalUiChange}
        onHudOpacityChange={handleHudOpacityChange}
        onNarrativeChange={handleNarrativeChange}
        onNarrativeFrame={handleNarrativeFrame}
        onHeroTypographyFrame={handleHeroTypographyFrame}
        onNarrativeLabToggle={handleNarrativeLabToggle}
        onClearanceLabToggle={handleClearanceLabToggle}
        getTypographyConfig={handleGetTypographyConfig}
        updateTypographyConfig={handleUpdateTypographyConfig}
        applyTypographyPreset={handleApplyTypographyPreset}
        resetTypographyConfig={handleResetTypographyConfig}
        getTypographyDiagnostics={handleGetTypographyDiagnostics}
        getHeroTypographyDiagnostics={handleGetHeroTypographyDiagnostics}
        onActionsReady={handleActionsReady}
      />
      {isNarrativeScrollable ? (
        <div
          className="narrative-scroll-runway"
          style={{ height: `${narrativeConfig.scrollHeightVh}vh` }}
          aria-hidden="true"
        />
      ) : null}
      <div className="grain-layer" aria-hidden="true" />
      <EditorialTypographyLayer
        ref={typographyLayerRef}
        config={typographyConfig}
        active={isNarrativeScrollable}
      />
      <ModeSelectionPanel
        open={wallState === 'MODE_PANEL_OPEN'}
        selectedMode={modeSelection?.selectedMode ?? null}
        scanMode={llmStudio.scanMode !== 'none' ? llmStudio.scanMode : evolutionLab.scanMode}
        scanProgress={llmStudio.scanMode !== 'none' ? llmStudio.scanProgress : evolutionLab.scanProgress}
        onSelectMode={handlePanelSelectMode}
        onBack={handlePanelBack}
        onConfirm={handlePanelConfirm}
      />
      <EvolutionLabOverlay
        snapshot={evolutionLab}
        onHoverModel={handleEvolutionHoverModel}
        onSelectModel={handleEvolutionSelectModel}
        onConfirmModel={handleEvolutionConfirmModel}
        onBack={handleEvolutionBack}
        onRetryCatalog={handleEvolutionRetryCatalog}
      />
      <LlmStudioOverlay
        snapshot={llmStudio}
        onSelectProvider={handleLlmSelectProvider}
        onSelectCatalogModel={handleLlmSelectCatalogModel}
        onSetModelId={handleLlmSetModelId}
        onSetUseCustomBaseUrl={handleLlmSetUseCustomBaseUrl}
        onSetCustomBaseUrl={handleLlmSetCustomBaseUrl}
        onSetAllowCustomEndpoint={handleLlmSetAllowCustomEndpoint}
        onSetApiKey={handleLlmSetApiKey}
        onCommitApiKeyBlur={handleLlmCommitApiKeyBlur}
        onSetRememberKey={handleLlmSetRememberKey}
        onStartEditSavedKey={handleLlmStartEditSavedKey}
        onSetDraftApiKey={handleLlmSetDraftApiKey}
        onCancelEditSavedKey={handleLlmCancelEditSavedKey}
        onSaveEditedKey={handleLlmSaveEditedKey}
        onClearCurrentKey={handleLlmClearCurrentKey}
        onRequestDataConfirm={handleLlmRequestDataConfirm}
        onCancelDataConfirm={handleLlmCancelDataConfirm}
        onConfirmDataAction={handleLlmConfirmDataAction}
        onSetReasoningEffort={handleLlmSetReasoningEffort}
        onValidate={handleLlmValidate}
        onRequestUnifiedValidate={handleLlmUnifiedValidate}
        onRequestToolsValidate={handleLlmRequestToolsValidate}
        onConfirmBillableValidate={handleLlmConfirmBillable}
        onCancelBillableValidate={handleLlmCancelBillable}
        onConfirm={handleLlmConfirm}
        onBack={handleLlmBack}
        onRetryCatalog={handleLlmRetryCatalog}
      />
      {!isTerminalWallState ? (
        <HeroOverlay
          pieceCount={WALL_BLUEPRINT.length}
          wallState={wallState}
          hoveredPiece={hoveredPiece}
          deconstructOrigin={deconstructOrigin}
          modeSelection={modeSelection}
          narrativeScrollProgress={narrativeDiag?.smoothScrollProgress ?? 0}
        />
      ) : null}
      <XRayDomCollapseFilter
        viewState={xrayUi.viewState}
        transitionProgress={xrayUi.transitionProgress}
        collapseSeed={xrayUi.collapseSeed}
        reducedMotion={xrayUi.reducedMotion}
      />
      <div
        className={`xray-dom-stage${xrayUi.active ? ' is-xray-active' : ''}${xrayUi.viewState === 'EXITING_XRAY' && !xrayUi.reducedMotion ? ' is-xr7-collapsing' : ''}`}
        style={
          xrayUi.viewState === 'EXITING_XRAY' && !xrayUi.reducedMotion
            ? { filter: `url(#${XR7_DOM_FILTER_ID})` }
            : undefined
        }
        data-xray-dom-stage={xrayUi.viewState}
      >
        <XRayAnalysisOverlay
          snapshot={xrayUi}
          onToggleDrawer={handleToggleXRayDrawer}
        />
        <GameplayHud
          visible={showGameplayHud}
          wallState={wallState}
          terminalOpacity={wallState === 'TERMINAL_ASCENSION' ? terminalHudOpacity : 1}
          telemetry={gameplayTelemetry}
          matchSession={matchSession}
          xray={xrayUi}
          onInitializeMatch={handleInitializeMatch}
          projectInitializeAnchor={projectInitializeAnchor}
          onRestart={handleGameplayRestart}
          onRetryMoveState={handleRetryMoveState}
          onToggleAiPause={() => actionsRef.current?.toggleAiPause()}
          onStepAiOnce={() => actionsRef.current?.stepAiOnce()}
          onCycleAiSpeed={() => actionsRef.current?.cycleAiSpeed()}
          onToggleXRay={handleToggleXRay}
          onRecoverAiSession={() => actionsRef.current?.recoverAiSession()}
          onChangeModel={handleChangeModelFromGameplay}
          onExit={handleGameplayExit}
        />
      </div>
      <TerminalResultPanel
        terminal={terminalUi}
        onSelectExit={handleTerminalExit}
      />
      <NarrativeParamLab
        open={narrativeLabOpen && isNarrativeScrollable}
        onClose={() => setNarrativeLabOpen(false)}
        config={narrativeConfig}
        diagnostics={narrativeDiag}
        onUpdateConfig={handleUpdateNarrativeConfig}
        onResetConfig={handleResetNarrativeConfig}
        typographyConfig={typographyConfig}
        getTypographyDiagnostics={handleGetTypographyDiagnostics}
        onUpdateTypographyConfig={handleUpdateTypographyConfig}
        onApplyTypographyPreset={handleApplyTypographyPreset}
        onResetTypographyConfig={handleResetTypographyConfig}
        onSetScrollProgress={handleSetScrollProgress}
        onPlayPreview={handlePlayPreview}
        onStopPreview={handleStopPreview}
        onSetTimeScale={handleSetTimeScale}
        onSetInspectionCamera={handleSetInspectionCamera}
      />
      <ClearanceParamLab
        open={clearanceLabOpen && isGameplayLabEligible}
        onClose={handleCloseClearanceLab}
        config={clearanceConfig}
        getDiagnostics={handleGetClearanceDiagnostics}
        onUpdateConfig={handleUpdateClearanceConfig}
        onResetConfig={handleResetClearanceConfig}
        onExportJson={handleExportClearanceJson}
        onRunScenario={handleRunClearanceScenario}
        onReplayScenario={handleReplayClearanceScenario}
        onSetTimeScale={handleSetTimeScale}
      />
    </main>
  );
}
