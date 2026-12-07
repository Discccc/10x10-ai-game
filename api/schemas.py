from typing import Annotated, Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, BeforeValidator, model_validator

from game.schemas import GameStateSnapshot, StepResult
from api.llm_models import LLMBinding, LLMSessionConfig

GameModel = Literal["human", "q_learning", "llm"]
QModelId = Literal["v1-1000", "v1-5000", "v1-10000", "v2-1000", "v2-5000", "v2-10000"]
QModelFamily = Literal["v1", "v2"]
QModelStatus = Literal["available", "unavailable"]
Version = Annotated[int, Field(strict=True, ge=0)]
Identity = Annotated[str, Field(min_length=1, max_length=128)]
Sha256Hex = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
StrictModelIdInput = Annotated[str, Field(strict=True, max_length=128)]
Intent = Literal["auto", "single_step"]
RunState = Literal["active", "paused", "finished", "failed"]
DecisionStatus = Literal["queued", "computing", "ready", "failed", "timed_out", "cancelled", "stale", "consumed"]
FiniteNumber = Annotated[float, Field(allow_inf_nan=False)]


class QModelIdentity(BaseModel):
    model_config = ConfigDict(frozen=True)

    model_id: QModelId
    display_name: str
    family: QModelFamily
    training_episodes: Version
    training_steps: Version
    is_default: bool
    sha256: Sha256Hex


class QModelEvaluation(BaseModel):
    model_config = ConfigDict(frozen=True)

    evaluation_id: str
    paired_games: Version
    mean_score: FiniteNumber
    median_score: FiniteNumber
    max_score: Version
    min_score: Version
    mean_survival_steps: FiniteNumber
    mean_rows_cleared: FiniteNumber
    mean_cols_cleared: FiniteNumber
    mean_total_lines_cleared: FiniteNumber
    zero_score_rate: Annotated[FiniteNumber, Field(ge=0, le=1)] | None = None
    score_ge_1000_rate: Annotated[FiniteNumber, Field(strict=True, ge=0, le=1)] | None = None


class QModelCatalogItem(QModelIdentity):
    status: QModelStatus
    available: bool
    description: str
    evaluation: QModelEvaluation | None = None
    unavailable_reason: str | None = None


class QModelCatalogResponse(BaseModel):
    default_model_id: QModelId
    manifest_status: Literal["valid", "unavailable"]
    available_count: Version
    total_count: Version
    models: list[QModelCatalogItem]


class CreateGameRequest(BaseModel):
    mode: GameModel
    seed: int | None = None
    model_id: StrictModelIdInput | None = None
    llm: LLMSessionConfig | None = None

    @model_validator(mode="after")
    def validate_model_selection(self):
        if self.mode != "q_learning" and self.model_id is not None and not self.model_id.strip():
            raise ValueError("model_id must not be blank")
        return self


class Action(BaseModel):
    piece_index: int = Field(ge=0, le=2)
    anchor_row: int = Field(ge=0, le=9)
    anchor_col: int = Field(ge=0, le=9)


def action_from_tuple(value):
    if isinstance(value, tuple):
        return dict(zip(("piece_index", "anchor_row", "anchor_col"), value, strict=True))
    return value


RecordedAction = Annotated[Action, BeforeValidator(action_from_tuple)]


class MoveRequest(Action):
    lifecycle_id: Identity | None = None
    expected_state_version: Version | None = None

    @model_validator(mode="after")
    def validate_version_pair(self):
        if self.model_fields_set.intersection({"lifecycle_id", "expected_state_version"}):
            if self.lifecycle_id is None or self.expected_state_version is None:
                raise ValueError("provide both lifecycle_id and expected_state_version")
        return self


