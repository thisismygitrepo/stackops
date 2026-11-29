from datetime import date
from importlib.resources import as_file, files
from pathlib import Path
from typing import Annotated

import typer
from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_constants import INSTRUCTIONS_ACTION


def configure_second_brain(
    *, home: Path, bundled_files: dict[Path, str], overwrite: bool
) -> tuple[Path, dict[Path, INSTRUCTIONS_ACTION]]:
    second_brain_path = home.joinpath("code", "agents", "second-brain")
    second_brain_path.mkdir(parents=True, exist_ok=True)
    actions: dict[Path, INSTRUCTIONS_ACTION] = {}
    for relative_path, bundled_text in bundled_files.items():
        target_path = second_brain_path.joinpath(relative_path)
        if target_path.is_dir():
            raise IsADirectoryError(f"""Refusing to replace Second Brain instructions directory: {target_path}""")
        target_exists = target_path.exists()
        if target_exists and not overwrite:
            actions[relative_path] = "kept"
            continue
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_text(bundled_text, encoding="utf-8")
        actions[relative_path] = "overwritten" if target_exists else "created"
    return second_brain_path, actions


def config(
    overwrite: Annotated[
        bool, typer.Option("--overwrite", "-o", help="Replace existing AGENTS.md and guideline files with the bundled ones, discarding local edits.")
    ] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_report import show_second_brain_config_result

    try:
        with as_file(files("stackops.scripts.python").joinpath("second-brain")) as bundle_path:
            bundled_files = {path.relative_to(bundle_path): path.read_text(encoding="utf-8") for path in sorted(bundle_path.rglob("*.md"))}
        second_brain_path, actions = configure_second_brain(home=Path.home(), bundled_files=bundled_files, overwrite=overwrite)
    except OSError as error:
        typer.echo(f"""Could not configure Second Brain instructions: {error}""", err=True)
        raise typer.Exit(code=1) from error

    show_second_brain_config_result(second_brain_path=second_brain_path, actions=actions)


def status(
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print update records and activity as JSON.")] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_activity import read_second_brain_git_activity
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import read_second_brain_updates
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_report import show_second_brain_status

    second_brain_root =Path.home().joinpath("code", "agents", "second-brain")
    today = date.today()
    try:
        update_files = read_second_brain_updates(second_brain_root=second_brain_root)
        git_activity = read_second_brain_git_activity(second_brain_root=second_brain_root, today=today)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except (OSError, RuntimeError) as error:
        typer.echo(f"""Could not read Second Brain status: {error}""", err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        emit_agent_json({"root": second_brain_root, "today": today, "update_files": update_files, "git_activity": git_activity})
    else:
        show_second_brain_status(second_brain_root=second_brain_root, update_files=update_files, git_activity=git_activity, today=today)


def append(
    directory: Annotated[Path, typer.Argument(help="Work-item directory containing update.csv.")],
    agent: str,
    session_id: str,
    topic: str,
    actions_taken: str,
    updated_on: str,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import append_second_brain_update

    try:
        append_second_brain_update(update_path=directory / "update.csv", fields=[agent, session_id, topic, actions_taken, updated_on])
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except OSError as error:
        typer.echo(f"""Could not append Second Brain update: {error}""", err=True)
        raise typer.Exit(code=1) from error


def prune(
    apply: Annotated[bool, typer.Option("--apply", "-a", help="Delete the invalid updates shown in the preview.")] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the pruning plan or result as JSON.")] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import (
        prune_second_brain_updates,
        read_second_brain_updates,
    )
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_report import show_second_brain_prune_result

    second_brain_root = Path.home().joinpath("code", "agents", "second-brain")
    try:
        update_files = read_second_brain_updates(second_brain_root=second_brain_root)
        removed_rows = prune_second_brain_updates(update_files=update_files, apply=apply)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except OSError as error:
        typer.echo(f"""Could not prune Second Brain updates: {error}""", err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        emit_agent_json({
            "root": second_brain_root,
            "applied": apply,
            "removed_rows": {str(path): count for path, count in removed_rows.items()},
            "scanned_file_count": len(update_files),
        })
        return
    show_second_brain_prune_result(
        second_brain_root=second_brain_root,
        removed_rows=removed_rows,
        scanned_file_count=len(update_files),
        apply=apply,
    )


def get_app() -> typer.Typer:
    second_brain_app = typer.Typer(
        help="Second Brain commands", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    second_brain_app.command(
        name="init",
        no_args_is_help=False,
        short_help="📝 <i> Install instructions; --overwrite replaces existing",
        help="Install the bundled AGENTS.md and the guideline files it points to under ~/code/agents/second-brain. Existing files are kept unless --overwrite is set.",
    )(config)
    second_brain_app.command(name="i", no_args_is_help=False, hidden=True)(config)
    second_brain_app.command(
        name="append",
        short_help="➕ <a> Append one update to the CSV",
        help="Append one update and create the CSV with its header if needed.",
    )(append)
    second_brain_app.command(name="a", hidden=True)(append)
    second_brain_app.command(name="status", no_args_is_help=False, short_help="📊 <s> Show Second Brain statistics and invalid updates")(status)
    second_brain_app.command(name="s", no_args_is_help=False, hidden=True)(status)
    second_brain_app.command(name="prune", no_args_is_help=False, short_help="🧹 <p> Preview invalid updates; --apply deletes them")(prune)
    second_brain_app.command(name="p", no_args_is_help=False, hidden=True)(prune)
    return second_brain_app
