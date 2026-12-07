"""Translate model proposals into strictly validated game actions."""
import json
from collections.abc import Callable
from time import perf_counter

from pydantic import ValidationError

from game.environment import GameEnvironment
from game.schemas import ErrorInfo, StepResult

from .budget import (
    LEGACY_BUDGET, context_window, escalate_output_budget, output_budget,
)
from .llm_client import LegacyChatAdapter
from .observation import format_observation
from .prompts import build_messages
from .providers import (
    BaseLLMProvider, LLMRequest, LLMResponse, ProviderError, RequestControl, ToolCall, ToolDefinition,
)
from .tools.place_piece import PlacePieceTool
from .tools.schemas import PlacePieceArgs


MAX_ATTEMPTS = 3
MAX_TRUNCATION_RETRIES = 1
MAX_TOOL_CORRECTIONS = 2
MIN_RETRY_SECONDS = 20.0
MAX_TOOL_JSON_CHARS = 64 * 1024
DECISION_TIMEOUT = 100.0
RETRYABLE_GAME_ERRORS = {"invalid_position", "invalid_piece_index"}
#: Model-output mistakes that a fresh, more explicit request can fix. They are
#: rejected as a whole and never executed; the retry only re-asks.
CORRECTABLE_TOOL_ERRORS = frozenset({
    "invalid_tool_count", "no_tool_call", "invalid_tool_name",
    "invalid_tool_json", "invalid_tool_arguments",
})
TOOL_ERRORS = {
    "invalid_tool_selection": "本次决策需要恰好一个有效的放置工具调用",
    "invalid_tool_count": "模型返回了多于一个工具调用",
    "invalid_tool_name": "该工具不存在",
    "no_tool_call": "模型正常结束但没有提交放置工具调用",
    "output_truncated": "模型输出预算耗尽，未生成完整工具调用",
    "context_length_exceeded": "输入与输出预算超出模型上下文长度",
    "invalid_tool_json": "工具参数不是有效 JSON",
    "invalid_tool_arguments": "工具参数校验失败",
}


class ToolDecisionError(RuntimeError):
    def __init__(self, code: str, message: str | None = None, *, count: int | None = None):
        self.code = code
        #: Number of tool calls the model actually returned, when known.
        self.count = count
        super().__init__(message or TOOL_ERRORS[code])


def place_piece_definition() -> ToolDefinition:
    return ToolDefinition(PlacePieceTool.name, PlacePieceTool.description,
                          PlacePieceArgs.model_json_schema())


def select_place_piece_call(response: LLMResponse, *, budget: int | None = None,
                            context: int | None = None) -> ToolCall:
    """Map a finished response to exactly one place_piece call, or a precise reason.

    ``length`` means the shared text/reasoning ceiling was reached; it is never a
    tool-selection failure. A context overflow can only be told apart from a pure
    budget exhaustion when the vendor reports both as ``length`` and the window
    is documented, so the prompt size is compared against that window.
    """
    if response.finish_reason == "content_filter":
        raise ProviderError("provider_refused")
    if response.finish_reason == "length":
        usage = response.usage
        if (budget is not None and context is not None and usage is not None
                and usage.input_tokens is not None and usage.input_tokens + budget > context):
            raise ToolDecisionError("context_length_exceeded")
        raise ToolDecisionError("output_truncated")
    calls = response.tool_calls
    if not calls:
        if response.finish_reason == "stop":
            raise ToolDecisionError("no_tool_call")
        raise ToolDecisionError("invalid_tool_selection")
    if len(calls) != 1:
        raise ToolDecisionError("invalid_tool_count", count=len(calls))
    call = calls[0]
    if call.name != PlacePieceTool.name:
        raise ToolDecisionError("invalid_tool_name")
    return call


def correction_feedback(error: ToolDecisionError) -> str:
    """The instruction sent with the next request after a rejected response.

    It states what was rejected, that nothing was executed, and the exact shape
    the next response must have. It never relaxes the game rules and never
    changes the reasoning effort.
    """
    if error.code == "invalid_tool_count":
        count = error.count if error.count is not None else 2
        return (f"上一次响应返回了 {count} 个工具调用，已被整条拒绝，其中没有任何动作被执行。\n"
                "本次响应必须且只能调用一次 place_piece，禁止并行调用，禁止一次提交多个方块。")
    if error.code == "no_tool_call":
        return ("上一次响应没有调用 place_piece，已被拒绝，没有执行任何动作。\n"
                "本次响应必须调用一次 place_piece，提交当前一个合法放置动作。")
    if error.code == "invalid_tool_name":
        return ("上一次响应调用了未提供的工具，已被整条拒绝，没有执行任何动作。\n"
                "本次响应只能调用一次 place_piece。")
    if error.code == "invalid_tool_json":
        return ("上一次响应的工具参数不是有效 JSON，已被拒绝，没有执行任何动作。\n"
                "本次响应必须只调用一次 place_piece，并给出完整合法的 JSON 参数。")
    return ("上一次响应的工具参数未通过校验，已被拒绝，没有执行任何动作。\n"
            "本次响应必须只调用一次 place_piece，参数为 piece_index、anchor_row、anchor_col 三个整数。")


