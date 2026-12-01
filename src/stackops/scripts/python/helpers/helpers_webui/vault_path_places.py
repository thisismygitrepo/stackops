import getpass
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_cloud.backup_config import BackupConfig
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_path_constants import CUSTOM_PLACE, VaultPathBackupList, VaultPathBaseKind
from stackops.scripts.python.helpers.helpers_webui.vault_path_copies import VaultPathCopies, describe_copies, read_backup_list
from stackops.scripts.python.helpers.helpers_webui.vault_path_file import VaultPathFile, VaultPathSchema, describe_file, describe_schema
from stackops.scripts.python.helpers.helpers_webui.vault_path_git import VaultPathGit, describe_git
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.utils.managed_files import ManagedFileSpec, get_managed_file_spec
from stackops.utils.repos.constants import WORKSPACE_REPO_MARKER
from stackops.utils.repos.project import resolve_project_root


# The folder the page works in and what it is to the vault. `root` is the top folder a project's vault file is kept under: the top of the git
# project the folder is in, or the folder itself when it is a workspace of several. `projects` are the git projects a workspace holds.
class VaultPathBase(TypedDict):
    folder: str
    kind: VaultPathBaseKind
    root: str
    projects: list[str]


# One place a vault file can live. `name` is the command's own (`workspace`, `workspace:<member>`, `user`, `custom-file`). `anchor` is the
# folder that decides the place, and the rest of `path` is the same for every place of its kind. `first` says a tool that is not told which
# file to use reads this one.
class VaultPathPlace(TypedDict):
    name: str
    path: str
    anchor: str
    first: bool
    file: VaultPathFile
    schema: VaultPathSchema
    git: VaultPathGit
    copies: VaultPathCopies


# `places` are in the order the command reads them. `custom` is the file of the person's own choosing, when one was asked about.
# `account` is the one the web UI runs as, which "you" stands for where the page says who can read a file.
# `packaged_schema` is the schema this version of StackOps ships, which the one beside each vault file is a copy of.
class VaultPathView(TypedDict):
    base: VaultPathBase
    account: str
    places: list[VaultPathPlace]
    custom: VaultPathPlace | None
    packaged_schema: str


def read_vault_places(base_directory: str, custom: str) -> VaultPathView | VaultProblem:
    folder = Path(base_directory).expanduser().resolve()
    try:
        root = resolve_project_root(current_dir=folder)
        sources = vault_sources(str(folder))
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    kind: VaultPathBaseKind = "gone" if not folder.is_dir() else "none" if root is None else "repository" if root.joinpath(WORKSPACE_REPO_MARKER).exists() else "workspace"
    projects = sorted(child.name for child in folder.iterdir() if child.is_dir() and child.joinpath(WORKSPACE_REPO_MARKER).exists()) if kind == "workspace" else []
    spec = get_managed_file_spec("secrets")
    backup_list, backups = read_backup_list()
    # The command's own rule for a tool that names no file: the project's files that exist, and the person's own only when there are none.
    project_files = [name for name, path in sources if name != "user" and path.exists()]
    first = project_files if len(project_files) > 0 else ["user"]
    home = Path.home()
    project_root = folder if root is None else root
    chosen = None if custom.strip() == "" else custom_path(base_directory=str(folder), text=custom)
    return {
        "base": {"folder": str(folder), "kind": kind, "root": "" if root is None else str(root), "projects": projects},
        "account": getpass.getuser(),
        "places": [
            _place(
                name=name, path=path, anchor=home if name == "user" else project_root / name.partition(":")[2], first=name in first,
                spec=spec, backup_list=backup_list, backups=backups,
            )
            for name, path in sources
        ],
        "custom": None if chosen is None else _place(name=CUSTOM_PLACE, path=chosen, anchor=chosen.parent, first=False, spec=spec, backup_list=backup_list, backups=backups),
        "packaged_schema": str(spec.schema_source_path),
    }


# A path of the person's own choosing, read the way the command reads `--custom-path`, with the page's folder standing in for the terminal's.
def custom_path(base_directory: str, text: str) -> Path:
    return Path(base_directory) / Path(text.strip()).expanduser()


# The file a place's name stands for, for the folder the page works in. None for a name that is no place there.
def place_path(base_directory: str, name: str, custom: str) -> Path | None | VaultProblem:
    if name == CUSTOM_PLACE:
        return None if custom.strip() == "" else custom_path(base_directory=base_directory, text=custom)
    try:
        return dict(vault_sources(base_directory)).get(name)
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))


def _place(name: str, path: Path, anchor: Path, first: bool, spec: ManagedFileSpec, backup_list: VaultPathBackupList, backups: BackupConfig) -> VaultPathPlace:
    return {
        "name": name, "path": str(path), "anchor": str(anchor), "first": first,
        "file": describe_file(path), "schema": describe_schema(path=path, spec=spec), "git": describe_git(path),
        "copies": describe_copies(path=path, backup_list=backup_list, backups=backups),
    }
