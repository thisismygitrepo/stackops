 

from pathlib import Path
from typing import Annotated, Literal, TypeAlias, get_args

import typer


PlotlyView: TypeAlias = Literal["sunburst", "treemap", "icicle"]
RunActionLoose: TypeAlias = Literal["type", "t", "run", "r", "print", "p"]


def resolve_uv_context(*, local_uv_with: list[str] | None, external_uv_with: list[str]) -> tuple[list[str] | None, str | None]:
    from stackops.utils.source_of_truth import STACKOPS_REPO_DIR

    if STACKOPS_REPO_DIR.exists():
        return local_uv_with, str(STACKOPS_REPO_DIR)

    from stackops.utils.ssh_utils.abc import STACKOPS_REQUIREMENT

    return [STACKOPS_REQUIREMENT, *external_uv_with], None


def tree(
    no_show_help: Annotated[bool, typer.Option("--no-show-help", "-H", help="Hide help text in labels")] = False,
    show_aliases: Annotated[bool, typer.Option("--show-aliases", "-a", help="Include aliases in labels")] = False,
    max_depth: Annotated[int | None, typer.Option("--max-depth", "-d", min=0, help="Limit depth of the tree")] = None,
) -> None:
    """Render a rich tree view in the terminal."""
    def func(show_help: bool, show_aliases: bool, max_depth: int | None) -> None:
        from stackops.scripts.python.graph.visualize.rich_tree import render_tree

        render_tree(show_help=show_help, show_aliases=show_aliases, max_depth=max_depth)

    from stackops.utils.code import get_shell_script_running_lambda_function, exit_then_run_shell_script

    uv_with, uv_project_dir = resolve_uv_context(local_uv_with=[], external_uv_with=[])

    shell_script, _pyfile = get_shell_script_running_lambda_function(
        lambda: func(
            show_help=not no_show_help,
            show_aliases=show_aliases,
            max_depth=max_depth,
        ),
        uv_with=uv_with,
        uv_project_dir=uv_project_dir,
    )
    exit_then_run_shell_script(str(shell_script), strict=False)


def dot(
    output: Annotated[Path | None, typer.Option("--output", "-o", help="Write DOT output to a file")] = None,
    no_include_help: Annotated[bool, typer.Option("--no-include-help", "-H", help="Hide help text in labels")] = False,
    max_depth: Annotated[int | None, typer.Option("--max-depth", "-d", help="Limit depth of the graph")] = None,
) -> None:
    """Export the graph as Graphviz DOT."""
    from stackops.scripts.python.graph.visualize.dot_export import render_dot

    dot_text = render_dot(max_depth=max_depth, include_help=not no_include_help)
    if output is None:
        typer.echo(dot_text)
    else:
        output.write_text(dot_text, encoding="utf-8")
        typer.echo(f"""Wrote {output}""", err=True)


def chart(
    view: Annotated[
        PlotlyView,
        typer.Argument(help=f"""Plotly chart view. Choose from {", ".join(get_args(PlotlyView))}."""),
    ] = "sunburst",
    output: Annotated[Path | None, typer.Option("--output", "-o", help="Write HTML or image output")] = None,
    max_depth: Annotated[int | None, typer.Option("--max-depth", "-d", min=0, help="Limit depth of the graph")] = None,
    template: Annotated[str, typer.Option("--template", "-t", help="Plotly template name")] = "plotly_dark",
    height: Annotated[int, typer.Option("--height", "-H", help="Image height (for static output)")] = 900,
    width: Annotated[int, typer.Option("--width", "-w", help="Image width (for static output)")] = 1200,
) -> None:
    """Render a Plotly hierarchy chart."""
    from stackops.scripts.python.graph.visualize.plotly_views import use_render_plotly

    uv_with, uv_project_dir = resolve_uv_context(local_uv_with=None, external_uv_with=[])

    use_render_plotly(
        view=view,
        output=str(output) if output else None,
        height=height,
        width=width,
        template=template,
        max_depth=max_depth,
        path=None,
        uv_with=uv_with,
        uv_project_dir=uv_project_dir,
    )


def navigate() -> None:
    """📚 NAVIGATE command structure with TUI"""
    from stackops.utils.cli_utils.interaction import require_interactive

    require_interactive("CLI navigator; use search --json for command discovery")
    def func() -> None:
        from stackops.scripts.python.graph.visualize.helpers_navigator.devops_navigator import main as main_devops_navigator
        main_devops_navigator()
    from stackops.utils.code import get_shell_script_running_lambda_function, exit_then_run_shell_script
    uv_with, uv_project_dir = resolve_uv_context(local_uv_with=["textual"], external_uv_with=["textual"])
    shell_script, _pyfile = get_shell_script_running_lambda_function(lambda: func(),  # pylint: disable=unnecessary-lambda  # The helper parses the lambda's call expression.
            uv_with=uv_with, uv_project_dir=uv_project_dir)
    exit_then_run_shell_script(str(shell_script), strict=False)


