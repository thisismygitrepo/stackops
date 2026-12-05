from typing import Annotated

import typer

from stackops.utils.constants import STACKOPS_PYTHON_VERSION
from stackops.utils.source_of_truth import STACKOPS_REPO_DIR


def run_stackops_reinstall_script(script: str) -> None:
    import platform
    import sys
    from pathlib import Path

    from stackops.utils.code import exit_then_run_shell_script, run_shell_script

    if platform.system() == "Windows" and Path(sys.prefix).joinpath("uv-receipt.toml").is_file():
        exit_then_run_shell_script(script=script, strict=True)
    process = run_shell_script(script, display_script=True, clean_env=False)
    if process.returncode:
        raise typer.Exit(code=process.returncode)


def copy_assets_all() -> None:
    from stackops.profile import create_helper

    create_helper.copy_assets_to_machine(which="scripts")
    create_helper.copy_assets_to_machine(which="settings")


def sync_library_configs() -> None:
    from stackops.profile import create_links_export

    create_links_export.main_from_parser(
        direction="down", source="library", method="copy", on_conflict="overwrite-default-path", which="all"
    )


def configure_default_shell() -> None:
    from stackops.profile.create_shell_profile import create_default_shell_profile

    create_default_shell_profile()


def update(
    no_copy_assets: Annotated[
        bool,
        typer.Option(
            "--no-copy-assets", "-a",
            help="Skip copying scripts and settings after update."
        ),
    ] = False,
    sync_configs: Annotated[
        bool,
        typer.Option(
            "--sync-configs",
            "-l",
            help="Apply packaged settings after update (overwrites your configs at their default paths).",
        ),
    ] = False,
    config_shell: Annotated[
        bool,
        typer.Option(
            "--config-shell", "-s", help="Create or configure the default shell profile after update."
        ),
    ] = False,
    dev: Annotated[
        bool,
        typer.Option(
            "--dev", "-d", help="Before updating: commit local repo changes and sync (pull --rebase + push) with origin, fail-fast."
        ),
    ] = False,
) -> None:
    """🔄 UPDATE uv and stackops

    Assets are copied by default; --no-copy-assets skips copying.
    Post-update actions:
    Copy scripts and settings unless --no-copy-assets is passed.
    --sync-configs        -> devops config dotfiles sync down --source library --method copy --on-conflict overwrite-default-path --which all
    --config-shell        -> devops config terminal config-shell --shell default

    --dev is a pre-update action (requires a repo checkout):
    --dev                -> commit local changes, git pull --rebase, git push (stops safely on any failure)
    """
    copy_assets = not no_copy_assets
    from stackops.scripts.python.helpers.helpers_devops import cli_self_repo

    dev_repo_root = cli_self_repo.developer_repo_root()
    if dev and dev_repo_root is None:
        typer.echo(f"❌ --dev requires a stackops repo checkout at {STACKOPS_REPO_DIR}; run 'devops s i --dev' first.")
        raise typer.Exit(code=1)
    if dev_repo_root is not None:
        if dev:
            cli_self_repo.sync_dev_repo_before_update(dev_repo_root)
        else:
            cli_self_repo.pull_repo_before_update(repo_root=dev_repo_root)
        shell_script = f"""
uv self update
uv tool install --no-cache --upgrade --python {STACKOPS_PYTHON_VERSION} --editable "{STACKOPS_REPO_DIR}"
"""
    else:
        shell_script = f"""
uv self update
uv tool install --no-cache --upgrade --python {STACKOPS_PYTHON_VERSION} stackops
"""
    import platform

    if platform.system() == "Windows":
        from stackops.utils.code import get_shell_script_running_lambda_function

        shell_script = "\n".join(
            f"""{line}\nif ($LASTEXITCODE -ne 0) {{ exit $LASTEXITCODE }}"""
            for line in shell_script.splitlines() if line.strip()
        )
        any_post = copy_assets or sync_configs or config_shell
        full_script = shell_script
        if any_post:
            def _post_update(copy_assets: bool, sync_configs: bool, config_shell: bool) -> None:
                from stackops.scripts.python.helpers.helpers_devops import cli_self

                if copy_assets:
                    cli_self.copy_assets_all()
                if sync_configs:
                    cli_self.sync_library_configs()
                if config_shell:
                    cli_self.configure_default_shell()

            uv_command, _py_file = get_shell_script_running_lambda_function(
                lmb=lambda: _post_update(copy_assets=copy_assets, sync_configs=sync_configs, config_shell=config_shell),
                uv_with=["stackops"],
                uv_project_dir=None,
                uv_run_flags="",
            )
            full_script = shell_script + "\n" + uv_command
        run_stackops_reinstall_script(script=full_script)
    else:
        run_stackops_reinstall_script(script="set -e\n" + shell_script)
        if copy_assets:
            copy_assets_all()
        if sync_configs:
            sync_library_configs()
        if config_shell:
            configure_default_shell()


