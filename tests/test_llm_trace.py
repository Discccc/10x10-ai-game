"""MC-006 acceptance tests using the real app and a controlled SDK substitute."""
import json
from time import monotonic
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from types import SimpleNamespace

import pytest

from api import decision_runtime as rt
from api import decision_workers as worker_module
from api import web_game_api as web
from test_decision_runtime import environment, fingerprint, response, tool_action
from test_game_api import (
    BASE, admit, client, close, control, create, error, execute, get,
    mock_llm, path, pending, version, wait,
)


def events(http, game, decision, **params):
    return http.get(path(game, f"/ai/decisions/{decision['decision_id']}/events"),
                    params={"lifecycle_id": game["lifecycle_id"], **params})


def page(http, game, decision, **params):
    reply = events(http, game, decision, **params)
    assert reply.status_code == 200, reply.text
    return reply.json()


def kinds(trace):
    return [e["type"] for e in trace["events"]]


def active_session(http, game):
    return http.app.state.games[game["game_id"]]


class HeldSDK:
    def __init__(self, sdk, result=None):
        self.entered = Event()
        self.release = Event()
        self.result = tool_action() if result is None else result
        sdk.chat.side_effect = self.chat

    def chat(self, **kwargs):
        self.entered.set()
        assert self.release.wait(5), "test failed to release Mock SDK"
        return self.result


def test_T01_T06_T15_T17_incremental_read_before_sdk_returns(client, mock_llm):
    game = create(client, "llm")
    held = HeldSDK(mock_llm[0])
    reply = admit(client, game)
    assert reply.status_code == 202, reply.text
    decision = reply.json()
    try:
        assert held.entered.wait(2)
        with ThreadPoolExecutor(max_workers=1) as executor:
            try:
                partial = executor.submit(page, client, game, decision).result(2)
            except TimeoutError:
                held.release.set()
                raise
        assert partial["decision_status"] == "computing"
        assert partial["state_version"] == game["state_version"]
        assert kinds(partial) == ["observation", "model_request_started"]
        assert [e["seq"] for e in partial["events"]] == [1, 2]
        assert partial["events"][0]["payload"]["state"] == game["state"]
        assert partial["events"][0]["payload"]["board_text"]
        assert not partial["has_more"]
        assert page(client, game, decision) == partial
        empty = page(client, game, decision, after_seq=2)
        assert empty["events"] == [] and empty["next_after_seq"] == 2
        assert admit(client, game).json()["decision_id"] == decision["decision_id"]
        assert mock_llm[0].chat.call_count == 1
        assert get(client, game)["state"] == game["state"]
    finally:
        held.release.set()

    ready = wait(client, game, decision)
    assert ready["status"] == "ready"
    tail = page(client, game, decision, after_seq=partial["next_after_seq"])
    assert kinds(tail) == ["model_response", "tool_call", "validation", "validation",
                           "validation", "validation", "decision_ready"]
    assert tail["events"][0]["duration_ms"] > 0
    assert tail["events"][-1]["attempt_index"] is None
    unchanged = get(client, game)
    assert unchanged["state"] == game["state"]
    assert unchanged["state_version"] == unchanged["successful_steps"] == 0

BAD_POSITION = "invalid_position"
ACTION = {"piece_index": 0, "anchor_row": 0, "anchor_col": 0}
OLD_PATHS = {
    "/api/models/q-learning": {"get"},
    BASE: {"post"},
    BASE + "/{game_id}": {"get", "delete"},
    BASE + "/{game_id}/moves": {"post"},
    BASE + "/{game_id}/ai/decide": {"post"},
    BASE + "/{game_id}/ai/decisions/{decision_id}": {"get"},
    BASE + "/{game_id}/ai/decisions/{decision_id}/q-analysis": {"get"},
    BASE + "/{game_id}/ai/execute": {"post"},
    BASE + "/{game_id}/control": {"post"},
    BASE + "/{game_id}/ai/single-step/permit": {"post"},
    BASE + "/{game_id}/ai/step": {"post"},
}
TRACE_PATH = BASE + "/{game_id}/ai/decisions/{decision_id}/events"


def sample(label, payload):
    print("MC006_SAMPLE", label, json.dumps(payload, separators=(",", ":")))


def req_decision(http, game, **kwargs):
    reply = admit(http, game, **kwargs)
    assert reply.status_code in (200, 202), reply.text
    return reply.json()


def find(trace, kind):
    return [e for e in trace["events"] if e["type"] == kind]


def rule_events(trace):
    return [e for e in find(trace, "validation") if e["payload"]["stage"] == "game_rules"]


def out_of_board():
    return tool_action(1, 9, 9)


