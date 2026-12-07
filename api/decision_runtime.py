"""Session-locked decision publication, playback control and authoritative execution."""
from __future__ import annotations

import copy
from json import JSONDecodeError
from pydantic import ValidationError
from dataclasses import dataclass, replace
from functools import partial
from time import monotonic, perf_counter
from typing import TYPE_CHECKING, Literal
from uuid import uuid4

from agents.llm.llm_agent import DECISION_TIMEOUT, LLMAgent, ToolDecisionError
from agents.llm.providers import ProviderError, RequestControl
from game.schemas import StepResult
from agents.q_learning.linear_q_agent import NonFiniteScore
from api.q_analysis import evaluate_q_snapshot
from api.q_model_registry import resolve_session_model_identity
from api import llm_trace

if TYPE_CHECKING:
    from api.game_session import GameSession

Action = tuple[int, int, int]


@dataclass(frozen=True)
class Failure:
    code: str
    message: str


@dataclass(frozen=True)
class Decision:
    decision_id: str
    game_id: str
    lifecycle_id: str
    state_version: int
    status: Literal["queued", "computing", "ready", "failed", "timed_out", "cancelled", "stale", "consumed"]
    action: Action | None = None
    decision_duration_ms: float | None = None
    failure: Failure | None = None


@dataclass(frozen=True)
class CommitReceipt:
    game_id: str
    lifecycle_id: str
    decision_id: str
    from_version: int
    to_version: int
    successful_steps: int
    action: Action
    result: StepResult
    run_state: str = "active"
    control_revision: int = 0


class RuntimeRejected(RuntimeError):
    def __init__(self, code, result=None):
        super().__init__(code)
        self.code = code
        self.result = result


def _check_ids(session, game_id, lifecycle_id):
    if session.game_id != game_id:
        raise RuntimeRejected("wrong_game")
    if session.lifecycle_id != lifecycle_id:
        raise RuntimeRejected("stale_lifecycle")


def _check_identity(session, game_id, lifecycle_id):
    _check_ids(session, game_id, lifecycle_id)
    if session.closed:
        raise RuntimeRejected("session_closed")
    if session.status == "failed":
        raise RuntimeRejected("session_failed")


def _matches_version(expected, actual):
    # In Python False == 0 and True == 1. Only a supplied integer acknowledges a version.
    return type(expected) is int and expected == actual


def _environment(session):
    if session.mode == "q_learning":
        binding = session._model_binding
        return session.runner.play_environment if binding is None else binding.environment
    if session.mode == "llm":
        return session.runner.environment
    raise RuntimeRejected("not_ai_session")


def _llm_decision(agent):
    args, error = agent.decide()
    if error is not None:
        return None, Failure(error.code, error.message), None
    return (args.piece_index, args.anchor_row, args.anchor_col), None, None


def _q_decision(controller, state, weights, identity):
    action, analysis = evaluate_q_snapshot(controller, state, weights, identity)
    failure = Failure("no_legal_actions", "当前没有合法动作") if action is None else None
    return action, failure, analysis


def _trace_record(session, decision, *, writing=False):
    if session.mode != "llm":
        return None
    record = session.llm_traces.current
    if record is None:
        return None
    try:
        return record if record.matches(decision) else None
    except Exception:
        if not writing:
            raise RuntimeRejected("trace_unavailable") from None
        record.miss()
        return None


def _trace_event_locked(record, kind, payload, observed_at, *, attempt=None, duration_ms=None):
    # Runtime paths already hold the non-reentrant session lock.
    previous = record.seq
    try:
        record.append(kind, payload, observed_at, attempt=attempt, duration_ms=duration_ms)
    except Exception:
        if record.seq == previous:
            record.miss()
        record.degraded = True


def _agent_trace_target(session, decision):
    current = session.current_decision
    if (not session.closed and session.status != "failed" and session.game_id == decision.game_id
            and session.lifecycle_id == decision.lifecycle_id and session.state_version == decision.state_version
            and current is not None and current.status == "computing"
            and current.decision_id == decision.decision_id):
        record = _trace_record(session, current, writing=True)
        if record is not None and (record.deadline is None or monotonic() < record.deadline):
            return record
    return None


