from collections import Counter
from pathlib import Path
from typing import TypedDict

from git.exc import GitCommandError, InvalidGitRepositoryError, NoSuchPathError
from git.repo import Repo

from stackops.scripts.python.helpers.helpers_repos.spec_store import DEFAULT_REPOS_SPEC_PATH, load_repos_spec
from stackops.scripts.python.helpers.helpers_repos.version_constants import VERSIONS_FILE_NAME
from stackops.scripts.python.helpers.helpers_repos.version_models import DeclaredVersion
from stackops.scripts.python.helpers.helpers_repos.version_store import VersionStoreError, load_versions_file
from stackops.scripts.python.helpers.helpers_webui.projects_constants import WORKSPACE_CANDIDATE_LIMIT
from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path


# Where one repository stood when a version was saved. `dirty` says it held uncommitted work then, which a version cannot bring back.
class SnapshotView(TypedDict):
    path: str
    branch: str | None
    commit: str
    dirty: bool
    guarded: bool
    cloud: str


# `position` is the version's place in the file. Versions are only ever added at the end, so it is the order they were saved in.
class VersionView(TypedDict):
    version: str
    message: str
    position: int
    dirty: int
    guarded: int
    repositories: list[SnapshotView]


# A folder that holds registered repositories, as a workspace to offer.
class WorkspaceCandidate(TypedDict):
    path: str
    versions: int
    repositories: int


# The saved versions of one workspace. `chosen` says the server picked the workspace because none was named. `problem` is why the versions
# file cannot be read, when it cannot. `repositories_now` is how many repositories saving a version would find there today.
class VersionsView(TypedDict):
    workspace: str
    chosen: bool
    exists: bool
    file: str
    has_file: bool
    file_modified: float | None
    problem: str
    repositories_now: int
    versions: list[VersionView]
    candidates: list[WorkspaceCandidate]


# What "save a version" would find without looking into subfolders: the folder itself when it is a repository, else the repositories right inside it.
def _repositories_in(folder: Path) -> int:
    if folder.joinpath(".git").exists():
        return 1
    try:
        return sum(child.joinpath(".git").exists() for child in folder.iterdir())
    except PermissionError:
        return 0


# The versions a folder's file declares, or the sentence that says why the file cannot be read. A folder without the file has none.
def _declared_in(folder: Path) -> list[DeclaredVersion] | str:
    try:
        return load_versions_file(path=folder.joinpath(VERSIONS_FILE_NAME), allow_missing=True)["versions"]
    except VersionStoreError as error:
        return str(error)


# The folders the registered repositories sit in, the fullest first: each is a workspace someone could have saved versions for.
def read_workspace_candidates() -> list[WorkspaceCandidate]:
    if not DEFAULT_REPOS_SPEC_PATH.is_file():
        return []
    try:
        records = load_repos_spec(path=DEFAULT_REPOS_SPEC_PATH)["repos"]
    except (OSError, ValueError):
        return []
    parents = Counter(Path(record["parentDir"]).expanduser().absolute() for record in records)
    candidates: list[WorkspaceCandidate] = []
    for folder, _registered in parents.most_common(WORKSPACE_CANDIDATE_LIMIT):
        if not folder.is_dir():
            continue
        declared = _declared_in(folder)
        candidates.append({"path": str(folder), "versions": len(declared) if isinstance(declared, list) else 0, "repositories": _repositories_in(folder)})
    return candidates


# With no folder named, the page opens on the first workspace that has versions, then on the one with the most registered repositories, then
# on the home folder: there is something to look at before anything is typed.
def read_versions(directory: str, base_directory: str) -> VersionsView:
    candidates = read_workspace_candidates()
    if directory.strip() != "":
        workspace = resolve_typed_path(directory, base_directory=base_directory).resolve()
    else:
        holding = [candidate for candidate in candidates if candidate["versions"] > 0] or candidates
        workspace = Path(holding[0]["path"]).resolve() if holding else Path.home().resolve()
    file = workspace.joinpath(VERSIONS_FILE_NAME)
    view: VersionsView = {
        "workspace": str(workspace), "chosen": directory.strip() == "", "exists": workspace.is_dir(), "file": str(file), "has_file": file.is_file(),
        "file_modified": file.stat().st_mtime if file.is_file() else None, "problem": "", "repositories_now": 0, "versions": [],
        "candidates": [candidate for candidate in candidates if Path(candidate["path"]).resolve() != workspace],
    }
    if not view["exists"]:
        return view
    view["repositories_now"] = _repositories_in(workspace)
    declared = _declared_in(workspace)
    if isinstance(declared, str):
        return {**view, "problem": declared}
    view["versions"] = [
        {
            "version": version["version"], "message": version["message"], "position": position,
            "dirty": sum(snapshot["isDirty"] for snapshot in version["repositories"]),
            "guarded": sum(snapshot["sync"]["mode"] == "guard" for snapshot in version["repositories"]),
            "repositories": [
                {
                    "path": snapshot["path"], "branch": snapshot["branch"], "commit": snapshot["commit"], "dirty": snapshot["isDirty"],
                    "guarded": snapshot["sync"]["mode"] == "guard", "cloud": snapshot["sync"]["cloud"] if snapshot["sync"]["mode"] == "guard" else "",
                }
                for snapshot in version["repositories"]
            ],
        }
        for position, version in enumerate(declared)
    ]
    return view


# A version does not record when it was saved. What it does hold is the commit each repository was on, so the date of the newest of those
# says "not before this". Each repository is asked once for all the commits the versions name; a commit it does not have yet is left out.
def read_version_dates(directory: str, base_directory: str) -> dict[str, float | None]:
    workspace = resolve_typed_path(directory, base_directory=base_directory).resolve()
    declared = _declared_in(workspace) if workspace.is_dir() else []
    if isinstance(declared, str):
        return {}
    wanted: dict[str, set[str]] = {}
    for version in declared:
        for snapshot in version["repositories"]:
            wanted.setdefault(snapshot["path"], set()).add(snapshot["commit"])
    committed: dict[tuple[str, str], float] = {}
    for relative, commits in wanted.items():
        try:
            with Repo(workspace.joinpath(relative), search_parent_directories=False) as repository:
                listing: str = repository.git.log("--no-walk=unsorted", "--ignore-missing", "--format=%H %ct", *sorted(commits))
        except (InvalidGitRepositoryError, NoSuchPathError, GitCommandError):
            continue
        for line in listing.splitlines():
            commit, _space, stamp = line.partition(" ")
            committed[(relative, commit)] = float(stamp)
    return {
        version["version"]: max((committed[key] for snapshot in version["repositories"] if (key := (snapshot["path"], snapshot["commit"])) in committed), default=None)
        for version in declared
    }
