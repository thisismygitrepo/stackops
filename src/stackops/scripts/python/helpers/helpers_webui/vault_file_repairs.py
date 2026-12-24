import json
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.vault_file_fixes import NOT_THERE, VaultFixed, resolve_vault_file
from stackops.scripts.python.helpers.helpers_webui.vault_file_outside import run_git
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.lock import lock_secrets_file
from stackops.secrets.writer import PRIVATE_SECRETS_FILE_MODE, replace_secrets_text
from stackops.utils.managed_file_operations import render_managed_file_content
from stackops.utils.managed_files import ensure_managed_schema, get_managed_file_spec

CUSTOM_FILE = "custom"


# `name` is the file's source as the Vault page names it, or `custom` for a file of the person's own choosing.
@dataclass(frozen=True)
class VaultLocated:
    name: str
    path: Path


# The file a check or a repair is about: the one named by `source`, or, when `text` is given, the file at that path. A path that is not
# absolute is taken from the folder the page works in. A path that leads to one of the page's own vault files is that file.
def locate_vault_file(base_directory: str, source: str, text: str) -> VaultLocated | VaultProblem:
    if text.strip() == "":
        path = resolve_vault_file(base_directory=base_directory, source=source)
        match path:
            case VaultProblem():
                return path
            case Path():
                return VaultLocated(name=source, path=path)
    typed = Path(text.strip()).expanduser()
    chosen = typed if typed.is_absolute() else Path(base_directory) / typed
    try:
        sources = vault_sources(base_directory)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    known = next((name for name, path in sources if path.resolve(strict=False) == chosen.resolve(strict=False)), None)
    return VaultLocated(name=CUSTOM_FILE if known is None else known, path=chosen)


# The repairs the check offers in one press. `protect` lets only the file's owner read and change it, `schema` puts the current schema file
# beside the vault file and names it in the vault file where no line does, and `ignore` adds the file to its repository's ignore list.
# None of them touches a login, a secret or a value. `path` in the answer is the file that was written or changed.
def repair_vault_file(body: object) -> VaultFixed | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, source, text, fix = payload.get("base"), payload.get("source"), payload.get("path"), payload.get("fix")
    if not isinstance(base_directory, str) or not isinstance(source, str) or not isinstance(text, str) or not isinstance(fix, str):
        return VaultProblem(status=400, message="`base`, `source`, `path` and `fix` must be text.")
    located = locate_vault_file(base_directory=base_directory, source=source, text=text)
    match located:
        case VaultProblem():
            return located
        case VaultLocated():
            path = located.path
    if not path.is_file():
        return VaultProblem(status=404, message=NOT_THERE)
    match fix:
        case "protect":
            try:
                path.chmod(PRIVATE_SECRETS_FILE_MODE)
            except OSError as error:
                return VaultProblem(status=422, message=f"""The file's permissions could not be changed. {error.strerror or error}""")
            return {"path": str(path)}
        case "schema":
            spec = get_managed_file_spec("secrets")
            try:
                ensure_managed_schema(spec=spec, data_path=path)
                with lock_secrets_file(path) as locked:
                    content = path.read_text(encoding="utf-8")
                    try:
                        document: object = json.loads(content)
                    except json.JSONDecodeError:
                        document = None
                    # The line that names the schema file is only added to a file that reads and has none: one the person wrote is theirs.
                    if isinstance(document, dict) and "$schema" not in cast(dict[str, object], document):
                        replace_secrets_text(locked=locked, text=render_managed_file_content(spec=spec, data_path=path, content=content))
            except (OSError, UnicodeDecodeError) as error:
                return VaultProblem(status=422, message=f"""The schema file could not be set up. {error}""")
            return {"path": str(path)}
        case "ignore":
            top = run_git(folder=path.parent, arguments=["rev-parse", "--show-toplevel"])
            if top is None or top.returncode != 0:
                return VaultProblem(status=422, message="The file is not inside a git repository, so there is nothing to tell git.")
            root = Path(top.stdout.strip()).resolve()
            if not path.resolve().is_relative_to(root):
                return VaultProblem(status=422, message="The file is reached through a link from outside its repository, so its place in the ignore list cannot be worked out.")
            ignore_path = root / ".gitignore"
            try:
                written = ignore_path.read_text(encoding="utf-8") if ignore_path.is_file() else ""
                ignore_path.write_text(f"""{written}{"" if written == "" or written.endswith("\n") else "\n"}/{path.resolve().relative_to(root).as_posix()}\n""", encoding="utf-8")
            except (OSError, UnicodeDecodeError) as error:
                return VaultProblem(status=422, message=f"""The repository's ignore list could not be changed. {error}""")
            return {"path": str(ignore_path)}
        case _:
            return VaultProblem(status=400, message="`fix` must be protect, schema or ignore.")
