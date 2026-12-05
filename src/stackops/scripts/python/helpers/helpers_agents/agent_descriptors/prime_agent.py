import os
from pathlib import Path
from typing import Final

from stackops.scripts.python.ai.initai_models import ArtifactChange
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import (
    AgentDescriptor,
    AgentReasoningSupport,
    ConfigAgentDescriptor,
    HeadlessRequest,
    InteractivePromptRequest,
    InteractiveSession,
    McpInstall,
    ParallelLaunch,
    SandboxedPromptPlan,
    SandboxedPromptRequest,
)
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.sandbox_state import PROVIDER_ENVIRONMENT, configured_directory, unique_sandbox_access
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, ResolvedMcpServer
from stackops.scripts.python.helpers.helpers_agents.prime_agent_paths import resolve_prime_agent_directory
from stackops.utils.schemas.fire_agents.fire_agents_types import AI_SPEC
from stackops.utils.sandbox.options import SandboxAccess


def _build_configuration(*, repo_root: Path, add_private_config: bool, add_instructions: bool) -> tuple[ArtifactChange, ...]:
    from stackops.scripts.python.ai.solutions.prime_agent import prime_agent

    return prime_agent.build_configuration(repo_root=repo_root, add_private_config=add_private_config, add_instructions=add_instructions)


def _doctor_definition() -> DoctorAgentDefinition:
    from stackops.scripts.python.helpers.helpers_agents.agents_doctor.agents.prime_agent import DEFINITION

    return DEFINITION


def _sandbox_access() -> SandboxAccess:
    home = Path.home()
    agent_directory = configured_directory(name="PRIME_AGENT_CODING_AGENT_DIR", directory=home / ".prime/agent")
    kernel_directory = configured_directory(name="PRIME_AGENT_KERNEL_VENV", directory=home / ".prime/agent/kernel-venv")
    directories = (agent_directory,) if kernel_directory.is_relative_to(agent_directory) else (agent_directory, kernel_directory)
    if os.environ.get("PRIME_AGENT_SESSION_DIR", "").strip():
        directories += (configured_directory(name="PRIME_AGENT_SESSION_DIR", directory=agent_directory),)
    return unique_sandbox_access(
        directories=directories,
        environment=(
            "PRIME_AGENT_CODING_AGENT_DIR", "PRIME_AGENT_SESSION_DIR", "PRIME_AGENT_KERNEL_VENV", "PRIME_AGENT_KERNEL_PYTHON",
            "PRIME_API_KEY", *PROVIDER_ENVIRONMENT,
        ),
        environment_overrides={},
    )


def _session_command(initial_prompt: str | None) -> list[str]:
    command = ["prime-agent"]
    if initial_prompt is not None:
        command.extend(["--", initial_prompt])
    return command


def _headless_command(request: HeadlessRequest) -> str:
    from stackops.scripts.python.helpers.helpers_agents.prime_agent_launch import build_prime_agent_command, render_prime_agent_prompt_command

    command = build_prime_agent_command(model=request.model, provider=request.provider, reasoning_effort=request.reasoning_effort)
    return render_prime_agent_prompt_command(command=command, prompt_file=request.prompt_file, is_windows=request.is_windows)


def _interactive_prompt_command(request: InteractivePromptRequest) -> list[str]:
    from stackops.scripts.python.helpers.helpers_agents.prime_agent_launch import build_prime_agent_command

    return [*build_prime_agent_command(model=None, provider=None, reasoning_effort=request.reasoning_effort), "--", request.prompt]


def _sandboxed_prompt(request: SandboxedPromptRequest) -> SandboxedPromptPlan:
    from stackops.scripts.python.helpers.helpers_agents.prime_agent_launch import build_prime_agent_command

    return SandboxedPromptPlan(
        command=[*build_prime_agent_command(model=None, provider=None, reasoning_effort=request.reasoning_effort), "--print", "--", request.prompt_text],
        input_paths=(), access=request.access, output_filter=None,
    )


def _write_mcp(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_agents.prime_agent_mcp import write_prime_agent_mcp_config

    write_prime_agent_mcp_config(path=path, resolved_servers=resolved_servers)


def _parallel_launcher(*, ai_spec: AI_SPEC, prompt_path: Path, repo_root: Path) -> str:
    from stackops.scripts.python.helpers.helpers_agents.agentic_frameworks.fire_prime_agent import fire_prime_agent

    return fire_prime_agent(ai_spec=ai_spec, prompt_path=prompt_path, repo_root=repo_root)


DESCRIPTOR: Final[AgentDescriptor] = AgentDescriptor(
    config=ConfigAgentDescriptor(
        name="prime-agent",
        installer_app="prime-agent",
        openrouter_zdr="Requires OpenRouter account/API-key enforcement",
        build_configuration=_build_configuration,
        doctor_definition=_doctor_definition,
        sandbox_access=_sandbox_access,
        telemetry=None,
        session=InteractiveSession(
            names=("prime-agent", "pa"), build_command=_session_command, sandbox_arguments=(), sandbox_read_only_paths=None,
        ),
        powershell_call_syntax=True,
        headroom=False,
        followup=None,
    ),
    reasoning=AgentReasoningSupport(
        efforts=("none", "low", "medium", "high", "xhigh"),
        note="StackOps none maps to prime-agent --thinking off; the model clamps unsupported levels",
    ),
    t3_driver=None,
    add_skill_target="codex",
    browser_skills_agent="codex",
    browser_use_skill_target="agents",
    headless_command=_headless_command,
    interactive_prompt=_interactive_prompt_command,
    sandboxed_prompt_delivery="text",
    sandboxed_prompt=_sandboxed_prompt,
    sandbox_requirement=None,
    mcp=McpInstall(
        workspace_path="prime-agent ignores mcpServers in project settings; install with --scope user",
        user_path=lambda home_dir: resolve_prime_agent_directory(home_dir=home_dir) / "settings.json",
        write=_write_mcp,
    ),
    parallel_launch=ParallelLaunch(launcher=_parallel_launcher, hosts=("local", "docker"), api_keys=None),
)
