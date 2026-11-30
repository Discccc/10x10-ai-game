import {
  controlAiGame,
  executeAiDecision,
  getRealGameSession,
  readAiDecision,
  requestAiDecision,
  requestAiPermit,
  type BackendCommit,
  type BackendCreateGameResponse,
  type BackendDecision,
  type GameApiFailure,
} from './gameApiClient';

export const AI_OBSERVATION_MS = 150;
const POLL_MS = 120;
const RECOVERY_DELAYS = [0, 250, 700] as const;

export interface AiControlState {
  readonly runState: BackendCreateGameResponse['run_state'];
  readonly changingControl: boolean;
  readonly singleStep: boolean;
  readonly checking: boolean;
  readonly error: string | null;
  readonly canRecover: boolean;
  readonly decision: BackendDecision | null;
}

interface Hooks {
  readonly mayExecute: (decision: BackendDecision) => boolean;
  readonly onChange: (session: BackendCreateGameResponse, controls: AiControlState) => void;
  readonly onCommit: (receipt: BackendCommit, previous: BackendCreateGameResponse) => void;
}

interface Execution {
  readonly decisionId: string;
  readonly version: number;
  readonly revision: number;
}

export interface AiTiming {
  readonly version: number;
  readonly pendingAt: number;
  readonly visualReadyAt: number;
  readonly executeAt: number;
}

function isComputing(decision: BackendDecision | null): decision is BackendDecision & {
  status: 'queued' | 'computing';
} {
  return decision?.status === 'queued' || decision?.status === 'computing';
}

function describe(error: GameApiFailure): string {
  if (error.backendCode === 'model_binding_invalid') {
    return '对局模型绑定已失效，请新建对局';
  }
  return error.backendCode ? `${error.message} · ${error.backendCode}` : error.message;
}

/** One instance per backend lifecycle. Only authority can advance the session version. */
export class AiOrchestrator {
  private readonly abort = new AbortController();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;
  private changingControl = false;
  private checking = false;
  private visualFailure = false;
  private singleStep = false;
  private singleStepVisualVersion: number | null = null;
  private retryOf: string | undefined;
  private execution: Execution | null = null;
  private visualVersion = -1;
  private observeUntil = 0;
  private error: string | null = null;
  private retryCount = 0;
  private pendingAt = 0;
  private latestTiming: AiTiming | null = null;

  constructor(private game: BackendCreateGameResponse, private readonly hooks: Hooks) {}

  private get signal() { return this.abort.signal; }

  private get terminal() {
    return this.game.state.game_over || this.game.run_state === 'finished' || this.game.run_state === 'failed';
  }

  public snapshot(): AiControlState {
    return {
      runState: this.game.run_state, changingControl: this.changingControl,
      singleStep: this.singleStep || this.singleStepVisualVersion !== null,
      checking: this.checking, error: this.error, canRecover: !!this.error && !this.visualFailure,
      decision: this.game.decision,
    };
  }

  public getTiming(): AiTiming | null { return this.latestTiming; }

  private notify(): void {
    if (!this.signal.aborted) this.hooks.onChange(this.game, this.snapshot());
  }

  public dispose(): void {
    this.abort.abort();
    clearTimeout(this.timer);
  }

