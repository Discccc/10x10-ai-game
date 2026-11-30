import {
  readRealQAnalysis,
  type BackendMove,
  type BackendPieceShape,
  type BackendQAnalysis,
  type BackendScoredAction,
  type QAnalysisApiResult,
  type QModelIdentity,
  type SixTuple,
} from './gameApiClient';
import {
  formatQAnalysisErrorBilingual,
  type QAnalysisErrorPresentation,
} from './xrayBilingual';
import type { XRayObservationContext } from './xrayView';

export type QAnalysisRecordSource = 'current' | 'last_committed';

export interface QTop5ResolvedEntry {
  readonly rank: number; // 1..5
  readonly action: BackendMove;
  readonly scored: BackendScoredAction;
  readonly isAiSelected: boolean;
}

export interface QSlotDisplayStats {
  readonly slotIndex: 0 | 1 | 2;
  readonly piece: BackendPieceShape | null;
  readonly cellCount: number;
  readonly legalCount: number;
  /** Strictly slot_counts[slotIndex] / 100 (fixed denominator = 100 potential anchors on 10×10 board). */
  readonly legalRatioTo100: number;
  readonly maxQ: number | null;
  readonly bestAction: BackendScoredAction | null;
  /** 1-based rank of this slot's bestAction in the FULL global action space (NOT per-slot rank). */
  readonly globalRank: number | null;
  readonly isEmptySlot: boolean;
  readonly isZeroLegal: boolean;
}

export interface QContributionTotals {
  /** Sum of all raw positive contributions (> 0) BEFORE display rounding. */
  readonly positiveTotal: number;
  /** Sum of all raw negative contributions (< 0) BEFORE display rounding (preserves negative sign). */
  readonly negativeTotal: number;
  readonly netSum: number;
  readonly hasPositive: boolean;
  readonly hasNegative: boolean;
  readonly allZero: boolean;
}

export interface QEnergyTrajectoryEntry {
  readonly rank: number; // 1..5 faithful server Top5 order
  readonly action: BackendMove;
  readonly scored: BackendScoredAction;
  readonly isAiSelected: boolean;
  /** Normalized global position in [0, 1] using full [q_min, q_max] (NEVER Top5 local range!). */
  readonly globalNormalizedT: number;
  /** Non-negative raw gap `bestGlobalQ - rawQ` computed on unrounded values. */
  readonly deltaQ: number;
  /** Strictly raw IEEE-754 tie detection (never compares formatted 2-decimal strings!). */
  readonly isRawTied: boolean;
  readonly isAllQEqual: boolean;
}

export interface QMathConsistencyAudit {
  readonly checkedActions: number;
  readonly maxProductError: number;
  readonly maxSumError: number;
  readonly consistent: boolean;
  readonly selectedFound: boolean;
  readonly top5AllFound: boolean;
}

export interface IndexedQAnalysis {
  readonly analysis: BackendQAnalysis;
  readonly byKey: ReadonlyMap<string, BackendScoredAction>;
  /** 3 × 10 × 10 lookup matrix (null = illegal anchor; object = legal even if q_value === 0). */
  readonly slotGrids: readonly (readonly (readonly (BackendScoredAction | null)[])[])[];
  /** 1-based global stable rank across ALL legal actions (preserving original backend tie order). */
  readonly globalRankByKey: ReadonlyMap<string, number>;
  readonly slotStats: readonly [QSlotDisplayStats, QSlotDisplayStats, QSlotDisplayStats];
  readonly top5Entries: readonly QTop5ResolvedEntry[];
  readonly energyTrajectory: readonly QEnergyTrajectoryEntry[];
  readonly allQEqual: boolean;
  readonly mathAudit: QMathConsistencyAudit;
}

export interface QHeatmapColorSample {
  readonly fillCss: string;
  readonly borderCss: string;
  readonly textCss: string;
  readonly normalizedT: number;
  readonly isTied: boolean;
}

export const Q_HEATMAP_COLORS = Object.freeze({
  /** REV.1.1 locked 32% low-saturation scientific fill intensity (preserves crisp numeric legibility). */
  fillAlpha: 0.32,
  borderAlpha: 0.64,
  lowRgb: Object.freeze([226, 72, 76] as const), // Low Q -> Red
  midRgb: Object.freeze([234, 186, 56] as const), // Mid Q -> Yellow
  highRgb: Object.freeze([52, 201, 120] as const), // High Q -> Green
  invalidAnchorFill: 'rgba(9, 27, 56, 0.70)',
  invalidAnchorBorder: 'rgba(66, 134, 212, 0.22)',
  occupiedCellFill: 'rgba(78, 108, 140, 0.72)',
  occupiedCellBorder: 'rgba(156, 194, 232, 0.38)',
});

export function qActionKey(action: BackendMove): string {
  return `${action.piece_index}:${action.anchor_row}:${action.anchor_col}`;
}

export function sameQAction(a: BackendMove | null | undefined, b: BackendMove | null | undefined): boolean {
  if (!a || !b) return false;
  return (
    a.piece_index === b.piece_index &&
    a.anchor_row === b.anchor_row &&
    a.anchor_col === b.anchor_col
  );
}

/**
 * Formats finite numeric values cleanly without confusing `-0.00` or mutating source precision.
 */
