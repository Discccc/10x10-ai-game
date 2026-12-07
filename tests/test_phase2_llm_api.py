import json
from threading import Event
from time import monotonic, sleep

from fastapi.testclient import TestClient
import httpx
import pytest

from agents.llm import providers
from api import web_game_api
from api.decision_workers import Capacity, DecisionWorkers
from test_phase2_llm_agent import chat_reply
from test_phase2_llm_providers import ACTION, TEST_CREDENTIAL, TOOL_NAME


BASE = "/api/models/llm"
VALIDATE = f"{BASE}/validate"
SELECTION = {"provider_id": "deepseek", "model_id": "deepseek-flash"}


def bindings(http):
    return {
        "lifecycle_id": http["lifecycle_id"],
        "expected_state_version": http["state_version"],
        "expected_control_revision": http["control_revision"],
    }


def open_game(client, selection=SELECTION, key=TEST_CREDENTIAL):
    response = client.post("/api/games", json={"mode": "llm", "seed": 42,
                                                "llm": {**selection, "api_key": key}})
    assert response.status_code == 200, response.text
    return response.json()


def admit(client, game):
    response = client.post(f"/api/games/{game['game_id']}/ai/decide", json=bindings(game))
    assert response.status_code == 202, response.text
    return f"/api/games/{game['game_id']}/ai/decisions/{response.json()['decision_id']}"


def await_terminal(client, path, game, seconds=3):
    until = monotonic() + seconds
    while monotonic() < until:
        result = client.get(path, params={"lifecycle_id": game["lifecycle_id"]}).json()
        if result["status"] not in ("queued", "computing"):
            return result
        sleep(0.01)
    pytest.fail("decision did not finish")


def trace(client, path, game):
    response = client.get(path + "/events", params={"lifecycle_id": game["lifecycle_id"]})
    assert response.status_code == 200, response.text
    return response.json()


def mock_app(handler):
    def factory(config):
        return providers.create_provider(config, transport=httpx.MockTransport(handler))

    return web_game_api.create_app(llm_provider_factory=factory)


def test_catalog_and_static_validation_do_not_dispatch():
    app = mock_app(lambda _: pytest.fail("static validation dispatched HTTP"))
    with TestClient(app) as client:
        catalog = client.get(BASE).json()
        known = {item["provider_id"]: item for item in catalog["providers"]}
        assert set(known) == {"deepseek", "openai", "anthropic", "google", "qwen", "kimi", "glm", "doubao", "custom"}
        assert known["deepseek"]["default_base_url"] == "https://api.deepseek.com"
        assert known["custom"]["default_base_url"] is None
        assert known["google"]["models"][0]["capabilities"]["tool_calling"] is True
        response = client.post(VALIDATE, json={**SELECTION, "model_id": "manual-id"})
        assert response.status_code == 200
        assert response.json()["capabilities"] == {"tool_calling": None, "reasoning_options": []}
        assert response.json()["connection"] == "not_checked" and response.json()["tools"] == "not_checked"
        response = client.post(VALIDATE, json={
            **SELECTION, "model_id": "manual-id", "reasoning_effort": "max", "api_key": TEST_CREDENTIAL,
        })
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "unsupported_reasoning_effort"
        assert TEST_CREDENTIAL not in response.text


def test_connection_and_tool_probes_are_explicit_and_single_request():
    requests = []

    def respond(outgoing):
        requests.append(outgoing)
        assert outgoing.headers["authorization"] == f"Bearer {TEST_CREDENTIAL}"
        if outgoing.method == "GET":
            assert outgoing.url.path == "/models"
            return httpx.Response(200, json={"data": []})
        payload = json.loads(outgoing.content)
        assert payload["reasoning_effort"] == "low"
        assert payload["tools"][0]["function"]["name"] == TOOL_NAME
        return chat_reply(json.dumps(ACTION))

    with TestClient(mock_app(respond)) as client:
        body = {**SELECTION, "api_key": TEST_CREDENTIAL, "check": "connection"}
        response = client.post(VALIDATE, json=body)
        assert response.status_code == 200
        assert response.json()["connection"] == "verified" and response.json()["tools"] == "not_checked"
        body.update(check="tools", reasoning_effort="low")
        assert client.post(VALIDATE, json=body).json()["error"]["code"] == "billable_probe_confirmation_required"
        response = client.post(VALIDATE, json={**body, "allow_billable": True})
        assert response.status_code == 200, response.text
        assert response.json()["tools"] == "verified" and response.json()["reasoning_check"] == "accepted"
        assert client.app.state.games == {}
        assert [r.method for r in requests] == ["GET", "POST"]
        assert TEST_CREDENTIAL not in response.text


