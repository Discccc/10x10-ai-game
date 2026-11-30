import * as THREE from 'three';
import {
  APPROVED_Q_MODEL_IDS,
  DEFAULT_Q_MODEL_ID,
  type BackendCreateGameResponse,
  type QModelCatalogItem,
  type QModelCatalogResponse,
  type QModelFamily,
  type QModelId,
  type QModelIdentity,
} from './gameApiClient';
import { quinticEase } from './floatingCluster';
import { smoothstep } from './rippleDeconstruction';

/**
 * Locked MC-005.2-L4/L5 EVOLUTION LAB formal visual & interaction parameters.
 *
 * All timing & amplitude constants match the user-accepted L4.1–L4.6 design specification:
 * - L4.2: 45% local zero-G motion intensity (mapped to per-piece microBlend; preserves 25s/42s orbit)
 * - L4.3: A1 Scientific Telemetry — 28% bottom height, 450ms fade-out / reveal (zero fake interpolation)
 * - L4.4: C Field Resonance — 1.20× hover, 650ms total, +8° temporary rotation, 35% transient highlight, +8% radial spread
 * - L4.5: B Optical Scan — 1100ms forward & 1100ms reverse, 50% optical scan intensity
 * - L4.6: C Optical Handoff — 750ms total, 50% intensity, 30% prototype control -> 750 × 0.30 × 0.45 = 101.25ms delay
 */
export const EVOLUTION_LAB_CONFIG = Object.freeze({
  // L4.2 Local zero-G motion intensity (mapped directly to per-piece micro-drift & micro-spin blend)
  localZeroGMotionIntensity: 0.45,
  // Right-side composition X shift ratio matching MODE_PANEL_OPEN continuity
  clusterRightShiftHalfWidthRatio: 0.255,
  // Subtle camera-facing presentation shell scale inside EVOLUTION LAB (preserves 28 real pieces, zero clone)
  labShellRadiusScale: 1.24,

  // L4.3 A1 Scientific Telemetry
  telemetryHeightRatio: 0.28,
  telemetrySwitchDurationMs: 450,

  // L4.4 C Field Resonance
  nodeHoverScale: 1.2,
  fieldResonanceDurationMs: 650,
  fieldResonanceDurationSec: 0.65,
  fieldResonanceRotationDeg: 8.0,
  fieldResonanceHighlightResponse: 0.35,
  fieldResonanceRadialSpread: 0.08,
  reducedMotionResonanceDurationSec: 0.22,

  // L4.5 B Optical Scan (bidirectional)
  opticalScanForwardMs: 1100,
  opticalScanForwardSec: 1.1,
  opticalScanReverseMs: 1100,
  opticalScanReverseSec: 1.1,
  opticalScanIntensity: 0.5,
  reducedMotionScanSec: 0.26,

  // L4.6 C Optical Handoff
  opticalHandoffDurationMs: 750,
  opticalHandoffDurationSec: 0.75,
  opticalHandoffIntensity: 0.5,
  handoffReturnDelayControl: 0.3,
  handoffReturnDelayFormulaFactor: 0.45,
  /** Exact LAB 10 formula: 750 * 0.30 * 0.45 = 101.25 ms */
  handoffReturnDelayMs: 750 * 0.3 * 0.45,
  handoffReturnDelaySec: (750 * 0.3 * 0.45) / 1000,
  reducedMotionHandoffSec: 0.24,
} as const);

export interface EvolutionTrackSlot {
  readonly modelId: QModelId;
  readonly family: QModelFamily;
  readonly episodesLabel: '1,000' | '5,000' | '10,000';
  readonly episodes: 1000 | 5000 | 10000;
}

export interface EvolutionTrackRow {
  readonly family: QModelFamily;
  readonly label: 'V1' | 'V2';
  readonly slots: readonly EvolutionTrackSlot[];
}

/**
 * Fixed structural layout mapping ONLY — NEVER used to fabricate catalog availability,
 * default identity, or evaluation metrics. All runtime data comes strictly from GET /api/models/q-learning.
 */
