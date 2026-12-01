import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_repos.cloud_repo_sync_archive import get_repo_remote_archive_path
from stackops.scripts.python.helpers.helpers_repos.local_status import RepositoryState, inspect_local_repository
from stackops.scripts.python.helpers.helpers_repos.spec_store import DEFAULT_REPOS_SPEC_PATH, load_repos_spec, load_repository_syncs
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_clouds import CloudAccount, CloudsProblem, read_clouds
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, failure_words, run_rclone
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import CLOUD_NAME
from stackops.scripts.python.helpers.helpers_webui.projects_constants import COPY_LOOK_FLAGS, COPY_LOOK_TIMEOUT_SECONDS, COPY_MISSING_EXIT_CODES
from stackops.scripts.python.helpers.helpers_webui.security_locker_keys import read_locker_state
from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path
from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError, read_default_rclone_remote


@dataclass(frozen=True)
class GuardProblem:
    status: int
    message: str


# A registered repository as the page lists it. `present` says a repository is at that path on this machine.
class GuardRepository(TypedDict):
    name: str
    path: str
    guarded: bool
    cloud: str
    present: bool


# What the page needs before anything is picked: whether GPG is here and has a key of this machine's own, which clouds rclone knows and
# which one StackOps uses when none is named, and the registered repositories. `list_problem` is why the project list cannot be read.
class GuardState(TypedDict):
    gpg: bool
    own_key: bool
    clouds_problem: CloudsProblem | None
    clouds_detail: str
    clouds: list[CloudAccount]
    default_cloud: str
    list_problem: str
    repositories: list[GuardRepository]


# One folder as the guard command would treat it. `cloud` and `remote_path` are where its encrypted copy is, or would be: `cloud_from` and
# `remote_from` say whether that was saved with the repository or worked out. `blocked` is why the command would refuse the folder.
class GuardTarget(TypedDict):
    path: str
    name: str
    state: RepositoryState
    changes: str
    branch: str | None
    committed_at: str | None
    registered: bool
    guarded: bool
    cloud: str
    cloud_from: Literal["chosen", "saved", "default", "none"]
    remote_path: str
    remote_from: Literal["saved", "home", "none"]
    include_ignored: bool
    blocked: str


# Whether the encrypted copy is in the cloud. `problem` is why the cloud could not be asked.
class CopyLook(TypedDict):
    found: bool
    size: int | None
    modified: str
    problem: str


def read_guard_state() -> GuardState:
    clouds = read_clouds()
    locker = read_locker_state()
    list_problem = ""
    repositories: list[GuardRepository] = []
    if DEFAULT_REPOS_SPEC_PATH.is_file():
        try:
            records = load_repos_spec(path=DEFAULT_REPOS_SPEC_PATH)["repos"]
        except (OSError, ValueError) as error:
            records = []
            list_problem = str(error)
        for record in sorted(records, key=lambda item: (item["sync"]["mode"] != "guard", item["name"].casefold(), item["parentDir"])):
            path = Path(record["parentDir"]).expanduser().joinpath(record["name"])
            sync = record["sync"]
            repositories.append(
                {"name": record["name"], "path": str(path), "guarded": sync["mode"] == "guard", "cloud": sync["cloud"] if sync["mode"] == "guard" else "", "present": path.joinpath(".git").exists()}
            )
    return {
        "gpg": locker["gpg"], "own_key": locker["own"] != "", "clouds_problem": clouds["problem"], "clouds_detail": clouds["detail"], "clouds": clouds["clouds"],
        "default_cloud": clouds["chosen"], "list_problem": list_problem, "repositories": repositories,
    }


# The same reading the command makes of its arguments (`cloud_repo_sync.main`), without running anything: a cloud that is named wins over the
# one saved with the repository, which wins over the default; the copy's place is the saved one, or the folder's place under the home folder.
def read_guard_target(path: str, base_directory: str, cloud: str) -> GuardTarget | GuardProblem:
    if path.strip() == "":
        return GuardProblem(status=400, message="Name the repository.")
    root = resolve_typed_path(path, base_directory=base_directory)
    local = inspect_local_repository(destination=root)
    try:
        sync = load_repository_syncs(specs_path=None).get(root.resolve())
    except (OSError, ValueError) as error:
        return GuardProblem(status=409, message=f"""The project list cannot be read: {error}""")
    target: GuardTarget = {
        "path": str(root), "name": root.name, "state": local.state, "changes": local.changes, "branch": local.branch,
        "committed_at": local.committed_at.isoformat() if local.committed_at is not None else None, "registered": sync is not None, "guarded": False, "cloud": "",
        "cloud_from": "none", "remote_path": "", "remote_from": "none", "include_ignored": False, "blocked": "",
    }
    if local.state == "Not a Git repo":
        return {**target, "blocked": "This folder is not a Git repository, so there is nothing to keep a copy of."}
    if sync is not None and sync["mode"] == "guard":
        target.update(guarded=True, cloud=sync["cloud"], cloud_from="saved", remote_path=sync["remotePath"], remote_from="saved", include_ignored=sync["ignoreGitignore"])
    else:
        try:
            root.resolve().relative_to(Path.home().resolve())
            target.update(remote_path=get_repo_remote_archive_path(repo_root=root).as_posix(), remote_from="home")
        except ValueError:
            return {**target, "blocked": "This folder is outside your home folder. A copy's place in the cloud is worked out from where the folder sits under the home folder, so only a repository inside it can get one here."}
        try:
            target.update(cloud=read_default_rclone_remote(), cloud_from="default")
        except DefaultRcloneRemoteConfigError:
            pass
    if cloud.strip() != "":
        target.update(cloud=cloud.strip(), cloud_from="chosen")
    return target


# Asks the cloud for the one file. Nothing is downloaded and nothing is changed.
def look_for_copy(cloud: str, remote_path: str) -> CopyLook | GuardProblem:
    if CLOUD_NAME.fullmatch(cloud) is None or remote_path.strip() == "":
        return GuardProblem(status=400, message="Name the cloud and the copy's place in it.")
    output = run_rclone(
        RcloneJob(process=None, stopped=False), ["lsjson", "--stat", f"""{cloud}:{remote_path}""", "--no-mimetype", "--use-json-log", *COPY_LOOK_FLAGS], piped="",
        timeout=COPY_LOOK_TIMEOUT_SECONDS,
    )
    look: CopyLook = {"found": False, "size": None, "modified": "", "problem": ""}
    if output.code in COPY_MISSING_EXIT_CODES:
        return look
    if output.code != 0:
        return {**look, "problem": failure_words(output)}
    match json.loads(output.stdout):
        case {"Size": int() as size, "ModTime": str() as modified}:
            return {**look, "found": True, "size": size if size >= 0 else None, "modified": modified}
        case _:
            return look
