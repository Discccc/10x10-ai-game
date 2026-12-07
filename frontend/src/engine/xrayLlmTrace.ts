import {
  parseTraceToolTarget, readRealLlmTrace,
  type BackendMove, type DecisionStatus, type GameApiFailure,
  type LlmTraceIdentity, type LlmTracePage, type TraceAttempt, type TraceEvent,
} from './gameApiClient';
import type { XRayObservationContext } from './xrayView';

const PAGE_LIMIT = 32;
const MAX_EVENTS = 64;
const MAX_BYTES = 128 * 1024;
const encoder = new TextEncoder();
const TERMINAL = new Set<DecisionStatus>(['consumed', 'failed', 'timed_out', 'cancelled', 'stale']);

type TraceNotice = 'cursor_expired' | 'invalid_cursor' | 'schema_error' | 'conflict' |
  'network' | 'retired' | 'unknown_decision' | 'unavailable' | 'session_closed';

export interface LlmTraceRecord {
  readonly identity: LlmTraceIdentity;
  readonly events: readonly TraceEvent[];
  readonly cursor: number | undefined;
  readonly earliest: number | null;
  readonly status: DecisionStatus | null;
  readonly degraded: boolean;
  readonly gap: boolean;
  readonly notice: TraceNotice | null;
  readonly initial: boolean;
  readonly newEventSeq: number | null;
  readonly newRetrySeq: number | null;
}

export interface LlmTraceSnapshot {
  readonly current: LlmTraceRecord | null;
  readonly lastCommitted: LlmTraceRecord | null;
  readonly notice: TraceNotice | null;
}

export const EMPTY_LLM_TRACE: LlmTraceSnapshot = { current: null, lastCommitted: null, notice: null };

interface TraceRead {
  record: LlmTraceRecord;
  requested: AbortController | null;
  timer: ReturnType<typeof setTimeout> | null;
  stopped: boolean;
  recoveryUsed: Set<string>;
  failures: number;
  expectedStatus: DecisionStatus | null;
}

function keyOf(ids: LlmTraceIdentity) {
  return JSON.stringify([ids.game_id, ids.lifecycle_id, ids.decision_id]);
}

function clearRead(read: TraceRead) {
  if (read.timer !== null) clearTimeout(read.timer);
  read.timer = null;
  read.requested?.abort();
  read.requested = null;
}

function sameMembership(record: LlmTraceRecord | null, obs: XRayObservationContext) {
  if (!record || obs.mode !== 'llm') return false;
  return record.identity.game_id === obs.gameId && record.identity.lifecycle_id === obs.lifecycleId;
}

export function traceForObservation(
  snapshot: LlmTraceSnapshot, obs: XRayObservationContext,
): LlmTraceSnapshot {
  const current = snapshot.current;
  const history = snapshot.lastCommitted;
  return {
    current: sameMembership(current, obs) && current?.identity.decision_id === obs.decisionId &&
      current.identity.state_version === obs.decisionStateVersion ? current : null,
    lastCommitted: sameMembership(history, obs) && history?.identity.decision_id === obs.lastCommitDecisionId &&
      history.identity.state_version === obs.lastCommitFromVersion ? history : null,
    notice: snapshot.notice,
  };
}

/** Only reads the two identities published by the existing session/decision stream. */
export class LlmTraceObserver {
  private readonly reads = new Map<string, TraceRead>();
  private scope: string | null = null;
  private invalidScope: string | null = null;
  private currentKey: string | null = null;
  private committedKey: string | null = null;
  private paused = false;
  private reading = false;
  private notice: TraceNotice | null = null;
  private lastEmitted: LlmTraceSnapshot | null = null;
  private readonly publish: (snapshot: LlmTraceSnapshot) => void;
  private readonly fetchPage: typeof readRealLlmTrace;

  constructor(publish: (snapshot: LlmTraceSnapshot) => void, fetchPage = readRealLlmTrace) {
    this.publish = publish;
    this.fetchPage = fetchPage;
  }