export const EVOLUTION_MODEL_TRACKS: readonly EvolutionTrackRow[] = Object.freeze([
  Object.freeze({
    family: 'v1' as const,
    label: 'V1' as const,
    slots: Object.freeze([
      Object.freeze({ modelId: 'v1-1000' as const, family: 'v1' as const, episodesLabel: '1,000' as const, episodes: 1000 as const }),
      Object.freeze({ modelId: 'v1-5000' as const, family: 'v1' as const, episodesLabel: '5,000' as const, episodes: 5000 as const }),
      Object.freeze({ modelId: 'v1-10000' as const, family: 'v1' as const, episodesLabel: '10,000' as const, episodes: 10000 as const }),
    ]),
  }),
  Object.freeze({
    family: 'v2' as const,
    label: 'V2' as const,
    slots: Object.freeze([
      Object.freeze({ modelId: 'v2-1000' as const, family: 'v2' as const, episodesLabel: '1,000' as const, episodes: 1000 as const }),
      Object.freeze({ modelId: 'v2-5000' as const, family: 'v2' as const, episodesLabel: '5,000' as const, episodes: 5000 as const }),
      Object.freeze({ modelId: 'v2-10000' as const, family: 'v2' as const, episodesLabel: '10,000' as const, episodes: 10000 as const }),
    ]),
  }),
]);

export interface ScientificMetricDisplay {
  readonly key: 'mean_score' | 'avg_survival_moves' | 'score_ge_1000';
  readonly label: 'MEAN SCORE' | 'AVG. SURVIVAL MOVES' | 'SCORE ≥ 1000';
  readonly display: string;
  readonly raw: number | null;
  readonly available: boolean;
  readonly sourceField: string;
}

export interface ScientificTelemetryBundle {
  readonly modelId: QModelId | null;
  readonly evaluationId: string | null;
  readonly pairedGames: number | null;
  readonly meanScore: ScientificMetricDisplay;
  readonly avgSurvivalMoves: ScientificMetricDisplay;
  readonly scoreGe1000: ScientificMetricDisplay;
}

/**
 * Strictly honors §7.2 Data Source Gate:
 * - Reads real evaluation fields from `GET /api/models/q-learning`.
 * - Distinguishes real `0` (e.g. `0%`) from missing (`null` / `undefined` -> `—`).
 * - NEVER hardcodes prototype numbers and NEVER estimates `SCORE ≥ 1000` from other stats.
 */
export function extractScientificTelemetry(item: QModelCatalogItem | null): ScientificTelemetryBundle {
  const ev = item?.evaluation ?? null;

  const meanRaw = ev && typeof ev.mean_score === 'number' && Number.isFinite(ev.mean_score)
    ? ev.mean_score
    : null;
  const meanScore: ScientificMetricDisplay = {
    key: 'mean_score',
    label: 'MEAN SCORE',
    display: meanRaw !== null ? Math.round(meanRaw).toLocaleString('en-US') : '—',
    raw: meanRaw,
    available: meanRaw !== null,
    sourceField: meanRaw !== null ? 'evaluation.mean_score' : 'missing',
  };

  const survivalRaw =
    ev && typeof ev.mean_survival_steps === 'number' && Number.isFinite(ev.mean_survival_steps)
      ? ev.mean_survival_steps
      : null;
  const avgSurvivalMoves: ScientificMetricDisplay = {
    key: 'avg_survival_moves',
    label: 'AVG. SURVIVAL MOVES',
    display: survivalRaw !== null ? survivalRaw.toFixed(2) : '—',
    raw: survivalRaw,
    available: survivalRaw !== null,
    sourceField: survivalRaw !== null ? 'evaluation.mean_survival_steps' : 'missing',
  };

  const ge1000Raw =
    ev &&
    typeof ev.score_ge_1000_rate === 'number' &&
    Number.isFinite(ev.score_ge_1000_rate) &&
    ev.score_ge_1000_rate >= 0 &&
    ev.score_ge_1000_rate <= 1
      ? ev.score_ge_1000_rate
      : null;
  const scoreGe1000: ScientificMetricDisplay = {
    key: 'score_ge_1000',
    label: 'SCORE ≥ 1000',
    display: ge1000Raw !== null ? `${Math.round(ge1000Raw * 100)}%` : '—',
    raw: ge1000Raw,
    available: ge1000Raw !== null,
    sourceField: ge1000Raw !== null ? 'evaluation.score_ge_1000_rate' : 'unavailable_in_contract',
  };

  return {
    modelId: item?.model_id ?? null,
    evaluationId: ev?.evaluation_id ?? null,
    pairedGames: ev?.paired_games ?? null,
    meanScore,
    avgSurvivalMoves,
    scoreGe1000,
  };
}