export function formatSignedQNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const cleaned = Math.abs(value) < Math.pow(10, -(decimals + 2)) ? 0 : value;
  const fixed = cleaned.toFixed(decimals);
  return cleaned > 0 ? `+${fixed}` : fixed;
}

export function formatPlainQNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const cleaned = Math.abs(value) < Math.pow(10, -(decimals + 2)) ? 0 : value;
  return cleaned.toFixed(decimals);
}

/**
 * Maps a single real Q value into the shared 3-slot [qMin, qMax] Red -> Yellow -> Green scale.
 * - Handles negative ranges, zero-crossing ranges, exact 0, and tied ranges (qMin === qMax -> neutral yellow, NO div-by-zero!).
 */
export function mapQValueToHeatmapColor(
  qValue: number,
  qMin: number | null,
  qMax: number | null
): QHeatmapColorSample {
  if (qMin === null || qMax === null || !Number.isFinite(qValue) || !Number.isFinite(qMin) || !Number.isFinite(qMax)) {
    return {
      fillCss: `rgba(234, 186, 56, ${Q_HEATMAP_COLORS.fillAlpha})`,
      borderCss: `rgba(248, 212, 108, ${Q_HEATMAP_COLORS.borderAlpha})`,
      textCss: '#f4faff',
      normalizedT: 0.5,
      isTied: true,
    };
  }
  const isTied = qMax === qMin;
  const span = qMax - qMin;
  const t = isTied || span <= 0 ? 0.5 : Math.max(0, Math.min(1, (qValue - qMin) / span));

  let r: number;
  let g: number;
  let b: number;
  if (t <= 0.5) {
    const u = t * 2;
    r = Q_HEATMAP_COLORS.lowRgb[0] + (Q_HEATMAP_COLORS.midRgb[0] - Q_HEATMAP_COLORS.lowRgb[0]) * u;
    g = Q_HEATMAP_COLORS.lowRgb[1] + (Q_HEATMAP_COLORS.midRgb[1] - Q_HEATMAP_COLORS.lowRgb[1]) * u;
    b = Q_HEATMAP_COLORS.lowRgb[2] + (Q_HEATMAP_COLORS.midRgb[2] - Q_HEATMAP_COLORS.lowRgb[2]) * u;
  } else {
    const u = (t - 0.5) * 2;
    r = Q_HEATMAP_COLORS.midRgb[0] + (Q_HEATMAP_COLORS.highRgb[0] - Q_HEATMAP_COLORS.midRgb[0]) * u;
    g = Q_HEATMAP_COLORS.midRgb[1] + (Q_HEATMAP_COLORS.highRgb[1] - Q_HEATMAP_COLORS.midRgb[1]) * u;
    b = Q_HEATMAP_COLORS.midRgb[2] + (Q_HEATMAP_COLORS.highRgb[2] - Q_HEATMAP_COLORS.midRgb[2]) * u;
  }

  const ri = Math.round(r);
  const gi = Math.round(g);
  const bi = Math.round(b);
  return {
    fillCss: `rgba(${ri}, ${gi}, ${bi}, ${Q_HEATMAP_COLORS.fillAlpha})`,
    borderCss: `rgba(${Math.min(255, ri + 30)}, ${Math.min(255, gi + 30)}, ${Math.min(255, bi + 30)}, ${Q_HEATMAP_COLORS.borderAlpha})`,
    textCss: '#f4faff',
    normalizedT: t,
    isTied,
  };
}

/**
 * Pure display derivation: computes raw unrounded positive (> 0) and negative (< 0)
 * contribution sums BEFORE formatting. Exact 0 contributes to neither.
 */
export function computeContributionTotals(contributions: SixTuple<number>): QContributionTotals {
  let positiveTotal = 0;
  let negativeTotal = 0;
  let hasPositive = false;
  let hasNegative = false;
  for (let i = 0; i < 6; i++) {
    const c = contributions[i];
    if (!Number.isFinite(c) || c === 0) continue;
    if (c > 0) {
      positiveTotal += c;
      hasPositive = true;
    } else if (c < 0) {
      negativeTotal += c;
      hasNegative = true;
    }
  }
  return {
    positiveTotal,
    negativeTotal,
    netSum: positiveTotal + negativeTotal,
    hasPositive,
    hasNegative,
    allZero: !hasPositive && !hasNegative,
  };
}

/**
 * Pure stable descending global rank map over ALL legal actions in `analysis.actions`.
 * Matches backend `sorted(actions, key=lambda a: -a.q_value)` tie stability without mutating `analysis.actions`.
 */
export function buildGlobalStableRankMap(analysis: BackendQAnalysis): ReadonlyMap<string, number> {
  const indexed = analysis.actions.map((action, origIndex) => ({ action, origIndex }));
  indexed.sort((a, b) => {
    if (b.action.q_value !== a.action.q_value) {
      return b.action.q_value - a.action.q_value;
    }
    return a.origIndex - b.origIndex;
  });
  const map = new Map<string, number>();
  for (let i = 0; i < indexed.length; i++) {
    map.set(qActionKey(indexed[i].action), i + 1);
  }
  return map;
}

/**
 * Pure per-slot display stats (MAX Q, GLOBAL RANK, legal_count / 100 ratio, empty vs zero-legal distinction).
 * Never initializes MAX Q to 0 so all-negative action spaces remain exact.
 */
