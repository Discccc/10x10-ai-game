"""Fault-injection acceptance for formally registered Q-learning model sessions."""
import hashlib
import os
from pathlib import Path
import stat
import subprocess
from threading import Event

import numpy as np
import pytest

from api import q_model_registry as registry_module
from agents.q_learning.q_learning_controller import QLearningController
from game.environment import GameEnvironment
from test_decision_runtime import session_for
from test_game_api import admit, error, execute, get, path, pending, query, wait
from test_q_model_library import (
    _analyze, _copy_resource_tree, _create_game, _write_l3e_evidence, client,
)


def record(name, data):
    _write_l3e_evidence(f"{name}.json", data)


def authoritative_state(session, *environments):
    return (
        [
            (env.get_state_snapshot().model_dump(mode="json"), env.piecegenerator.rng.getstate())
            if env is not None else None
            for env in environments
        ],
        session.state_version,
        session.successful_steps,
        session.last_commit,
        session.committed_q_analysis.model_dump(mode="json"),
    )


def observed_state(state):
    environments, version, steps, receipt, analysis = state
    return {
        "environments": [
            None if entry is None else {
                "state": entry[0],
                "piece_rng_sha256": hashlib.sha256(repr(entry[1]).encode()).hexdigest(),
            }
            for entry in environments
        ],
        "state_version": version,
        "successful_steps": steps,
        "last_commit": receipt.decision_id,
        "committed_analysis": analysis["decision_id"],
    }


def healthy_commit(client, model_id=None):
    payload = {"mode": "q_learning", "seed": 123}
    if model_id is not None:
        payload["model_id"] = model_id
    game = _create_game(client, payload)
    session = client.app.state.games[game["game_id"]]
    first = pending(client, game)
    historical_analysis = _analyze(client, game, first)
    receipt = execute(client, game, first)
    assert receipt.status_code == 200
    return game, session, first, historical_analysis, receipt.json(), get(client, game)


def inject(session, fault):
    runner = session.runner
    if fault == "non_finite":
        runner.agent.weights[0] = np.inf
    elif fault == "abnormal_shape":
        runner.agent.weights.resize((2, 3), refcheck=False)
    elif fault == "lossy_dtype":
        weights = runner.agent.weights
        approved = weights.copy()
        weights.resize(12, refcheck=False)
        weights.dtype = np.complex128
        weights[:] = approved + 1j
        assert runner.agent.weights is weights and np.isfinite(weights).all()
        np.testing.assert_array_equal(weights.real, approved)
    elif fault == "reload_without_environment":
        runner.load_checkpoint(registry_module.DEFAULT_RESOURCE_DIR / "v2-10000.json")
        assert runner.play_environment is None
    elif fault == "agent":
        runner.agent = QLearningController().agent
    elif fault in ("controller", "controller_same_agent"):
        replacement = QLearningController()
        replacement.new_game(seed=987)
        if fault == "controller_same_agent":
            replacement.agent = runner.agent
        session.runner = replacement
    elif fault == "environment":
        runner.play_environment = GameEnvironment(seed=987)
    elif fault == "weights":
        runner.agent.weights[0] += 42
    else:
        raise ValueError(fault)


def verify_failure_view(client, game, decision=None):
    failed = get(client, game)
    assert failed["status"] == failed["run_state"] == "failed"
    assert failed["model"] is None
    assert failed["state"]["game_over"] is False
    if decision is not None:
        assert failed["decision"]["status"] == "failed"
        poll = query(client, game, decision)
        assert poll.status_code == 200
        polled = poll.json()
        assert polled["status"] == "failed" and polled["selected_action"] is None
        assert polled["failure"]["code"] == "model_binding_invalid"
        analysis = client.get(path(game, f"/ai/decisions/{decision['decision_id']}/q-analysis"),
                              params={"lifecycle_id": game["lifecycle_id"]})
        error(analysis, 409, "analysis_unavailable")
    return failed


@pytest.mark.parametrize("fault", [
    "non_finite", "abnormal_shape", "lossy_dtype", "reload_without_environment", "agent",
    "controller", "controller_same_agent", "environment",
])
def test_M04_to_M10_formal_capture_rejects_drift(client, fault):
    opening, session, first, old_analysis, receipt, game = healthy_commit(client)
    original = session.runner.play_environment
    inject(session, fault)
    live = session.runner.play_environment
    before = authoritative_state(session, original, live)
    rejected = admit(client, game)
    error(rejected, 409, "model_binding_invalid")
    failed = verify_failure_view(client, game)
    assert failed["state"] == before[0][0][0]
    assert session.worker_decision_id is None and session.q_analysis is None
    error(execute(client, game, first), 409, "model_binding_invalid")
    assert execute(client, opening, first).json() == receipt
    assert _analyze(client, game, first) == old_analysis
    assert authoritative_state(session, original, live) == before
    record(f"capture_{fault}", {
        "failure": rejected.json(), "http": rejected.status_code,
        "lifecycle": game["lifecycle_id"], "history_receipt": receipt,
        "history_analysis": old_analysis,
        "before_rejection": observed_state(before),
        "after_rejection": observed_state(authoritative_state(session, original, live)),
        "verified_no_state_change": True,
    })


