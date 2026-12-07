import json
import socket
from dataclasses import replace

import httpx
import pytest

from agents.llm import providers
from test_phase2_llm_providers import ACTION, TEST_CREDENTIAL, TOOL_NAME, provider, request


@pytest.mark.parametrize(("provider_id", "model", "effort", "path", "key_header"), [
    ("anthropic", "claude-sonnet-4-6", "medium", "/v1/messages", "x-api-key"),
    ("google", "gemini-3.6-flash", "low", "/v1beta/models/gemini-3.6-flash:generateContent", "x-goog-api-key"),
    ("qwen", "qwen3.6-plus", "off", "/compatible-mode/v1/chat/completions", "authorization"),
    ("kimi", "kimi-k2.5", "on", "/v1/chat/completions", "authorization"),
    ("glm", "glm-5.2", "off", "/api/paas/v4/chat/completions", "authorization"),
    ("doubao", "doubao-seed-2-1-pro-260915", "off", "/api/v3/chat/completions", "authorization"),
    ("custom", "org/model", None, "/v1/chat/completions", "authorization"),
])
def test_additional_provider_protocols(monkeypatch, provider_id, model, effort, path, key_header):
    def respond(outgoing):
        assert outgoing.url.path == path
        assert outgoing.headers[key_header].removeprefix("Bearer ") == TEST_CREDENTIAL
        payload = json.loads(outgoing.content)
        if provider_id == "anthropic":
            assert outgoing.headers["anthropic-version"] == "2023-06-01"
            assert payload["system"] == "game rules"
            assert payload["messages"] == [{"role": "user", "content": "empty board"}]
            assert payload["thinking"] == {"type": "adaptive"}
            assert payload["output_config"] == {"effort": "medium"}
            assert payload["tools"][0]["input_schema"]["required"] == list(ACTION)
            return httpx.Response(200, json={
                "stop_reason": "tool_use",
                "content": [{"type": "thinking", "signature": "native-context"},
                            {"type": "tool_use", "name": TOOL_NAME, "id": "toolu_1", "input": ACTION}],
                "usage": {"input_tokens": 11, "output_tokens": 6},
            })
        if provider_id == "google":
            assert "key=" not in str(outgoing.url)
            assert payload["systemInstruction"]["parts"] == [{"text": "game rules"}]
            assert payload["contents"][0]["parts"] == [{"text": "empty board"}]
            assert payload["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "LOW"}
            assert payload["tools"][0]["functionDeclarations"][0]["parametersJsonSchema"]["required"] == list(ACTION)
            return httpx.Response(200, json={
                "candidates": [{"finishReason": "STOP", "content": {"parts": [
                    {"functionCall": {"name": TOOL_NAME, "args": ACTION}, "thoughtSignature": "native-context"},
                ]}}],
                "usageMetadata": {"promptTokenCount": 11, "candidatesTokenCount": 4,
                                  "thoughtsTokenCount": 2, "totalTokenCount": 17},
            })
        assert payload["model"] == model
        assert payload["tools"][0]["function"]["name"] == TOOL_NAME
        if provider_id == "qwen":
            assert payload["enable_thinking"] is False and "thinking" not in payload
        elif provider_id == "custom":
            assert "thinking" not in payload and "enable_thinking" not in payload
            assert outgoing.url.host == "93.184.216.34"
            assert outgoing.headers["host"] == "gateway.example"
            assert outgoing.extensions["sni_hostname"] == "gateway.example"
        else:
            assert payload["thinking"] == {"type": "enabled" if effort == "on" else "disabled"}
        return httpx.Response(200, json={
            "choices": [{"finish_reason": "tool_calls", "message": {"tool_calls": [
                {"id": "call_1", "function": {"name": TOOL_NAME, "arguments": json.dumps(ACTION)}},
            ]}}],
        })

    options = {}
    if provider_id == "custom":
        def resolve(host, port, *, type):
            assert (host, port, type) == ("gateway.example", 443, socket.SOCK_STREAM)
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]

        monkeypatch.setattr(socket, "getaddrinfo", resolve)
        options = {"base_url": "https://gateway.example/v1", "allow_custom_endpoint": True}
    instance = provider(provider_id, model, respond, reasoning_effort=effort, **options)
    result = instance.generate(request(), providers.RequestControl.for_seconds(3))
    assert result.provider_id == provider_id and result.finish_reason == "tool_calls"
    assert json.loads(result.tool_calls[0].arguments_json) == ACTION
    if provider_id in {"anthropic", "google"}:
        assert result.usage.total_tokens == 17
        assert "native-context" in json.dumps(result.native_context)


