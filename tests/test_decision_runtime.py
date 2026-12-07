import copy
import json
import random
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from threading import Barrier, Event
from types import SimpleNamespace as NS
from unittest.mock import Mock

import numpy as np
import pytest

from agents.llm.llm_controller import LLMController
from agents.q_learning.q_learning_controller import QLearningController
from api import decision_runtime as rt
from api.game_session import GameSession
from game.environment import GameEnvironment
from game.schemas import ErrorInfo, StepResult


def response(arguments):
    call = NS(function=NS(name="place_piece", arguments=arguments))
    return NS(choices=[NS(finish_reason="tool_calls", message=NS(tool_calls=[call]))])


def tool_action(index=0, row=0, col=0):
    return response(json.dumps(dict(piece_index=index, anchor_row=row, anchor_col=col)))


def session_for(mode="q_learning", name="game"):
    runner = QLearningController() if mode == "q_learning" else LLMController(Mock())
    runner.new_game(seed=123)
    if mode == "llm":
        runner.llm_client.chat.return_value = tool_action()
    return GameSession(name, mode, runner)


def environment(session):
    return session.runner.play_environment if session.mode == "q_learning" else session.runner.environment


def fingerprint(env):
    return env.get_state_snapshot().model_dump(), env.piecegenerator.rng.getstate()


def decide(s):
    return rt.decide_for_session(s, s.game_id, s.lifecycle_id, s.state_version,
                                 purpose="single_step" if s.paused else "auto",
                                 control_revision=s.control_revision)


def commit(s, d):
    return rt.commit_decision(s, d.game_id, d.lifecycle_id, d.state_version, d.decision_id,
                              control_revision=s.control_revision, visual_ready_version=d.state_version,
                              intent="auto")


@pytest.mark.parametrize("weights", [[0] * 6, [0, 1, -2, 3, 4, -5]])
def test_T01_T02_q_snapshot_rng_and_greedy(monkeypatch, weights):
    s = session_for()
    env = environment(s)
    s.runner.agent.weights[:] = weights
    expected = s.runner.decide()
    if not any(weights):
        assert expected == env.get_legal_actions(env.game_state)[0]
    before = fingerprint(env)
    numpy_rng, python_rng = np.random.get_state(), random.getstate()
    original = s.runner.decide_from_snapshot

    def inspect(state, captured):
        assert not np.shares_memory(state.board.grid, env.game_state.board.grid)
        assert state.available_pieces is not env.game_state.available_pieces
        assert not np.shares_memory(captured, s.runner.agent.weights)
        assert not captured.flags.writeable
        s.runner.agent.weights[:] = 123
        try:
            chosen = original(state, captured)
            state.board.grid[:] = 1
            state.available_pieces[0].clear()
            return chosen
        finally:
            s.runner.agent.weights[:] = weights

    monkeypatch.setattr(s.runner, "decide_from_snapshot", inspect)
    d = decide(s)
    assert d.status == "ready" and d.action == expected and d.decision_duration_ms >= 0
    assert fingerprint(env) == before and s.state_version == s.successful_steps == 0
    np.testing.assert_array_equal(s.runner.agent.weights, weights)
    np.testing.assert_equal(np.random.get_state(), numpy_rng)
    assert random.getstate() == python_rng


def test_T03_retry_uses_one_detached_environment(monkeypatch):
    s = session_for("llm")
    env = environment(s)
    env.game_state.available_pieces[1] = None
    observed, validated = [], []
    before = fingerprint(env)
    validate = GameEnvironment.validate_action

    def record(view, action):
        assert view is not env and view.piecegenerator is not env.piecegenerator
        validated.append((id(view), fingerprint(view)))
        return validate(view, action)

    def chat(messages, **kwargs):
        observed.append(messages[1]["content"])
        if len(observed) == 1:
            # Change the live fixture while the Agent is working from the admitted copy.
            env.game_state.score += 100
            return tool_action(1)
        return tool_action()

    monkeypatch.setattr(GameEnvironment, "validate_action", record)
    s.runner.llm_client.chat.side_effect = chat
    d = decide(s)
    assert d.status == "ready" and d.action is not None
    assert validated[0] == validated[1] and validated[0][1] == before
    assert observed[1].startswith(observed[0] + "\n\n【上次动作失败信息】")
    assert "invalid_piece_index" in observed[1]
    assert s.state_version == 0