  sync(visible: boolean, obs: XRayObservationContext, reading = true) {
    if (!visible || obs.mode !== 'llm' || !obs.gameId || !obs.lifecycleId) {
      this.dispose();
      this.emit();
      return;
    }
    const scope = JSON.stringify([obs.gameId, obs.lifecycleId]);
    if (scope !== this.scope) {
      this.dispose();
      this.scope = scope;
    }
    if (scope === this.invalidScope) return;
    const controlsChanged = this.paused !== (obs.runState === 'paused');
    this.paused = obs.runState === 'paused';
    this.reading = reading;

    const ids = { game_id: obs.gameId, lifecycle_id: obs.lifecycleId };
    const targets = new Map<string, { identity: LlmTraceIdentity; status: DecisionStatus | null }>();
    const add = (id: string | null, version: number | null, status: DecisionStatus | null) => {
      if (id === null || version === null || status === 'stale') return null;
      const identity = { ...ids, decision_id: id, state_version: version };
      const key = keyOf(identity);
      targets.set(key, { identity, status });
      return key;
    };
    this.currentKey = add(obs.decisionId, obs.decisionStateVersion, obs.decisionStatus);
    this.committedKey = add(obs.lastCommitDecisionId, obs.lastCommitFromVersion, 'consumed');
    for (const [key, read] of this.reads) {
      if (targets.get(key)?.identity.state_version !== read.record.identity.state_version) {
        clearRead(read);
        this.reads.delete(key);
      }
    }
    for (const [key, { identity, status }] of targets) {
      let read = this.reads.get(key);
      if (!read) {
        read = { record: { identity, events: [], cursor: undefined, earliest: null, status: null,
          degraded: false, gap: false, notice: null, initial: true, newEventSeq: null, newRetrySeq: null },
          requested: null, timer: null, stopped: false, recoveryUsed: new Set(), failures: 0, expectedStatus: status };
        this.reads.set(key, read);
        this.schedule(key, read, 0);
      } else if (!this.reading) {
        clearRead(read);
      } else if (!read.stopped && (controlsChanged || read.expectedStatus !== status ||
          (read.timer === null && !read.requested))) {
        if (read.timer !== null) clearTimeout(read.timer);
        read.timer = null;
        this.schedule(key, read, 0);
      }
      read.expectedStatus = status;
    }
    this.emit();
  }

  dispose() {
    for (const read of this.reads.values()) clearRead(read);
    this.reads.clear();
    this.scope = this.invalidScope = this.currentKey = this.committedKey = null;
    this.notice = null;
    this.reading = false;
  }

  private emit() {
    const next: LlmTraceSnapshot = {
      current: this.currentKey ? this.reads.get(this.currentKey)?.record ?? null : null,
      lastCommitted: this.committedKey ? this.reads.get(this.committedKey)?.record ?? null : null,
      notice: this.notice,
    };
    if (
      this.lastEmitted &&
      this.lastEmitted.current === next.current &&
      this.lastEmitted.lastCommitted === next.lastCommitted &&
      this.lastEmitted.notice === next.notice
    ) {
      return;
    }
    this.lastEmitted = next;
    this.publish(next);
  }

  private schedule(key: string, read: TraceRead, delay: number) {
    if (!this.reading || read.stopped || read.requested || read.timer !== null) return;
    read.timer = setTimeout(() => {
      read.timer = null;
      void this.load(key, read);
    }, delay);
  }

  private async load(key: string, read: TraceRead) {
    if (!this.reading || this.reads.get(key) !== read || read.requested) return;
    const abort = new AbortController();
    read.requested = abort;
    const cursor = read.record.cursor;
    const response = await this.fetchPage(read.record.identity, cursor, PAGE_LIMIT, abort.signal);
    if (abort.signal.aborted || read.requested !== abort || this.reads.get(key) !== read || !this.reading) return;
    read.requested = null;
    if (!response.ok) {
      this.handleFailure(key, read, response);
      this.emit();
      return;
    }

    const page = response.value;
    if (!this.merge(read, page)) {
      this.stop(read, 'conflict');
    } else if (page.decision_status === 'stale') {
      this.stop(read, 'retired');
    } else if (page.has_more) {
      this.schedule(key, read, 0);
    } else if (TERMINAL.has(page.decision_status)) {
      read.stopped = true;
    } else {
      const ready = page.decision_status === 'ready';
      const interval = ready ? (this.paused ? 1400 : 350) : 300;
      this.schedule(key, read, interval);
    }
    this.emit();
  }

