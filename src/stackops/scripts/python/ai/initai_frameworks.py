from pathlib import Path

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.utils.schemas.fire_agents.fire_agents_types import CONFIG_AGENTS


def build_framework_config(
    *, repo_root: Path, framework: CONFIG_AGENTS, add_private_config: bool, add_instructions: bool
) -> tuple[ArtifactChange, ...]:
    return config_agent_descriptor(agent=framework).build_configuration(
        repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions
    )
