import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from api import decision_workers as worker_module
from api import game_session
from api import web_game_api as web
from api.schemas import CommitResponse, CreateGameResponse, DecisionSummary
from game.schemas import StepResult
from test_decision_runtime import response, tool_action

BASE = "/api/games"


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    clients = []

    def new_client():
        client = Mock()
        client.chat.return_value = tool_action()
        clients.append(client)
        return client

    monkeypatch.setattr(game_session, "LLMClient", new_client)
    return clients


@pytest.fixture
def client():
    with TestClient(web.create_app(), raise_server_exceptions=False) as http:
        yield http


def create(client, mode="q_learning"):
    r = client.post(BASE, json={"mode": mode, "seed": 123})
    assert r.status_code == 200, r.text
    return CreateGameResponse.model_validate(r.json()).model_dump(mode="json")


def path(g, tail=""):
    return f"{BASE}/{g['game_id']}{tail}"


def version(g):
    return dict(lifecycle_id=g["lifecycle_id"], expected_state_version=g["state_version"])


def admit(client, g, **extra):
    return client.post(path(g, "/ai/decide"), json={**version(g), **extra})


def query(client, g, d):
    return client.get(path(g, f"/ai/decisions/{d['decision_id']}"),
                      params={"lifecycle_id": g["lifecycle_id"]})


def wait(client, g, d):
    app = client.app.state
    assert app.workers.wait_idle(app.games[g["game_id"]], 5)
    r = query(client, g, d)
    assert r.status_code == 200, r.text
    return DecisionSummary.model_validate(r.json()).model_dump(mode="json")


def pending(client, g, **extra):
    r = admit(client, g, **extra)
    assert r.status_code in (200, 202), r.text
    d = wait(client, g, r.json())
    assert d["status"] == "ready", d
    return d


def gate(g, d, **extra):
    return {**version(g), "decision_id": d["decision_id"],
            "expected_control_revision": g["control_revision"],
            "visual_ready_version": g["state_version"], "intent": "auto", **extra}


def execute(client, g, d, **extra):
    return client.post(path(g, "/ai/execute"), json=gate(g, d, **extra))


def control(client, g, command):
    r = client.post(path(g, "/control"), json=dict(lifecycle_id=g["lifecycle_id"],
                    expected_control_revision=g["control_revision"], command=command))
    assert r.status_code == 200, r.text
    return r.json()


def get(client, g):
    return client.get(path(g)).json()


def close(client, g):
    return client.delete(path(g), params={"lifecycle_id": g["lifecycle_id"]})


def error(r, status, code, retryable=False):
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code and r.json()["error"]["retryable"] is retryable
    assert r.json()["error"]["message"]


def test_F01_import_and_creation(client, mock_llm):
    script = """
import os, threading
from unittest.mock import patch
for name in ('DEEPSEEK_API_KEY', 'BASE_URL', 'OPENAI_API_KEY'):
    os.environ.pop(name, None)
with patch('dotenv.load_dotenv', side_effect=AssertionError('unexpected dotenv load')):
    before = threading.enumerate()
    from api.web_game_api import app
    assert threading.enumerate() == before and not hasattr(app.state, 'workers')
"""
    subprocess.run([sys.executable, "-B", "-c", script], check=True, timeout=10)
    for mode in ("human", "q_learning", "llm"):
        g = create(client, mode)
        assert g["mode"] == mode and g["status"] == "ready" and g["run_state"] == "active"
        assert g["state_version"] == g["control_revision"] == g["successful_steps"] == 0
        assert g["decision"] is g["last_failure"] is g["last_commit"] is None
        assert g["state"]["board"] == [[0] * 10 for _ in range(10)]
        assert len(g["state"]["available_pieces"]) == 3 and all(g["state"]["available_pieces"])
        assert g == get(client, g)
        print("F01", mode, json.dumps(g, ensure_ascii=False))
    assert len(mock_llm) == 1 and not mock_llm[0].chat.called
    error(client.post(BASE, json={"mode": "invalid-secret"}), 422, "invalid_request")


def test_F01_factory_failures_do_not_register(client, monkeypatch):
    failure = Mock(side_effect=ValueError("secret-marker"))
    monkeypatch.setattr(game_session, "LLMClient", failure)
    monkeypatch.setattr(game_session.QLearningController, "load_verified_model", failure)
    for mode, code in [("llm", "llm_unavailable"), ("q_learning", "model_unavailable")]:
        r = client.post(BASE, json={"mode": mode})
        error(r, 503, code)
        assert "secret-marker" not in r.text
    assert not client.app.state.games