@pytest.mark.parametrize("fault", ["weights", "controller_same_agent"])
def test_T02_T04_T05_worker_result_cannot_publish(client, monkeypatch, fault):
    opening, session, first, old_analysis, receipt, game = healthy_commit(client)
    original = session.runner.play_environment
    entered, release = Event(), Event()
    compute = session.runner.decide_from_snapshot

    def blocked(*args):
        entered.set()
        assert release.wait(10)
        return compute(*args)

    monkeypatch.setattr(session.runner, "decide_from_snapshot", blocked)
    try:
        submission = admit(client, game)
        assert submission.status_code == 202
        assert entered.wait(10)
        inject(session, fault)
        live = session.runner.play_environment
        before = authoritative_state(session, original, live)
    finally:
        release.set()
    failed = wait(client, game, submission.json())
    assert failed["status"] == "failed" and failed["selected_action"] is None
    assert failed["failure"]["code"] == "model_binding_invalid"
    error(execute(client, game, failed), 409, "model_binding_invalid")
    error(admit(client, game, retry_of=failed["decision_id"]), 409, "model_binding_invalid")
    verify_failure_view(client, game, failed)
    assert session.worker_decision_id is None and session.q_analysis is None
    assert execute(client, opening, first).json() == receipt
    assert _analyze(client, game, first) == old_analysis
    assert authoritative_state(session, original, live) == before
    record(f"worker_{fault}", {
        "decision": failed, "history_receipt": receipt, "history_analysis": old_analysis,
        "worker_released": True,
        "before_rejection": observed_state(before),
        "after_rejection": observed_state(authoritative_state(session, original, live)),
        "verified_no_state_change": True,
    })


@pytest.mark.parametrize("fault", ["weights", "controller_same_agent"])
@pytest.mark.parametrize("detect_by", ["execute", "poll"])
def test_T03_T07_T08_T09_T10_ready_is_revoked(client, monkeypatch, fault, detect_by):
    opening, session, first, old_analysis, receipt, game = healthy_commit(client)
    runner = session.runner
    original = runner.play_environment
    original_weights = runner.agent.weights.copy()
    decision = pending(client, game)
    assert _analyze(client, game, decision)["model"] == game["model"]

    def unexpected_call(*args):
        pytest.fail("rejection and historical replay cannot score or prepare a move")

    monkeypatch.setattr(runner, "decide_from_snapshot", unexpected_call)
    monkeypatch.setattr(original, "_prepare_step", unexpected_call)
    inject(session, fault)
    live = session.runner.play_environment
    before = authoritative_state(session, original, live)
    if detect_by == "poll":
        polled = query(client, game, decision)
        assert polled.status_code == 200 and polled.json()["status"] == "failed"
        assert polled.json()["failure"]["code"] == "model_binding_invalid"
        verify_failure_view(client, game, decision)
    rejected = execute(client, game, decision)
    error(rejected, 409, "model_binding_invalid")
    assert rejected.json() == {"error": {
        "code": "model_binding_invalid", "message": "对局模型绑定已失效，请新建对局",
        "retryable": False,
    }}
    assert verify_failure_view(client, game, decision)["state"] == before[0][0][0]
    assert authoritative_state(session, original, live) == before

    session.runner = runner
    runner.agent.weights[:] = original_weights
    restored = authoritative_state(session, original, live)
    error(admit(client, game), 409, "model_binding_invalid")
    error(execute(client, game, decision), 409, "model_binding_invalid")
    replay = execute(client, opening, first)
    assert replay.status_code == 200 and replay.json() == receipt
    assert _analyze(client, game, first) == old_analysis
    assert authoritative_state(session, original, live) == restored
    assert session.q_analysis is None
    record(f"ready_{fault}_{detect_by}", {
        "decision": decision, "failure": rejected.json(), "http": rejected.status_code,
        "history_receipt": replay.json(), "history_analysis": old_analysis,
        "before_rejection": observed_state(before),
        "after_rejection": observed_state(restored),
        "verified_no_state_change": True, "still_failed_after_restoration": True,
    })


def test_T05_failure_detected_while_worker_is_blocked_stays_latched(client, monkeypatch):
    _, session, _, _, _, game = healthy_commit(client)
    runner = session.runner
    original = runner.play_environment
    entered, release = Event(), Event()
    compute = runner.decide_from_snapshot

    def blocked(*args):
        entered.set()
        assert release.wait(10)
        return compute(*args)

    monkeypatch.setattr(runner, "decide_from_snapshot", blocked)
    try:
        submission = admit(client, game)
        assert submission.status_code == 202 and entered.wait(10)
        inject(session, "environment")
        live = runner.play_environment
        before = authoritative_state(session, original, live)
        verify_failure_view(client, game, submission.json())
        assert authoritative_state(session, original, live) == before
        runner.play_environment = original
    finally:
        release.set()
    failed = wait(client, game, submission.json())
    assert failed["status"] == "failed" and failed["failure"]["code"] == "model_binding_invalid"
    assert session.q_analysis is None and session.worker_decision_id is None
    error(execute(client, game, failed), 409, "model_binding_invalid")
    assert authoritative_state(session, original, live) == before


