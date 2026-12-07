"""MM-P2-FIX-01: output budget, truncation classification and bounded retry."""
import json
from threading import Event

import httpx
import pytest
from fastapi.testclient import TestClient

from agents.llm import providers
from agents.llm.budget import (
    LEGACY_BUDGET, MAX_OUTPUT_TOKENS, context_window, escalate_output_budget,
    output_budget, request_timeout,
)
from agents.llm.llm_agent import LLMAgent, select_place_piece_call
from agents.llm.providers import LLMRequest, LLMResponse, ProviderError, RequestControl, UsageMetadata
from api import web_game_api
from game.environment import GameEnvironment
from test_phase2_llm_agent import chat_reply
from test_phase2_llm_api import admit, await_terminal, mock_app, open_game, trace
from test_phase2_llm_providers import ACTION, TOOL_NAME, provider


def truncated_reply(reasoning=4096, calls=None, content=""):
    """A DeepSeek thinking reply that spent the whole ceiling on reasoning."""
    message = {"content": content, "reasoning_content": "…" * 8}
    if calls is not None:
        message["tool_calls"] = calls
    return httpx.Response(200, json={
        "choices": [{"finish_reason": "length", "message": message}],
        "usage": {"prompt_tokens": 1582, "completion_tokens": reasoning,
                  "total_tokens": 1582 + reasoning,
                  "completion_tokens_details": {"reasoning_tokens": reasoning}},
    })


def partial_call(arguments='{"piece_index":0,"anchor_row":2'):
    return [{"id": "call_partial", "function": {"name": TOOL_NAME, "arguments": arguments}}]


# --- budget policy ---------------------------------------------------------------

@pytest.mark.parametrize(("effort", "expected"), [
    (None, 16384), ("off", 4096), ("low", 8192), ("high", 16384), ("max", 32768),
])
def test_deepseek_budget_follows_reasoning_effort(effort, expected):
    assert output_budget("deepseek", "deepseek-flash", effort) == expected


@pytest.mark.parametrize(("provider_id", "model", "effort", "expected"), [
    ("openai", "gpt-5-mini", "high", 16384),
    ("openai", "gpt-5-mini", None, 16384),
    ("openai", "gpt-4.1-mini", None, 16384),
    ("anthropic", "claude-sonnet-4-6", "low", 8192),
    ("anthropic", "claude-sonnet-4-6", None, 8192),
    ("google", "gemini-3.6-flash", "minimal", 4096),
    ("qwen", "qwen3.6-plus", "on", 16384),
    ("qwen", "qwen3.6-plus", "off", 4096),
    ("kimi", "kimi-k2.5", None, 8192),
    ("glm", "glm-5.2", "on", 16384),
    ("doubao", "doubao-seed-2-1-pro-260915", "high", 16384),
    ("custom", "org/model", None, 4096),
    ("deepseek", "hand-typed-model", None, 16384),
    ("unknown-provider", "x", None, LEGACY_BUDGET),
])
def test_budget_table_is_per_provider(provider_id, model, effort, expected):
    assert output_budget(provider_id, model, effort) == expected


def test_budget_escalation_is_bounded_and_timeout_is_bounded():
    assert escalate_output_budget(4096) == 8192
    assert escalate_output_budget(16384) == 32768
    assert escalate_output_budget(MAX_OUTPUT_TOKENS) == MAX_OUTPUT_TOKENS
    assert request_timeout(4096) == pytest.approx(37.3, abs=0.1)
    assert request_timeout(32768) == 90.0
    assert request_timeout(1024) == 30.0


def test_context_window_is_only_reported_where_documented():
    assert context_window("deepseek", "deepseek-flash") == 1_000_000
    assert context_window("openai", "gpt-5-mini") is None


# --- request payloads ------------------------------------------------------------

