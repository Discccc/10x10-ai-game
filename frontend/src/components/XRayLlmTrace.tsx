import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { countOccupiedBoardCells, type TraceAttempt, type TraceEvent } from '../engine/gameApiClient';
import { formatProviderDisplayName, formatReasoningOptionLabel } from '../engine/llmStudio';
import { LLM_TRACE_LABELS as L, LLM_TRACE_NOTICES, LLM_VALIDATION_LABELS, XRAY_BILINGUAL } from '../engine/xrayBilingual';
import {
  confirmedCommitGhost, deriveLlmGhosts, EMPTY_LLM_TRACE, LlmTraceObserver,
  traceCommitConfirmed, traceForObservation, traceObservation, traceToolAction,
  type LlmTraceRecord, type TraceGhost,
} from '../engine/xrayLlmTrace';
import { deriveValidationStages } from '../engine/llmValidationStatus';
import type { XRayUiSnapshot } from '../engine/xrayView';

const EMPTY_EVENTS: readonly TraceEvent[] = [];
const NO_VALUE = L.unavailableValue;

const attemptLabel = (attempt: number) => `ATTEMPT 0${attempt} · 第${attempt}次应用层尝试`;
const version = (value: number | null | undefined) => value == null ? NO_VALUE : `v${value}`;
const ms = (value: number | null) => value === null ? NO_VALUE : `${value.toFixed(1)} ms`;
const count = (value: number | null | undefined) => value ?? NO_VALUE;

type Source = 'current' | 'lastCommitted';