def _observe_llm(session, decision, kind, attempt, data, duration_ms):
    observed_at = monotonic()
    try:
        for event_type, payload in llm_trace.project_agent(kind, data):
            with session.lock:
                record = _agent_trace_target(session, decision)
                if record is None:
                    return
                _trace_event_locked(record, event_type, payload, observed_at,
                                    attempt=attempt, duration_ms=duration_ms)
    except Exception:
        with session.lock:
            record = _agent_trace_target(session, decision)
            if record is not None:
                record.miss()


def _trace_runtime_locked(session, decision, kind, *, action=None, intent=None, failure=None,
                          outcome=None, receipt=None, started=None):
    record = _trace_record(session, decision, writing=True)
    if record is None:
        return
    observed_at = monotonic()
    try:
        payload = {}
        if action is not None:
            payload["action"] = action
        if intent is not None:
            payload["intent"] = intent
        if failure is not None:
            payload["failure"] = llm_trace.safe_failure(failure.code)
        if outcome is not None:
            payload["outcome"] = outcome
        if receipt is not None:
            if not receipt.result.success or receipt.result.error is not None:
                raise ValueError("Trace requires a successful receipt without error text")
            payload["receipt"] = receipt
        if kind in ("decision_ready", "decision_terminated"):
            # Real attempt count and cumulative usage across every retried request.
            if record.attempts:
                payload["attempts"] = record.attempts
            if record.usage_totals is not None:
                payload["usage_totals"] = dict(record.usage_totals)
        duration_ms = None if started is None else (observed_at - started) * 1000
        _trace_event_locked(record, kind, payload, observed_at, duration_ms=duration_ms)
    except Exception:
        record.miss()


MODEL_BINDING_FAILURE = Failure("model_binding_invalid", "对局模型绑定已失效，请新建对局")


def _read_model_binding(session, weights=None):
    # All runtime callers hold the session lock. Once detected, failure is permanent.
    if session._model_binding is None or session._model_binding_invalid:
        return None
    identity = resolve_session_model_identity(session, weights)
    if identity is not None:
        return identity
    session._model_binding_invalid = True
    session.q_analysis = None
    current = session.current_decision
    if current is not None and current.status in ("queued", "computing", "ready"):
        _terminal(session, current, "failed", MODEL_BINDING_FAILURE, current.decision_duration_ms)
    return None


def _require_model_binding(session, weights=None):
    identity = _read_model_binding(session, weights)
    if session._model_binding_invalid:
        raise RuntimeRejected(MODEL_BINDING_FAILURE.code)
    return identity


def _capture(session, decision, deadline, clock):
    _require_model_binding(session)
    env = _environment(session)
    if session.mode == "q_learning":
        binding = session._model_binding
        controller = session.runner if binding is None else binding.controller
        weights = (controller.agent.weights if binding is None else binding.weights).copy()
        weights.setflags(write=False)
        model_identity = _require_model_binding(session, weights)
        identity = dict(game_id=decision.game_id, lifecycle_id=decision.lifecycle_id,
                        decision_id=decision.decision_id, state_version=decision.state_version,
                        successful_steps=session.successful_steps, model=model_identity)
        return partial(_q_decision, controller, copy.deepcopy(env.game_state), weights, identity)
    observer = None
    if _trace_record(session, decision, writing=True) is not None:
        observer = partial(_observe_llm, session, decision)
    control = RequestControl(deadline, partial(_llm_cancelled, session, decision), clock)
    agent = LLMAgent(session.runner.llm_client, env.decision_copy(), observer=observer, control=control)
    return partial(_llm_decision, agent)


def _llm_cancelled(session, decision):
    # Share the lifecycle lock with close/cancel and release it before any HTTP I/O.
    with session.lock:
        current = session.current_decision
        return (session.closed or session.lifecycle_id != decision.lifecycle_id
                or session.state_version != decision.state_version or current is None
                or current.decision_id != decision.decision_id or current.status != "computing")


def _switch_pause(session, paused):
    if session.paused != paused:
        session.paused = paused
        session.control_revision += 1
        session.step_permit = None


