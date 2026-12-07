import {
  countOccupiedBoardCells,
  type BackendCreateGameResponse,
  type BackendPieceShape,
  type BackendRunState,
  type LlmBinding,
  type QModelIdentity,
} from './gameApiClient';
import type { FormalGameMode } from './wallBlueprint';

/**
 * P2.7 — Formal Terminal Lifecycle State Machine, Independent Terminal Visual Safety Gate,
 * Authoritative Terminal Snapshot Freeze, T0–T16 Timeline Recorder & Unified Exit Mutex.
 *
 * Strictly enforces:
 * - Zero hardcoded fixed wait timers (never hardcode 1053.7ms or similar).
 * - Never triggers on `HUD === GAME_OVER` or P2.5 `Early Release`.
 * - Freezes authoritative backend values BEFORE any visual board clearing / Inverse Fabrication.
 * - Guarantees single-shot idempotency per `${gameId}:${lifecycleId}:${stateVersion}`.
 * - Cancels cleanly on Restart / Exit / dispose so stale lifecycles can never trigger ascension.
 */

export type TerminalLifecyclePhase =
  | 'GAMEPLAY_ACTIVE'
  | 'TERMINAL_COMMITTED'
  | 'TERMINAL_DRAINING'
  | 'TERMINAL_VISUAL_SAFE'
  | 'TERMINAL_ASCENSION'
  | 'RESULT_TRANSITION'
  | 'RESULT_IDLE'
  | 'RESULT_EXIT_TRANSITION';

export type TerminalExitAction = 'play_again' | 'change_model' | 'change_mode' | 'return_to_origin';

export interface FrozenBoardCellCoord {
  readonly row: number;
  readonly col: number;
}

export interface FrozenCandidateSlotSnapshot {
  readonly slotIndex: 0 | 1 | 2;
  readonly shape: BackendPieceShape;
}

export interface FrozenTerminalSnapshot {
  readonly terminalKey: string;
  readonly gameId: string;
  readonly lifecycleId: string;
  readonly mode: FormalGameMode;
  /** Frozen authoritative Q-learning model identity for Play Again inheritance (null for Human/LLM). */
  readonly model: QModelIdentity | null;
  /** Frozen authoritative LLM provider/model binding metadata (null for Human/Q-learning or legacy env DeepSeek). */
  readonly llm: LlmBinding | null;
  readonly stateVersion: number;
  readonly successfulSteps: number;
  readonly score: number;
  /** Exact under current formal rule (`game/environment.py`: 100 pts per cleared line, 0 placement pts). */
  readonly clearedLines: number;
  readonly occupiedCells: number;
  readonly finalOccupancyPct: number;
  readonly board: readonly (readonly number[])[];
  readonly availablePieces: readonly (BackendPieceShape | null)[];
  readonly remainingBoardCells: readonly FrozenBoardCellCoord[];
  readonly remainingCandidateSlots: readonly FrozenCandidateSlotSnapshot[];
  readonly gameOver: true;
  readonly runState: BackendRunState;
  readonly hadTerminalClearance: boolean;
  readonly stepsAuthoritative: boolean;
  readonly frozenAtWallMs: number;
}

export interface TerminalSafetyCheckInput {
  readonly authoritativeTerminalCommitted: boolean;
  readonly isErrorOrFailedState: boolean;
  readonly noMoveOrAiExecuteInFlight: boolean;
  readonly placementOrImpulseComplete: boolean;
  readonly resonanceClearanceInactive: boolean;
  readonly materialDestructionDrained: boolean;
  readonly activeDestructionElements: number;
  readonly peripheralRecoverySettled: boolean;
  readonly contactRipplesFinished: boolean;
  readonly opticalFabricationIdle: boolean;
  readonly authoritativeSnapshotSynced: boolean;
  readonly lifecycleStillActive: boolean;
}

export interface TerminalSafetyEvaluation {
  readonly passed: boolean;
  readonly failedConditions: readonly string[];
  readonly checkedAtWallMs: number;
  readonly conditions: Readonly<Record<string, boolean>>;
}

