import json
from threading import Event

import httpx
import pytest

from agents.llm.llm_agent import LLMAgent
from agents.llm.providers import ProviderError, RequestControl
from game.environment import GameEnvironment

from test_phase2_llm_providers import ACTION, TOOL_NAME, provider


def chat_reply(arguments: str, name=TOOL_NAME):
    return httpx.Response(200, json={"choices": [{
        "finish_reason": "tool_calls",
        "message": {"tool_calls": [{"id": "call_1", "function": {"name": name, "arguments": arguments}}]},
    }]})


def test_agent_retries_game_rules_without_mutating_snapshot():
    calls = []
    env = GameEnvironment(seed=6)
    env.game_state.available_pieces = [[(0, 0)], None, None]
    before = env.get_state_snapshot(), env.piecegenerator.rng.getstate()

    def respond(outgoing):
        calls.append(json.loads(outgoing.content))
        return chat_reply(json.dumps({**ACTION, "piece_index": 1 if len(calls) == 1 else 0}))

    instance = provider("deepseek", "deepseek-flash", respond, reasoning_effort="off")
    args, error = LLMAgent(instance, env).decide()
    assert error is None and args.model_dump() == ACTION
    assert "invalid_piece_index" in calls[1]["messages"][1]["content"]
    assert len(calls[1]["messages"]) == 2
    assert (env.get_state_snapshot(), env.piecegenerator.rng.getstate()) == before


@pytest.mark.parametrize("cancel", [True, False])
def test_agent_stops_before_dispatch_after_cancellation_or_deadline(cancel):
    cancelled = Event()
    if cancel:
        cancelled.set()
    control = RequestControl(RequestControl.for_seconds(5 if cancel else -1).deadline, cancelled.is_set)
    instance = provider("deepseek", "deepseek-flash", lambda _: pytest.fail("dispatched after termination"))
    agent = LLMAgent(instance, GameEnvironment(seed=6), control=control)
    with pytest.raises(ProviderError) as error:
        agent.decide()
    assert error.value.code == ("cancelled" if cancel else "decision_timeout")


@pytest.mark.parametrize(("arguments", "name", "code"), [
    ("{}", "wrong", "invalid_tool_name"),
    ("{bad", TOOL_NAME, "invalid_tool_json"),
    (json.dumps({**ACTION, "anchor_col": True}), TOOL_NAME, "invalid_tool_arguments"),
    ('{"piece_index":0,"anchor_row":1,"anchor_col":2,"anchor_col":3}', TOOL_NAME, "invalid_tool_json"),
])
def test_invalid_model_suggestion_is_classified_and_corrected_until_bounded(arguments, name, code):
    calls = []

    def respond(outgoing):
        calls.append(json.loads(outgoing.content))
        return chat_reply(arguments, name)

    instance = provider("deepseek", "deepseek-flash", respond)
    agent = LLMAgent(instance, GameEnvironment(seed=6))
    with pytest.raises(RuntimeError) as error:
        agent.decide()
    assert error.value.code == code
    # Two corrective re-asks, then the same failure terminates the decision.
    assert len(calls) == 3
    assert all("【上次动作失败信息】" in call["messages"][1]["content"] for call in calls[1:])
    # The correction never changes the reasoning effort or the output budget.
    assert {call["max_tokens"] for call in calls} == {16384}