export type EvolutionCatalogStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'manifest_unavailable'
  | 'contract_error'
  | 'error';

export type EvolutionConfirmPhase =
  | 'idle'
  | 'submitting'
  | 'verified'
  | 'error'
  | 'unknown'
  | 'mismatch';

export type EvolutionScanMode = 'none' | 'enter' | 'exit' | 'handoff';

export interface EvolutionLabSnapshot {
  readonly active: boolean;
  readonly interactive: boolean;
  readonly scanMode: EvolutionScanMode;
  readonly scanProgress: number;
  readonly catalogStatus: EvolutionCatalogStatus;
  readonly catalogErrorMessage: string | null;
  readonly manifestStatus: 'valid' | 'unavailable' | null;
  readonly defaultModelId: QModelId | null;
  readonly defaultModelAvailable: boolean;
  readonly availableCount: number;
  readonly totalCount: number;
  readonly models: readonly QModelCatalogItem[];
  readonly selectedModelId: QModelId | null;
  readonly selectedModelAvailable: boolean;
  readonly hoveredModelId: QModelId | null;
  readonly telemetry: ScientificTelemetryBundle;
  readonly selectionSeq: number;
  readonly resonanceSeq: number;
  readonly resonanceActive: boolean;
  readonly confirmPhase: EvolutionConfirmPhase;
  readonly submittingModelId: QModelId | null;
  readonly confirmErrorMessage: string | null;
  readonly canConfirm: boolean;
  readonly canBack: boolean;
  readonly reducedMotion: boolean;
}

export interface EvolutionLabDiagnostics {
  readonly catalogStatus: EvolutionCatalogStatus;
  readonly defaultModelId: QModelId | null;
  readonly selectedModelId: QModelId | null;
  readonly submittingModelId: QModelId | null;
  readonly authoritativeModelId: QModelId | null;
  readonly authoritativeModelSha256: string | null;
  readonly confirmPhase: EvolutionConfirmPhase;
  readonly scanMode: EvolutionScanMode;
  readonly scanProgress: number;
  readonly selectionSeq: number;
  readonly resonanceSeq: number;
  readonly resonanceActive: boolean;
  readonly resonancePeakRadialSpread: number;
  readonly resonancePeakRotationDeg: number;
  readonly resonancePeakHighlight: number;
  readonly resonanceRunCount: number;
  readonly localMotionScaleApplied: number;
  readonly handoffReturnDelayMs: number;
  readonly enterCount: number;
  readonly exitCount: number;
  readonly catalogFetchCount: number;
  readonly lateConfirmResponsesDiscarded: number;
  readonly lateCatalogResponsesDiscarded: number;
  readonly mismatchedSessionsClosed: number;
}

const SHA256_RE = /^[0-9a-f]{64}$/;

