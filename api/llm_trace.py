"""Safe LLM projections and bounded histories, serialized under the session lock."""
from collections import deque
from dataclasses import dataclass, field

from pydantic import TypeAdapter, ValidationError

from agents.llm.llm_agent import decode_tool_arguments
from agents.llm.observation import format_observation
from agents.llm.providers import LLMResponse, ToolCall
from agents.llm.providers.contracts import ERROR_MESSAGES
from agents.llm.tools.schemas import PlacePieceArgs
from api.schemas import (
    DecisionFailure, TraceEvent, TraceFailure, TraceMessage, TraceModelRequest,
    TraceModelResponse, TraceObservation, TracePage, TraceRetry, TraceToolCall, TraceUsage,
    TraceValidation,
)

DEFAULT_LIMIT = 32
MAX_EVENTS = 64
MAX_BYTES = 128 * 1024
MAX_PAGE_LIMIT = 64
MAX_TEXT = 4096
_TERMINAL = {"decision_terminated", "state_updated"}
_EVENT = TypeAdapter(TraceEvent)

_FAILURES = {
    **ERROR_MESSAGES,
    "model_request_failed": "模型调用失败",
    "invalid_tool_selection": "工具调用选择无效",
    "invalid_tool_count": "模型返回了多于一个工具调用",
    "invalid_tool_name": "该工具不存在",
    "no_tool_call": "模型正常结束但没有提交放置工具调用",
    "output_truncated": "模型输出预算耗尽，未生成完整工具调用",
    "context_length_exceeded": "输入与输出预算超出模型上下文长度",
    "invalid_tool_json": "工具参数不是有效 JSON",
    "invalid_tool_arguments": "工具参数校验失败",
    "invalid_position": "该位置不可放置",
    "invalid_piece_index": "候选槽位不可用",
    "invalid_action_format": "动作格式无效",
    "invalid_action_type": "动作参数类型无效",
    "game_already_over": "游戏已经结束",
    "snapshot_failed": "无法复制决策输入",
    "dispatch_failed": "任务受理失败",
    "decision_failed": "决策调用未完成",
    "worker_failed": "后台任务异常终止",
    "queue_timeout": "排队超时",
    "decision_timeout": "决策总时限已到",
    "cancelled": "决策已取消",
    "scheduler_closed": "调度器已关闭",
    "prepare_failed": "提交准备失败",
    "publish_failed": "提交发布失败，已撤销",
    "rollback_failed": "对局恢复失败，已封闭",
}


def safe_failure(code):
    if type(code) is not str or len(code) > 64 or code not in _FAILURES:
        code = "decision_failed"
    return DecisionFailure(code=code, message=_FAILURES[code])


def _known(value, allowed):
    return value if type(value) is str and len(value) <= 64 and value in allowed else None


def _board_text(state, text):
    if type(text) is str and len(text) <= MAX_TEXT and text == format_observation(state):
        return text
    return None


def _reasoning_text(payload):
    """Flatten the reasoning parameters actually sent into a short safe string."""
    if not isinstance(payload, dict) or not payload:
        return None
    parts = []
    for key in sorted(payload):
        value = payload[key]
        if isinstance(value, dict):
            inner = ".".join(f"{name}={item}" for name, item in sorted(value.items())
                             if type(item) in (str, int, bool))
            if inner:
                parts.append(f"{key}.{inner}")
        elif type(value) in (str, int, bool):
            parts.append(f"{key}={value}")
    text = " · ".join(parts)
    return text if text and len(text) <= 128 else None


def _request(identity, messages, tools, state, board_text, max_output_tokens, applied_reasoning):
    provider_id, model_id, reasoning_effort = identity
    safe_text = _board_text(state, board_text)
    projected = []
    # The Agent constructs exactly one system and one user message.
    for message in messages[:2]:
        role = _known(message.get("role"), {"system", "user"})
        if role is None:
            continue
        content = message.get("content")
        if type(content) is not str:
            projected.append(TraceMessage(role=role, representation="unavailable", text=None))
        elif role == "user" and safe_text is not None and len(content) <= MAX_TEXT and content == safe_text:
            projected.append(TraceMessage(role=role, representation="safe", text=safe_text))
        else:
            projected.append(TraceMessage(role=role, representation="redacted", text=None))
    tool_names = [name for tool in tools[:1]
                  if (name := _known(tool.name, {"place_piece"})) is not None]
    budget = max_output_tokens if type(max_output_tokens) is int and 0 < max_output_tokens <= 393216 else None
    return TraceModelRequest(provider_id=provider_id, model=model_id, reasoning_effort=reasoning_effort,
                             tool_names=tool_names, messages=projected, max_output_tokens=budget,
                             applied_reasoning=_reasoning_text(applied_reasoning))


def _response(response: LLMResponse):
    usage = response.usage
    return TraceModelResponse(
        provider_id=response.provider_id, model=response.model_id, finish_reason=response.finish_reason,
        truncated=response.finish_reason == "length",
        tool_call_count=len(response.tool_calls),
        usage=None if usage is None else TraceUsage(
            prompt_tokens=usage.input_tokens, completion_tokens=usage.output_tokens,
            total_tokens=usage.total_tokens, reasoning_tokens=usage.reasoning_tokens,
        ),
    )


