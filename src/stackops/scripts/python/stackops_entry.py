"""Fast-loading CLI entry point using lazy imports.

Submodules are only imported when their commands are actually invoked, not at startup.
This makes `stackops --help` much faster by avoiding loading heavy dependencies.
"""
from stackops.utils.cli_utils.standard_streams import use_utf8_standard_streams
from stackops.utils.schemas.config.migration_until_2028_01_json_to_yaml import migrate_stackops_config_json_to_yaml
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH
from collections.abc import Callable
from typing import Annotated, override

import typer
from typer._click import Context
from typer.core import TyperCommand
from stackops.scripts.python.enums import BACKENDS_LOOSE
from stackops.scripts.python.helpers.helpers_webui.constants import DEFAULT_HOST, DEFAULT_PORT
from stackops.utils.cli_utils.alias_markers import apply_alias_markers


class _ForwardArgsCommand(TyperCommand):
    @override
    def parse_args(self, ctx: Context, args: list[str]) -> list[str]:
        # The leaf owns every token, including a leading "--".
        ctx.args = args
        return args


def _run_nested_app(ctx: typer.Context, app_factory: Callable[[], typer.Typer]) -> None:
    nested_app = apply_alias_markers(app_factory())
    nested_result: object = nested_app(ctx.args, prog_name=ctx.command_path, standalone_mode=not ctx.args)
    if isinstance(nested_result, int):
        raise typer.Exit(code=nested_result)


def fire(ctx: typer.Context) -> None:
    from stackops.scripts.python.fire_jobs import get_app as get_app_fire

    _run_nested_app(ctx, get_app_fire)


def preview(
    ctx: typer.Context,
    path: Annotated[str, typer.Argument(help="path of file to read.")] = ".",
    project_path: Annotated[str | None, typer.Option("--project", "-p", help="specify uv project to use")] = None,
    uv_with: Annotated[str | None, typer.Option("--uv-with", "-w", help="specify uv with packages to use")] = None,
    backend: Annotated[BACKENDS_LOOSE | None, typer.Option("--backend", "-b", help="specify the backend to use")] = None,
    interactive: Annotated[bool, typer.Option("--interactive", "-i", help="select the backend interactively")] = False,
    profile: Annotated[str | None, typer.Option("--profile", "-r", help="ipython profile to use, defaults to default profile.")] = None,
    stackops_project: Annotated[bool, typer.Option("--self", "-s", help="specify stackops project to use.")] = False,
    frozen: Annotated[bool, typer.Option("--frozen", "-f", help="freeze the environment (no package changes allowed)")] = False,
    non_interactive: Annotated[bool, typer.Option("--non-interactive", "-N", help="Disable interactive backends; use --backend preview.")] = False,
) -> None:
    """Preview files and launch reader backends."""
    from stackops.scripts.python.preview import preview as preview_impl
    preview_impl(
        ctx=ctx,
        path=path,
        project_path=project_path,
        uv_with=uv_with,
        backend=backend,
        interactive=interactive,
        profile=profile,
        stackops_project=stackops_project,
        frozen=frozen,
        non_interactive=non_interactive,
    )


def devops(ctx: typer.Context) -> None:
    """🔧 <d> DevOps related commands."""
    from stackops.scripts.python.devops import get_app as get_app_devops

    _run_nested_app(ctx, get_app_devops)


def cloud(ctx: typer.Context) -> None:
    """⛅ <c> Cloud management commands."""
    from stackops.scripts.python.cloud import get_app as get_app_cloud

    _run_nested_app(ctx, get_app_cloud)


def terminal(ctx: typer.Context) -> None:
    """📟 <t> Terminal and layout management."""
    from stackops.scripts.python.terminal import get_app as get_app_terminal

    _run_nested_app(ctx, get_app_terminal)


def agents(ctx: typer.Context) -> None:
    """🤖 <a> AI Agents management commands."""
    from stackops.scripts.python.agents import get_app as get_app_agents

    _run_nested_app(ctx, get_app_agents)


def utils(ctx: typer.Context) -> None:
    """🧰 <u> Utility commands."""
    from stackops.scripts.python.utils import get_app as get_app_utils

    _run_nested_app(ctx, get_app_utils)


def seek(ctx: typer.Context) -> None:
    """🔎 <s> Search across files, text matches, and code symbols."""
    from stackops.scripts.python.seek import get_app as get_app_seek

    _run_nested_app(ctx, get_app_seek)


