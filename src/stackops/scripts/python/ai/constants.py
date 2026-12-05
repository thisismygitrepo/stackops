from typing import Final

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.utils.schemas.fire_agents.fire_agents_types import CONFIG_AGENT_VALUES, CONFIG_AGENTS


OPENROUTER_ZDR_CONFIGURATION: Final[dict[CONFIG_AGENTS, str | None]] = {
    agent: config_agent_descriptor(agent=agent).openrouter_zdr for agent in CONFIG_AGENT_VALUES
}