def _tool(call: ToolCall):
    name = _known(call.name, {"place_piece"})
    if type(call.arguments_json) is not str:
        return TraceToolCall(tool_name=name, arguments_preview=None, representation="unavailable")
    if name is not None and len(call.arguments_json) <= MAX_TEXT:
        try:
            values = PlacePieceArgs.model_validate(decode_tool_arguments(call.arguments_json))
        except (ValidationError, ValueError, RecursionError):
            pass
        else:
            return TraceToolCall(tool_name=name, arguments_preview=values.model_dump_json(), representation="safe")
    return TraceToolCall(tool_name=name, arguments_preview=None, representation="redacted")


def project_agent(kind, data):
    """Project worker observations before taking a lock. Never store the raw inputs."""
    if kind == "observation":
        state, board_text = data
        yield kind, TraceObservation(state=state, board_text=_board_text(state, board_text))
    elif kind == "model_request_started":
        yield kind, _request(*data)
    elif kind == "model_response":
        yield kind, _response(*data)
    elif kind == "model_request_failed":
        yield kind, TraceFailure(failure=safe_failure(data[0]))
    elif kind == "tool_calls":
        calls, = data
        for call in calls[:MAX_EVENTS]:
            yield "tool_call", _tool(call)
        if len(calls) > MAX_EVENTS:
            raise ValueError("tool call projection exceeds event capacity")
    elif kind == "validation":
        stage, action, code, retry = data
        yield kind, TraceValidation(stage=stage, outcome="accepted" if code is None else "rejected",
                                    action=action, failure=None if code is None else safe_failure(code),
                                    retry_allowed=retry)
    elif kind == "retry_started":
        previous, code = data
        yield kind, TraceRetry(previous_attempt=previous, failure=safe_failure(code))


@dataclass
class TraceRecord:
    game_id: str
    lifecycle_id: str
    decision_id: str
    state_version: int
    admitted_at: float
    deadline: float | None
    events: list[tuple[int, str, bytes]] = field(default_factory=list)
    seq: int = 0
    published_seq: int = 0
    evicted_through: int = 0
    total_bytes: int = 0
    degraded: bool = False
    attempts: int = 0
    usage_totals: dict[str, int] | None = None

    def matches(self, decision):
        return (self.game_id, self.lifecycle_id, self.decision_id, self.state_version) == (
            decision.game_id, decision.lifecycle_id, decision.decision_id, decision.state_version,
        )

    def miss(self):
        self.seq += 1
        self.degraded = True

    def append(self, kind, payload, observed_at, *, attempt=None, duration_ms=None):
        self.seq += 1
        try:
            event = _EVENT.validate_python(dict(
                seq=self.seq, elapsed_ms=(observed_at - self.admitted_at) * 1000,
                duration_ms=duration_ms, attempt_index=attempt, type=kind, payload=payload,
            ))
            self._store(kind, _EVENT.dump_json(event, warnings="error"))
            self._account(kind, payload, attempt)
        except Exception:
            self.degraded = True

    def _account(self, kind, payload, attempt):
        """Track real attempt count and cumulative usage for the terminal summary."""
        if type(attempt) is int and attempt > self.attempts:
            self.attempts = attempt
        if kind != "model_response":
            return
        usage = getattr(payload, "usage", None)
        if usage is None:
            return
        totals = self.usage_totals or {"prompt_tokens": 0, "completion_tokens": 0,
                                       "total_tokens": 0, "reasoning_tokens": 0}
        counted = False
        for name in totals:
            value = getattr(usage, name, None)
            if type(value) is int:
                totals[name] += value
                counted = True
        if counted:
            self.usage_totals = totals

    def _store(self, kind, data):
        if len(data) > MAX_BYTES:
            self.degraded = True
            return
        while len(self.events) >= MAX_EVENTS or self.total_bytes + len(data) > MAX_BYTES:
            index = next((i for i, event in enumerate(self.events) if event[1] not in _TERMINAL), None)
            if index is None:
                self.degraded = True
                return
            seq, _, evicted = self.events.pop(index)
            self.evicted_through = max(self.evicted_through, seq)
            self.total_bytes -= len(evicted)
            self.degraded = True
        self.events.append((self.seq, kind, data))
        self.total_bytes += len(data)
        self.published_seq = self.seq

    def window(self, after_seq, limit):
        start = 0 if after_seq is None else after_seq
        entries = [event for event in self.events if event[0] > start]
        page = entries[:limit]
        return dict(
            game_id=self.game_id, lifecycle_id=self.lifecycle_id, decision_id=self.decision_id,
            state_version=self.state_version, trace_state="degraded" if self.degraded else "available",
            earliest_seq=self.events[0][0] if self.events else None,
            next_after_seq=page[-1][0] if page else start, has_more=len(entries) > limit,
        ), tuple(data for _, _, data in page)


def decode_page(metadata, events):
    return TracePage(**metadata, events=[_EVENT.validate_json(data) for data in events])


@dataclass
class TraceRetention:
    """Only accessed while holding the owning session lock."""

    current: TraceRecord | None = None
    committed: TraceRecord | None = None
    retired: deque[str] = field(default_factory=lambda: deque(maxlen=16))

    def begin(self, decision, admitted_at, deadline):
        if self.current is not None and self.current is not self.committed:
            self.retired.append(self.current.decision_id)
        self.current = None
        self.current = TraceRecord(decision.game_id, decision.lifecycle_id, decision.decision_id,
                                   decision.state_version, admitted_at, deadline)

    def commit(self, decision):
        if self.committed is not None and self.committed is not self.current:
            self.retired.append(self.committed.decision_id)
        self.committed = self.current if self.current and self.current.matches(decision) else None

    def clear(self):
        self.current = self.committed = None
        self.retired.clear()
