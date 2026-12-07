"""MC-005.2-L3-E acceptance for six registered frozen models and inherited reliability gates."""
import json
import math
from threading import Event

import numpy as np
import pytest
from fastapi.testclient import TestClient

from api import web_game_api as web
from api.q_model_registry import QModelRegistry
from test_game_api import BASE, admit, close, control, error, execute, get, pending, wait
from test_q_model_binding_reliability import (
    authoritative_state, healthy_commit, inject, observed_state, verify_failure_view,
)
from test_q_model_library import (
    DEFAULT_RESOURCE_DIR, EXPECTED_MODEL_HASHES, REPO_ROOT, _analyze, _copy_resource_tree,
    _create_game, _write_l3e_evidence, client,
)

NEW_MODELS = ("v1-1000", "v1-5000")
EXPECTED_PROGRESS = {
    "v1-1000": (1000, 27068), "v1-5000": (5000, 200228), "v1-10000": (10000, 459446),
    "v2-1000": (1000, 19549), "v2-5000": (5000, 100252), "v2-10000": (10000, 217443),
}
FEATURES = ("bias", "piece_size", "cleared_lines", "board_occupancy", "near_full_rows", "near_full_cols")


def key(action):
    return {field: action[field] for field in ("piece_index", "anchor_row", "anchor_col")}


def expected_empty_board_after_move(state, action):
    assert not any(value for row in state["board"] for value in row)
    piece = state["available_pieces"][action["piece_index"]]
    board = [[0] * 10 for _ in range(10)]
    for row, col in piece:
        board[action["anchor_row"] + row][action["anchor_col"] + col] = 1
    candidates = list(state["available_pieces"])
    candidates[action["piece_index"]] = None
    return board, candidates


@pytest.mark.parametrize("model_id", NEW_MODELS)
def test_e_resource_metadata_matches_training_progress(model_id):
    episodes, steps = EXPECTED_PROGRESS[model_id]
    target = DEFAULT_RESOURCE_DIR / f"{model_id}.json"
    assert json.loads(target.read_bytes())["training_progress"] == {
        "total_episodes": episodes, "total_steps": steps,
    }
    assert target.read_bytes() != (DEFAULT_RESOURCE_DIR / "v1-10000.json").read_bytes()


@pytest.mark.parametrize("model_id", NEW_MODELS)
def test_e_local_resource_matches_historical_original(model_id):
    episodes, _ = EXPECTED_PROGRESS[model_id]
    original = REPO_ROOT / f"outputs/models/q_learning_{episodes}.json"
    if not original.is_file():
        pytest.skip("Historical training checkpoint is only available in the local archive")
    assert original.read_bytes() == (DEFAULT_RESOURCE_DIR / f"{model_id}.json").read_bytes()


