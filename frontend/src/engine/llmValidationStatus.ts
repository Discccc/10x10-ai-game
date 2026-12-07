import { TRACE_VALIDATION_STAGES, type TraceAttempt, type TraceEvent } from './gameApiClient';
import type { LlmTraceRecord } from './xrayLlmTrace';

export type ValidationStatus = 'pending' | 'passed' | 'rejected' | 'not_executed' | 'unavailable' | 'not_observed';
type ValidationEvent = Extract<TraceEvent, { type: 'validation' }>;
type ValidationStage = ValidationEvent['payload']['stage'];

// A rejected tool_selection ends the attempt before any later stage can run,
// whether the model was truncated, silent, or proposed an unusable call.
const EARLY_FAILURES: Partial<Record<ValidationStage, readonly string[]>> = {
  tool_selection: ['invalid_tool_selection', 'invalid_tool_count', 'invalid_tool_name',
    'no_tool_call', 'output_truncated', 'context_length_exceeded'],
  json_parse: ['invalid_tool_json'],
  argument_schema: ['invalid_tool_arguments'],
};

export function deriveValidationStages(record: LlmTraceRecord, attempt: TraceAttempt) {
  const events = record.events.filter(event => event.attempt_index === attempt);
  const results = new Map<ValidationStage, ValidationEvent>();
  for (const event of events) {
    if (event.type === 'validation') results.set(event.payload.stage, event);
  }

  // These specific LLMAgent exceptions leave _request_action before another stage can run.
  const requestFailed = events.some(event => event.type === 'model_request_failed');
  const stoppedAt = requestFailed ? -1 : TRACE_VALIDATION_STAGES.findIndex(stage => {
    const result = results.get(stage)?.payload;
    return result?.outcome === 'rejected' && !result.retry_allowed &&
      EARLY_FAILURES[stage]?.includes(result.failure?.code ?? '') === true;
  });
  const hardStop = requestFailed || stoppedAt >= 0;
  const conflict = hardStop && TRACE_VALIDATION_STAGES.some((stage, index) =>
    index > stoppedAt && results.has(stage));

  const unavailable = record.gap || record.degraded || (record.notice !== null &&
    ['retired', 'unknown_decision', 'unavailable', 'session_closed', 'schema_error', 'conflict', 'network'].includes(record.notice));
  const inProgress = record.status === 'computing' && !hardStop &&
    !record.events.some(event => (event.attempt_index ?? 0) > attempt ||
      event.type === 'decision_terminated' || event.type === 'decision_ready') &&
    events.some(event => event.type === 'model_request_started' || event.type === 'model_response' ||
      event.type === 'tool_call' || event.type === 'validation');

  return TRACE_VALIDATION_STAGES.map((stage, index) => {
    const result = results.get(stage);
    let status: ValidationStatus = 'not_observed';
    if (result) status = result.payload.outcome === 'accepted' ? 'passed' : 'rejected';
    else if (hardStop && !conflict && index > stoppedAt) status = 'not_executed';
    else if (unavailable) status = 'unavailable';
    else if (inProgress) status = 'pending';

    return { stage, status, seq: result?.seq ?? null, outcome: result?.payload.outcome,
      conflict: conflict && index > stoppedAt && Boolean(result) };
  });
}
