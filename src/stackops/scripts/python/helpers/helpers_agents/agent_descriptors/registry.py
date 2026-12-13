from typing import assert_never

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.agy import DESCRIPTOR as AGY
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.amazon_q import DESCRIPTOR as AMAZON_Q
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.auggie import DESCRIPTOR as AUGGIE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.claude import DESCRIPTOR as CLAUDE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.cline import DESCRIPTOR as CLINE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.codex import DESCRIPTOR as CODEX
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.copilot import DESCRIPTOR as COPILOT
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.cortex import DESCRIPTOR as CORTEX
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.crush import DESCRIPTOR as CRUSH
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.cursor_agent import DESCRIPTOR as CURSOR_AGENT
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.deepseek import DESCRIPTOR as DEEPSEEK
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import AgentDescriptor, ConfigAgentDescriptor
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.droid import DESCRIPTOR as DROID
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.forge import DESCRIPTOR as FORGE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.freehand import DESCRIPTOR as FREEHAND
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.jcode import DESCRIPTOR as JCODE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.kilocode import DESCRIPTOR as KILOCODE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.maki import DESCRIPTOR as MAKI
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.muse import DESCRIPTOR as MUSE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.omp import DESCRIPTOR as OMP
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.opencode import DESCRIPTOR as OPENCODE
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.oz import DESCRIPTOR as OZ
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.pi import DESCRIPTOR as PI
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.prime_agent import DESCRIPTOR as PRIME_AGENT
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.qwen import DESCRIPTOR as QWEN
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, CONFIG_AGENTS


def agent_descriptor(*, agent: AGENTS) -> AgentDescriptor:
    match agent:
        case "agy":
            return AGY
        case "cursor-agent":
            return CURSOR_AGENT
        case "claude":
            return CLAUDE
        case "qwen":
            return QWEN
        case "copilot":
            return COPILOT
        case "codex":
            return CODEX
        case "cortex":
            return CORTEX
        case "deepseek":
            return DEEPSEEK
        case "forge":
            return FORGE
        case "crush":
            return CRUSH
        case "q":
            return AMAZON_Q
        case "opencode":
            return OPENCODE
        case "kilocode":
            return KILOCODE
        case "cline":
            return CLINE
        case "auggie":
            return AUGGIE
        case "oz":
            return OZ
        case "droid":
            return DROID
        case "pi":
            return PI
        case "muse":
            return MUSE
        case "maki":
            return MAKI
        case "prime-agent":
            return PRIME_AGENT
        case "jcode":
            return JCODE
        case "freehand":
            return FREEHAND
        case _:
            assert_never(agent)


def config_agent_descriptor(*, agent: CONFIG_AGENTS) -> ConfigAgentDescriptor:
    match agent:
        case "omp":
            return OMP
        case _:
            return agent_descriptor(agent=agent).config
