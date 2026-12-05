import json
import re
from pathlib import Path
from typing import get_args

import pytest

import stackops
import stackops.utils.schemas.agents as agent_schema_assets
import stackops.utils.schemas.installer as installer_assets
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.utils.path_reference import get_path_reference_path
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, CONFIG_AGENT_VALUES, INTERACTIVE_AGENT


@pytest.mark.parametrize(
    "schema_path",
    [
        get_path_reference_path(module=agent_schema_assets, path_reference=agent_schema_assets.PROMPTS_YAML_SCHEMA_PATH_REFERENCE),
        Path(stackops.__file__).parent / "agents" / "prompts" / "prompts.schema.json",
    ],
)
def test_prompts_schema_agent_enum_matches_agents_literal(schema_path: Path) -> None:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    enum = schema["definitions"]["promptEntry"]["anyOf"][1]["properties"]["agent"]["enum"]
    assert enum == [*get_args(AGENTS), None]


def test_every_descriptor_names_an_installer_catalogue_entry() -> None:
    catalogue_path = get_path_reference_path(module=installer_assets, path_reference="installer_data.yaml")
    app_names = set(re.findall(r"^  - appName: (\S+)$", catalogue_path.read_text(encoding="utf-8"), flags=re.MULTILINE))
    missing = {agent: config_agent_descriptor(agent=agent).installer_app for agent in CONFIG_AGENT_VALUES if config_agent_descriptor(agent=agent).installer_app not in app_names}
    assert missing == {}


def test_every_run_interactive_name_is_claimed_by_one_descriptor() -> None:
    claimed: list[str] = []
    for agent in CONFIG_AGENT_VALUES:
        session = config_agent_descriptor(agent=agent).session
        if session is not None:
            claimed.extend(session.names)
    assert sorted(claimed) == sorted(get_args(INTERACTIVE_AGENT))
