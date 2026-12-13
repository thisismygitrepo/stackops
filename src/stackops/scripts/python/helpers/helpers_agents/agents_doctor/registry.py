from typing import Final, cast, get_args

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgent, DoctorAgentDefinition
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, CONFIG_AGENT_VALUES


_LEADING_DOCTOR_AGENTS: Final[tuple[DoctorAgent, ...]] = ("codex", "cortex", "deepseek", "pi", "omp", "opencode")
_FOLLOWING_DOCTOR_AGENTS: Final[tuple[DoctorAgent, ...]] = tuple(agent for agent in CONFIG_AGENT_VALUES if agent not in _LEADING_DOCTOR_AGENTS)
DOCTOR_AGENT_DEFINITIONS: Final[tuple[DoctorAgentDefinition, ...]] = tuple(
    config_agent_descriptor(agent=agent).doctor_definition() for agent in (*_LEADING_DOCTOR_AGENTS, *_FOLLOWING_DOCTOR_AGENTS)
)
DOCTOR_DEFINITION_BY_AGENT: Final[dict[DoctorAgent, DoctorAgentDefinition]] = {
    definition.agent: definition for definition in DOCTOR_AGENT_DEFINITIONS
}
DOCTOR_AGENT_ALIASES: Final[dict[str, DoctorAgent]] = {
    "antigravity": "agy",
    "amazon-q": "q",
    "augment": "auggie",
    "claude-code": "claude",
    "cortex-code": "cortex",
    "cursor": "cursor-agent",
    "deepseek-harness": "deepseek",
    "dsh": "deepseek",
    "factory-droid": "droid",
    "fh": "freehand",
    "github-copilot": "copilot",
    "kilo": "kilocode",
    "muse-code": "muse",
    "oh-my-pi": "omp",
    "pa": "prime-agent",
    "prime": "prime-agent",
    "qwen-code": "qwen",
}
_EXPECTED_DOCTOR_AGENTS: Final[frozenset[DoctorAgent]] = frozenset((*cast(tuple[DoctorAgent, ...], get_args(AGENTS)), "omp"))

if len(DOCTOR_DEFINITION_BY_AGENT) != len(DOCTOR_AGENT_DEFINITIONS):
    raise RuntimeError("Duplicate agent target in doctor registry")
if frozenset(DOCTOR_DEFINITION_BY_AGENT) != _EXPECTED_DOCTOR_AGENTS:
    missing_agents = sorted(_EXPECTED_DOCTOR_AGENTS.difference(DOCTOR_DEFINITION_BY_AGENT))
    unexpected_agents = sorted(frozenset(DOCTOR_DEFINITION_BY_AGENT).difference(_EXPECTED_DOCTOR_AGENTS))
    raise RuntimeError(f"Incomplete doctor registry: missing={missing_agents}, unexpected={unexpected_agents}")


def resolve_doctor_definitions(*, requested_agent: str) -> tuple[DoctorAgentDefinition, ...]:
    normalized_agent = requested_agent.strip().casefold()
    if normalized_agent == "all":
        return DOCTOR_AGENT_DEFINITIONS
    canonical_agent = cast(DoctorAgent, DOCTOR_AGENT_ALIASES.get(normalized_agent, normalized_agent))
    definition = DOCTOR_DEFINITION_BY_AGENT.get(canonical_agent)
    if definition is not None:
        return (definition,)
    supported = ", ".join((*DOCTOR_DEFINITION_BY_AGENT, *DOCTOR_AGENT_ALIASES))
    raise ValueError(f"Unsupported doctor target: {requested_agent}. Supported targets: all, {supported}")