@pytest.mark.parametrize(("effort", "limit", "thinking"), [
    ("off", 4096, {"type": "disabled"}),
    ("low", 8192, {"type": "enabled"}),
    ("high", 16384, {"type": "enabled"}),
    ("max", 32768, {"type": "enabled"}),
])
def test_deepseek_sends_effort_with_matching_budget(effort, limit, thinking):
    seen = {}

    def respond(outgoing):
        seen.update(json.loads(outgoing.content))
        return chat_reply(json.dumps(ACTION))

    agent = LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort=effort),
                     GameEnvironment(seed=6))
    agent.decide()
    assert seen["max_tokens"] == limit
    assert seen["thinking"] == thinking
    assert ("reasoning_effort" in seen) is (effort != "off")


def test_none_disables_thinking_without_reasoning_parameters():
    seen = {}

    def respond(outgoing):
        seen.update(json.loads(outgoing.content))
        return chat_reply(json.dumps(ACTION))

    LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="off"),
             GameEnvironment(seed=6)).decide()
    assert seen["thinking"] == {"type": "disabled"}
    assert "reasoning_effort" not in seen
    assert seen["max_tokens"] == 4096


@pytest.mark.parametrize(("provider_id", "model", "effort", "field", "expected"), [
    ("openai", "gpt-5-mini", "high", "max_output_tokens", 16384),
    ("anthropic", "claude-sonnet-4-6", "medium", "max_tokens", 16384),
    ("google", "gemini-3.6-flash", "low", "maxOutputTokens", 8192),
])
def test_other_protocols_receive_the_resolved_budget(provider_id, model, effort, field, expected):
    seen = {}

    def respond(outgoing):
        seen.update(json.loads(outgoing.content))
        if provider_id == "openai":
            return httpx.Response(200, json={"status": "completed", "output": [
                {"type": "function_call", "name": TOOL_NAME, "call_id": "c1", "arguments": json.dumps(ACTION)},
            ]})
        if provider_id == "anthropic":
            return httpx.Response(200, json={"stop_reason": "tool_use", "content": [
                {"type": "tool_use", "name": TOOL_NAME, "id": "t1", "input": ACTION},
            ]})
        return httpx.Response(200, json={"candidates": [{"finishReason": "STOP", "content": {"parts": [
            {"functionCall": {"name": TOOL_NAME, "args": ACTION}},
        ]}}]})

    LLMAgent(provider(provider_id, model, respond, reasoning_effort=effort),
             GameEnvironment(seed=6)).decide()
    if provider_id == "google":
        assert seen["generationConfig"][field] == expected
    else:
        assert seen[field] == expected


def test_custom_endpoint_keeps_its_legacy_budget_and_no_reasoning_parameters():
    config = providers.resolve_config("custom", "org/model", "synthetic-http-fixture",
                                      base_url="https://gateway.example/v1", allow_custom_endpoint=True)
    instance = providers.create_provider(config)
    assert instance.reasoning_payload() == {}
    assert output_budget(config.provider_id, config.model_id, config.reasoning_effort) == 4096
    path, body = instance._encode(LLMRequest("rules", "board", ()))
    assert path == "chat/completions" and body["max_tokens"] == 4096
    assert not {"thinking", "reasoning_effort", "enable_thinking"} & set(body)


# --- response classification -----------------------------------------------------

def _response(finish, calls=(), input_tokens=1582, output_tokens=4096):
    return LLMResponse(None, None, finish, calls, UsageMetadata(input_tokens, output_tokens), 1.0, {})


def test_truncation_is_not_reported_as_tool_selection():
    with pytest.raises(Exception) as error:
        select_place_piece_call(_response("length"), budget=4096, context=1_000_000)
    assert error.value.code == "output_truncated"


def test_truncation_with_incomplete_call_is_rejected_before_execution():
    response = _response("length", (providers.ToolCall(TOOL_NAME, '{"piece_index":0,"anchor_row":2'),))
    with pytest.raises(Exception) as error:
        select_place_piece_call(response, budget=4096, context=1_000_000)
    assert error.value.code == "output_truncated"