def test_T02_T09_T11_metadata_and_concurrent_commit_replay(client, mock_llm):
    game = create(client, "llm")
    sdk = mock_llm[0]
    sdk.model = "deepseek-flash"
    sdk.chat.return_value.model = "deepseek-chat"
    sdk.chat.return_value.usage = SimpleNamespace(prompt_tokens=97, completion_tokens=13, total_tokens=110)
    decision = pending(client, game)
    ready = page(client, game, decision)
    assert [e["payload"]["stage"] for e in find(ready, "validation")] == [
        "tool_selection", "json_parse", "argument_schema", "game_rules",
    ]
    assert all(e["payload"]["outcome"] == "accepted" for e in find(ready, "validation"))
    assert all(e["attempt_index"] == 1 for e in ready["events"][:-1])
    assert find(ready, "model_response")[0]["payload"] == {
        "model": "deepseek-chat", "finish_reason": "tool_calls", "truncated": False,
        "tool_call_count": 1,
        "usage": {"prompt_tokens": 97, "completion_tokens": 13, "total_tokens": 110},
    }
    request = find(ready, "model_request_started")[0]["payload"]
    assert request["model"] == "deepseek-flash" and request["tool_names"] == ["place_piece"]
    assert request["messages"][1]["text"] == sdk.chat.call_args.kwargs["messages"][1]["content"]
    tool = find(ready, "tool_call")[0]["payload"]
    assert tool["tool_name"] == "place_piece" and tool["representation"] == "safe"
    assert json.loads(tool["arguments_preview"]) == ACTION
    assert ready["decision_status"] == "ready" and "state_updated" not in kinds(ready)
    sample("ready", page(client, game, decision, after_seq=8))
    with ThreadPoolExecutor(max_workers=2) as executor:
        calls = [executor.submit(execute, client, game, decision) for _ in range(2)]
        replies = [call.result(3) for call in calls]
    assert all(reply.status_code == 200 for reply in replies)
    assert replies[0].json() == replies[1].json()
    receipt = replies[0].json()
    committed = page(client, game, decision, after_seq=ready["next_after_seq"])
    assert kinds(committed) == ["execution_started", "state_updated"]
    assert committed["decision_status"] == "consumed" and committed["state_version"] == game["state_version"]
    expected_start = {"action": ACTION, "intent": "auto"}
    assert committed["events"][0]["payload"] == expected_start
    assert committed["events"][1]["payload"]["receipt"] == receipt
    assert receipt["from_version"] == 0 and receipt["state_version"] == receipt["successful_steps"] == 1
    assert receipt["result"]["state"] == get(client, game)["state"]
    assert committed["events"][1]["duration_ms"] > 0
    assert all(e["attempt_index"] is None for e in committed["events"])
    assert sdk.chat.call_count == 1
    assert page(client, game, decision, after_seq=ready["next_after_seq"]) == committed
    sample("commit", committed)


@pytest.mark.parametrize("reason", [BAD_POSITION, "invalid_piece_index"])
def test_T03_retry_uses_original_feedback(client, mock_llm, reason):
    game = create(client, "llm")
    first = out_of_board()
    if reason == "invalid_piece_index":
        initial = pending(client, game)
        assert execute(client, game, initial).status_code == 200
        game = get(client, game)
        first = tool_action()
    env = environment(active_session(client, game))
    valid = env.get_legal_actions(env.game_state)[0]
    sdk = mock_llm[0]
    sdk.chat.reset_mock()
    sdk.chat.side_effect = [first, tool_action(*valid)]
    decision = pending(client, game)
    trace = page(client, game, decision)
    rules = rule_events(trace)
    assert [e["attempt_index"] for e in rules] == [1, 2]
    assert [(e["payload"]["outcome"], e["payload"]["retry_allowed"]) for e in rules] == [
        ("rejected", True), ("accepted", False),
    ]
    assert rules[0]["payload"]["failure"]["code"] == reason
    assert rules[0]["payload"]["action"] is not None
    assert rules[1]["payload"]["action"] == decision["selected_action"]
    retry, = find(trace, "retry_started")
    assert retry["seq"] == rules[0]["seq"] + 1 and retry["attempt_index"] == 2
    assert retry["payload"] == {"previous_attempt": 1, "failure": rules[0]["payload"]["failure"]}
    assert sdk.chat.call_count == 2
    feedback = sdk.chat.call_args_list[1].kwargs["messages"][1]["content"]
    assert f"错误代码：{reason}" in feedback and "上一次放置 action" in feedback
    second_request = find(trace, "model_request_started")[1]
    assert second_request["payload"]["messages"][1] == {
        "role": "user", "representation": "redacted", "text": None,
    }
    if reason == BAD_POSITION:
        sample("retry", page(client, game, decision, after_seq=rules[0]["seq"] - 1, limit=2))


def test_T04_three_app_attempts_then_terminal(client, mock_llm):
    game = create(client, "llm")
    sdk = mock_llm[0]
    sdk.chat.return_value = out_of_board()
    decision = wait(client, game, req_decision(client, game))
    trace = page(client, game, decision)
    assert [e["attempt_index"] for e in find(trace, "model_request_started")] == [1, 2, 3]
    assert [e["payload"]["previous_attempt"] for e in find(trace, "retry_started")] == [1, 2]
    assert [e["payload"]["retry_allowed"] for e in rule_events(trace)] == [True, True, False]
    assert trace["decision_status"] == "failed" and decision["failure"]["code"] == BAD_POSITION
    assert trace["events"][-1]["payload"]["outcome"] == "failed"
    assert trace["events"][-1]["attempt_index"] is None
    assert "decision_ready" not in kinds(trace) and "state_updated" not in kinds(trace)
    assert sdk.chat.call_count == 3
    sample("exhausted", page(client, game, decision, after_seq=trace["next_after_seq"] - 2))


@pytest.mark.parametrize(("kind", "stage", "number"), [
    ("no_call", "tool_selection", 0), ("no_tool_finish", "tool_selection", 0),
    ("empty_choices", "tool_selection", 0),
    ("two_calls", "tool_selection", 2), ("wrong_name", "tool_selection", 1),
    ("json", "json_parse", 1), ("missing", "argument_schema", 1), ("extra", "argument_schema", 1),
    ("type", "argument_schema", 1), ("bounds", "argument_schema", 1),
])
def test_T05_tool_selection_and_argument_rejections(client, mock_llm, kind, stage, number):
    values = {
        "json": "{broken", "missing": '{"piece_index":0}',
        "extra": json.dumps({**ACTION, "other": 0}),
        "type": json.dumps({**ACTION, "anchor_col": True}),
        "bounds": json.dumps({**ACTION, "anchor_col": 10}),
    }
    answer = response(values.get(kind, json.dumps(ACTION)))
    choice = answer.choices[0]
    calls = choice.message.tool_calls
    if kind == "empty_choices":
        answer.choices = []
    elif kind == "no_call":
        choice.message.tool_calls = None
    elif kind == "no_tool_finish":
        choice.finish_reason, choice.message.tool_calls = "stop", []
    elif kind == "two_calls":
        calls.append(calls[0])
    elif kind == "wrong_name":
        calls[0].function.name = "another_tool"

    game = create(client, "llm")
    mock_llm[0].chat.return_value = answer
    decision = wait(client, game, req_decision(client, game))
    trace = page(client, game, decision)
    assert trace["decision_status"] == "failed"
    assert len(find(trace, "tool_call")) == number
    stages = ["tool_selection", "json_parse", "argument_schema"]
    validations = find(trace, "validation")
    assert [e["payload"]["stage"] for e in validations] == stages[:stages.index(stage) + 1]
    rejected = validations[-1]["payload"]
    expected_code = {"no_tool_finish": "no_tool_call", "two_calls": "invalid_tool_count",
                     "wrong_name": "invalid_tool_name"}.get(kind) or {
        "tool_selection": "invalid_tool_selection", "json_parse": "invalid_tool_json",
        "argument_schema": "invalid_tool_arguments"}[stage]
    assert rejected["outcome"] == "rejected" and not rejected["retry_allowed"]
    assert rejected["failure"]["code"] == expected_code and rejected["action"] is None
    assert "retry_started" not in kinds(trace) and mock_llm[0].chat.call_count == 1


