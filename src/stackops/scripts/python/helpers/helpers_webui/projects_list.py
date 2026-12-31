from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import TypedDict

from git.exc import GitCommandError, InvalidGitRepositoryError, NoSuchPathError
from git.repo import Repo

from stackops.scripts.python.helpers.helpers_repos.local_status import RepositoryState, inspect_local_repository
from stackops.scripts.python.helpers.helpers_repos.spec_store import DEFAULT_REPOS_SPEC_PATH, load_repos_spec, repo_record_path
from stackops.scripts.python.helpers.helpers_webui.projects_constants import LIST_READERS, REGISTER_SCAN_FOLDER_LIMIT
from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path
from stackops.utils.schemas.repos.repos_types import RepoRecordDict


# One project of the list with what Git knows about it without asking the network. `staged` counts the files a commit would take.
# `upstream` is the branch on the Git host this one follows or was pushed to, or empty; `ahead` and `behind` count commits against it as it
# was when the host was last asked, at `fetched_at`. `remotes` is how many Git hosts the repository knows.
class ProjectView(TypedDict):
    name: str
    path: str
    guarded: bool
    cloud: str
    remote_path: str
    state: RepositoryState
    changes: str
    staged: int
    branch: str | None
    committed_at: str | None
    remotes: int
    upstream: str
    ahead: int | None
    behind: int | None
    fetched_at: float | None


# The project list as the Projects page shows it. `listed` is false when there is no list yet; `problem` is why a list that is there
# cannot be read.
class ProjectsList(TypedDict):
    listed: bool
    problem: str
    projects: list[ProjectView]


# A repository found under a folder. `listed` says it is in the project list already.
class FoundRepository(TypedDict):
    name: str
    path: str
    listed: bool


# What adding a folder would do to the project list: the repositories found in it, and the listed ones under it that are gone, which the
# command drops. `cut_short` says the look stopped at its limit, so there may be more.
class RegisterPreview(TypedDict):
    folder: str
    exists: bool
    found: list[FoundRepository]
    gone: list[FoundRepository]
    cut_short: bool


def _project(record: RepoRecordDict) -> ProjectView:
    local = inspect_local_repository(destination=Path(record["parentDir"]).joinpath(record["name"]))
    sync = record["sync"]
    view: ProjectView = {
        "name": record["name"], "path": str(local.path), "guarded": sync["mode"] == "guard", "cloud": sync["cloud"] if sync["mode"] == "guard" else "",
        "remote_path": sync["remotePath"] if sync["mode"] == "guard" else "", "state": local.state, "changes": local.changes, "staged": 0,
        "branch": local.branch, "committed_at": local.committed_at.isoformat() if local.committed_at is not None else None,
        "remotes": 0, "upstream": "", "ahead": None, "behind": None, "fetched_at": None,
    }
    if local.state not in {"Clean", "Changed"}:
        return view
    try:
        with Repo(local.path, search_parent_directories=False) as repository:
            git = repository.git(no_optional_locks=True)
            view["remotes"] = len(repository.remotes)
            staged: str = git.diff("--cached", "--name-only")
            view["staged"] = len(staged.splitlines())
            fetch_note = Path(repository.git_dir).joinpath("FETCH_HEAD")
            view["fetched_at"] = fetch_note.stat().st_mtime if fetch_note.is_file() else None
            if local.branch is not None and repository.head.is_valid():
                try:
                    upstream: str = git.rev_parse("--abbrev-ref", "--symbolic-full-name", "@{upstream}")
                except GitCommandError:
                    # The branch follows none. A push sends it to every Git host under its own name, so that branch there is what to measure against.
                    upstream = ""
                    for remote in repository.remotes:
                        try:
                            git.rev_parse("--verify", "--quiet", f"""refs/remotes/{remote.name}/{local.branch}""")
                        except GitCommandError:
                            continue
                        upstream = f"""{remote.name}/{local.branch}"""
                        break
                if upstream != "":
                    counts: str = git.rev_list("--left-right", "--count", f"""HEAD...{upstream}""")
                    ahead, behind = counts.split()
                    view.update(upstream=upstream, ahead=int(ahead), behind=int(behind))
    except (InvalidGitRepositoryError, NoSuchPathError, GitCommandError, OSError):
        return view
    return view


def read_projects() -> ProjectsList:
    if not DEFAULT_REPOS_SPEC_PATH.is_file():
        return {"listed": False, "problem": "", "projects": []}
    try:
        records = load_repos_spec(path=DEFAULT_REPOS_SPEC_PATH)["repos"]
    except (OSError, ValueError) as error:
        return {"listed": True, "problem": str(error), "projects": []}
    ordered = sorted(records, key=lambda record: (record["name"].casefold(), record["parentDir"]))
    with ThreadPoolExecutor(max_workers=LIST_READERS) as readers:
        return {"listed": True, "problem": "", "projects": list(readers.map(_project, ordered))}


# The same walk the register command makes: a folder that is a repository is one; otherwise every folder under it is looked into until a
# repository is met, hidden folders left out. It stops after a fixed number of folders, so a folder as wide as the home folder answers fast.
def preview_register(directory: str, base_directory: str) -> RegisterPreview:
    folder = resolve_typed_path(directory, base_directory=base_directory).resolve()
    preview: RegisterPreview = {"folder": str(folder), "exists": folder.is_dir(), "found": [], "gone": [], "cut_short": False}
    if not preview["exists"]:
        return preview
    listed: set[Path] = set()
    if DEFAULT_REPOS_SPEC_PATH.is_file():
        try:
            listed = {repo_record_path(record) for record in load_repos_spec(path=DEFAULT_REPOS_SPEC_PATH)["repos"]}
        except (OSError, ValueError):
            listed = set()
    found: list[Path] = []
    waiting: list[Path] = [folder]
    looked = 0
    while waiting:
        current = waiting.pop()
        if current.joinpath(".git").exists():
            found.append(current)
            continue
        looked += 1
        if looked > REGISTER_SCAN_FOLDER_LIMIT:
            preview["cut_short"] = True
            break
        try:
            waiting.extend(child for child in current.iterdir() if child.is_dir() and not child.name.startswith("."))
        except OSError:
            continue
    here = {path.resolve() for path in found}
    preview["found"] = [{"name": path.name, "path": str(path), "listed": path.resolve() in listed} for path in sorted(found, key=lambda path: path.as_posix().casefold())]
    if not preview["cut_short"]:
        preview["gone"] = [
            {"name": path.name, "path": str(path), "listed": True} for path in sorted(listed, key=lambda path: path.as_posix().casefold())
            if path.is_relative_to(folder) and path not in here
        ]
    return preview