def test_T03_lifecycle_change_prevents_next_model_request():
    s = session_for("llm")
    environment(s).game_state.available_pieces[1] = None
    chat = s.runner.llm_client.chat

    def invalidate(**kwargs):
        rt.invalidate_lifecycle(s)
        return tool_action(1)

    chat.side_effect = invalidate
    d = decide(s)
    assert d.status == "stale" and d.action is None
    assert chat.call_count == 1 and s.state_version == 0


@pytest.mark.parametrize("case,count", [("exhausted", 3), ("nonretry", 1), ("json", 1),
                                         ("schema", 1), ("sdk", 1), ("tool", 1)])
def test_T04_llm_failure(monkeypatch, case, count):
    s = session_for("llm")
    env = environment(s)
    env.game_state.available_pieces[1] = None
    chat = s.runner.llm_client.chat
    if case == "exhausted":
        chat.return_value = tool_action(1)
    elif case == "nonretry":
        monkeypatch.setattr(GameEnvironment, "validate_action",
                            lambda *_: ErrorInfo(code="game_already_over", message="ended"))
    elif case == "json":
        chat.return_value = response("{")
    elif case == "schema":
        chat.return_value = tool_action(7)
    elif case == "sdk":
        chat.side_effect = RuntimeError("secret-test-marker")
    else:
        chat.return_value = NS(choices=[NS(finish_reason="stop")])
    before = fingerprint(env)
    d = decide(s)
    assert d.status == "failed" and d.failure and d.action is None
    assert "secret-test-marker" not in repr(d)
    assert chat.call_count == count
    with pytest.raises(rt.RuntimeRejected, match="decision_not_ready"):
        commit(s, d)
    assert fingerprint(env) == before and s.successful_steps == s.state_version == 0
    assert decide(s).decision_id != d.decision_id


@pytest.mark.parametrize("mode", ["q_learning", "llm"])
def test_T05_T12_matches_reference_and_keeps_bindings(mode):
    s = session_for(mode)
    env = environment(s)
    ref = GameEnvironment(123)
    for i in range(3):
        if mode == "llm":
            s.runner.llm_client.chat.return_value = tool_action(*ref.get_legal_actions(ref.game_state)[0])
        before = fingerprint(env)
        d = decide(s)
        assert d.status == "ready" and fingerprint(env) == before
        expected = ref.step(d.action)
        receipt = commit(s, d)
        assert receipt.result == expected and fingerprint(env) == fingerprint(ref)
        assert s.successful_steps == s.state_version == receipt.to_version == i + 1
        assert s.current_decision.status == "consumed" and environment(s) is env
        if mode == "llm":
            assert s.runner.agent.env is s.runner.agent.placepiecetool.environment is env
    assert receipt.result.batch_refreshed
    if mode == "llm":
        assert s.runner.llm_client.chat.call_count == 3


def test_T06_rules_rechecked_on_commit():
    s = session_for()
    env = environment(s)
    d = decide(s)
    env.game_state.available_pieces[d.action[0]] = None
    before = fingerprint(env)
    with pytest.raises(rt.RuntimeRejected, match="invalid_piece_index") as rejection:
        commit(s, d)
    assert not rejection.value.result.success and rejection.value.result.state == env.get_state_snapshot()
    assert s.current_decision.status == "failed" and s.last_commit is None
    with pytest.raises(rt.RuntimeRejected, match="decision_not_ready"):
        commit(s, d)
    assert fingerprint(env) == before and s.state_version == s.successful_steps == 0