  private merge(read: TraceRead, page: LlmTracePage) {
    const record = read.record;
    const merged = new Map(record.events.map(event => [event.seq, event]));
    let latest: number | null = null;
    let retry: number | null = null;
    for (const event of page.events) {
      const previous = merged.get(event.seq);
      if (previous && JSON.stringify(previous) !== JSON.stringify(event)) return false;
      if (!previous) {
        merged.set(event.seq, event);
        latest = event.seq;
        if (event.type === 'retry_started') retry = event.seq;
      }
    }
    const events: TraceEvent[] = [];
    let bytes = 0;
    for (const event of [...merged.values()].sort((left, right) => right.seq - left.seq)) {
      bytes += encoder.encode(JSON.stringify(event)).length;
      if (bytes > MAX_BYTES || events.length === MAX_EVENTS) break;
      events.push(event);
    }
    events.reverse();
    const gap = events.some((event, index) => event.seq !== (events[index - 1]?.seq ?? 0) + 1);
    read.record = {
      ...record, events, cursor: page.next_after_seq, earliest: page.earliest_seq,
      status: page.decision_status, initial: false, gap,
      degraded: record.degraded || page.trace_state === 'degraded',
      notice: record.notice === 'network' ? null : record.notice,
      newEventSeq: latest ?? record.newEventSeq, newRetrySeq: retry ?? record.newRetrySeq,
    };
    read.failures = 0;
    return true;
  }

  private stop(read: TraceRead, notice: TraceNotice) {
    read.stopped = true;
    read.record = { ...read.record, notice, initial: false, newEventSeq: null, newRetrySeq: null };
  }

  private handleFailure(key: string, read: TraceRead, error: GameApiFailure) {
    const code = error.backendCode;
    if (code === 'stale_lifecycle' || code === 'game_not_found' || code === 'session_closed') {
      const closed = this.scope;
      this.dispose();
      this.scope = this.invalidScope = closed;
      this.notice = 'session_closed';
      return;
    }
    if ((error.httpStatus === 410 && code === 'trace_cursor_expired') ||
        (error.httpStatus === 409 && code === 'invalid_trace_cursor')) {
      const notice = code === 'trace_cursor_expired' ? 'cursor_expired' : 'invalid_cursor';
      if (!read.recoveryUsed.has(code)) {
        read.recoveryUsed.add(code);
        read.record = { ...read.record, cursor: undefined, notice };
        this.schedule(key, read, 0);
      } else {
        this.stop(read, notice);
      }
      return;
    }
    if (code === 'trace_retired' || code === 'unknown_decision') {
      this.stop(read, code === 'trace_retired' ? 'retired' : code);
    } else if (error.code === 'SCHEMA_MISMATCH') {
      this.stop(read, 'schema_error');
    } else if (error.code === 'NETWORK_UNREACHABLE' || error.code === 'TIMEOUT' ||
        error.httpStatus === 429 || (error.httpStatus !== undefined && error.httpStatus >= 500)) {
      read.record = { ...read.record, notice: 'network' };
      this.schedule(key, read, Math.min(800 * (2 ** Math.min(read.failures++, 2)), 3200));
    } else {
      this.stop(read, 'unavailable');
    }
  }
}

type GhostKind = 'tool' | 'validated' | 'ready' | 'rejected' | 'committed';
export interface TraceGhost {
  readonly seq: number;
  readonly kind: GhostKind;
  readonly cells: ReadonlyArray<readonly [number, number]>;
}

export function traceObservation(events: readonly TraceEvent[], attempt?: TraceAttempt | null) {
  const observations = events.filter(event => event.type === 'observation');
  if (attempt == null) return observations.at(-1) ?? null;
  return observations.filter(event => event.attempt_index === attempt).at(-1) ?? null;
}

export function traceToolAction(event: TraceEvent): BackendMove | null {
  if (event.type === 'tool_call') {
    const preview = event.payload.arguments_preview;
    return event.payload.representation === 'safe' && preview !== null ? parseTraceToolTarget(preview) : null;
  }
  if (event.type === 'validation' || event.type === 'decision_ready' || event.type === 'execution_started') {
    return event.payload.action;
  }
  if (event.type === 'state_updated') return event.payload.receipt.action;
  return null;
}

