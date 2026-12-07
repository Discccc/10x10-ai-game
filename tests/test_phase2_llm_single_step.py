"""MM-P2-FIX-02: single-step decision contract, tool-call policy and bounded correction.

The online failure was a DeepSeek LOW decision that returned two place_piece
calls (slot=1/row=0/col=2 and slot=2/row=0/col=3). The response validator
rejected it correctly, but nothing re-asked, so the first attempt terminated the
decision. These tests pin the contract, the vendor controls and the retry bound.
"""
import json
from threading import Event

import httpx
import pytest
from fastapi.testclient import TestClient

from agents.llm import providers
from agents.llm.llm_agent import (
    MAX_ATTEMPTS, MAX_TOOL_CORRECTIONS, LLMAgent, correction_feedback, select_place_piece_call,
)
from agents.llm.prompts import SYSTEM_PROMPT, build_messages
from agents.llm.providers import LLMRequest, LLMResponse, ProviderError, RequestControl, ToolDefinition
from agents.llm.tool_policy import tool_call_policy
from agents.llm.tools.place_piece import PlacePieceTool
from api import web_game_api  # noqa: F401  (keeps the app import path warm for the trace tests)
from game.environment import GameEnvironment
from test_phase2_llm_agent import chat_reply
from test_phase2_llm_api import admit, await_terminal, mock_app, open_game
from test_phase2_llm_providers import ACTION, TOOL_NAME, provider


def calls_reply(count, arguments=None, finish="tool_calls", completion=371):
    arguments = json.dumps(ACTION) if arguments is None else arguments
    message = {"tool_calls": [
        {"id": f"call_{index}", "function": {"name": TOOL_NAME, "arguments": arguments}}
        for index in range(count)
    ]} if count else {"content": "no call"}
    return httpx.Response(200, json={
        "choices": [{"finish_reason": finish, "message": message}],
        "usage": {"prompt_tokens": 1528, "completion_tokens": completion,
                  "total_tokens": 1528 + completion,
                  "completion_tokens_details": {"reasoning_tokens": 233}},
    })


# --- prompt and tool definition contract -----------------------------------------

def test_system_prompt_states_the_single_step_contract_first():
    contract = SYSTEM_PROMPT.split("# 一、游戏规则")[0]
    assert "单步决策契约" in contract
    assert "每次模型请求只对应一次决策" in contract
    assert "必须且只能调用一次 place_piece" in contract
    assert "禁止并行调用" in contract
    assert "禁止连续提交" in contract
    assert "等待系统返回更新后的棋盘" in contract


def test_prompt_no_longer_invites_a_whole_batch_in_one_response():
    assert "玩家可以自由选择当前批次三个方块的放置顺序" not in SYSTEM_PROMPT
    # Planning is allowed, but only the first step may be emitted.
    assert "可以推演不同放置顺序可能产生的影响" in SYSTEM_PROMPT
    assert "本次响应只提交推演中的第一个动作" in SYSTEM_PROMPT


def test_tool_description_carries_the_single_call_constraint():
    description = PlacePieceTool.description
    assert "只能调用本工具一次" in description
    assert "禁止并行调用" in description
    assert "禁止在一次响应中连续提交多个方块" in description


def test_tool_definition_sent_to_the_vendor_contains_the_constraint():
    seen = {}

    def respond(outgoing):
        seen.update(json.loads(outgoing.content))
        return chat_reply(json.dumps(ACTION))

    LLMAgent(provider("deepseek", "deepseek-flash", respond), GameEnvironment(seed=6)).decide()
    function = seen["tools"][0]["function"]
    assert function["name"] == TOOL_NAME
    assert "只能调用本工具一次" in function["description"]


def test_correction_feedback_is_explicit_about_rejection_and_next_shape():
    error = select_place_piece_call  # keep the import used for the type check below
    assert error is not None
    from agents.llm.llm_agent import ToolDecisionError
    text = correction_feedback(ToolDecisionError("invalid_tool_count", count=2))
    assert "2 个工具调用" in text and "没有任何动作被执行" in text
    assert "只能调用一次 place_piece" in text
    no_call = correction_feedback(ToolDecisionError("no_tool_call"))
    assert "没有调用 place_piece" in no_call and "必须调用一次" in no_call


# --- vendor tool-calling policy --------------------------------------------------

def _body(provider_id, model, effort=None):
    config = providers.resolve_config(provider_id, model, "synthetic-http-fixture",
                                      reasoning_effort=effort)
    instance = providers.create_provider(config)
    tool = ToolDefinition(TOOL_NAME, PlacePieceTool.description, PlacePieceTool.args_schema.model_json_schema())
    return instance._encode(LLMRequest("rules", "board", (tool,)))[1]