export function verifyCreatedSessionModelIdentity(
  requestedModelId: QModelId,
  session: BackendCreateGameResponse,
  catalogItem?: QModelCatalogItem | null
):
  | { readonly ok: true; readonly model: QModelIdentity }
  | { readonly ok: false; readonly reason: string; readonly actualModelId: string | null } {
  if (session.mode !== 'q_learning') {
    return { ok: false, reason: '返回会话模式不是 q_learning', actualModelId: session.model?.model_id ?? null };
  }
  if (session.run_state === 'failed') {
    return { ok: false, reason: '返回会话已处于 failed 状态', actualModelId: session.model?.model_id ?? null };
  }
  const model = session.model;
  if (!model) {
    return { ok: false, reason: '后端响应缺少权威 model 绑定身份', actualModelId: null };
  }
  if (model.model_id !== requestedModelId) {
    return {
      ok: false,
      reason: `权威绑定模型身份不符（请求 ${requestedModelId}，返回 ${model.model_id}）`,
      actualModelId: model.model_id,
    };
  }
  if (!SHA256_RE.test(model.sha256)) {
    return { ok: false, reason: '后端模型 SHA-256 格式无效', actualModelId: model.model_id };
  }
  if (catalogItem && catalogItem.sha256 !== model.sha256) {
    return {
      ok: false,
      reason: `模型资源摘要与目录不一致（${requestedModelId}）`,
      actualModelId: model.model_id,
    };
  }
  return { ok: true, model };
}

/**
 * Pure deterministic state coordinator for L5 catalog loading, model selection,
 * default/availability rules, and authoritative confirmation lifecycle.
 * Directly unit-testable without DOM or WebGL.
 */
export class EvolutionLabStateManager {
  private catalogStatus: EvolutionCatalogStatus = 'idle';
  private catalogErrorMessage: string | null = null;
  private manifestStatus: 'valid' | 'unavailable' | null = null;
  private defaultModelId: QModelId | null = null;
  private availableCount = 0;
  private totalCount = 0;
  private models: readonly QModelCatalogItem[] = [];
  private modelsById = new Map<QModelId, QModelCatalogItem>();
  private selectedModelId: QModelId | null = null;
  private hoveredModelId: QModelId | null = null;
  private selectionSeq = 0;
  private resonanceSeq = 0;
  private confirmPhase: EvolutionConfirmPhase = 'idle';
  private submittingModelId: QModelId | null = null;
  private confirmErrorMessage: string | null = null;

  public catalogGeneration = 0;
  public confirmGeneration = 0;
  public catalogFetchCount = 0;
  public lateCatalogResponsesDiscarded = 0;
  public lateConfirmResponsesDiscarded = 0;
  public mismatchedSessionsClosed = 0;

  public resetAllTransientState(): void {
    this.catalogGeneration += 1;
    this.confirmGeneration += 1;
    this.hoveredModelId = null;
    this.selectedModelId = null;
    this.confirmPhase = 'idle';
    this.submittingModelId = null;
    this.confirmErrorMessage = null;
    this.catalogStatus = 'idle';
    this.catalogErrorMessage = null;
    this.manifestStatus = null;
    this.defaultModelId = null;
    this.availableCount = 0;
    this.totalCount = 0;
    this.models = [];
    this.modelsById.clear();
  }

  public beginCatalogLoad(): number {
    this.catalogGeneration += 1;
    this.catalogFetchCount += 1;
    this.catalogStatus = 'loading';
    this.catalogErrorMessage = null;
    this.confirmPhase = 'idle';
    this.submittingModelId = null;
    this.confirmErrorMessage = null;
    return this.catalogGeneration;
  }