def test_F02_legacy_move_shape_clear_refresh_and_version(client):
    g = create(client, "human")
    s = client.app.state.games[g["game_id"]]
    env = s.runner
    env.game_state.board.grid[0, :] = 1
    env.game_state.board.grid[:, 0] = 1
    env.game_state.board.grid[0, 0] = 0
    env.game_state.available_pieces = [None, None, [(0, 0)]]
    action = dict(piece_index=2, anchor_row=0, anchor_col=0)
    r = client.post(path(g, "/moves"), json=action)
    assert r.status_code == 200
    result = r.json()
    assert set(result) == set(StepResult.model_fields) and result["success"]
    assert result["score_gained"] == 200 and result["cleared_rows"] == result["cleared_cols"] == [0]
    assert result["batch_refreshed"] and result["state"]["board"] == [[0] * 10 for _ in range(10)]
    current = get(client, g)
    assert current["state_version"] == current["successful_steps"] == 1 and current["state"] == result["state"]
    error(client.post(path(g, "/moves"), json={**action, **version(g)}), 409, "stale_version")
    rng = env.piecegenerator.rng.getstate()
    env.game_state.available_pieces[2] = None
    r = client.post(path(g, "/moves"), json={**action, **version(current)})
    assert r.status_code == 200 and not r.json()["success"] and r.json()["error"]["code"] == "invalid_piece_index"
    assert env.piecegenerator.rng.getstate() == rng and get(client, g)["state_version"] == 1


def test_F02_terminal_and_human_concurrent_version(client):
    g = create(client, "human")
    env = client.app.state.games[g["game_id"]].runner
    env.game_state.board.grid[:] = 1
    for row, col in [(0, 0), (0, 4), (4, 0), (1, 2), (2, 1)]:
        env.game_state.board.grid[row, col] = 0
    env.game_state.available_pieces = [[(0, 0)], [(0, 0), (0, 1)], [(0, 0), (1, 0)]]
    action = {**version(g), "piece_index": 0, "anchor_row": 0, "anchor_col": 0}
    barrier = Barrier(2)
    def move():
        barrier.wait(4)
        return client.post(path(g, "/moves"), json=action)
    with ThreadPoolExecutor(2) as p:
        results = [f.result(6) for f in [p.submit(move) for _ in range(2)]]
    assert sorted(r.status_code for r in results) == [200, 409]
    assert get(client, g)["run_state"] == "finished" and get(client, g)["state_version"] == 1
    action.pop("expected_state_version")
    action.pop("lifecycle_id")
    r = client.post(path(g, "/moves"), json=action)
    assert r.status_code == 200 and r.json()["error"]["code"] == "game_already_over"


class BlockedModel:
    def __init__(self, mock):
        self.started, self.release = Event(), Event()
        mock.chat.side_effect = self.chat

    def chat(self, **kwargs):
        self.started.set()
        assert self.release.wait(8)
        return tool_action()


def test_F03_F07_blocked_http_admission_pause_and_resume(client, mock_llm):
    g = create(client, "llm")
    blocked = BlockedModel(mock_llm[0])
    try:
        r = admit(client, g)
        assert blocked.started.wait(3) and r.status_code == 202 and not blocked.release.is_set()
        d = r.json()
        assert admit(client, g).json()["decision_id"] == d["decision_id"]
        assert query(client, g, d).json()["status"] == "computing"
        error(execute(client, g, d), 409, "decision_not_ready")
        assert create(client, "human")["state_version"] == 0
        paused = control(client, g, "pause")
        assert paused["run_state"] == "paused" and paused["control_revision"] == 1
        assert query(client, g, d).status_code == 200 and mock_llm[0].chat.call_count == 1
    finally:
        blocked.release.set()
    assert wait(client, g, d)["status"] == "ready"
    error(execute(client, paused, d), 409, "paused")
    resumed = control(client, paused, "resume")
    assert resumed["run_state"] == "active" and resumed["control_revision"] == 2
    assert admit(client, resumed).status_code == 200
    error(execute(client, g, d), 409, "stale_control")
    assert execute(client, resumed, d).status_code == 200