@pytest.mark.parametrize("phase", ["computing", "ready"])
def test_T07_pause_read_resume_pending(client, mock_llm, phase):
    game = create(client, "llm")
    if phase == "computing":
        hold = HeldSDK(mock_llm[0])
        decision = req_decision(client, game)
        try:
            assert hold.entered.wait(2)
            paused = control(client, game, "pause")
            assert page(client, paused, decision)["decision_status"] == "computing"
        finally:
            hold.release.set()
        decision = wait(client, paused, decision)
    else:
        decision = pending(client, game)
        paused = control(client, game, "pause")
    assert decision["status"] == "ready" and paused["run_state"] == "paused"
    ready = page(client, paused, decision)
    error(execute(client, paused, decision), 409, "paused")
    assert page(client, paused, decision) == ready
    resumed = control(client, paused, "resume")
    assert req_decision(client, resumed)["decision_id"] == decision["decision_id"]
    assert execute(client, resumed, decision).status_code == 200
    assert mock_llm[0].chat.call_count == 1


def permit(http, game, decision):
    reply = http.post(path(game, "/ai/single-step/permit"), json={
        **version(game), "expected_control_revision": game["control_revision"],
        "decision_id": decision["decision_id"],
    })
    assert reply.status_code == 200, reply.text
    return reply.json()["step_permit"]


def test_T08_single_step_consumes_only_authoritative_permit(client):
    game = control(client, create(client, "llm"), "pause")
    decision = pending(client, game, purpose="single_step", expected_control_revision=game["control_revision"])
    token = permit(client, game, decision)
    error(execute(client, game, decision, intent="single_step"), 409, "invalid_step_permit")
    assert "execution_started" not in kinds(page(client, game, decision))
    options = dict(intent="single_step", step_permit=token)
    first = execute(client, game, decision, **options)
    assert first.status_code == 200 and first.json()["successful_steps"] == 1
    assert active_session(client, game).step_permit is None
    assert first.json() == execute(client, game, decision, **options).json()
    trace = page(client, game, decision)
    started, = find(trace, "execution_started")
    assert started["payload"]["intent"] == "single_step"
    assert len(find(trace, "state_updated")) == 1
    fresh = get(client, game)
    mock = active_session(client, game).runner.llm_client
    env = environment(active_session(client, game))
    mock.chat.return_value = tool_action(*env.get_legal_actions(env.game_state)[0])
    second = pending(client, fresh, purpose="single_step", expected_control_revision=fresh["control_revision"])
    error(execute(client, fresh, second, **options), 409, "invalid_step_permit")
    assert "execution_started" not in kinds(page(client, fresh, second))


@pytest.mark.parametrize("stage", ["prepare", "rule", "publish"])
def test_T10_failed_authoritative_execution_does_not_publish(client, monkeypatch, stage):
    game = create(client, "llm")
    decision = pending(client, game)
    session = active_session(client, game)
    env = environment(session)

    if stage == "prepare":
        def fail(action):
            raise RuntimeError("private prepare detail")

        monkeypatch.setattr(env, "_prepare_step", fail)
        status, code = 500, "prepare_failed"
    elif stage == "rule":
        from game.schemas import ErrorInfo

        monkeypatch.setattr(env, "validate_action", lambda action: ErrorInfo(code=BAD_POSITION, message="private rule"))
        status, code = 409, BAD_POSITION
    else:
        publish = env._publish_step

        def fail(prepared):
            publish(prepared)
            raise RuntimeError("private after the environment publishes")

        monkeypatch.setattr(env, "_publish_step", fail)
        status, code = 500, "publish_failed"

    before = fingerprint(env)
    error(execute(client, game, decision), status, code)
    trace = page(client, game, decision)
    assert kinds(trace)[-3:] == ["execution_started", "execution_failed", "decision_terminated"]
    assert find(trace, "execution_failed")[0]["payload"]["failure"]["code"] == code
    assert trace["decision_status"] == "failed" and "state_updated" not in kinds(trace)
    assert "private" not in json.dumps(trace)
    assert fingerprint(env) == before and session.state_version == session.successful_steps == 0
    assert session.last_commit is None


def test_T12_timeout_late_sdk_cannot_publish_or_release_physical_slot(monkeypatch, mock_llm):
    from fastapi.testclient import TestClient

    workers_type = worker_module.DecisionWorkers
    monkeypatch.setattr(web, "DecisionWorkers",
                        lambda: workers_type(llm=worker_module.Capacity(1, 0, 2, 0.75)))
    with TestClient(web.create_app()) as http:
        game, other = create(http, "llm"), create(http, "llm")
        hold = HeldSDK(mock_llm[0])
        decision = req_decision(http, game)
        pool = http.app.state.workers
        session = active_session(http, game)
        try:
            assert hold.entered.wait(2)
            with pool._condition:
                assert pool._condition.wait_for(lambda: session.current_decision.status == "timed_out", 2)
            ended = page(http, game, decision)
            assert kinds(ended) == ["observation", "model_request_started", "decision_terminated"]
            assert ended["events"][-1]["payload"]["outcome"] == "timed_out"
            assert ended["events"][-1]["elapsed_ms"] >= 750
            assert not pool.wait_idle(session, 0)
            error(admit(http, other), 503, "capacity_exceeded", retryable=True)
        finally:
            hold.release.set()
        assert pool.wait_idle(session, 2)
        assert page(http, game, decision) == ended
        assert get(http, game)["state"] == game["state"]
        assert not mock_llm[1].chat.called
        sample("timeout", page(http, game, decision, after_seq=2))


