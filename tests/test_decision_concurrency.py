from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import asyncio
import gc
from threading import Barrier, Event, current_thread, get_ident
from weakref import ref
from unittest.mock import Mock

import pytest

from api import decision_runtime as rt
from api import decision_workers as workers
from api.decision_workers import Capacity, DecisionWorkers
from test_decision_runtime import environment, fingerprint, session_for, tool_action


@contextmanager
def scheduler(**kwargs):
    pool = DecisionWorkers(**kwargs)
    try:
        yield pool
    finally:
        pool.shutdown()


def request(pool, s, *, single=False, retry=None):
    return pool.request(s, s.game_id, s.lifecycle_id, s.state_version,
                        purpose="single_step" if single else "auto",
                        control_revision=s.control_revision, retry_of=retry)


def lookup(s, d):
    return rt.read_decision(s, s.game_id, d.lifecycle_id, d.decision_id)


def pause(s, paused=True):
    return rt.set_paused(s, s.game_id, s.lifecycle_id, s.control_revision, paused=paused)


def permit(s, d):
    return rt.single_step_permit(s, s.game_id, d.lifecycle_id, d.state_version,
                                 d.decision_id, s.control_revision)


def execute(s, d, **options):
    gate = dict(control_revision=s.control_revision, visual_ready_version=d.state_version, intent="auto")
    gate.update(options)
    return rt.commit_decision(s, s.game_id, d.lifecycle_id, d.state_version, d.decision_id, **gate)


def ready(pool, s, **kwargs):
    d = request(pool, s, **kwargs)
    assert pool.wait_idle(s, 5)
    result = lookup(s, d)
    assert result.status == "ready"
    return result


class SlowModel:
    def __init__(self, s):
        self.started = Event()
        self.release = Event()
        s.runner.llm_client.chat.side_effect = self.chat

    def chat(self, **kwargs):
        self.started.set()
        assert self.release.wait(5)
        return tool_action()


def test_A01_A02_concurrent_admission_and_read():
    s, other = session_for("llm"), session_for(name="other")
    slow = SlowModel(s)
    barrier = Barrier(5)
    with scheduler() as pool, ThreadPoolExecutor(5) as callers:
        def admit():
            barrier.wait(5)
            return request(pool, s)
        try:
            ids = {d.decision_id for d in [f.result(3) for f in [callers.submit(admit) for _ in range(5)]]}
            assert len(ids) == 1 and slow.started.wait(2)
            d = request(pool, s)
            for _ in range(4):
                assert lookup(s, d).status == "computing"
            assert rt.read_session(other, other.game_id, other.lifecycle_id)["state_version"] == 0
            assert pause(other) == 1 and s.runner.llm_client.chat.call_count == 1
            with pytest.raises(rt.RuntimeRejected, match="decision_not_ready"):
                execute(s, d)
        finally:
            slow.release.set()
        assert pool.wait_idle(s, 3)
        assert request(pool, s).decision_id == d.decision_id


def test_A03_gate_all_conditions():
    s = session_for()
    with scheduler() as pool:
        d = ready(pool, s)
        before = fingerprint(environment(s))
        for opts, error in [
            ({"visual_ready_version": None}, "visual_not_ready"),
            ({"visual_ready_version": False}, "visual_not_ready"),
            ({"control_revision": False}, "stale_control"),
            ({"visual_ready_version": 1}, "visual_not_ready"),
            ({"control_revision": 9}, "stale_control"),
            ({"intent": "other"}, "invalid_intent"),
            ({"intent": "single_step"}, "invalid_step_permit"),
        ]:
            with pytest.raises(rt.RuntimeRejected, match=error):
                execute(s, d, **opts)
        with pytest.raises(TypeError):
            rt.commit_decision(s, s.game_id, s.lifecycle_id, 0, d.decision_id)
        with pytest.raises(rt.RuntimeRejected, match="stale_version"):
            rt.commit_decision(s, s.game_id, s.lifecycle_id, 1, d.decision_id,
                               intent="auto", visual_ready_version=1, control_revision=0)
        assert fingerprint(environment(s)) == before
        environment(s).game_state.game_over = True
        for fn in (lambda: execute(s, d), lambda: pause(s, False)):
            with pytest.raises(rt.RuntimeRejected, match="game_over"):
                fn()
        pool.close_session(s, s.game_id, s.lifecycle_id)
        with pytest.raises(rt.RuntimeRejected, match="session_closed"):
            rt.commit_decision(s, s.game_id, s.lifecycle_id, 0, d.decision_id,
                               intent="auto", visual_ready_version=0, control_revision=0)
        assert s.state_version == 0


