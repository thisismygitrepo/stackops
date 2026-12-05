from typing import Final, Literal, TypeAlias

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import AgentReasoningSupport
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, ReasoningEffort


ReasoningShortcut: TypeAlias = Literal["n", "l", "m", "h", "x"]

_EFFORT_BY_SHORTCUT: Final[dict[ReasoningShortcut, ReasoningEffort]] = {
    "n": "none",
    "l": "low",
    "m": "medium",
    "h": "high",
    "x": "xhigh",
}

_SHORTCUT_BY_EFFORT: Final[dict[ReasoningEffort, ReasoningShortcut]] = {
    effort: shortcut for shortcut, effort in _EFFORT_BY_SHORTCUT.items()
}


def _format_shortcut(effort: ReasoningEffort) -> str:
    return f"""{_SHORTCUT_BY_EFFORT[effort]}={effort}"""


def reasoning_help(agent: AGENTS) -> str:
    support = agent_descriptor(agent=agent).reasoning
    shortcuts = ", ".join(_format_shortcut(effort=effort) for effort in support.efforts)
    if support.note is None:
        return shortcuts
    return f"""{shortcuts}; {support.note}"""


def reasoning_support(agent: AGENTS) -> AgentReasoningSupport:
    return agent_descriptor(agent=agent).reasoning


def normalize_reasoning_effort(*, agent: AGENTS, reasoning_effort: ReasoningEffort | None) -> ReasoningEffort | None:
    if reasoning_effort is None:
        return None
    support = reasoning_support(agent=agent)
    if reasoning_effort in support.efforts:
        return reasoning_effort
    return None


def copilot_reasoning_args(*, reasoning_effort: ReasoningEffort | None) -> tuple[str, ...]:
    if reasoning_effort is None:
        return ()
    return ("--reasoning-effort", reasoning_effort)


def resolve_reasoning(shortcut: ReasoningShortcut, agent: AGENTS) -> ReasoningEffort:
    effort = _EFFORT_BY_SHORTCUT[shortcut]
    support = reasoning_support(agent=agent)
    if effort in support.efforts:
        return effort
    supported = ", ".join(_format_shortcut(effort=supported_effort) for supported_effort in support.efforts)
    raise ValueError(f"""agent {agent!r} does not support {shortcut!r}; supported values: {supported}""")