def test_deepseek_thinking_never_sends_a_forced_choice():
    for effort in (None, "low", "high", "max"):
        body = _body("deepseek", "deepseek-flash", effort)
        assert body["tool_choice"] == "auto"
        # Thinking mode rejects required/named choice with HTTP 400, and no
        # single-call switch is documented for this vendor.
        assert "parallel_tool_calls" not in body


def test_deepseek_without_thinking_uses_the_documented_forced_choice():
    body = _body("deepseek", "deepseek-flash", "off")
    assert body["thinking"] == {"type": "disabled"}
    assert body["tool_choice"] == "required"


def test_only_documented_vendors_receive_a_parallel_switch():
    assert _body("openai", "gpt-5-mini", "medium")["parallel_tool_calls"] is False
    assert _body("doubao", "doubao-seed-2-1-pro-260915", "high")["parallel_tool_calls"] is False
    anthropic = _body("anthropic", "claude-sonnet-4-6", "medium")
    assert anthropic["tool_choice"] == {"type": "auto", "disable_parallel_tool_use": True}
    # No verified switch: the request must not invent one.
    for provider_id, model, effort in (
        ("deepseek", "deepseek-flash", "high"),
        ("qwen", "qwen3.6-plus", "on"),
        ("kimi", "kimi-k2.5", "on"),
        ("glm", "glm-5.2", "on"),
    ):
        assert "parallel_tool_calls" not in _body(provider_id, model, effort)
    google = _body("google", "gemini-3.6-flash", "low")
    assert google["toolConfig"]["functionCallingConfig"]["mode"] == "AUTO"


def test_policy_never_changes_the_selected_reasoning_effort():
    for provider_id, model, effort in (
        ("deepseek", "deepseek-flash", "low"),
        ("deepseek", "deepseek-flash", "high"),
        ("anthropic", "claude-sonnet-4-6", "medium"),
    ):
        policy = tool_call_policy(provider_id, effort)
        assert policy.choice == "auto"
        body = _body(provider_id, model, effort)
        assert body.get("reasoning_effort") == effort or "reasoning" in body or "thinking" in body


# --- response validation ---------------------------------------------------------

def _response(finish, calls=()):
    return LLMResponse(None, None, finish, calls, None, 1.0, {})


@pytest.mark.parametrize("count", [2, 3, 5])
def test_more_than_one_call_is_rejected_with_its_real_count(count):
    calls = tuple(providers.ToolCall(TOOL_NAME, json.dumps(ACTION)) for _ in range(count))
    with pytest.raises(Exception) as error:
        select_place_piece_call(_response("tool_calls", calls), budget=8192)
    assert error.value.code == "invalid_tool_count"
    assert error.value.count == count


def test_zero_calls_and_one_call_are_classified_separately():
    with pytest.raises(Exception) as none:
        select_place_piece_call(_response("stop"), budget=8192)
    assert none.value.code == "no_tool_call"
    single = select_place_piece_call(
        _response("tool_calls", (providers.ToolCall(TOOL_NAME, json.dumps(ACTION)),)), budget=8192)
    assert single.name == TOOL_NAME


# --- agent correction loop -------------------------------------------------------

def test_single_call_is_accepted_without_any_retry():
    requests = []

    def respond(outgoing):
        requests.append(json.loads(outgoing.content))
        return calls_reply(1)

    env = GameEnvironment(seed=6)
    agent = LLMAgent(provider("deepseek", "deepseek-flash", respond), env)
    args, error = agent.decide()
    assert error is None and args.model_dump() == ACTION
    assert len(requests) == 1


def test_double_call_is_rejected_then_corrected_with_a_fresh_single_call():
    requests = []

    def respond(outgoing):
        requests.append(json.loads(outgoing.content))
        return calls_reply(2) if len(requests) == 1 else calls_reply(1)

    env = GameEnvironment(seed=6)
    before = env.get_state_snapshot()
    agent = LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"), env)
    args, error = agent.decide()
    assert error is None and args.model_dump() == ACTION
    # Nothing was executed while the response was rejected.
    assert env.get_state_snapshot() == before
    assert len(requests) == 2
    assert "2 个工具调用" in requests[1]["messages"][1]["content"]
    # The correction keeps the reasoning effort and the output budget.
    assert requests[0]["max_tokens"] == requests[1]["max_tokens"] == 8192
    assert requests[0]["thinking"] == requests[1]["thinking"] == {"type": "enabled"}
    assert requests[0]["reasoning_effort"] == requests[1]["reasoning_effort"] == "low"