@pytest.mark.parametrize("model_id", tuple(EXPECTED_MODEL_HASHES))
def test_e_registered_model_scoring_and_authoritative_commit(client, model_id):
    response = client.get("/api/models/q-learning")
    assert response.status_code == 200
    catalog = response.json()
    assert [entry["model_id"] for entry in catalog["models"]] == list(EXPECTED_MODEL_HASHES)
    item = next(entry for entry in catalog["models"] if entry["model_id"] == model_id)
    assert item["available"] and item["status"] == "available" and item["unavailable_reason"] is None
    assert item["sha256"] == EXPECTED_MODEL_HASHES[model_id]
    assert (item["training_episodes"], item["training_steps"]) == EXPECTED_PROGRESS[model_id]
    assert item["evaluation"]["paired_games"] == 100
    origin = "paired-v1-v2-stages-001" if model_id in NEW_MODELS else "paired-v1-v2-001"
    assert item["evaluation"]["evaluation_id"] == origin

    checkpoint = json.loads((DEFAULT_RESOURCE_DIR / f"{model_id}.json").read_bytes())
    game = _create_game(client, {"mode": "q_learning", "seed": 42, "model_id": model_id})
    session = client.app.state.games[game["game_id"]]
    model = game["model"]
    assert model == {field: item[field] for field in model}
    assert session.model.model_dump() == model
    assert get(client, game)["model"] == model
    assert session.runner.agent.weights.dtype == np.float64
    assert session.runner.agent.weights.tolist() == checkpoint["weights"]
    paused = control(client, game, "pause")
    assert paused["model"] == model
    game = control(client, paused, "resume")
    assert game["model"] == model

    decision = pending(client, game)
    analysis = _analyze(client, game, decision)
    assert analysis["model"] == model and analysis["weights"] == checkpoint["weights"]
    assert tuple(analysis["feature_names"]) == tuple(checkpoint["feature_names"]) == FEATURES
    assert analysis["state"] == game["state"]
    env = session.runner.play_environment
    legal_actions = env.get_legal_actions(env.game_state)
    assert [tuple(key(row).values()) for row in analysis["actions"]] == legal_actions
    assert len(legal_actions) == analysis["legal_count"]
    for row in analysis["actions"]:
        assert len(row["features"]) == len(row["contributions"]) == 6
        values = [w * x for w, x in zip(checkpoint["weights"], row["features"], strict=True)]
        piece = game["state"]["available_pieces"][row["piece_index"]]
        # The opening board is empty and a piece spans at most six cells.
        assert row["features"] == [1.0, len(piece) / 6, 0.0, len(piece) / 100, 0.0, 0.0]
        assert row["contributions"] == values
        assert math.isclose(row["q_value"], math.fsum(values), rel_tol=1e-12, abs_tol=1e-12)
    ranked = sorted(analysis["actions"], key=lambda row: -row["q_value"])
    assert analysis["q_max"] == ranked[0]["q_value"]
    assert analysis["top5"] == [key(row) for row in ranked[:5]]
    assert key(ranked[0]) == analysis["selected_action"] == decision["selected_action"]
    tie_count = sum(row["q_value"] == analysis["q_max"] for row in analysis["actions"])
    first_max = next(row for row in analysis["actions"] if row["q_value"] == analysis["q_max"])
    assert key(first_max) == decision["selected_action"]

    reply = execute(client, game, decision)
    assert reply.status_code == 200
    receipt = reply.json()
    board, candidates = expected_empty_board_after_move(game["state"], receipt["action"])
    assert receipt["action"] == decision["selected_action"]
    assert receipt["result"]["state"]["board"] == board
    assert receipt["result"]["state"]["available_pieces"] == candidates
    assert receipt["result"]["score_gained"] == 0 and not receipt["result"]["batch_refreshed"]
    assert receipt["from_version"] == 0 and receipt["state_version"] == receipt["successful_steps"] == 1
    final = get(client, game)
    assert final["state"] == receipt["result"]["state"] and final["model"] == model
    assert _analyze(client, game, decision) == analysis
    assert execute(client, game, decision).json() == receipt
    assert close(client, game).status_code == 204
    _write_l3e_evidence(f"scoring_{model_id}.json", {
        "catalog_entry": item, "game_id": game["game_id"], "lifecycle_id": game["lifecycle_id"],
        "analysis": analysis, "top_score_ties": tie_count, "receipt": receipt,
        "all_candidate_contributions_verified": len(legal_actions), "committed_analysis_preserved": True,
        "independent_board_and_candidates_match": True, "idempotent_replay": True,
    })


