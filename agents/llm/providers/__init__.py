"""Provider factory and protocol-independent LLM contracts."""
from .contracts import (
    BaseLLMProvider, LLMRequest, LLMResponse, ModelCapabilities, ProviderConfig,
    ProviderError, RequestControl, ToolCall, ToolDefinition, UsageMetadata,
)
from .registry import (
    PROVIDERS, create_provider, get_provider_spec, model_capabilities, resolve_config, resolve_endpoint,
    validate_selection,
)

__all__ = [
    "BaseLLMProvider", "LLMRequest", "LLMResponse", "ModelCapabilities", "ProviderConfig",
    "ProviderError", "RequestControl", "ToolCall", "ToolDefinition", "UsageMetadata", "PROVIDERS",
    "create_provider", "get_provider_spec", "model_capabilities", "resolve_config", "resolve_endpoint",
    "validate_selection",
]