def test_A04_two_visual_versions():
    s = session_for()
    with scheduler() as pool:
        first = ready(pool, s)
        receipt = execute(s, first)
        before = fingerprint(environment(s))
        second = ready(pool, s)
        with pytest.raises(rt.RuntimeRejected, match="visual_not_ready"):
            execute(s, second, visual_ready_version=0)
        assert second.state_version == 1 and s.successful_steps == 1 and s.control_revision == 0
        assert fingerprint(environment(s)) == before
        assert execute(s, second).from_version == receipt.to_version
        assert s.successful_steps == 2


def test_A05_A07_pause_during_compute_and_revision():
    s = session_for("llm")
    slow = SlowModel(s)
    with scheduler() as pool:
        try:
            d = request(pool, s)
            assert slow.started.wait(2)
            before = fingerprint(environment(s))
            assert pause(s) == pause(s) == 1
            with pytest.raises(rt.RuntimeRejected, match="paused"):
                request(pool, s)
        finally:
            slow.release.set()
        assert pool.wait_idle(s, 3)
        assert lookup(s, d).status == "ready"
        with pytest.raises(rt.RuntimeRejected, match="paused"):
            execute(s, d)
        assert pause(s, False) == pause(s, False) == 2
        with pytest.raises(rt.RuntimeRejected, match="stale_control"):
            execute(s, d, control_revision=0)
        assert fingerprint(environment(s)) == before and s.state_version == 0
        execute(s, d)
        assert s.state_version == 1 and s.control_revision == 2


@pytest.mark.parametrize("control", ["pause", "close"])
@pytest.mark.parametrize("first", ["control", "execute"])
def test_A06_A12_control_commit_lock_order(monkeypatch, control, first):
    s = session_for()
    entered, release, second_started = Event(), Event(), Event()
    with scheduler() as pool, ThreadPoolExecutor(2) as callers:
        d = ready(pool, s)
        old_life = s.lifecycle_id
        do_control = (lambda: pause(s)) if control == "pause" else (
            lambda: pool.close_session(s, s.game_id, old_life))
        target = "_publish" if first == "execute" else ("_switch_pause" if control == "pause" else "_invalidate")
        real = getattr(rt, target)
        def hold(*args):
            entered.set()
            assert release.wait(4)
            return real(*args)
        monkeypatch.setattr(rt, target, hold)
        do_execute = lambda: execute(s, d, control_revision=0)
        one, two = (do_execute, do_control) if first == "execute" else (do_control, do_execute)
        def contend():
            second_started.set()
            return two()
        try:
            a = callers.submit(one)
            assert entered.wait(2)
            b = callers.submit(contend)
            assert second_started.wait(2)
        finally:
            release.set()
        a.result(3)
        if first == "execute":
            b.result(3)
            assert s.successful_steps == 1
        else:
            with pytest.raises(rt.RuntimeRejected):
                b.result(3)
            assert s.successful_steps == 0
        assert s.run_state == ("closed" if control == "close" else "paused")


@pytest.mark.parametrize("prior_pending", [True, False])
def test_A08_single_step_one_permit(prior_pending):
    s = session_for()
    with scheduler() as pool, ThreadPoolExecutor(2) as callers:
        initial = ready(pool, s) if prior_pending else None
        pause(s)
        d = ready(pool, s, single=True)
        if initial:
            assert d.decision_id == initial.decision_id
        token = permit(s, d)
        assert permit(s, d) == token
        with pytest.raises(rt.RuntimeRejected, match="invalid_step_permit"):
            execute(s, d, intent="single_step", step_permit="wrong")
        barrier = Barrier(2)
        def single():
            barrier.wait(3)
            return execute(s, d, intent="single_step", step_permit=token)
        jobs = [callers.submit(single) for _ in range(2)]
        assert jobs[0].result(4) == jobs[1].result(4)
        assert s.step_permit is None and s.successful_steps == 1 and s.run_state == "paused"
        new = ready(pool, s, single=True)
        with pytest.raises(rt.RuntimeRejected, match="invalid_step_permit"):
            execute(s, new, intent="single_step", step_permit=token)