export interface TerminalTimelineMarks {
  readonly T0_authoritativeTerminalCommitMs: number | null;
  readonly T1_inputAndAiLockedMs: number | null;
  readonly T2_finalPlacementFinishedMs: number | null;
  readonly T3_earlyReleaseMs: number | null;
  readonly T4_destructionAndRecoveryDrainedMs: number | null;
  readonly T5_terminalVisualSafeMs: number | null;
  readonly T6_helicalAscensionStartMs: number | null;
  readonly T7_inverseFabricationStartMs: number | null;
  readonly T8_convergentWakePeakMs: number | null;
  readonly T9_inverseFabricationEndMs: number | null;
  readonly T10_helicalFlybyPeakMs: number | null;
  readonly T11_orbitalUnfoldingStartMs: number | null;
  readonly T12_resultTransitionStartMs: number | null;
  readonly T13_resultPanelStaggerStartMs: number | null;
  readonly T14_resultIdleEnteredMs: number | null;
  readonly T15_exitSelectedMs: number | null;
  readonly T16_drawerRetractionCompleteMs: number | null;
}

export interface TerminalUiSnapshot {
  readonly phase: TerminalLifecyclePhase;
  readonly visible: boolean;
  readonly interactive: boolean;
  readonly panelRevealActive: boolean;
  readonly drawerRetracting: boolean;
  readonly exitPending: boolean;
  readonly activeExitAction: TerminalExitAction | null;
  readonly exitErrorMessage: string | null;
  readonly snapshot: FrozenTerminalSnapshot | null;
  readonly reducedMotion: boolean;
}

export interface TerminalExitMutexDiagnostics {
  readonly locked: boolean;
  readonly activeAction: TerminalExitAction | null;
  readonly completedExitCount: number;
  readonly blockedDuplicateClicks: number;
  readonly lastErrorMessage: string | null;
}

export interface TerminalGateDiagnostics {
  readonly phase: TerminalLifecyclePhase;
  readonly activeTerminalKey: string | null;
  readonly consumedTerminalKeys: readonly string[];
  readonly duplicateCommitTriggersBlocked: number;
  readonly cancelledCount: number;
  readonly earlyReleaseBlockedAscension: boolean;
  readonly lastEvaluation: TerminalSafetyEvaluation | null;
  readonly timelineWallMs: TerminalTimelineMarks;
  readonly timelineRelativeMs: TerminalTimelineMarks;
}

const SCORE_PER_CLEARED_LINE = 100;

export function buildTerminalKey(
  gameId: string,
  lifecycleId: string,
  stateVersion: number
): string {
  return `${gameId}:${lifecycleId}:${stateVersion}`;
}

/**
 * Deeply freezes an authoritative terminal snapshot from backend session state
 * BEFORE any visual board clearing, Convergent Wake detachment, or Inverse Fabrication.
 */
