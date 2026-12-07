"""Data shared by model protocols and the game decision layer."""
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, field
from time import monotonic
from typing import Any, Literal

from pydantic import SecretStr


ERROR_MESSAGES = {
    "invalid_provider_config": "模型连接配置无效",
    "billable_probe_confirmation_required": "请确认允许本次工具能力验证产生模型调用费用",
    "provider_probe_busy": "模型验证资源暂满",
    "llm_config_not_applicable": "仅 LLM 对局可以指定模型厂商配置",
    "unknown_provider": "未知的模型厂商",
    "invalid_base_url": "API 地址必须为有效的 HTTPS 基础地址",
    "custom_endpoint_confirmation_required": "请确认将本次提供的密钥发送到自定义 API 地址",
    "credential_endpoint_mismatch": "该 API 地址属于其他厂商",
    "endpoint_not_public": "自定义 API 地址必须解析到公网地址",
    "unsupported_reasoning_effort": "该模型和端点没有已核实的此推理选项",
    "provider_auth_failed": "厂商未接受该 API Key",
    "provider_permission_denied": "当前凭据无权执行该操作",
    "provider_model_not_found": "厂商没有找到指定的模型或接入点",
    "provider_request_rejected": "厂商拒绝请求参数",
    "provider_quota_exceeded": "厂商报告额度不足",
    "provider_rate_limited": "厂商限制请求频率",
    "provider_unavailable": "厂商服务暂不可用",
    "provider_timeout": "厂商请求超时",
    "provider_connection_failed": "无法建立到厂商的连接",
    "provider_invalid_response": "厂商返回了无法解析的模型响应",
    "provider_redirect_blocked": "厂商端点返回重定向",
    "provider_probe_unsupported": "此端点未提供可用的模型目录验证接口",
    "provider_tools_unverified": "模型未返回通过验证的探测工具调用",
    "provider_refused": "厂商拦截了模型响应",
    "provider_incomplete_response": "模型生成提前结束",
    "provider_aborted": "厂商中断了本次模型生成",
    "decision_timeout": "决策总时限已到",
    "cancelled": "决策已取消",
}


class ProviderError(RuntimeError):
    def __init__(self, code: str):
        self.code = code if code in ERROR_MESSAGES else "provider_invalid_response"
        super().__init__(ERROR_MESSAGES[self.code])


@dataclass(frozen=True)
class ModelCapabilities:
    tool_calling: bool | None = None
    reasoning_options: tuple[str, ...] = ()


@dataclass(frozen=True)
class ProviderConfig:
    provider_id: str
    model_id: str
    base_url: str = field(repr=False)
    api_key: SecretStr = field(repr=False)
    endpoint_kind: Literal["official", "custom"]
    capabilities: ModelCapabilities
    reasoning_effort: str | None
    timeout: float = 30.0


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    name: str
    arguments_json: str | None = field(repr=False)
    call_id: str | None = field(default=None, repr=False)


@dataclass(frozen=True)
class UsageMetadata:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    reasoning_tokens: int | None = None


@dataclass(frozen=True)
class LLMRequest:
    system: str
    prompt: str
    tools: tuple[ToolDefinition, ...]
    # Ceiling shared by text and reasoning tokens. Callers derive it from
    # agents.llm.budget; the default only serves direct/legacy callers.
    max_output_tokens: int = 4096


@dataclass(frozen=True)
class LLMResponse:
    provider_id: str | None
    model_id: str | None
    finish_reason: Literal["tool_calls", "stop", "length", "content_filter"] | None
    tool_calls: tuple[ToolCall, ...]
    usage: UsageMetadata | None
    duration_ms: float
    native_context: dict[str, Any] = field(repr=False, compare=False)


@dataclass(frozen=True)
class RequestControl:
    deadline: float
    cancelled: Callable[[], bool] | None = field(default=None, repr=False)
    clock: Callable[[], float] = field(default=monotonic, repr=False)

    @classmethod
    def for_seconds(cls, seconds: float) -> "RequestControl":
        return cls(monotonic() + seconds)

    def remaining(self) -> float:
        if self.cancelled is not None and self.cancelled():
            raise ProviderError("cancelled")
        remaining = self.deadline - self.clock()
        if remaining <= 0:
            raise ProviderError("decision_timeout")
        return remaining


class BaseLLMProvider(ABC):
    config: ProviderConfig

    def reasoning_payload(self) -> dict[str, Any] | None:
        """Return the reasoning parameters actually sent, for sanitized tracing."""
        return None

    @abstractmethod
    def generate(self, request: LLMRequest, control: RequestControl) -> LLMResponse:
        """Propose tool calls. One invocation permits at most one HTTP request."""

    @abstractmethod
    def verify_connection(self, control: RequestControl) -> None:
        """Validate credentials against a read-only endpoint."""
