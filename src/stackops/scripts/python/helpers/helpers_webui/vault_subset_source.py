import hashlib
import os
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_file_fixes import resolve_vault_file
from stackops.scripts.python.helpers.helpers_webui.vault_file_problem import explain_vault_problem
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file


# A vault file of the person's own choosing, in the shape the Vault page lists its own files in: `version` is the hash of the file as read,
# `problem` says in plain words why nothing can be copied from it, and each login is the file's entry with its place as `index` and each
# secret's values replaced by their names. No value is in it.
class VaultSubsetSource(TypedDict):
    name: str
    path: str
    exists: bool
    version: str
    problem: str
    logins: list[dict[str, object]]


# Typed text as a place on this machine: `~` expanded, and text that is not absolute taken from the folder the page works in.
def typed_vault_path(base_directory: str, text: str) -> Path:
    typed = Path(os.path.expanduser(text.strip()))
    return typed if typed.is_absolute() else Path(base_directory) / typed


# The file logins are copied from: the one typed in `custom`, or else the one the Vault page names by `source`.
def resolve_subset_source(base_directory: str, source: str, custom: str) -> Path | VaultProblem:
    if custom.strip() != "":
        return typed_vault_path(base_directory=base_directory, text=custom)
    return resolve_vault_file(base_directory=base_directory, source=source)


def read_subset_source(base_directory: str, text: str) -> VaultSubsetSource | VaultProblem:
    if text.strip() == "":
        return VaultProblem(status=400, message="Say which file to copy from.")
    path = typed_vault_path(base_directory=base_directory, text=text)
    found: VaultSubsetSource = {"name": "custom", "path": str(path), "exists": path.is_file(), "version": "", "problem": "", "logins": []}
    if path.is_dir():
        return {**found, "problem": "That is a folder. Choose the vault file inside it."}
    if not path.is_file():
        return {**found, "problem": "There is no file at that place."}
    try:
        version = hashlib.sha256(path.read_bytes()).hexdigest()
        entries = load_secrets_file(path)["entries"]
    except OSError as error:
        return {**found, "problem": f"""The file cannot be read. {error.strerror or error}."""}
    except UnicodeDecodeError:
        return {**found, "problem": "This is not a vault file: it does not hold text."}
    except SecretsSchemaError as error:
        finding = explain_vault_problem(message=str(error), path=path)
        where = f""" ({finding["where"]})""" if finding["where"] else ""
        return {**found, "problem": f"""This is not a vault file the vault can read. {finding["what"]}{where}"""}
    logins: list[dict[str, object]] = [
        {
            **login,
            "index": index,
            "secrets": [
                {
                    **{field: content for field, content in secret.items() if field != "keyValues"},
                    "values": [{"key": key, "text": None, "json": not isinstance(value, str)} for key, value in secret["keyValues"].items()],
                }
                for secret in login["secrets"]
            ],
        }
        for index, login in enumerate(entries)
    ]
    return {**found, "version": version, "logins": logins}