@pytest.mark.parametrize("fault", ["rules", "prepare", "exhausted"])
def test_A09_failed_single_step(monkeypatch, fault):
    s = session_for("llm")
    pause(s)
    if fault == "exhausted":
        environment(s).game_state.available_pieces[1] = None
        s.runner.llm_client.chat.return_value = tool_action(1)
    with scheduler() as pool:
        d = request(pool, s, single=True)
        assert pool.wait_idle(s, 4)
        if fault != "exhausted":
            token = permit(s, d)
            if fault == "rules":
                environment(s).game_state.available_pieces[0] = None
            else:
                monkeypatch.setattr(environment(s), "_prepare_step", Mock(side_effect=ValueError()))
            with pytest.raises(rt.RuntimeRejected):
                execute(s, d, intent="single_step", step_permit=token)
        assert lookup(s, d).status == "failed" and s.last_failure.failure
        assert s.step_permit is None and s.state_version == s.successful_steps == 0
        assert s.run_state == "paused"
        assert s.runner.llm_client.chat.call_count == (3 if fault == "exhausted" else 1)


class Clock:
    def __init__(self, monkeypatch):
        self.now = 0
        monkeypatch.setattr(workers, "monotonic", lambda: self.now)

    def advance_until(self, pool, seconds, predicate):
        with pool._condition:
            self.now += seconds
            pool._condition.notify_all()
            assert pool._condition.wait_for(predicate, 3)


def test_A09_A10_deadline_keeps_physical_capacity(monkeypatch):
    clock = Clock(monkeypatch)
    s = session_for("llm")
    slow = SlowModel(s)
    pause(s)
    with scheduler(llm=Capacity(1, 0, 3, 10)) as pool:
        try:
            d = request(pool, s, single=True)
            assert slow.started.wait(2)
            assert permit(s, d)
            assert not pool.wait_idle(s, 0)
            clock.advance_until(pool, 11, lambda: s.current_decision.status == "timed_out")
            assert s.last_failure.failure.code == "decision_timeout" and s.step_permit is None
            assert s.run_state == "paused" and s.state_version == s.successful_steps == 0
            with pytest.raises(rt.RuntimeRejected, match="worker_still_busy"):
                request(pool, s, single=True, retry=d.decision_id)
            with pytest.raises(rt.RuntimeRejected, match="capacity_exceeded"):
                request(pool, session_for("llm"))
        finally:
            slow.release.set()
        assert pool.wait_idle(s, 3) and lookup(s, d).status == "timed_out"
        next_d = ready(pool, s, single=True, retry=d.decision_id)
        assert next_d.decision_id != d.decision_id and s.state_version == 0


@pytest.mark.parametrize("ending", ["cancel", "queue_timeout"])
def test_A11_bounds_and_mode_isolation(monkeypatch, ending):
    clock = Clock(monkeypatch)
    a, b, c = [session_for("llm", n) for n in "abc"]
    slow = SlowModel(a)
    with scheduler(llm=Capacity(1, 1, 3, 20)) as pool:
        try:
            request(pool, a)
            assert slow.started.wait(2)
            queued = request(pool, b)
            assert queued.status == "queued"
            with pytest.raises(rt.RuntimeRejected, match="capacity_exceeded"):
                request(pool, c)
            assert c.current_decision is None
            assert ready(pool, session_for()).status == "ready"
            if ending == "cancel":
                pool.cancel(b, b.game_id, b.lifecycle_id, queued.decision_id)
                assert lookup(b, queued).status == "cancelled"
            else:
                clock.advance_until(pool, 4, lambda: b.current_decision.status == "timed_out")
                assert b.current_decision.failure.code == "queue_timeout"
            assert pool.wait_idle(b, 0) and not b.runner.llm_client.chat.called
            assert request(pool, c).status == "queued"
            with pytest.raises(rt.RuntimeRejected, match="capacity_exceeded"):
                request(pool, session_for("llm"))
        finally:
            slow.release.set()
        assert pool.wait_idle(c, 3) and c.runner.llm_client.chat.call_count == 1


