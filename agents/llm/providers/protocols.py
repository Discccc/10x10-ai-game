"""Chat Completions and native protocol request/response codecs."""
import json
from time import perf_counter
from urllib.parse import quote
from typing import Any

import httpx

from .contracts import (
    BaseLLMProvider, LLMRequest, LLMResponse, ProviderConfig, ProviderError,
    RequestControl, ToolCall, ToolDefinition, UsageMetadata,
)
from .transport import request_json
from ..tool_policy import tool_call_policy


def _definition(tool: ToolDefinition) -> dict:
    return {"name": tool.name, "description": tool.description, "parameters": tool.parameters}


def _count(value: Any) -> int | None:
    return value if type(value) is int and 0 <= value < 2**53 else None


def _usage(raw: Any, input_name: str, output_name: str, total_name: str,
           reasoning: Any = None, *, sum_if_missing: bool = False) -> UsageMetadata | None:
    if not isinstance(raw, dict):
        return None
    input_tokens = _count(raw.get(input_name))
    output_tokens = _count(raw.get(output_name))
    total_tokens = _count(raw.get(total_name))
    if sum_if_missing and input_tokens is not None and output_tokens is not None:
        total_tokens = _count(input_tokens + output_tokens)
    return UsageMetadata(input_tokens, output_tokens, total_tokens, _count(reasoning))


def _json_call(raw: dict, *, id_field: str = "id") -> ToolCall:
    arguments = raw.get("arguments")
    return ToolCall(raw["name"], arguments if type(arguments) is str else None, raw.get(id_field))


class HTTPProvider(BaseLLMProvider):
    def __init__(self, config: ProviderConfig, *, transport: httpx.BaseTransport | None = None):
        self.config = config
        self._transport = transport

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.config.api_key.get_secret_value()}"}

    def verify_connection(self, control: RequestControl) -> None:
        response = self._request("GET", "models", None, control)
        if not isinstance(response.get("data"), list):
            raise ProviderError("provider_probe_unsupported")

    def _request(self, method: str, path: str, body: dict | None, control: RequestControl) -> dict:
        return request_json(self.config, method, path, self._headers(), body, control, self._transport)

    def generate(self, request: LLMRequest, control: RequestControl) -> LLMResponse:
        started = perf_counter()
        path, body = self._encode(request)
        raw = self._request("POST", path, body, control)
        try:
            finish, calls, usage = self._decode(raw)
            if any(type(call.name) is not str or not call.name or
                   (call.call_id is not None and type(call.call_id) is not str) for call in calls):
                raise ValueError("invalid tool identity")
        except (KeyError, TypeError, ValueError, IndexError, AttributeError, RecursionError):
            raise ProviderError("provider_invalid_response") from None
        control.remaining()
        return LLMResponse(self.config.provider_id, self.config.model_id, finish, calls, usage,
                           (perf_counter() - started) * 1000, raw)