@pytest.mark.parametrize("mode", ["q_learning", "llm"])
def test_F04_F05_continuous_AIs(client, mock_llm, mode):
    g = create(client, mode)
    s = client.app.state.games[g["game_id"]]
    old = []
    for step in range(3):
        if mode == "llm":
            e = s.runner.environment
            mock_llm[0].chat.return_value = tool_action(*e.get_legal_actions(e.game_state)[0])
        d = pending(client, g)
        before = get(client, g)
        for opts, code in [
            ({"visual_ready_version": g["state_version"] + 1}, "visual_not_ready"),
            ({"expected_state_version": g["state_version"] + 1}, "stale_version"),
            ({"expected_control_revision": 99}, "stale_control"),
            ({"lifecycle_id": "wrong"}, "stale_lifecycle"),
        ]:
            error(execute(client, g, d, **opts), 409, code)
        assert get(client, g) == before
        barrier = Barrier(2)
        def submit():
            barrier.wait(4)
            return execute(client, g, d)
        with ThreadPoolExecutor(2) as p:
            a, b = [f.result(6) for f in [p.submit(submit) for _ in range(2)]]
        assert a.status_code == b.status_code == 200 and a.json() == b.json()
        receipt = CommitResponse.model_validate(a.json()).model_dump(mode="json")
        assert receipt["action"] == d["selected_action"]
        assert receipt["state_version"] == receipt["successful_steps"] == step + 1
        assert receipt["result"]["batch_refreshed"] is (step == 2)
        assert receipt["run_state"] == "active" and receipt["control_revision"] == 0
        old.append((g, d, receipt))
        g = get(client, g)
        assert g["state"] == receipt["result"]["state"]
    source, first, _ = old[0]
    error(execute(client, source, first), 409, "stale_version")
    source, last, receipt = old[-1]
    paused = control(client, g, "pause")
    assert execute(client, source, last).json() == receipt
    assert paused["control_revision"] == 1


def test_F06_legacy_never_calls_runner(client, monkeypatch):
    g = create(client)
    s = client.app.state.games[g["game_id"]]
    play = Mock(side_effect=AssertionError("legacy path called"))
    monkeypatch.setattr(s.runner, "play_step", play)
    d = pending(client, g)
    pa = control(client, g, "pause")
    for body in ({}, gate(pa, d)):
        error(client.post(path(g, "/ai/step"), json=body), 409, "legacy_step_requires_gate")
    assert not play.called and get(client, g)["state_version"] == 0


@pytest.mark.parametrize("reuse", [True, False])
def test_F08_single_step(client, reuse):
    g = create(client)
    if reuse:
        d = pending(client, g)
    g = control(client, g, "pause")
    extra = dict(purpose="single_step", expected_control_revision=g["control_revision"])
    ready = pending(client, g, **extra)
    if reuse:
        assert ready["decision_id"] == d["decision_id"]
    data = gate(g, ready)
    data = {k: v for k, v in data.items() if k not in ("visual_ready_version", "intent")}
    p = client.post(path(g, "/ai/single-step/permit"), json=data)
    assert p.status_code == 200 and client.post(path(g, "/ai/single-step/permit"), json=data).json() == p.json()
    token = p.json()["step_permit"]
    r = execute(client, g, ready, intent="single_step", step_permit=token)
    assert r.status_code == 200 and r.json()["run_state"] == "paused"
    assert execute(client, g, ready, intent="single_step", step_permit=token).json() == r.json()
    latest = get(client, g)
    another = pending(client, latest, **extra)
    error(execute(client, latest, another, intent="single_step", step_permit=token), 409, "invalid_step_permit")
    assert get(client, g)["successful_steps"] == 1


@pytest.mark.parametrize("fault,code,calls", [
    ("sdk", "decision_failed", 1), ("json", "invalid_tool_json", 1),
    ("params", "invalid_tool_arguments", 1), ("rules", "invalid_piece_index", 3),
])
def test_F08_F09_failure_and_explicit_retry(client, mock_llm, fault, code, calls):
    g = create(client, "llm")
    g = control(client, g, "pause")
    chat = mock_llm[0].chat
    if fault == "sdk":
        chat.side_effect = ValueError("hidden-secret")
    elif fault == "json":
        chat.return_value = response("{")
    elif fault == "params":
        chat.return_value = tool_action(3)
    else:
        client.app.state.games[g["game_id"]].runner.environment.game_state.available_pieces[1] = None
        chat.return_value = tool_action(1)
    params = dict(purpose="single_step", expected_control_revision=g["control_revision"])
    failed = wait(client, g, admit(client, g, **params).json())
    assert failed["status"] == "failed" and failed["failure"]["code"] == code and chat.call_count == calls
    assert "hidden-secret" not in str(failed)
    assert get(client, g)["successful_steps"] == 0 and get(client, g)["run_state"] == "paused"
    error(admit(client, g, **params), 409, "explicit_retry_required")
    chat.side_effect = None
    chat.return_value = tool_action()
    fresh = pending(client, g, retry_of=failed["decision_id"], **params)
    assert fresh["decision_id"] != failed["decision_id"] and chat.call_count == calls + 1