def webui(
    host: Annotated[str, typer.Option("--host", "-H", help="Interface to listen on. Keep the loopback default unless you trust the network.")] = DEFAULT_HOST,
    port: Annotated[int | None, typer.Option("--port", "-p", min=0, max=65535, help=f"Port to listen on; 0 picks a free port. Defaults to {DEFAULT_PORT} when it is free, otherwise a free port.")] = None,
    no_browser: Annotated[bool, typer.Option("--no-browser", "-n", help="Print the access link without opening it in the browser.")] = False,
    # Switcher hook: the two commands the web UI's machine switcher runs, on the machine being opened and in its own activity terminal
    # (`helpers_webui/other_machines_kept.py`, `other_machines_terminal.py`). Each takes one word made by the switcher; neither is for typing by hand.
    opened_from: Annotated[str | None, typer.Option("--opened-from", "-o", hidden=True, help="For the web UI's machine switcher, on the machine being opened: find or start the web UI that outlives the SSH connection, print its access link, and stay until the connection ends.")] = None,
    sign_in_to: Annotated[str | None, typer.Option("--sign-in-to", "-s", hidden=True, help="For the web UI's machine switcher: run the SSH connection to another machine in this terminal, where its questions can be answered.")] = None,
) -> None:
    """🌐 <w> Web UI for commands, dashboards, and terminals."""
    if opened_from is not None:
        from stackops.scripts.python.helpers.helpers_webui.other_machines_kept import attach_kept_server

        raise typer.Exit(code=attach_kept_server(marker=opened_from))
    if sign_in_to is not None:
        from stackops.scripts.python.helpers.helpers_webui.other_machines_terminal import run_terminal_ssh

        raise typer.Exit(code=run_terminal_ssh(marker=sign_in_to))
    from stackops.scripts.python.helpers.helpers_webui.cli_webui import webui as webui_impl
    from stackops.utils.cli_utils.interaction import is_interactive

    webui_impl(host=host, port=port, open_browser=not no_browser and is_interactive())


def cli(
    ctx: typer.Context,
    version: Annotated[bool, typer.Option("--version", "-V", is_eager=True, help="Show the StackOps version and exit.")] = False,
    skill: Annotated[bool, typer.Option("--skill", "-s", is_eager=True, help="Print the agent usage guide and its folder, then exit.")] = False,
    non_interactive: Annotated[bool, typer.Option("--non-interactive", "-N", help="Never prompt or open pickers/editors, including in a terminal.")] = False,
) -> None:
    from stackops.utils.cli_utils.interaction import configure_interaction

    configure_interaction(ctx=ctx, non_interactive=non_interactive)
    if version:
        from stackops.version import get_stackops_version

        typer.echo(f"""StackOps {get_stackops_version()}""")
        raise typer.Exit()
    if skill:
        from stackops.scripts.python.helpers.helpers_agents.agents_skill_stackops_backend import (
            SKILL_FILE_NAME,
            STACKOPS_SKILL_FOLDER_NAME,
            resolve_stackops_agent_skill_source_root,
        )

        skill_directory = resolve_stackops_agent_skill_source_root(source_root=None).joinpath(STACKOPS_SKILL_FOLDER_NAME)
        typer.echo(f"""Skill folder: {skill_directory}""")
        typer.echo()
        typer.echo(skill_directory.joinpath(SKILL_FILE_NAME).read_text(encoding="utf-8"), nl=False)
        raise typer.Exit()


def get_app() -> typer.Typer:
    app = typer.Typer(
        help="StackOps CLI - Manage your machine configurations and workflows", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    app.callback(invoke_without_command=True)(cli)

    ctx_settings: dict[str, object] = {"allow_extra_args": True, "allow_interspersed_args": False, "ignore_unknown_options": True, "help_option_names": []}

    app.command(name="devops", help="🔧 <d> DevOps related commands", context_settings=ctx_settings)(devops)
    app.command(name="d", hidden=True, context_settings=ctx_settings)(devops)
    app.command(name="cloud", help="⛅ <c> Cloud management commands", context_settings=ctx_settings)(cloud)
    app.command(name="c", hidden=True, context_settings=ctx_settings)(cloud)
    app.command(name="terminal", help="📟 <t> Terminal and layout management", context_settings=ctx_settings)(terminal)
    app.command(name="t", hidden=True, context_settings=ctx_settings)(terminal)
    app.command(name="agents", help="🤖 <a> AI Agents management commands", context_settings=ctx_settings)(agents)
    app.command(name="a", hidden=True, context_settings=ctx_settings)(agents)
    app.command(name="utils", help="🧰 <u> Utility commands", context_settings=ctx_settings)(utils)
    app.command(name="u", hidden=True, context_settings=ctx_settings)(utils)
    app.command(name="seek", help="🔎 <s> Search across files, text matches, and code symbols", cls=_ForwardArgsCommand, add_help_option=False)(seek)
    app.command(name="s", hidden=True, cls=_ForwardArgsCommand, add_help_option=False)(seek)

    app.command(name="fire", help="🔥 <f> Fire and manage jobs", context_settings=ctx_settings)(fire)
    app.command(name="f", hidden=True, context_settings=ctx_settings)(fire)
    app.command("preview", no_args_is_help=False, help="👀 <p> Preview files and launch reader backends")(preview)
    app.command("p", no_args_is_help=False, hidden=True)(preview)
    app.command("webui", no_args_is_help=False, help="🌐 <w> Web UI for commands, dashboards, and terminals")(webui)
    app.command("w", no_args_is_help=False, hidden=True)(webui)

    return apply_alias_markers(app)


def main() -> None:
    use_utf8_standard_streams()
    migrate_stackops_config_json_to_yaml(config_path=DOTFILES_STACKOPS_CONFIG_PATH)
    app = get_app()
    app()


if __name__ == "__main__":
    main()
