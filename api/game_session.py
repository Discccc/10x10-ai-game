from collections import deque
from dataclasses import dataclass, field
from threading import Lock
from api.decision_runtime import CommitReceipt, Decision
from api.q_model_registry import CachedQModel, QModelRegistry, get_default_q_model_registry
from api.schemas import QAnalysis, QModelIdentity
from api.llm_trace import TraceRetention
from game.environment import GameEnvironment
from agents.q_learning.q_learning_controller import QLearningController
import uuid
from game.schemas import GameStateSnapshot
from agents.llm.llm_controller import LLMController
from agents.llm.llm_client import LLMClient
from agents.llm.providers import BaseLLMProvider
from api.llm_models import LLMBinding
from typing import Literal
@dataclass(frozen=True)
class QModelBinding:
    model: CachedQModel
    controller: QLearningController
    agent: object
    environment: GameEnvironment
    weights: object


@dataclass
class GameSession:
    game_id: str
    mode: str
    runner: object
    status: Literal[
                    "ready",
                    "running",
                    "finished",
                    "failed",
                                 ]="ready"

    model: QModelIdentity | None = None
    llm_identity: LLMBinding | None = None
    _model_binding: QModelBinding | None = field(default=None, repr=False, compare=False)
    _model_binding_invalid: bool = field(default=False, init=False, repr=False, compare=False)
    lifecycle_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    state_version: int = 0
    successful_steps: int = 0
    control_revision: int = 0
    lock: Lock = field(default_factory=Lock, repr=False, compare=False)
    current_decision: Decision | None = None
    last_commit: CommitReceipt | None = None
    last_failure: Decision | None = None
    paused: bool = False
    closed: bool = False
    step_permit: str | None = None
    worker_decision_id: str | None = None
    q_analysis: QAnalysis | None = field(default=None, repr=False)
    committed_q_analysis: QAnalysis | None = field(default=None, repr=False)
    retired_q_decisions: deque[str] = field(default_factory=lambda: deque(maxlen=16), repr=False)
    llm_traces: TraceRetention = field(default_factory=TraceRetention, repr=False, compare=False)

    @property
    def run_state(self):
        if self.status == "failed" or self._model_binding_invalid:
            return "failed"
        if self.closed:
            return "closed"
        if self.status == "finished":
            return "finished"
        return "paused" if self.paused else "active"

games={}


def get_game_session(game_id):
    return games.get(game_id,None)


#适配三种模式中获取状态快照的接口
def get_state_snapshot(session:GameSession) ->GameStateSnapshot:
    if session.mode=="human":
        return session.runner.get_state_snapshot()
    elif session.mode=="q_learning":
        return session.runner.get_state()
    elif session.mode=="llm":
        return session.runner.get_state()
    else:
        raise ValueError(
            "接口不存在"
        )




def create_game_session(
    mode,
    seed=None,
    *,
    model_id: str | None = None,
    model_registry: QModelRegistry | None = None,
    llm_provider: BaseLLMProvider | None = None,
):
    model_identity: QModelIdentity | None = None
    model_binding = None
    llm_identity = None

    if mode != "llm" and llm_provider is not None:
        raise ValueError("llm_provider 仅适用于 llm 模式")

    if mode != "q_learning" and model_id is not None:
        raise ValueError("model_id 仅适用于 q_learning 模式")

    if mode=="human":
        env=GameEnvironment(seed=seed)
        runner=env


    elif mode=="q_learning":
        registry = get_default_q_model_registry() if model_registry is None else model_registry
        cached_model = registry.resolve_for_session(model_id)
        controller=QLearningController()
        controller.load_verified_model(
            weights=cached_model.weights,
            agent_params=cached_model.agent_params,
            total_steps=cached_model.total_steps,
            total_episodes=cached_model.total_episodes,
            feature_names=cached_model.feature_names,
        )
        controller.new_game(seed=seed)
        runner=controller
        model_identity = cached_model.identity
        model_binding = QModelBinding(
            cached_model, controller, controller.agent, controller.play_environment, controller.agent.weights,
        )



    elif mode=="llm":
        llmclient = LLMClient() if llm_provider is None else llm_provider
        if isinstance(llmclient, BaseLLMProvider):
            llm_identity = LLMBinding.from_config(llmclient.config)
        llmcontroller = LLMController(llmclient)

        llmcontroller.new_game(seed=seed)
        runner=llmcontroller
    else:
        raise ValueError("不支持的游戏模式")



    #统一创建会话
    game_id=str(uuid.uuid4())
    session=GameSession(
        game_id=game_id,
        mode=mode,
        runner=runner,
        model=model_identity,
        llm_identity=llm_identity,
        _model_binding=model_binding,
    )
    return session


def register_game_session(session:GameSession):
    games[session.game_id]=session