def test_context_overflow_is_distinguished_when_the_window_is_known():
    with pytest.raises(Exception) as error:
        select_place_piece_call(_response("length", input_tokens=990_000), budget=32768, context=1_000_000)
    assert error.value.code == "context_length_exceeded"


def test_finished_without_tool_call_is_not_a_selection_error():
    with pytest.raises(Exception) as error:
        select_place_piece_call(_response("stop", output_tokens=12), budget=4096, context=None)
    assert error.value.code == "no_tool_call"


def test_tool_name_and_count_are_reported_separately():
    with pytest.raises(Exception) as count:
        select_place_piece_call(_response("tool_calls", (providers.ToolCall(TOOL_NAME, "{}"),
                                                        providers.ToolCall(TOOL_NAME, "{}"))), budget=4096)
    assert count.value.code == "invalid_tool_count"
    with pytest.raises(Exception) as name:
        select_place_piece_call(_response("tool_calls", (providers.ToolCall("other_tool", "{}"),)), budget=4096)
    assert name.value.code == "invalid_tool_name"


# --- agent behaviour -------------------------------------------------------------

def test_full_reasoning_truncation_keeps_the_board_untouched():
    env = GameEnvironment(seed=6)
    before = env.get_state_snapshot()
    calls = []

    def respond(outgoing):
        calls.append(json.loads(outgoing.content))
        return truncated_reply()

    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"), env).decide()
    assert error.value.code == "output_truncated"
    assert env.get_state_snapshot() == before


def test_truncated_decision_retries_once_with_an_escalated_budget():
    budgets = []

    def respond(outgoing):
        budgets.append(json.loads(outgoing.content)["max_tokens"])
        return truncated_reply() if len(budgets) == 1 else chat_reply(json.dumps(ACTION))

    args, error = LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"),
                           GameEnvironment(seed=6)).decide()
    assert error is None and args.model_dump() == ACTION
    assert budgets == [8192, 16384]


def test_truncation_retry_is_bounded_to_one_escalation():
    budgets = []

    def respond(outgoing):
        budgets.append(json.loads(outgoing.content)["max_tokens"])
        return truncated_reply()

    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"),
                 GameEnvironment(seed=6)).decide()
    assert error.value.code == "output_truncated"
    assert budgets == [8192, 16384]


def test_no_tool_call_is_corrected_and_bounded():
    calls = []

    def respond(outgoing):
        calls.append(json.loads(outgoing.content))
        return httpx.Response(200, json={
            "choices": [{"finish_reason": "stop", "message": {"content": "I will place it later."}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 8, "total_tokens": 18},
        })

    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond), GameEnvironment(seed=6)).decide()
    assert error.value.code == "no_tool_call"
    # Two corrective re-asks with an explicit single-call instruction, then stop.
    assert len(calls) == 3
    assert all("【上次动作失败信息】" in call["messages"][1]["content"] for call in calls[1:])
    assert all("必须调用一次 place_piece" in call["messages"][1]["content"] for call in calls[1:])


def test_retry_is_skipped_when_the_deadline_cannot_fit_another_request():
    calls = []

    def respond(outgoing):
        calls.append(outgoing)
        return truncated_reply()

    control = RequestControl(RequestControl.for_seconds(10).deadline)
    with pytest.raises(RuntimeError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"),
                 GameEnvironment(seed=6), control=control).decide()
    assert error.value.code == "output_truncated"
    assert len(calls) == 1


def test_cancellation_between_attempts_stops_the_retry():
    cancelled = Event()
    calls = []

    def respond(outgoing):
        calls.append(outgoing)
        cancelled.set()
        return truncated_reply()

    control = RequestControl(RequestControl.for_seconds(60).deadline, cancelled.is_set)
    with pytest.raises(ProviderError) as error:
        LLMAgent(provider("deepseek", "deepseek-flash", respond, reasoning_effort="low"),
                 GameEnvironment(seed=6), control=control).decide()
    assert error.value.code == "cancelled"
    assert len(calls) == 1