@pytest.mark.parametrize(("status", "safe_code"), [(401, "provider_auth_failed"), (429, "provider_rate_limited")])
def test_auth_probe_redacts_upstream_http_error(status, safe_code):
    upstream = mock_app(lambda _: httpx.Response(status, json={"detail": TEST_CREDENTIAL}))
    with TestClient(upstream) as client:
        response = client.post(VALIDATE, json={**SELECTION, "check": "connection", "api_key": TEST_CREDENTIAL})
        assert response.status_code == status
        assert response.json()["error"]["code"] == safe_code
        assert TEST_CREDENTIAL not in response.text


def test_tool_probe_requires_the_correct_call_and_arguments():
    with TestClient(mock_app(lambda _: chat_reply(json.dumps({**ACTION, "anchor_row": True})))) as client:
        response = client.post(VALIDATE, json={**SELECTION, "check": "tools", "allow_billable": True,
                                               "api_key": TEST_CREDENTIAL})
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "provider_tools_unverified"


def test_legacy_llm_without_process_credential_preserves_503(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    with TestClient(web_game_api.create_app()) as client:
        response = client.post("/api/games", json={"mode": "llm"})
        assert response.status_code == 503 and response.json()["error"]["code"] == "llm_unavailable"


def test_bad_or_misplaced_config_has_no_side_effects():
    with TestClient(mock_app(lambda _: pytest.fail("invalid request dispatched HTTP"))) as client:
        response = client.post("/api/games", json={"mode": "human", "llm": {**SELECTION, "api_key": TEST_CREDENTIAL}})
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "llm_config_not_applicable"
        response = client.post("/api/games", json={"mode": "llm", "llm": {**SELECTION,
                               "api_key": TEST_CREDENTIAL, "base_url": f"https://host.example/?k={TEST_CREDENTIAL}"}})
        assert response.json()["error"]["code"] == "invalid_base_url"
        assert TEST_CREDENTIAL not in response.text
        assert client.app.state.games == {}


def test_parallel_sessions_bind_distinct_credentials_and_execute_once():
    seen = []
    other = "separate-synthetic-fixture"

    def respond(outgoing):
        payload = json.loads(outgoing.content)
        seen.append((outgoing.url.host, payload["model"], outgoing.headers["authorization"]))
        action = {**ACTION, "anchor_row": 3 if outgoing.url.host == "api.openai.com" else 2}
        if outgoing.url.host == "api.deepseek.com":
            response = chat_reply(json.dumps(action))
            document = response.json()
            document["model"] = document["choices"][0]["message"]["reasoning_content"] = TEST_CREDENTIAL
            return httpx.Response(200, json=document)
        return httpx.Response(200, json={
            "status": "completed", "model": other,
            "output": [{"type": "reasoning", "encrypted_content": other},
                       {"type": "function_call", "name": TOOL_NAME, "call_id": "call_2",
                        "arguments": json.dumps(action)}],
            "usage": {"input_tokens": 10, "output_tokens": 3, "total_tokens": 13,
                      "output_tokens_details": {"reasoning_tokens": 1}},
        })

    with TestClient(mock_app(respond)) as client:
        first = open_game(client)
        second = open_game(client, {"provider_id": "openai", "model_id": "gpt-5-mini",
                                    "reasoning_effort": "medium"}, other)
        assert not seen
        path1, path2 = admit(client, first), admit(client, second)
        for original, path in ((first, path1), (second, path2)):
            provider_id = original["llm"]["provider_id"]
            decision = await_terminal(client, path, original)
            assert decision["status"] == "ready"
            assert decision["selected_action"]["anchor_row"] == (2 if provider_id == "deepseek" else 3)
            page = trace(client, path, original)
            assert trace(client, path, original) == page
            game_path = f"/api/games/{original['game_id']}"
            assert client.get(game_path).json()["state"] == original["state"]
            result = next(e["payload"] for e in page["events"] if e["type"] == "model_response")
            assert result["model"] == original["llm"]["model_id"]
            assert result["provider_id"] == provider_id
            if provider_id == "openai":
                assert result["usage"]["reasoning_tokens"] == 1
            raw = json.dumps({"created": original, "trace": page})
            assert TEST_CREDENTIAL not in raw and other not in raw
            execute = {**bindings(original), "decision_id": decision["decision_id"],
                       "intent": "auto", "visual_ready_version": 0}
            committed = client.post(game_path + "/ai/execute", json=execute)
            replay = client.post(game_path + "/ai/execute", json=execute)
            assert committed.status_code == 200 and replay.json() == committed.json()
            assert replay.json()["successful_steps"] == 1
            assert client.get(game_path).json()["state_version"] == 1
        assert sorted(seen) == [
            ("api.deepseek.com", "deepseek-flash", f"Bearer {TEST_CREDENTIAL}"),
            ("api.openai.com", "gpt-5-mini", f"Bearer {other}"),
        ]


@pytest.mark.parametrize("operation", ["close", "deadline"])
def test_running_request_can_return_but_cannot_trigger_retry_after_termination(monkeypatch, operation):
    if operation == "deadline":
        monkeypatch.setattr(web_game_api, "DecisionWorkers",
                            lambda: DecisionWorkers(llm=Capacity(1, 1, 1, 0.4)))
    entered, release = Event(), Event()
    timeouts = []

    def respond(outgoing):
        timeouts.append(outgoing.extensions["timeout"]["read"])
        entered.set()
        assert release.wait(3)
        return chat_reply(json.dumps({**ACTION, "anchor_row": 9, "anchor_col": 9}))

    with TestClient(mock_app(respond)) as client:
        game = open_game(client)
        game_path = f"/api/games/{game['game_id']}"
        session = client.app.state.games[game["game_id"]]
        session.runner.environment.game_state.available_pieces[0] = None
        path = admit(client, game)
        try:
            assert entered.wait(2)
            if operation == "close":
                assert client.delete(game_path, params={"lifecycle_id": game["lifecycle_id"]}).status_code == 204
            else:
                assert await_terminal(client, path, game)["status"] == "timed_out"
                assert 0 < timeouts[0] <= 0.4
            assert not client.app.state.workers.wait_idle(session, 0)
        finally:
            release.set()
        assert client.app.state.workers.wait_idle(session, 3)
        assert len(timeouts) == 1 and session.state_version == 0
        if operation == "deadline":
            assert not any(e["type"] == "model_response" for e in trace(client, path, game)["events"])


def test_real_loopback_gemini_ready_trace_and_commit():
    import socket
    from threading import Thread

    import uvicorn

    def respond(outgoing):
        assert outgoing.headers["x-goog-api-key"] == TEST_CREDENTIAL
        return httpx.Response(200, json={"candidates": [{
            "finishReason": "STOP",
            "content": {"parts": [{"functionCall": {"name": TOOL_NAME, "args": ACTION}}]},
        }]})

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(mock_app(respond), log_level="error", access_log=False,
                                               timeout_graceful_shutdown=3))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            until = monotonic() + 4
            while not server.started and monotonic() < until and thread.is_alive():
                sleep(0.01)
            assert server.started
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=4) as client:
                game = open_game(client, {"provider_id": "google", "model_id": "gemini-3.6-flash"})
                path = admit(client, game)
                decision = await_terminal(client, path, game)
                assert decision["status"] == "ready" and decision["selected_action"] == ACTION
                assert [e["payload"]["provider_id"] for e in trace(client, path, game)["events"]
                        if e["type"] == "model_response"] == ["google"]
                commit = client.post(f"/api/games/{game['game_id']}/ai/execute",
                                     json={**bindings(game), "decision_id": decision["decision_id"],
                                           "intent": "auto", "visual_ready_version": 0})
                assert commit.status_code == 200 and commit.json()["state_version"] == 1
        finally:
            server.should_exit = True
            thread.join(6)
        assert not thread.is_alive()


def test_provider_runtime_failure_has_matching_trace_error():
    app = mock_app(lambda _: httpx.Response(401, text=TEST_CREDENTIAL))
    with TestClient(app) as client:
        game = open_game(client)
        path = admit(client, game)
        decision = await_terminal(client, path, game)
        assert decision["failure"]["code"] == "provider_auth_failed"
        page = trace(client, path, game)
        failures = [e["payload"]["failure"] for e in page["events"] if e["type"] == "model_request_failed"]
        assert failures == [decision["failure"]]
        assert TEST_CREDENTIAL not in json.dumps(page)