class DecisionFailure(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    message: str


class DecisionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    game_id: Identity
    lifecycle_id: Identity
    decision_id: Identity
    state_version: Version
    status: DecisionStatus
    selected_action: RecordedAction | None = Field(
        validation_alias=AliasChoices("selected_action", "action"))
    decision_duration_ms: float | None = Field(ge=0, allow_inf_nan=False)
    failure: DecisionFailure | None


class CommitResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    game_id: Identity
    lifecycle_id: Identity
    decision_id: Identity
    from_version: Version
    state_version: Version = Field(validation_alias=AliasChoices("state_version", "to_version"))
    successful_steps: Version
    action: RecordedAction
    result: StepResult
    run_state: RunState
    control_revision: Version


class CreateGameResponse(BaseModel):
    game_id: Identity
    mode: GameModel
    status: Literal["ready", "running", "finished", "failed"]
    model: QModelIdentity | None = None
    llm: LLMBinding | None = Field(default=None, exclude_if=lambda value: value is None)
    state: GameStateSnapshot
    lifecycle_id: Identity
    state_version: Version
    successful_steps: Version
    control_revision: Version
    run_state: RunState
    decision: DecisionSummary | None
    last_failure: DecisionSummary | None
    last_commit: CommitResponse | None


class LifecycleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lifecycle_id: Identity


class VersionedRequest(LifecycleRequest):
    expected_state_version: Version


class DecideRequest(VersionedRequest):
    purpose: Intent = "auto"
    expected_control_revision: Version | None = None
    retry_of: Identity | None = None


class PermitRequest(VersionedRequest):
    expected_control_revision: Version
    decision_id: Identity


class ExecuteRequest(PermitRequest):
    visual_ready_version: Version
    intent: Intent
    step_permit: Identity | None = None


class ControlRequest(LifecycleRequest):
    expected_control_revision: Version
    command: Literal["pause", "resume"]


class PermitResponse(BaseModel):
    decision_id: Identity
    state_version: Version
    control_revision: Version
    step_permit: Identity


class AIStepResponse(BaseModel):
    action: Action
    result: StepResult


class ErrorDetail(BaseModel):
    code: str
    message: str
    retryable: bool


class ErrorResponse(BaseModel):
    error: ErrorDetail
    detail: str | None = None


FeatureVector = tuple[FiniteNumber, FiniteNumber, FiniteNumber, FiniteNumber, FiniteNumber, FiniteNumber]


class ScoredAction(Action):
    q_value: FiniteNumber
    features: FeatureVector
    contributions: FeatureVector


class QAnalysis(BaseModel):
    game_id: Identity
    lifecycle_id: Identity
    decision_id: Identity
    state_version: Version
    successful_steps: Version
    model: QModelIdentity | None = None
    llm: LLMBinding | None = Field(default=None, exclude_if=lambda value: value is None)
    state: GameStateSnapshot
    occupied_cells: Annotated[int, Field(ge=0, le=100)]
    occupancy_ratio: Annotated[FiniteNumber, Field(ge=0, le=1)]
    strategy: Literal["greedy"]
    selected_action: RecordedAction | None
    decision_duration_ms: Annotated[FiniteNumber, Field(ge=0)] | None
    feature_names: tuple[str, str, str, str, str, str]
    weights: FeatureVector
    actions: list[ScoredAction]
    legal_count: Version
    slot_counts: tuple[Version, Version, Version]
    q_min: FiniteNumber | None
    q_max: FiniteNumber | None
    top5: list[Action] = Field(max_length=5)


Representation = Literal["safe", "redacted", "unavailable"]
TraceMilliseconds = Annotated[FiniteNumber, Field(ge=0)]


class TraceObservation(BaseModel):
    state: GameStateSnapshot
    board_text: str | None


class TraceMessage(BaseModel):
    role: Literal["system", "user"]
    representation: Representation
    text: str | None


class TraceModelRequest(BaseModel):
    provider_id: str | None = Field(default=None, exclude_if=lambda value: value is None)
    reasoning_effort: str | None = Field(default=None, exclude_if=lambda value: value is None)
    model: str | None
    tool_names: list[str]
    messages: list[TraceMessage]
    max_output_tokens: Version | None = Field(default=None, exclude_if=lambda value: value is None)
    applied_reasoning: str | None = Field(default=None, exclude_if=lambda value: value is None)


class TraceUsage(BaseModel):
    prompt_tokens: Version | None
    completion_tokens: Version | None
    total_tokens: Version | None
    reasoning_tokens: Version | None = Field(default=None, exclude_if=lambda value: value is None)


class TraceModelResponse(BaseModel):
    provider_id: str | None = Field(default=None, exclude_if=lambda value: value is None)
    model: str | None
    finish_reason: str | None
    usage: TraceUsage | None
    # True when the vendor stopped at the output ceiling instead of finishing.
    truncated: bool = False
    # How many tool calls the model actually returned. The decision layer
    # requires exactly one, so 0 or >1 explains a rejected response.
    tool_call_count: Version | None = Field(default=None, exclude_if=lambda value: value is None)


class TraceFailure(BaseModel):
    failure: DecisionFailure


class TraceToolCall(BaseModel):
    tool_name: str | None
    arguments_preview: str | None
    representation: Representation


TraceStage = Literal["tool_selection", "json_parse", "argument_schema", "game_rules"]


class TraceValidation(BaseModel):
    stage: TraceStage
    outcome: Literal["accepted", "rejected"]
    action: RecordedAction | None
    failure: DecisionFailure | None
    retry_allowed: bool


class TraceRetry(TraceFailure):
    previous_attempt: Literal[1, 2]


class TraceReady(BaseModel):
    action: RecordedAction
    attempts: int | None = Field(default=None, ge=1, exclude_if=lambda value: value is None)
    usage_totals: TraceUsage | None = Field(default=None, exclude_if=lambda value: value is None)


class TraceTermination(TraceFailure):
    outcome: Literal["failed", "timed_out", "cancelled"]
    attempts: int | None = Field(default=None, ge=1, exclude_if=lambda value: value is None)
    usage_totals: TraceUsage | None = Field(default=None, exclude_if=lambda value: value is None)


class TraceExecution(TraceReady):
    intent: Intent


class TraceStateUpdated(BaseModel):
    receipt: CommitResponse


class TypedTraceEvent[Kind, Payload](BaseModel):
    seq: Annotated[int, Field(ge=1)]
    elapsed_ms: TraceMilliseconds
    duration_ms: TraceMilliseconds | None
    attempt_index: Literal[1, 2, 3] | None
    type: Kind
    payload: Payload


TraceEvent = Annotated[
    TypedTraceEvent[Literal["observation"], TraceObservation]
    | TypedTraceEvent[Literal["model_request_started"], TraceModelRequest]
    | TypedTraceEvent[Literal["model_response"], TraceModelResponse]
    | TypedTraceEvent[Literal["model_request_failed"], TraceFailure]
    | TypedTraceEvent[Literal["tool_call"], TraceToolCall]
    | TypedTraceEvent[Literal["validation"], TraceValidation]
    | TypedTraceEvent[Literal["retry_started"], TraceRetry]
    | TypedTraceEvent[Literal["decision_ready"], TraceReady]
    | TypedTraceEvent[Literal["decision_terminated"], TraceTermination]
    | TypedTraceEvent[Literal["execution_started"], TraceExecution]
    | TypedTraceEvent[Literal["execution_failed"], TraceFailure]
    | TypedTraceEvent[Literal["state_updated"], TraceStateUpdated],
    Field(discriminator="type"),
]


class TracePage(BaseModel):
    game_id: Identity
    lifecycle_id: Identity
    decision_id: Identity
    state_version: Version
    decision_status: DecisionStatus
    trace_state: Literal["available", "degraded"]
    earliest_seq: Annotated[int, Field(ge=1)] | None
    next_after_seq: Version
    has_more: bool
    events: list[TraceEvent]