def _terminal(session, decision, status, failure, elapsed=None, *, execution_started_at=None):
    ended = replace(decision, status=status, action=None, failure=failure,
                    decision_duration_ms=elapsed)
    session.current_decision = session.last_failure = ended
    session.step_permit = None
    _switch_pause(session, True)
    if execution_started_at is not None:
        _trace_runtime_locked(session, ended, "execution_failed", failure=failure, started=execution_started_at)
    _trace_runtime_locked(session, ended, "decision_terminated", failure=failure, outcome=status)
    return ended


def _check_admission(session, game_id, lifecycle_id, state_version, purpose, control_revision):
    _check_identity(session, game_id, lifecycle_id)
    if not _matches_version(state_version, session.state_version):
        raise RuntimeRejected("stale_version")
    _require_model_binding(session)
    if session.status == "finished" or _environment(session).game_state.game_over:
        raise RuntimeRejected("game_over")
    if purpose not in ("auto", "single_step"):
        raise RuntimeRejected("invalid_intent")
    if purpose == "single_step" and not _matches_version(control_revision, session.control_revision):
        raise RuntimeRejected("stale_control")
    if session.paused != (purpose == "single_step"):
        raise RuntimeRejected("paused" if session.paused else "not_paused")
    current = session.current_decision
    if (current and current.lifecycle_id == lifecycle_id and current.state_version == state_version
            and current.status in ("queued", "computing", "ready")):
        return current
    if session.worker_decision_id is not None:
        raise RuntimeRejected("worker_still_busy")
    return None


def _reserve(session, status, *, admitted_at=None, trace_deadline=None, clock=monotonic):
    admitted_at = clock() if admitted_at is None else admitted_at
    decision = Decision(str(uuid4()), session.game_id, session.lifecycle_id, session.state_version, status)
    previous = session.current_decision
    if session.mode == "q_learning" and previous is not None:
        if (previous.lifecycle_id == decision.lifecycle_id
                and (session.last_commit is None or previous.decision_id != session.last_commit.decision_id)):
            session.retired_q_decisions.append(previous.decision_id)
        session.q_analysis = None
    session.current_decision = decision
    session.step_permit = None
    if session.mode == "llm":
        try:
            session.llm_traces.begin(decision, admitted_at, trace_deadline)
        except Exception:
            session.llm_traces.current = None
    try:
        deadline = admitted_at + DECISION_TIMEOUT if trace_deadline is None else trace_deadline
        return decision, _capture(session, decision, deadline, clock)
    except Exception:
        if session._model_binding_invalid:
            return session.current_decision, None
        return _terminal(session, decision, "failed", Failure("snapshot_failed", "无法复制决策输入")), None


def _compute(compute):
    start = perf_counter()
    analysis = None
    try:
        action, failure, analysis = compute()
    except NonFiniteScore:
        action, failure = None, Failure("non_finite_score", "Q-learning 评分包含非有限值")
    except (ProviderError, ToolDecisionError) as error:
        issue = llm_trace.safe_failure(error.code)
        action, failure = None, Failure(issue.code, issue.message)
    except JSONDecodeError:
        action, failure = None, Failure("invalid_tool_json", "工具参数不是有效 JSON")
    except ValidationError:
        action, failure = None, Failure("invalid_tool_arguments", "工具参数校验失败")
    except Exception:
        action, failure = None, Failure("decision_failed", "决策调用未完成")
    elapsed = (perf_counter() - start) * 1000
    return action, failure, elapsed, analysis


def _finish(session, decision, action, failure, elapsed, analysis):
    if (session.closed or session.lifecycle_id != decision.lifecycle_id
            or session.state_version != decision.state_version or session.current_decision is not decision
            or decision.status != "computing"):
        stale = replace(decision, status="stale", decision_duration_ms=elapsed)
        if session.current_decision is decision:
            session.current_decision = stale
        return stale
    _read_model_binding(session)
    if session._model_binding_invalid:
        return session.current_decision
    if analysis is not None:
        session.q_analysis = analysis.model_copy(update={"decision_duration_ms": elapsed})
    if failure:
        return _terminal(session, decision, "failed", failure, elapsed)
    ready = replace(decision, status="ready", action=action, decision_duration_ms=elapsed)
    session.current_decision = ready
    _trace_runtime_locked(session, ready, "decision_ready", action=ready.action)
    return ready