@pytest.mark.parametrize(("base_url", "confirmed", "code"), [
    ("https://gateway.example/v1", False, "custom_endpoint_confirmation_required"),
    ("https://api.openai.com/elsewhere", True, "credential_endpoint_mismatch"),
    ("http://gateway.example", True, "invalid_base_url"),
    ("https://gateway.example/v1?key=secret", True, "invalid_base_url"),
    ("https://user:secret@gateway.example", True, "invalid_base_url"),
    ("https://gateway.example/v1/../alt", True, "invalid_base_url"),
])
def test_credential_routing_rejects_untrusted_config(base_url, confirmed, code):
    with pytest.raises(providers.ProviderError) as error:
        providers.resolve_config("deepseek", "deepseek-flash", TEST_CREDENTIAL,
                                 base_url=base_url, allow_custom_endpoint=confirmed)
    assert error.value.code == code


def test_custom_endpoint_rejects_mixed_dns_answers_before_sending_key(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **kw: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, 443))
        for address in ("93.184.216.34", "127.0.0.1")
    ])
    instance = provider("custom", "manual-model", lambda _: pytest.fail("credential left process"),
                        base_url="https://gateway.example", allow_custom_endpoint=True)
    with pytest.raises(providers.ProviderError, match="公网"):
        instance.generate(request(), providers.RequestControl.for_seconds(3))


@pytest.mark.parametrize(("status", "code"), [
    (302, "provider_redirect_blocked"), (401, "provider_auth_failed"), (402, "provider_quota_exceeded"),
    (403, "provider_permission_denied"), (404, "provider_model_not_found"),
    (422, "provider_request_rejected"), (503, "provider_unavailable"),
])
def test_chat_errors_use_fixed_taxonomy(status, code):
    count = 0

    def respond(_):
        nonlocal count
        count += 1
        return httpx.Response(status, headers={"Location": "https://unrelated.example"}, text=TEST_CREDENTIAL)

    instance = provider("deepseek", "deepseek-flash", respond)
    with pytest.raises(providers.ProviderError) as error:
        instance.generate(request(), providers.RequestControl.for_seconds(3))
    assert error.value.code == code and TEST_CREDENTIAL not in str(error.value) and count == 1


def test_openai_quota_and_rate_limits_have_distinct_codes():
    def respond(_):
        return httpx.Response(429, json={"error": {"code": "insufficient_quota", "message": TEST_CREDENTIAL}})

    instance = provider("openai", "gpt-5-mini", respond)
    with pytest.raises(providers.ProviderError) as error:
        instance.generate(request(), providers.RequestControl.for_seconds(3))
    assert error.value.code == "provider_quota_exceeded" and TEST_CREDENTIAL not in str(error.value)


def test_provider_factory_also_guards_programmatically_modified_config():
    config = providers.resolve_config("deepseek", "deepseek-flash", TEST_CREDENTIAL)
    modified = replace(config, base_url="https://api.openai.com/v1")
    with pytest.raises(providers.ProviderError) as error:
        providers.create_provider(modified)
    assert error.value.code == "credential_endpoint_mismatch"


def test_qwen_documented_workspace_address_keeps_documented_reasoning():
    config = providers.resolve_config(
        "qwen", "qwen3.6-plus", TEST_CREDENTIAL, reasoning_effort="on",
        base_url="https://workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
    )
    assert config.endpoint_kind == "official" and config.capabilities.reasoning_options == ("off", "on")


def test_transport_receives_remaining_decision_time():
    def slow(outgoing):
        assert 0 < outgoing.extensions["timeout"]["read"] <= 0.9
        raise httpx.ReadTimeout(TEST_CREDENTIAL)

    instance = provider("openai", "gpt-5-mini", slow)
    with pytest.raises(providers.ProviderError) as error:
        instance.generate(request(), providers.RequestControl.for_seconds(0.9))
    assert error.value.code == "provider_timeout" and TEST_CREDENTIAL not in str(error.value)
