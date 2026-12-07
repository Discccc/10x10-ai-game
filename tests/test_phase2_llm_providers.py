import json

import httpx
import pytest

from agents.llm import providers
from agents.llm.tools.schemas import PlacePieceArgs


ACTION = {"piece_index": 0, "anchor_row": 2, "anchor_col": 3}
TOOL_NAME = "place_piece"
TEST_CREDENTIAL = "synthetic-http-fixture"


def provider(provider_id, model, handler, **options):
    config = providers.resolve_config(provider_id, model, TEST_CREDENTIAL, **options)
    return providers.create_provider(config, transport=httpx.MockTransport(handler))


def request():
    return providers.LLMRequest(
        system="game rules", prompt="empty board",
        tools=(providers.ToolDefinition(TOOL_NAME, "Propose a move", PlacePieceArgs.model_json_schema()),),
    )


@pytest.mark.parametrize("provider_id,model,effort", [
    ("deepseek", "deepseek-flash", "low"),
    ("openai", "gpt-5-mini", "medium"),
])
def test_p0_transport_contract(provider_id, model, effort):
    def respond(http_request):
        assert http_request.method == "POST"
        assert http_request.headers["authorization"] == f"Bearer {TEST_CREDENTIAL}"
        payload = json.loads(http_request.content)
        assert payload["model"] == model
        if provider_id == "deepseek":
            assert str(http_request.url) == "https://api.deepseek.com/chat/completions"
            assert payload["thinking"] == {"type": "enabled"}
            assert payload["reasoning_effort"] == "low"
            assert payload["messages"] == [
                {"role": "system", "content": "game rules"},
                {"role": "user", "content": "empty board"},
            ]
            assert payload["tools"][0]["function"]["parameters"]["required"] == list(ACTION)
            return httpx.Response(200, json={
                "choices": [{"finish_reason": "tool_calls", "message": {
                    "reasoning_content": "provider-only data",
                    "tool_calls": [{"id": "call_1", "function": {
                        "name": TOOL_NAME, "arguments": json.dumps(ACTION),
                    }}],
                }}],
                "usage": {"prompt_tokens": 12, "completion_tokens": 5, "total_tokens": 17},
            })
        assert str(http_request.url) == "https://api.openai.com/v1/responses"
        assert payload["instructions"] == "game rules" and payload["input"] == "empty board"
        assert payload["store"] is False and payload["reasoning"] == {"effort": "medium"}
        assert payload["tools"][0]["parameters"]["required"] == list(ACTION)
        return httpx.Response(200, json={
            "status": "completed",
            "output": [
                {"type": "reasoning", "encrypted_content": "provider-only data"},
                {"type": "function_call", "call_id": "call_1", "name": TOOL_NAME,
                 "arguments": json.dumps(ACTION)},
            ],
            "usage": {"input_tokens": 12, "output_tokens": 5, "total_tokens": 17},
        })

    instance = provider(provider_id, model, respond, reasoning_effort=effort)
    result = instance.generate(request(), providers.RequestControl.for_seconds(3))
    assert result.provider_id == provider_id and result.model_id == model
    assert result.finish_reason == "tool_calls"
    assert len(result.tool_calls) == 1 and result.tool_calls[0].call_id == "call_1"
    assert json.loads(result.tool_calls[0].arguments_json) == ACTION
    assert result.usage == providers.UsageMetadata(12, 5, 17)
    assert result.duration_ms >= 0
    assert "provider-only data" in json.dumps(result.native_context)
    assert "provider-only data" not in repr(result)
    assert TEST_CREDENTIAL not in repr(instance.config)


def test_provider_error_is_classified_without_body_or_retry():
    attempts = 0

    def respond(_):
        nonlocal attempts
        attempts += 1
        return httpx.Response(429, json={"message": TEST_CREDENTIAL})

    instance = provider("deepseek", "deepseek-flash", respond)
    with pytest.raises(providers.ProviderError) as error:
        instance.generate(request(), providers.RequestControl.for_seconds(3))
    assert error.value.code == "provider_rate_limited"
    assert TEST_CREDENTIAL not in str(error.value)
    assert attempts == 1


def test_unknown_model_accepts_default_but_never_guesses_reasoning():
    config = providers.resolve_config("openai", "unlisted-model", TEST_CREDENTIAL)
    assert config.capabilities.tool_calling is None
    assert config.capabilities.reasoning_options == ()
    with pytest.raises(providers.ProviderError) as error:
        providers.resolve_config("openai", "unlisted-model", TEST_CREDENTIAL, reasoning_effort="low")
    assert error.value.code == "unsupported_reasoning_effort"