export function freezeAuthoritativeTerminalSnapshot(
  session: BackendCreateGameResponse,
  options: {
    readonly hadTerminalClearance: boolean;
    readonly fallbackSteps?: number;
    readonly stepsAuthoritative: boolean;
    readonly nowMs?: number;
  }
): FrozenTerminalSnapshot {
  const boardCopy: (readonly number[])[] = session.state.board.map((row) => Object.freeze([...row]));
  const remainingBoardCells: FrozenBoardCellCoord[] = [];
  for (let r = 0; r < boardCopy.length; r++) {
    const row = boardCopy[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== 0) {
        remainingBoardCells.push(Object.freeze({ row: r, col: c }));
      }
    }
  }

  const availablePiecesCopy: (BackendPieceShape | null)[] = session.state.available_pieces.map((p) =>
    p ? Object.freeze(p.map(([r, c]) => Object.freeze([r, c] as const))) : null
  );
  const remainingCandidateSlots: FrozenCandidateSlotSnapshot[] = [];
  for (let i = 0; i < availablePiecesCopy.length; i++) {
    const shape = availablePiecesCopy[i];
    if (shape && shape.length > 0 && (i === 0 || i === 1 || i === 2)) {
      remainingCandidateSlots.push(Object.freeze({ slotIndex: i, shape }));
    }
  }

  const occupiedCells = countOccupiedBoardCells(boardCopy);
  const successfulSteps = options.stepsAuthoritative
    ? session.successful_steps
    : (options.fallbackSteps ?? session.successful_steps);
  const score = session.state.score;
  const clearedLines = Math.max(0, Math.floor(score / SCORE_PER_CLEARED_LINE));
  const terminalKey = buildTerminalKey(session.game_id, session.lifecycle_id, session.state_version);

  const frozenModel = session.model ? Object.freeze({ ...session.model }) : null;
  const frozenLlm = session.llm ? Object.freeze({ ...session.llm }) : null;

  return Object.freeze({
    terminalKey,
    gameId: session.game_id,
    lifecycleId: session.lifecycle_id,
    mode: session.mode,
    model: frozenModel,
    llm: frozenLlm,
    stateVersion: session.state_version,
    successfulSteps,
    score,
    clearedLines,
    occupiedCells,
    finalOccupancyPct: Math.min(100, Math.max(0, occupiedCells)),
    board: Object.freeze(boardCopy),
    availablePieces: Object.freeze(availablePiecesCopy),
    remainingBoardCells: Object.freeze(remainingBoardCells),
    remainingCandidateSlots: Object.freeze(remainingCandidateSlots),
    gameOver: true as const,
    runState: session.run_state,
    hadTerminalClearance: options.hadTerminalClearance,
    stepsAuthoritative: options.stepsAuthoritative,
    frozenAtWallMs: options.nowMs ?? performance.now(),
  });
}

/**
 * Evaluates all 10 dynamic runtime safety conditions for the independent Terminal Visual Safety Gate.
 * Strictly zero hardcoded fixed durations; depends ONLY on real active engine / animation states.
 */
export function evaluateTerminalVisualSafety(
  input: TerminalSafetyCheckInput,
  nowMs = performance.now()
): TerminalSafetyEvaluation {
  const conditions: Record<string, boolean> = {
    authoritativeTerminalCommitted: input.authoritativeTerminalCommitted && !input.isErrorOrFailedState,
    noMoveOrAiExecuteInFlight: input.noMoveOrAiExecuteInFlight,
    placementOrImpulseComplete: input.placementOrImpulseComplete,
    resonanceClearanceInactive: input.resonanceClearanceInactive,
    materialDestructionDrained: input.materialDestructionDrained && input.activeDestructionElements === 0,
    peripheralRecoverySettled: input.peripheralRecoverySettled,
    contactRipplesFinished: input.contactRipplesFinished,
    opticalFabricationIdle: input.opticalFabricationIdle,
    authoritativeSnapshotSynced: input.authoritativeSnapshotSynced,
    lifecycleStillActive: input.lifecycleStillActive,
  };

  const failedConditions: string[] = [];
  for (const [key, ok] of Object.entries(conditions)) {
    if (!ok) failedConditions.push(key);
  }

  return {
    passed: failedConditions.length === 0,
    failedConditions,
    checkedAtWallMs: nowMs,
    conditions,
  };
}

function createEmptyTimeline(): { -readonly [K in keyof TerminalTimelineMarks]: number | null } {
  return {
    T0_authoritativeTerminalCommitMs: null,
    T1_inputAndAiLockedMs: null,
    T2_finalPlacementFinishedMs: null,
    T3_earlyReleaseMs: null,
    T4_destructionAndRecoveryDrainedMs: null,
    T5_terminalVisualSafeMs: null,
    T6_helicalAscensionStartMs: null,
    T7_inverseFabricationStartMs: null,
    T8_convergentWakePeakMs: null,
    T9_inverseFabricationEndMs: null,
    T10_helicalFlybyPeakMs: null,
    T11_orbitalUnfoldingStartMs: null,
    T12_resultTransitionStartMs: null,
    T13_resultPanelStaggerStartMs: null,
    T14_resultIdleEnteredMs: null,
    T15_exitSelectedMs: null,
    T16_drawerRetractionCompleteMs: null,
  };
}

