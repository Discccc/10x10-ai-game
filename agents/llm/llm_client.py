"""DeepSeek compatibility entry point for Phase I Python callers."""
import os
from time import perf_counter

from openai.types.chat import ChatCompletion
from pydantic import ValidationError

from .providers import (
    LLMRequest, LLMResponse, ProviderError, RequestControl, ToolCall, UsageMetadata,
    get_provider_spec, model_capabilities, resolve_config,
)
from .providers.protocols import ChatCompletionsProvider, _count


class LLMClient(ChatCompletionsProvider):
    """Use a process credential only for the known DeepSeek API endpoint."""

    def __init__(self, api_key=None, base_url=None, model="deepseek-flash", timeout=30):
        key = os.getenv("DEEPSEEK_API_KEY") if api_key is None else api_key
        endpoint = (os.getenv("BASE_URL") or None) if base_url is None else base_url
        effort = "off" if "off" in model_capabilities("deepseek", model).reasoning_options else None
        super().__init__(resolve_config("deepseek", model, key, base_url=endpoint,
                                        reasoning_effort=effort, timeout=timeout))
        self.model = model
        self.timeout = timeout

    def chat(self, messages, tools=None, tool_choice=None):
        """Legacy direct call. Decisions use the unified generate method."""
        body = {"model": self.config.model_id, "messages": messages, **self.reasoning_payload()}
        if tools is not None:
            body["tools"] = tools
        if tool_choice is not None:
            body["tool_choice"] = tool_choice
        raw = self._request("POST", "chat/completions", body, RequestControl.for_seconds(self.timeout))
        try:
            return ChatCompletion.model_validate(raw)
        except ValidationError:
            raise ProviderError("provider_invalid_response") from None


class LegacyChatAdapter:
    """Adapt existing Python callers and historical fixtures supplying .chat()."""

    def __init__(self, client):
        self._client = client

    _TRACE_MODELS = frozenset(
        ("deepseek-chat", "deepseek-reasoner", "deepseek-v4-flash",
         *(model.model_id for model in get_provider_spec("deepseek").models))
    )

    @classmethod
    def _public_model(cls, value):
        return value if type(value) is str and value in cls._TRACE_MODELS else None

    @property
    def model_id(self):
        return self._public_model(getattr(self._client, "model", None))

    def generate(self, request: LLMRequest, control: RequestControl) -> LLMResponse:
        started = perf_counter()
        control.remaining()
        raw = self._client.chat(
            messages=[{"role": "system", "content": request.system}, {"role": "user", "content": request.prompt}],
            tools=[{"type": "function", "function": {
                "name": tool.name, "description": tool.description, "parameters": tool.parameters,
            }} for tool in request.tools],
            tool_choice="auto",
        )
        duration = (perf_counter() - started) * 1000
        choices = getattr(raw, "choices", None)
        choice = choices[0] if choices else None
        raw_calls = getattr(getattr(choice, "message", None), "tool_calls", None)
        calls = tuple(ToolCall(getattr(call.function, "name", None),
                               getattr(call.function, "arguments", None)) for call in (raw_calls or ()))
        usage = getattr(raw, "usage", None)
        counts = None if usage is None else UsageMetadata(
            _count(getattr(usage, "prompt_tokens", None)), _count(getattr(usage, "completion_tokens", None)),
            _count(getattr(usage, "total_tokens", None)),
        )
        finish = getattr(choice, "finish_reason", None)
        if finish not in ("tool_calls", "stop", "length", "content_filter"):
            finish = None
        model = self._public_model(getattr(raw, "model", None))
        return LLMResponse(None, model, finish, calls, counts, duration, {})