def _install_stackops(dev: bool) -> None:
    import platform

    from stackops.utils.code import get_shell_script_running_lambda_function, get_uv_command
    from stackops.utils.ssh_utils.abc import STACKOPS_REQUIREMENT

    stackops_path = STACKOPS_REPO_DIR
    # A folder that is there but empty is as good as none: git clones into it.
    missing = not stackops_path.exists() or (stackops_path.is_dir() and not any(stackops_path.iterdir()))
    if dev and missing:
        import git

        stackops_path.parent.mkdir(parents=True, exist_ok=True)
        git.Repo.clone_from("https://github.com/thisismygitrepo/stackops.git", str(stackops_path))

    uv_command = get_uv_command(platform=platform.system())

    def func() -> None:
        from stackops.profile.create_shell_profile import create_default_shell_profile

        create_default_shell_profile()

    uv_command2, _script_path = get_shell_script_running_lambda_function(
        lambda: func(),  # pylint: disable=unnecessary-lambda
        uv_with=["stackops"],
        uv_project_dir=None,
    )
    if dev:
        if not stackops_path.joinpath("pyproject.toml").is_file():
            typer.echo(f"Cannot install editable stackops from {str(stackops_path)} because pyproject.toml is missing.")
            raise typer.Exit(code=1)

        install_script = f"""
cd "{str(stackops_path)}"
{uv_command} sync --no-dev
{uv_command} tool install --upgrade --python {STACKOPS_PYTHON_VERSION} --editable "{str(stackops_path)}"
{uv_command2}
"""
    else:
        install_script = rf"""
{uv_command} tool install --upgrade --python {STACKOPS_PYTHON_VERSION} "{STACKOPS_REQUIREMENT}"
{uv_command2}
"""
    if platform.system() == "Windows":
        install_script = "$ErrorActionPreference = 'Stop'\n" + "\n".join(
            f"""{line}\nif ($LASTEXITCODE -ne 0) {{ exit $LASTEXITCODE }}""" if line.lstrip().startswith("& ") else line
            for line in install_script.splitlines()
        )
    else:
        install_script = "set -e\n" + install_script
    run_stackops_reinstall_script(script=install_script)


def install(dev: Annotated[bool, typer.Option("--dev", "-d", help="Clone repo and install from it instead of PyPI")] = False) -> None:
    """Install StackOps from PyPI or an editable checkout with --dev."""
    _install_stackops(dev=dev)


