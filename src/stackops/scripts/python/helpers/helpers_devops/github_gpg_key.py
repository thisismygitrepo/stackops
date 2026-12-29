from datetime import UTC, datetime
from pathlib import Path
from typing import TypedDict, cast

import typer

from stackops.scripts.python.helpers.helpers_devops.script_github import (
    GITHUB_USERNAME_PATTERN,
    _get_from_github,  # pyright: ignore[reportPrivateUsage]
)


class GithubGpgSubkey(TypedDict):
    can_encrypt_storage: bool
    expires_at: str | None
    revoked: bool


class GithubGpgKey(GithubGpgSubkey):
    key_id: str
    raw_key: str | None
    subkeys: list[GithubGpgSubkey]


def parse_github_account(reference: str) -> str:
    path = reference.strip().removeprefix("https://").removeprefix("http://").removeprefix("git@").removeprefix("www.")
    account = path.removeprefix("github.com").lstrip("/:").split("/")[0] if path.startswith(("github.com/", "github.com:")) else path.split("/")[0]
    if GITHUB_USERNAME_PATTERN.fullmatch(account) is None:
        raise typer.BadParameter(f"""'{reference}' does not name a GitHub account. Give the account name or a repo address.""", param_hint="--github-key")
    return account


def select_encryption_keys(*, keys: list[GithubGpgKey], now: datetime) -> dict[str, str]:
    def is_current(key: GithubGpgSubkey) -> bool:
        return not key["revoked"] and (key["expires_at"] is None or datetime.fromisoformat(key["expires_at"]) > now)

    return {
        key["key_id"]: key["raw_key"]
        for key in keys
        if key["raw_key"] is not None and is_current(key) and any(part["can_encrypt_storage"] and is_current(part) for part in (key, *key["subkeys"]))
    }


def download_encryption_keys(*, account: str, folder: Path) -> tuple[Path, ...]:
    import requests

    try:
        response = _get_from_github(url=f"""https://api.github.com/users/{account}/gpg_keys""", accept="application/vnd.github+json")
        if response.status_code == 404:
            typer.echo(f"❌ Error: There is no GitHub account named {account}.", err=True)
            raise typer.Exit(code=1)
        response.raise_for_status()
    except requests.RequestException as failure:
        typer.echo(f"❌ Error: Could not fetch the GPG key of github.com/{account}: {failure}", err=True)
        raise typer.Exit(code=1) from failure
    usable_keys = select_encryption_keys(keys=cast(list[GithubGpgKey], response.json()), now=datetime.now(tz=UTC))
    if len(usable_keys) == 0:
        typer.echo(f"❌ Error: github.com/{account} has no public GPG key that can encrypt. Add one at https://github.com/settings/keys.", err=True)
        raise typer.Exit(code=1)
    key_files: list[Path] = []
    for key_id, armored_key in usable_keys.items():
        key_file = folder / f"{key_id}.asc"
        key_file.write_text(armored_key, encoding="utf-8")
        key_files.append(key_file)
    typer.echo(f"🔑 Encrypting to the GPG key of github.com/{account}: {', '.join(usable_keys)}", err=True)
    return tuple(key_files)
