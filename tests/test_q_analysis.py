import json
import random
from statistics import median
from threading import Event
from time import perf_counter

import numpy as np
import pytest

from agents.q_learning.feature_extractor import FeatureExtractor
from agents.q_learning.linear_q_agent import LinearQAgent
from api import decision_runtime as rt
from api import decision_workers as worker_module
from api.q_analysis import ScoreCollection
from test_decision_runtime import environment, fingerprint, session_for
from test_game_api import (
    admit, client, close, control, create, error, execute, get, mock_llm, path, pending, wait,
)


def analyze(client, game, decision, **params):
    return client.get(path(game, f"/ai/decisions/{decision['decision_id']}/q-analysis"),
                      params={"lifecycle_id": game["lifecycle_id"], **params})


def action_key(action):
    return tuple(action[key] for key in ("piece_index", "anchor_row", "anchor_col"))


def local_analysis(session):
    d = rt.decide_for_session(session, session.game_id, session.lifecycle_id, session.state_version)
    return d, rt.read_q_analysis(session, session.game_id, session.lifecycle_id, d.decision_id)


@pytest.mark.parametrize("weights", [[0] * 6, [-2, -1, 0, 0, 0, 0], [-0.4, 1, 0, 0, 0, 0], [2, 0, 0, 0, 0, 0]])
def test_Q01_Q02_Q03_Q05_Q06_real_scores_and_stable_ranking(weights):
    session = session_for()
    env = environment(session)
    env.game_state.board.grid[0, 0] = 1
    env.game_state.board.grid[9, 9] = 1
    env.game_state.available_pieces = [[(0, 0)], [(0, 0), (0, 1), (1, 0)], None]
    state = env.game_state
    agent = session.runner.agent
    agent.weights[:] = weights
    legal = env.get_legal_actions(state)
    before = fingerprint(env)
    native_action = session.runner.decide()
    decision, analysis = local_analysis(session)
    data = analysis.model_dump(mode="json")
    assert [action_key(row) for row in data["actions"]] == legal
    assert len(legal) == len(set(legal)) == data["legal_count"]
    assert (0, 0, 0) not in legal and (1, 9, 0) not in legal and (0, 9, 0) in legal
    assert data["slot_counts"] == [sum(a[0] == slot for a in legal) for slot in range(3)]
    assert data["weights"] == weights and tuple(data["feature_names"]) == FeatureExtractor.FEATURE_NAMES
    assert data["occupied_cells"] == 2 and data["occupancy_ratio"] == 0.02
    assert action_key(data["selected_action"]) == decision.action == native_action
    assert data["decision_duration_ms"] == decision.decision_duration_ms
    expected_scores = []
    for action, row in zip(legal, data["actions"], strict=True):
        features = agent.feature_extractor.extract_features(state, action)
        assert row["features"] == features.tolist()
        q_value = float(agent.get_q_value(state, action))
        assert row["q_value"] == q_value
        assert row["contributions"] == (agent.weights * features).tolist()
        assert sum(row["contributions"]) == pytest.approx(q_value, rel=1e-12, abs=1e-12)
        expected_scores.append(q_value)
    ordered = sorted(range(len(legal)), key=lambda idx: -expected_scores[idx])
    assert [action_key(a) for a in data["top5"]] == [legal[i] for i in ordered[:5]]
    assert data["q_min"] == min(expected_scores) and data["q_max"] == max(expected_scores)
    assert fingerprint(env) == before


def test_Q05_Q06_small_empty_and_terminal():
    s = session_for()
    env = environment(s)
    env.game_state.board.grid[:] = 1
    env.game_state.board.grid[0, 0] = env.game_state.board.grid[9, 9] = 0
    env.game_state.available_pieces = [[(0, 0)], [(0, 0), (1, 0)], None]
    decision, a = local_analysis(s)
    assert a.legal_count == len(a.top5) == 2 and decision.action == (0, 0, 0)

    rt.invalidate_lifecycle(s)
    env.game_state.board.grid[:] = 1
    d, a = local_analysis(s)
    assert d.status == "failed" and d.failure.code == "no_legal_actions"
    assert a.actions == a.top5 == [] and a.slot_counts == (0, 0, 0)
    assert a.legal_count == 0 and a.q_min is a.q_max is a.selected_action is d.action is None
    env.game_state.game_over = True
    with pytest.raises(rt.RuntimeRejected, match="game_over"):
        local_analysis(s)
    assert s.state_version == 0