def test_T12_sdk_return_after_deadline_before_monitor_publication(monkeypatch, mock_llm):
    from fastapi.testclient import TestClient

    pool_type = worker_module.DecisionWorkers
    monkeypatch.setattr(web, "DecisionWorkers",
                        lambda: pool_type(llm=worker_module.Capacity(1, 0, 2, 0.25)))
    observed = Event()
    real_observe = rt._observe_llm

    def observe(session, decision, kind, attempt, data, duration_ms):
        real_observe(session, decision, kind, attempt, data, duration_ms)
        if kind == "model_response":
            observed.set()

    monkeypatch.setattr(rt, "_observe_llm", observe)
    with TestClient(web.create_app()) as http:
        game = create(http, "llm")
        hold = HeldSDK(mock_llm[0])
        decision = req_decision(http, game)
        pool = http.app.state.workers
        try:
            assert hold.entered.wait(2)
            # Block the monitor and _run finalization without blocking the session lock.
            with pool._condition:
                deadline = pool._jobs[decision["decision_id"]].deadline
                Event().wait(max(deadline - monotonic(), 0) + 0.01)
                hold.release.set()
                assert observed.wait(2)
                during = page(http, game, decision)
                assert during["decision_status"] == "computing"
                assert kinds(during) == ["observation", "model_request_started"]
        finally:
            hold.release.set()
        terminal = wait(http, game, decision)
        assert terminal["status"] == "timed_out"
        assert kinds(page(http, game, decision)) == [
            "observation", "model_request_started", "decision_terminated",
        ]


@pytest.mark.parametrize("ending", ["cancel", "close", "rotate"])
def test_T13_lifecycle_termination_ignores_late_events(client, mock_llm, ending):
    game = create(client, "llm")
    hold = HeldSDK(mock_llm[0])
    decision = req_decision(client, game)
    session = active_session(client, game)
    workers = client.app.state.workers
    try:
        assert hold.entered.wait(2)
        record = session.llm_traces.current
        if ending == "cancel":
            workers.cancel(session, game["game_id"], game["lifecycle_id"], decision["decision_id"])
            cancelled = page(client, game, decision)
            assert cancelled["decision_status"] == "cancelled"
            assert cancelled["events"][-1]["payload"]["outcome"] == "cancelled"
        elif ending == "close":
            assert close(client, game).status_code == 204
            error(events(client, game, decision), 404, "game_not_found")
            assert session.llm_traces.current is None and session.llm_traces.committed is None
        else:
            rt.invalidate_lifecycle(session)
            error(events(client, game, decision), 409, "stale_lifecycle")
            assert session.llm_traces.current is None and session.llm_traces.committed is None
        assert record.events[-1][1] == "decision_terminated"
        last_seq = record.seq
    finally:
        hold.release.set()
    assert workers.wait_idle(session, 3)
    assert record.seq == last_seq
    if ending == "cancel":
        assert page(client, game, decision) == cancelled
    if ending == "rotate":
        fresh = get(client, game)
        error(events(client, fresh, decision), 404, "unknown_decision")
        mock_llm[0].chat.side_effect = None
        newer = pending(client, fresh)
        assert page(client, fresh, newer)["events"][0]["seq"] == 1


def test_T14_concurrent_games_are_isolated(client, mock_llm):
    game, other = create(client, "llm"), create(client, "llm")
    hold = HeldSDK(mock_llm[0])
    mock_llm[1].chat.side_effect = RuntimeError("different SDK failed")
    first = req_decision(client, game)
    try:
        assert hold.entered.wait(2)
        second = wait(client, other, req_decision(client, other))
        assert page(client, other, second)["decision_status"] == "failed"
        assert page(client, game, first)["decision_status"] == "computing"
        error(events(client, game, second), 404, "unknown_decision")
        error(events(client, other, first, lifecycle_id=game["lifecycle_id"]), 409, "stale_lifecycle")
        assert close(client, other).status_code == 204
    finally:
        hold.release.set()
    assert wait(client, game, first)["status"] == "ready"
    assert execute(client, game, first).status_code == 200
    assert page(client, game, first)["state_version"] == 0


def test_T16_paginates_without_skipping_or_consuming(client, mock_llm):
    game = create(client, "llm")
    answer = tool_action()
    original = answer.choices[0].message.tool_calls
    answer.choices[0].message.tool_calls = original * 48
    mock_llm[0].chat.return_value = answer
    decision = wait(client, game, req_decision(client, game))
    all_at_once = page(client, game, decision, limit=64)
    assert all_at_once["earliest_seq"] == 1 and all_at_once["trace_state"] == "available"
    assert len(find(all_at_once, "tool_call")) == 48 and not all_at_once["has_more"]
    default = page(client, game, decision)
    assert default["events"] == all_at_once["events"][:32]
    assert default["next_after_seq"] == 32 and default["has_more"]
    cursor = 0
    seen = []
    while len(seen) < len(all_at_once["events"]):
        part = page(client, game, decision, after_seq=cursor, limit=3)
        assert part == page(client, game, decision, after_seq=cursor, limit=3)
        assert part["events"]
        assert part["events"][0]["seq"] > cursor
        cursor = part["next_after_seq"]
        assert cursor == part["events"][-1]["seq"]
        seen.extend(part["events"])
        assert part["has_more"] == (len(seen) < len(all_at_once["events"]))
    assert seen == all_at_once["events"]
    assert page(client, game, decision, after_seq=cursor)["next_after_seq"] == cursor
    assert not page(client, game, decision, after_seq=cursor)["events"]
    assert mock_llm[0].chat.call_count == 1


