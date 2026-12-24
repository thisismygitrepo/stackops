from pathlib import Path
import re
from typing import Final, Literal, TypeAlias

import yaml

from stackops.scripts.python.helpers.helpers_agents.agents_run_prompt_catalog import PromptCatalogEntry, collect_prompt_catalog
from stackops.scripts.python.helpers.helpers_agents.agents_skill_impl import (
    AGENT_SKILL_PREVIEW_SIZE_PERCENT,
    parse_requested_skill_names,
    resolve_agent_skill_install_root,
)
from stackops.scripts.python.helpers.helpers_agents.agents_skill_stackops_backend import SKILL_FILE_NAME

PROMPT_SKILL_SCOPE: TypeAlias = Literal["workspace", "user"]
PROMPT_SKILL_DIRECTORIES: Final[tuple[tuple[str, str], ...]] = ((".agents", "skills"), (".claude", "skills"))
SKILL_NAME_PATTERN: Final[re.Pattern[str]] = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
SKILL_NAME_MAX_LENGTH: Final[int] = 64
SKILL_DESCRIPTION_MAX_LENGTH: Final[int] = 1024
FRONTMATTER_LINE_WIDTH: Final[int] = 10_000


def prompt_skill_name(*, prompt_name: str) -> str:
    split_acronyms = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1-\2", prompt_name)
    split_words = re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", split_acronyms)
    skill_name = re.sub(r"[^a-z0-9]+", "-", split_words.lower()).strip("-")
    if len(skill_name) > SKILL_NAME_MAX_LENGTH or SKILL_NAME_PATTERN.fullmatch(skill_name) is None:
        raise ValueError(f"""Prompt '{prompt_name}' does not give a valid skill name (got '{skill_name}'): lowercase letters, digits and hyphens, at most {SKILL_NAME_MAX_LENGTH} characters.""")
    return skill_name


def render_prompt_skill(*, skill_name: str, entry: PromptCatalogEntry) -> str:
    if entry.description is None:
        raise ValueError(f"""Prompt '{entry.name}' in {entry.path} has no description, and a skill needs one. Add a `description:` to it.""")
    if len(entry.description) > SKILL_DESCRIPTION_MAX_LENGTH:
        raise ValueError(f"""Prompt '{entry.name}' in {entry.path} has a description longer than {SKILL_DESCRIPTION_MAX_LENGTH} characters, the limit for a skill.""")
    frontmatter = yaml.safe_dump(
        {"name": skill_name, "description": entry.description, "disable-model-invocation": True}, sort_keys=False, allow_unicode=True, width=FRONTMATTER_LINE_WIDTH
    )
    return f"""---\n{frontmatter}---\n\n{entry.text.strip()}\n"""


def choose_prompt_names(*, entries: dict[str, PromptCatalogEntry]) -> tuple[str, ...]:
    from stackops.utils.options_utils import tv_options

    names_by_label = {f"""{entry.source}:{entry.group or "(ungrouped)"}:{name}""": name for name, entry in entries.items()}
    selection = tv_options.choose_from_dict_with_preview(
        options_to_preview_mapping={label: entries[name].text for label, name in names_by_label.items()},
        extension="md",
        multi=True,
        preview_size_percent=AGENT_SKILL_PREVIEW_SIZE_PERCENT,
    )
    if len(selection) == 0:
        raise ValueError("Selection cancelled for prompt skills")
    return tuple(names_by_label[label] for label in selection)


def add_prompt_skills(*, prompt_names: str | None, group: str | None, scope: PROMPT_SKILL_SCOPE, directory: str | None) -> None:
    from rich import box
    from rich.console import Console
    from rich.table import Table

    from stackops.utils.accessories import get_repo_root

    catalog = collect_prompt_catalog(prompts_yaml_path=None, source="all", group=group)
    entries: dict[str, PromptCatalogEntry] = {}
    for entry in catalog.prompts:
        entries.setdefault(entry.name, entry)
    if len(entries) == 0:
        group_note = "" if group is None else f""" in group '{group}'"""
        searched = ", ".join(str(source.path) for source in catalog.sources)
        raise ValueError(f"""No saved prompts found{group_note}. Searched: {searched}""")

    chosen_names = choose_prompt_names(entries=entries) if prompt_names is None else parse_requested_skill_names(raw_value=prompt_names)
    unknown_names = [name for name in chosen_names if name not in entries]
    if len(unknown_names) > 0:
        raise ValueError(f"""Unknown prompt names: {", ".join(unknown_names)}. Saved prompts: {", ".join(entries)}""")

    rendered: dict[str, tuple[str, str]] = {}
    for prompt_name in chosen_names:
        skill_name = prompt_skill_name(prompt_name=prompt_name)
        if skill_name in rendered:
            raise ValueError(f"""Prompts '{rendered[skill_name][0]}' and '{prompt_name}' both become the skill '{skill_name}'. Rename one of them.""")
        rendered[skill_name] = (prompt_name, render_prompt_skill(skill_name=skill_name, entry=entries[prompt_name]))

    match scope:
        case "user":
            target_root = Path.home()
        case "workspace":
            install_root = resolve_agent_skill_install_root(directory=directory)
            target_root = get_repo_root(install_root) or install_root

    table = Table(title="Prompt Skills", box=box.SIMPLE_HEAVY, header_style="bold cyan", expand=False)
    table.add_column("Prompt", style="bold")
    table.add_column("Skill")
    table.add_column("Source", overflow="fold")
    table.add_column("Written to", overflow="fold")
    for skill_name, (prompt_name, content) in rendered.items():
        skill_files = [target_root.joinpath(*parts, skill_name, SKILL_FILE_NAME) for parts in PROMPT_SKILL_DIRECTORIES]
        for skill_file in skill_files:
            skill_file.parent.mkdir(parents=True, exist_ok=True)
            skill_file.write_text(content, encoding="utf-8")
        table.add_row(prompt_name, skill_name, str(entries[prompt_name].path), "\n".join(str(skill_file) for skill_file in skill_files))
    console = Console()
    console.print(table)
    console.print("Invoke one with /<skill> in Claude Code or $<skill> in Codex. Run this again after editing a prompt to refresh its skill.")