def test_many_calls_are_all_rejected_and_never_executed():
    requests = []

    def respond(outgoing):
        requests.append(json.loads(outgoing.content))
        return calls_reply(5)

    env = GameEnvironment(seed=6)
    before = env.get_state_snapshot()
    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"), env).decide()
    assert error.value.code == "invalid_tool_count"
    assert error.value.count == 5
    assert len(requests) == MAX_ATTEMPTS
    assert env.get_state_snapshot() == before


def test_consecutive_correction_failures_stop_at_the_attempt_bound():
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        return calls_reply(2)

    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond), GameEnvironment(seed=6)).decide()
    assert error.value.code == "invalid_tool_count"
    assert len(requests) == MAX_ATTEMPTS == MAX_TOOL_CORRECTIONS + 1


def test_correction_and_truncation_share_one_attempt_budget():
    requests = []

    def respond(outgoing):
        requests.append(json.loads(outgoing.content))
        if len(requests) == 1:
            return httpx.Response(200, json={
                "choices": [{"finish_reason": "length", "message": {"content": ""}}],
                "usage": {"prompt_tokens": 1500, "completion_tokens": 8192, "total_tokens": 9692,
                          "completion_tokens_details": {"reasoning_tokens": 8192}},
            })
        return calls_reply(2)

    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"),
                 GameEnvironment(seed=6)).decide()
    assert error.value.code == "invalid_tool_count"
    # 1 truncation + 1 escalation + 1 correction == the 3 attempt ceiling.
    assert len(requests) == MAX_ATTEMPTS
    assert [request["max_tokens"] for request in requests] == [8192, 16384, 16384]


def test_cancellation_between_corrections_stops_the_loop():
    cancelled = Event()
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        cancelled.set()
        return calls_reply(2)

    control = RequestControl(RequestControl.for_seconds(60).deadline, cancelled.is_set)
    with pytest.raises(ProviderError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond), GameEnvironment(seed=6),
                 control=control).decide()
    assert error.value.code == "cancelled"
    assert len(requests) == 1


def test_correction_is_skipped_when_the_deadline_cannot_fit_another_request():
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        return calls_reply(2)

    control = RequestControl(RequestControl.for_seconds(5).deadline)
    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond), GameEnvironment(seed=6),
                 control=control).decide()
    assert error.value.code == "invalid_tool_count"
    assert len(requests) == 1


def test_successful_correction_commits_exactly_one_piece():
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        return calls_reply(2) if len(requests) == 1 else calls_reply(1)

    env = GameEnvironment(seed=6)
    agent = LLMAgent(provider("deepseek", "deepseek-flash", respond), env)
    step = agent.play_step()
    assert step["result"].success
    used = [piece for piece in env.get_state_snapshot().available_pieces if piece is None]
    assert len(used) == 1


def test_rejected_response_leaves_the_board_and_rng_untouched():
    env = GameEnvironment(seed=6)
    before, rng_before = env.get_state_snapshot(), env.piecegenerator.rng.getstate()

    with pytest.raises(RuntimeError):
        LLMAgent(provider("deepseek", "deepseek-flash", lambda _: calls_reply(2)), env).decide()
    assert env.get_state_snapshot() == before
    assert env.piecegenerator.rng.getstate() == rng_before


# --- trace observability ---------------------------------------------------------

def test_trace_shows_call_count_rejection_reason_and_correction():
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        return calls_reply(2) if len(requests) == 1 else calls_reply(1, completion=97)

    with TestClient(mock_app(respond)) as client:
        game = open_game(client, {"provider_id": "deepseek", "model_id": "deepseek-flash",
                                  "reasoning_effort": "low"})
        decision_path = admit(client, game)
        decision = await_terminal(client, decision_path, game)
        assert decision["status"] == "ready"
        events = client.get(decision_path + "/events",
                            params={"lifecycle_id": game["lifecycle_id"]}).json()["events"]

    responses = [event["payload"] for event in events if event["type"] == "model_response"]
    assert [item["tool_call_count"] for item in responses] == [2, 1]
    assert [item["truncated"] for item in responses] == [False, False]

    rejections = [event["payload"] for event in events
                  if event["type"] == "validation" and event["payload"]["outcome"] == "rejected"]
    assert len(rejections) == 1
    assert rejections[0]["stage"] == "tool_selection"
    assert rejections[0]["failure"]["code"] == "invalid_tool_count"
    assert rejections[0]["retry_allowed"] is True

    retries = [event["payload"] for event in events if event["type"] == "retry_started"]
    assert len(retries) == 1
    assert retries[0]["failure"]["code"] == "invalid_tool_count"

    ready = next(event["payload"] for event in events if event["type"] == "decision_ready")
    assert ready["attempts"] == 2
    assert ready["usage_totals"]["completion_tokens"] == 371 + 97