/**
 * Independent stateful coordinator for the formal 8-state P2.7 Terminal Lifecycle
 * and the dynamic Terminal Visual Safety Gate.
 */
export class TerminalLifecycleController {
  private phase: TerminalLifecyclePhase = 'GAMEPLAY_ACTIVE';
  private activeTerminalKey: string | null = null;
  private boundGeneration = -1;
  private frozenSnapshot: FrozenTerminalSnapshot | null = null;
  private readonly consumedTerminalKeys = new Set<string>();
  private duplicateCommitTriggersBlocked = 0;
  private cancelledCount = 0;
  private earlyReleaseBlockedAscension = false;
  private lastEvaluation: TerminalSafetyEvaluation | null = null;
  private timeline = createEmptyTimeline();

  public getPhase(): TerminalLifecyclePhase {
    return this.phase;
  }

  public getSnapshot(): FrozenTerminalSnapshot | null {
    return this.frozenSnapshot;
  }

  public getActiveTerminalKey(): string | null {
    return this.activeTerminalKey;
  }

  public getBoundGeneration(): number {
    return this.boundGeneration;
  }

  public isTerminalLocked(): boolean {
    return this.phase !== 'GAMEPLAY_ACTIVE';
  }

  public isDraining(): boolean {
    return this.phase === 'TERMINAL_COMMITTED' || this.phase === 'TERMINAL_DRAINING';
  }

  /**
   * Registers an authoritative terminal commit (`game_over === true && run_state !== 'failed'`).
   * Idempotent by `${gameId}:${lifecycleId}:${stateVersion}` so duplicate commits/callbacks
   * NEVER re-enter or double-trigger terminal choreography.
   */
  public commitAuthoritativeTerminal(
    session: BackendCreateGameResponse,
    matchGeneration: number,
    options: {
      readonly hadTerminalClearance: boolean;
      readonly fallbackSteps?: number;
      readonly stepsAuthoritative: boolean;
      readonly nowMs?: number;
    }
  ): { readonly accepted: boolean; readonly snapshot: FrozenTerminalSnapshot | null } {
    if (!session.state.game_over || session.run_state === 'failed') {
      return { accepted: false, snapshot: null };
    }

    const now = options.nowMs ?? performance.now();
    const key = buildTerminalKey(session.game_id, session.lifecycle_id, session.state_version);

    // Block exact duplicate commit or already-consumed terminal key (and never interrupt an active terminal flow)
    if (
      this.consumedTerminalKeys.has(key) ||
      this.activeTerminalKey === key ||
      this.phase !== 'GAMEPLAY_ACTIVE'
    ) {
      this.duplicateCommitTriggersBlocked += 1;
      return { accepted: false, snapshot: this.frozenSnapshot };
    }

    this.activeTerminalKey = key;
    this.boundGeneration = matchGeneration;
    this.consumedTerminalKeys.add(key);
    this.earlyReleaseBlockedAscension = false;
    this.lastEvaluation = null;
    this.timeline = createEmptyTimeline();
    this.timeline.T0_authoritativeTerminalCommitMs = now;
    this.timeline.T1_inputAndAiLockedMs = now;
    this.timeline.T2_finalPlacementFinishedMs = now;

    this.frozenSnapshot = freezeAuthoritativeTerminalSnapshot(session, {
      ...options,
      nowMs: now,
    });

    // Formal transition: GAMEPLAY_ACTIVE -> TERMINAL_COMMITTED -> TERMINAL_DRAINING
    this.phase = 'TERMINAL_COMMITTED';
    this.phase = 'TERMINAL_DRAINING';
    return { accepted: true, snapshot: this.frozenSnapshot };
  }