@pytest.mark.parametrize("params", [
    {"after_seq": -1}, {"after_seq": "1.5"}, {"after_seq": "1.0"}, {"after_seq": True}, {"limit": "4.0"},
    {"limit": 0}, {"limit": 65}, {"lifecycle_id": ""}, {"lifecycle_id": "z" * 129},
])
def test_T18_invalid_trace_query(client, params):
    game = create(client, "llm")
    decision = pending(client, game)
    error(events(client, game, decision, **params), 422, "invalid_request")
    error(events(client, game, decision, after_seq=100_000), 409, "invalid_trace_cursor")
    url = path(game, f"/ai/decisions/{decision['decision_id']}/events")
    error(client.get(url), 422, "invalid_request")
    error(events(client, game, {"decision_id": "z" * 129}), 422, "invalid_request")


@pytest.mark.parametrize("bound", ["count", "bytes", "production_count"])
def test_T19_capacity_exposes_eviction_and_retains_terminal(client, mock_llm, monkeypatch, bound):
    from api import llm_trace

    if bound == "count":
        monkeypatch.setattr(llm_trace, "MAX_EVENTS", 4)
    elif bound == "bytes":
        monkeypatch.setattr(llm_trace, "MAX_BYTES", 2200)

    game = create(client, "llm")
    if bound == "production_count":
        answer = tool_action()
        answer.choices[0].message.tool_calls *= 75
        mock_llm[0].chat.return_value = answer
    held = HeldSDK(mock_llm[0], result=mock_llm[0].chat.return_value)
    decision = req_decision(client, game)
    try:
        assert held.entered.wait(2)
        old = page(client, game, decision, limit=1)
        assert old["next_after_seq"] == 1
    finally:
        held.release.set()

    decision = wait(client, game, decision)
    original_seq = old["next_after_seq"]
    if bound != "production_count":
        assert execute(client, game, decision).status_code == 200
    reply = events(client, game, decision, after_seq=0)
    error(reply, 410, "trace_cursor_expired")
    trace = page(client, game, decision, limit=64)
    assert trace["trace_state"] == "degraded" and trace["earliest_seq"] > original_seq
    record = active_session(client, game).llm_traces.current
    assert record.total_bytes == sum(len(item[2]) for item in record.events) <= llm_trace.MAX_BYTES
    assert len(trace["events"]) <= llm_trace.MAX_EVENTS
    assert [e["seq"] for e in trace["events"]] == sorted({e["seq"] for e in trace["events"]})
    if bound == "production_count":
        assert len(trace["events"]) == 64 and "decision_terminated" in kinds(trace)
        assert trace["events"][-1]["seq"] > 64
    else:
        assert find(trace, "state_updated")[0]["payload"]["receipt"]["state_version"] == 1
    assert page(client, game, decision, after_seq=trace["earliest_seq"] - 1, limit=64) == trace
    if bound == "count":
        sample("expired", reply.json())


def test_T20_keeps_current_and_last_commit_until_next_commit(client, mock_llm):
    game = create(client, "llm")
    a = pending(client, game)
    assert execute(client, game, a).status_code == 200
    committed_a = page(client, game, a)
    fresh = get(client, game)
    env = environment(active_session(client, fresh))
    hold = HeldSDK(mock_llm[0], result=tool_action(*env.get_legal_actions(env.game_state)[0]))
    b = req_decision(client, fresh)
    try:
        assert hold.entered.wait(2)
        assert page(client, fresh, a) == committed_a
        assert page(client, fresh, b)["decision_status"] == "computing"
        traces = active_session(client, fresh).llm_traces
        assert traces.current is not traces.committed
        sample("two_records", {"events": [len(t.events) for t in (traces.committed, traces.current)],
                               "bytes": [t.total_bytes for t in (traces.committed, traces.current)]})
    finally:
        hold.release.set()
    assert wait(client, fresh, b)["status"] == "ready"
    assert execute(client, fresh, b).status_code == 200
    assert traces.current is traces.committed
    error(events(client, fresh, a), 404, "trace_retired")
    committed_b = page(client, fresh, b)
    latest = get(client, game)
    mock_llm[0].chat.side_effect = RuntimeError("synthetic SDK failure")
    failed = wait(client, latest, req_decision(client, latest))
    assert failed["status"] == "failed" and page(client, latest, b) == committed_b
    failed_game = get(client, latest)
    hold = HeldSDK(mock_llm[0], result=tool_action())
    c = req_decision(client, failed_game, purpose="single_step",
                     expected_control_revision=failed_game["control_revision"], retry_of=failed["decision_id"])
    try:
        assert hold.entered.wait(2)
        client.app.state.workers.cancel(active_session(client, latest), latest["game_id"], latest["lifecycle_id"],
                                         c["decision_id"])
        assert page(client, latest, c)["decision_status"] == "cancelled"
        assert page(client, latest, b) == committed_b
        error(events(client, latest, failed), 404, "trace_retired")
    finally:
        hold.release.set()
    assert client.app.state.workers.wait_idle(active_session(client, latest), 3)