def test_T07_identity_checks_including_replay():
    s = session_for()
    d = decide(s)
    for fields, code in [({"game_id": "wrong"}, "wrong_game"),
                         ({"lifecycle_id": "old"}, "stale_lifecycle"),
                         ({"state_version": 9}, "stale_version"),
                         ({"decision_id": "old"}, "decision_not_ready")]:
        with pytest.raises(rt.RuntimeRejected, match=code):
            commit(s, replace(d, **fields))
    assert s.current_decision is d and s.state_version == 0
    commit(s, d)
    with pytest.raises(rt.RuntimeRejected, match="wrong_game"):
        commit(s, replace(d, game_id="wrong"))
    rt.invalidate_lifecycle(s)
    with pytest.raises(rt.RuntimeRejected, match="stale_lifecycle"):
        commit(s, d)
    assert s.state_version == s.successful_steps == 1


@pytest.mark.parametrize("late_error", [False, True])
def test_T08_T12_single_flight_and_stale_completion(late_error):
    s = session_for("llm")
    other = session_for(name="other")
    entered, release = Event(), Event()
    assert s.lock is not other.lock
    def slow(**kwargs):
        entered.set()
        assert release.wait(5)
        if late_error:
            raise RuntimeError("upstream failure")
        return tool_action()

    s.runner.llm_client.chat.side_effect = slow
    with ThreadPoolExecutor(1) as pool:
        job = pool.submit(decide, s)
        try:
            assert entered.wait(5)
            computing = decide(s)
            assert computing.status == "computing" and s.runner.llm_client.chat.call_count == 1
            commit(other, decide(other))
            assert other.state_version == 1 and s.state_version == 0
            rt.invalidate_lifecycle(s)
            s.runner.llm_client.chat.side_effect = None
            latest = decide(s)
            assert latest.status == "ready" and latest.decision_id != computing.decision_id
        finally:
            release.set()
        assert job.result(timeout=5).status == "stale"
    assert s.current_decision is latest and s.last_commit is None


def test_T09_concurrent_commit_replay_and_eviction(monkeypatch):
    s = session_for()
    env = environment(s)
    count = Mock(wraps=env._execute_action)
    monkeypatch.setattr(env, "_execute_action", count)
    d = decide(s)
    barrier = Barrier(2)
    def submit():
        barrier.wait(5)
        return commit(s, d)
    with ThreadPoolExecutor(2) as pool:
        jobs = [pool.submit(submit) for _ in range(2)]
        a, b = [job.result(timeout=5) for job in jobs]
    assert a == b and count.call_count == s.successful_steps == s.state_version == 1
    a.result.state.board[0][0] = 99
    assert commit(s, d) == b and a != b
    commit(s, decide(s))
    with pytest.raises(rt.RuntimeRejected, match="stale_version"):
        commit(s, d)
    assert count.call_count == s.state_version == 2


def test_snapshot_failure_releases_slot(monkeypatch):
    s = session_for("llm")
    with monkeypatch.context() as m:
        m.setattr(environment(s), "decision_copy", Mock(side_effect=ValueError("private")))
        d = decide(s)
    assert d.status == "failed" and d.failure.code == "snapshot_failed"
    fresh = decide(s)
    assert fresh.status == "ready" and fresh.decision_id != d.decision_id