class ChatCompletionsProvider(HTTPProvider):
    def reasoning_payload(self) -> dict:
        effort = self.config.reasoning_effort
        if effort is None:
            return {}
        if self.config.provider_id == "deepseek" and effort != "off":
            return {"thinking": {"type": "enabled"}, "reasoning_effort": effort}
        if self.config.provider_id == "qwen":
            return {"enable_thinking": effort == "on"}
        if self.config.provider_id == "doubao" and effort not in {"on", "off"}:
            return {"thinking": {"type": "enabled"}, "reasoning_effort": effort}
        return {"thinking": {"type": "disabled" if effort == "off" else "enabled"}}

    def _encode(self, request: LLMRequest) -> tuple[str, dict]:
        output_limit = "max_completion_tokens" if self.config.provider_id == "doubao" else "max_tokens"
        policy = tool_call_policy(self.config.provider_id, self.config.reasoning_effort)
        body = {
            "model": self.config.model_id,
            "messages": [
                {"role": "system", "content": request.system},
                {"role": "user", "content": request.prompt},
            ],
            "tools": [{"type": "function", "function": _definition(tool)} for tool in request.tools],
            "tool_choice": policy.choice,
            output_limit: request.max_output_tokens,
            **self.reasoning_payload(),
        }
        # Only vendors that document the switch receive it; a guessed field is
        # rejected by strict gateways and would turn a retryable model mistake
        # into a hard request failure.
        if policy.disable_parallel:
            body["parallel_tool_calls"] = False
        return "chat/completions", body

    def _decode(self, raw: dict):
        choices = raw["choices"]
        if len(choices) != 1:
            raise ValueError("expected one choice")
        choice = choices[0]
        calls = tuple(_json_call({**call["function"], "id": call["id"]})
                      for call in (choice["message"].get("tool_calls") or ()))
        reason = choice.get("finish_reason")
        if reason == "insufficient_system_resource":
            raise ProviderError("provider_unavailable")
        if reason == "aborted":
            # Generation was interrupted by the vendor; no tool call can be trusted.
            raise ProviderError("provider_aborted")
        if reason in ("length", "content_filter"):
            finish = reason
        elif reason in ("stop", "tool_calls", "function_call"):
            finish = "tool_calls" if calls else "stop"
        else:
            raise ValueError("unknown finish reason")
        counts = raw.get("usage")
        details = counts.get("completion_tokens_details") if isinstance(counts, dict) else None
        usage = _usage(counts, "prompt_tokens", "completion_tokens", "total_tokens",
                       details.get("reasoning_tokens") if isinstance(details, dict) else None)
        return finish, calls, usage


class OpenAIResponsesProvider(HTTPProvider):
    def reasoning_payload(self) -> dict:
        effort = self.config.reasoning_effort
        return {} if effort is None else {"reasoning": {"effort": effort}}

    def _encode(self, request: LLMRequest) -> tuple[str, dict]:
        policy = tool_call_policy(self.config.provider_id, self.config.reasoning_effort)
        body = {
            "model": self.config.model_id, "instructions": request.system, "input": request.prompt,
            "tools": [{"type": "function", **_definition(tool), "strict": True} for tool in request.tools],
            "parallel_tool_calls": not policy.disable_parallel, "tool_choice": policy.choice,
            "store": False, "max_output_tokens": request.max_output_tokens,
        }
        body.update(self.reasoning_payload())
        return "responses", body

    def _decode(self, raw: dict):
        status = raw["status"]
        if status == "failed":
            code = (raw.get("error") or {}).get("code")
            raise ProviderError({
                "server_error": "provider_unavailable", "rate_limit_exceeded": "provider_rate_limited",
                "invalid_prompt": "provider_request_rejected",
            }.get(code, "provider_invalid_response"))
        items = raw["output"]
        calls = tuple(_json_call(item, id_field="call_id") for item in items
                      if item["type"] == "function_call")
        refused = any(part.get("type") == "refusal" for item in items if item["type"] == "message"
                      for part in item["content"])
        if status == "incomplete":
            reason = (raw.get("incomplete_details") or {}).get("reason")
            finish = "content_filter" if reason == "content_filter" else "length"
        elif status == "completed":
            finish = "content_filter" if refused else "tool_calls" if calls else "stop"
        else:
            raise ValueError("unexpected response status")
        counts = raw.get("usage")
        details = counts.get("output_tokens_details") if isinstance(counts, dict) else None
        usage = _usage(counts, "input_tokens", "output_tokens", "total_tokens",
                       details.get("reasoning_tokens") if isinstance(details, dict) else None)
        return finish, calls, usage


def _object_call(raw: dict, arguments_field: str) -> ToolCall:
    arguments = raw.get(arguments_field)
    return ToolCall(raw["name"], json.dumps(arguments, ensure_ascii=False), raw.get("id"))