def test_T21_public_buffer_keeps_only_safe_values(client, mock_llm, monkeypatch):
    from agents.llm import llm_agent

    secret = "SYNTHETIC-NOT-A-REAL-KEY-Authorization-Cookie"
    game = create(client, "llm")
    mock_llm[0].model = secret
    mock_llm[0].chat.return_value = response(json.dumps({**ACTION, "private": secret}))
    answer = mock_llm[0].chat.return_value
    answer.model = answer.choices[0].message.content = answer.choices[0].message.reasoning_content = secret
    answer.usage = SimpleNamespace(prompt_tokens=True, completion_tokens=secret, total_tokens=7)
    make_messages = llm_agent.build_messages

    def contaminated(observation, feedback):
        messages = make_messages(observation, feedback)
        messages[0]["content"] = secret
        messages[1]["content"] += secret * 1000
        return messages

    monkeypatch.setattr(llm_agent, "build_messages", contaminated)
    decision = wait(client, game, req_decision(client, game))
    assert secret in mock_llm[0].chat.call_args.kwargs["messages"][1]["content"]
    trace = page(client, game, decision)
    request = find(trace, "model_request_started")[0]["payload"]
    assert request["model"] is None
    assert all(m["representation"] == "redacted" and m["text"] is None for m in request["messages"])
    assert find(trace, "model_response")[0]["payload"] == {
        "model": None, "finish_reason": "tool_calls", "truncated": False,
        "tool_call_count": 1,
        "usage": {"prompt_tokens": None, "completion_tokens": None, "total_tokens": 7},
    }
    tool = find(trace, "tool_call")[0]["payload"]
    assert tool == {"tool_name": "place_piece", "arguments_preview": None, "representation": "redacted"}
    sample("redacted", page(client, game, decision, after_seq=1, limit=3))

    next_game = create(client, "llm")
    mock_llm[1].chat.side_effect = RuntimeError(secret)
    failed = wait(client, next_game, req_decision(client, next_game))
    failed_trace = page(client, next_game, failed)
    failure, = find(failed_trace, "model_request_failed")
    assert failure["attempt_index"] == 1 and failure["duration_ms"] >= 0
    assert failure["payload"]["failure"]["code"] == "model_request_failed"
    assert "model_response" not in kinds(failed_trace)

    absent_game = create(client, "llm")
    mock_llm[2].chat.return_value = response(None)
    unknown = mock_llm[2].chat.return_value.choices[0].message.tool_calls[0]
    unknown.function.name = secret
    absent = wait(client, absent_game, req_decision(client, absent_game))
    absent_trace = page(client, absent_game, absent)
    assert find(absent_trace, "tool_call")[0]["payload"] == {
        "tool_name": None, "arguments_preview": None, "representation": "unavailable",
    }
    for g, d, projected in [(game, decision, trace), (next_game, failed, failed_trace),
                            (absent_game, absent, absent_trace)]:
        record = active_session(client, g).llm_traces.current
        assert secret.encode() not in b"".join(item[2] for item in record.events)
        assert secret not in events(client, g, d).text and secret not in json.dumps(projected)


@pytest.mark.parametrize("fault", ["projection", "append", "serialize", "ready", "receipt", "lookup", "initialize"])
def test_T22_observer_fault_preserves_retry_gate_and_commit(client, monkeypatch, fault):
    from api import llm_trace

    def boom(*args, **kwargs):
        raise RuntimeError("private observer detail")

    def run():
        game = control(client, create(client, "llm"), "pause")
        session = active_session(client, game)
        sdk = session.runner.llm_client
        sdk.chat.side_effect = [out_of_board(), tool_action()]
        decision = pending(client, game, purpose="single_step", expected_control_revision=game["control_revision"])
        token = permit(client, game, decision)
        denied = execute(client, game, decision, intent="single_step")
        error(denied, 409, "invalid_step_permit")
        reply = execute(client, game, decision, intent="single_step", step_permit=token)
        assert reply.status_code == 200, reply.text
        receipt = reply.json()
        snapshot = get(client, game)
        return (game, decision), dict(
            action=decision["selected_action"], pending=decision["status"], sdk_calls=sdk.chat.call_count,
            requests=[call.kwargs for call in sdk.chat.call_args_list],
            gate=denied.json(), permit_consumed=session.step_permit is None,
            receipt={k: v for k, v in receipt.items() if k not in ("game_id", "lifecycle_id", "decision_id")},
            state=snapshot["state"], version=snapshot["state_version"], steps=snapshot["successful_steps"],
            environment=fingerprint(environment(session)),
        )

    with monkeypatch.context() as fail:
        fail.setattr(llm_trace.TraceRetention, "begin", boom)
        unavailable, baseline = run()
        error(events(client, *unavailable), 409, "trace_unavailable")

    with monkeypatch.context() as fail:
        if fault == "initialize":
            fail.setattr(llm_trace, "TraceRecord", boom)
        elif fault == "lookup":
            real_matches = llm_trace.TraceRecord.matches

            def matches(record, decision):
                if decision.status == "consumed":
                    boom()
                return real_matches(record, decision)

            fail.setattr(llm_trace.TraceRecord, "matches", matches)
        elif fault == "projection":
            real_project = llm_trace.project_agent

            def project(kind, data):
                return boom() if kind == "observation" else real_project(kind, data)

            fail.setattr(llm_trace, "project_agent", project)
        elif fault == "append":
            real_append = llm_trace.TraceRecord.append

            def append(record, kind, *args, **kwargs):
                if kind == "tool_call":
                    boom()
                return real_append(record, kind, *args, **kwargs)

            fail.setattr(llm_trace.TraceRecord, "append", append)
        elif fault == "serialize":
            real_dump = llm_trace._EVENT.dump_json

            def dump(event, **kwargs):
                if event.type == "model_response":
                    boom()
                return real_dump(event, **kwargs)

            fail.setattr(llm_trace._EVENT, "dump_json", dump)
        else:
            kind_to_drop = "decision_ready" if fault == "ready" else "state_updated"
            real_store = llm_trace.TraceRecord._store

            def store(record, kind, data):
                if kind == kind_to_drop:
                    boom()
                return real_store(record, kind, data)

            fail.setattr(llm_trace.TraceRecord, "_store", store)
        target, business = run()
    actual = events(client, *target)
    assert baseline == business
    assert business["sdk_calls"] == 2 and business["version"] == business["steps"] == 1
    if fault == "initialize":
        error(actual, 409, "trace_unavailable")
    else:
        assert actual.status_code == 200, actual.text
        trace = actual.json()
        assert trace["trace_state"] == "degraded" and trace["decision_status"] == "consumed"
        seqs = [e["seq"] for e in trace["events"]]
        if fault not in ("receipt", "lookup"):
            assert seqs != list(range(1, seqs[-1] + 1))
        else:
            assert kinds(trace)[-1] == "execution_started"


