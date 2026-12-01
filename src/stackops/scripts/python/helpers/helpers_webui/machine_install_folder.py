import os
from itertools import islice
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.machine_install_constants import ENTRIES_COUNTED, REFS_SHOWN
from stackops.scripts.python.helpers.helpers_webui.machine_update_checkout import GIT_TIME_LIMIT, CheckoutView, read_checkout
from stackops.scripts.python.helpers.helpers_webui.software_versions import NUMBER_PATTERN

# What sits at a path, in the terms the clone command decides by: nothing, an empty folder, a folder with a git checkout in it, a folder holding
# other things, or something that is not a folder. It clones into the first two, works on the third and refuses the last two.
type FolderKind = Literal["missing", "empty", "checkout", "occupied", "file"]


# One folder as a place for the StackOps source. `above` is the nearest folder that exists, the folder itself when it does, and `writable` says
# this user may write there. `entries` counts what an occupied folder holds, and `entries_capped` says the count stopped at its limit.
# `project` says a pyproject.toml is there, which an install from the folder needs, and `stackops` that it declares StackOps. For a checkout, `checkout` is how git sees it, `shallow` says its
# history was cut short, and `branches` and `tags` are the names it knows, its own and its remote's. `usual` marks the folder the update and
# the install look in.
class FolderView(TypedDict):
    path: str
    kind: FolderKind
    usual: bool
    above: str
    writable: bool
    entries: int
    entries_capped: bool
    project: bool
    stackops: bool
    shallow: bool
    checkout: CheckoutView | None
    branches: list[str]
    tags: list[str]


def newest_first(tags: set[str]) -> list[str]:
    return sorted(tags, key=lambda tag: ([int(number) for number in NUMBER_PATTERN.findall(tag)], tag), reverse=True)[:REFS_SHOWN]


# The branch and tag names a checkout knows, read from its own records. Nothing is fetched. A branch only its remote has is listed by its
# plain name, which is what `git checkout` takes to start following it.
def read_local_refs(root: Path) -> tuple[list[str], list[str]]:
    import git

    try:
        with git.Repo(root) as repo:
            lines = str(repo.git.for_each_ref("--format=%(refname)", "refs/heads", "refs/remotes/origin", "refs/tags", kill_after_timeout=GIT_TIME_LIMIT)).splitlines()
    except (git.InvalidGitRepositoryError, git.NoSuchPathError, git.GitCommandError):
        return ([], [])
    branches = {line.removeprefix("refs/heads/") for line in lines if line.startswith("refs/heads/")}
    branches |= {line.removeprefix("refs/remotes/origin/") for line in lines if line.startswith("refs/remotes/origin/") and line != "refs/remotes/origin/HEAD"}
    return (sorted(branches)[:REFS_SHOWN], newest_first({line.removeprefix("refs/tags/") for line in lines if line.startswith("refs/tags/")}))


# The same checks the clone command makes, in its order, so the page and the command agree on what the folder is.
def read_folder(path: Path) -> FolderView:
    from stackops.scripts.python.helpers.helpers_devops.stackops_release import read_stackops_project
    from stackops.utils.source_of_truth import STACKOPS_REPO_DIR

    above = next((folder for folder in [path, *path.parents] if folder.exists()), Path(path.anchor))
    kind: FolderKind
    entries = 0
    if not path.exists():
        kind = "missing"
    elif not path.is_dir():
        kind = "file"
    elif path.joinpath(".git").exists():
        kind = "checkout"
    else:
        try:
            entries = sum(1 for _ in islice(path.iterdir(), ENTRIES_COUNTED))
        except OSError:
            entries = 1
        kind = "occupied" if entries > 0 else "empty"
    project = kind in ("checkout", "occupied") and path.joinpath("pyproject.toml").is_file()
    stackops = False
    if project:
        try:
            stackops = read_stackops_project(repo_root=path).get("name") == "stackops"
        except (OSError, ValueError):
            stackops = False
    branches, tags = read_local_refs(root=path) if kind == "checkout" else ([], [])
    return {
        "path": str(path),
        "kind": kind,
        "usual": path == STACKOPS_REPO_DIR,
        "above": str(above),
        "writable": os.access(above, os.W_OK),
        "entries": entries,
        "entries_capped": entries >= ENTRIES_COUNTED,
        "project": project,
        "stackops": stackops,
        "shallow": kind == "checkout" and path.joinpath(".git", "shallow").is_file(),
        "checkout": read_checkout(root=path) if kind == "checkout" else None,
        "branches": branches,
        "tags": tags,
    }
