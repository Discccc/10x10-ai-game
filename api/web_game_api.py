from collections.abc import Callable
from contextlib import asynccontextmanager
import inspect
from threading import BoundedSemaphore, Lock
from typing import Annotated

from fastapi import FastAPI, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BeforeValidator, Field

from agents.llm.budget import output_budget, request_timeout
from agents.llm.providers import BaseLLMProvider, ProviderConfig, ProviderError, create_provider
from agents.llm.providers.contracts import ERROR_MESSAGES
from api import decision_runtime as runtime
from api.llm_models import router as llm_models_router
from api.llm_trace import DEFAULT_LIMIT, MAX_PAGE_LIMIT
from api.decision_workers import DecisionWorkers
from api.game_session import create_game_session
from api.q_model_registry import (
    ModelUnavailableError,
    QModelRegistry,
    UnknownModelIdError,
    create_q_model_registry,
)
from api.schemas import (
    CommitResponse, ControlRequest, CreateGameRequest, CreateGameResponse,
    DecideRequest, DecisionSummary, ErrorResponse, ExecuteRequest, Identity,
    MoveRequest, PermitRequest, PermitResponse, QAnalysis, QModelCatalogResponse,
    TracePage,
)
from game.schemas import StepResult

# HTTP status, safe description, and whether the same request may be retried.
ERRORS = {
    "game_not_found": (404, "游戏不存在", False),
    "session_closed": (404, "游戏不存在", False),
    "unknown_decision": (404, "决策不存在或已过期", False),
    "trace_retired": (404, "轨迹记录已回收", False),
    "trace_unavailable": (409, "轨迹不可用", False),
    "invalid_trace_cursor": (409, "游标超过最后已发布事件", False),
    "trace_cursor_expired": (410, "游标早于保留窗口，请省略游标重新读取", False),
    "analysis_retired": (404, "分析记录已回收", False),
    "analysis_not_ready": (409, "分析尚未完成", True),
    "analysis_unavailable": (409, "完整分析不可用", False),
    "unknown_task": (404, "决策任务不存在", False),
    "mode_mismatch": (409, "模式不符合要求", False),
    "not_ai_session": (409, "模式不符合要求", False),
    "wrong_game": (409, "对局标识不匹配", False),
    "stale_lifecycle": (409, "对局生命周期已更新", False),
    "stale_version": (409, "棋盘版本已更新", False),
    "stale_control": (409, "控制状态已经更新", False),
    "decision_not_ready": (409, "决策未就绪或已失效", False),
    "wrong_decision": (409, "决策标识不匹配", False),
    "game_over": (409, "游戏已经结束", False),
    "paused": (409, "游戏已暂停", False),
    "not_paused": (409, "单步操作需要暂停", False),
    "visual_not_ready": (409, "尚未确认此版本的动画完成", False),
    "invalid_step_permit": (409, "单步许可无效或已使用", False),
    "explicit_retry_required": (409, "请显式指定要重试的决策", False),
    "wrong_retry": (409, "待重试的决策已更新", False),
    "legacy_step_requires_gate": (409, "请使用带执行许可的 /ai/execute", False),
    "model_binding_invalid": (409, runtime.MODEL_BINDING_FAILURE.message, False),
    "session_failed": (409, "对局已因内部一致性故障停止", False),
    "game_already_over": (409, "游戏已经结束", False),
    "invalid_action_format": (409, "动作格式无效", False),
    "invalid_action_type": (409, "动作参数类型无效", False),
    "invalid_piece_index": (409, "候选槽位不可用", False),
    "invalid_position": (409, "该位置不可放置", False),
    "invalid_intent": (422, "执行意图无效", False),
    "invalid_pause_state": (422, "暂停状态无效", False),
    "invalid_request": (422, "请求格式无效", False),
    "model_not_applicable": (422, "该对局模式不能指定 Q-learning 模型", False),
    "unknown_model_id": (422, "未知的 Q-learning 模型标识", False),
    "worker_still_busy": (503, "此前任务仍在释放资源", True),
    "capacity_exceeded": (503, "决策资源暂满", True),
    "scheduler_closed": (503, "应用正在关闭", False),
    "model_unavailable": (503, "Q-learning checkpoint 不可用", False),
    "llm_unavailable": (503, "LLM 初始化失败", False),
    "prepare_failed": (500, "提交准备失败", False),
    "publish_failed": (500, "提交发布失败，已撤销", False),
    "rollback_failed": (500, "对局恢复失败，已封闭", False),
    "internal_error": (500, "内部服务错误", False),
}
PROVIDER_HTTP_ERRORS = {
    "provider_auth_failed": (401, False), "provider_quota_exceeded": (402, False),
    "provider_permission_denied": (403, False), "provider_rate_limited": (429, True),
    "provider_unavailable": (503, True), "provider_probe_busy": (503, True),
    "provider_timeout": (504, True), "decision_timeout": (504, True),
    "provider_connection_failed": (502, True), "provider_invalid_response": (502, False),
    "provider_redirect_blocked": (502, False), "provider_aborted": (502, True),
}
ERROR_MODELS = {code: {"model": ErrorResponse} for code in (404, 409, 422, 503, 500)}