  /**
   * Hydrates authoritative `successful_steps` and `state_version` (e.g. Human mode `GET /api/games/{id}`
   * resolving OBS-01 local step counter drift) strictly while draining BEFORE visual ascension starts.
   */
  public hydrateAuthoritativeSession(
    session: BackendCreateGameResponse,
    matchGeneration: number
  ): boolean {
    if (
      !this.frozenSnapshot ||
      this.boundGeneration !== matchGeneration ||
      session.game_id !== this.frozenSnapshot.gameId ||
      session.lifecycle_id !== this.frozenSnapshot.lifecycleId ||
      !session.state.game_over
    ) {
      return false;
    }

    const updatedKey = buildTerminalKey(session.game_id, session.lifecycle_id, session.state_version);
    this.consumedTerminalKeys.add(updatedKey);
    this.activeTerminalKey = updatedKey;
    this.frozenSnapshot = freezeAuthoritativeTerminalSnapshot(session, {
      hadTerminalClearance: this.frozenSnapshot.hadTerminalClearance,
      stepsAuthoritative: true,
      nowMs: this.frozenSnapshot.frozenAtWallMs,
    });
    return true;
  }

  /** Records P2.5 Early Release timestamp during draining (explicitly NEVER unlocks ascension!). */
  public markEarlyRelease(nowMs = performance.now()): void {
    if (this.phase === 'TERMINAL_DRAINING' && this.timeline.T3_earlyReleaseMs === null) {
      this.timeline.T3_earlyReleaseMs = nowMs;
      this.earlyReleaseBlockedAscension = true;
    }
  }

  /**
   * Evaluates the independent Terminal Visual Safety Gate on live runtime state.
   * Transitions `TERMINAL_DRAINING -> TERMINAL_VISUAL_SAFE` strictly when ALL 10 checks pass.
   */
  public evaluateDrainingGate(
    input: TerminalSafetyCheckInput,
    nowMs = performance.now()
  ): TerminalSafetyEvaluation {
    const evalResult = evaluateTerminalVisualSafety(input, nowMs);
    this.lastEvaluation = evalResult;

    if (
      this.phase === 'TERMINAL_DRAINING' &&
      input.resonanceClearanceInactive &&
      input.materialDestructionDrained &&
      input.activeDestructionElements === 0 &&
      input.peripheralRecoverySettled &&
      this.timeline.T4_destructionAndRecoveryDrainedMs === null
    ) {
      this.timeline.T4_destructionAndRecoveryDrainedMs = nowMs;
    }

    if (this.phase === 'TERMINAL_DRAINING' && evalResult.passed) {
      if (this.timeline.T4_destructionAndRecoveryDrainedMs === null) {
        this.timeline.T4_destructionAndRecoveryDrainedMs = nowMs;
      }
      this.timeline.T5_terminalVisualSafeMs = nowMs;
      this.phase = 'TERMINAL_VISUAL_SAFE';
    }

    return evalResult;
  }

  public beginAscension(nowMs = performance.now()): boolean {
    if (this.phase !== 'TERMINAL_VISUAL_SAFE' || !this.frozenSnapshot) return false;
    this.phase = 'TERMINAL_ASCENSION';
    this.timeline.T6_helicalAscensionStartMs = nowMs;
    return true;
  }

  public markTimeline(
    key: keyof TerminalTimelineMarks,
    nowMs = performance.now()
  ): void {
    if (this.timeline[key] === null) {
      this.timeline[key] = nowMs;
    }
  }

  public enterResultTransition(nowMs = performance.now()): boolean {
    if (this.phase !== 'TERMINAL_ASCENSION') return false;
    this.phase = 'RESULT_TRANSITION';
    this.markTimeline('T12_resultTransitionStartMs', nowMs);
    return true;
  }

  public enterResultIdle(nowMs = performance.now()): boolean {
    if (this.phase !== 'RESULT_TRANSITION') return false;
    this.phase = 'RESULT_IDLE';
    this.markTimeline('T14_resultIdleEnteredMs', nowMs);
    return true;
  }

  public beginExitTransition(nowMs = performance.now()): boolean {
    if (this.phase !== 'RESULT_IDLE') return false;
    this.phase = 'RESULT_EXIT_TRANSITION';
    this.timeline.T15_exitSelectedMs = nowMs;
    return true;
  }

