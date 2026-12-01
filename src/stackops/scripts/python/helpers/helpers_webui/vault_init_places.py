import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import TypedDict

from stackops.paths import DOTFILES_ROOT
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_init_constants import (
    VAULT_INIT_CUSTOM,
    VAULT_INIT_MEMBER_PREFIX,
    VAULT_INIT_READERS,
    VAULT_INIT_USER,
    VaultInitPlaceState,
    VaultInitProjectKind,
    VaultInitSchemaState,
)
from stackops.scripts.python.helpers.helpers_webui.vault_init_git import OUTSIDE_GIT, VaultInitGit, read_git_standing
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.paths import SECRETS_DOFILE
from stackops.utils.managed_files import ManagedFileSpec, get_managed_file_spec, managed_schema_path
from stackops.utils.repos.constants import WORKSPACE_REPO_MARKER
from stackops.utils.repos.project import resolve_project_root
from stackops.utils.repos.stackops_paths import REPO_STACKOPS_DIRECTORY_NAME, WORKSPACE_SOURCE_LABEL, workspace_stackops_paths

# Counts of what a vault file holds, never a value. `untouched` says the logins are still the examples a new file starts with.
class VaultInitHolds(TypedDict):
    logins: int
    secrets: int
    values: int
    untouched: bool


# One place a vault file can be. `id` is the name the Vault page gives the file there (user, workspace, workspace:<member>), or `custom` for
# a path of the person's choosing. `folders` are the folders that are not there yet and would be made for the file, outermost first.
# `schema` is how the schema file beside it stands, and `git` whether Git would commit a file written there.
class VaultInitPlace(TypedDict):
    id: str
    path: str
    state: VaultInitPlaceState
    trouble: str
    holds: VaultInitHolds | None
    folders: list[str]
    schema: VaultInitSchemaState
    schema_path: str
    git: VaultInitGit


class VaultInitStarterSecret(TypedDict):
    name: str
    values: list[str]


class VaultInitStarterLogin(TypedDict):
    name: str
    description: str
    secrets: list[VaultInitStarterSecret]


# `project` is the folder whose vault file is "This project", empty where the folder worked in is no project. `dotfiles` says whether the
# person's dotfiles folder is on this machine. `starter` is what a new file holds: the example logins, by their names and value names.
class VaultInitView(TypedDict):
    project: str
    project_kind: VaultInitProjectKind
    dotfiles: bool
    places: list[VaultInitPlace]
    starter: list[VaultInitStarterLogin]


def starter_logins(spec: ManagedFileSpec) -> list[VaultInitStarterLogin]:
    return [
        {
            "name": login["name"],
            "description": login.get("description", ""),
            "secrets": [{"name": secret["name"], "values": list(secret["keyValues"])} for secret in login["secrets"]],
        }
        for login in load_secrets_file(spec.example_source_path)["entries"]
    ]


# Every place the Vault page would read a vault file from for this folder, whether a file is there or not: the person's own, the project's,
# and one per folder inside the project that is a repository or already keeps StackOps files.
def listed_places(base_directory: str) -> tuple[Path | None, list[tuple[str, Path]]]:
    root = resolve_project_root(current_dir=Path(base_directory))
    if root is None:
        return None, [(VAULT_INIT_USER, SECRETS_DOFILE)]
    project_file = dict(workspace_stackops_paths(current_dir=root, path_kind="secrets_json"))[WORKSPACE_SOURCE_LABEL]
    inside = project_file.relative_to(root)
    members = [
        (f"""{VAULT_INIT_MEMBER_PREFIX}{child.name}""", child / inside)
        for child in sorted(root.iterdir())
        if child.is_dir() and ((child / WORKSPACE_REPO_MARKER).exists() or (child / REPO_STACKOPS_DIRECTORY_NAME).is_dir())
    ]
    return root, [(VAULT_INIT_USER, SECRETS_DOFILE), (WORKSPACE_SOURCE_LABEL, project_file), *members]


