from datetime import date
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.machine_update_checkout import GIT_TIME_LIMIT, GITHUB_ADDRESS_PATTERN
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_constants import RELEASE_COMMIT_TITLE, RELEASE_METADATA_FILES, RELEASE_TAG


# One file a release rewrites. `by` says who does it: `uv` for the two files `uv version` owns, `edit` for a file the release command edits
# itself. `places` counts the lines an edit changes, and is 0 for uv's files.
class VersionFile(TypedDict):
    path: str
    by: Literal["uv", "edit"]
    places: int


# What `devops self release` would do in the source folder as it is now, read without changing anything. `files` are the ones that carry the
# version. The rest is what publishing adds: the commit and the tag it makes, the branch and the repository it insists on, and whether the
# folder's `origin` is that repository and the tag is still free here. Nothing is fetched, so a tag that only exists online is not seen.
class ReleasePlan(TypedDict):
    version: str
    next_version: str
    problem: str
    files: list[VersionFile]
    commit_title: str
    tag: str
    tag_taken: bool
    branch: str
    repository: str
    origin_is_repository: bool


def read_release_plan(root: Path) -> ReleasePlan:
    import git

    from stackops.scripts.python.helpers.helpers_devops.stackops_release import plan_source_version_edits, read_stackops_project
    from stackops.scripts.python.helpers.helpers_devops.stackops_release_constants import STACKOPS_RELEASE_BRANCH, STACKOPS_RELEASE_REPOSITORY
    from stackops.scripts.python.helpers.helpers_devops.stackops_versioning import get_next_stackops_version

    plan: ReleasePlan = {
        "version": "", "next_version": "", "problem": "", "files": [], "commit_title": "", "tag": "", "tag_taken": False,
        "branch": STACKOPS_RELEASE_BRANCH, "repository": STACKOPS_RELEASE_REPOSITORY, "origin_is_repository": False,
    }
    try:
        declared = read_stackops_project(repo_root=root).get("version")
        if not isinstance(declared, str):
            raise ValueError("pyproject.toml has no version to start from.")
        plan["version"] = declared
        plan["next_version"] = get_next_stackops_version(current_version=declared, today=date.today())
    except (OSError, ValueError) as error:
        plan["problem"] = str(error)
        return plan
    plan["commit_title"] = RELEASE_COMMIT_TITLE.format(version=plan["next_version"])
    plan["tag"] = RELEASE_TAG.format(version=plan["next_version"])
    plan["files"] = [{"path": name, "by": "uv", "places": 0} for name in RELEASE_METADATA_FILES]
    try:
        with git.Repo(root) as repo:
            repo.git.update_environment(GIT_OPTIONAL_LOCKS="0")
            tracked = tuple(Path(name) for name in str(repo.git.ls_files("-z", kill_after_timeout=GIT_TIME_LIMIT)).split("\0") if name)
            plan["tag_taken"] = str(repo.git.tag("--list", plan["tag"], kill_after_timeout=GIT_TIME_LIMIT)) != ""
            # The command asks git for the address it fetches from and the one it pushes to, and wants both to be the release repository.
            # A folder with no remote called origin has neither.
            try:
                addresses = [
                    *str(repo.git.remote("get-url", "--all", "origin", kill_after_timeout=GIT_TIME_LIMIT)).splitlines(),
                    *str(repo.git.remote("get-url", "--push", "--all", "origin", kill_after_timeout=GIT_TIME_LIMIT)).splitlines(),
                ]
            except git.GitCommandError:
                addresses = []
    except (git.InvalidGitRepositoryError, git.NoSuchPathError, git.GitCommandError):
        return plan
    hosted = [GITHUB_ADDRESS_PATTERN.search(address) for address in addresses]
    plan["origin_is_repository"] = len(hosted) > 0 and all(
        found is not None and f"""github.com/{found.group(1)}/{found.group(2)}""".lower() == STACKOPS_RELEASE_REPOSITORY for found in hosted
    )
    for edit in plan_source_version_edits(repo_root=root, tracked_files=tracked, version=plan["next_version"]):
        before = root.joinpath(edit.path).read_bytes().decode("utf-8").splitlines()
        after = edit.content.decode("utf-8").splitlines()
        plan["files"].append({"path": edit.path.as_posix(), "by": "edit", "places": sum(1 for old, new in zip(before, after, strict=True) if old != new)})
    return plan