@pytest.mark.parametrize("stage", ["receipt", "state", "generator", "metadata", "delivered"])
def test_T10_T11_commit_failure_boundaries(monkeypatch, stage):
    s = session_for()
    env = environment(s)
    commit(s, decide(s))
    d = decide(s)
    old_state, old_gen, old_receipt = env.game_state, env.piecegenerator, s.last_commit
    before = fingerprint(env)
    with monkeypatch.context() as m:
        if stage == "receipt":
            m.setattr(rt, "CommitReceipt", Mock(side_effect=ValueError()))
        elif stage == "delivered":
            original = copy.deepcopy
            def fail_delivery(value, *args, **kwargs):
                if isinstance(value, rt.CommitReceipt):
                    raise ValueError("delivery")
                return original(value, *args, **kwargs)
            m.setattr(copy, "deepcopy", fail_delivery)
        elif stage == "metadata":
            publish = rt._publish
            def interrupted(*args):
                publish(*args)
                raise ValueError("after metadata")
            m.setattr(rt, "_publish", interrupted)
        else:
            def interrupted(prepared):
                env.game_state = prepared.state
                if stage == "generator":
                    env.piecegenerator = prepared.generator
                raise ValueError("partial publish")
            m.setattr(env, "_publish_step", interrupted)
        with pytest.raises(ValueError if stage == "delivered" else rt.RuntimeRejected):
            commit(s, d)
    if stage == "delivered":
        after = fingerprint(env)
        assert commit(s, d).to_version == s.successful_steps == s.state_version == 2
        assert fingerprint(env) == after
    else:
        assert env.game_state is old_state and env.piecegenerator is old_gen
        assert fingerprint(env) == before and s.last_commit is old_receipt
        assert s.current_decision.status == "failed" and s.status == "running"
        with pytest.raises(rt.RuntimeRejected, match="decision_not_ready"):
            commit(s, d)
        assert s.state_version == s.successful_steps == 1


@pytest.mark.parametrize("mode", ["q_learning", "llm"])
def test_T13_controller_contracts(mode):
    s = session_for(mode)
    env = environment(s)
    # One legal move leaves only two separated holes, neither fits a domino.
    def setup():
        env.game_state.board.grid[:] = 1
        env.game_state.board.grid[0, 0] = env.game_state.board.grid[1, 2] = 0
        env.game_state.board.grid[2, 1] = 0
        env.game_state.available_pieces = [[(0, 0)], [(0, 0), (1, 0)], [(0, 0), (0, 1)]]
        # Avoid completing the affected row and column.
        env.game_state.board.grid[0, 4] = env.game_state.board.grid[4, 0] = 0
        env.game_state.game_over = False
    setup()
    step = s.runner.play_step()
    assert set(step) == {"action", "result"} and isinstance(step["result"], StepResult)
    assert step["result"].success and step["result"].state.game_over
    setup()
    if mode == "llm":
        results = s.runner.agent.run_game()
        assert len(results) == 1 and results[0].state.game_over
    else:
        results = s.runner.run_game()
        assert results["total_steps"] == 1 and results["steps"][0]["result"].state.game_over


def test_T11_rollback_failure_closes_session(monkeypatch):
    s = session_for()
    d = decide(s)
    env = environment(s)
    old_state = env.game_state
    original_setattr = GameEnvironment.__setattr__

    def reject_restore(self, key, value):
        if self is env and key == "game_state" and value is old_state:
            raise ValueError("rollback unavailable")
        original_setattr(self, key, value)

    def partial_publish(prepared):
        env.game_state = prepared.state
        raise ValueError("publication interrupted")

    monkeypatch.setattr(GameEnvironment, "__setattr__", reject_restore)
    monkeypatch.setattr(env, "_publish_step", partial_publish)
    with pytest.raises(rt.RuntimeRejected, match="rollback_failed"):
        commit(s, d)
    assert s.status == "failed"
    with pytest.raises(rt.RuntimeRejected, match="session_failed"):
        commit(s, d)
    with pytest.raises(rt.RuntimeRejected, match="session_failed"):
        decide(s)


def test_T13_llm_rule_rejection_stops_run():
    s = session_for("llm")
    env = environment(s)
    env.game_state.available_pieces[1] = None
    s.runner.llm_client.chat.return_value = tool_action(1)
    before = fingerprint(env)
    step = s.runner.play_step()
    assert set(step) == {"action", "result"} and step["action"]["piece_index"] == 1
    assert not step["result"].success and step["result"].error.code == "invalid_piece_index"
    results = s.runner.agent.run_game()
    assert results == [step["result"]] and fingerprint(env) == before
    assert s.runner.llm_client.chat.call_count == 6
