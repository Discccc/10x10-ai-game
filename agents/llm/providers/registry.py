"""Supported provider endpoints and documented model capabilities."""
from dataclasses import dataclass
from math import isfinite
import re
from types import MappingProxyType
from typing import Literal
from urllib.parse import urlsplit

import httpx
from pydantic import SecretStr

from .contracts import BaseLLMProvider, ModelCapabilities, ProviderConfig, ProviderError
from .protocols import (
    AnthropicMessagesProvider, ChatCompletionsProvider, GeminiProvider, OpenAIResponsesProvider,
)


@dataclass(frozen=True)
class ModelSpec:
    model_id: str
    capabilities: ModelCapabilities


@dataclass(frozen=True)
class ProviderSpec:
    provider_id: str
    display_name: str
    protocol: str
    default_base_url: str | None
    models: tuple[ModelSpec, ...]
    adapter: type[BaseLLMProvider]


def _model(model_id: str, *options: str) -> ModelSpec:
    return ModelSpec(model_id, ModelCapabilities(True, options))


PROVIDERS = MappingProxyType({spec.provider_id: spec for spec in (
    ProviderSpec("deepseek", "DeepSeek", "chat_completions", "https://api.deepseek.com",
                 (_model("deepseek-flash", "off", "low", "high", "max"),
                  _model("deepseek-v4-pro", "off", "low", "high", "max")), ChatCompletionsProvider),
    ProviderSpec("openai", "OpenAI", "responses", "https://api.openai.com/v1",
                 (_model("gpt-5-mini", "minimal", "low", "medium", "high"),
                  _model("gpt-4.1-mini")), OpenAIResponsesProvider),
    ProviderSpec("anthropic", "Anthropic", "messages", "https://api.anthropic.com/v1",
                 (_model("claude-sonnet-4-6", "low", "medium", "high", "max"),), AnthropicMessagesProvider),
    ProviderSpec("google", "Google Gemini", "generate_content",
                 "https://generativelanguage.googleapis.com/v1beta",
                 (_model("gemini-3.6-flash", "minimal", "low", "medium", "high"),), GeminiProvider),
    ProviderSpec("qwen", "Qwen（阿里云百炼）", "chat_completions",
                 "https://dashscope.aliyuncs.com/compatible-mode/v1",
                 (_model("qwen3.6-plus", "off", "on"),), ChatCompletionsProvider),
    ProviderSpec("kimi", "Kimi", "chat_completions", "https://api.moonshot.cn/v1",
                 (_model("kimi-k2.5", "off", "on"),), ChatCompletionsProvider),
    ProviderSpec("glm", "GLM（智谱）", "chat_completions", "https://open.bigmodel.cn/api/paas/v4",
                 (_model("glm-5.2", "off", "on"),), ChatCompletionsProvider),
    ProviderSpec("doubao", "豆包（火山方舟）", "chat_completions",
                 "https://ark.cn-beijing.volces.com/api/v3",
                 (_model("doubao-seed-2-1-pro-260915", "off", "low", "medium", "high"),),
                 ChatCompletionsProvider),
    ProviderSpec("custom", "自定义 OpenAI Compatible", "chat_completions",
                 None, (), ChatCompletionsProvider),
)})
_MODEL_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}", re.ASCII)
_SAFE_HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}", re.ASCII)
_SAFE_PATH = re.compile(r"(?:/[A-Za-z0-9_.~-]+)*/?", re.ASCII)


# Keep documented regional API roots within their vendor credential boundary.
_OFFICIAL_ALIASES = {
    "deepseek": {"https://api.deepseek.com/v1"},
    "kimi": {"https://api.moonshot.ai/v1"},
    "qwen": {
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        "https://dashscope-us.aliyuncs.com/compatible-mode/v1",
    },
}
_QWEN_WORKSPACE_URL = re.compile(
    r"https://[a-z0-9-]+\.(?:cn-beijing|cn-hongkong|ap-southeast-1|us-east-1)"
    r"\.maas\.aliyuncs\.com/compatible-mode/v1"
)
_OFFICIAL_HOSTS = {
    "kimi": {"api.moonshot.ai", "api.kimi.com"},
    "qwen": {"dashscope-intl.aliyuncs.com", "dashscope-us.aliyuncs.com"},
    "glm": {"api.z.ai"},
}


def get_provider_spec(provider_id: str) -> ProviderSpec:
    try:
        return PROVIDERS[provider_id]
    except (KeyError, TypeError):
        raise ProviderError("unknown_provider") from None


