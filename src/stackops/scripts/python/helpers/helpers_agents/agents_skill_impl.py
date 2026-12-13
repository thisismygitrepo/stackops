from collections.abc import Mapping, Sequence
from dataclasses import dataclass
import json
from pathlib import Path
import shlex
from typing import Final, Literal, TypeAlias, cast, get_args

from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.scripts.python.helpers.helpers_agents.agents_skill_types import SKILL_INSTALL_COMMAND_BACKEND
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS

SKILL_INSTALL_SCOPE: TypeAlias = Literal["workspace", "user"]
SKILL_INSTALL_BACKEND: TypeAlias = Literal["bunx", "npx", "stackops", "s"]
RESOLVED_SKILL_INSTALL_BACKEND: TypeAlias = Literal["bunx", "npx", "stackops"]
SKILLS_CLI_PACKAGE: Final[str] = "skills@latest"
STACKOPS_FALLBACK_SKILL_INSTALL_BACKEND: Final[SKILL_INSTALL_COMMAND_BACKEND] = "bunx"
AGENT_SKILL_PREVIEW_SIZE_PERCENT: Final[float] = 70.0
AGENT_SKILLS_REFERENCE_FILE_NAME: Final[str] = "agent-skills-reference.md"
AGENT_OPS_SKILL_NAME: Final[Literal["agent-ops"]] = "agent-ops"
ORCA_SKILL_SOURCE: Final[str] = "https://github.com/stablyai/orca"


@dataclass(frozen=True)
class AgentSkillSource:
    source: str
    group: str
    skill: str | None = None


_OPEN_SOURCE_SKILL_SOURCES: Final[dict[str, AgentSkillSource]] = {
    "agent-browser": AgentSkillSource("vercel-labs/agent-browser", group="automation"),
    "agent-skills": AgentSkillSource("addyosmani/agent-skills", group="development"),
    "amq": AgentSkillSource("avivsinai/agent-message-queue", group="orchestration"),
    "archify": AgentSkillSource("tt-a1i/archify", group="draw"),
    "caveman": AgentSkillSource("JuliusBrussee/caveman", group="communication", skill="caveman"),
    "computer-use": AgentSkillSource(ORCA_SKILL_SOURCE, group="automation", skill="computer-use"),
    "diagram-design": AgentSkillSource("cathrynlavery/diagram-design", group="draw"),
    "drawio-skill": AgentSkillSource("Agents365-ai/drawio-skill", group="draw"),
    "grill-with-docs": AgentSkillSource("mattpocock/skills", group="development", skill="grill-with-docs"),
    "last30days": AgentSkillSource("mvanhorn/last30days-skill", group="research"),
    "megacave": AgentSkillSource("JuliusBrussee/caveman", group="communication", skill="megacave"),
    "orca-cli": AgentSkillSource(ORCA_SKILL_SOURCE, group="automation", skill="orca-cli"),
    "orca-emulator": AgentSkillSource(ORCA_SKILL_SOURCE, group="automation", skill="orca-emulator"),
    "orca-linear": AgentSkillSource(ORCA_SKILL_SOURCE, group="automation", skill="orca-linear"),
    "orchestration": AgentSkillSource(ORCA_SKILL_SOURCE, group="orchestration", skill="orchestration"),
    AGENT_OPS_SKILL_NAME: AgentSkillSource("https://github.com/thisismygitrepo/stackops", group="orchestration", skill=AGENT_OPS_SKILL_NAME),
    "stackops": AgentSkillSource("https://github.com/thisismygitrepo/stackops", group="devops", skill="stackops"),
    "ultracave": AgentSkillSource("JuliusBrussee/caveman", group="communication", skill="ultracave"),
    "unslop": AgentSkillSource("https://github.com/cursor/plugins", group="development", skill="unslop"),
}


def is_supported_agent_skill_name(*, skill_name: str) -> bool:
    return skill_name in _OPEN_SOURCE_SKILL_SOURCES


def get_agent_skill_source(*, skill_name: str) -> AgentSkillSource:
    source = _OPEN_SOURCE_SKILL_SOURCES.get(skill_name)
    if source is None:
        raise ValueError(f"Skill '{skill_name}' is not recognized. Supported skills: {', '.join(supported_agent_skill_names())}")
    return source


def supported_agent_skill_names() -> tuple[str, ...]:
    return tuple(_OPEN_SOURCE_SKILL_SOURCES)


