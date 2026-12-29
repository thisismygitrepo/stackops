import re
from pathlib import Path, PurePosixPath
from typing import Final, TypedDict, cast

import requests
import typer

from stackops.scripts.python.helpers.helpers_devops.script_discovery import is_supported_script_path


GITHUB_SCRIPT_SUFFIXES: Final[frozenset[str]] = frozenset({".py", ".sh", ".ps1"})
GITHUB_USERNAME_PATTERN: Final[re.Pattern[str]] = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,38}")
REGULAR_FILE_MODES: Final[frozenset[str]] = frozenset({"100644", "100755"})
REQUEST_TIMEOUT_SECONDS: Final[int] = 30


class GithubScript(TypedDict):
    path: str
    mode: str
    sha: str


def _get_from_github(url: str, accept: str) -> requests.Response:
    response = requests.get(url, headers={"Accept": accept}, timeout=REQUEST_TIMEOUT_SECONDS)
    if response.status_code in {403, 429} and response.headers.get("X-RateLimit-Remaining") == "0":
        typer.echo("❌ ERROR: GitHub's hourly limit for anonymous requests is used up. Retry within the hour.", err=True)
        raise typer.Exit(code=1)
    return response


def _list_github_scripts(github_user: str) -> list[GithubScript]:
    response = _get_from_github(
        url=f"""https://api.github.com/repos/{github_user}/machineconfig/git/trees/HEAD:scripts?recursive=1""", accept="application/vnd.github+json"
    )
    if response.status_code in {404, 409}:
        typer.echo(f"""❌ ERROR: No public scripts folder at https://github.com/{github_user}/machineconfig/tree/HEAD/scripts""", err=True)
        raise typer.Exit(code=1)
    response.raise_for_status()
    entries = cast(list[GithubScript], response.json()["tree"])
    return [
        entry
        for entry in entries
        if entry["mode"] in REGULAR_FILE_MODES and is_supported_script_path(relative_path=Path(entry["path"]), supported_suffixes=GITHUB_SCRIPT_SUFFIXES)
    ]


def _match_github_scripts(scripts: list[GithubScript], name: str) -> list[GithubScript]:
    exact: list[GithubScript] = []
    without_suffix: list[GithubScript] = []
    partial: list[GithubScript] = []
    for script in scripts:
        path = PurePosixPath(script["path"])
        if name in {str(path), path.name}:
            exact.append(script)
        elif name in {str(path.with_suffix("")), path.stem}:
            without_suffix.append(script)
        elif name in path.name:
            partial.append(script)
    return exact or without_suffix or partial


def resolve_github_script(*, github_user: str, name: str, interactive: bool) -> Path:
    if GITHUB_USERNAME_PATTERN.fullmatch(github_user) is None:
        raise typer.BadParameter(f"""'{github_user}' is not a GitHub username.""", param_hint="--github")
    if interactive:
        from stackops.utils.cli_utils.interaction import require_interactive

        require_interactive("Select a script; supply an exact name and omit --interactive")
    elif not name:
        typer.echo("❌ ERROR: You must provide a script name or use --interactive to select a script.", err=True)
        raise typer.Exit(code=1)

    source_url = f"""https://github.com/{github_user}/machineconfig/tree/HEAD/scripts"""
    scripts = _list_github_scripts(github_user=github_user)
    matches = {script["path"]: script for script in _match_github_scripts(scripts=scripts, name=name)}
    if not matches:
        typer.echo(f"""❌ ERROR: Could not find script '{name}' in {source_url}""", err=True)
        typer.echo("Available scripts:", err=True)
        for script in scripts:
            typer.echo(f"""  - {script["path"]}""", err=True)
        raise typer.Exit(code=1)

    if len(matches) == 1:
        selected_path = next(iter(matches))
    elif interactive:
        from stackops.utils.options_utils.options import choose_from_options

        chosen_path = choose_from_options(list(matches), multi=False, msg=f"""Select a script from {source_url}:""", tv=True)
        if chosen_path is None:
            typer.echo(typer.style("❌ Selection cancelled.", fg=typer.colors.YELLOW), err=True)
            raise typer.Exit(code=1)
        selected_path = chosen_path
    else:
        typer.echo(f"""❌ ERROR: Found {len(matches)} scripts matching '{name}'.""", err=True)
        typer.echo(f"""Source: {source_url}""", err=True)
        for path in matches:
            typer.echo(f"""  - {path}""", err=True)
        typer.echo("Give the full path or re-run with --interactive to choose one.", err=True)
        raise typer.Exit(code=1)

    typer.echo(f"""Fetching https://github.com/{github_user}/machineconfig/blob/HEAD/scripts/{selected_path} ...""", err=True)
    response = _get_from_github(
        url=f"""https://api.github.com/repos/{github_user}/machineconfig/git/blobs/{matches[selected_path]["sha"]}""",
        accept="application/vnd.github.raw+json",
    )
    response.raise_for_status()
    target_file = Path.home().joinpath("tmp_results", "tmp_scripts", "github", github_user, selected_path)
    target_file.parent.mkdir(parents=True, exist_ok=True)
    target_file.write_bytes(response.content)
    return target_file