def search(
    query: Annotated[str, typer.Argument(help="Case-insensitive search terms for command names, descriptions, and source paths; omit to list all.")] = "",
    graph_path: Annotated[Path | None, typer.Option("--graph-path", "-g", help="Path to cli_graph.json")] = None,
    json_output: Annotated[
        bool,
        typer.Option("--json", "-j", help="Print all matching entries as a JSON array without prompts or a picker."),
    ] = False,
    non_interactive: Annotated[bool, typer.Option("--non-interactive", "-N", help="List matching commands without opening a picker.")] = False,
) -> None:
    from stackops.scripts.python.graph.visualize.graph_paths import DEFAULT_GRAPH_PATH
    from stackops.scripts.python.graph.visualize.cli_graph_search import search_cli_graph

    try:
        return_code = search_cli_graph(
            graph_path=graph_path if graph_path is not None else DEFAULT_GRAPH_PATH,
            query=query, json_output=json_output, non_interactive=non_interactive,
        )
    except (OSError, ValueError) as error:
        typer.echo(f"""Search failed: {error}""", err=True)
        raise typer.Exit(code=1) from error
    if return_code != 0:
        raise typer.Exit(code=return_code)


def reference(
    json_output: Annotated[
        bool, typer.Option("--json", "-j", help="Print paths, aliases, which commands only read, and which options run a shell line, as JSON.")
    ] = False,
    graph_path: Annotated[Path | None, typer.Option("--graph-path", "-g", help="Path to cli_graph.json")] = None,
) -> None:
    from stackops.scripts.python.graph.visualize.cli_graph_reference import render_reference
    from stackops.scripts.python.graph.visualize.graph_paths import DEFAULT_GRAPH_PATH
    from stackops.version import get_stackops_version

    try:
        text = render_reference(
            graph_path=graph_path if graph_path is not None else DEFAULT_GRAPH_PATH, version=get_stackops_version(), json_output=json_output
        )
    except (OSError, ValueError) as error:
        typer.echo(f"""Reference failed: {error}""", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(text, nl=json_output)


def run(
    query: Annotated[str, typer.Argument(help="Case-insensitive search terms to narrow the command picker; omit to list all.")] = "",
    action: Annotated[
        RunActionLoose,
        typer.Option("--action", "-a", help="What to do with the built command: type = pre-type it in your shell prompt, run = execute it now, print = print it to stdout."),
    ] = "type",
    skip_prompts: Annotated[
        bool, typer.Option("--skip-prompts", "-s", help="Skip the argument and option prompts and use the bare command.")
    ] = False,
    graph_path: Annotated[Path | None, typer.Option("--graph-path", "-g", help="Path to cli_graph.json")] = None,
) -> None:
    from stackops.scripts.python.graph.visualize.graph_paths import DEFAULT_GRAPH_PATH
    from stackops.scripts.python.graph.visualize.cli_graph_execute import run_cli_graph

    try:
        return_code = run_cli_graph(
            graph_path=graph_path if graph_path is not None else DEFAULT_GRAPH_PATH,
            query=query, action=action, skip_prompts=skip_prompts,
        )
    except (OSError, ValueError) as error:
        typer.echo(f"""Run failed: {error}""", err=True)
        raise typer.Exit(code=1) from error
    if return_code != 0:
        raise typer.Exit(code=return_code)


def get_app() -> typer.Typer:
    cli_app = typer.Typer(
        help="🧭 <g> Visualize the StackOps CLI graph in multiple formats.",
        no_args_is_help=True,
        add_help_option=True,
        add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    cli_app.command(name="search", no_args_is_help=False, help="🔎 <s> Search CLI graph entries and show the selected command summary.")(search)
    cli_app.command(name="s", no_args_is_help=False, help="Search CLI graph entries and show the selected command summary.", hidden=True)(search)
    cli_app.command(name="reference", no_args_is_help=False, help="📖 <f> Print every command with its arguments and options as one text, for an agent to read.")(reference)
    cli_app.command(name="f", no_args_is_help=False, help="Print every command with its arguments and options as one text, for an agent to read.", hidden=True)(reference)
    cli_app.command(name="run", no_args_is_help=False, help="🚀 <r> Pick a CLI command, fill its arguments and options, then type, run, or print it.")(run)
    cli_app.command(name="r", no_args_is_help=False, help="Pick a CLI command, fill its arguments and options, then type, run, or print it.", hidden=True)(run)
    cli_app.command(name="tree", no_args_is_help=False, help="🌳 <t> Render a rich tree view in the terminal.")(tree)
    cli_app.command(name="t", no_args_is_help=False, help="Render a rich tree view in the terminal.", hidden=True)(tree)
    cli_app.command(name="dot", no_args_is_help=False, help="🧩 <d> Export the graph as Graphviz DOT.")(dot)
    cli_app.command(name="d", no_args_is_help=False, help="Export the graph as Graphviz DOT.", hidden=True)(dot)
    cli_app.command(name="view", no_args_is_help=False, help="📊 <v> Render a Plotly hierarchy chart.")(chart)
    cli_app.command(name="v", no_args_is_help=False, help="Render a Plotly hierarchy chart.", hidden=True)(chart)
    cli_app.command(name="tui", no_args_is_help=False, help="📚 <u> NAVIGATE command structure with TUI")(navigate)
    cli_app.command(name="u", no_args_is_help=False, help="NAVIGATE command structure with TUI", hidden=True)(navigate)
    return cli_app


def main() -> None:
    app = get_app()
    app()


if __name__ == "__main__":
    main()