def test_F09_HTTP_timeout_keeps_capacity(monkeypatch, mock_llm):
    now = [0]
    monkeypatch.setattr(worker_module, "monotonic", lambda: now[0])
    monkeypatch.setattr(web, "DecisionWorkers", lambda: worker_module.DecisionWorkers(
        llm=worker_module.Capacity(1, 0, 5, 10)))
    with TestClient(web.create_app()) as c:
        g, other = create(c, "llm"), create(c, "llm")
        blocked = BlockedModel(mock_llm[0])
        pool = c.app.state.workers
        session = c.app.state.games[g["game_id"]]
        try:
            d = admit(c, g).json()
            assert blocked.started.wait(3)
            error(admit(c, other), 503, "capacity_exceeded", True)
            with pool._condition:
                now[0] = 11
                pool._condition.notify_all()
                assert pool._condition.wait_for(lambda: session.current_decision.status == "timed_out", 3)
            assert query(c, g, d).json()["failure"]["code"] == "decision_timeout"
            assert get(c, g)["state_version"] == 0 and get(c, g)["run_state"] == "paused"
            error(admit(c, other), 503, "capacity_exceeded", True)
        finally:
            blocked.release.set()
        assert pool.wait_idle(session, 3)
        assert query(c, g, d).json()["status"] == "timed_out"
        assert pending(c, other)["state_version"] == 0


def test_F10_close_running_reopen_independent(client, mock_llm):
    old = create(client, "llm")
    old_session = client.app.state.games[old["game_id"]]
    blocked = BlockedModel(mock_llm[0])
    try:
        d = admit(client, old).json()
        assert blocked.started.wait(3)
        assert close(client, old).status_code == 204
        fresh = create(client, "llm")
        assert old["state_version"] == fresh["state_version"] == 0
        assert old["lifecycle_id"] != fresh["lifecycle_id"]
        error(query(client, old, d), 404, "game_not_found")
        error(admit(client, old), 404, "game_not_found")
        error(execute(client, fresh, d, lifecycle_id=old["lifecycle_id"]), 409, "stale_lifecycle")
        d2 = pending(client, fresh)
        assert d2["decision_id"] != d["decision_id"]
    finally:
        blocked.release.set()
    assert client.app.state.workers.wait_idle(old_session, 3)
    assert old_session.closed and old_session.state_version == get(client, fresh)["state_version"] == 0
    assert close(client, fresh).status_code == 204
    assert not client.app.state.games
    error(execute(client, fresh, d2), 404, "game_not_found")


def test_F10_close_and_execute_race(client):
    g = create(client)
    d = pending(client, g)
    s = client.app.state.games[g["game_id"]]
    barrier = Barrier(2)
    def submit(op):
        barrier.wait(4)
        return op()
    with ThreadPoolExecutor(2) as p:
        a = p.submit(submit, lambda: execute(client, g, d))
        b = p.submit(submit, lambda: close(client, g))
        receipt, exit_response = a.result(6), b.result(6)
    assert exit_response.status_code == 204
    assert receipt.status_code in (200, 404, 409)
    assert s.state_version == s.successful_steps == int(receipt.status_code == 200)
    assert s.closed and not client.app.state.games


def test_F11_lifespan_isolation_and_shutdown(monkeypatch, mock_llm):
    monkeypatch.setattr(web, "DecisionWorkers", lambda: worker_module.DecisionWorkers(
        llm=worker_module.Capacity(1, 1, 5, 20)))
    first = web.create_app()
    second = web.create_app()
    with TestClient(second) as b:
        with TestClient(first) as a:
            running, queued = create(a, "llm"), create(a, "llm")
            pool = first.state.workers
            held = first.state.games[running["game_id"]]
            waiting = first.state.games[queued["game_id"]]
            block = BlockedModel(mock_llm[0])
            try:
                admit(a, running)
                assert block.started.wait(3)
                assert admit(a, queued).json()["status"] == "queued"
                error(b.get(path(running)), 404, "game_not_found")
                assert create(b)["state_version"] == 0
            except BaseException:
                block.release.set()
                raise
        try:
            assert held.closed and waiting.closed and pool.wait_idle(waiting, 0)
            assert not pool.wait_idle(held, 0) and not first.state.games
            assert not mock_llm[1].chat.called
            assert second.state.workers is not pool and create(b)["state_version"] == 0
        finally:
            block.release.set()
            pool.shutdown(wait=True)
        assert pool.wait_idle(held, 0) and not any(t.is_alive() for t in pool._threads)
    with TestClient(first):
        assert first.state.workers is not pool


