"""Documented tool-calling controls, one row per vendor protocol.

Only parameters that the vendor actually documents are emitted.  An unknown
field on a strict gateway turns a recoverable model mistake into a hard HTTP
400, and a guessed flag would silently change model behaviour without evidence
that the vendor honours it, so the default is "send nothing".

Verified against the vendor protocol documentation:

* ``openai``    Responses API: ``parallel_tool_calls=false`` -> zero or one call.
* ``anthropic`` ``tool_choice.disable_parallel_tool_use=true`` -> at most one
  call, and it stays compatible with ``type=auto``.
* ``doubao``    Chat API: ``parallel_tool_calls=false`` -> "小于等于 1" call.
* ``deepseek``  Thinking mode rejects ``required`` and named functions with
  HTTP 400, so only ``auto`` is legal there.  Non-thinking mode accepts
  ``required``, which removes empty completions; it never enables thinking.
* ``google``    ``functionCallingConfig.mode`` accepts AUTO/ANY/NONE only;
  there is no documented single-call flag.
* ``qwen`` / ``kimi`` / ``glm`` / ``custom``  no verified single-call flag, so
  the request keeps ``auto`` and the single-step contract is enforced by the
  prompt, the tool description and the response validator.
"""
from dataclasses import dataclass


@dataclass(frozen=True)
class ToolCallPolicy:
    #: Value sent as ``tool_choice``. "required" forces at least one call.
    choice: str = "auto"
    #: True when the vendor has a documented "at most one call" flag.
    disable_parallel: bool = False


#: Providers with a documented parallel-call switch.
_PARALLEL_DISABLE = frozenset({"openai", "anthropic", "doubao"})

#: Providers where a forced call is legal only when thinking is explicitly off.
_FORCED_CHOICE_WHEN_NOT_THINKING = {
    "deepseek": frozenset({"off", "none"}),
}


def tool_call_policy(provider_id: str | None,
                     reasoning_effort: str | None) -> ToolCallPolicy:
    """Return the tool-calling controls that are safe for this vendor.

    The reasoning effort is never changed here: the policy only decides which
    documented control fields accompany the effort the player already chose.
    """
    choice = "auto"
    allowed = _FORCED_CHOICE_WHEN_NOT_THINKING.get(provider_id)
    if allowed is not None and reasoning_effort in allowed:
        choice = "required"
    return ToolCallPolicy(choice, provider_id in _PARALLEL_DISABLE)