export function useLlmXRay(snapshot: XRayUiSnapshot) {
  const { observation: obs, viewState, active } = snapshot;
  const [traces, setTraces] = useState(EMPTY_LLM_TRACE);
  const [selection, setSelection] = useState<{ scope: string; source: Source; seq: number | null } | null>(null);
  const controller = useRef<LlmTraceObserver | null>(null);
  const [finishedCommitPulse, setFinishedCommitPulse] = useState<string | null>(null);
  const paused = obs.runState === 'paused';
  const scope = JSON.stringify([obs.gameId, obs.lifecycleId, obs.decisionId, obs.lastCommitDecisionId]);
  const canInspect = paused && viewState === 'XRAY';
  useEffect(() => {
    const observer = new LlmTraceObserver(setTraces);
    controller.current = observer;
    return () => {
      observer.dispose();
      controller.current = null;
    };
  }, []);
  const latestObsRef = useRef(obs);
  latestObsRef.current = obs;
  useEffect(() => {
    controller.current?.sync(active, latestObsRef.current, viewState !== 'EXITING_XRAY');
  }, [
    active,
    viewState,
    obs.mode,
    obs.gameId,
    obs.lifecycleId,
    obs.runState,
    obs.decisionId,
    obs.decisionStateVersion,
    obs.decisionStatus,
    obs.lastCommitDecisionId,
    obs.lastCommitFromVersion,
  ]);
  useEffect(() => {
    if (!active || !paused || obs.mode !== 'llm') setSelection(null);
  }, [active, paused, obs.mode]);

  const slots = traceForObservation(traces, obs);
  const fixed = paused && selection?.scope === scope ? selection : null;
  const source = fixed && slots[fixed.source] ? fixed.source
    : slots.current || !slots.lastCommitted ? 'current' : 'lastCommitted';
  const record = slots[source];
  const events = record?.events ?? EMPTY_EVENTS;
  const selected = fixed?.source === source && fixed.seq !== null
    ? events.find(event => event.seq === fixed.seq) ?? null
    : null;
  const detail = selected ?? events.at(-1) ?? null;
  const observation = traceObservation(events, selected?.attempt_index);
  const inputVersion = record?.identity.state_version ?? (source === 'current' ? obs.decisionStateVersion : null);
  const historical = source === 'lastCommitted' || (inputVersion !== null && inputVersion !== obs.stateVersion);
  const mayUseLive = !historical && (inputVersion === null || inputVersion === obs.stateVersion) &&
    slots.notice !== 'session_closed';
  const pieces = observation?.payload.state.available_pieces ?? (mayUseLive ? obs.availablePieces : null);
  const occupied = observation ? countOccupiedBoardCells(observation.payload.state.board) : mayUseLive ? obs.occupiedCells : null;
  const score = observation?.payload.state.score ?? (mayUseLive ? obs.score : null);
  const attempt = events.filter(event => event.attempt_index !== null).at(-1)?.attempt_index ?? null;
  const modelEvent = events.filter(event => (event.type === 'model_request_started' || event.type === 'model_response') &&
    event.payload.model !== null).at(-1);
  const model = (modelEvent?.type === 'model_request_started' || modelEvent?.type === 'model_response'
    ? modelEvent.payload.model : null) ?? obs.llm?.model_id ?? null;
  const providerEvent = events.filter(event =>
    (event.type === 'model_request_started' || event.type === 'model_response') &&
    event.payload.provider_id != null).at(-1);
  const providerId = (providerEvent?.type === 'model_request_started' || providerEvent?.type === 'model_response'
    ? providerEvent.payload.provider_id ?? null : null) ?? obs.llm?.provider_id ?? null;
  const lastRequest = events.filter(event => event.type === 'model_request_started').at(-1);
  const reasoningEffort = lastRequest?.type === 'model_request_started' && lastRequest.payload.reasoning_effort !== undefined
    ? lastRequest.payload.reasoning_effort
    : (obs.llm ? obs.llm.reasoning_effort : undefined);
  const endpointKind = obs.llm?.endpoint_kind ?? null;
  const decisionStatus = source === 'current' ? obs.decisionStatus : (record ? 'consumed' : null);
  const waiting = !historical && decisionStatus === 'computing' && lastRequest !== undefined &&
    !events.some(event => event.seq > lastRequest.seq && ['model_response', 'model_request_failed', 'decision_terminated'].includes(event.type));
  const placementRecord = record && !historical && inputVersion === obs.stateVersion &&
    record.notice !== 'retired' && record.notice !== 'unknown_decision';
  const marks: readonly TraceGhost[] = placementRecord ? deriveLlmGhosts(events, obs, selected) : [];
  const commitKey = JSON.stringify([obs.gameId, obs.lifecycleId, obs.lastCommitDecisionId]);
  const latestCommit = !obs.gameOver && !fixed && commitKey !== finishedCommitPulse &&
    confirmedCommitGhost(slots.lastCommitted?.events ?? EMPTY_EVENTS, obs);
  // A new live target takes precedence over the preceding commit's short confirmation.
  const ghosts = latestCommit && (marks.length === 0) ? [latestCommit] : marks;

  return {
    slots, source, record, events, detail, historical, waiting, canInspect, paused,
    pieces, occupied, score, attempt, providerId, model, reasoningEffort, endpointKind,
    inputVersion, decisionStatus, ghosts,
    finishCommitPulse() {
      setFinishedCommitPulse(commitKey);
    },
    selectSource(next: Source) {
      if (canInspect && slots[next]) setSelection({ scope, source: next, seq: null });
    },
    selectEvent(seq: number) {
      if (canInspect) setSelection({ scope, source, seq });
    },
  };
}

type View = ReturnType<typeof useLlmXRay>;