def test_T23_read_and_append_race_during_ready_execution(client, mock_llm, monkeypatch):
    game = create(client, "llm")
    held = HeldSDK(mock_llm[0])
    decision = req_decision(client, game)
    env = environment(active_session(client, game))
    publish = env._publish_step
    started, release, reading = Event(), Event(), Event()

    def hold_publish(prepared):
        started.set()
        assert release.wait(4)
        publish(prepared)

    real_read = rt.read_llm_trace

    def read_trace(*args):
        reading.set()
        return real_read(*args)

    def read():
        return page(client, game, decision)

    monkeypatch.setattr(rt, "read_llm_trace", read_trace)

    monkeypatch.setattr(env, "_publish_step", hold_publish)
    with ThreadPoolExecutor(max_workers=2) as pool:
        try:
            assert held.entered.wait(2)
            assert pool.submit(read).result(2)["decision_status"] == "computing"
        finally:
            held.release.set()
        ready = wait(client, game, decision)
        assert ready["status"] == "ready"
        reading.clear()
        commit_future = pool.submit(execute, client, game, ready)
        try:
            assert started.wait(2)
            read_future = pool.submit(read)
            assert reading.wait(2)
        finally:
            release.set()
        receipt = commit_future.result(3)
        assert receipt.status_code == 200
        trace = read_future.result(3)
        assert trace["decision_status"] == "consumed"
        assert kinds(trace)[-2:] == ["execution_started", "state_updated"]
        assert find(trace, "state_updated")[0]["payload"]["receipt"] == receipt.json()


def test_T23_close_races_with_unlocked_worker_projection(client, monkeypatch):
    from api import llm_trace

    projecting, release = Event(), Event()
    project = llm_trace.project_agent

    def held_projection(kind, data):
        if kind == "model_response":
            projecting.set()
            assert release.wait(4)
        yield from project(kind, data)

    monkeypatch.setattr(llm_trace, "project_agent", held_projection)
    game = create(client, "llm")
    session = active_session(client, game)
    d = req_decision(client, game)
    try:
        assert projecting.wait(2)
        record = session.llm_traces.current
        assert kinds(page(client, game, d)) == ["observation", "model_request_started"]
        assert close(client, game).status_code == 204
        error(events(client, game, d), 404, "game_not_found")
        assert record.events[-1][1] == "decision_terminated"
        end = record.seq
    finally:
        release.set()
    assert client.app.state.workers.wait_idle(session, 3)
    assert record.seq == end and session.llm_traces.current is None


def test_T24_error_envelope_distinguishes_known_absent_and_game_modes(client, monkeypatch):
    from api import llm_trace

    game = create(client, "llm")
    d = {"decision_id": "arbitrary-unknown-id"}
    error(events(client, {**game, "game_id": "unknown"}, d), 404, "game_not_found")
    error(events(client, game, d), 404, "unknown_decision")
    error(events(client, game, d, lifecycle_id="invalid-lifecycle"), 409, "stale_lifecycle")
    for mode in ("human", "q_learning"):
        other = create(client, mode)
        error(events(client, other, d), 409, "mode_mismatch")
    current = pending(client, game)

    def decode_fail(*args):
        raise ValueError("serialized trace unavailable")

    with monkeypatch.context() as fail:
        fail.setattr(llm_trace, "decode_page", decode_fail)
        error(events(client, game, current), 409, "trace_unavailable")
    assert page(client, game, current)["trace_state"] == "available"
    # The API removes closed sessions from its registry. This exercises the interval while a
    # resolved session is closed but still registered, before DELETE removes the entry.
    session = active_session(client, game)
    client.app.state.workers.close_session(session, game["game_id"], game["lifecycle_id"])
    error(events(client, game, current), 404, "session_closed")


def test_T25_query_returns_independent_nested_models(client):
    game = create(client, "llm")
    d = pending(client, game)
    reply = execute(client, game, d)
    assert reply.status_code == 200
    session = active_session(client, game)
    before = page(client, game, d)
    local = rt.read_llm_trace(session, game["game_id"], game["lifecycle_id"], d["decision_id"])
    local.events[0].payload.state.board[0][0] = 999
    local.events[-1].payload.receipt.result.state.board[0][0] = 999
    local.events.clear()
    assert page(client, game, d) == before
    assert session.last_commit.result.state.model_dump(mode="json") == reply.json()["result"]["state"]
    assert get(client, game)["state"] == reply.json()["result"]["state"]


@pytest.mark.parametrize("case", ["first", "repair", "late_repair", "exhausted", "long_projection"])
def test_T26_measured_trace_load_under_production_bounds(client, mock_llm, case):
    from api import llm_trace

    assert (llm_trace.MAX_EVENTS, llm_trace.MAX_BYTES) == (64, 128 * 1024)
    game = create(client, "llm")
    sdk = mock_llm[0]
    if case == "repair":
        sdk.chat.side_effect = [out_of_board(), tool_action()]
    elif case == "late_repair":
        sdk.chat.side_effect = [out_of_board(), out_of_board(), tool_action()]
    elif case == "exhausted":
        sdk.chat.return_value = out_of_board()
    elif case == "long_projection":
        sdk.chat.return_value = response(" " * (llm_trace.MAX_TEXT + 1) + json.dumps(ACTION))
    decision = wait(client, game, req_decision(client, game))
    if decision["status"] == "ready":
        receipt = execute(client, game, decision)
        assert receipt.status_code == 200
    response_page = events(client, game, decision, limit=64)
    assert response_page.status_code == 200
    trace = response_page.json()
    record = active_session(client, game).llm_traces.current
    assert trace["trace_state"] == "available" and trace["earliest_seq"] == 1 and not trace["has_more"]
    assert len(trace["events"]) == len(record.events) <= llm_trace.MAX_EVENTS
    assert record.total_bytes == sum(len(item[2]) for item in record.events) <= llm_trace.MAX_BYTES
    if case == "exhausted":
        assert trace["events"][-1]["type"] == "decision_terminated"
    else:
        assert trace["events"][-1]["payload"]["receipt"] == receipt.json()
    if case == "long_projection":
        assert find(trace, "tool_call")[0]["payload"]["representation"] == "redacted"
        assert find(trace, "tool_call")[0]["payload"]["arguments_preview"] is None
    sample("capacity_" + case, {"events": len(record.events), "event_bytes": record.total_bytes,
                               "http_body_bytes": len(response_page.content)})