  public applyCatalogSuccess(generation: number, catalog: QModelCatalogResponse): boolean {
    if (generation !== this.catalogGeneration) {
      this.lateCatalogResponsesDiscarded += 1;
      return false;
    }

    this.manifestStatus = catalog.manifest_status;
    this.availableCount = catalog.available_count;
    this.totalCount = catalog.total_count;

    if (catalog.manifest_status !== 'valid') {
      this.models = [];
      this.modelsById.clear();
      this.defaultModelId = catalog.default_model_id;
      this.selectedModelId = null;
      this.catalogStatus = 'manifest_unavailable';
      this.catalogErrorMessage = '内置模型目录清单当前不可用，无法选择 Q-learning 模型。';
      return true;
    }

    // Strict §12.1–12.2 contract cross-check: unique approved IDs, unique default matching default_model_id === v1-10000
    const nextMap = new Map<QModelId, QModelCatalogItem>();
    let defaultCount = 0;
    let flaggedDefaultId: QModelId | null = null;
    for (const item of catalog.models) {
      if (nextMap.has(item.model_id)) {
        this.failCatalogWithContractError('模型目录包含重复模型标识，已拒绝加载。');
        return true;
      }
      nextMap.set(item.model_id, item);
      if (item.is_default) {
        defaultCount += 1;
        flaggedDefaultId = item.model_id;
      }
    }

    const missingApproved = APPROVED_Q_MODEL_IDS.filter((id) => !nextMap.has(id));
    if (
      missingApproved.length > 0 ||
      catalog.default_model_id !== DEFAULT_Q_MODEL_ID ||
      defaultCount !== 1 ||
      flaggedDefaultId !== catalog.default_model_id
    ) {
      this.failCatalogWithContractError('模型目录契约校验异常（模型集合或唯一默认标识不一致）。');
      return true;
    }

    this.models = catalog.models;
    this.modelsById = nextMap;
    this.defaultModelId = catalog.default_model_id;
    this.catalogStatus = 'ready';
    this.catalogErrorMessage = null;

    // Selection preservation vs first-entry default focus (§12.2 & §12.3):
    if (this.selectedModelId !== null) {
      // Preserve explicit user selection even if it became unavailable (NEVER silently swap!)
      if (!this.modelsById.has(this.selectedModelId)) {
        this.selectedModelId = null;
      }
    } else {
      const defItem = this.modelsById.get(catalog.default_model_id) ?? null;
      // Only auto-select default when default is actually available; NEVER silently substitute another model!
      this.selectedModelId = defItem && defItem.available ? defItem.model_id : null;
    }
    return true;
  }

  private failCatalogWithContractError(message: string): void {
    this.models = [];
    this.modelsById.clear();
    this.selectedModelId = null;
    this.defaultModelId = null;
    this.catalogStatus = 'contract_error';
    this.catalogErrorMessage = message;
  }

  public applyCatalogFailure(generation: number, message: string, isSchemaMismatch = false): boolean {
    if (generation !== this.catalogGeneration) {
      this.lateCatalogResponsesDiscarded += 1;
      return false;
    }
    this.models = [];
    this.modelsById.clear();
    this.selectedModelId = null;
    this.defaultModelId = null;
    this.catalogStatus = isSchemaMismatch ? 'contract_error' : 'error';
    this.catalogErrorMessage = message;
    return true;
  }

  /** Hover ONLY updates hover visual target; NEVER alters selectedModelId, telemetry, or Field Resonance. */
  public setHoveredModel(modelId: QModelId | null): boolean {
    if (this.hoveredModelId === modelId) return false;
    this.hoveredModelId = modelId;
    return true;
  }

