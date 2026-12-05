from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    FOLLOWUP_ACTION,
    FollowupSupport,
    HeadlessRequest,
    InteractivePromptRequest,
    InteractiveSession,
    McpInstall,
    ParallelApiKeys,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import configured_directory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.agents_shell import quote_for_shell
from stackops.scripts.python.helpers.helpers_agents.constants import CODEX_EXEC_PERMISSION_ARGS, CODEX_WORKSPACE_PERMISSION_ARGS
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.codex import codex

    return codex.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.codex import DEFINITION

    return DEFINITION


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["codex", "--dangerously-bypass-approvals-and-sandbox"]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


def _followup_command(*, session_id: str, action: FOLLOWUP_ACTION, initial_prompt: str | None) -> list[str]:
    command = ["codex", action, "--dangerously-bypass-approvals-and-sandbox", session_id]
    if initial_prompt is not None:
        command.append(initial_prompt)
    return command


def _headless_command(request: HeadlessRequest) -> str:
    permission_args = "".join(f" {quote_for_shell(value, is_windows=request.is_windows)}" for value in CODEX_EXEC_PERMISSION_ARGS)
    model_arg = ""
    if request.model is not None:
        model_arg = f" --model {quote_for_shell(request.model, is_windows=request.is_windows)}"
    reasoning_arg = ""
    if request.reasoning_effort is not None:
        config_value = quote_for_shell(f'model_reasoning_effort="{request.reasoning_effort}"', is_windows=request.is_windows)
        reasoning_arg = f" -c {config_value}"
    if request.is_windows:
        return f"""Get-Content -Raw {request.prompt_file_q} | codex exec{permission_args}{model_arg}{reasoning_arg} -"""
    return f"""codex exec{permission_args}{model_arg}{reasoning_arg} - < {request.prompt_file_q}"""


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    command = ["codex"]
    if request.external_sandbox:
        command.append("--dangerously-bypass-approvals-and-sandbox")
    else:
        command.extend(CODEX_WORKSPACE_PERMISSION_ARGS)
    if request.reasoning_effort is not None:
        command.extend(["-c", f'''model_reasoning_effort="{request.reasoning_effort}"'''])
    command.extend(["--", request.prompt])
    return command


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    command = ["codex", "exec", "--dangerously-bypass-approvals-and-sandbox"]
    if request.reasoning_effort is not None:
        command.extend(["-c", f'''model_reasoning_effort="{request.reasoning_effort}"'''])
    command.append("-")
    return SandboxedPromptPlan(command=command, input_paths=(), access=request.access, output_filter=None)


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.mcp_install import write_codex_config

    write_codex_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_codex import fire_codex

    return fire_codex(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="codex",
        installer_app="codex",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=lambda: SandboxAccess(
            writable_paths=(configured_directory(name="CODEX_HOME", directory=Path.home() / ".codex"),),
            environment_names=("CODEX_HOME", "OPENAI_API_KEY", "OPENAI_BASE_URL"),
            environment_overrides={},
        ),
        telemetry=None,
        session=InteractiveSession(
            names=("codex", "x"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=False,
        headroom=True,
        followup=FollowupSupport(display_name="Codex", labels=("codex",), fork=True, build_command=_followup_command),
    ),
    reasoning=AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="actual model support can be a narrower subset",
    ),
    t3_driver="codex",
    add_skill_target=None,
    browser_skills_agent="codex",
    browser_use_skill_target="codex",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="stdin",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path=lambda repo_root: repo_root / ".codex" / "config.toml",
        user_path=lambda home_dir: home_dir / ".codex" / "config.toml",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(
        launcher=_parallel_launcher,
        hosts=("docker",),
        api_keys=ParallelApiKeys(
            display_name="Codex", fixed_provider="openai", required=False, environment_name="CODEX_API_KEY", environment_hosts=("local", "docker"),
        ),
    ),
)
