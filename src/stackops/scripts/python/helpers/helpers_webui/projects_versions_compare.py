from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from git.exc import GitCommandError, InvalidGitRepositoryError, NoSuchPathError
from git.repo import Repo

from stackops.scripts.python.helpers.helpers_repos.spec_store import load_repository_syncs
from stackops.scripts.python.helpers.helpers_repos.version_capture import VersionOperationError
from stackops.scripts.python.helpers.helpers_repos.version_checkout import checkout_declared_version
from stackops.scripts.python.helpers.helpers_repos.version_constants import VERSIONS_FILE_NAME
from stackops.scripts.python.helpers.helpers_repos.version_models import DeclaredVersion, RepositorySnapshot
from stackops.scripts.python.helpers.helpers_repos.version_paths import snapshot_repository_path
from stackops.scripts.python.helpers.helpers_repos.version_status import inspect_declared_version
from stackops.scripts.python.helpers.helpers_repos.version_store import find_declared_version, load_versions_file
from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path


# Why a question about a version has no answer, as a sentence fit to show.
@dataclass(frozen=True)
class VersionProblem:
    status: int
    message: str


class Standing(TypedDict):
    branch: str | None
    commit: str


# One repository of a version beside where it stands now. `state` and `detail` are the command's own verdict. `ahead` counts the commits the
# repository has now that the version does not, `behind` the other way round; both are nothing when one of the two commits is not there.
class ComparedRepository(TypedDict):
    path: str
    state: str
    detail: str
    saved: Standing
    now: Standing | None
    ahead: int | None
    behind: int | None
    guarded: bool


class ComparisonView(TypedDict):
    version: str
    repositories: list[ComparedRepository]


# What going back would do to one repository. `changed` is false for one that is there already; `needs_fetch` says the commit has to be
# brought in first, from the Git host or, for a `guarded` one, from its encrypted copy.
class PreviewedRepository(TypedDict):
    path: str
    branch: str | None
    commit: str
    changed: bool
    needs_fetch: bool
    guarded: bool
    now: Standing | None


# `blocked` is the command's reason for refusing to go back at all, or empty.
class PreviewView(TypedDict):
    version: str
    blocked: str
    repositories: list[PreviewedRepository]


def _declared(directory: str, base_directory: str, version: str) -> tuple[Path, DeclaredVersion] | VersionProblem:
    workspace = resolve_typed_path(directory, base_directory=base_directory).resolve()
    try:
        versions_file = load_versions_file(path=workspace.joinpath(VERSIONS_FILE_NAME), allow_missing=False)
        return workspace, find_declared_version(versions_file=versions_file, version=version)
    except ValueError as error:
        return VersionProblem(status=404, message=str(error))


def _standing(workspace: Path, snapshot: RepositorySnapshot) -> tuple[Standing | None, int | None, int | None]:
    try:
        with Repo(snapshot_repository_path(repos_root=workspace, snapshot=snapshot), search_parent_directories=False) as repository:
            if not repository.head.is_valid():
                return None, None, None
            now: Standing = {"branch": None if repository.head.is_detached else repository.active_branch.name, "commit": repository.head.commit.hexsha.lower()}
            if now["commit"] == snapshot["commit"]:
                return now, 0, 0
            try:
                counts: str = repository.git.rev_list("--left-right", "--count", f"""{snapshot["commit"]}...HEAD""")
            except GitCommandError:
                # The version's commit is not in this repository yet, so there is nothing to count from.
                return now, None, None
            behind, ahead = (int(count) for count in counts.split())
            return now, ahead, behind
    except (InvalidGitRepositoryError, NoSuchPathError):
        return None, None, None


# The command's own comparison (`devops repos version status`), with where each repository stands now added to it. For repositories synced
# through Git it asks every Git host which branches it has, so it needs the network and takes as long as the hosts do.
def compare_version(directory: str, base_directory: str, version: str) -> ComparisonView | VersionProblem:
    found = _declared(directory, base_directory=base_directory, version=version)
    if isinstance(found, VersionProblem):
        return found
    workspace, declared = found
    try:
        statuses = inspect_declared_version(repos_root=workspace, declared_version=declared, specs_path=None)
    except (OSError, ValueError, VersionOperationError) as error:
        return VersionProblem(status=502, message=str(error))
    repositories: list[ComparedRepository] = []
    for status in statuses:
        snapshot = status["snapshot"]
        now, ahead, behind = _standing(workspace, snapshot=snapshot)
        repositories.append(
            {
                "path": snapshot["path"], "state": status["state"].value, "detail": status["detail"], "saved": {"branch": snapshot["branch"], "commit": snapshot["commit"]},
                "now": now, "ahead": ahead, "behind": behind, "guarded": snapshot["sync"]["mode"] == "guard",
            }
        )
    return {"version": declared["version"], "repositories": repositories}


# The command's dry run (`devops repos version checkout --dry-run`): it checks every repository and changes none. It stops at the first
# repository that is in the way, and its sentence about that one is what `blocked` holds.
def preview_checkout(directory: str, base_directory: str, version: str) -> PreviewView | VersionProblem:
    found = _declared(directory, base_directory=base_directory, version=version)
    if isinstance(found, VersionProblem):
        return found
    workspace, declared = found
    try:
        results = checkout_declared_version(repos_root=workspace, declared_version=declared, dry_run=True, specs_path=None, pwd=None)
        syncs = load_repository_syncs(specs_path=None)
    except (OSError, ValueError, VersionOperationError) as error:
        return {"version": declared["version"], "blocked": str(error), "repositories": []}
    snapshots = {snapshot["path"]: snapshot for snapshot in declared["repositories"]}
    return {
        "version": declared["version"], "blocked": "",
        "repositories": [
            {
                "path": result["path"], "branch": result["branch"], "commit": result["commit"], "changed": result["changed"], "needs_fetch": result["needsFetch"],
                "guarded": syncs.get(snapshot_repository_path(repos_root=workspace, snapshot=snapshots[result["path"]]), snapshots[result["path"]]["sync"])["mode"] == "guard",
                "now": _standing(workspace, snapshot=snapshots[result["path"]])[0],
            }
            for result in results
        ],
    }