@pytest.mark.parametrize("fault", ["weight", "feature", "score"])
def test_Q06_non_finite_is_decision_failure(fault, monkeypatch):
    s = session_for()
    before = fingerprint(environment(s))
    if fault == "weight":
        s.runner.agent.weights[0] = np.inf
    elif fault == "feature":
        original = FeatureExtractor.extract_features

        def bad(self, *args):
            value = original(self, *args)
            value[0] = np.nan
            return value

        monkeypatch.setattr(FeatureExtractor, "extract_features", bad)
    else:
        monkeypatch.setattr(np, "dot", lambda *_: np.inf)
    d = rt.decide_for_session(s, s.game_id, s.lifecycle_id, 0)
    assert d.status == "failed" and d.failure.code == "non_finite_score" and d.action is None
    with pytest.raises(rt.RuntimeRejected, match="analysis_unavailable"):
        rt.read_q_analysis(s, s.game_id, s.lifecycle_id, d.decision_id)
    assert fingerprint(environment(s)) == before


@pytest.mark.parametrize("bad_observer", [False, True])
def test_Q04_Q09_Q10_single_scoring_and_observer_fault(client, monkeypatch, bad_observer):
    game = create(client)
    session = client.app.state.games[game["game_id"]]
    env = environment(session)
    expected = session.runner.decide()
    count = len(env.get_legal_actions(env.game_state))
    scores, features, attempts = [], [], []
    score_method, feature_method = LinearQAgent.get_q_value, FeatureExtractor.extract_features

    def score(self, state, action):
        scores.append(action)
        return score_method(self, state, action)

    def feature(self, state, action):
        features.append(action)
        return feature_method(self, state, action)

    def boom(self, *args):
        attempts.append(args)
        raise ValueError("observer failed")

    monkeypatch.setattr(LinearQAgent, "get_q_value", score)
    monkeypatch.setattr(FeatureExtractor, "extract_features", feature)
    if bad_observer:
        monkeypatch.setattr(ScoreCollection, "record", boom)
    d = pending(client, game)
    assert action_key(d["selected_action"]) == expected
    assert len(scores) == count and scores == features
    assert len(attempts) == int(bad_observer)
    paused = control(client, game, "pause")
    before = get(client, game), fingerprint(env), session.runner.agent.weights.copy()
    for _ in range(3):
        r = analyze(client, game, d)
        if bad_observer:
            error(r, 409, "analysis_unavailable")
        else:
            assert r.status_code == 200 and r.json()["legal_count"] == count
    assert (get(client, game), fingerprint(env)) == before[:2]
    np.testing.assert_array_equal(session.runner.agent.weights, before[2])
    assert len(scores) == len(features) == count
    resumed = control(client, paused, "resume")
    first = execute(client, resumed, d)
    assert first.status_code == 200 and execute(client, resumed, d).json() == first.json()
    assert get(client, game)["successful_steps"] == 1 and len(scores) == count


def test_Q07_Q08_retains_last_committed_and_isolates_return(client):
    game = create(client)
    session = client.app.state.games[game["game_id"]]
    env = environment(session)
    before = fingerprint(env)
    np_state, py_state = np.random.get_state(), random.getstate()
    first = pending(client, game)
    data = analyze(client, game, first).json()
    assert data["state"] == game["state"] and data["state_version"] == data["successful_steps"] == 0
    assert fingerprint(env) == before
    np.testing.assert_equal(np.random.get_state(), np_state)
    assert random.getstate() == py_state
    ref = rt.read_q_analysis(session, session.game_id, session.lifecycle_id, first["decision_id"])
    ref.state.board[0][0] = 99
    ref.actions.clear()
    assert analyze(client, game, first).json() == data
    assert execute(client, game, first).status_code == 200
    next_state = get(client, game)
    second_receipt = admit(client, next_state)
    assert analyze(client, next_state, first).json() == data
    second = wait(client, next_state, second_receipt.json())
    assert analyze(client, next_state, first).json() == data
    current = analyze(client, next_state, second).json()
    assert current["state"] == next_state["state"] and current["successful_steps"] == 1
    assert execute(client, next_state, second).status_code == 200
    error(analyze(client, next_state, first), 404, "analysis_retired")


