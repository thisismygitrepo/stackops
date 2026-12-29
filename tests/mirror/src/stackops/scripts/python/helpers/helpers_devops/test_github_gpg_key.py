from datetime import UTC, datetime

import pytest
import typer

from stackops.scripts.python.helpers.helpers_devops.github_gpg_key import GithubGpgKey, parse_github_account, select_encryption_keys

NOW = datetime(2026, 12, 29, tzinfo=UTC)


def _key(key_id: str, *, encrypts: bool, revoked: bool, expires_at: str | None, subkey_expires_at: str | None, raw_key: str | None) -> GithubGpgKey:
    return {
        "key_id": key_id,
        "raw_key": raw_key,
        "can_encrypt_storage": False,
        "expires_at": expires_at,
        "revoked": revoked,
        "subkeys": [{"can_encrypt_storage": encrypts, "expires_at": subkey_expires_at, "revoked": False}],
    }


@pytest.mark.parametrize(
    "reference",
    (
        "octocat",
        "octocat/Hello-World",
        "github.com/octocat",
        "https://github.com/octocat",
        "https://github.com/octocat/Hello-World.git",
        "https://www.github.com/octocat/",
        "git@github.com:octocat/Hello-World.git",
    ),
)
def test_account_is_read_from_a_name_or_a_repo_address(reference: str) -> None:
    assert parse_github_account(reference) == "octocat"


@pytest.mark.parametrize("reference", ("", "https://github.com/", "https://gitlab.com/octocat", "octo cat", "../octocat"))
def test_anything_else_is_rejected(reference: str) -> None:
    with pytest.raises(typer.BadParameter):
        parse_github_account(reference)


def test_only_current_keys_that_encrypt_are_used() -> None:
    later, earlier = "2036-03-25T19:58:41.000Z", "2024-01-16T20:00:00.000Z"
    keys = [
        _key("GOOD", encrypts=True, revoked=False, expires_at=later, subkey_expires_at=later, raw_key="armored"),
        _key("FOREVER", encrypts=True, revoked=False, expires_at=None, subkey_expires_at=None, raw_key="armored"),
        _key("SIGNS", encrypts=False, revoked=False, expires_at=None, subkey_expires_at=None, raw_key="armored"),
        _key("REVOKED", encrypts=True, revoked=True, expires_at=None, subkey_expires_at=None, raw_key="armored"),
        _key("EXPIRED", encrypts=True, revoked=False, expires_at=earlier, subkey_expires_at=None, raw_key="armored"),
        _key("OLDSUB", encrypts=True, revoked=False, expires_at=None, subkey_expires_at=earlier, raw_key="armored"),
        _key("NORAW", encrypts=True, revoked=False, expires_at=None, subkey_expires_at=None, raw_key=None),
    ]
    assert list(select_encryption_keys(keys=keys, now=NOW)) == ["GOOD", "FOREVER"]