def decide_for_session(session: GameSession, game_id, lifecycle_id, state_version, *,
                       purpose="auto", control_revision=None) -> Decision:
    """Explicit synchronous calculation for Python callers."""
    with session.lock:
        existing = _check_admission(session, game_id, lifecycle_id, state_version, purpose, control_revision)
        if existing:
            return existing
        decision, compute = _reserve(session, "computing")
    if compute is None:
        return decision
    outcome = _compute(compute)
    with session.lock:
        return _finish(session, decision, *outcome)


def _invalidate(session):
    current = session.current_decision
    if current is not None and current.status in ("queued", "computing", "ready"):
        _trace_runtime_locked(session, current, "decision_terminated", outcome="cancelled",
                              failure=Failure("cancelled", "决策已取消"))
    traces = session.llm_traces
    try:
        traces.clear()
    except Exception:
        traces.current = traces.committed = None
        traces.retired.clear()
    session.lifecycle_id = str(uuid4())
    session.control_revision += 1
    session.step_permit = None
    if session.current_decision and session.current_decision.status in ("queued", "computing", "ready"):
        session.current_decision = replace(session.current_decision, status="stale", action=None)
    session.last_commit = None
    session.last_failure = None
    session.q_analysis = session.committed_q_analysis = None
    session.retired_q_decisions.clear()


def invalidate_lifecycle(session: GameSession):
    """Invalidate outstanding handles without reopening a closed or faulted session."""
    with session.lock:
        _invalidate(session)


def set_paused(session, game_id, lifecycle_id, control_revision, *, paused: bool, snapshot=False):
    with session.lock:
        _check_identity(session, game_id, lifecycle_id)
        _require_model_binding(session)
        if session.status == "finished" or _environment(session).game_state.game_over:
            raise RuntimeRejected("game_over")
        if not _matches_version(control_revision, session.control_revision):
            raise RuntimeRejected("stale_control")
        if type(paused) is not bool:
            raise RuntimeRejected("invalid_pause_state")
        _switch_pause(session, paused)
        return _session_view(session) if snapshot else session.control_revision


def single_step_permit(session, game_id, lifecycle_id, state_version, decision_id, control_revision):
    with session.lock:
        current = _check_admission(session, game_id, lifecycle_id, state_version, "single_step", control_revision)
        if current is None or current.decision_id != decision_id:
            raise RuntimeRejected("wrong_decision")
        if session.step_permit is None:
            session.step_permit = str(uuid4())
        return session.step_permit


def _session_view(session):
    identity = _read_model_binding(session)
    env = session.runner if session.mode == "human" else _environment(session)
    return dict(game_id=session.game_id, mode=session.mode,
                status="failed" if session._model_binding_invalid else session.status, model=identity,
                llm=session.llm_identity,
                lifecycle_id=session.lifecycle_id, state_version=session.state_version,
                successful_steps=session.successful_steps, control_revision=session.control_revision,
                run_state=session.run_state, decision=session.current_decision, last_failure=session.last_failure,
                last_commit=copy.deepcopy(session.last_commit), state=env.get_state_snapshot())


def read_session(session, game_id, lifecycle_id=None):
    with session.lock:
        if session.closed:
            raise RuntimeRejected("session_closed")
        _check_ids(session, game_id, session.lifecycle_id if lifecycle_id is None else lifecycle_id)
        return _session_view(session)


def read_decision(session, game_id, lifecycle_id, decision_id):
    with session.lock:
        _check_ids(session, game_id, lifecycle_id)
        if session.closed:
            raise RuntimeRejected("session_closed")
        _read_model_binding(session)
        _environment(session)
        for decision in (session.current_decision, session.last_failure):
            if decision and decision.decision_id == decision_id and decision.lifecycle_id == lifecycle_id:
                return decision
        raise RuntimeRejected("unknown_decision")