class AnthropicMessagesProvider(HTTPProvider):
    def _headers(self) -> dict[str, str]:
        return {"x-api-key": self.config.api_key.get_secret_value(), "anthropic-version": "2023-06-01"}

    def reasoning_payload(self) -> dict:
        effort = self.config.reasoning_effort
        if effort is None:
            return {}
        return {"thinking": {"type": "adaptive"}, "output_config": {"effort": effort}}

    def _encode(self, request: LLMRequest) -> tuple[str, dict]:
        policy = tool_call_policy(self.config.provider_id, self.config.reasoning_effort)
        # Forced tool_choice ("any"/"tool") is rejected when extended thinking
        # is enabled, so the policy keeps "auto" and only adds the documented
        # parallel-call switch, which stays legal with thinking.
        choice = {"type": policy.choice}
        if policy.disable_parallel:
            choice["disable_parallel_tool_use"] = True
        body = {
            "model": self.config.model_id, "system": request.system, "max_tokens": request.max_output_tokens,
            "messages": [{"role": "user", "content": request.prompt}],
            "tools": [{"name": tool.name, "description": tool.description, "input_schema": tool.parameters}
                      for tool in request.tools],
            "tool_choice": choice,
        }
        body.update(self.reasoning_payload())
        return "messages", body

    def _decode(self, raw: dict):
        calls = tuple(_object_call(block, "input") for block in raw["content"] if block["type"] == "tool_use")
        reason = raw["stop_reason"]
        if reason == "max_tokens":
            finish = "length"
        elif reason == "refusal":
            finish = "content_filter"
        elif reason in ("tool_use", "end_turn", "stop_sequence"):
            finish = "tool_calls" if reason == "tool_use" and calls else "stop"
        else:
            raise ValueError("unknown stop reason")
        usage = _usage(raw.get("usage"), "input_tokens", "output_tokens", "total_tokens", sum_if_missing=True)
        return finish, calls, usage


class GeminiProvider(HTTPProvider):
    def _headers(self) -> dict[str, str]:
        return {"x-goog-api-key": self.config.api_key.get_secret_value()}

    def verify_connection(self, control: RequestControl) -> None:
        response = self._request("GET", "models", None, control)
        if not isinstance(response.get("models"), list):
            raise ProviderError("provider_probe_unsupported")

    def reasoning_payload(self) -> dict:
        effort = self.config.reasoning_effort
        return {} if effort is None else {"thinkingConfig": {"thinkingLevel": effort.upper()}}

    def _encode(self, request: LLMRequest) -> tuple[str, dict]:
        model = quote(self.config.model_id.removeprefix("models/"), safe="")
        generation = {"maxOutputTokens": request.max_output_tokens}
        generation.update(self.reasoning_payload())
        return f"models/{model}:generateContent", {
            "systemInstruction": {"parts": [{"text": request.system}]},
            "contents": [{"role": "user", "parts": [{"text": request.prompt}]}],
            "tools": [{"functionDeclarations": [
                {"name": tool.name, "description": tool.description, "parametersJsonSchema": tool.parameters}
                for tool in request.tools
            ]}],
            "toolConfig": {"functionCallingConfig": {"mode": "AUTO"}},
            "generationConfig": generation,
        }

    def _decode(self, raw: dict):
        counts = raw.get("usageMetadata")
        usage = _usage(counts, "promptTokenCount", "candidatesTokenCount", "totalTokenCount",
                       counts.get("thoughtsTokenCount") if isinstance(counts, dict) else None)
        candidates = raw.get("candidates")
        if not candidates and (raw.get("promptFeedback") or {}).get("blockReason"):
            return "content_filter", (), usage
        candidate, = candidates
        parts = (candidate.get("content") or {}).get("parts", [])
        calls = tuple(_object_call(part["functionCall"], "args") for part in parts if "functionCall" in part)
        reason = candidate["finishReason"]
        if reason == "MAX_TOKENS":
            finish = "length"
        elif reason in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII",
                        "IMAGE_SAFETY", "MODEL_ARMOR"):
            finish = "content_filter"
        elif reason == "STOP":
            finish = "tool_calls" if calls else "stop"
        elif reason in ("MALFORMED_FUNCTION_CALL", "UNEXPECTED_TOOL_CALL", "TOO_MANY_TOOL_CALLS"):
            finish = "stop"
        else:
            raise ValueError("unknown finish reason")
        return finish, calls, usage