export function buildSlotDisplayStats(
  analysis: BackendQAnalysis,
  globalRankByKey: ReadonlyMap<string, number>
): readonly [QSlotDisplayStats, QSlotDisplayStats, QSlotDisplayStats] {
  const bestBySlot: [BackendScoredAction | null, BackendScoredAction | null, BackendScoredAction | null] = [
    null,
    null,
    null,
  ];
  const bestRankBySlot: [number, number, number] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ];

  for (const act of analysis.actions) {
    const s = act.piece_index as 0 | 1 | 2;
    const rank = globalRankByKey.get(qActionKey(act)) ?? Number.POSITIVE_INFINITY;
    const curBest = bestBySlot[s];
    if (
      curBest === null ||
      act.q_value > curBest.q_value ||
      (act.q_value === curBest.q_value && rank < bestRankBySlot[s])
    ) {
      bestBySlot[s] = act;
      bestRankBySlot[s] = rank;
    }
  }

  const buildOne = (slotIndex: 0 | 1 | 2): QSlotDisplayStats => {
    const piece = analysis.state.available_pieces[slotIndex] ?? null;
    const isEmptySlot = piece === null || piece.length === 0;
    const legalCount = analysis.slot_counts[slotIndex];
    const bestAction = bestBySlot[slotIndex];
    const globalRank =
      bestAction !== null && Number.isFinite(bestRankBySlot[slotIndex])
        ? bestRankBySlot[slotIndex]
        : null;
    return {
      slotIndex,
      piece,
      cellCount: piece ? piece.length : 0,
      legalCount,
      legalRatioTo100: legalCount / 100,
      maxQ: bestAction ? bestAction.q_value : null,
      bestAction,
      globalRank,
      isEmptySlot,
      isZeroLegal: !isEmptySlot && legalCount === 0,
    };
  };

  return [buildOne(0), buildOne(1), buildOne(2)];
}

/**
 * Pure REV.1.4 Energy Trajectory mapping using strictly GLOBAL [q_min, q_max] (NEVER Top5 local range!),
 * raw unrounded ΔQ = bestGlobalQ - rawQ, and raw exact tie detection.
 */
export function buildEnergyTrajectoryEntries(
  analysis: BackendQAnalysis,
  top5Entries: readonly QTop5ResolvedEntry[]
): readonly QEnergyTrajectoryEntry[] {
  const qMin = analysis.q_min;
  const qMax = analysis.q_max;
  const isAllQEqual =
    analysis.legal_count > 0 && qMin !== null && qMax !== null && qMax === qMin;
  const span = qMin !== null && qMax !== null ? qMax - qMin : 0;

  // Count exact raw Q-value frequencies across Top5 (strict IEEE-754 equality, NEVER rounded display equality!)
  const rawFreq = new Map<number, number>();
  for (const entry of top5Entries) {
    const q = entry.scored.q_value;
    rawFreq.set(q, (rawFreq.get(q) ?? 0) + 1);
  }
  const bestGlobalQ = qMax ?? top5Entries[0]?.scored.q_value ?? null;

  return top5Entries.map((entry) => {
    const rawQ = entry.scored.q_value;
    const globalNormalizedT =
      qMin === null || qMax === null || isAllQEqual || span <= 0
        ? 0.5
        : Math.max(0, Math.min(1, (rawQ - qMin) / span));
    const deltaQ = bestGlobalQ !== null ? Math.max(0, bestGlobalQ - rawQ) : 0;
    const isRawTied = isAllQEqual || (rawFreq.get(rawQ) ?? 0) > 1;
    return {
      rank: entry.rank,
      action: entry.action,
      scored: entry.scored,
      isAiSelected: entry.isAiSelected,
      globalNormalizedT,
      deltaQ,
      isRawTied,
      isAllQEqual,
    };
  });
}

/**
 * Pure consistency audit using raw IEEE-754 numbers from the backend (for diagnostics & testing only;
 * NEVER modifies or replaces backend q_value or contributions!).
 */
export function auditQAnalysisMath(analysis: BackendQAnalysis): QMathConsistencyAudit {
  let maxProductError = 0;
  let maxSumError = 0;
  const byKey = new Set<string>();

  for (const act of analysis.actions) {
    byKey.add(qActionKey(act));
    let contribSum = 0;
    for (let i = 0; i < 6; i++) {
      const prod = analysis.weights[i] * act.features[i];
      const prodErr = Math.abs(prod - act.contributions[i]);
      if (prodErr > maxProductError) maxProductError = prodErr;
      contribSum += act.contributions[i];
    }
    const sumErr = Math.abs(contribSum - act.q_value);
    if (sumErr > maxSumError) maxSumError = sumErr;
  }

  const selectedFound =
    analysis.selected_action === null ? true : byKey.has(qActionKey(analysis.selected_action));
  const top5AllFound = analysis.top5.every((m) => byKey.has(qActionKey(m)));
  // Floating point tolerance scales gently with magnitude
  const scaleRef = Math.max(
    1,
    Math.abs(analysis.q_min ?? 0),
    Math.abs(analysis.q_max ?? 0)
  );
  const tol = Math.max(1e-5, scaleRef * 1e-9);
  return {
    checkedActions: analysis.actions.length,
    maxProductError,
    maxSumError,
    consistent: maxProductError <= tol && maxSumError <= tol && selectedFound && top5AllFound,
    selectedFound,
    top5AllFound,
  };
}