def render_supported_agent_skills_reference(*, skill_sources: Mapping[str, AgentSkillSource]) -> str:
    lines = [
        "# Supported agent skills",
        "",
        "| Group | Skill | Source | Source skill |",
        "| --- | --- | --- | --- |",
    ]
    for skill_name, source in skill_sources.items():
        source_skill_cell = "—" if source.skill is None else f"`{source.skill}`"
        lines.append(f"""| `{source.group}` | `{skill_name}` | `{source.source}` | {source_skill_cell} |""")
    return "\n".join(lines) + "\n"


def resolve_agent_skill_install_backend(*, backend: SKILL_INSTALL_BACKEND) -> RESOLVED_SKILL_INSTALL_BACKEND:
    if backend == "s":
        return "stackops"
    if backend in ("bunx", "npx", "stackops"):
        return backend
    raise ValueError("Unsupported skill install backend. Use bunx, npx, stackops, or s.")


def build_stackops_skill_folder_names() -> dict[str, str]:
    return {skill_name: source.skill or skill_name for skill_name, source in _OPEN_SOURCE_SKILL_SOURCES.items()}


def build_agent_skill_preview_mapping() -> dict[str, str]:
    preview_mapping: dict[str, str] = {}
    for skill_name, source in _OPEN_SOURCE_SKILL_SOURCES.items():
        preview_mapping[skill_name] = json.dumps(
            {"type": "agent-skill", "name": skill_name, "group": source.group, "source": source.source, "skill": source.skill}, indent=2
        )
    return preview_mapping


def choose_requested_skill_names(*, skill_sources: Mapping[str, AgentSkillSource]) -> tuple[str, ...]:
    from stackops.utils.options_utils import tv_options

    skill_names_by_label = {
        f"""{source.group}:{skill_name}""": skill_name
        for skill_name, source in sorted(skill_sources.items(), key=lambda item: (item[1].group, item[0]))
    }
    preview_mapping = build_agent_skill_preview_mapping()
    selection = tv_options.choose_from_dict_with_preview(
        options_to_preview_mapping={label: preview_mapping[skill_name] for label, skill_name in skill_names_by_label.items()},
        extension="json",
        multi=True,
        preview_size_percent=AGENT_SKILL_PREVIEW_SIZE_PERCENT,
    )
    if len(selection) == 0:
        raise ValueError("Selection cancelled for agent skill")
    return tuple(skill_names_by_label[label] for label in selection)


def parse_requested_skill_names(*, raw_value: str) -> tuple[str, ...]:
    if raw_value.strip() == "":
        raise ValueError("Provide at least one skill name")

    parts = [part.strip() for part in raw_value.split(",")]
    if any(part == "" for part in parts):
        raise ValueError("Skill names must be a comma-separated list without empty entries")

    seen: set[str] = set()
    duplicates: list[str] = []
    for part in parts:
        if part in seen:
            duplicates.append(part)
            continue
        seen.add(part)
    if len(duplicates) > 0:
        raise ValueError(f"Duplicate skill names are not allowed: {', '.join(dict.fromkeys(duplicates))}")

    return tuple(parts)


def resolve_agent_skill_install_root(*, directory: str | None) -> Path:
    if directory is not None:
        agent_dir = Path(directory).expanduser().resolve()
        if not agent_dir.is_dir():
            raise ValueError(f"Provided directory '{directory}' does not exist or is not a directory.")
        return agent_dir
    return Path.cwd()


def parse_requested_skill_agent_targets(*, raw_value: str | None) -> tuple[str, ...]:
    if raw_value is None:
        return ()
    if raw_value.strip() == "":
        return ()
    parts = tuple(part.strip() for part in raw_value.split(","))
    if any(part == "" for part in parts):
        raise ValueError("Agent targets must be a comma-separated list without empty entries")
    return parts


def build_agent_skill_install_commands(
    *, skill_names: Sequence[str], agent_targets: Sequence[str], scope: SKILL_INSTALL_SCOPE, backend: SKILL_INSTALL_COMMAND_BACKEND, yes: bool
) -> tuple[tuple[str, ...], ...]:
    commands: list[tuple[str, ...]] = []
    # StackOps agents the upstream skills CLI does not know are installed through the upstream target whose skill directories they read.
    upstream_targets: dict[str, str] = {
        agent: upstream_target
        for agent in cast(tuple[AGENTS, ...], get_args(AGENTS))
        if (upstream_target := agent_descriptor(agent=agent).add_skill_target) is not None
    }
    for skill_name in skill_names:
        source = _OPEN_SOURCE_SKILL_SOURCES.get(skill_name)
        if source is None:
            raise ValueError(f"Skill '{skill_name}' is not recognized. Supported skills: {', '.join(supported_agent_skill_names())}")

        command = [backend, SKILLS_CLI_PACKAGE, "add", source.source]
        if source.skill is not None:
            command.extend(("--skill", source.skill))
        if yes:
            command.append("--yes")
        if scope == "user":
            command.append("--global")
        if len(agent_targets) > 0:
            command.append("--agent")
            command.extend(upstream_targets.get(target, target) for target in agent_targets)
        commands.append(tuple(command))
    return tuple(commands)