def test_T27_openapi_discriminated_event_types_and_exact_path_methods(client):
    schema = client.get("/openapi.json").json()
    assert {p: set(m) for p, m in schema["paths"].items()} == {
        **OLD_PATHS, TRACE_PATH: {"get"}, "/api/models/llm": {"get"}, "/api/models/llm/validate": {"post"},
    }
    operation = schema["paths"][TRACE_PATH]["get"]
    assert operation["responses"]["200"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/TracePage",
    }
    assert {"404", "409", "410", "422"} <= set(operation["responses"])
    args = {p["name"]: p for p in operation["parameters"]}
    assert args["lifecycle_id"]["required"]
    assert args["limit"]["schema"]["default"] == 32
    assert args["limit"]["schema"]["minimum"] == 1 and args["limit"]["schema"]["maximum"] == 64
    assert {"type": "integer", "minimum": 0} in args["after_seq"]["schema"]["anyOf"]
    definitions = schema["components"]["schemas"]
    event = definitions["TracePage"]["properties"]["events"]["items"]
    assert event["discriminator"]["propertyName"] == "type"
    assert set(event["discriminator"]["mapping"]) == {
        "observation", "model_request_started", "model_response", "model_request_failed", "tool_call",
        "validation", "retry_started", "decision_ready", "decision_terminated", "execution_started",
        "execution_failed", "state_updated",
    }
    for ref in event["discriminator"]["mapping"].values():
        assert "payload" in definitions[ref.split("/")[-1]]["required"]


def test_real_loopback_http_incremental_retry_execute_and_cursor(monkeypatch, mock_llm):
    import socket
    from threading import Thread
    from time import monotonic, sleep

    import httpx
    import uvicorn
    from api import llm_trace
    from test_game_api import query

    app = web.create_app()
    entered, release = Event(), Event()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error",
                                          timeout_graceful_shutdown=3, access_log=False))

    def wait_for(predicate):
        deadline = monotonic() + 4
        while monotonic() < deadline:
            value = predicate()
            if value:
                return value
            sleep(0.01)
        pytest.fail("loopback service did not reach the expected state")

    def ready(http, game, decision):
        reply = query(http, game, decision)
        assert reply.status_code == 200, reply.text
        body = reply.json()
        assert body["status"] in ("queued", "computing", "ready"), body
        return body if body["status"] == "ready" else None

    def repair_chat(**kwargs):
        if not entered.is_set():
            entered.set()
            assert release.wait(5)
            return out_of_board()
        return tool_action()

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True, name="mc006-loopback")
        thread.start()
        try:
            wait_for(lambda: server.started)
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=3) as http:
                game = create(http, "llm")
                sdk = mock_llm[0]
                sdk.chat.side_effect = repair_chat
                d = req_decision(http, game)
                assert entered.wait(2) and not release.is_set()
                wire = page(http, game, d)
                assert kinds(wire) == ["observation", "model_request_started"]
                assert wire["decision_status"] == "computing" and not wire["has_more"]
                assert page(http, game, d) == wire
                sample("loopback_blocked", page(http, game, d, after_seq=1))
                release.set()
                wait_for(lambda: ready(http, game, d))
                sdk_tail = page(http, game, d, after_seq=wire["next_after_seq"])
                assert sdk_tail["decision_status"] == "ready" and "execution_started" not in kinds(sdk_tail)
                assert len(find(sdk_tail, "retry_started")) == 1 and sdk.chat.call_count == 2
                assert get(http, game)["state_version"] == 0
                executed = execute(http, game, d)
                assert executed.status_code == 200
                final = page(http, game, d, after_seq=sdk_tail["next_after_seq"])
                assert kinds(final) == ["execution_started", "state_updated"]
                assert final["events"][-1]["payload"]["receipt"] == executed.json()
                assert execute(http, game, d).json() == executed.json()
                assert page(http, game, d, after_seq=sdk_tail["next_after_seq"]) == final
                error(events(http, game, d, after_seq=100_000), 409, "invalid_trace_cursor")
                error(events(http, game, {"decision_id": "unknown"}), 404, "unknown_decision")
                assert get(http, game)["successful_steps"] == 1

                # Deliberately narrow this second session's buffer to exercise recovery over TCP.
                monkeypatch.setattr(llm_trace, "MAX_EVENTS", 4)
                other = create(http, "llm")
                d2 = req_decision(http, other)
                wait_for(lambda: ready(http, other, d2))
                expired = events(http, other, d2, after_seq=0)
                error(expired, 410, "trace_cursor_expired")
                recovered = page(http, other, d2)
                assert recovered["earliest_seq"] > 1 and recovered["trace_state"] == "degraded"
                assert recovered["events"][-1]["type"] == "decision_ready"
                assert close(http, other).status_code == 204
                assert close(http, game).status_code == 204
                sample("loopback_checks", {
                    "host": "127.0.0.1", "port": port, "blocked_status": wire["decision_status"],
                    "ready_next_seq": sdk_tail["next_after_seq"], "commit_next_seq": final["next_after_seq"],
                    "sdk_calls": sdk.chat.call_count, "replay_unchanged": True,
                    "expired_status": expired.status_code, "recovered_earliest_seq": recovered["earliest_seq"],
                })
        finally:
            release.set()
            server.should_exit = True
            thread.join(6)
        assert not thread.is_alive(), "MC-006 loopback service did not stop"