/**
 * Builds the O(1) 3×10×10 heatmap index + faithful server Top 5 join ONCE per fetched record.
 */
export function indexQAnalysis(analysis: BackendQAnalysis): IndexedQAnalysis {
  const byKey = new Map<string, BackendScoredAction>();
  const slotGrids: (BackendScoredAction | null)[][][] = [0, 1, 2].map(() =>
    Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => null))
  );

  for (const act of analysis.actions) {
    const key = qActionKey(act);
    byKey.set(key, act);
    slotGrids[act.piece_index][act.anchor_row][act.anchor_col] = act;
  }

  const top5Entries: QTop5ResolvedEntry[] = [];
  for (let i = 0; i < analysis.top5.length; i++) {
    const move = analysis.top5[i];
    const scored = byKey.get(qActionKey(move));
    if (!scored) continue;
    top5Entries.push({
      rank: i + 1,
      action: move,
      scored,
      isAiSelected: sameQAction(move, analysis.selected_action),
    });
  }

  const allQEqual =
    analysis.legal_count > 0 &&
    analysis.q_min !== null &&
    analysis.q_max !== null &&
    analysis.q_max === analysis.q_min;

  const globalRankByKey = buildGlobalStableRankMap(analysis);
  const slotStats = buildSlotDisplayStats(analysis, globalRankByKey);
  const energyTrajectory = buildEnergyTrajectoryEntries(analysis, top5Entries);

  return {
    analysis,
    byKey,
    slotGrids,
    globalRankByKey,
    slotStats,
    top5Entries,
    energyTrajectory,
    allQEqual,
    mathAudit: auditQAnalysisMath(analysis),
  };
}

export interface QAnalysisSlotRecord {
  readonly decisionId: string;
  readonly expectedInputVersion: number | null;
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly indexed: IndexedQAnalysis | null;
  readonly error: QAnalysisErrorPresentation | null;
  readonly retired: boolean;
  readonly fetchedAtMs: number | null;
}

export interface QAnalysisObservationSnapshot {
  readonly sessionKey: string | null;
  readonly activeSource: QAnalysisRecordSource;
  readonly currentSlot: QAnalysisSlotRecord | null;
  readonly lastCommittedSlot: QAnalysisSlotRecord | null;
  readonly activeRecord: QAnalysisSlotRecord | null;
  /** Strictly true when displayed Q-analysis input board version differs from live game state_version. */
  readonly isHistoricalBoard: boolean;
  readonly liveStateVersion: number | null;
  readonly liveRunState: XRayObservationContext['runState'];
  readonly liveDecisionStatus: XRayObservationContext['decisionStatus'];
  readonly hasModelBindingFailure: boolean;
  readonly activeSlotIndex: 0 | 1 | 2;
  /** Always strictly derived from `activeRecord.indexed.analysis.selected_action`. */
  readonly actualSelectedAction: BackendMove | null;
  /** User-inspected action in PAUSED mode, or equal to actualSelectedAction in LIVE mode. */
  readonly inspectedAction: BackendMove | null;
  readonly inspectedScored: BackendScoredAction | null;
  readonly hoveredInvalidAnchor: { readonly row: number; readonly col: number } | null;
  readonly userPinnedInPaused: boolean;
  readonly inFlightCount: number;
  readonly fetchCount: number;
  readonly discardedLateResponseCount: number;
  readonly canInspectFreely: boolean;
}

export type QAnalysisFetcher = (
  ids: { readonly game_id: string; readonly lifecycle_id: string },
  decisionId: string,
  options?: { readonly signal?: AbortSignal }
) => Promise<QAnalysisApiResult>;

const NOT_READY_RETRY_DELAYS_MS = [220, 420, 700, 1000, 1200] as const;
const NETWORK_RETRY_DELAYS_MS = [350, 750] as const;
const MAX_RETIRED_IDS = 16;

function isModelIdentityConsistent(
  expected: QModelIdentity | null,
  actual: QModelIdentity | null
): boolean {
  if (!expected) return true;
  if (!actual) return false;
  return expected.model_id === actual.model_id && expected.sha256 === actual.sha256;
}

/**
 * Pure, strictly read-only Q-analysis observation controller (2-slot bounded retention:
 * `current` + `lastCommitted`, zero mutation of AiOrchestrator or authoritative board).
 */
export class QAnalysisObservationController {
  private sessionKey: string | null = null;
  private xrayActive = false;
  private latestObs: XRayObservationContext | null = null;
  private generation = 0;

  private currentSlot: QAnalysisSlotRecord | null = null;
  private lastCommittedSlot: QAnalysisSlotRecord | null = null;
  private retiredDecisionIds: string[] = [];

  private preferredSource: QAnalysisRecordSource = 'current';
  private activeSlotIndex: 0 | 1 | 2 = 0;
  private userHoveredAction: BackendMove | null = null;
  private userHoveredInvalid: { readonly row: number; readonly col: number } | null = null;
  private userPinnedAction: BackendMove | null = null;
  private userPinnedSlot = false;

  private readonly inFlight = new Map<string, AbortController>();
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly retryAttempts = new Map<string, number>();

  private fetchCount = 0;
  private discardedLateResponseCount = 0;
  private disposed = false;