@pytest.mark.parametrize("model_id", NEW_MODELS)
@pytest.mark.parametrize("fault", ["missing", "corrupt"])
def test_e_new_resource_failure_is_isolated(tmp_path, model_id, fault):
    directory = _copy_resource_tree(tmp_path)
    resource = directory / f"{model_id}.json"
    if fault == "missing":
        resource.unlink()
        reason = "resource_read_failed"
    else:
        resource.write_bytes(resource.read_bytes() + b"\n")
        reason = "sha256_mismatch"
    registry = QModelRegistry(directory)
    with TestClient(web.create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        response = http.get("/api/models/q-learning")
        assert response.status_code == 200 and str(directory) not in response.text
        catalog = response.json()
        assert catalog["manifest_status"] == "valid" and catalog["available_count"] == 5
        reported = {row["model_id"]: row for row in catalog["models"]}
        assert set(reported) == set(EXPECTED_MODEL_HASHES) and catalog["total_count"] == 6
        assert reported[model_id]["unavailable_reason"] == reason
        assert {mid for mid, row in reported.items() if not row["available"]} == {model_id}
        denied = http.post(BASE, json={"mode": "q_learning", "model_id": model_id})
        error(denied, 503, "model_unavailable")
        assert str(directory) not in denied.text and not http.app.state.games
        for healthy_id in EXPECTED_MODEL_HASHES.keys() - {model_id}:
            assert _create_game(http, {"mode": "q_learning", "model_id": healthy_id})["model"]["model_id"] == healthy_id
        assert _create_game(http, {"mode": "q_learning"})["model"]["model_id"] == "v1-10000"


@pytest.mark.parametrize("model_id", NEW_MODELS)
@pytest.mark.parametrize("boundary", ["capture", "worker", "execute"])
def test_e_new_model_gates_preserve_authoritative_history(client, monkeypatch, model_id, boundary):
    opening, session, previous, prior_analysis, prior_receipt, current = healthy_commit(client, model_id)
    assert opening["model"]["model_id"] == prior_analysis["model"]["model_id"] == model_id
    runner = session.runner
    original = runner.play_environment
    weights = runner.agent.weights
    decision = None
    rejection = None

    def fault():
        if model_id == "v1-1000":
            runner.agent.weights = weights.copy()
        else:
            inject(session, "controller_same_agent")
        replacement = session.runner.play_environment
        return replacement, authoritative_state(session, original, replacement)

    if boundary == "worker":
        entered, release = Event(), Event()
        compute = runner.decide_from_snapshot

        def blocked(*args):
            entered.set()
            assert release.wait(8)
            return compute(*args)

        monkeypatch.setattr(runner, "decide_from_snapshot", blocked)
        try:
            response = admit(client, current)
            assert response.status_code == 202 and entered.wait(8)
            replacement, before = fault()
        finally:
            release.set()
        decision = wait(client, current, response.json())
        assert decision["status"] == "failed" and decision["failure"]["code"] == "model_binding_invalid"
        assert decision["selected_action"] is None and session.worker_decision_id is None
        rejection = execute(client, current, decision)
    elif boundary == "execute":
        decision = pending(client, current)
        replacement, before = fault()
        rejection = execute(client, current, decision)
    else:
        replacement, before = fault()
        rejection = admit(client, current)
        assert session.worker_decision_id is None
    error(rejection, 409, "model_binding_invalid")
    failed = verify_failure_view(client, current, decision)
    assert failed["state"] == before[0][0][0]
    assert session.q_analysis is None
    assert authoritative_state(session, original, replacement) == before

    session.runner = runner
    runner.agent.weights = weights
    error(admit(client, current), 409, "model_binding_invalid")
    replay = execute(client, opening, previous)
    assert replay.status_code == 200 and replay.json() == prior_receipt
    assert _analyze(client, current, previous) == prior_analysis
    after = authoritative_state(session, original, replacement)
    assert after == before
    fresh = _create_game(client, {"mode": "q_learning", "model_id": model_id})
    assert fresh["model"] == opening["model"]
    assert fresh["game_id"] != opening["game_id"] and fresh["lifecycle_id"] != opening["lifecycle_id"]
    assert execute(client, fresh, pending(client, fresh)).status_code == 200
    _write_l3e_evidence(f"gate_{model_id}_{boundary}.json", {
        "model": opening["model"], "boundary": boundary, "status": rejection.status_code,
        "error": rejection.json(), "failed_view": failed, "decision": decision,
        "before_rejection": observed_state(before), "after_rejection_and_replay": observed_state(after),
        "preserved_history_receipt": prior_receipt, "preserved_history_analysis": prior_analysis,
        "restoration_did_not_unlock": True, "fresh_lifecycle_committed": fresh["lifecycle_id"],
    })


@pytest.mark.parametrize(("first_model", "second_model"), [
    ("v1-5000", "v1-10000"), ("v1-1000", "v1-1000"),
])
def test_e_concurrent_sessions_use_independent_frozen_identity(client, monkeypatch, first_model, second_model):
    games = [_create_game(client, {"mode": "q_learning", "seed": 42, "model_id": mid})
             for mid in (first_model, second_model)]
    first, second = (client.app.state.games[game["game_id"]] for game in games)
    assert first.runner is not second.runner and first.runner.agent is not second.runner.agent
    assert first.runner.play_environment is not second.runner.play_environment
    assert not np.shares_memory(first.runner.agent.weights, second.runner.agent.weights)
    assert (first.model.sha256 != second.model.sha256) == (first_model != second_model)
    if first_model != second_model:
        assert not np.array_equal(first.runner.agent.weights, second.runner.agent.weights)
    entered, release = Event(), Event()
    compute = first.runner.decide_from_snapshot

    def blocked(*args):
        entered.set()
        assert release.wait(8)
        return compute(*args)

    monkeypatch.setattr(first.runner, "decide_from_snapshot", blocked)
    try:
        first_submission = admit(client, games[0])
        assert first_submission.status_code == 202 and entered.wait(8)
        second_submission = admit(client, games[1])
        assert second_submission.status_code == 202
        assert second_submission.json()["status"] == "queued"
        assert first.state_version == second.state_version == 0
    finally:
        release.set()
    for game, response, session in zip(games, (first_submission, second_submission), (first, second), strict=True):
        ready = wait(client, game, response.json())
        assert ready["status"] == "ready"
        analysis = _analyze(client, game, ready)
        assert analysis["model"] == game["model"]
        assert analysis["weights"] == session.runner.agent.weights.tolist()
        assert execute(client, game, ready).status_code == 200
        assert session.state_version == session.successful_steps == 1