def _query_integer(value):
    if isinstance(value, str) and not (value.isascii() and value.isdecimal()):
        raise ValueError("expected decimal digits")
    return value


TraceCursor = Annotated[int, Field(ge=0), BeforeValidator(_query_integer)]
TraceLimit = Annotated[int, Field(ge=1, le=MAX_PAGE_LIMIT), BeforeValidator(_query_integer)]


def _error(code):
    if code not in ERRORS:
        code = "internal_error"
    status, message, retryable = ERRORS[code]
    body = {"error": {"code": code, "message": message, "retryable": retryable}}
    if code in ("game_not_found", "session_closed", "mode_mismatch", "not_ai_session"):
        body["detail"] = message
    return JSONResponse(status_code=status, content=body)


def _session(request, game_id):
    with request.app.state.registry_lock:
        session = request.app.state.games.get(game_id)
    if session is None:
        raise runtime.RuntimeRejected("game_not_found")
    return session


def _invoke_session_factory(factory, mode, seed, *, model_id, model_registry, llm_provider=None):
    try:
        params = inspect.signature(factory).parameters
    except (TypeError, ValueError):
        return factory(mode, seed)
    has_var_kw = any(p.kind is inspect.Parameter.VAR_KEYWORD for p in params.values())
    kwargs = {}
    if has_var_kw or "model_id" in params:
        kwargs["model_id"] = model_id
    elif mode == "q_learning" and model_id is not None:
        model_registry.resolve_for_session(model_id)
    if has_var_kw or "model_registry" in params:
        kwargs["model_registry"] = model_registry
    if llm_provider is not None:
        kwargs["llm_provider"] = llm_provider
    return factory(mode, seed, **kwargs)


@asynccontextmanager
async def _lifespan(app):
    games = {}
    registry_lock = Lock()
    configured_registry = getattr(app.state, "_configured_q_model_registry", None)
    q_model_registry = create_q_model_registry() if configured_registry is None else configured_registry
    workers = DecisionWorkers()
    try:
        app.state.games = games
        app.state.registry_lock = registry_lock
        app.state.q_model_registry = q_model_registry
        app.state.workers = workers
        app.state.llm_probe_slots = BoundedSemaphore(2)
        yield
    finally:
        def cleanup():
            workers.shutdown(wait=False)
            with registry_lock:
                sessions = list(games.values())
                games.clear()
            for session in sessions:
                workers.close_session(session, session.game_id, session.lifecycle_id)

        await run_in_threadpool(cleanup)