  constructor(
    private readonly onChange: (snapshot: QAnalysisObservationSnapshot) => void,
    private readonly fetcher: QAnalysisFetcher = readRealQAnalysis
  ) {}

  private makeSessionKey(obs: XRayObservationContext): string | null {
    if (!obs.gameId || !obs.lifecycleId || obs.mode !== 'q_learning') return null;
    return `${obs.gameId}|${obs.lifecycleId}`;
  }

  private isRetired(decisionId: string): boolean {
    return this.retiredDecisionIds.includes(decisionId);
  }

  private markRetired(decisionId: string): void {
    if (this.retiredDecisionIds.includes(decisionId)) return;
    this.retiredDecisionIds.push(decisionId);
    if (this.retiredDecisionIds.length > MAX_RETIRED_IDS) {
      this.retiredDecisionIds.shift();
    }
  }

  private abortAllRequests(): void {
    for (const ctrl of this.inFlight.values()) {
      ctrl.abort();
    }
    this.inFlight.clear();
    for (const timer of this.retryTimers.values()) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    this.retryAttempts.clear();
  }

  private clearSessionData(): void {
    this.generation += 1;
    this.abortAllRequests();
    this.currentSlot = null;
    this.lastCommittedSlot = null;
    this.retiredDecisionIds = [];
    this.preferredSource = 'current';
    this.activeSlotIndex = 0;
    this.userHoveredAction = null;
    this.userHoveredInvalid = null;
    this.userPinnedAction = null;
    this.userPinnedSlot = false;
  }

  public sync(xrayActive: boolean, obs: XRayObservationContext): void {
    if (this.disposed) return;

    const prevRunState = this.latestObs?.runState ?? null;
    const prevCommitId = this.latestObs?.lastCommitDecisionId ?? null;
    const nextSessionKey = this.makeSessionKey(obs);
    this.latestObs = obs;

    // 1. Session / lifecycle / mode changed -> hard isolation reset!
    if (nextSessionKey !== this.sessionKey) {
      this.sessionKey = nextSessionKey;
      this.clearSessionData();
    }

    // 2. Exiting X-RAY -> cancel in-flight GETs immediately (keep valid bounded cache within same lifecycle)
    if (!xrayActive || !nextSessionKey) {
      const wasActive = this.xrayActive;
      this.xrayActive = false;
      this.abortAllRequests();
      this.userHoveredAction = null;
      this.userHoveredInvalid = null;
      if (wasActive) {
        this.emit();
      }
      return;
    }

    this.xrayActive = true;

    // 3. On RESUME (paused -> active) or new commit during Single Step -> restore clean LIVE auto-follow
    const resumed = prevRunState === 'paused' && obs.runState === 'active';
    const newCommitLanded =
      obs.lastCommitDecisionId !== null && obs.lastCommitDecisionId !== prevCommitId;
    if (resumed || obs.runState === 'active') {
      this.userHoveredAction = null;
      this.userHoveredInvalid = null;
      this.userPinnedAction = null;
      this.userPinnedSlot = false;
      this.preferredSource = 'current';
    } else if (newCommitLanded) {
      this.userHoveredAction = null;
      this.userHoveredInvalid = null;
      this.userPinnedAction = null;
      this.userPinnedSlot = false;
    }

    // 4. Reconcile Last Committed Slot strictly from real authoritative receipt (`lastCommitDecisionId`)
    if (obs.lastCommitDecisionId) {
      if (this.lastCommittedSlot?.decisionId !== obs.lastCommitDecisionId) {
        // Reuse already-fetched current slot if it matches the exact same decision_id!
        if (this.currentSlot?.decisionId === obs.lastCommitDecisionId) {
          this.lastCommittedSlot = {
            ...this.currentSlot,
            expectedInputVersion: obs.lastCommitFromVersion,
          };
        } else {
          this.lastCommittedSlot = {
            decisionId: obs.lastCommitDecisionId,
            expectedInputVersion: obs.lastCommitFromVersion,
            status: 'idle',
            indexed: null,
            error: null,
            retired: this.isRetired(obs.lastCommitDecisionId),
            fetchedAtMs: null,
          };
        }
      }
    } else {
      this.lastCommittedSlot = null;
    }

    // 5. Reconcile Current Decision Slot (stop tracking uncommitted current on model_binding_invalid!)
    if (obs.hasModelBindingFailure) {
      if (this.currentSlot && this.currentSlot.decisionId !== obs.lastCommitDecisionId) {
        this.currentSlot = {
          decisionId: this.currentSlot.decisionId,
          expectedInputVersion: this.currentSlot.expectedInputVersion,
          status: 'error',
          indexed: null,
          error: formatQAnalysisErrorBilingual('model_binding_invalid'),
          retired: false,
          fetchedAtMs: null,
        };
      }
      // Keep lastCommitted readable as read-only history with original model identity
      if (this.lastCommittedSlot && this.lastCommittedSlot.status === 'idle' && !this.lastCommittedSlot.retired) {
        this.ensureFetch('last_committed', this.lastCommittedSlot.decisionId, obs);
      }
      this.emit();
      return;
    }

    if (obs.decisionId) {
      const sameAsLastCommit = obs.decisionId === obs.lastCommitDecisionId;
      if (this.currentSlot?.decisionId !== obs.decisionId) {
        if (sameAsLastCommit && this.lastCommittedSlot) {
          this.currentSlot = {
            ...this.lastCommittedSlot,
            expectedInputVersion: obs.decisionStateVersion,
          };
        } else {
          this.currentSlot = {
            decisionId: obs.decisionId,
            expectedInputVersion: obs.decisionStateVersion,
            status: 'idle',
            indexed: null,
            error: null,
            retired: this.isRetired(obs.decisionId),
            fetchedAtMs: null,
          };
        }
      }

      // Trigger fetch when decision is ready/consumed/failed(no_legal_actions) or waiting
      const shouldFetchCurrent =
        !this.currentSlot.retired &&
        this.currentSlot.indexed === null &&
        (this.currentSlot.status === 'idle' ||
          (this.currentSlot.status === 'error' &&
            this.currentSlot.error?.code === 'analysis_not_ready' &&
            (obs.decisionStatus === 'ready' || obs.decisionStatus === 'consumed')));

      if (shouldFetchCurrent) {
        this.ensureFetch('current', obs.decisionId, obs);
      }
    } else {
      this.currentSlot = null;
    }

    // Also fetch lastCommitted if needed (e.g., PAUSED viewing history or LIVE fallback while next decision computes)
    if (
      this.lastCommittedSlot &&
      this.lastCommittedSlot.indexed === null &&
      this.lastCommittedSlot.status === 'idle' &&
      !this.lastCommittedSlot.retired &&
      this.lastCommittedSlot.decisionId !== this.currentSlot?.decisionId
    ) {
      this.ensureFetch('last_committed', this.lastCommittedSlot.decisionId, obs);
    }

    // Auto-align active slot in LIVE or when user hasn't explicitly pinned a slot
    const active = this.resolveActiveSlotRecord();
    if (active?.indexed && (!this.userPinnedSlot || obs.runState !== 'paused')) {
      const targetSlot = this.pickDefaultSlot(active.indexed.analysis);
      this.activeSlotIndex = targetSlot;
    }

    this.emit();
  }