def read_q_analysis(session, game_id, lifecycle_id, decision_id):
    with session.lock:
        _check_ids(session, game_id, lifecycle_id)
        if session.closed:
            raise RuntimeRejected("session_closed")
        if session.mode != "q_learning":
            raise RuntimeRejected("mode_mismatch")
        _read_model_binding(session)
        for analysis in (session.q_analysis, session.committed_q_analysis):
            if analysis is not None and analysis.decision_id == decision_id:
                break
        else:
            current = session.current_decision
            if current is not None and current.decision_id == decision_id and current.lifecycle_id == lifecycle_id:
                if current.status in ("queued", "computing"):
                    raise RuntimeRejected("analysis_not_ready")
                raise RuntimeRejected("analysis_unavailable")
            if session.last_commit is not None and session.last_commit.decision_id == decision_id:
                raise RuntimeRejected("analysis_unavailable")
            if session.last_failure is not None and session.last_failure.decision_id == decision_id:
                raise RuntimeRejected("analysis_retired")
            if decision_id in session.retired_q_decisions:
                raise RuntimeRejected("analysis_retired")
            raise RuntimeRejected("unknown_decision")
    # Published records are replaced, never modified. Copy outside the session lock.
    return analysis.model_copy(deep=True)


def read_llm_trace(session, game_id, lifecycle_id, decision_id, after_seq=None, limit=llm_trace.DEFAULT_LIMIT):
    with session.lock:
        if session.closed:
            raise RuntimeRejected("session_closed")
        _check_ids(session, game_id, lifecycle_id)
        if session.mode != "llm":
            raise RuntimeRejected("mode_mismatch")
        traces = session.llm_traces
        current = session.current_decision
        if current is not None and current.lifecycle_id == lifecycle_id and current.decision_id == decision_id:
            record, status = _trace_record(session, current), current.status
        elif session.last_commit is not None and session.last_commit.decision_id == decision_id:
            record, status = traces.committed, "consumed"
        elif decision_id in traces.retired:
            raise RuntimeRejected("trace_retired")
        else:
            raise RuntimeRejected("unknown_decision")
        if record is None:
            raise RuntimeRejected("trace_unavailable")
        if after_seq is not None:
            if after_seq > record.published_seq:
                raise RuntimeRejected("invalid_trace_cursor")
            if after_seq < record.evicted_through:
                raise RuntimeRejected("trace_cursor_expired")
        try:
            metadata, entries = record.window(after_seq, limit)
        except Exception:
            raise RuntimeRejected("trace_unavailable") from None
    try:
        return llm_trace.decode_page(dict(metadata, decision_status=status), entries)
    except Exception:
        raise RuntimeRejected("trace_unavailable") from None


def _publish(session, env, prepared, receipt, consumed):
    env._publish_step(prepared)
    session.state_version += 1
    session.successful_steps += 1
    session.current_decision = consumed
    session.last_commit = receipt
    session.status = "finished" if prepared.result.state.game_over else "running"


def _publish_or_rollback(session, env, prepared, receipt=None, consumed=None, *, execution_started_at=None):
    old_state, old_generator = env.game_state, env.piecegenerator
    old_version, old_steps, old_status = session.state_version, session.successful_steps, session.status
    old_receipt, old_decision = session.last_commit, session.current_decision
    try:
        _publish(session, env, prepared, receipt, consumed)
        session.step_permit = None
    except Exception:
        try:
            env.game_state, env.piecegenerator = old_state, old_generator
            session.state_version, session.successful_steps = old_version, old_steps
            session.last_commit, session.status = old_receipt, old_status
            if old_decision is not None:
                _terminal(session, old_decision, "failed", Failure("publish_failed", "已撤销本次发布"),
                          old_decision.decision_duration_ms, execution_started_at=execution_started_at)
        except Exception:
            session.status = "failed"
            if execution_started_at is not None:
                _trace_runtime_locked(session, old_decision, "execution_failed", started=execution_started_at,
                                      failure=Failure("rollback_failed", "对局恢复失败"))
            raise RuntimeRejected("rollback_failed") from None
        raise RuntimeRejected("publish_failed") from None