function Datum({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="llm-trace-datum"><dt>{label}</dt><dd>{children}</dd></div>;
}

export function LlmObservationSummary({ view, snapshot }: { view: View; snapshot: XRayUiSnapshot }) {
  const obs = snapshot.observation;
  return (
    <dl className="llm-trace-observation" data-xray-llm-observation="true">
      <Datum label={L.inputVersion}>{version(view.inputVersion)}</Datum>
      <Datum label={L.liveVersion}>{version(obs.stateVersion)}</Datum>
      <Datum label="SCORE · 分数">{count(view.score)}</Datum>
      <Datum label="OCCUPANCY · 棋盘占用">
        {view.occupied === null ? NO_VALUE : `${view.occupied}/100 · ${view.occupied}%`}
      </Datum>
      <Datum label="SLOTS · 可用候选槽">
        {view.pieces === null ? NO_VALUE : `${view.pieces.filter(Boolean).length}/3`}
      </Datum>
      <Datum label="LIVE STEPS · 实时成功步数">{obs.successfulSteps}</Datum>
      <Datum label="PROVIDER · 模型厂商">
        <span data-xray-llm-provider={view.providerId ?? ''}>
          {view.providerId ? formatProviderDisplayName(view.providerId) : NO_VALUE}
        </span>
      </Datum>
      <Datum label="MODEL · 公开模型">
        <span className="llm-trace-model-id" data-xray-llm-model={view.model ?? ''} title={view.model ?? undefined}>
          {view.model ?? NO_VALUE}
        </span>
      </Datum>
      <Datum label="REASONING · 推理强度">
        <span data-xray-llm-reasoning={view.reasoningEffort ?? (view.reasoningEffort === null ? 'default' : '')}>
          {view.reasoningEffort === undefined
            ? NO_VALUE
            : formatReasoningOptionLabel(view.reasoningEffort)}
        </span>
      </Datum>
      {view.endpointKind ? (
        <Datum label="ENDPOINT · 端点类型">
          {view.endpointKind === 'custom' ? 'CUSTOM · 自定义 HTTPS' : 'OFFICIAL · 官方默认'}
        </Datum>
      ) : null}
      <Datum label="DECISION · 决策状态">{view.decisionStatus ? L[view.decisionStatus] : L.noDecision}</Datum>
    </dl>
  );
}

export function LlmEnvironmentLabel({ view, snapshot }: { view: View; snapshot: XRayUiSnapshot }) {
  const active = view.ghosts.at(-1);
  const labels = { tool: L.tool, validated: L.validated, ready: L.ghostReady,
    rejected: L.rejectedGhost, committed: L.committed };
  return (
    <span className="llm-trace-environment" data-xray-llm-environment="true">
      <span>LIVE 10×10 · 实时权威棋盘 {version(snapshot.observation.stateVersion)}</span>
      {view.historical && <span>{L.historical} {version(view.inputVersion)}</span>}
      {!view.historical && active && active.kind !== 'committed' && <span>{labels[active.kind]}</span>}
      {active?.kind === 'committed' && <span className="llm-trace-commit-caption">{labels.committed}</span>}
      {active?.kind === 'rejected' && active.cells.some(([r, c]) => r >= 10 || c >= 10) &&
        <span>OUTSIDE BOARD · 目标超出棋盘</span>}
    </span>
  );
}

export function LlmGhostOverlay({ view, snapshot }: { view: View; snapshot: XRayUiSnapshot }) {
  const rect = snapshot.boardScreenRect;
  if (!rect || !view.ghosts.length || snapshot.viewState === 'NORMAL') return null;
  const style: CSSProperties = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  return (
    <svg className="llm-trace-ghost-plane" style={style} viewBox="0 0 10 10" preserveAspectRatio="none"
      aria-hidden="true" data-xray-llm-ghost-plane="true">
      {view.ghosts.map(ghost => (
        <g key={`${ghost.kind === 'committed' ? snapshot.observation.lastCommitDecisionId : view.record?.identity.decision_id}:${ghost.kind}:${ghost.seq}`}
          onAnimationEnd={ghost.kind === 'committed' ? view.finishCommitPulse : undefined}
          className={`llm-trace-ghost is-${ghost.kind}`} data-ghost-state={ghost.kind} data-ghost-seq={ghost.seq}
          data-ghost-input-version={ghost.kind === 'committed' ? snapshot.observation.lastCommitFromVersion : view.inputVersion}>
          {ghost.cells.map(([row, col]) => {
            const outside = row >= 10 || col >= 10;
            if (!outside) return <rect key={`${row}:${col}`} x={col} y={row} width="1" height="1" data-ghost-cell={`${row}:${col}`} />;
            // Boundary marks are explicitly labeled as overflow and never substitute for a cell.
            if (ghost.kind !== 'rejected' || (row >= 10 && col >= 10)) return null;
            const d = row >= 10 ? `M ${col + .18} 9.95 h .64` : `M 9.95 ${row + .18} v .64`;
            return <path key={`${row}:${col}`} d={d} data-ghost-overflow={`${row}:${col}`} />;
          })}
        </g>
      ))}
    </svg>
  );
}

function failureOf(event: TraceEvent) {
  return 'failure' in event.payload ? event.payload.failure : null;
}

function isError(event: TraceEvent) {
  return (event.type === 'validation' && event.payload.outcome === 'rejected') ||
    event.type === 'model_request_failed' || event.type === 'execution_failed' || event.type === 'decision_terminated';
}

function actionText(event: TraceEvent) {
  const action = traceToolAction(event);
  return action ? `SLOT 槽位 ${action.piece_index} · R 行 ${action.anchor_row} · C 列 ${action.anchor_col}` : null;
}

function Tokens({ event }: { event: Extract<TraceEvent, { type: 'model_response' }> }) {
  const usage = event.payload.usage;
  return (
    <span className="llm-trace-tokens" data-xray-llm-usage="true">
      <span>IN 输入 {count(usage?.prompt_tokens)}</span>
      <span>OUT 输出 {count(usage?.completion_tokens)}</span>
      <span>TOTAL 总计 {count(usage?.total_tokens)}</span>
      <span>REASONING 推理 {count(usage?.reasoning_tokens)}</span>
      <span>TOKENS · Token 数</span>
    </span>
  );
}

function eventCue(event: TraceEvent, snapshot: XRayUiSnapshot) {
  if (event.type === 'model_request_started') {
    const parts: string[] = [];
    if (event.payload.provider_id) {
      parts.push(formatProviderDisplayName(event.payload.provider_id));
    }
    if (event.payload.reasoning_effort) {
      parts.push(`EFFORT ${event.payload.reasoning_effort.toUpperCase()}`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }
  if (event.type === 'validation') return `${L[event.payload.stage]} / ${L[event.payload.outcome]}`;
  if (event.type === 'retry_started') return `ERROR FEEDBACK · 错误反馈 ${event.payload.previous_attempt} → ${event.attempt_index}`;
  if (event.type === 'decision_terminated') return L[event.payload.outcome];
  if (event.type === 'state_updated') return traceCommitConfirmed(event, snapshot.observation)
    ? L.committed : `v${event.payload.receipt.from_version} → v${event.payload.receipt.state_version}`;
  return actionText(event);
}

function EventRow({ event, view, snapshot }: { event: TraceEvent; view: View; snapshot: XRayUiSnapshot }) {
  const cue = eventCue(event, snapshot);
  const failure = failureOf(event);
  const play = !view.historical && snapshot.viewState === 'XRAY' &&
    (event.attempt_index === null || event.attempt_index === view.attempt);
  const pulse = play && view.record?.newEventSeq === event.seq;
  const loop = play && view.record?.newRetrySeq === event.seq;
  return (
    <li className={`llm-trace-event${isError(event) ? ' is-error' : ''}${pulse ? ' is-pulse' : ''}${loop ? ' is-loop' : ''}`}
      data-trace-seq={event.seq} data-trace-event={event.type} data-trace-attempt={event.attempt_index ?? 'runtime'}>
      <button type="button" className="llm-trace-event-button" aria-pressed={view.detail?.seq === event.seq}
        disabled={!view.canInspect} onClick={() => view.selectEvent(event.seq)}>
        <span className="llm-trace-event-title"><span>#{event.seq}</span>{L[event.type]}</span>
        {cue && <span className="llm-trace-event-cue">{cue}</span>}
        {failure && <span className="llm-trace-failure">{failure.code} · {failure.message}</span>}
        {event.type === 'model_response' && <Tokens event={event} />}
        <span className="llm-trace-event-time">
          <span>ELAPSED 累计 {ms(event.elapsed_ms)}</span>
          {(event.type === 'model_response' || event.type === 'model_request_failed') &&
            <span>REQ 请求 {ms(event.duration_ms)}</span>}
          {(event.type === 'state_updated' || event.type === 'execution_failed') &&
            <span>EXEC 执行 {ms(event.duration_ms)}</span>}
        </span>
      </button>
    </li>
  );
}

function ValidationStages({ record, attempt }: { record: LlmTraceRecord; attempt: TraceAttempt }) {
  return (
    <div className="llm-trace-validations" aria-label="Validation stages · 校验阶段">
      {deriveValidationStages(record, attempt).map(({ stage, status, outcome, seq, conflict }) => (
        <div key={stage} data-validation-stage={stage} data-validation-status={status}
          data-validation-seq={seq ?? undefined} data-validation-outcome={outcome ?? status}>
          <span>{L[stage]}</span><span>{LLM_VALIDATION_LABELS[status]}</span>
          {conflict && <span role="status">{LLM_VALIDATION_LABELS.conflict}</span>}
        </div>
      ))}
    </div>
  );
}

function TraceTimeline({ view, snapshot }: { view: View; snapshot: XRayUiSnapshot }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!view.paused && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [view.record?.newEventSeq, view.paused]);
  const groups: { attempt: TraceAttempt | null; events: TraceEvent[] }[] = [];
  for (const event of view.events) {
    const last = groups.at(-1);
    if (last && last.attempt === event.attempt_index) last.events.push(event);
    else groups.push({ attempt: event.attempt_index, events: [event] });
  }
  return (
    <div className="llm-trace-timeline" ref={scroller} data-xray-llm-timeline="true" tabIndex={0}
      aria-label="Vertical event spine · 纵向事件脊柱">
      {groups.map(({ attempt, events }) => {
        const key = `${attempt ?? 'runtime'}:${events[0].seq}`;
        const error = events.filter(isError).at(-1);
        const latest = attempt === view.attempt || attempt === null;
        const open = latest || (view.paused && expanded[key] === true);
        const didRetry = view.events.some(event => event.type === 'retry_started' && event.payload.previous_attempt === attempt);
        return (
          <section className="llm-trace-group" key={key} data-attempt-group={attempt ?? 'runtime'}>
            {latest
              ? <h3>{attempt === null ? 'DECISION / EXECUTION · 决策与执行' : attemptLabel(attempt)}</h3>
              : <button type="button" className="llm-trace-attempt" aria-expanded={open} disabled={!view.canInspect}
                  onClick={() => setExpanded(old => ({ ...old, [key]: !old[key] }))}>
                  <span>{attemptLabel(attempt)}</span>
                  {error && <span className="llm-trace-failure">{failureOf(error)?.code} · {failureOf(error)?.message}</span>}
                  {didRetry && <span>RETRIED · 已启动重试</span>}
                </button>}
            {open && <>
              {attempt !== null && view.record && <ValidationStages record={view.record} attempt={attempt} />}
              <ol>{events.map(event => <EventRow key={event.seq} event={event} view={view} snapshot={snapshot} />)}</ol>
            </>}
          </section>
        );
      })}
    </div>
  );
}

function EventDetails({ event, record, snapshot }: { event: TraceEvent; record: LlmTraceRecord; snapshot: XRayUiSnapshot }) {
  const p = event.payload;
  const failure = failureOf(event);
  const action = actionText(event);
  const durationLabel = event.type === 'model_response' || event.type === 'model_request_failed'
    ? 'REQUEST DURATION · 请求耗时' : 'DURATION · 实测区间';
  const eventProviderId =
    'provider_id' in p && p.provider_id
      ? p.provider_id
      : (event.type === 'model_request_started' || event.type === 'model_response')
        ? (snapshot.observation.llm?.provider_id ?? null)
        : null;
  return (
    <>
      <dl className="llm-trace-event-detail">
        <Datum label="EVENT · 事件">#{event.seq} {L[event.type]}</Datum>
        <Datum label={L.inputVersion}>{version(record.identity.state_version)}</Datum>
        <Datum label="ATTEMPT · 应用层尝试">{event.attempt_index ?? 'RUNTIME · 运行时事件'}</Datum>
        <Datum label="ELAPSED · 决策累计经过时间">{ms(event.elapsed_ms)}</Datum>
        <Datum label={durationLabel}>{ms(event.duration_ms)}</Datum>
        {action && <Datum label="ACTION · 落点，零基坐标">{action}</Datum>}
        {failure && <Datum label="FAILURE · 公开失败信息">{failure.code} · {failure.message}</Datum>}
        {eventProviderId && <Datum label="PROVIDER · 模型厂商">{formatProviderDisplayName(eventProviderId)}</Datum>}
        {'model' in p && (
          <Datum label="MODEL · 公开模型">
            <span className="llm-trace-model-id">{p.model ?? NO_VALUE}</span>
          </Datum>
        )}
        {event.type === 'observation' && <>
          <Datum label="BOARD · 输入棋盘">10×10 · {countOccupiedBoardCells(event.payload.state.board)}/100</Datum>
          <Datum label="SCORE · 输入分数">{event.payload.state.score}</Datum>
          <Datum label="BOARD TEXT · 棋盘观测文本">{event.payload.board_text === null ? NO_VALUE : 'SAFE · 可在公开数据中读取'}</Datum>
        </>}
        {event.type === 'model_request_started' && <>
          <Datum label="REASONING EFFORT · 推理强度">
            {event.payload.reasoning_effort !== undefined
              ? formatReasoningOptionLabel(event.payload.reasoning_effort)
              : snapshot.observation.llm
                ? formatReasoningOptionLabel(snapshot.observation.llm.reasoning_effort)
                : NO_VALUE}
          </Datum>
          {event.payload.max_output_tokens != null &&
            <Datum label="MAX OUTPUT · 本次输出预算">{count(event.payload.max_output_tokens)} TOKENS · Token</Datum>}
          {event.payload.applied_reasoning &&
            <Datum label="APPLIED REASONING · 实际推理配置">{event.payload.applied_reasoning}</Datum>}
          <Datum label="TOOLS · 公开工具">{event.payload.tool_names.join(', ') || NO_VALUE}</Datum>
          {event.payload.messages.map((message, index) =>
            <Datum key={index} label={message.role === 'system' ? 'SYSTEM · 系统消息' : 'USER · 用户消息'}>
              {L[message.representation]}
            </Datum>)}
        </>}
        {event.type === 'model_response' && <>
          <Datum label="FINISH REASON · 返回结束原因">{event.payload.finish_reason ?? NO_VALUE}</Datum>
          <Datum label="TOOL CALLS · 实际工具调用数">
            {event.payload.tool_call_count == null ? NO_VALUE
              : `${event.payload.tool_call_count} · ${event.payload.tool_call_count === 1 ? '符合单步契约' : '违反单步契约'}`}
          </Datum>
          <Datum label="TRUNCATED · 是否输出截断">
            {event.payload.truncated === undefined ? NO_VALUE
              : event.payload.truncated ? 'YES · 已截断' : 'NO · 未截断'}
          </Datum>
          <Datum label="USAGE · Token 用量"><Tokens event={event} /></Datum>
        </>}
        {event.type === 'tool_call' && <>
          <Datum label="TOOL · 公开工具">{event.payload.tool_name ?? NO_VALUE}</Datum>
          <Datum label="TOOL PARAMETERS · 参数公开状态">{L[event.payload.representation]}</Datum>
        </>}
        {event.type === 'validation' && <>
          <Datum label="STAGE · 校验阶段">{L[event.payload.stage]}</Datum>
          <Datum label="OUTCOME · 校验结果">{L[event.payload.outcome]}</Datum>
          {event.payload.outcome === 'rejected' && event.payload.failure && <>
            <Datum label="REJECTED BY · 拒绝原因">{event.payload.failure.message}</Datum>
            <Datum label="RETRY · 应用层重试资格">
              {event.payload.retry_allowed ? 'RETRY ALLOWED · 允许重试' : 'NON-RETRYABLE · 不可重试'}
            </Datum>
          </>}
        </>}
        {event.type === 'retry_started' && <>
          <Datum label="PREVIOUS ATTEMPT · 上一次尝试">{event.payload.previous_attempt}</Datum>
          <Datum label="RETRY REASON · 重试原因">{event.payload.failure.message}</Datum>
        </>}
        {event.type === 'decision_terminated' && <>
          <Datum label="OUTCOME · 终止结果">{L[event.payload.outcome]}</Datum>
          {event.payload.attempts != null &&
            <Datum label="ATTEMPTS · 实际应用层尝试">{event.payload.attempts}</Datum>}
          {event.payload.usage_totals &&
            <Datum label="CUMULATIVE · 累计 Token 消耗">
              IN {count(event.payload.usage_totals.prompt_tokens)} · OUT {count(event.payload.usage_totals.completion_tokens)}
              {' · '}REASONING {count(event.payload.usage_totals.reasoning_tokens)}
            </Datum>}
        </>}
        {event.type === 'decision_ready' && event.payload.attempts != null && <>
          <Datum label="ATTEMPTS · 实际应用层尝试">{event.payload.attempts}</Datum>
          {event.payload.usage_totals &&
            <Datum label="CUMULATIVE · 累计 Token 消耗">
              IN {count(event.payload.usage_totals.prompt_tokens)} · OUT {count(event.payload.usage_totals.completion_tokens)}
              {' · '}REASONING {count(event.payload.usage_totals.reasoning_tokens)}
            </Datum>}
        </>}
        {event.type === 'execution_started' &&
          <Datum label="INTENT · 权威执行意图">{event.payload.intent === 'auto' ? 'AUTO · 自动' : 'SINGLE STEP · 单步'}</Datum>}
        {event.type === 'state_updated' && <>
          <Datum label="RECEIPT · 提交回执">
            v{event.payload.receipt.from_version} → v{event.payload.receipt.state_version} · STEP 步数 {event.payload.receipt.successful_steps}
          </Datum>
          <Datum label="AUTHORITY · 实时棋盘确认">
            {traceCommitConfirmed(event, snapshot.observation) ? L.committed : 'TRACE RECEIPT · 轨迹公开回执'}
          </Datum>
        </>}
      </dl>
      <details className="llm-trace-raw">
        <summary>RAW DATA · 公开原始数据</summary>
        <p>PUBLIC SAFE DATA · 接口公开的安全数据</p>
        <pre tabIndex={0}>{JSON.stringify({ ...record.identity, event }, null, 2)}</pre>
      </details>
    </>
  );
}

export function XRayLlmTracePanel({ view, snapshot }: { view: View; snapshot: XRayUiSnapshot }) {
  const { record, slots } = view;
  const labels = { current: 'CURRENT · 当前决策',
    lastCommitted: `${XRAY_BILINGUAL.lastCommitted.en} · ${XRAY_BILINGUAL.lastCommitted.zh}` };
  const distinct = slots.current !== slots.lastCommitted;
  const notice = record?.notice ?? slots.notice;
  const key = record ? JSON.stringify(record.identity) : 'no-decision';

  return (
    <div className="llm-trace-panel" data-xray-section="agent-trace" data-trace-source={view.source}
      data-trace-decision={record?.identity.decision_id} data-trace-input-version={view.inputVersion ?? undefined}>
      <div className="llm-trace-sources">
        {(['current', 'lastCommitted'] as const).map(source =>
          <button key={source} type="button" disabled={!view.canInspect || !slots[source] || (!distinct && source === 'lastCommitted')}
            aria-pressed={view.source === source} onClick={() => view.selectSource(source)}>{labels[source]}</button>)}
      </div>
      <div className="llm-trace-status">
        {view.historical && <strong>{L.historical}</strong>}
        <span>{view.decisionStatus ? L[view.decisionStatus] : L.noDecision}</span>
        {record && <span className="llm-trace-id" title={record.identity.decision_id}>
          ID · 决策 {record.identity.decision_id.slice(0, 8)} / {version(view.inputVersion)}
        </span>}
        {view.attempt !== null && <span>{attemptLabel(view.attempt)} / 3</span>}
        {view.waiting && <span className="llm-trace-wait" data-trace-waiting="sdk">{L.waiting}</span>}
        {view.historical && !view.pieces && <span>INPUT UNAVAILABLE · 历史棋盘与候选不可用</span>}
        {notice && <span className="llm-trace-notice" data-trace-notice={notice}>{LLM_TRACE_NOTICES[notice]}</span>}
        {record?.degraded && <span className="llm-trace-notice">TRACE DEGRADED · 轨迹记录不完整</span>}
        {record?.gap && <span className="llm-trace-notice">EVENT GAP · 历史事件缺段</span>}
        {record?.initial && !notice && <span>{L.noEvents}</span>}
      </div>
      <div className="llm-trace-split">
        {record && <TraceTimeline key={key} view={view} snapshot={snapshot} />}
        <section className="llm-trace-inspector" data-xray-drawer-content="true" tabIndex={0}
          aria-label="Event detail · 事件详情">
          <h3>EVENT DETAIL · 事件详情</h3>
          {record && view.detail
            ? <EventDetails key={key + ':' + view.detail.seq} record={record} event={view.detail} snapshot={snapshot} />
            : <p>{L.noEvents}</p>}
        </section>
      </div>
    </div>
  );
}