def test_A11_dispatch_failure_after_partial_registration(monkeypatch):
    s = session_for()
    with scheduler() as pool:
        enqueue = pool._enqueue
        def fail(job):
            enqueue(job)
            raise RuntimeError("injected")
        with monkeypatch.context() as m:
            m.setattr(pool, "_enqueue", fail)
            d = request(pool, s)
        assert d.status == "failed" and d.failure.code == "dispatch_failed"
        assert s.worker_decision_id is None and pool.wait_idle(s, 0)
        assert ready(pool, s, single=True, retry=d.decision_id).status == "ready"


def test_A12_close_and_new_session():
    old, new = session_for("llm", "old"), session_for("llm", "new")
    slow = SlowModel(old)
    with scheduler() as pool:
        try:
            d = request(pool, old)
            assert slow.started.wait(2)
            pool.close_session(old, old.game_id, old.lifecycle_id)
            with pytest.raises(rt.RuntimeRejected, match="session_closed"):
                request(pool, old)
            with pytest.raises(rt.RuntimeRejected, match="session_closed"):
                pause(old, False)
            fresh = ready(pool, new)
            with pytest.raises(rt.RuntimeRejected):
                execute(new, d)
        finally:
            slow.release.set()
        assert pool.wait_idle(old, 3)
        assert old.run_state == "closed" and new.state_version == old.state_version == 0
        assert lookup(new, fresh).status == "ready" and old.current_decision.status != "ready"


def test_A13_failure_requires_retry():
    s = session_for("llm")
    s.runner.llm_client.chat.side_effect = RuntimeError("private")
    with scheduler() as pool:
        d = request(pool, s)
        assert pool.wait_idle(s, 3) and s.run_state == "paused"
        for _ in range(2):
            pause(s, False)
            assert lookup(s, d).status == "failed"
            with pytest.raises(rt.RuntimeRejected, match="explicit_retry_required"):
                request(pool, s)
        assert s.runner.llm_client.chat.call_count == 1
        s.runner.llm_client.chat.side_effect = None
        assert ready(pool, s, retry=d.decision_id).decision_id != d.decision_id
        assert lookup(s, d).status == "failed"
        s.status = "failed"  # Actual rollback fault is injected in T11.
        rt.invalidate_lifecycle(s)
        for op in (lambda: pause(s, False), lambda: request(pool, s)):
            with pytest.raises(rt.RuntimeRejected, match="session_failed"):
                op()


@pytest.mark.parametrize("mode", ["llm", "q_learning"])
def test_A14_event_loop_keeps_turning(monkeypatch, mode):
    s = session_for(mode)
    entered, release = Event(), Event()
    caller = get_ident()
    worker_threads = []
    def block_then(fn):
        def wrapped(*args, **kwargs):
            worker_threads.append(get_ident())
            entered.set()
            assert release.wait(4)
            return fn(*args, **kwargs)
        return wrapped
    if mode == "llm":
        s.runner.llm_client.chat.side_effect = block_then(lambda **kwargs: tool_action())
    else:
        original = s.runner.decide_from_snapshot
        monkeypatch.setattr(s.runner, "decide_from_snapshot", block_then(original))

    async def client(pool):
        d = request(pool, s)
        try:
            assert await asyncio.to_thread(entered.wait, 2)
            assert lookup(s, d).status == "computing"
            await asyncio.sleep(0)  # Yield a real event-loop turn during blocked computation.
            assert pause(s) == 1 and len(worker_threads) == 1 and worker_threads[0] != caller
        finally:
            release.set()
        assert await asyncio.to_thread(pool.wait_idle, s, 3)
        assert lookup(s, d).status == "ready"
    with scheduler() as pool:
        asyncio.run(client(pool))


def test_A15_shutdown_drains_actual_threads():
    a, b = session_for("llm", "a"), session_for("llm", "b")
    slow = SlowModel(a)
    pool = DecisionWorkers(llm=Capacity(1, 1, 2, 20))
    try:
        running = request(pool, a)
        assert slow.started.wait(2)
        queued = request(pool, b)
        pool.shutdown(wait=False)
        assert lookup(a, running).status == lookup(b, queued).status == "cancelled"
        assert pool.wait_idle(b, 0) and not pool.wait_idle(a, 0)
        with pytest.raises(rt.RuntimeRejected, match="scheduler_closed"):
            request(pool, session_for())
        with pytest.raises(rt.RuntimeRejected, match="decision_not_ready"):
            execute(a, running)
    finally:
        slow.release.set()
        pool.shutdown()
    assert pool.wait_idle(a, 0) and not any(t.is_alive() for t in pool._threads)
    assert lookup(a, running).status == "cancelled" and not b.runner.llm_client.chat.called


