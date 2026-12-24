import hashlib
import json
from datetime import date
from pathlib import Path

import pytest

from stackops.scripts.python.helpers.helpers_webui import vault_views
from stackops.scripts.python.helpers.helpers_webui.vault_add_save import add_vault_secret
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_rotate_save import save_rotation
from stackops.scripts.python.helpers.helpers_webui.vault_store import delete_vault_login, read_vault_login, save_vault_login


@pytest.fixture
def vault_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "user" / "secrets.json"
    path.parent.mkdir()
    entries = [{"name": name, "secrets": [{"name": "c", "keyValues": {"API_KEY": f"{name}-old"}, "rotation": {"rotateEveryDays": 90}}]} for name in ("a", "b")]
    path.write_text(json.dumps({"version": "0.5", "entries": entries}), encoding="utf-8")
    monkeypatch.setattr(vault_views, "SECRETS_DOFILE", path)
    return path


def _version(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _rotation_request(path: Path, tmp_path: Path, **changes: object) -> dict[str, object]:
    return {
        "base": str(tmp_path), "source": "user", "version": _version(path), "index": 1, "secret_index": 0,
        "values": {"API_KEY": "b-new"}, "date": date.today().isoformat(), "dry_run": False, **changes,
    }


@pytest.mark.parametrize(("changes", "every"), (({}, 90), ({"every": 30}, 30), ({"every": None}, None)))
def test_rotation_saves_the_value_and_the_interval_together(changes: dict[str, object], every: int | None, vault_path: Path, tmp_path: Path) -> None:
    saved = save_rotation(_rotation_request(vault_path, tmp_path, **changes))

    assert not isinstance(saved, VaultProblem), saved
    assert saved["every"] == (every or 0)
    first, second = (entry["secrets"][0] for entry in json.loads(vault_path.read_text(encoding="utf-8"))["entries"])
    assert first["keyValues"] == {"API_KEY": "a-old"}
    assert second["keyValues"] == {"API_KEY": "b-new"}
    assert second["rotation"] == {"lastRotated": date.today().isoformat(), **({} if every is None else {"rotateEveryDays": every})}


def test_rotation_trial_writes_nothing(vault_path: Path, tmp_path: Path) -> None:
    before = vault_path.read_bytes()

    saved = save_rotation(_rotation_request(vault_path, tmp_path, dry_run=True, every=30))

    assert not isinstance(saved, VaultProblem), saved
    assert (saved["status"], saved["every"]) == ("validated", 30)
    assert vault_path.read_bytes() == before


def test_a_page_that_read_an_older_file_is_refused(vault_path: Path, tmp_path: Path) -> None:
    old = _version(vault_path)
    assert delete_vault_login(str(tmp_path), "user", "0", old) is None
    before = vault_path.read_bytes()

    for answer in (
        save_rotation(_rotation_request(vault_path, tmp_path, version=old)),
        delete_vault_login(str(tmp_path), "user", "0", old),
        read_vault_login(str(tmp_path), "user", "0", old),
    ):
        assert isinstance(answer, VaultProblem)
        assert answer.status == 409
    assert vault_path.read_bytes() == before


def _form(name: str, secret: str) -> dict[str, object]:
    return {"name": name, "secrets": [{"name": secret, "values": [{"key": "API_KEY", "value": f"{secret}-value"}]}]}


def _held(path: Path) -> dict[str, list[str]]:
    return {entry["name"]: [secret["name"] for secret in entry["secrets"]] for entry in json.loads(path.read_text(encoding="utf-8"))["entries"]}


def test_the_add_form_adds_joins_and_refuses_an_older_file(vault_path: Path, tmp_path: Path) -> None:
    old = _version(vault_path)
    added = add_vault_secret({"base": str(tmp_path), "source": "user", "version": old, "how": "new", "login": _form("n", "one")})
    joined = add_vault_secret({"base": str(tmp_path), "source": "user", "version": _version(vault_path), "how": "join", "login": _form("n", "two")})
    refused = add_vault_secret({"base": str(tmp_path), "source": "user", "version": old, "how": "new", "login": _form("late", "one")})

    assert not isinstance(added, VaultProblem), added
    assert not isinstance(joined, VaultProblem), joined
    assert isinstance(refused, VaultProblem)
    assert refused.status == 409
    assert _held(vault_path) == {"a": ["c"], "b": ["c"], "n": ["one", "two"]}


def test_the_login_page_creates_adds_and_changes(vault_path: Path, tmp_path: Path) -> None:
    vault_path.unlink()
    for index, name in ((None, "first"), (None, "second"), (0, "renamed")):
        version = _version(vault_path) if vault_path.exists() else ""
        saved = save_vault_login({"base": str(tmp_path), "source": "user", "version": version, "index": index, "login": _form(name, "s")})
        assert not isinstance(saved, VaultProblem), saved
    assert _held(vault_path) == {"renamed": ["s"], "second": ["s"]}