  /** Selects an available model; repeat selection on current node is a strict no-op (no replay). */
  public selectModel(modelId: QModelId): { readonly changed: boolean; readonly triggerResonance: boolean } {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting') {
      return { changed: false, triggerResonance: false };
    }
    const item = this.modelsById.get(modelId);
    if (!item || !item.available) {
      return { changed: false, triggerResonance: false };
    }
    if (this.selectedModelId === modelId) {
      return { changed: false, triggerResonance: false };
    }
    this.selectedModelId = modelId;
    this.selectionSeq += 1;
    this.resonanceSeq += 1;
    if (this.confirmPhase !== 'idle') {
      this.confirmPhase = 'idle';
      this.confirmErrorMessage = null;
      this.submittingModelId = null;
    }
    return { changed: true, triggerResonance: true };
  }

  public canConfirm(): boolean {
    if (this.catalogStatus !== 'ready' || this.confirmPhase === 'submitting') return false;
    if (!this.selectedModelId) return false;
    const item = this.modelsById.get(this.selectedModelId);
    return Boolean(item && item.available);
  }

  public beginConfirm(): { readonly ok: true; readonly modelId: QModelId; readonly generation: number; readonly item: QModelCatalogItem } | { readonly ok: false } {
    if (!this.canConfirm() || !this.selectedModelId) return { ok: false };
    const item = this.modelsById.get(this.selectedModelId);
    if (!item || !item.available) return { ok: false };
    this.confirmGeneration += 1;
    this.confirmPhase = 'submitting';
    this.submittingModelId = item.model_id;
    this.confirmErrorMessage = null;
    return { ok: true, modelId: item.model_id, generation: this.confirmGeneration, item };
  }

  public cancelInFlightConfirm(): void {
    this.confirmGeneration += 1;
    if (this.confirmPhase === 'submitting') {
      this.confirmPhase = 'idle';
      this.submittingModelId = null;
      this.confirmErrorMessage = null;
    }
  }

  public completeConfirmVerified(generation: number): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.confirmPhase = 'verified';
    this.confirmErrorMessage = null;
    return true;
  }

  public completeConfirmMismatch(generation: number, message: string): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.mismatchedSessionsClosed += 1;
    this.confirmPhase = 'mismatch';
    this.submittingModelId = null;
    this.confirmErrorMessage = message;
    return true;
  }

  public completeConfirmFailure(
    generation: number,
    phase: 'error' | 'unknown',
    message: string
  ): boolean {
    if (generation !== this.confirmGeneration) {
      this.lateConfirmResponsesDiscarded += 1;
      return false;
    }
    this.confirmPhase = phase;
    this.submittingModelId = null;
    this.confirmErrorMessage = message;
    return true;
  }

  public getModelItem(modelId: QModelId | null): QModelCatalogItem | null {
    return modelId ? (this.modelsById.get(modelId) ?? null) : null;
  }

  public getSelectedModelId(): QModelId | null {
    return this.selectedModelId;
  }

  public getConfirmPhase(): EvolutionConfirmPhase {
    return this.confirmPhase;
  }

  public getSnapshot(params: {
    readonly active: boolean;
    readonly interactive: boolean;
    readonly scanMode: EvolutionScanMode;
    readonly scanProgress: number;
    readonly resonanceActive: boolean;
    readonly reducedMotion: boolean;
  }): EvolutionLabSnapshot {
    const selectedItem = this.getModelItem(this.selectedModelId);
    const defaultItem = this.getModelItem(this.defaultModelId);
    const canConfirm = params.interactive && this.canConfirm();
    const canBack = params.interactive;

    return {
      active: params.active,
      interactive: params.interactive,
      scanMode: params.scanMode,
      scanProgress: Math.round(params.scanProgress * 1000) / 1000,
      catalogStatus: this.catalogStatus,
      catalogErrorMessage: this.catalogErrorMessage,
      manifestStatus: this.manifestStatus,
      defaultModelId: this.defaultModelId,
      defaultModelAvailable: Boolean(defaultItem && defaultItem.available),
      availableCount: this.availableCount,
      totalCount: this.totalCount,
      models: this.models,
      selectedModelId: this.selectedModelId,
      selectedModelAvailable: Boolean(selectedItem && selectedItem.available),
      hoveredModelId: this.hoveredModelId,
      telemetry: extractScientificTelemetry(selectedItem),
      selectionSeq: this.selectionSeq,
      resonanceSeq: this.resonanceSeq,
      resonanceActive: params.resonanceActive,
      confirmPhase: this.confirmPhase,
      submittingModelId: this.submittingModelId,
      confirmErrorMessage: this.confirmErrorMessage,
      canConfirm,
      canBack,
      reducedMotion: params.reducedMotion,
    };
  }
}

export interface FieldResonanceSample {
  readonly active: boolean;
  readonly envelope: number;
  readonly radialSpread: number;
  readonly extraRotRad: number;
  readonly highlightBoost: number;
}

