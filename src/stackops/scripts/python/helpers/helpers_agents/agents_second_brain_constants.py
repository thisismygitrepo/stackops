from typing import Final

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.utils.schemas.fire_agents.fire_agents_types import CONFIG_AGENT_VALUES, CONFIG_AGENTS


UPDATE_COLUMNS: Final[tuple[str, ...]] = ("agent", "session-id", "topic", "actionsTaken", "date")
AGENT_BY_LABEL: Final[dict[str, CONFIG_AGENTS]] = {
    label: agent
    for agent in CONFIG_AGENT_VALUES
    if (followup := config_agent_descriptor(agent=agent).followup) is not None
    for label in followup.labels
}
AGENT_DISPLAY_NAME: Final[dict[CONFIG_AGENTS, str]] = {
    agent: followup.display_name
    for agent in CONFIG_AGENT_VALUES
    if (followup := config_agent_descriptor(agent=agent).followup) is not None
}
AGENT_STORED_LABEL: Final[dict[CONFIG_AGENTS, str]] = {
    agent: followup.labels[0]
    for agent in CONFIG_AGENT_VALUES
    if (followup := config_agent_descriptor(agent=agent).followup) is not None
}
AGENT_LABEL_BREAKS: Final[str] = " /:("
NON_RESUMABLE_SESSION_IDS: Final[frozenset[str]] = frozenset({"not-exposed"})