  /** Restores `RESULT_IDLE` cleanly if an async exit precondition (e.g. Play Again create) fails. */
  public revertExitToResultIdle(): void {
    if (this.phase === 'RESULT_EXIT_TRANSITION') {
      this.phase = 'RESULT_IDLE';
      this.timeline.T15_exitSelectedMs = null;
      this.timeline.T16_drawerRetractionCompleteMs = null;
    }
  }

  /** Completes exit handoff back to main UI / new match and clears active terminal session. */
  public finishExitToGameplayActive(): void {
    this.phase = 'GAMEPLAY_ACTIVE';
    this.activeTerminalKey = null;
    this.boundGeneration = -1;
    this.frozenSnapshot = null;
  }

  /**
   * Cancels any draining / active terminal lifecycle cleanly (Restart / Exit / dispose).
   * Guarantees stale lifecycle cannot later fire `TERMINAL_ASCENSION`.
   */
  public cancelAndReset(): void {
    if (this.phase !== 'GAMEPLAY_ACTIVE') {
      this.cancelledCount += 1;
    }
    this.phase = 'GAMEPLAY_ACTIVE';
    this.activeTerminalKey = null;
    this.boundGeneration = -1;
    this.frozenSnapshot = null;
    this.lastEvaluation = null;
    this.earlyReleaseBlockedAscension = false;
  }

  public getDiagnostics(): TerminalGateDiagnostics {
    const t0 = this.timeline.T0_authoritativeTerminalCommitMs;
    const rel = createEmptyTimeline();
    const wall = createEmptyTimeline();
    const keys = Object.keys(this.timeline) as (keyof TerminalTimelineMarks)[];
    for (const k of keys) {
      const v = this.timeline[k];
      wall[k] = v === null ? null : Math.round(v * 10) / 10;
      rel[k] = v === null || t0 === null ? null : Math.round((v - t0) * 10) / 10;
    }

    return {
      phase: this.phase,
      activeTerminalKey: this.activeTerminalKey,
      consumedTerminalKeys: Array.from(this.consumedTerminalKeys),
      duplicateCommitTriggersBlocked: this.duplicateCommitTriggersBlocked,
      cancelledCount: this.cancelledCount,
      earlyReleaseBlockedAscension: this.earlyReleaseBlockedAscension,
      lastEvaluation: this.lastEvaluation,
      timelineWallMs: wall,
      timelineRelativeMs: rel,
    };
  }
}

/**
 * Unified three-exit mutual exclusion lock (`01 PLAY AGAIN`, `02 CHANGE MODE`, `03 RETURN TO ORIGIN`).
 * Prevents rapid repeat clicks, cross-exit race conditions, duplicate DELETE/POST requests,
 * and cleanly releases with error reporting if backend creation fails.
 */
export class TerminalExitMutex {
  private locked = false;
  private activeAction: TerminalExitAction | null = null;
  private completedExitCount = 0;
  private blockedDuplicateClicks = 0;
  private lastErrorMessage: string | null = null;

  public tryAcquire(action: TerminalExitAction): boolean {
    if (this.locked) {
      this.blockedDuplicateClicks += 1;
      return false;
    }
    this.locked = true;
    this.activeAction = action;
    this.lastErrorMessage = null;
    return true;
  }

  public releaseWithError(message: string): void {
    this.locked = false;
    this.activeAction = null;
    this.lastErrorMessage = message;
  }

  public completeAndRelease(): void {
    if (this.locked) {
      this.completedExitCount += 1;
    }
    this.locked = false;
    this.activeAction = null;
    this.lastErrorMessage = null;
  }

  public reset(): void {
    this.locked = false;
    this.activeAction = null;
    this.lastErrorMessage = null;
  }

  public isLocked(): boolean {
    return this.locked;
  }

  public getActiveAction(): TerminalExitAction | null {
    return this.activeAction;
  }

  public getLastErrorMessage(): string | null {
    return this.lastErrorMessage;
  }

  public getDiagnostics(): TerminalExitMutexDiagnostics {
    return {
      locked: this.locked,
      activeAction: this.activeAction,
      completedExitCount: this.completedExitCount,
      blockedDuplicateClicks: this.blockedDuplicateClicks,
      lastErrorMessage: this.lastErrorMessage,
    };
  }
}
