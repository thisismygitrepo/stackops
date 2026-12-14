import json
from typing import Annotated

import typer

from stackops.scripts.python.helpers.helpers_devops.routines_constants import ROUTINES_HELP, RoutineKind
from stackops.utils.cli_utils.alias_markers import apply_alias_markers
from stackops.utils.cli_utils.ordered_group import ordered_group


def setup_routines() -> None:
    import shutil
    from pathlib import Path

    from stackops.scripts.python.helpers.helpers_devops.routines_constants import DAGU_PROGRAM
    from stackops.scripts.python.helpers.helpers_devops.routines_standing import describe_routines_standing, read_routines_standing
    from stackops.utils.installer_utils.installer_cli import install_if_missing

    if shutil.which(DAGU_PROGRAM) is None:
        typer.echo("⏳ Dagu is not installed. Installing it...")
        if not install_if_missing(which=DAGU_PROGRAM, binary_name=None, verbose=False):
            typer.echo("Routines are not set up: Dagu could not be installed. `devops software install dagu` shows what went wrong.", err=True)
            raise typer.Exit(1)
    standing = read_routines_standing()
    if standing["folder"] == "absent":
        Path(standing["workflow_folder"]).mkdir(parents=True)
        standing = read_routines_standing()
    for line in describe_routines_standing(standing=standing):
        typer.echo(line)


def routines_status(
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the standing as JSON.")] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_devops.routines_standing import describe_routines_standing, read_routines_standing

    standing = read_routines_standing()
    if json_output:
        typer.echo(json.dumps(standing, indent=2))
        return
    for line in describe_routines_standing(standing=standing):
        typer.echo(line)


def new_routine(
    ctx: typer.Context,
    name: Annotated[str, typer.Argument(help="Name of the routine. Its workflow file is NAME.yaml in Dagu's workflow folder.")],
    kind: Annotated[
        RoutineKind,
        typer.Option(
            "--kind",
            "-k",
            help="What the routine runs: a saved prompt (through `agents run-prompt`), one of your scripts, or a terminal layout of your dotfiles.",
        ),
    ] = "prompt",
    target: Annotated[str | None, typer.Option("--target", "-t", help="The prompt or layout to run, by name, or the script, by name or file path as `devops scripts run` takes it. Defaults to NAME.")] = None,
    schedule: Annotated[
        str | None,
        typer.Option(
            "--schedule",
            "-s",
            help='When it runs: a cron expression such as "30 7 * * 1-5", or a word such as @daily or "@every 2h". Without it the starter has no schedule and only runs when started by hand.',
        ),
    ] = None,
    any_machine: Annotated[
        bool, typer.Option("--any-machine", "-a", help="Leave out the guard that keeps the routine to this machine, so it runs on every machine that reads the file."),
    ] = False,
) -> None:
    from stackops.scripts.python.helpers.helpers_devops.routines_constants import START_HINT
    from stackops.scripts.python.helpers.helpers_devops.routines_new import RoutineFailure, write_routine
    from stackops.scripts.python.helpers.helpers_devops.routines_standing import read_routines_standing

    wanted = name if target is None else target
    if kind == "script":
        from stackops.scripts.python.helpers.helpers_devops.script_resolution import resolve_script

        wanted = str(resolve_script(ctx=ctx, name=wanted, source="all", interactive=False, allow_dynamic=False))
    result = write_routine(name=name, kind=kind, target=wanted, schedule=schedule, any_machine=any_machine)
    match result:
        case RoutineFailure():
            typer.echo(f"""Routine not written: {result.message}""", err=True)
            raise typer.Exit(1)
        case _:
            typer.echo(f"""✅ Routine {name} written: {result.path}""")
            typer.echo(f"""   Runs:  {result.command}""")
            typer.echo(f"""   When:  {result.schedule}""" if result.schedule is not None else """   When:  not scheduled yet. Set `schedule:` in the file.""")
            if result.machine is None:
                typer.echo("""   Where: on every machine that reads the file and runs Dagu.""")
            else:
                typer.echo(f"""   Where: on this machine only ({result.machine}). The file says so in `preconditions:`.""")
            typer.echo(f"""   Try it now with `dagu start {name}`. Running, stopping and history are Dagu's own commands and web page.""")
            if not read_routines_standing()["scheduler_pids"]:
                typer.echo("""⚠️  Dagu is not running, so the routine does not run when its time comes.""")
                typer.echo(f"""   {START_HINT}""")


def routines_path() -> None:
    from stackops.scripts.python.helpers.helpers_devops.routines_standing import workflow_folders

    workflow_folder, dotfiles_folder = workflow_folders()
    typer.echo(json.dumps({"workflow_folder": str(workflow_folder), "dotfiles_folder": str(dotfiles_folder)}, indent=2))


def get_app() -> typer.Typer:
    app = typer.Typer(
        cls=ordered_group(("setup", "status", "new", "path")),
        help=ROUTINES_HELP,
        no_args_is_help=True,
        add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    app.command("setup", help="🧰 <s> Install Dagu if it is missing and create its workflow folder. Does not start Dagu.")(setup_routines)
    app.command("s", hidden=True)(setup_routines)
    app.command("status", help="📊 <t> Show whether Dagu is installed and running, where its workflow folder stands, and the routines in it.")(routines_status)
    app.command("t", hidden=True)(routines_status)
    app.command("new", no_args_is_help=True, help="🆕 <n> Write a starter workflow file that runs a prompt, a script or a layout.")(new_routine)
    app.command("n", no_args_is_help=True, hidden=True)(new_routine)
    app.command("path", help="📍 <p> Print the workflow folder and its place in the dotfiles as JSON.")(routines_path)
    app.command("p", hidden=True)(routines_path)
    return apply_alias_markers(app)