def test_F12_openapi_schema_and_safe_error(client, monkeypatch):
    g = create(client)
    d = pending(client, g)
    fields = gate(g, d)
    for body in (
        {k: v for k, v in fields.items() if k != "visual_ready_version"},
        {**fields, "expected_state_version": False},
        {**fields, "expected_control_revision": True},
        {**fields, "visual_ready_version": "0"},
        {**fields, "action": {"input": "hidden-secret"}},
    ):
        r = client.post(path(g, "/ai/execute"), json=body)
        error(r, 422, "invalid_request")
        assert "hidden-secret" not in r.text
    sample = json.dumps(query(client, g, d).json(), allow_nan=False)
    assert json.loads(sample)["decision_duration_ms"] >= 0
    schema = client.get("/openapi.json").json()
    game = BASE + "/{game_id}"
    decision = game + "/ai/decisions/{decision_id}"
    assert {url: set(methods) for url, methods in schema["paths"].items()} == {
        "/api/models/q-learning": {"get"},
        "/api/models/llm": {"get"},
        "/api/models/llm/validate": {"post"},
        BASE: {"post"},
        game: {"get", "delete"},
        game + "/moves": {"post"},
        game + "/ai/decide": {"post"},
        decision: {"get"},
        decision + "/q-analysis": {"get"},
        decision + "/events": {"get"},
        game + "/ai/execute": {"post"},
        game + "/control": {"post"},
        game + "/ai/single-step/permit": {"post"},
        game + "/ai/step": {"post"},
    }
    assert "202" in schema["paths"][BASE + "/{game_id}/ai/decide"]["post"]["responses"]
    definitions = schema["components"]["schemas"]
    assert set(definitions["StepResult"]["properties"]) == set(StepResult.model_fields)
    assert definitions["ExecuteRequest"]["additionalProperties"] is False
    assert {"selected_action", "decision_duration_ms"} <= definitions["DecisionSummary"]["properties"].keys()
    assert {"state_version", "control_revision"} <= definitions["CommitResponse"]["properties"].keys()
    assert client.get(path({"game_id": "missing"})).json()["detail"] == "游戏不存在"
    action = dict(piece_index=0, anchor_row=0, anchor_col=0)
    assert client.post(path(g, "/moves"), json=action).json()["detail"] == "模式不符合要求"
    h = create(client, "human")
    error(client.post(path(h, "/moves"), json={**action, "expected_state_version": 0}), 422, "invalid_request")
    monkeypatch.setattr(web, "create_game_session", Mock(side_effect=RuntimeError("hidden-secret")))
    r = client.post(BASE, json={"mode": "human"})
    error(r, 500, "internal_error")
    assert "hidden-secret" not in r.text

def test_F01_response_validation_precedes_registration(client, monkeypatch):
    create_real = web.create_game_session

    def broken(mode, seed):
        session = create_real(mode, seed)
        session.state_version = -1
        return session

    monkeypatch.setattr(web, "create_game_session", broken)
    error(client.post(BASE, json={"mode": "human"}), 500, "internal_error")
    assert not client.app.state.games


def test_F11_startup_failure_releases_partial_pool(monkeypatch):
    threads = []
    start_thread = worker_module.DecisionWorkers._start_thread

    def fail_after_one(self, target, *args):
        if threads:
            raise RuntimeError("test startup failure")
        start_thread(self, target, *args)
        threads.extend(self._threads)

    monkeypatch.setattr(worker_module.DecisionWorkers, "_start_thread", fail_after_one)
    app = web.create_app()
    with pytest.raises(RuntimeError, match="test startup failure"):
        with TestClient(app):
            pytest.fail("startup should have failed")
    assert len(threads) == 1 and not threads[0].is_alive()


def test_F12_human_publish_fault_rolls_back(client, monkeypatch):
    g = create(client, "human")
    env = client.app.state.games[g["game_id"]].runner
    rng = env.piecegenerator.rng.getstate()
    publish = env._publish_step

    def fail(prepared):
        publish(prepared)
        raise ValueError("hidden-secret")

    monkeypatch.setattr(env, "_publish_step", fail)
    r = client.post(path(g, "/moves"), json={"piece_index": 0, "anchor_row": 0, "anchor_col": 0})
    error(r, 500, "publish_failed")
    assert "hidden-secret" not in r.text
    assert get(client, g) == g and env.piecegenerator.rng.getstate() == rng
