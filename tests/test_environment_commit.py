from unittest.mock import Mock

import pytest

import game.environment as module
from game.environment import GameEnvironment


@pytest.mark.parametrize("fault", ["rules", "snapshot", "result"])
def test_T10_third_slot_failure_preserves_live_rng(monkeypatch, fault):
    env = GameEnvironment(42)
    env.game_state.available_pieces[:2] = [None, None]
    action = env.get_legal_actions(env.game_state)[0]
    old_state, old_generator = env.game_state, env.piecegenerator
    before = env.get_state_snapshot()
    rng = old_generator.rng.getstate()
    execute = env._execute_action
    calls = []

    def instrument(state, generator, move):
        result = execute(state, generator, move)
        calls.append(move)
        assert result[-1] and generator.rng.getstate() != rng
        if fault == "rules":
            raise ValueError("fault after refresh")
        return result

    with monkeypatch.context() as m:
        m.setattr(env, "_execute_action", instrument)
        if fault == "snapshot":
            m.setattr(env, "_snapshot_from_state", Mock(side_effect=ValueError()))
        if fault == "result":
            m.setattr(module, "StepResult", Mock(side_effect=ValueError()))
        with pytest.raises(ValueError):
            env.step(action)
    assert calls == [action]
    assert env.game_state is old_state and env.piecegenerator is old_generator
    assert env.get_state_snapshot() == before and env.piecegenerator.rng.getstate() == rng


@pytest.mark.parametrize("over,action,code", [
    (True, (), "game_already_over"), (False, [0, 0, 0], "invalid_action_format"),
    (False, (0,), "invalid_action_format"), (False, (True, 0, 0), "invalid_action_type"),
    (False, (3, 99, 99), "invalid_piece_index"), (False, (0, 10, 10), "invalid_position")
])
def test_T13_rule_order_and_failure_result(over, action, code):
    env = GameEnvironment(9)
    env.game_state.game_over = over
    before = env.get_state_snapshot()
    rng = env.piecegenerator.rng.getstate()
    result = env.step(action)
    assert not result.success and result.error.code == code
    assert result.score_gained == 0 and not result.batch_refreshed
    assert result.cleared_rows == result.cleared_cols == []
    assert result.state == before == env.get_state_snapshot()
    assert env.piecegenerator.rng.getstate() == rng


def test_T13_cross_clear_and_refresh_once(monkeypatch):
    env = GameEnvironment(11)
    env.game_state.board.grid[0, :] = 1
    env.game_state.board.grid[:, 0] = 1
    env.game_state.board.grid[0, 0] = 0
    env.game_state.available_pieces = [None, None, [(0, 0)]]
    generator = env.decision_copy().piecegenerator
    expected_batch = generator.generate_batch()
    rules = Mock(wraps=env._execute_action)
    monkeypatch.setattr(env, "_execute_action", rules)
    result = env.step((2, 0, 0))
    assert result.success and result.error is None and rules.call_count == 1
    assert result.cleared_rows == result.cleared_cols == [0]
    assert result.score_gained == result.state.score == 200
    assert result.state.board == [[0] * 10 for _ in range(10)]
    assert result.batch_refreshed and result.state.available_pieces == expected_batch
    assert env.piecegenerator.rng.getstate() == generator.rng.getstate()