def render_agent_skill_install_script(*, install_root: Path, commands: Sequence[tuple[str, ...]]) -> str:
    rendered_lines = [f"cd {shlex.quote(str(install_root))}"]
    rendered_lines.extend(" ".join(shlex.quote(part) for part in command) for command in commands)
    return "\n".join(rendered_lines) + "\n"


def run_agent_skill_install_commands(*, install_root: Path, commands: Sequence[tuple[str, ...]]) -> int:
    import os

    from stackops.utils.code import exit_then_run_shell_script, run_shell_script

    script = render_agent_skill_install_script(install_root=install_root, commands=commands)
    op_program_path_raw = os.environ.get("OP_PROGRAM_PATH")
    if op_program_path_raw is not None and not Path(op_program_path_raw).exists():
        exit_then_run_shell_script(script=script, strict=False)
    proc = run_shell_script(script=script, display_script=True, clean_env=False)
    return proc.returncode


def print_stackops_skill_install_fallback(*, error: ValueError, fallback_backend: SKILL_INSTALL_COMMAND_BACKEND) -> None:
    from rich.console import Console

    Console(stderr=True).print(
        f"[yellow]StackOps skill backend unavailable; falling back to {fallback_backend} skills CLI.[/yellow]\n[dim]{error}[/dim]"
    )


def add_skill(
    *,
    skill_name: str | None,
    group: str | None,
    agent: str | None,
    scope: SKILL_INSTALL_SCOPE,
    directory: str | None,
    reference: bool,
    backend: SKILL_INSTALL_BACKEND,
    yes: bool,
) -> int:
    install_root = resolve_agent_skill_install_root(directory=directory)
    skill_sources = {name: source for name, source in _OPEN_SOURCE_SKILL_SOURCES.items() if group is None or source.group == group}
    if not skill_sources:
        supported_groups = ", ".join(sorted({source.group for source in _OPEN_SOURCE_SKILL_SOURCES.values()}))
        raise ValueError(f"""Skill group '{group}' is not recognized. Supported groups: {supported_groups}""")
    if reference:
        reference_path = install_root.joinpath(AGENT_SKILLS_REFERENCE_FILE_NAME)
        reference_path.write_text(render_supported_agent_skills_reference(skill_sources=skill_sources), encoding="utf-8")
        print(f"Supported skill reference written to: {reference_path}")
        return 0

    agent_targets = parse_requested_skill_agent_targets(raw_value=agent)
    resolved_skill_names = (
        choose_requested_skill_names(skill_sources=skill_sources) if skill_name is None else parse_requested_skill_names(raw_value=skill_name)
    )
    if group is not None:
        for requested_skill_name in resolved_skill_names:
            source = get_agent_skill_source(skill_name=requested_skill_name)
            if source.group != group:
                raise ValueError(f"""Skill '{requested_skill_name}' belongs to group '{source.group}', not '{group}'.""")
    resolved_backend = resolve_agent_skill_install_backend(backend=backend)
    if resolved_backend == "stackops":
        from stackops.scripts.python.helpers.helpers_agents import agents_skill_stackops_backend

        try:
            results = agents_skill_stackops_backend.install_stackops_agent_skills(
                skill_names=resolved_skill_names, skill_folder_names=build_stackops_skill_folder_names(), install_root=install_root, scope=scope
            )
        except agents_skill_stackops_backend.StackopsAgentSkillBackendError as error:
            print_stackops_skill_install_fallback(error=error, fallback_backend=STACKOPS_FALLBACK_SKILL_INSTALL_BACKEND)
            resolved_backend = STACKOPS_FALLBACK_SKILL_INSTALL_BACKEND
        else:
            agents_skill_stackops_backend.print_stackops_agent_skill_install_summary(results=results)
            return 0

    commands = build_agent_skill_install_commands(
        skill_names=resolved_skill_names, agent_targets=agent_targets, scope=scope, backend=resolved_backend, yes=yes
    )
    if scope == "user" and "freehand" in agent_targets:
        from stackops.scripts.python.helpers.helpers_agents.freehand_paths import link_freehand_user_skills

        link_freehand_user_skills(home_dir=Path.home())
    return run_agent_skill_install_commands(install_root=install_root, commands=commands)