def test_M14_unbound_synthetic_fixture_keeps_model_null(client):
    session = session_for(name="synthetic-q-library")
    session.runner.agent.weights[:] = 0
    client.app.state.games[session.game_id] = session
    game = get(client, {"game_id": session.game_id})
    decision = pending(client, game)
    analysis = _analyze(client, game, decision)
    assert game["model"] is analysis["model"] is None
    assert analysis["weights"] == [0] * 6
    assert execute(client, game, decision).status_code == 200


def test_C01_to_C04_shared_cache_and_later_session_identity(client):
    before = _create_game(client, {"mode": "q_learning", "seed": 123})
    registry = client.app.state.q_model_registry
    cached = registry.resolve_for_session("v1-10000")
    expected = list(cached.weights)
    with pytest.raises(AttributeError):
        cached.weights.setflags(write=True)
    with pytest.raises(TypeError):
        cached.weights[0] = 42
    as_array = np.asarray(cached.weights)
    as_array.setflags(write=True)
    as_array[0] += 42
    session = client.app.state.games[before["game_id"]]
    session.runner.agent.weights[0] -= 42
    assert list(registry.resolve_for_session("v1-10000").weights) == expected
    for _ in range(2):
        healthy = _create_game(client, {"mode": "q_learning", "seed": 123})
        decision = pending(client, healthy)
        analysis = _analyze(client, healthy, decision)
        assert analysis["model"] == before["model"] == healthy["model"]
        assert analysis["weights"] == expected


def test_W02_actual_upper_windows_junction(tmp_path):
    if os.name != "nt":
        pytest.skip("real Windows Junction requires Windows")
    actual = tmp_path / "actual"
    _copy_resource_tree(actual / "ordinary" / "nested")
    junction = tmp_path / "junction"
    command = ["cmd", "/d", "/c", "mklink", "/J", str(junction), str(actual)]
    created = subprocess.run(command, capture_output=True, text=True, errors="replace")
    evidence = {"command": command, "exit_code": created.returncode,
                "stdout": created.stdout, "stderr": created.stderr}
    try:
        if created.returncode != 0:
            pytest.fail(f"real Junction creation blocked: {created.stderr}")
        resource_dir = junction / "ordinary" / "nested" / "q_learning"
        assert junction.is_junction() and not resource_dir.is_junction()
        registry = registry_module.QModelRegistry(resource_dir)
        evidence["manifest_status"] = registry.manifest_status
        evidence["manifest_error_code"] = registry.manifest_error_code
        assert registry.manifest_status == "unavailable"
        assert registry.manifest_error_code == "reparse_point_rejected"
        assert registry.list_catalog().models == []
    finally:
        if junction.is_junction():
            removed = subprocess.run(["cmd", "/d", "/c", "rmdir", str(junction)],
                                     capture_output=True, text=True, errors="replace")
            evidence["unlink_exit_code"] = removed.returncode
            evidence["target_still_exists"] = (actual / "ordinary" / "nested" / "q_learning").is_dir()
            assert evidence["unlink_exit_code"] == 0 and evidence["target_still_exists"]
        record("windows_upper_junction", evidence)


def test_W04_parent_symlink_detected_before_candidate_access(tmp_path, monkeypatch):
    parent = tmp_path / "parent"
    real = _copy_resource_tree(parent)
    lstat = registry_module.os.lstat
    inspected = []

    def pretend_symlink(path):
        inspected.append(Path(path))
        if Path(path) == parent:
            return type("LinkStat", (), {"st_mode": stat.S_IFLNK})()
        return lstat(path)

    monkeypatch.setattr(registry_module.os, "lstat", pretend_symlink)
    registry = registry_module.QModelRegistry(real)
    assert registry.manifest_error_code == "reparse_point_rejected"
    assert parent in inspected and real not in inspected


@pytest.mark.parametrize("name", [
    "CON.json", "prn.custom.json", "aUx.json", "NuL.json", "COM1.json",
    "com9.custom.json", "LPT1.json", "lpt9.custom.json", r"\\server\share\fixture.json",
    "model.json:stream", r"C:model.json", "../model.json", r"C:\model.json",
    "/model.json", "model.json ", "model.json.", r"sub\model.json", "sub/model.json",
])
def test_W05_to_W08_reject_before_resource_open(monkeypatch, name):
    def unexpected_open(*args, **kwargs):
        pytest.fail("invalid filename reached os.open")
    monkeypatch.setattr(registry_module.os, "open", unexpected_open)
    directory = registry_module.DEFAULT_RESOURCE_DIR
    with pytest.raises(registry_module._ResourceValidationError, match="invalid_resource_path"):
        registry_module._read_verified_file_once(directory, directory, name)


def test_W09_legal_movable_unicode_path(tmp_path):
    folder = _copy_resource_tree(tmp_path / "模型 资源", "可搬迁 子目录")
    registry = registry_module.QModelRegistry(folder)
    assert registry.manifest_status == "valid"
    assert registry.list_catalog().available_count == 6