export function traceCommitConfirmed(event: TraceEvent, obs: XRayObservationContext) {
  if (event.type !== 'state_updated') return false;
  const { receipt } = event.payload;
  const actual = obs.lastCommitAction;
  return receipt.game_id === obs.gameId && receipt.lifecycle_id === obs.lifecycleId &&
    receipt.decision_id === obs.lastCommitDecisionId && receipt.from_version === obs.lastCommitFromVersion &&
    receipt.state_version === obs.lastCommitStateVersion && receipt.state_version === obs.stateVersion &&
    receipt.successful_steps === obs.successfulSteps && actual !== null && actual !== undefined &&
    receipt.action.piece_index === actual.piece_index && receipt.action.anchor_row === actual.anchor_row &&
    receipt.action.anchor_col === actual.anchor_col;
}

function ghostFrom(
  events: readonly TraceEvent[], event: TraceEvent, action: BackendMove | null, kind: GhostKind,
): TraceGhost | null {
  if (!action) return null;
  const observation = traceObservation(events, event.attempt_index);
  const shape = observation?.payload.state.available_pieces[action.piece_index];
  if (!shape) return null;
  return { seq: event.seq, kind, cells: shape.map(([row, col]) =>
    [row + action.anchor_row, col + action.anchor_col] as const) };
}

export function deriveLlmGhosts(
  events: readonly TraceEvent[], obs: XRayObservationContext, selected: TraceEvent | null,
): readonly TraceGhost[] {
  if (obs.gameOver || obs.decisionStatus === 'stale') return [];
  const failed = new Map<number, TraceGhost>();
  let target: TraceGhost | null = null;
  let latestTool: BackendMove | null = null;
  let executing = false;
  for (const event of events) {
    const action = traceToolAction(event);
    switch (event.type) {
      case 'observation':
      case 'retry_started':
        target = null;
        latestTool = null;
        break;
      case 'tool_call':
        latestTool = action;
        target = ghostFrom(events, event, action, 'tool');
        break;
      case 'validation':
        if (event.payload.outcome === 'rejected') {
          const rejection = ghostFrom(events, event, action ?? latestTool, 'rejected');
          if (rejection && event.attempt_index !== null) failed.set(event.attempt_index, rejection);
          target = null;
          latestTool = null;
        } else if (event.payload.stage === 'game_rules') {
          target = ghostFrom(events, event, action, 'validated');
        }
        break;
      case 'decision_ready':
        target = ghostFrom(events, event, action, 'ready');
        break;
      case 'execution_started':
      case 'state_updated':
      case 'execution_failed':
        executing = true;
        target = null;
        failed.clear();
        break;
      case 'decision_terminated':
      case 'model_request_failed':
        target = null;
        break;
    }
  }
  if (executing || obs.decisionStatus === 'consumed') return [];
  if (selected) {
    const action = traceToolAction(selected);
    const result = events.find(event => event.attempt_index === selected.attempt_index &&
      event.seq >= selected.seq && event.type === 'validation' && event.payload.outcome === 'rejected');
    const kind = result && selected.type === 'tool_call' ? 'rejected' :
      selected.type === 'decision_ready' ? 'ready' :
        selected.type === 'validation' && selected.payload.outcome === 'rejected' ? 'rejected' :
          selected.type === 'validation' && selected.payload.stage === 'game_rules' &&
          selected.payload.outcome === 'accepted' ? 'validated' : 'tool';
    const chosen = ghostFrom(events, selected, action, kind);
    return chosen ? [chosen] : [];
  }
  if (obs.decisionStatus && TERMINAL.has(obs.decisionStatus)) target = null;
  return target ? [...failed.values(), target] : [...failed.values()];
}

export function confirmedCommitGhost(events: readonly TraceEvent[], obs: XRayObservationContext) {
  if (obs.gameOver) return null;
  const event = events.filter(item => traceCommitConfirmed(item, obs)).at(-1);
  return event ? ghostFrom(events, event, traceToolAction(event), 'committed') : null;
}
