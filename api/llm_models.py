"""Catalog, session input and explicit connection/tool probes."""
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from agents.llm.budget import output_budget, request_timeout
from agents.llm.llm_agent import ToolDecisionError, decode_tool_arguments, place_piece_definition, select_place_piece_call
from agents.llm.providers import (
    LLMRequest, ModelCapabilities, ProviderConfig, ProviderError, RequestControl, PROVIDERS,
    resolve_config, validate_selection,
)
from agents.llm.tools.schemas import PlacePieceArgs


router = APIRouter(prefix="/api/models/llm", tags=["LLM models"])


class LLMBinding(BaseModel):
    provider_id: str
    model_id: str
    endpoint_kind: Literal["official", "custom"]
    reasoning_effort: str | None

    @classmethod
    def from_config(cls, config: ProviderConfig) -> "LLMBinding":
        return cls(provider_id=config.provider_id, model_id=config.model_id,
                   endpoint_kind=config.endpoint_kind, reasoning_effort=config.reasoning_effort)


class LLMSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)

    provider_id: Annotated[str, Field(min_length=1, max_length=32)]
    model_id: Annotated[str, Field(min_length=1, max_length=192)]
    base_url: Annotated[str, Field(max_length=512)] | None = Field(default=None, repr=False)
    allow_custom_endpoint: bool = False
    reasoning_effort: Annotated[str, Field(min_length=1, max_length=32)] | None = None

    def selection_options(self) -> dict:
        return dict(base_url=self.base_url, allow_custom_endpoint=self.allow_custom_endpoint,
                    reasoning_effort=self.reasoning_effort)

    def resolve(self, api_key: SecretStr, *, timeout: float = 30.0) -> ProviderConfig:
        return resolve_config(self.provider_id, self.model_id, api_key,
                              timeout=timeout, **self.selection_options())


SecretInput = Annotated[SecretStr, Field(min_length=1, max_length=4096, json_schema_extra={"writeOnly": True})]


class LLMSessionConfig(LLMSelection):
    api_key: SecretInput = Field(repr=False)


class LLMValidationRequest(LLMSelection):
    api_key: SecretInput | None = Field(default=None, repr=False)
    check: Literal["static", "connection", "tools"] = "static"
    allow_billable: bool = False


class LLMModelItem(BaseModel):
    model_id: str
    capabilities: ModelCapabilities


class LLMProviderItem(BaseModel):
    provider_id: str
    display_name: str
    protocol: str
    default_base_url: str | None
    models: list[LLMModelItem]


class LLMCatalog(BaseModel):
    providers: list[LLMProviderItem]


class LLMValidationResult(LLMBinding):
    capabilities: ModelCapabilities
    connection: Literal["not_checked", "verified"] = "not_checked"
    tools: Literal["not_checked", "verified"] = "not_checked"
    reasoning_check: Literal["not_checked", "accepted"] = "not_checked"


@router.get("", response_model=LLMCatalog)
def list_llm_providers():
    return LLMCatalog(providers=[
        LLMProviderItem(
            provider_id=spec.provider_id, display_name=spec.display_name, protocol=spec.protocol,
            default_base_url=spec.default_base_url,
            models=[LLMModelItem(model_id=model.model_id, capabilities=model.capabilities) for model in spec.models],
        )
        for spec in PROVIDERS.values()
    ])


@router.post(
    "/validate", response_model=LLMValidationResult,
    responses={
        status: {"content": {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorResponse"}}}}
        for status in (401, 402, 403, 429, 502, 504)
    },
)
def validate_llm_provider(body: LLMValidationRequest, request: Request):
    _, endpoint_kind, capabilities = validate_selection(body.provider_id, body.model_id, **body.selection_options())
    result = LLMValidationResult(provider_id=body.provider_id, model_id=body.model_id,
                                 endpoint_kind=endpoint_kind, reasoning_effort=body.reasoning_effort,
                                 capabilities=capabilities)
    if body.check == "static":
        if body.api_key is not None:
            body.resolve(body.api_key)
        return result
    if body.api_key is None:
        raise ProviderError("invalid_provider_config")
    if body.check == "tools" and not body.allow_billable:
        raise ProviderError("billable_probe_confirmation_required")
    budget = output_budget(body.provider_id, body.model_id, body.reasoning_effort)
    config = body.resolve(body.api_key,
                          timeout=15 if body.check == "connection" else request_timeout(budget))
    slots = request.app.state.llm_probe_slots
    if not slots.acquire(blocking=False):
        raise ProviderError("provider_probe_busy")
    try:
        provider = request.app.state.llm_provider_factory(config)
        control = RequestControl.for_seconds(config.timeout)
        if body.check == "connection":
            provider.verify_connection(control)
            result.connection = "verified"
            return result
        probe = LLMRequest(
            system="This is a tool calling capability test. Follow the test instruction exactly.",
            prompt="Call place_piece once with piece_index=0, anchor_row=2 and anchor_col=3.",
            tools=(place_piece_definition(),),
            max_output_tokens=budget,
        )
        response = provider.generate(probe, control)
        try:
            call = select_place_piece_call(response, budget=budget)
            args = PlacePieceArgs.model_validate(decode_tool_arguments(call.arguments_json))
        except (ToolDecisionError, ValidationError, ValueError, RecursionError):
            raise ProviderError("provider_tools_unverified") from None
        if args != PlacePieceArgs(piece_index=0, anchor_row=2, anchor_col=3):
            raise ProviderError("provider_tools_unverified")
        result.connection = result.tools = "verified"
        if config.reasoning_effort is not None:
            result.reasoning_check = "accepted"
        return result
    finally:
        slots.release()