  private pickDefaultSlot(analysis: BackendQAnalysis): 0 | 1 | 2 {
    if (analysis.selected_action) {
      return analysis.selected_action.piece_index as 0 | 1 | 2;
    }
    if (analysis.top5.length > 0) {
      return analysis.top5[0].piece_index as 0 | 1 | 2;
    }
    for (let i = 0; i < 3; i++) {
      if (analysis.state.available_pieces[i] !== null) return i as 0 | 1 | 2;
    }
    return 0;
  }

  private ensureFetch(
    slotKind: QAnalysisRecordSource,
    decisionId: string,
    obs: XRayObservationContext
  ): void {
    if (!obs.gameId || !obs.lifecycleId) return;
    const reqKey = `${obs.gameId}|${obs.lifecycleId}|${decisionId}`;
    if (this.inFlight.has(reqKey)) return;

    const existingTimer = this.retryTimers.get(reqKey);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      this.retryTimers.delete(reqKey);
    }

    const expectedModel = obs.model;
    const expectedVersion =
      slotKind === 'last_committed' ? obs.lastCommitFromVersion : obs.decisionStateVersion;
    const gen = this.generation;
    const sessionKey = this.sessionKey;
    const ctrl = new AbortController();
    this.inFlight.set(reqKey, ctrl);
    this.fetchCount += 1;

    this.updateSlot(decisionId, (prev) => ({
      ...prev,
      status: 'loading',
      error: prev.error?.code === 'analysis_not_ready' ? prev.error : null,
    }));