def commit_human_move(session, game_id, action, *, lifecycle_id=None, state_version=None):
    with session.lock:
        _check_identity(session, game_id, session.lifecycle_id if lifecycle_id is None else lifecycle_id)
        if session.mode != "human":
            raise RuntimeRejected("mode_mismatch")
        if state_version is not None and not _matches_version(state_version, session.state_version):
            raise RuntimeRejected("stale_version")
        env = session.runner
        try:
            prepared = env._prepare_step(action)
        except Exception:
            raise RuntimeRejected("prepare_failed") from None
        if isinstance(prepared, StepResult):
            return prepared
        _publish_or_rollback(session, env, prepared)
        return prepared.result


def commit_decision(session: GameSession, game_id, lifecycle_id, state_version, decision_id, *,
                    control_revision, visual_ready_version, intent, step_permit=None) -> CommitReceipt:
    with session.lock:
        _check_identity(session, game_id, lifecycle_id)
        previous = session.last_commit
        if (previous and previous.lifecycle_id == lifecycle_id and previous.decision_id == decision_id
                and _matches_version(state_version, previous.from_version)):
            return copy.deepcopy(previous)
        if not _matches_version(state_version, session.state_version):
            raise RuntimeRejected("stale_version")
        _require_model_binding(session)
        decision = session.current_decision
        if (decision is None or decision.decision_id != decision_id or decision.game_id != game_id
                or decision.lifecycle_id != lifecycle_id or decision.state_version != state_version
                or decision.status != "ready" or decision.action is None):
            raise RuntimeRejected("decision_not_ready")

        env = _environment(session)
        if session.status == "finished" or env.game_state.game_over:
            raise RuntimeRejected("game_over")
        if not _matches_version(control_revision, session.control_revision):
            raise RuntimeRejected("stale_control")
        if not _matches_version(visual_ready_version, state_version):
            raise RuntimeRejected("visual_not_ready")
        if intent == "auto":
            if session.paused:
                raise RuntimeRejected("paused")
        elif intent == "single_step":
            if not session.paused or step_permit is None or step_permit != session.step_permit:
                raise RuntimeRejected("invalid_step_permit")
        else:
            raise RuntimeRejected("invalid_intent")

        _trace_runtime_locked(session, decision, "execution_started", action=decision.action, intent=intent)
        execution_started_at = monotonic() if session.mode == "llm" else None
        try:
            prepared = env._prepare_step(decision.action)
        except Exception:
            _terminal(session, decision, "failed", Failure("prepare_failed", "规则执行准备失败"),
                      decision.decision_duration_ms, execution_started_at=execution_started_at)
            raise RuntimeRejected("prepare_failed") from None
        if isinstance(prepared, StepResult):
            failure = Failure(prepared.error.code, prepared.error.message)
            _terminal(session, decision, "failed", failure, decision.decision_duration_ms,
                      execution_started_at=execution_started_at)
            raise RuntimeRejected(failure.code, prepared)
        try:
            receipt = CommitReceipt(game_id, lifecycle_id, decision_id, state_version, state_version + 1,
                                    session.successful_steps + 1, decision.action, prepared.result,
                                    "finished" if prepared.result.state.game_over else session.run_state,
                                    session.control_revision)
            consumed = replace(decision, status="consumed")
        except Exception:
            _terminal(session, decision, "failed", Failure("prepare_failed", "提交准备失败"),
                      decision.decision_duration_ms, execution_started_at=execution_started_at)
            raise RuntimeRejected("prepare_failed") from None

        _publish_or_rollback(session, env, prepared, receipt, consumed, execution_started_at=execution_started_at)
        if session.mode == "llm":
            _trace_runtime_locked(session, consumed, "state_updated", receipt=receipt, started=execution_started_at)
            try:
                session.llm_traces.commit(consumed)
            except Exception:
                session.llm_traces.committed = None
                record = session.llm_traces.current
                if record is not None:
                    record.degraded = True
        if session.mode == "q_learning":
            if previous is not None:
                session.retired_q_decisions.append(previous.decision_id)
            session.committed_q_analysis = session.q_analysis

    # Delivery may fail. The internal receipt is already committed and can be replayed.
    return copy.deepcopy(receipt)
