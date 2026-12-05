import os
from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    FOLLOWUP_ACTION,
    ConfigAgentDescriptor,
    FollowupSupport,
    InteractiveSession,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.omp import omp

    return omp.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.omp import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    profile = os.environ.get("OMP_PROFILE")
    if profile is not None and profile.strip() not in ("", "default"):
        directory = home.joinpath(".omp", "profiles", profile.strip(), "agent").absolute()
    else:
        directory = configured_directory(name="PI_CODING_AGENT_DIR", directory=home / ".omp/agent")
    plugin_directory = directory.parent / "plugins"
    configured_data_directory = os.environ.get("XDG_DATA_HOME")
    if configured_data_directory is not None and configured_data_directory.strip() != "":
        data_directory = Path(configured_data_directory).expanduser().absolute() / "omp"
        if profile is not None and profile.strip() not in ("", "default"):
            data_directory = data_directory / "profiles" / profile.strip()
        plugin_directory = data_directory / "plugins"
    return SandboxAccess(
        writable_paths=(directory, plugin_directory),
        environment_names=("OMP_PROFILE", "PI_CODING_AGENT_DIR", "XDG_DATA_HOME", *PROVIDER_ENVIRONMENT),
        environment_overrides={},
    )


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["omp"]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["omp", "--fork" if action == "fork" else "--resume", session_id]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


DESCRIPTOR: Final[ConfigAgentDescriptor] = ConfigAgentDescriptor(
    name="omp",
    installer_app="omp",
    openrouter_zdr="OpenRouter session request policy extension",
    build_configuration=_build_configuration,
    doctor_definition=_doctor_definition,
    sandbox_access=_sandbox_access,
    telemetry=None,
    session=InteractiveSession(
        names=("omp", "o"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
    ),
    powershell_call_syntax=False,
    headroom=False,
    followup=FollowupSupport(display_name="Oh My Pi", labels=("omp", "oh my pi"), fork=True, build_command=_followup_command),
)