    void this.fetcher(
      { game_id: obs.gameId, lifecycle_id: obs.lifecycleId },
      decisionId,
      { signal: ctrl.signal }
    ).then((res) => {
      this.inFlight.delete(reqKey);
      if (this.disposed || gen !== this.generation || sessionKey !== this.sessionKey || !this.xrayActive) {
        this.discardedLateResponseCount += 1;
        return;
      }

      // Discard if decisionId is no longer referenced by either bounded slot
      const stillTracked =
        this.currentSlot?.decisionId === decisionId || this.lastCommittedSlot?.decisionId === decisionId;
      if (!stillTracked) {
        this.discardedLateResponseCount += 1;
        return;
      }

      if (!res.ok) {
        if (res.code === 'ABORTED') return;
        if (res.backendCode === 'analysis_retired') {
          this.markRetired(decisionId);
        }
        const errPres = formatQAnalysisErrorBilingual(res.backendCode, res.code);
        this.updateSlot(decisionId, (prev) => ({
          ...prev,
          status: 'error',
          error: errPres,
          retired: prev.retired || res.backendCode === 'analysis_retired',
        }));

        // Bounded retry ONLY for analysis_not_ready or transient network/timeout
        const attempts = this.retryAttempts.get(reqKey) ?? 0;
        const schedule =
          res.backendCode === 'analysis_not_ready'
            ? NOT_READY_RETRY_DELAYS_MS
            : res.code === 'NETWORK_UNREACHABLE' || res.code === 'TIMEOUT'
              ? NETWORK_RETRY_DELAYS_MS
              : null;

        if (schedule && attempts < schedule.length) {
          this.retryAttempts.set(reqKey, attempts + 1);
          const delayMs = schedule[attempts];
          const timer = setTimeout(() => {
            this.retryTimers.delete(reqKey);
            if (this.disposed || gen !== this.generation || !this.xrayActive || !this.latestObs) return;
            const trackedNow =
              this.currentSlot?.decisionId === decisionId ||
              this.lastCommittedSlot?.decisionId === decisionId;
            if (!trackedNow || this.latestObs.hasModelBindingFailure) return;
            this.ensureFetch(slotKind, decisionId, this.latestObs);
          }, delayMs);
          this.retryTimers.set(reqKey, timer);
        }
        this.emit();
        return;
      }

      // Strict model identity + input version check before publishing
      const analysis = res.analysis;
      if (!isModelIdentityConsistent(expectedModel, analysis.model)) {
        this.updateSlot(decisionId, (prev) => ({
          ...prev,
          status: 'error',
          indexed: null,
          error: formatQAnalysisErrorBilingual(undefined, 'IDENTITY_MISMATCH'),
        }));
        this.emit();
        return;
      }
      if (expectedVersion !== null && analysis.state_version !== expectedVersion) {
        this.updateSlot(decisionId, (prev) => ({
          ...prev,
          status: 'error',
          indexed: null,
          error: formatQAnalysisErrorBilingual(undefined, 'VERSION_MISMATCH'),
        }));
        this.emit();
        return;
      }

      this.retryAttempts.delete(reqKey);
      const indexed = indexQAnalysis(analysis);
      this.updateSlot(decisionId, (prev) => ({
        ...prev,
        status: 'ready',
        indexed,
        error: null,
        retired: false,
        fetchedAtMs: Date.now(),
      }));

      // Auto-focus default slot when record arrives and user hasn't pinned another in PAUSED
      if (!this.userPinnedSlot || this.latestObs?.runState !== 'paused') {
        this.activeSlotIndex = this.pickDefaultSlot(analysis);
      }
      this.emit();
    });
  }

  private updateSlot(
    decisionId: string,
    updater: (prev: QAnalysisSlotRecord) => QAnalysisSlotRecord
  ): void {
    if (this.currentSlot?.decisionId === decisionId) {
      this.currentSlot = updater(this.currentSlot);
    }
    if (this.lastCommittedSlot?.decisionId === decisionId) {
      this.lastCommittedSlot = updater(this.lastCommittedSlot);
    }
  }

  private canInspect(): boolean {
    return this.xrayActive && this.latestObs?.runState === 'paused';
  }

  public selectRecordSource(source: QAnalysisRecordSource): void {
    if (!this.canInspect()) return;
    if (source === 'last_committed' && !this.lastCommittedSlot) return;
    if (source === 'current' && !this.currentSlot) return;
    this.preferredSource = source;
    this.userHoveredAction = null;
    this.userHoveredInvalid = null;
    this.userPinnedAction = null;
    this.userPinnedSlot = false;
    const active = this.resolveActiveSlotRecord();
    if (active?.indexed) {
      this.activeSlotIndex = this.pickDefaultSlot(active.indexed.analysis);
    }
    this.emit();
  }

  public selectCandidateSlot(slotIndex: 0 | 1 | 2): void {
    if (!this.canInspect()) return;
    this.activeSlotIndex = slotIndex;
    this.userPinnedSlot = true;
    this.userHoveredAction = null;
    this.userHoveredInvalid = null;
    // If pinned action belonged to another slot, pick best action in this slot (or clear if none)
    const active = this.resolveActiveSlotRecord();
    if (active?.indexed) {
      const sel = active.indexed.analysis.selected_action;
      if (sel && sel.piece_index === slotIndex) {
        this.userPinnedAction = sel;
      } else {
        const bestInSlot = this.findHighestActionInSlot(active.indexed, slotIndex);
        this.userPinnedAction = bestInSlot
          ? {
              piece_index: bestInSlot.piece_index,
              anchor_row: bestInSlot.anchor_row,
              anchor_col: bestInSlot.anchor_col,
            }
          : null;
      }
    }
    this.emit();
  }

  public hoverAnchor(row: number | null, col: number | null): void {
    if (!this.canInspect()) return;
    if (row === null || col === null) {
      if (this.userHoveredAction !== null || this.userHoveredInvalid !== null) {
        this.userHoveredAction = null;
        this.userHoveredInvalid = null;
        this.emit();
      }
      return;
    }
    const active = this.resolveActiveSlotRecord();
    if (!active?.indexed) return;
    const scored = active.indexed.slotGrids[this.activeSlotIndex]?.[row]?.[col] ?? null;
    if (scored) {
      this.userHoveredInvalid = null;
      this.userHoveredAction = {
        piece_index: scored.piece_index,
        anchor_row: scored.anchor_row,
        anchor_col: scored.anchor_col,
      };
    } else {
      this.userHoveredAction = null;
      this.userHoveredInvalid = { row, col };
    }
    this.emit();
  }

  public locateTop5Action(action: BackendMove): void {
    if (!this.canInspect()) return;
    const active = this.resolveActiveSlotRecord();
    if (!active?.indexed) return;
    const scored = active.indexed.byKey.get(qActionKey(action));
    if (!scored) return;
    this.activeSlotIndex = action.piece_index as 0 | 1 | 2;
    this.userPinnedSlot = true;
    this.userPinnedAction = {
      piece_index: scored.piece_index,
      anchor_row: scored.anchor_row,
      anchor_col: scored.anchor_col,
    };
    this.userHoveredAction = null;
    this.userHoveredInvalid = null;
    this.emit();
  }

  public focusAiSelectedAction(): void {
    if (!this.canInspect()) return;
    const active = this.resolveActiveSlotRecord();
    const sel = active?.indexed?.analysis.selected_action ?? null;
    if (!sel) return;
    this.activeSlotIndex = sel.piece_index as 0 | 1 | 2;
    this.userPinnedSlot = false;
    this.userPinnedAction = null;
    this.userHoveredAction = null;
    this.userHoveredInvalid = null;
    this.emit();
  }

  private findHighestActionInSlot(
    indexed: IndexedQAnalysis,
    slotIndex: 0 | 1 | 2
  ): BackendScoredAction | null {
    let best: BackendScoredAction | null = null;
    for (const act of indexed.analysis.actions) {
      if (act.piece_index !== slotIndex) continue;
      if (!best || act.q_value > best.q_value) {
        best = act;
      }
    }
    return best;
  }

  private resolveActiveSlotRecord(): QAnalysisSlotRecord | null {
    const isPaused = this.latestObs?.runState === 'paused';
    const hasBindingFailure = Boolean(this.latestObs?.hasModelBindingFailure);

    if (hasBindingFailure) {
      // Keep lastCommitted readable if available; otherwise show current binding failure
      if (this.lastCommittedSlot?.indexed) return this.lastCommittedSlot;
      return this.currentSlot ?? this.lastCommittedSlot;
    }

    if (isPaused) {
      if (this.preferredSource === 'last_committed' && this.lastCommittedSlot) {
        return this.lastCommittedSlot;
      }
      if (this.currentSlot) return this.currentSlot;
      return this.lastCommittedSlot;
    }

    // LIVE mode: prefer current ready record; while next decision computes/loads, fall back to
    // lastCommitted (clearly badged as historical!) to avoid blank flicker, else show current waiting
    if (this.currentSlot?.indexed) return this.currentSlot;
    if (this.lastCommittedSlot?.indexed) return this.lastCommittedSlot;
    return this.currentSlot ?? this.lastCommittedSlot;
  }

  public getSnapshot(): QAnalysisObservationSnapshot {
    const activeRecord = this.resolveActiveSlotRecord();
    const activeSource: QAnalysisRecordSource =
      activeRecord && this.lastCommittedSlot && activeRecord === this.lastCommittedSlot && activeRecord !== this.currentSlot
        ? 'last_committed'
        : 'current';
    const liveStateVersion = this.latestObs?.stateVersion ?? null;
    const isHistoricalBoard = Boolean(
      activeRecord?.indexed &&
        liveStateVersion !== null &&
        activeRecord.indexed.analysis.state_version !== liveStateVersion
    );

    const indexed = activeRecord?.indexed ?? null;
    const actualSelectedAction = indexed?.analysis.selected_action ?? null;
    const canInspectFreely = this.canInspect() && Boolean(indexed);

    let inspectedAction: BackendMove | null = null;
    if (indexed) {
      if (canInspectFreely) {
        if (this.userHoveredInvalid) {
          inspectedAction = null;
        } else if (this.userHoveredAction && indexed.byKey.has(qActionKey(this.userHoveredAction))) {
          inspectedAction = this.userHoveredAction;
        } else if (this.userPinnedAction && indexed.byKey.has(qActionKey(this.userPinnedAction))) {
          inspectedAction = this.userPinnedAction;
        } else if (actualSelectedAction && actualSelectedAction.piece_index === this.activeSlotIndex) {
          inspectedAction = actualSelectedAction;
        } else {
          const fallback = this.findHighestActionInSlot(indexed, this.activeSlotIndex);
          inspectedAction = fallback
            ? {
                piece_index: fallback.piece_index,
                anchor_row: fallback.anchor_row,
                anchor_col: fallback.anchor_col,
              }
            : null;
        }
      } else {
        inspectedAction = actualSelectedAction ?? indexed.top5Entries[0]?.action ?? null;
      }
    }

    const inspectedScored =
      indexed && inspectedAction ? (indexed.byKey.get(qActionKey(inspectedAction)) ?? null) : null;

    return {
      sessionKey: this.sessionKey,
      activeSource,
      currentSlot: this.currentSlot,
      lastCommittedSlot: this.lastCommittedSlot,
      activeRecord,
      isHistoricalBoard,
      liveStateVersion,
      liveRunState: this.latestObs?.runState ?? null,
      liveDecisionStatus: this.latestObs?.decisionStatus ?? null,
      hasModelBindingFailure: Boolean(this.latestObs?.hasModelBindingFailure),
      activeSlotIndex: this.activeSlotIndex,
      actualSelectedAction,
      inspectedAction,
      inspectedScored,
      hoveredInvalidAnchor: canInspectFreely ? this.userHoveredInvalid : null,
      userPinnedInPaused: Boolean(canInspectFreely && (this.userPinnedSlot || this.userPinnedAction)),
      inFlightCount: this.inFlight.size,
      fetchCount: this.fetchCount,
      discardedLateResponseCount: this.discardedLateResponseCount,
      canInspectFreely,
    };
  }

  private emit(): void {
    if (!this.disposed) {
      this.onChange(this.getSnapshot());
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.abortAllRequests();
  }
}