/**
 * L4.4 C Field Resonance zero-GC 3D runtime impulse controller:
 * - 650ms total duration (220ms reduced motion)
 * - Strictly non-accumulating: temporary +8% radial spread, +8° orbital-axis twist, 35% transient highlight
 * - Returns to exact 0.0000 on completion; rapid re-trigger replaces cleanly without stacking > 1.0 peak.
 */
export class FieldResonanceRuntime {
  private active = false;
  private elapsedSec = 0;
  private durationSec: number = EVOLUTION_LAB_CONFIG.fieldResonanceDurationSec;
  private startEnvelope = 0;
  private currentEnvelope = 0;
  private runCount = 0;
  private peakRadialSpread = 0;
  private peakRotationDeg = 0;
  private peakHighlight = 0;

  public trigger(reducedMotion: boolean): void {
    this.startEnvelope = this.currentEnvelope;
    this.elapsedSec = 0;
    this.durationSec = reducedMotion
      ? EVOLUTION_LAB_CONFIG.reducedMotionResonanceDurationSec
      : EVOLUTION_LAB_CONFIG.fieldResonanceDurationSec;
    this.active = true;
    this.runCount += 1;
  }

  public reset(): void {
    this.active = false;
    this.elapsedSec = 0;
    this.startEnvelope = 0;
    this.currentEnvelope = 0;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getDiagnostics() {
    return {
      active: this.active,
      runCount: this.runCount,
      peakRadialSpread: Math.round(this.peakRadialSpread * 10000) / 10000,
      peakRotationDeg: Math.round(this.peakRotationDeg * 1000) / 1000,
      peakHighlight: Math.round(this.peakHighlight * 10000) / 10000,
    };
  }

  public step(dt: number): FieldResonanceSample {
    if (!this.active) {
      this.currentEnvelope = 0;
      return {
        active: false,
        envelope: 0,
        radialSpread: 0,
        extraRotRad: 0,
        highlightBoost: 0,
      };
    }

    this.elapsedSec = Math.min(this.durationSec, this.elapsedSec + dt);
    const u = this.durationSec > 0 ? THREE.MathUtils.clamp(this.elapsedSec / this.durationSec, 0, 1) : 1;

    // Asymmetric optical resonance curve: crisp rise (0..0.28) -> smooth damped settle (0.28..1.0)
    let env: number;
    if (u <= 0.28) {
      const riseT = u / 0.28;
      const easedRise = Math.sin(riseT * Math.PI * 0.5);
      env = THREE.MathUtils.lerp(this.startEnvelope, 1.0, easedRise);
    } else {
      const decayT = (u - 0.28) / 0.72;
      env = Math.pow(1 - smoothstep(0, 1, decayT), 1.25);
    }

    if (u >= 1) {
      env = 0;
      this.active = false;
      this.startEnvelope = 0;
    }

    this.currentEnvelope = env;
    const radialSpread = EVOLUTION_LAB_CONFIG.fieldResonanceRadialSpread * env;
    const extraRotDeg = EVOLUTION_LAB_CONFIG.fieldResonanceRotationDeg * env;
    const highlightBoost = EVOLUTION_LAB_CONFIG.fieldResonanceHighlightResponse * env;

    if (radialSpread > this.peakRadialSpread) this.peakRadialSpread = radialSpread;
    if (extraRotDeg > this.peakRotationDeg) this.peakRotationDeg = extraRotDeg;
    if (highlightBoost > this.peakHighlight) this.peakHighlight = highlightBoost;

    return {
      active: this.active,
      envelope: env,
      radialSpread,
      extraRotRad: THREE.MathUtils.degToRad(extraRotDeg),
      highlightBoost,
    };
  }
}

export interface EvolutionScanPlan {
  readonly direction: 'enter' | 'exit';
  readonly durationSec: number;
  readonly reducedMotion: boolean;
  elapsed: number;
}

export interface EvolutionHandoffPlan {
  readonly durationSec: number;
  readonly returnDelaySec: number;
  readonly reducedMotion: boolean;
  readonly startWorldOffsetX: number;
  readonly startShellScale: number;
  readonly startResonanceEnvelope: number;
  elapsed: number;
}

export function createEvolutionScanPlan(
  direction: 'enter' | 'exit',
  reducedMotion: boolean
): EvolutionScanPlan {
  return {
    direction,
    durationSec: reducedMotion
      ? EVOLUTION_LAB_CONFIG.reducedMotionScanSec
      : direction === 'enter'
        ? EVOLUTION_LAB_CONFIG.opticalScanForwardSec
        : EVOLUTION_LAB_CONFIG.opticalScanReverseSec,
    reducedMotion,
    elapsed: 0,
  };
}

export function createEvolutionHandoffPlan(
  startWorldOffsetX: number,
  startShellScale: number,
  startResonanceEnvelope: number,
  reducedMotion: boolean
): EvolutionHandoffPlan {
  const durationSec = reducedMotion
    ? EVOLUTION_LAB_CONFIG.reducedMotionHandoffSec
    : EVOLUTION_LAB_CONFIG.opticalHandoffDurationSec;
  const returnDelaySec = reducedMotion
    ? durationSec * EVOLUTION_LAB_CONFIG.handoffReturnDelayControl * EVOLUTION_LAB_CONFIG.handoffReturnDelayFormulaFactor
    : EVOLUTION_LAB_CONFIG.handoffReturnDelaySec;

  return {
    durationSec,
    returnDelaySec,
    reducedMotion,
    startWorldOffsetX,
    startShellScale,
    startResonanceEnvelope,
    elapsed: 0,
  };
}

/**
 * Evaluates L4.6 Optical Handoff progress:
 * - Strictly respects LAB 10 return delay `750 × 0.30 × 0.45 = 101.25ms` before cluster return motion begins.
 * - Continuously eases worldOffsetX -> 0 and labShellRadiusScale -> 1.0 over the remaining 648.75ms.
 */
export function evaluateEvolutionHandoff(plan: EvolutionHandoffPlan): {
  readonly progress: number;
  readonly scanExitProgress: number;
  readonly clusterReturnProgress: number;
  readonly worldOffsetX: number;
  readonly shellScale: number;
  readonly opticalSweepHighlight: number;
  readonly residualResonanceDecay: number;
  readonly completed: boolean;
} {
  const progress = plan.durationSec > 0 ? THREE.MathUtils.clamp(plan.elapsed / plan.durationSec, 0, 1) : 1;
  const scanExitProgress = THREE.MathUtils.clamp(progress / 0.72, 0, 1);

  const activeReturnWindow = Math.max(0.05, plan.durationSec - plan.returnDelaySec);
  const rawReturn =
    plan.elapsed <= plan.returnDelaySec
      ? 0
      : THREE.MathUtils.clamp((plan.elapsed - plan.returnDelaySec) / activeReturnWindow, 0, 1);
  const clusterReturnProgress = quinticEase(rawReturn);

  const worldOffsetX = THREE.MathUtils.lerp(plan.startWorldOffsetX, 0, clusterReturnProgress);
  const shellScale = THREE.MathUtils.lerp(plan.startShellScale, 1.0, clusterReturnProgress);

  // 50% optical intensity grazing highlight bell during handoff sweep
  const opticalSweepHighlight = plan.reducedMotion
    ? 0
    : Math.sin(progress * Math.PI) * EVOLUTION_LAB_CONFIG.opticalHandoffIntensity * 0.42;

  const residualResonanceDecay = plan.startResonanceEnvelope * Math.pow(1 - smoothstep(0, 0.35, progress), 1.5);

  return {
    progress,
    scanExitProgress,
    clusterReturnProgress,
    worldOffsetX,
    shellScale,
    opticalSweepHighlight,
    residualResonanceDecay,
    completed: plan.elapsed >= plan.durationSec,
  };
}