def create_app(*, q_model_registry: QModelRegistry | None = None,
               llm_provider_factory: Callable[[ProviderConfig], BaseLLMProvider] = create_provider):
    app = FastAPI(lifespan=_lifespan, responses=ERROR_MODELS)
    app.state.llm_provider_factory = llm_provider_factory
    app.include_router(llm_models_router)

    @app.exception_handler(ProviderError)
    async def provider_error(request, exc):
        status, retryable = PROVIDER_HTTP_ERRORS.get(exc.code, (422, False))
        return JSONResponse(status_code=status, content={"error": {
            "code": exc.code, "message": ERROR_MESSAGES[exc.code], "retryable": retryable,
        }})
    if q_model_registry is not None:
        app.state._configured_q_model_registry = q_model_registry

    @app.exception_handler(runtime.RuntimeRejected)
    async def runtime_error(request, exc):
        return _error(exc.code)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        return _error("invalid_request")

    @app.exception_handler(Exception)
    async def internal_error(request, exc):
        return _error("internal_error")

    @app.get("/api/models/q-learning", response_model=QModelCatalogResponse)
    def list_q_learning_models(request: Request):
        return request.app.state.q_model_registry.list_catalog()

    @app.post("/api/games", response_model=CreateGameResponse)
    def create_game(body: CreateGameRequest, request: Request):
        if body.mode != "q_learning" and body.model_id is not None:
            raise runtime.RuntimeRejected("model_not_applicable")
        if body.llm is not None and body.mode != "llm":
            raise ProviderError("llm_config_not_applicable")
        try:
            provider = None
            if body.llm is not None:
                # The request timeout must scale with the output ceiling: a thinking
                # decision capped at 16K tokens cannot finish inside 30 seconds.
                budget = output_budget(body.llm.provider_id, body.llm.model_id, body.llm.reasoning_effort)
                config = body.llm.resolve(body.llm.api_key, timeout=request_timeout(budget))
                provider = request.app.state.llm_provider_factory(config)
            session = _invoke_session_factory(
                create_game_session,
                body.mode,
                body.seed,
                model_id=body.model_id,
                model_registry=request.app.state.q_model_registry,
                llm_provider=provider,
            )
        except UnknownModelIdError:
            raise runtime.RuntimeRejected("unknown_model_id") from None
        except ModelUnavailableError:
            raise runtime.RuntimeRejected("model_unavailable") from None
        except ProviderError:
            if body.llm is None:
                raise runtime.RuntimeRejected("llm_unavailable") from None
            raise
        except runtime.RuntimeRejected:
            raise
        except Exception:
            if body.mode == "human":
                raise
            code = "model_unavailable" if body.mode == "q_learning" else "llm_unavailable"
            raise runtime.RuntimeRejected(code) from None
        response = CreateGameResponse.model_validate(runtime.read_session(session, session.game_id))
        with request.app.state.registry_lock:
            request.app.state.games[session.game_id] = session
        return response

    @app.get("/api/games/{game_id}", response_model=CreateGameResponse)
    def get_game(game_id: Identity, request: Request):
        return runtime.read_session(_session(request, game_id), game_id)

    @app.post("/api/games/{game_id}/moves", response_model=StepResult)
    def move(game_id: Identity, body: MoveRequest, request: Request):
        return runtime.commit_human_move(
            _session(request, game_id), game_id, (body.piece_index, body.anchor_row, body.anchor_col),
            lifecycle_id=body.lifecycle_id, state_version=body.expected_state_version,
        )

    @app.post("/api/games/{game_id}/ai/decide", response_model=DecisionSummary,
              responses={202: {"model": DecisionSummary}})
    def decide(game_id: Identity, body: DecideRequest, request: Request, response: Response):
        session = _session(request, game_id)
        decision = request.app.state.workers.request(
            session, game_id, body.lifecycle_id, body.expected_state_version,
            purpose=body.purpose, control_revision=body.expected_control_revision, retry_of=body.retry_of,
        )
        if decision.status in ("queued", "computing"):
            response.status_code = 202
        return decision

    @app.get("/api/games/{game_id}/ai/decisions/{decision_id}", response_model=DecisionSummary)
    def read_decision(game_id: Identity, decision_id: Identity, lifecycle_id: Annotated[Identity, Query()], request: Request):
        return runtime.read_decision(_session(request, game_id), game_id, lifecycle_id, decision_id)

    @app.get("/api/games/{game_id}/ai/decisions/{decision_id}/q-analysis", response_model=QAnalysis)
    def read_q_analysis(game_id: Identity, decision_id: Identity,
                        lifecycle_id: Annotated[Identity, Query()], request: Request):
        return runtime.read_q_analysis(_session(request, game_id), game_id, lifecycle_id, decision_id)

    @app.get("/api/games/{game_id}/ai/decisions/{decision_id}/events", response_model=TracePage,
             responses={410: {"model": ErrorResponse}})
    def read_llm_trace(game_id: Identity, decision_id: Identity,
                       lifecycle_id: Annotated[Identity, Query()], request: Request,
                       after_seq: Annotated[TraceCursor | None, Query()] = None,
                       limit: Annotated[TraceLimit, Query()] = DEFAULT_LIMIT):
        return runtime.read_llm_trace(
            _session(request, game_id), game_id, lifecycle_id, decision_id, after_seq, limit,
        )

    @app.post("/api/games/{game_id}/ai/execute", response_model=CommitResponse)
    def execute(game_id: Identity, body: ExecuteRequest, request: Request):
        return runtime.commit_decision(
            _session(request, game_id), game_id, body.lifecycle_id, body.expected_state_version, body.decision_id,
            control_revision=body.expected_control_revision, visual_ready_version=body.visual_ready_version,
            intent=body.intent, step_permit=body.step_permit,
        )

    @app.post("/api/games/{game_id}/control", response_model=CreateGameResponse)
    def control(game_id: Identity, body: ControlRequest, request: Request):
        return runtime.set_paused(
            _session(request, game_id), game_id, body.lifecycle_id, body.expected_control_revision,
            paused=body.command == "pause", snapshot=True,
        )

    @app.post("/api/games/{game_id}/ai/single-step/permit", response_model=PermitResponse)
    def permit(game_id: Identity, body: PermitRequest, request: Request):
        token = runtime.single_step_permit(
            _session(request, game_id), game_id, body.lifecycle_id, body.expected_state_version,
            body.decision_id, body.expected_control_revision,
        )
        return PermitResponse(decision_id=body.decision_id, state_version=body.expected_state_version,
                              control_revision=body.expected_control_revision, step_permit=token)

    @app.delete("/api/games/{game_id}", status_code=204)
    def close(game_id: Identity, lifecycle_id: Annotated[Identity, Query()], request: Request):
        session = _session(request, game_id)
        request.app.state.workers.close_session(session, game_id, lifecycle_id)
        with request.app.state.registry_lock:
            request.app.state.games.pop(game_id, None)
        return Response(status_code=204)

    @app.post("/api/games/{game_id}/ai/step", status_code=409, response_model=ErrorResponse)
    def legacy_step(game_id: Identity):
        raise runtime.RuntimeRejected("legacy_step_requires_gate")

    return app


app = create_app()