def _standing(path: Path, schema_path: Path, starter_names: list[str]) -> tuple[VaultInitPlaceState, str, VaultInitHolds | None]:
    if path.is_dir():
        return "folder", "", None
    if path.exists() or path.is_symlink():
        try:
            entries = load_secrets_file(path)["entries"]
        except (SecretsSchemaError, OSError, UnicodeDecodeError):
            return "unreadable", "", None
        secrets = [secret for login in entries for secret in login["secrets"]]
        values = sum(len(secret["keyValues"]) for secret in secrets)
        return "vault", "", {"logins": len(entries), "secrets": len(secrets), "values": values, "untouched": [login["name"] for login in entries] == starter_names}
    if path == schema_path:
        return "blocked", f"""The schema file is written beside the vault file as {schema_path.name}, so the vault file needs another name.""", None
    standing = next((parent for parent in path.parents if parent.exists() or parent.is_symlink()), Path(path.anchor))
    if not standing.is_dir():
        return "blocked", f"""{standing} is a file, so no folder can be made there.""", None
    if not os.access(standing, os.W_OK | os.X_OK):
        return "blocked", f"""You are not allowed to write in {standing}.""", None
    return "free", "", None


def describe_place(place: str, path: Path, spec: ManagedFileSpec, starter_names: list[str]) -> VaultInitPlace:
    schema_path = managed_schema_path(spec=spec, data_path=path)
    state, trouble, holds = _standing(path=path, schema_path=schema_path, starter_names=starter_names)
    schema: VaultInitSchemaState = "missing" if not schema_path.is_file() else "current" if schema_path.read_bytes() == spec.schema_source_path.read_bytes() else "stale"
    missing = [parent for parent in path.parents if not parent.exists()]
    return {
        "id": place,
        "path": str(path),
        "state": state,
        "trouble": trouble,
        "holds": holds,
        "folders": [str(folder) for folder in reversed(missing)],
        "schema": schema,
        "schema_path": str(schema_path),
        # Only a file that is about to be written is Git's to pick up or leave: what stands there already is the file check's to judge.
        "git": read_git_standing(path) if state == "free" else OUTSIDE_GIT,
    }


def read_init_places(base_directory: str) -> VaultInitView | VaultProblem:
    try:
        root, listed = listed_places(base_directory)
    except (OSError, ValueError) as error:
        return VaultProblem(status=400, message=str(error))
    spec = get_managed_file_spec("secrets")
    starter = starter_logins(spec)
    names = [login["name"] for login in starter]
    with ThreadPoolExecutor(max_workers=VAULT_INIT_READERS) as readers:
        places = list(readers.map(lambda named: describe_place(place=named[0], path=named[1], spec=spec, starter_names=names), listed))
    kind: VaultInitProjectKind = "none" if root is None else "repository" if (root / WORKSPACE_REPO_MARKER).exists() else "workspace"
    return {"project": "" if root is None else str(root), "project_kind": kind, "dotfiles": DOTFILES_ROOT.is_dir(), "places": places, "starter": starter}


# The place a request names: one of the listed ones by its name, or a path of the person's choosing. Text that is not a full path is read
# from the folder worked in, the way the command reads it. A path that is where a listed file belongs is that listed place.
def resolve_place(base_directory: str, place: str, text: str) -> tuple[str, Path] | VaultProblem:
    try:
        root, listed = listed_places(base_directory)
    except (OSError, ValueError) as error:
        return VaultProblem(status=400, message=str(error))
    if place != VAULT_INIT_CUSTOM:
        path = dict(listed).get(place)
        return VaultProblem(status=404, message=f"""There is no place called {place} for a vault file in this folder.""") if path is None else (place, path)
    if text.strip() == "":
        return VaultProblem(status=400, message="Say where the vault file goes.")
    try:
        path = Path(os.path.normpath(Path(base_directory) / Path(text.strip()).expanduser()))
    except (RuntimeError, ValueError) as error:
        return VaultProblem(status=400, message=f"""That is not a place a file can be. {error}""")
    settled = path.resolve()
    for name, listed_path in listed:
        if settled == listed_path.resolve():
            return name, listed_path
    # A file where a folder inside the project would keep its own is that folder's vault file, whether the folder was listed or not.
    if root is not None and settled.is_relative_to(root):
        parts = settled.relative_to(root).parts
        if len(parts) > 1 and Path(*parts[1:]) == dict(listed)[WORKSPACE_SOURCE_LABEL].relative_to(root):
            return f"""{VAULT_INIT_MEMBER_PREFIX}{parts[0]}""", path
    return VAULT_INIT_CUSTOM, path
