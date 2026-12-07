"""Output token budget and request deadline policy for a single decision.

Every supported protocol bounds the *whole* completion with one cap, and that
cap is shared with the reasoning/thinking stream:

* Chat Completions (DeepSeek, Qwen, Kimi, GLM, Doubao, custom): ``max_tokens``
  (``max_completion_tokens`` for Doubao). DeepSeek documents ``max_tokens`` as
  "the maximum number of tokens that can be generated in the chat completion"
  while ``usage.completion_tokens_details.reasoning_tokens`` is reported as a
  detail of ``completion_tokens``; a thinking request therefore spends the same
  budget on chain-of-thought before any tool call can be emitted.
* OpenAI Responses: ``max_output_tokens`` includes reasoning tokens.
* Anthropic Messages: ``max_tokens`` covers thinking and text together.
* Gemini generateContent: ``maxOutputTokens`` covers thoughts and text.

A single fixed 4096 cap (the pre-fix behaviour) truncated every thinking-mode
decision before the tool call was produced, which surfaced as a terminal
``invalid_tool_selection``.  Budgets below are ceilings, not reservations:
vendors bill the tokens actually generated, so a larger ceiling only costs more
when the model really reasons longer.
"""

#: Legacy DeepSeek client used by Phase I callers; thinking is disabled there.
LEGACY_BUDGET = 4096

#: Hard ceiling for any single request. Never the vendor maximum (DeepSeek
#: accepts up to 384K) because one decision must stay inside DECISION_TIMEOUT.
MAX_OUTPUT_TOKENS = 32768

#: Effort label -> output ceiling. Labels are the ones published in the model
#: catalog; "on"/"off" are the toggle-style options used by Qwen/Kimi/GLM.
_EFFORT_BUDGET = {
    "off": 4096,
    "none": 4096,
    "minimal": 4096,
    "low": 8192,
    "on": 16384,
    "medium": 16384,
    "high": 16384,
    "max": 32768,
}

#: Ceiling used when the player keeps the vendor default (no effort parameter).
#: It follows the documented default mode of each vendor: DeepSeek thinks by
#: default (effort high), Gemini 3 and Qwen 3.6 think by default, OpenAI
#: gpt-5-mini defaults to medium reasoning, while Anthropic only thinks when
#: asked and custom endpoints receive no reasoning parameters at all.
_PROVIDER_DEFAULT_BUDGET = {
    "deepseek": 16384,
    "openai": 16384,
    "google": 16384,
    "anthropic": 8192,
    "qwen": 16384,
    "doubao": 16384,
    "kimi": 8192,
    "glm": 8192,
    "custom": 4096,
}

#: Verified context windows, used only to tell a context overflow apart from a
#: pure output-budget exhaustion when a vendor reports ``finish_reason=length``
#: for both (DeepSeek documents exactly that conflation). Unlisted models stay
#: unknown and are reported as output truncation.
_CONTEXT_WINDOW = {
    ("deepseek", "deepseek-flash"): 1_000_000,
    ("deepseek", "deepseek-v4-pro"): 1_000_000,
}

#: Conservative decode rate (tokens/second) used to size the HTTP timeout. The
#: observed DeepSeek thinking rate is ~250 tok/s; 150 keeps headroom for slower
#: providers instead of turning a long-but-valid generation into a timeout.
_TOKENS_PER_SECOND = 150.0
_MIN_REQUEST_TIMEOUT = 30.0
_MAX_REQUEST_TIMEOUT = 90.0


def output_budget(provider_id: str | None, model_id: str | None,
                  reasoning_effort: str | None) -> int:
    """Return the output ceiling for one decision request.

    Unknown providers and unlisted models fall back to the provider default so a
    hand-typed Model ID never loses its budget, and never receives a reasoning
    parameter it did not ask for.
    """
    if reasoning_effort is not None:
        budget = _EFFORT_BUDGET.get(reasoning_effort)
        if budget is not None:
            return budget
    return _PROVIDER_DEFAULT_BUDGET.get(provider_id, LEGACY_BUDGET)


def escalate_output_budget(budget: int) -> int:
    """Double a truncated budget once, without ever exceeding the hard ceiling."""
    return min(budget * 2, MAX_OUTPUT_TOKENS)


def context_window(provider_id: str | None, model_id: str | None) -> int | None:
    """Return the verified context window, or ``None`` when it is not documented."""
    return _CONTEXT_WINDOW.get((provider_id, model_id))


def request_timeout(budget: int) -> float:
    """Derive the per-request HTTP timeout from the output ceiling."""
    estimate = budget / _TOKENS_PER_SECOND + 10.0
    return float(min(_MAX_REQUEST_TIMEOUT, max(_MIN_REQUEST_TIMEOUT, estimate)))