def test_A08_llm_retry_stays_with_single_permit():
    s = session_for("llm")
    environment(s).game_state.available_pieces[1] = None
    s.runner.llm_client.chat.side_effect = [tool_action(1), tool_action(0)]
    pause(s)
    with scheduler() as pool:
        d = ready(pool, s, single=True)
        assert s.runner.llm_client.chat.call_count == 2 and s.successful_steps == 0
        receipt = execute(s, d, intent="single_step", step_permit=permit(s, d))
        assert receipt.successful_steps == 1 and s.run_state == "paused"


def test_A10_automatic_timeout_pauses_and_ignores_late_success(monkeypatch):
    clock = Clock(monkeypatch)
    s = session_for("llm")
    slow = SlowModel(s)
    before = fingerprint(environment(s))
    with scheduler(llm=Capacity(1, 0, 3, 10)) as pool:
        try:
            d = request(pool, s)
            assert slow.started.wait(2)
            clock.advance_until(pool, 11, lambda: s.current_decision.status == "timed_out")
            assert s.run_state == "paused" and s.control_revision == 1
        finally:
            slow.release.set()
        assert pool.wait_idle(s, 3) and lookup(s, d).status == "timed_out"
        assert fingerprint(environment(s)) == before and s.state_version == 0


def test_A11_partial_pool_start_releases_threads(monkeypatch):
    started = []
    original = DecisionWorkers._start_thread
    def interrupt(self, target, *args):
        if started:
            raise RuntimeError("thread start failed")
        original(self, target, *args)
        started.extend(self._threads)
    monkeypatch.setattr(DecisionWorkers, "_start_thread", interrupt)
    with pytest.raises(RuntimeError, match="thread start failed"):
        DecisionWorkers()
    assert len(started) == 1 and not started[0].is_alive()


def test_A11_abnormal_worker_exit_releases_capacity():
    s = session_for("llm")
    s.runner.llm_client.chat.side_effect = SystemExit()
    with scheduler(llm=Capacity(1, 0, 3, 10)) as pool:
        d = request(pool, s)
        assert pool.wait_idle(s, 3) and lookup(s, d).failure.code == "worker_failed"
        assert s.run_state == "paused" and s.worker_decision_id is None
        assert ready(pool, session_for("llm", "next")).status == "ready"


@pytest.mark.parametrize("discard_queued", [False, True])
def test_idle_threads_release_closed_session(monkeypatch, discard_queued):
    session = session_for("llm", "target")
    running = session_for("llm", "running") if discard_queued else session
    slow = SlowModel(running)
    observed = Event()
    worker_idle = Event()
    monitor_idle = Event()

    with scheduler(llm=Capacity(1, 1, 20, 60)) as pool:
        wait = pool._condition.wait

        def observe_wait(timeout=None):
            thread = current_thread().name
            if thread == "decision-deadlines":
                if any(job.session.game_id == "target" for job in pool._jobs.values()):
                    observed.set()
                elif observed.is_set() and not pool._jobs:
                    monitor_idle.set()
            elif thread == "decision-llm" and observed.is_set() and not pool._jobs:
                worker_idle.set()
            return wait(timeout)

        monkeypatch.setattr(pool._condition, "wait", observe_wait)
        try:
            request(pool, running)
            assert slow.started.wait(3)
            if discard_queued:
                assert request(pool, session).status == "queued"
                rt.invalidate_lifecycle(session)
            assert observed.wait(3)
        finally:
            slow.release.set()

        assert pool.wait_idle(session, 3)
        pool.close_session(session, session.game_id, session.lifecycle_id)
        remaining = ref(session)
        del session, running
        assert worker_idle.wait(3) and monitor_idle.wait(3)
        with pool._condition:
            gc.collect()
            assert remaining() is None