def _unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise json.JSONDecodeError("duplicate tool argument", "", 0)
        result[key] = value
    return result


def _reject_non_json_number(_token: str):
    raise json.JSONDecodeError("invalid JSON number", "", 0)


def decode_tool_arguments(arguments: str | None):
    if type(arguments) is not str or len(arguments) > MAX_TOOL_JSON_CHARS:
        raise json.JSONDecodeError("missing or oversized tool arguments", "", 0)
    return json.loads(arguments, object_pairs_hook=_unique_keys, parse_constant=_reject_non_json_number)


class LLMAgent:
    def __init__(self, llmclient, env: GameEnvironment, *, observer: Callable | None = None,
                 control: RequestControl | None = None):
        self.provider = llmclient if isinstance(llmclient, BaseLLMProvider) else LegacyChatAdapter(llmclient)
        self.placepiecetool = PlacePieceTool(env)
        self.env = env
        self._observer = observer
        self._control = control

    def _observe(self, kind, attempt, *data, duration_ms=None):
        if self._observer is not None:
            try:
                self._observer(kind, attempt, data, duration_ms)
            except Exception:
                # Observation must never change the game decision or retry policy.
                pass

    def _output_budget(self) -> int:
        if isinstance(self.provider, BaseLLMProvider):
            config = self.provider.config
            return output_budget(config.provider_id, config.model_id, config.reasoning_effort)
        return LEGACY_BUDGET

    def _context_window(self) -> int | None:
        if isinstance(self.provider, BaseLLMProvider):
            config = self.provider.config
            return context_window(config.provider_id, config.model_id)
        return None

    def _applied_reasoning(self):
        """The reasoning parameters really sent, for the sanitized trace."""
        if isinstance(self.provider, BaseLLMProvider):
            return self.provider.reasoning_payload()
        return None

    def _correction_allowed(self, attempt: int, control: RequestControl,
                            corrections: int) -> bool:
        """Whether a rejected model response may be re-asked once more.

        The legacy Phase I adapter keeps its original semantics: a model-output
        error ends the decision there, so Phase I behaviour is unchanged.
        """
        return (not isinstance(self.provider, LegacyChatAdapter)
                and corrections < MAX_TOOL_CORRECTIONS
                and attempt < MAX_ATTEMPTS
                and control.deadline - control.clock() >= MIN_RETRY_SECONDS)

    def _request_action(self, control: RequestControl, error_feedback: str | None,
                        attempt: int, budget: int, corrections: int) -> PlacePieceArgs:
        control.remaining()
        snapshot = self.env.get_state_snapshot()
        observation = format_observation(snapshot)
        self._observe("observation", attempt, snapshot, observation)
        messages = build_messages(observation, error_feedback)
        request = LLMRequest(messages[0]["content"], messages[1]["content"],
                             (place_piece_definition(),), budget)
        if isinstance(self.provider, BaseLLMProvider):
            config = self.provider.config
            identity = (config.provider_id, config.model_id, config.reasoning_effort)
        else:
            identity = (None, self.provider.model_id, None)
        self._observe("model_request_started", attempt, identity, messages, request.tools, snapshot,
                      observation, request.max_output_tokens, self._applied_reasoning())
        started = perf_counter()
        try:
            response = self.provider.generate(request, control)
        except BaseException as error:
            code = error.code if isinstance(error, ProviderError) else "model_request_failed"
            self._observe("model_request_failed", attempt, code, duration_ms=(perf_counter() - started) * 1000)
            raise
        self._observe("model_response", attempt, response, duration_ms=response.duration_ms)
        control.remaining()
        self._observe("tool_calls", attempt, response.tool_calls)
        try:
            call = select_place_piece_call(response, budget=request.max_output_tokens,
                                           context=self._context_window())
        except ToolDecisionError as error:
            # Record the real classification. A truncated or empty completion is not a
            # tool-selection error and must never be reported as invalid_tool_selection.
            retry = (error.code in CORRECTABLE_TOOL_ERRORS
                     and self._correction_allowed(attempt, control, corrections))
            self._observe("validation", attempt, "tool_selection", None, error.code, retry)
            raise
        self._observe("validation", attempt, "tool_selection", None, None, False)

        try:
            args = decode_tool_arguments(call.arguments_json)
        except (ValueError, RecursionError):
            retry = self._correction_allowed(attempt, control, corrections)
            self._observe("validation", attempt, "json_parse", None, "invalid_tool_json", retry)
            if isinstance(self.provider, LegacyChatAdapter):
                raise
            raise ToolDecisionError("invalid_tool_json") from None
        self._observe("validation", attempt, "json_parse", None, None, False)
        try:
            validated = self.placepiecetool.validate_args(args)
        except ValidationError:
            retry = self._correction_allowed(attempt, control, corrections)
            self._observe("validation", attempt, "argument_schema", None, "invalid_tool_arguments", retry)
            if isinstance(self.provider, LegacyChatAdapter):
                raise
            raise ToolDecisionError("invalid_tool_arguments") from None
        self._observe("validation", attempt, "argument_schema",
                      (validated.piece_index, validated.anchor_row, validated.anchor_col), None, False)
        return validated

    def _retry_plan(self, error: ToolDecisionError, attempt: int, budget: int,
                    control: RequestControl, truncations: int,
                    corrections: int) -> str | None:
        """The single place that decides whether another request is allowed.

        Three causes share one attempt counter and one deadline:

        * output truncation -> at most one escalation of the output ceiling;
        * rejected model output (wrong tool count, missing call, wrong name,
          malformed arguments) -> at most two corrective re-asks that repeat the
          single-step contract;
        * game-rule rejection -> handled by ``decide`` and also bounded by
          ``MAX_ATTEMPTS``.

        A request is only dispatched while the decision deadline still has
        ``MIN_RETRY_SECONDS`` left, so no path can loop without a bound.
        """
        if attempt >= MAX_ATTEMPTS:
            return None
        if control.deadline - control.clock() < MIN_RETRY_SECONDS:
            return None
        if error.code == "output_truncated":
            if truncations < MAX_TRUNCATION_RETRIES and escalate_output_budget(budget) > budget:
                return "escalate"
            return None
        if error.code in CORRECTABLE_TOOL_ERRORS and self._correction_allowed(
                attempt, control, corrections):
            return "correct"
        return None

    def decide(self) -> tuple[PlacePieceArgs, ErrorInfo | None]:
        if self.env.get_state_snapshot().game_over:
            raise RuntimeError("游戏已经结束")

        control = self._control or RequestControl.for_seconds(DECISION_TIMEOUT)
        budget = self._output_budget()
        feedback = None
        pending_retry = None
        truncations = 0
        corrections = 0
        for attempt in range(1, MAX_ATTEMPTS + 1):
            control.remaining()
            if pending_retry is not None:
                self._observe("retry_started", attempt, attempt - 1, pending_retry)
                pending_retry = None
            try:
                args = self._request_action(control, feedback, attempt, budget, corrections)
            except ToolDecisionError as error:
                plan = self._retry_plan(error, attempt, budget, control, truncations, corrections)
                if plan is None:
                    raise
                if plan == "escalate":
                    # Same reasoning level, larger ceiling; never a new effort.
                    truncations += 1
                    budget = escalate_output_budget(budget)
                else:
                    # The whole response was rejected, so nothing was executed.
                    # The next request repeats the observation plus the exact
                    # single-step instruction; the effort and budget are kept.
                    corrections += 1
                    feedback = correction_feedback(error)
                pending_retry = error.code
                continue
            action = (args.piece_index, args.anchor_row, args.anchor_col)
            error = self.env.validate_action(action)
            code = error.code if error is not None else None
            retry = code in RETRYABLE_GAME_ERRORS and attempt < MAX_ATTEMPTS
            self._observe("validation", attempt, "game_rules", action, code, retry)
            if not retry:
                return args, error
            feedback = (f"上一次放置 action：{args.model_dump()}\n\n"
                        f"错误代码：{error.code}\n错误原因：{error.message}")
            pending_retry = code

    def execute(self, validated_args: PlacePieceArgs) -> StepResult:
        return self.placepiecetool.execute(validated_args)

    def run_game(self, on_step=None) -> list[StepResult]:
        results = []
        snapshot = self.env.get_state_snapshot()
        while not snapshot.game_over:
            step = self.play_step()
            result = step["result"]
            results.append(result)
            if on_step is not None:
                on_step({"action": step["action"], "result": result.model_dump()})
            if not result.success:
                break
            snapshot = result.state
        return results

    def play_step(self):
        args, error = self.decide()
        if error is None:
            result = self.execute(args)
        else:
            result = StepResult(
                success=False, error=error, score_gained=0, cleared_rows=[], cleared_cols=[],
                batch_refreshed=False, state=self.env.get_state_snapshot(),
            )
        return {"action": args.model_dump(), "result": result}