@pytest.mark.parametrize("ending", ["close", "invalidate", "timeout"])
def test_Q08_Q11_late_analysis_cannot_publish(client, monkeypatch, ending):
    g = create(client)
    s = client.app.state.games[g["game_id"]]
    pool = client.app.state.workers
    entered, release = Event(), Event()
    compute = s.runner.decide_from_snapshot
    now = [0.0]
    if ending == "timeout":
        monkeypatch.setattr(worker_module, "monotonic", lambda: now[0])

    def blocked(*args):
        entered.set()
        assert release.wait(5)
        return compute(*args)

    monkeypatch.setattr(s.runner, "decide_from_snapshot", blocked)
    try:
        d = admit(client, g).json()
        assert entered.wait(3)
        error(analyze(client, g, d), 409, "analysis_not_ready", True)
        if ending == "close":
            assert close(client, g).status_code == 204
        elif ending == "invalidate":
            rt.invalidate_lifecycle(s)
            error(analyze(client, g, d), 409, "stale_lifecycle")
        else:
            with pool._condition:
                now[0] = 11
                pool._condition.notify_all()
                assert pool._condition.wait_for(lambda: s.current_decision.status == "timed_out", 3)
    finally:
        release.set()
    assert pool.wait_idle(s, 3)
    assert s.q_analysis is s.committed_q_analysis is None and s.state_version == 0
    if ending == "close":
        error(analyze(client, g, d), 404, "game_not_found")
    elif ending == "timeout":
        error(analyze(client, g, d), 409, "analysis_unavailable")


def test_Q09_Q11_http_contract(client):
    g = create(client)
    h = create(client, "human")
    control(client, g, "pause")
    nonexistent = {"decision_id": "unknown"}
    error(analyze(client, g, nonexistent), 404, "unknown_decision")
    error(analyze(client, h, nonexistent), 409, "mode_mismatch")
    error(analyze(client, g, nonexistent, lifecycle_id="invalid"), 409, "stale_lifecycle")
    r = client.get(path(g, "/ai/decisions/unknown/q-analysis"))
    error(r, 422, "invalid_request")
    assert get(client, g)["decision"] is None and get(client, g)["successful_steps"] == 0
    spec = client.get("/openapi.json").json()
    route = spec["paths"]["/api/games/{game_id}/ai/decisions/{decision_id}/q-analysis"]["get"]
    assert route["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("/QAnalysis")


def test_Q12_measure_real_snapshot_decisions(client):
    g = create(client)
    s = client.app.state.games[g["game_id"]]
    env = environment(s)
    count = len(env.get_legal_actions(env.game_state))
    plain = []
    for _ in range(7):
        start = perf_counter()
        s.runner.decide_from_snapshot(env.game_state, s.runner.agent.weights.copy())
        plain.append((perf_counter() - start) * 1000)
    observed = []
    for _ in range(7):
        d = pending(client, g)
        packet = analyze(client, g, d)
        assert packet.status_code == 200
        data = packet.json()
        assert data["legal_count"] == count and data["decision_duration_ms"] == d["decision_duration_ms"]
        json.dumps(data, allow_nan=False)
        observed.append(d["decision_duration_ms"])
        rt.invalidate_lifecycle(s)
        g = get(client, g)
    print(f"Q12 count={count} plain_median_ms={median(plain):.3f} "
          f"observed_median_ms={median(observed):.3f} response_bytes={len(packet.content)}")
    # Keep the emitted sample compact. The assertions above validate the complete payload.
    print("Q12_ACTUAL", json.dumps({**data, "actions": data["actions"][:1]}, separators=(",", ":")))


def test_Q14_independent_weight_snapshots(client):
    weights = [np.array([0, 2, 0, 0, 0, 0], dtype=float), np.array([0, -2, 0, 0, 0, 0], dtype=float)]
    # Synthetic weights exercise analysis isolation without mutating a formal model binding.
    sessions = [session_for(name=f"synthetic-q-{index}") for index in range(len(weights))]
    for session, weight in zip(sessions, weights, strict=True):
        session.runner.agent.weights = weight.copy()
        client.app.state.games[session.game_id] = session
    games = [get(client, {"game_id": session.game_id}) for session in sessions]
    assert all(game["model"] is None for game in games)
    assert games[0]["state"] == games[1]["state"]
    captured = []
    for game in games:
        d = pending(client, game)
        captured.append((d, analyze(client, game, d).json()))
    for (d, data), session, weight in zip(captured, sessions, weights, strict=True):
        np.testing.assert_array_equal(session.runner.agent.weights, weight)
        assert data["weights"] == weight.tolist()
        assert action_key(data["selected_action"]) == action_key(d["selected_action"]) == session.runner.decide()
        for row in data["actions"]:
            assert row["q_value"] == float(np.dot(weight, np.array(row["features"])))
    assert captured[0][0]["selected_action"] != captured[1][0]["selected_action"]
    assert captured[0][1]["actions"][0]["q_value"] != captured[1][1]["actions"][0]["q_value"]
    error(analyze(client, games[1], captured[0][0]), 404, "unknown_decision")
    assert analyze(client, games[0], captured[0][0]).json() == captured[0][1]
    np.testing.assert_array_equal(sessions[0].runner.agent.weights, weights[0])
    assert not np.shares_memory(sessions[0].runner.agent.weights, sessions[1].runner.agent.weights)
