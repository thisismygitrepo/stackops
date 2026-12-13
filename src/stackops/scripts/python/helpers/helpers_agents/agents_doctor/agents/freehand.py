from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_doctor.hooks.paths import permitted_resource_path
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorAgentDefinition, DoctorContext, DoctorOrigin, DoctorResource
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.standard import DoctorPathCandidate, collect_standard_resources
from stackops.scripts.python.helpers.helpers_agents.freehand_paths import resolve_freehand_home


def collect(*, context: DoctorContext) -> tuple[DoctorResource, ...]:
    freehand_home = resolve_freehand_home(home_dir=context.home_directory)
    configurations = (
        DoctorPathCandidate("config.json", "global", freehand_home / "config.json", "Freehand user settings, hooks and MCP servers", True, is_mcp=True),
    )
    instructions: list[DoctorPathCandidate] = [
        DoctorPathCandidate("AGENTS.md", "global", freehand_home / "AGENTS.md", "Freehand user guidance", False, is_mcp=False),
    ]
    for directory in context.ancestor_directories:
        instruction_path = next(
            (
                directory / name
                for name in ("AGENTS.md", "CLAUDE.md")
                if permitted_resource_path(path=directory / name, home_directory=context.home_directory) and (directory / name).is_file()
            ),
            directory / "AGENTS.md",
        )
        instructions.append(
            DoctorPathCandidate(instruction_path.name, "local", instruction_path, "Freehand project guidance, loaded in a trusted folder", True, is_mcp=False)
        )
    # Freehand looks for project skills in the repository root and the working directory only, and has no shared user skill folder.
    project_directories = tuple(dict.fromkeys((context.project_root, context.working_directory)))
    skill_roots: tuple[tuple[DoctorOrigin, Path, str], ...] = (
        ("global", freehand_home / "skills", "Freehand user skill"),
        *(("local", directory / ".agents/skills", "shared project skill, loaded in a trusted folder") for directory in project_directories),
        *(("local", directory / ".freehand/skills", "Freehand project skill, loaded in a trusted folder") for directory in project_directories),
    )
    return collect_standard_resources(
        configurations=configurations,
        instructions=instructions,
        instruction_roots=(),
        skill_roots=skill_roots,
        plugin_roots=(),
        plugin_patterns=(),
    )


DEFINITION = DoctorAgentDefinition(
    agent="freehand",
    display_name="Freehand",
    executable="freehand",
    version_arguments=("--version",),
    support_level="standard",
    collector=collect,
    notes=(
        "Reports Freehand settings, MCP servers, AGENTS.md/CLAUDE.md guidance, and skills; "
        "hooks in config.json and the Markdown commands under commands/ require manual inspection. "
        "Project guidance and project skills load only in a folder trusted under projects in config.json.",
    ),
)
