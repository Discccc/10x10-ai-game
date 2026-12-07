import json
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from pydantic import ValidationError

from agents.llm.llm_agent import LLMAgent
from agents.llm.tools.schemas import PlacePieceArgs
from game.environment import GameEnvironment
from game.schemas import ErrorInfo


def tool_response(arguments, name="place_piece"):
    call = SimpleNamespace(function=SimpleNamespace(name=name, arguments=arguments))
    choice = SimpleNamespace(
        finish_reason="tool_calls", message=SimpleNamespace(tool_calls=[call])
    )
    return SimpleNamespace(choices=[choice])


def action_response(piece_index, row, col):
    return tool_response(json.dumps({
        "piece_index": piece_index, "anchor_row": row, "anchor_col": col
    }))


def make_agent(*responses):
    env = GameEnvironment(seed=6)
    env.game_state.available_pieces = [[(0, 0)], [(0, 0), (0, 1)], None]
    env.game_state.board.grid[0, 0] = 1
    client = Mock()
    client.chat.side_effect = responses
    return LLMAgent(client, env), client, env


def game_fingerprint(env):
    return env.get_state_snapshot(), env.piecegenerator.rng.getstate()


def request_text(client, index):
    return client.chat.call_args_list[index].kwargs["messages"][-1]["content"]


def test_first_attempt_success():
    agent, client, env = make_agent(action_response(0, 0, 1))
    before = game_fingerprint(env)

    args, error = agent.decide()

    assert args == PlacePieceArgs(piece_index=0, anchor_row=0, anchor_col=1)
    assert error is None
    assert client.chat.call_count == 1
    assert game_fingerprint(env) == before


def test_retry_then_success():
    agent, client, env = make_agent(
        action_response(0, 0, 0), action_response(0, 0, 1)
    )
    before = game_fingerprint(env)
    rejection = env.validate_action((0, 0, 0))
    assert isinstance(rejection, ErrorInfo)
    assert rejection.code == "invalid_position"

    args, error = agent.decide()

    assert args == PlacePieceArgs(piece_index=0, anchor_row=0, anchor_col=1)
    assert error is None
    assert client.chat.call_count == 2
    assert "【上次动作失败信息】" not in request_text(client, 0)
    feedback = request_text(client, 1)
    assert "上一次放置 action：{'piece_index': 0, 'anchor_row': 0, 'anchor_col': 0}" in feedback
    assert f"错误代码：{rejection.code}" in feedback
    assert f"错误原因：{rejection.message}" in feedback
    assert game_fingerprint(env) == before


def test_three_attempts_all_failed():
    agent, client, env = make_agent(
        action_response(0, 0, 0),
        action_response(2, 1, 1),
        action_response(1, 0, 9),
    )
    before = game_fingerprint(env)
    expected_error = env.validate_action((1, 0, 9))
    assert isinstance(expected_error, ErrorInfo)
    assert expected_error.code == "invalid_position"

    args, error = agent.decide()

    assert args == PlacePieceArgs(piece_index=1, anchor_row=0, anchor_col=9)
    assert error == expected_error
    assert client.chat.call_count == 3
    second_feedback = request_text(client, 1)
    assert "上一次放置 action：{'piece_index': 0, 'anchor_row': 0, 'anchor_col': 0}" in second_feedback
    assert "错误代码：invalid_position" in second_feedback
    third_feedback = request_text(client, 2)
    assert "上一次放置 action：{'piece_index': 2, 'anchor_row': 1, 'anchor_col': 1}" in third_feedback
    assert "错误代码：invalid_piece_index" in third_feedback
    assert "错误代码：invalid_position" not in third_feedback
    assert game_fingerprint(env) == before


def test_non_retryable_error():
    agent, client, env = make_agent(tool_response("{}", name="unknown_tool"))
    before = game_fingerprint(env)

    with pytest.raises(RuntimeError, match="该工具不存在"):
        agent.decide()

    assert client.chat.call_count == 1
    assert game_fingerprint(env) == before


@pytest.mark.parametrize(
    ("arguments", "error_type"),
    [
        pytest.param("{broken", json.JSONDecodeError, id="invalid-json"),
        pytest.param(
            '{"piece_index": 0, "anchor_row": 0, "anchor_col": true}',
            ValidationError,
            id="invalid-argument-type",
        ),
    ],
)
def test_invalid_tool_arguments_stop_without_retry(arguments, error_type):
    agent, client, env = make_agent(tool_response(arguments))
    before = game_fingerprint(env)

    with pytest.raises(error_type) as exc:
        agent.decide()

    if error_type is ValidationError:
        rejection, = exc.value.errors()
        assert rejection["loc"] == ("anchor_col",)
        assert rejection["type"] == "int_type"
    assert client.chat.call_count == 1
    assert game_fingerprint(env) == before


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