def _base_url(base_url: str) -> str:
    if type(base_url) is not str or not 1 <= len(base_url) <= 512:
        raise ProviderError("invalid_base_url")
    if any(not 33 <= ord(character) <= 126 for character in base_url):
        raise ProviderError("invalid_base_url")
    try:
        url = urlsplit(base_url)
        host = url.hostname
        if url.scheme != "https" or host is None or not _SAFE_HOST.fullmatch(host):
            raise ValueError
        if (url.username is not None or url.password is not None or url.port not in (None, 443)
                or url.netloc.lower() not in (host, f"{host}:443")
                or any(c in base_url for c in "?#%\\")
                or not _SAFE_PATH.fullmatch(url.path)
                or any(segment in (".", "..") for segment in url.path.split("/"))):
            raise ValueError
        return f"https://{host}{url.path.rstrip('/')}"
    except ValueError:
        raise ProviderError("invalid_base_url") from None


def resolve_endpoint(provider_id: str, base_url: str | None,
                     allow_custom_endpoint: bool) -> tuple[str, Literal["official", "custom"]]:
    spec = get_provider_spec(provider_id)
    if base_url is None:
        if spec.default_base_url is None:
            raise ProviderError("invalid_base_url")
        return spec.default_base_url, "official"
    normalized = _base_url(base_url)
    if (normalized == spec.default_base_url or normalized in _OFFICIAL_ALIASES.get(provider_id, ())
            or (provider_id == "qwen" and _QWEN_WORKSPACE_URL.fullmatch(normalized))):
        return normalized, "official"
    host = urlsplit(normalized).hostname
    for item in PROVIDERS.values():
        if item.provider_id == provider_id or item.default_base_url is None:
            continue
        if host == urlsplit(item.default_base_url).hostname or host in _OFFICIAL_HOSTS.get(item.provider_id, ()):
            raise ProviderError("credential_endpoint_mismatch")
    if provider_id != "qwen" and host.endswith(".maas.aliyuncs.com"):
        raise ProviderError("credential_endpoint_mismatch")
    if allow_custom_endpoint is not True:
        raise ProviderError("custom_endpoint_confirmation_required")
    return normalized, "custom"


def model_capabilities(provider_id: str, model_id: str, *, official: bool = True) -> ModelCapabilities:
    spec = get_provider_spec(provider_id)
    if type(model_id) is not str or not _MODEL_ID.fullmatch(model_id):
        raise ProviderError("invalid_provider_config")
    if official:
        for model in spec.models:
            if model.model_id == model_id:
                return model.capabilities
    return ModelCapabilities()


def validate_selection(
    provider_id: str, model_id: str, *, base_url: str | None = None,
    allow_custom_endpoint: bool = False, reasoning_effort: str | None = None,
) -> tuple[str, Literal["official", "custom"], ModelCapabilities]:
    endpoint, kind = resolve_endpoint(provider_id, base_url, allow_custom_endpoint)
    capabilities = model_capabilities(provider_id, model_id, official=kind == "official")
    if reasoning_effort is not None and reasoning_effort not in capabilities.reasoning_options:
        raise ProviderError("unsupported_reasoning_effort")
    return endpoint, kind, capabilities


def resolve_config(
    provider_id: str, model_id: str, api_key: str | SecretStr | None, *,
    base_url: str | None = None, allow_custom_endpoint: bool = False,
    reasoning_effort: str | None = None, timeout: float = 30.0,
) -> ProviderConfig:
    endpoint, kind, capabilities = validate_selection(
        provider_id, model_id, base_url=base_url, allow_custom_endpoint=allow_custom_endpoint,
        reasoning_effort=reasoning_effort,
    )
    key = api_key.get_secret_value() if isinstance(api_key, SecretStr) else api_key
    if (type(key) is not str or not 1 <= len(key) <= 4096
            or any(not 33 <= ord(character) <= 126 for character in key)
            or key in model_id or (kind == "custom" and key in endpoint)
            or type(timeout) not in (float, int) or not isfinite(timeout) or not 0 < timeout <= 100):
        raise ProviderError("invalid_provider_config")
    return ProviderConfig(provider_id, model_id, endpoint, SecretStr(key), kind,
                          capabilities, reasoning_effort, float(timeout))


def create_provider(config: ProviderConfig, *,
                    transport: httpx.BaseTransport | None = None) -> BaseLLMProvider:
    validated = resolve_config(
        config.provider_id, config.model_id, config.api_key, base_url=config.base_url,
        allow_custom_endpoint=config.endpoint_kind == "custom", reasoning_effort=config.reasoning_effort,
        timeout=config.timeout,
    )
    return get_provider_spec(validated.provider_id).adapter(validated, transport=transport)
