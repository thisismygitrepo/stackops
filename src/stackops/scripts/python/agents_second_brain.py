from datetime import date
from pathlib import Path
from typing import Annotated

import typer
from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import SECOND_BRAIN_PATH_HELP


def init(
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
    overwrite: Annotated[
        bool,
        typer.Option(
            "--overwrite", "-o",
            help="Also replace a managed file, and the StackOps part of AGENTS.md, that was changed here. Text outside the markers is never touched.",
        ),
    ] = False,
    check: Annotated[bool, typer.Option("--check", "-c", help="Report what a run would do and change nothing.")] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the result as JSON.")] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instruction_models import InstructionsReport
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instructions import inspect_instructions
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_record import RecordProblem
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    try:
        report = inspect_instructions(second_brain_root=resolve_second_brain_root(path=path), overwrite=overwrite, apply=not check, today=date.today())
    except (OSError, UnicodeDecodeError) as error:
        typer.echo(f"""Could not configure Second Brain instructions: {error}""", err=True)
        raise typer.Exit(code=1) from error
    match report:
        case RecordProblem():
            typer.echo(report.message, err=True)
            raise typer.Exit(code=1)
        case InstructionsReport():
            if json_output:
                emit_agent_json(report)
            else:
                from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_init_report import show_instructions_report

                show_instructions_report(report=report)
            needs_repair = any(item.action == "refused" for item in report.items) or any(migration.action == "failed" for migration in report.migrations)
            if report.applied and needs_repair:
                raise typer.Exit(code=1)


def status(
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print update records and activity as JSON.")] = False,
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
) -> None:
    from dataclasses import fields

    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_activity import read_second_brain_git_activity
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import count_alerts
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instruction_models import InstructionsReport
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instructions import inspect_instructions
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_record import RecordProblem
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import read_second_brain_updates
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_report import show_second_brain_status
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    second_brain_root = resolve_second_brain_root(path=path)
    today = date.today()
    try:
        update_files = read_second_brain_updates(second_brain_root=second_brain_root)
        git_activity = read_second_brain_git_activity(second_brain_root=second_brain_root, today=today)
        instructions = inspect_instructions(second_brain_root=second_brain_root, overwrite=False, apply=False, today=today)
        alert_counts = count_alerts(second_brain_root=second_brain_root)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except (OSError, RuntimeError) as error:
        typer.echo(f"""Could not read Second Brain status: {error}""", err=True)
        raise typer.Exit(code=1) from error

    match instructions:
        case RecordProblem():
            typer.echo(instructions.message, err=True)
            raise typer.Exit(code=1)
        case InstructionsReport():
            if json_output:
                emit_agent_json({
                    "root": second_brain_root,
                    "today": today,
                    "update_files": update_files,
                    "git_activity": git_activity,
                    "instructions": {field.name: getattr(instructions, field.name) for field in fields(instructions) if field.name != "root"},
                    "alerts": alert_counts,
                })
            else:
                show_second_brain_status(
                    second_brain_root=second_brain_root, update_files=update_files, git_activity=git_activity, today=today,
                    instructions=instructions, alert_counts=alert_counts,
                )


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
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import (
        prune_second_brain_updates,
        read_second_brain_updates,
    )
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_report import show_second_brain_prune_result
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    second_brain_root = resolve_second_brain_root(path=path)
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
            "removed_rows": {str(update_path): count for update_path, count in removed_rows.items()},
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
    from stackops.scripts.python import agents_second_brain_alert

    second_brain_app = typer.Typer(
        help="Second Brain commands", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    second_brain_app.command(
        name="init",
        no_args_is_help=False,
        short_help="📝 <i> Install or update the instructions; your own text is kept",
        help=(
            "Install or update the files StackOps ships to the Second Brain: the guidelines, and the part of AGENTS.md between the two StackOps "
            "marker lines. Text outside the markers and files changed here are kept unless --overwrite is set."
        ),
    )(init)
    second_brain_app.command(name="i", no_args_is_help=False, hidden=True)(init)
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
    second_brain_app.add_typer(agents_second_brain_alert.get_app(), name="alert", help="🚨 <A> Record, list and close alerts")
    second_brain_app.add_typer(agents_second_brain_alert.get_app(), name="A", help="Record, list and close alerts", hidden=True)
    return second_brain_app
