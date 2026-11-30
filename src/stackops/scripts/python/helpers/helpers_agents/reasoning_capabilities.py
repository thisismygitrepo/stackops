from dataclasses import dataclass
from typing import Final, Literal, TypeAlias

from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, ReasoningEffort


ReasoningShortcut: TypeAlias = Literal["n", "l", "m", "h", "x"]


@dataclass(frozen=True, slots=True)
class AgentReasoningSupport:
    efforts: tuple[ReasoningEffort, ...]
    note: str | None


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

_AGENT_REASONING_SUPPORT: Final[dict[AGENTS, AgentReasoningSupport]] = {
    "agy": AgentReasoningSupport(efforts=(), note=None),
    "cursor-agent": AgentReasoningSupport(efforts=(), note=None),
    "claude": AgentReasoningSupport(efforts=(), note=None),
    "cortex": AgentReasoningSupport(efforts=("low", "medium", "high", "xhigh"), note="StackOps xhigh maps to Cortex --effort max"),
    "qwen": AgentReasoningSupport(efforts=(), note=None),
    "copilot": AgentReasoningSupport(efforts=("low", "medium", "high", "xhigh"), note=None),
    "codex": AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="actual model support can be a narrower subset",
    ),
    "deepseek": AgentReasoningSupport(efforts=(), note="Configure model and reasoning in DeepSeek settings.yaml or its web interface"),
    "forge": AgentReasoningSupport(efforts=(), note=None),
    "crush": AgentReasoningSupport(efforts=(), note=None),
    "q": AgentReasoningSupport(efforts=(), note=None),
    "opencode": AgentReasoningSupport(efforts=(), note=None),
    "kilocode": AgentReasoningSupport(efforts=(), note=None),
    "cline": AgentReasoningSupport(efforts=(), note=None),
    "auggie": AgentReasoningSupport(efforts=(), note=None),
    "oz": AgentReasoningSupport(efforts=(), note=None),
    "droid": AgentReasoningSupport(efforts=(), note=None),
    "pi": AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="StackOps none maps to Pi --thinking off",
    ),
    "muse": AgentReasoningSupport(efforts=("none", "low", "medium", "high", "xhigh"), note=None),
    "maki": AgentReasoningSupport(efforts=(), note="Configure always_thinking in Maki init.lua; CLI reasoning flags are ignored"),
    "prime-agent": AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="StackOps none maps to prime-agent --thinking off; the model clamps unsupported levels",
    ),
    "jcode": AgentReasoningSupport(efforts=(), note="jcode has no CLI reasoning flag; set reasoning effort in its config.toml"),
}


def _format_shortcut(effort: ReasoningEffort) -> str:
    return f"""{_SHORTCUT_BY_EFFORT[effort]}={effort}"""


def reasoning_help(agent: AGENTS) -> str:
    support = _AGENT_REASONING_SUPPORT[agent]
    shortcuts = ", ".join(_format_shortcut(effort=effort) for effort in support.efforts)
    if support.note is None:
        return shortcuts
    return f"""{shortcuts}; {support.note}"""


def reasoning_support(agent: AGENTS) -> AgentReasoningSupport:
    return _AGENT_REASONING_SUPPORT[agent]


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
