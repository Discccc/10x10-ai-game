"""Bounded in-process workers. Lock order: scheduler condition, then session lock."""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass, replace
from math import isfinite
from threading import Condition, Thread, TIMEOUT_MAX
from time import monotonic
from typing import Callable

from api import decision_runtime as rt
from api.game_session import GameSession


@dataclass(frozen=True)
class Capacity:
    workers: int
    queue: int
    queue_timeout: float
    decision_timeout: float  # seconds since admission, including queue wait

    def __post_init__(self):
        if type(self.workers) is not int or self.workers < 1 or type(self.queue) is not int or self.queue < 0:
            raise ValueError("invalid worker capacity")
        if not all(isfinite(t) and 0 < t <= TIMEOUT_MAX for t in (self.queue_timeout, self.decision_timeout)):
            raise ValueError("timeouts must be finite and positive")


@dataclass(eq=False)
class _Job:
    session: GameSession
    decision: rt.Decision
    compute: Callable
    queue_deadline: float
    deadline: float
    started: float | None = None
    ended: bool = False  # logical termination; a running thread may still own the slot


class DecisionWorkers:
    def __init__(self, *, q_learning=Capacity(1, 2, 2, 10), llm=Capacity(2, 2, 5, 100)):
        self._limits = {"q_learning": q_learning, "llm": llm}
        self._queues = {mode: deque() for mode in self._limits}
        self._jobs: dict[str, _Job] = {}
        self._condition = Condition()
        self._closed = False
        self._threads = []
        try:
            for mode, limit in self._limits.items():
                for _ in range(limit.workers):
                    self._start_thread(self._work, mode)
            self._start_thread(self._monitor)
        except Exception:
            self.shutdown()
            raise

    def _start_thread(self, target, *args):
        thread = Thread(target=target, args=args, daemon=True, name=f"decision-{args[0] if args else 'deadlines'}")
        thread.start()
        self._threads.append(thread)

    def request(self, session, game_id, lifecycle_id, state_version, *,
                purpose="auto", control_revision=None, retry_of=None):
        """Return immediately after snapshot capture. Polling uses rt.read_decision."""
        with self._condition, session.lock:
            if self._closed:
                raise rt.RuntimeRejected("scheduler_closed")
            existing = rt._check_admission(session, game_id, lifecycle_id, state_version, purpose, control_revision)
            if existing:
                return existing
            current = session.current_decision
            if (current and current.lifecycle_id == lifecycle_id and current.state_version == state_version
                    and current.status in ("failed", "timed_out", "cancelled")):
                if retry_of != current.decision_id:
                    raise rt.RuntimeRejected("explicit_retry_required")
            elif retry_of is not None:
                raise rt.RuntimeRejected("wrong_retry")
            limit = self._limits[session.mode]
            used = sum(job.session.mode == session.mode for job in self._jobs.values())
            if used >= limit.workers + limit.queue:
                raise rt.RuntimeRejected("capacity_exceeded")
            admitted = monotonic()
            deadline = admitted + limit.decision_timeout
            decision, compute = rt._reserve(
                session, "queued", admitted_at=admitted, trace_deadline=deadline, clock=monotonic,
            )
            if compute is None:
                return decision
            job = _Job(session, decision, compute, admitted + limit.queue_timeout, deadline)
            try:
                self._enqueue(job)
            except Exception:
                self._remove(job)
                return rt._terminal(session, decision, "failed", rt.Failure("dispatch_failed", "任务受理失败"))
            return decision

    def _enqueue(self, job):
        self._jobs[job.decision.decision_id] = job
        self._queues[job.session.mode].append(job)
        job.session.worker_decision_id = job.decision.decision_id
        self._condition.notify_all()

    def _remove(self, job):
        decision_id = job.decision.decision_id
        self._jobs.pop(decision_id, None)
        queue = self._queues[job.session.mode]
        if job.started is None and job in queue:
            queue.remove(job)
        if job.session.worker_decision_id == decision_id:
            job.session.worker_decision_id = None
        self._condition.notify_all()

    def _terminate(self, job, status, code):
        # Both locks held. A queued job is physically removed; a runner releases in finally.
        if job.ended:
            return
        job.ended = True
        s = job.session
        if (s.current_decision is job.decision and s.lifecycle_id == job.decision.lifecycle_id
                and s.state_version == job.decision.state_version):
            elapsed = None if job.started is None else (monotonic() - job.started) * 1000
            rt._terminal(s, job.decision, status, rt.Failure(code, {
                "queue_timeout": "排队超时", "decision_timeout": "决策总时限已到",
                "cancelled": "决策已取消", "scheduler_closed": "调度器已关闭",
            }[code]), elapsed)
        if job.started is None:
            self._remove(job)
        self._condition.notify_all()

    @staticmethod
    def _deadline(job):
        return min(job.queue_deadline, job.deadline) if job.started is None else job.deadline

    def _expire(self, job):
        if monotonic() < self._deadline(job):
            return False
        code = "queue_timeout" if job.started is None and job.queue_deadline < job.deadline else "decision_timeout"
        self._terminate(job, "timed_out", code)
        return True

    def _monitor(self):
        with self._condition:
            while not self._closed:
                active = [job for job in self._jobs.values() if not job.ended]
                if not active:
                    self._condition.wait()
                    continue
                first = min(active, key=self._deadline)
                remaining = self._deadline(first) - monotonic()
                if remaining <= 0:
                    with first.session.lock:
                        self._expire(first)
                # The monitor must not pin job snapshots while the pool is idle.
                del active, first
                if remaining > 0:
                    self._condition.wait(remaining)

    def _work(self, mode):
        queue = self._queues[mode]
        while True:
            with self._condition:
                self._condition.wait_for(lambda: self._closed or queue)
                if self._closed:
                    return
                job = queue[0]
                s = job.session
                with s.lock:
                    if self._expire(job):
                        del job, s
                        continue
                    if (s.current_decision is not job.decision or s.lifecycle_id != job.decision.lifecycle_id
                            or s.state_version != job.decision.state_version or s.closed):
                        self._remove(job)
                        del job, s
                        continue
                    queue.popleft()
                    job.started = monotonic()
                    job.decision = replace(job.decision, status="computing")
                    s.current_decision = job.decision
                    self._condition.notify_all()
            self._run(job)
            del job, s  # An idle worker must not retain the previous session or its snapshot.

    def _run(self, job):
        try:
            outcome = rt._compute(job.compute)
        except BaseException:
            # Isolate unexpected task exits (including SystemExit) from the fixed worker pool.
            outcome = (None, rt.Failure("worker_failed", "后台任务异常终止"), None, None)
        with self._condition, job.session.lock:
            try:
                if not job.ended and not self._expire(job):
                    rt._finish(job.session, job.decision, *outcome)
            finally:
                self._remove(job)

    def wait_idle(self, session, timeout):
        """Wait for physical release; expiry of this caller's wait does not cancel work."""
        with self._condition:
            return self._condition.wait_for(
                lambda: all(job.session is not session for job in self._jobs.values()), timeout)

    def cancel(self, session, game_id, lifecycle_id, decision_id):
        with self._condition, session.lock:
            rt._check_identity(session, game_id, lifecycle_id)
            job = self._jobs.get(decision_id)
            if job is None or job.session is not session or job.decision.lifecycle_id != lifecycle_id:
                raise rt.RuntimeRejected("unknown_task")
            self._terminate(job, "cancelled", "cancelled")

    def close_session(self, session, game_id, lifecycle_id):
        with self._condition, session.lock:
            rt._check_ids(session, game_id, lifecycle_id)
            job = self._jobs.get(session.worker_decision_id)
            if job is not None:
                self._terminate(job, "cancelled", "cancelled")
            session.closed = True
            rt._invalidate(session)

    def shutdown(self, *, wait=True):
        with self._condition:
            self._closed = True
            for job in list(self._jobs.values()):
                with job.session.lock:
                    self._terminate(job, "cancelled", "scheduler_closed")
            self._condition.notify_all()
        if wait:
            for thread in self._threads:
                thread.join()
