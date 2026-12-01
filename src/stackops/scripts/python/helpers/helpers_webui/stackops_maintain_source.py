import tomllib
from datetime import date
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.machine_update_checkout import GIT_TIME_LIMIT, CheckoutView, read_checkout


# Where the StackOps source folder stands, from this machine alone. `present` says there is one where every `devops self` command looks for
# it. `runs_from_folder` says this web UI and the tasks it starts run that folder's own code: two of the build tools refuse to write into a
# folder they do not run from. `releasable` is the release command's own test of the folder, without which the CLI does not offer it.
# `committed_version` is the version in the last commit, which differs from `version` after a bump that was not committed yet.
# `next_version` is what a release today would be called, and `next_problem` why that cannot be worked out.
class BenchState(TypedDict):
    folder: str
    present: bool
    runs_from_folder: bool
    served_from: str
    releasable: bool
    checkout: CheckoutView | None
    version: str
    committed_version: str
    next_version: str
    next_problem: str


def read_bench_state() -> BenchState:
    import git

    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
    from stackops.scripts.python.helpers.helpers_devops.stackops_release import is_stackops_repository, read_stackops_project
    from stackops.scripts.python.helpers.helpers_devops.stackops_versioning import get_next_stackops_version
    from stackops.utils.source_of_truth import REPO_ROOT, STACKOPS_REPO_DIR

    root = developer_repo_root()
    if root is None:
        return {
            "folder": str(STACKOPS_REPO_DIR), "present": False, "runs_from_folder": False, "served_from": str(REPO_ROOT), "releasable": False, "checkout": None,
            "version": "", "committed_version": "", "next_version": "", "next_problem": "",
        }
    checkout = read_checkout(root=root)
    version = checkout["version"]
    # A folder git cannot read still says which version it holds.
    if version == "":
        try:
            version = str(read_stackops_project(repo_root=root).get("version", ""))
        except (OSError, ValueError):
            version = ""
    committed_version = ""
    if checkout["problem"] == "" and checkout["head"] is not None:
        try:
            with git.Repo(root) as repo:
                committed = cast(dict[str, dict[str, object]], tomllib.loads(str(repo.git.show("HEAD:pyproject.toml", kill_after_timeout=GIT_TIME_LIMIT))))
            declared = committed.get("project", {}).get("version")
            committed_version = declared if isinstance(declared, str) else ""
        except (git.GitCommandError, tomllib.TOMLDecodeError):
            committed_version = ""
    next_version, next_problem = "", ""
    try:
        next_version = get_next_stackops_version(current_version=version, today=date.today())
    except ValueError as error:
        next_problem = str(error)
    return {
        "folder": str(root),
        "present": True,
        "runs_from_folder": REPO_ROOT.resolve() == root.resolve(),
        "served_from": str(REPO_ROOT),
        "releasable": is_stackops_repository(repo_root=root),
        "checkout": checkout,
        "version": version,
        "committed_version": committed_version,
        "next_version": next_version,
        "next_problem": next_problem,
    }