  public wake(delay = 0): void {
    if (this.signal.aborted || this.terminal || this.busy || this.changingControl ||
        this.checking || this.error || this.execution) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delay);
  }

  public markVisualReady(version: number): void {
    if (this.signal.aborted || version !== this.game.state_version || version <= this.visualVersion) return;
    this.visualVersion = version;
    this.observeUntil = performance.now() + AI_OBSERVATION_MS;
    if (this.singleStepVisualVersion === version) {
      this.singleStepVisualVersion = null;
      this.notify();
    }
    this.wake();
  }

  public stopOnVisualError(): void {
    this.visualFailure = true;
    this.error = '落子演出与权威状态需要重新核对，请重开对局。';
    this.notify();
  }

  public stepOnce(): void {
    if (this.signal.aborted || this.terminal || this.game.run_state !== 'paused' ||
        this.singleStep || this.singleStepVisualVersion !== null ||
        this.changingControl || this.checking || this.execution || this.error) return;
    this.singleStep = true;
    this.retryOf = this.game.decision?.failure ? this.game.decision.decision_id : undefined;
    this.notify();
    this.wake();
  }

  public async togglePause(): Promise<void> {
    if (this.signal.aborted || this.terminal || this.changingControl || this.checking || this.error) return;
    const command = this.game.run_state === 'paused' ? 'resume' : 'pause';
    this.changingControl = true;
    this.singleStep = false;
    this.retryOf = command === 'resume' && this.game.decision?.failure ?
      this.game.decision.decision_id : undefined;
    this.notify();
    try {
      const result = await controlAiGame(this.game, command, this.signal);
      if (this.signal.aborted) return;
      if (result.ok) {
        this.mergeSnapshot(result.value);
      } else {
        const synced = await this.readAuthority();
        if (this.signal.aborted || this.terminal) return;
        const expected = command === 'pause' ? 'paused' : 'active';
        if (!synced || this.game.run_state !== expected) this.error = describe(result);
      }
    } finally {
      this.changingControl = false;
      this.notify();
      this.wake();
    }
  }

  /** User-initiated check. A pause is an authority fence for a possibly delayed execute. */
  public async recover(): Promise<void> {
    if (this.signal.aborted || this.busy || this.changingControl || this.checking ||
        !this.error || this.visualFailure) return;
    this.checking = true;
    this.notify();
    try {
      if (!await this.readAuthority() || this.signal.aborted) return;
      if (this.terminal) return;
      const unresolved = this.execution;
      const startingRevision = this.game.control_revision;
      const paused = await controlAiGame(this.game, 'pause', this.signal);
      if (this.signal.aborted || !paused.ok || !this.mergeSnapshot(paused.value)) return;
      if (unresolved && this.execution &&
          !(this.game.state_version === unresolved.version &&
            this.game.control_revision > unresolved.revision &&
            this.game.control_revision >= startingRevision)) return;
      this.execution = null;
      this.singleStep = false;
      this.error = null;
      this.retryCount = 0;
    } finally {
      this.checking = false;
      this.notify();
      this.wake();
    }
  }

  private applyCommit(receipt: BackendCommit, authority?: BackendCreateGameResponse): boolean {
    if (receipt.state_version <= this.game.state_version) return true;
    const execution = this.execution;
    const decision = this.game.decision;
    const expected = decision?.selected_action;
    if (!execution || receipt.from_version !== this.game.state_version ||
        receipt.from_version !== execution.version || receipt.decision_id !== execution.decisionId ||
        receipt.successful_steps !== this.game.successful_steps + 1 ||
        !expected || expected.piece_index !== receipt.action.piece_index ||
        expected.anchor_row !== receipt.action.anchor_row || expected.anchor_col !== receipt.action.anchor_col) {
      this.error = '权威回执无法与当前落子关联，请重开对局。';
      this.visualFailure = true;
      return false;
    }
    const previous = this.game;
    const keepControl = previous.control_revision > receipt.control_revision;
    this.game = {
      ...previous, state: receipt.result.state, state_version: receipt.state_version,
      successful_steps: receipt.successful_steps, last_commit: receipt,
      decision: { ...decision, status: 'consumed' },
      status: receipt.result.state.game_over ? 'finished' : 'running',
      run_state: receipt.result.state.game_over ? 'finished' : keepControl ? previous.run_state : receipt.run_state,
      control_revision: Math.max(previous.control_revision, receipt.control_revision),
    };
    if (authority && authority.control_revision >= this.game.control_revision) this.game = authority;
    this.execution = null;
    if (this.singleStep) this.singleStepVisualVersion = receipt.state_version;
    this.singleStep = false;
    this.retryOf = undefined;
    this.hooks.onCommit(receipt, previous);
    this.notify();
    return true;
  }

  private mergeSnapshot(incoming: BackendCreateGameResponse): boolean {
    if (this.signal.aborted || incoming.lifecycle_id !== this.game.lifecycle_id) return false;
    if (incoming.state_version < this.game.state_version) return true;
    if (incoming.state_version > this.game.state_version) {
      if (incoming.last_commit?.state_version === incoming.state_version) {
        return this.applyCommit(incoming.last_commit, incoming);
      }
      this.error = '权威棋盘已前进，缺少对应落子回执，请重开对局。';
      this.visualFailure = true;
      return false;
    }
    if (incoming.control_revision >= this.game.control_revision) {
      const current = this.game.decision;
      const received = incoming.decision;
      const wouldRegress = current && received?.decision_id === current.decision_id &&
        (current.status === 'ready' && isComputing(received) ||
          current.status === 'computing' && received.status === 'queued');
      this.game = wouldRegress ? { ...incoming, decision: current } : incoming;
      if (received?.status === 'ready' &&
          (current?.decision_id !== received.decision_id || current.status !== 'ready')) {
        this.pendingAt = performance.now();
      }
    }
    this.notify();
    return true;
  }

  private async readAuthority(): Promise<boolean> {
    const result = await getRealGameSession(this.game.game_id, this.game.mode, { signal: this.signal });
    return result.ok && this.mergeSnapshot(result.session);
  }

  private canExecute(intent: 'auto' | 'single_step', decision: BackendDecision): boolean {
    return !this.signal.aborted && !this.terminal && !this.execution && !this.error &&
      !this.changingControl && !this.checking && decision.status === 'ready' &&
      this.game.decision?.decision_id === decision.decision_id &&
      decision.state_version === this.game.state_version && this.visualVersion === this.game.state_version &&
      performance.now() >= this.observeUntil && this.hooks.mayExecute(decision) &&
      (intent === 'auto' ? this.game.run_state === 'active' : this.game.run_state === 'paused' && this.singleStep);
  }

  private async tick(): Promise<void> {
    if (this.signal.aborted || this.busy || this.terminal || this.error || this.execution ||
        this.changingControl || this.checking) return;
    this.busy = true;
    let delay = POLL_MS;
    try {
      const game = this.game;
      const decision = game.decision;
      const intent = game.run_state === 'active' ? 'auto' : game.run_state === 'paused' && this.singleStep ?
        'single_step' : null;
      if (isComputing(decision)) {
        await this.acceptDecision(await readAiDecision(game, decision.decision_id, this.signal), game.state_version);
      } else if (intent && (decision?.status !== 'ready' || decision.state_version !== game.state_version)) {
        await this.acceptDecision(
          await requestAiDecision(game, intent, this.signal, this.retryOf), game.state_version,
        );
      } else if (intent && decision && this.canExecute(intent, decision)) {
        let permit: string | undefined;
        if (intent === 'single_step') {
          const result = await requestAiPermit(game, decision.decision_id, this.signal);
          if (this.signal.aborted) return;
          if (!result.ok) {
            this.singleStep = false;
            if (!await this.readAuthority()) this.error = describe(result);
            return;
          }
          if (this.game.control_revision !== game.control_revision || !this.canExecute(intent, decision)) return;
          permit = result.value;
        }
        await this.execute(game, decision, intent, permit);
        delay = 0; // The next decision may begin while the board plays the committed move.
      } else if (!intent || this.visualVersion !== game.state_version ||
                 (this.observeUntil <= performance.now() && decision && !this.hooks.mayExecute(decision))) {
        delay = -1; // Visibility and real visual readiness provide the next wakeup.
      } else {
        delay = Math.max(0, this.observeUntil - performance.now());
      }
    } finally {
      this.busy = false;
      if (delay >= 0) this.wake(delay);
    }
  }

  private async acceptDecision(
    result: Awaited<ReturnType<typeof requestAiDecision>>, version: number,
  ): Promise<void> {
    if (this.signal.aborted || version !== this.game.state_version) return;
    if (!result.ok) {
      this.retryCount += 1;
      if (result.retryable && this.retryCount <= 3) return;
      const synced = await this.readAuthority();
      if (this.signal.aborted) return;
      if (synced && this.game.run_state === 'failed' && !this.game.decision?.failure) {
        this.error = describe(result);
        this.singleStep = false;
        this.notify();
        return;
      }
      if (synced && (this.terminal || this.changingControl ||
          this.game.run_state === 'paused' && !this.singleStep && !isComputing(this.game.decision) ||
          this.retryCount <= 3 && (isComputing(this.game.decision) || this.game.decision?.status === 'ready'))) return;
      this.error = describe(result);
      this.singleStep = false;
    } else if (result.value.state_version === version) {
      this.retryCount = 0;
      this.retryOf = undefined;
      this.game = { ...this.game, decision: result.value };
      if (result.value.status === 'ready') this.pendingAt = performance.now();
      if (result.value.failure) {
        this.singleStep = false;
        if (!await this.readAuthority()) this.error = '决策失败，无法同步当前控制状态。';
      }
    }
    this.notify();
  }

  private async execute(
    game: BackendCreateGameResponse, decision: BackendDecision, intent: 'auto' | 'single_step', permit?: string,
  ): Promise<void> {
    this.latestTiming = {
      version: game.state_version, pendingAt: this.pendingAt,
      visualReadyAt: this.observeUntil - AI_OBSERVATION_MS, executeAt: performance.now(),
    };
    this.execution = { decisionId: decision.decision_id, version: game.state_version, revision: game.control_revision };
    const result = await executeAiDecision(game, decision.decision_id, this.visualVersion, intent, permit, this.signal);
    if (this.signal.aborted || !this.execution) return;
    if (result.ok) {
      this.applyCommit(result.value);
      return;
    }
    const knownRejection = result.code === 'HTTP_ERROR' && (result.httpStatus ?? 500) < 500;
    this.checking = true;
    this.notify();
    try {
      for (const wait of knownRejection ? [0] : RECOVERY_DELAYS) {
        if (wait > 0) await this.waitForRecovery(wait);
        if (this.signal.aborted || !this.execution) return;
        const synced = await this.readAuthority();
        if (this.signal.aborted || !this.execution) return;
        if (synced && this.game.state_version === game.state_version &&
            (knownRejection || this.game.control_revision > game.control_revision)) {
          this.execution = null;
          this.singleStep = false;
          if ((!this.terminal || this.game.run_state === 'failed') && !this.game.decision?.failure &&
              !['paused', 'stale_control', 'not_paused', 'invalid_step_permit'].includes(result.backendCode ?? '')) {
            this.error = describe(result);
          }
          return;
        }
      }
      this.error ??= '提交结果待核对。请检查对局状态。';
    } finally {
      this.checking = false;
      this.notify();
    }
  }

  private waitForRecovery(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.signal.addEventListener('abort', finish, { once: true });
    });
  }
}
