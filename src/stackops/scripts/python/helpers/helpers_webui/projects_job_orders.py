from dataclasses import dataclass
from typing import Final, Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.security_paths import resolve_typed_path

type GuardMode = Literal["merge", "overwrite-local", "overwrite-remote"]
type ConflictChoice = Literal["ask", "stop-on-conflict", "merge-accept-remote", "merge-accept-local"]
type IgnoredFiles = Literal["", "include", "respect"]

GUARD_MODES: Final[tuple[GuardMode, ...]] = ("merge", "overwrite-local", "overwrite-remote")
CONFLICT_CHOICES: Final[tuple[ConflictChoice, ...]] = ("ask", "stop-on-conflict", "merge-accept-remote", "merge-accept-local")
IGNORED_FILES: Final[tuple[IgnoredFiles, ...]] = ("", "include", "respect")
# The line the run ends on when it worked: how it ended, for the page to say in its own words.
RESULT_MARKER: Final[str] = "stackops-job-result "


# One sync of a repository with its encrypted copy, with the command's own option values. An empty `cloud`, `message` or `gitignore` leaves
# that choice to the command.
class GuardOrder(TypedDict):
    job: Literal["guard"]
    repo: str
    cloud: str
    mode: GuardMode
    on_conflict: ConflictChoice
    message: str
    gitignore: IgnoredFiles
    create_remote: bool
    password: str


class CheckoutOrder(TypedDict):
    job: Literal["checkout"]
    directory: str
    version: str
    password: str


type JobOrder = GuardOrder | CheckoutOrder


@dataclass(frozen=True)
class JobRefusal:
    message: str


# What the page sends for a run that takes a typed password. Paths are settled here, so the run is handed places and not text to read again.
def parse_job_order(body: object) -> JobOrder | JobRefusal:
    if not isinstance(body, dict):
        return JobRefusal(message="Expected a JSON object.")
    payload = cast(dict[str, object], body)
    password, base = payload.get("password"), payload.get("base")
    if not isinstance(password, str) or password == "":
        return JobRefusal(message="Type a password first.")
    # GPG reads the password as one line, so anything after a line break would be dropped without a word.
    if "\n" in password or "\r" in password:
        return JobRefusal(message="A password cannot hold a line break.")
    if not isinstance(base, str):
        return JobRefusal(message="Say which folder relative paths are read from.")
    match payload.get("job"):
        case "guard":
            repo, cloud, mode, on_conflict = payload.get("repo"), payload.get("cloud"), payload.get("mode"), payload.get("on_conflict")
            message, gitignore, create_remote = payload.get("message"), payload.get("gitignore"), payload.get("create_remote")
            if not isinstance(repo, str) or repo.strip() == "" or not isinstance(cloud, str) or not isinstance(message, str) or not isinstance(create_remote, bool):
                return JobRefusal(message="Say which repository to sync.")
            if mode not in GUARD_MODES or on_conflict not in CONFLICT_CHOICES or gitignore not in IGNORED_FILES:
                return JobRefusal(message="The choices of this sync are not ones the command takes.")
            return {
                "job": "guard", "repo": str(resolve_typed_path(repo, base_directory=base)), "cloud": cloud.strip(), "mode": mode, "on_conflict": on_conflict,
                "message": message.strip(), "gitignore": gitignore, "create_remote": create_remote, "password": password,
            }
        case "checkout":
            directory, version = payload.get("directory"), payload.get("version")
            if not isinstance(directory, str) or directory.strip() == "" or not isinstance(version, str) or version == "":
                return JobRefusal(message="Say which version to go back to, and in which folder.")
            return {"job": "checkout", "directory": str(resolve_typed_path(directory, base_directory=base)), "version": version, "password": password}
        case _:
            return JobRefusal(message="That is not a run this page starts.")
