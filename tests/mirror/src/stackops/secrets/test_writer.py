import json
from pathlib import Path

import pytest

from stackops.secrets.loader import SecretsSchemaError
from stackops.secrets.lock import lock_secrets_file
from stackops.secrets.models import SecretsFile
from stackops.secrets.writer import create_secrets_file, replace_secrets_file


def _secrets_file(value: str) -> SecretsFile:
    return {"version": "0.5", "entries": [{"name": "a", "secrets": [{"name": "c", "tags": [], "scopes": [], "keyValues": {"API_KEY": value}}]}]}


def test_replace_through_a_link_keeps_the_link_and_the_file_mode(tmp_path: Path) -> None:
    real_path, link_path = tmp_path / "real" / "secrets.json", tmp_path / "secrets.json"
    create_secrets_file(secrets_path=real_path, secrets_file=_secrets_file("old"))
    link_path.symlink_to(real_path)

    with lock_secrets_file(link_path) as locked:
        replace_secrets_file(locked=locked, secrets_file=_secrets_file("new"))

    assert link_path.is_symlink()
    assert json.loads(real_path.read_text(encoding="utf-8")) == _secrets_file("new")
    assert real_path.stat().st_mode & 0o777 == 0o600


def test_a_refused_file_leaves_the_old_one_and_no_leftovers(tmp_path: Path) -> None:
    path = tmp_path / "secrets.json"
    create_secrets_file(secrets_path=path, secrets_file=_secrets_file("old"))

    with pytest.raises(SecretsSchemaError), lock_secrets_file(path) as locked:
        replace_secrets_file(locked=locked, secrets_file={"version": "0.5", "entries": []})

    assert json.loads(path.read_text(encoding="utf-8")) == _secrets_file("old")
    assert list(tmp_path.iterdir()) == [path]