def get_app() -> typer.Typer:
    from stackops.scripts.python.helpers.helpers_devops import cli_self_assets
    from stackops.scripts.python.helpers.helpers_devops.cli_self_clone import clone
    from stackops.scripts.python.helpers.helpers_devops.cli_self_export import download_installer, export
    from stackops.scripts.python.helpers.helpers_devops.cli_self_info import (
        build_docker,
        build_graph,
        docs,
        explore_cli,
        explore_python_api,
        readme,
    )
    from stackops.scripts.python.helpers.helpers_devops.cli_self_release import release
    from stackops.scripts.python.helpers.helpers_devops.cli_status import status
    from stackops.scripts.python.helpers.helpers_devops.stackops_release import is_stackops_repository
    from stackops.scripts.python.helpers.helpers_webui.webui_check_cli import check_webui

    cli_app = typer.Typer(
        help="🔄 <s> self operations subcommands", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    ctx_settings: dict[str, object] = {
        "allow_extra_args": True,
        "allow_interspersed_args": True,
        "ignore_unknown_options": True,
        "help_option_names": [],
    }
    cli_app.command(name="install", no_args_is_help=False, help="📋 <i> Install StackOps from PyPI or an editable checkout with --dev.")(install)
    cli_app.command(name="i", no_args_is_help=False, hidden=True)(install)
    cli_app.command(name="clone", no_args_is_help=False, help="📥 <c> Clone the StackOps source checkout.")(clone)
    cli_app.command(name="c", no_args_is_help=False, help="Clone the StackOps source checkout.", hidden=True)(clone)
    cli_app.command(name="update", no_args_is_help=False, help="🔄 <u> UPDATE stackops")(update)
    cli_app.command(name="u", no_args_is_help=False, hidden=True)(update)
    cli_app.command(name="status", no_args_is_help=False, help="📊 <s> Show machine, repository, application, and configuration status.")(status)
    cli_app.command(name="s", no_args_is_help=False, hidden=True)(status)

    cli_app.command(name="explore-cli", help="🧭 <e> Explore the StackOps CLI graph.", context_settings=ctx_settings)(explore_cli)
    cli_app.command(name="explore", help="Explore the StackOps CLI graph.", hidden=True, context_settings=ctx_settings)(explore_cli)
    cli_app.command(name="e", hidden=True, context_settings=ctx_settings)(explore_cli)
    cli_app.command(name="explore-python-api", help="🧭 <p> Explore the StackOps Python API graph.", context_settings=ctx_settings)(
        explore_python_api
    )
    cli_app.command(name="explore-api", help="Explore the StackOps Python API graph.", hidden=True, context_settings=ctx_settings)(
        explore_python_api
    )
    cli_app.command(name="p", hidden=True, context_settings=ctx_settings)(explore_python_api)

    cli_app.command(name="readme", no_args_is_help=False, help="📚 <r> render readme markdown in terminal.")(readme)
    cli_app.command(name="r", no_args_is_help=False, hidden=True)(readme)
    cli_app.command(name="check-webui", no_args_is_help=False, help="🩺 <w> Check that every page and view of the web UI loads.")(check_webui)
    cli_app.command(name="w", no_args_is_help=False, help="Check that every page and view of the web UI loads.", hidden=True)(check_webui)

    from stackops.scripts.python.helpers.helpers_devops import cli_self_repo

    dev_repo_root = cli_self_repo.developer_repo_root()
    if dev_repo_root is not None:
        cli_app.command(name="docs", no_args_is_help=False, help="📚 <o> Serve local docs with preview URLs.")(docs)
        cli_app.command(name="o", no_args_is_help=False, hidden=True)(docs)

    cli_app.command(name="build-installer", no_args_is_help=False, help="📤 <b> Build an offline installer.")(export)
    cli_app.command(name="b", no_args_is_help=False, help="Export the installation files to get an offline image.", hidden=True)(export)
    cli_app.command(name="download-installer", no_args_is_help=False, help="📥 <D> Download an offline installer.")(download_installer)
    cli_app.command(name="D", no_args_is_help=False, help="Download and extract a published offline installer.", hidden=True)(
        download_installer
    )

    if dev_repo_root is not None:
        if is_stackops_repository(repo_root=dev_repo_root):
            cli_app.command(
                name="release", no_args_is_help=False, short_help="🚢 <R> Bump the calendar version and update StackOps version references."
            )(release)
            cli_app.command(name="R", no_args_is_help=False, hidden=True)(release)
        cli_app.command(name="build-docker", no_args_is_help=False, help="🧱 <d> Build docker images (wraps jobs/shell/docker_build_and_publish.sh)")(
            build_docker
        )
        cli_app.command(name="d", no_args_is_help=False, help="Build docker images (wraps jobs/shell/docker_build_and_publish.sh)", hidden=True)(
            build_docker
        )
        cli_app.command(name="build-graph", no_args_is_help=False, help="🔗 <g> Build the architecture dependency graph.")(build_graph)
        cli_app.command(name="g", no_args_is_help=False, help="Build the architecture dependency graph.", hidden=True)(build_graph)
        cli_app.add_typer(cli_self_assets.get_app(), name="build-assets", help="🧰 <a> Regenerate repo-local CLI and skill assets.")
        cli_app.add_typer(cli_self_assets.get_app(), name="a", help="Regenerate repo-local CLI and skill assets.", hidden=True)

    return cli_app