def test_successful_decision_commits_exactly_one_piece():
    env = GameEnvironment(seed=6)
    agent = LLMAgent(provider("deepseek", "deepseek-flash", lambda _: chat_reply(json.dumps(ACTION))), env)
    args, error = agent.decide()
    assert error is None
    result = agent.execute(args)
    assert result.success
    used = [piece for piece in env.get_state_snapshot().available_pieces if piece is None]
    assert len(used) == 1


# --- trace observability ---------------------------------------------------------

def tool_reply_with_usage(prompt=1600, completion=13):
    return httpx.Response(200, json={
        "choices": [{"finish_reason": "tool_calls", "message": {"tool_calls": [
            {"id": "call_1", "function": {"name": TOOL_NAME, "arguments": json.dumps(ACTION)}},
        ]}}],
        "usage": {"prompt_tokens": prompt, "completion_tokens": completion,
                  "total_tokens": prompt + completion},
    })


def test_trace_records_budget_reasoning_truncation_and_totals():
    replies = []

    def respond(outgoing):
        replies.append(json.loads(outgoing.content))
        return truncated_reply() if len(replies) == 1 else tool_reply_with_usage()

    with TestClient(mock_app(respond)) as client:
        game = open_game(client, {"provider_id": "deepseek", "model_id": "deepseek-flash",
                                  "reasoning_effort": "low"})
        decision_path = admit(client, game)
        decision = await_terminal(client, decision_path, game)
        assert decision["status"] == "ready"
        events = client.get(decision_path + "/events", params={"lifecycle_id": game["lifecycle_id"]})
        assert events.status_code == 200
        payloads = events.json()["events"]

    request = next(e["payload"] for e in payloads if e["type"] == "model_request_started")
    assert request["max_output_tokens"] == 8192
    assert request["reasoning_effort"] == "low"
    assert "thinking.type=enabled" in request["applied_reasoning"]
    assert "reasoning_effort=low" in request["applied_reasoning"]

    responses = [e["payload"] for e in payloads if e["type"] == "model_response"]
    assert [item["truncated"] for item in responses] == [True, False]
    assert responses[0]["finish_reason"] == "length"
    assert responses[0]["usage"]["completion_tokens"] == 4096
    assert responses[0]["usage"]["reasoning_tokens"] == 4096

    retries = [e for e in payloads if e["type"] == "retry_started"]
    assert len(retries) == 1 and retries[0]["payload"]["failure"]["code"] == "output_truncated"

    ready = next(e["payload"] for e in payloads if e["type"] == "decision_ready")
    assert ready["attempts"] == 2
    assert ready["usage_totals"]["completion_tokens"] == 4096 + 13
    assert replies[1]["max_tokens"] == 16384


def test_trace_never_exposes_credentials_or_headers():
    with TestClient(mock_app(lambda _: chat_reply(json.dumps(ACTION)))) as client:
        game = open_game(client, {"provider_id": "deepseek", "model_id": "deepseek-flash"})
        decision_path = admit(client, game)
        await_terminal(client, decision_path, game)
        body = client.get(decision_path + "/events", params={"lifecycle_id": game["lifecycle_id"]}).text
    assert "synthetic-http-fixture" not in body and "authorization" not in body.lower()


def test_failed_decision_keeps_state_version_unchanged():
    def respond(_):
        return truncated_reply()

    with TestClient(mock_app(respond)) as client:
        game = open_game(client, {"provider_id": "deepseek", "model_id": "deepseek-flash",
                                  "reasoning_effort": "max"})
        decision_path = admit(client, game)
        decision = await_terminal(client, decision_path, game)
        current = client.get(f"/api/games/{game['game_id']}", params={"lifecycle_id": game["lifecycle_id"]}).json()
    assert decision["status"] == "failed"
    assert decision["failure"]["code"] == "output_truncated"
    assert current["state_version"] == game["state_version"]
    assert current["state"]["board"] == game["state"]["board"]
