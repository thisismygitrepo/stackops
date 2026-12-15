import json
import re
from pathlib import Path
from typing import get_args

import pytest

import stackops
import stackops.utils.schemas.agents as agent_schema_assets
import stackops.utils.schemas.installer as installer_assets
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import HeadlessRequest, SandboxedPromptRequest
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor, config_agent_descriptor
from stackops.utils.path_reference import get_path_reference_path
from stackops.utils.sandbox.options import SandboxAccess, SandboxBackend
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


def test_agy_print_flag_precedes_prompt_not_permission_flag() -> None:
    descriptor = agent_descriptor(agent="agy")
    headless = descriptor.headless_command(
        HeadlessRequest(
            prompt_file=Path("/tmp/prompt.md"),
            prompt_file_q="'/tmp/prompt.md'",
            prompt_content_expr='"$(cat \'/tmp/prompt.md\')"',
            reasoning_effort=None,
            model=None,
            provider=None,
            is_windows=False,
        )
    )
    assert headless == 'agy --dangerously-skip-permissions --print "$(cat \'/tmp/prompt.md\')"'

    sandboxed = descriptor.sandboxed_prompt(
        SandboxedPromptRequest(
            prompt_text="check deals",
            prompt_argument="check deals",
            reasoning_effort=None,
            backend=SandboxBackend.BWRAP,
            container=False,
            is_windows=False,
            access=SandboxAccess(writable_paths=(), environment_names=(), environment_overrides={}),
        )
    )
    assert sandboxed.command == ["agy", "--dangerously-skip-permissions", "--print", "check deals"]
