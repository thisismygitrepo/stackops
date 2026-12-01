from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, TypedDict

from stackops.utils.schemas.installer.installer_types import InstallerData

type CatalogId = Literal["library", "user"]
# Why a catalog's dates cannot be refreshed from the page: the file belongs to an installed package, there is no such file, it does not load,
# or nothing in it is on GitHub.
type RefreshBlocker = Literal["", "packaged", "missing", "unreadable", "nothing"]


# One app whose project is on GitHub. `replaced` marks a built-in entry that the person's own catalog has an entry of the same name for, which
# is the one every command then uses. `offered` is false for an app that has no installer for this system.
class ProjectRow(TypedDict):
    name: str
    summary: str
    repository: str
    catalog: CatalogId
    replaced: bool
    last_commit: str
    checked_at: str
    installed: bool
    offered: bool


# One catalog file. `entries` counts every app in it and `apps` the ones on GitHub. `tracked` says the file lies in the StackOps source folder, where git follows it. `reformats` says a refresh would write the
# file in another layout than it has now, so comments and the person's own order of lines would go.
class CatalogView(TypedDict):
    id: CatalogId
    path: str
    exists: bool
    problem: str
    entries: int
    apps: int
    repositories: int
    blocker: RefreshBlocker
    tracked: bool
    reformats: bool


class ActivityView(TypedDict):
    projects: list[ProjectRow]
    catalogs: list[CatalogView]
    report_path: str


@dataclass(frozen=True, slots=True)
class ActivityProblem:
    message: str


# A saved moment in UTC. One that is missing, or is not a time with a zone, counts as not saved: the report command stops on such a value, and a
# refresh writes a good one in its place.
def utc_moment(value: str | None) -> str:
    if value is None:
        return ""
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        return ""
    return "" if moment.utcoffset() is None else moment.astimezone(UTC).isoformat(timespec="seconds")


def read_catalog_projects(installers: list[InstallerData], catalog: CatalogId, replaced_names: set[str]) -> tuple[list[ProjectRow], list[str]]:
    from stackops.utils.cli_utils.command_lookup import check_tool_exists
    from stackops.utils.installer_utils.install_request_logic import resolve_installer_pattern
    from stackops.utils.installer_utils.installer_class import Installer
    from stackops.utils.installer_utils.update_github_commit_dates import github_repository
    from stackops.utils.schemas.installer.installer_types import get_normalized_arch, get_os_name

    operating_system, architecture = get_os_name(), get_normalized_arch()
    projects: list[ProjectRow] = []
    problems: list[str] = []
    for installer in installers:
        # An address on GitHub that is not a repository's stops the report and the refresh commands. Here it is named, and the rest is listed.
        try:
            repository = github_repository(repo_url=installer["repoURL"])
        except RuntimeError as error:
            problems.append(f"""{installer["appName"]}: {error}""")
            continue
        if repository is None:
            continue
        projects.append(
            {
                "name": installer["appName"],
                "summary": installer["doc"],
                "repository": repository,
                "catalog": catalog,
                "replaced": installer["appName"].casefold() in replaced_names,
                "last_commit": utc_moment(value=installer.get("lastCommitDate")),
                "checked_at": utc_moment(value=installer.get("lastCommitDateCheckDate")),
                "installed": check_tool_exists(tool_name=Installer(installer).get_exe_name()),
                "offered": resolve_installer_pattern(installer_data=installer, operating_system=operating_system, architecture=architecture) is not None,
            }
        )
    return projects, problems


def describe_catalog(
    catalog: CatalogId, path: Path, exists: bool, entries: int, projects: list[ProjectRow], problem: str, tracked: bool, reformats: bool
) -> CatalogView:
    blocker: RefreshBlocker
    if not exists:
        blocker = "missing"
    elif problem != "":
        blocker = "unreadable"
    elif len(projects) == 0:
        blocker = "nothing"
    elif catalog == "library" and not tracked:
        blocker = "packaged"
    else:
        blocker = ""
    return {
        "id": catalog,
        "path": str(path),
        "exists": exists,
        "problem": problem,
        "entries": entries,
        "apps": len(projects),
        "repositories": len({project["repository"].casefold() for project in projects}),
        "blocker": blocker,
        "tracked": tracked,
        "reformats": reformats,
    }


# Both catalogs as they are saved, each entry with the dates the refresh command last wrote into it. Nothing is asked of GitHub here.
def read_project_activity() -> ActivityView | ActivityProblem:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
    from stackops.utils.installer_utils.github_commit_dates_constants import COMMIT_DATE_REPORT_PATH
    from stackops.utils.installer_utils.installer_catalog import (
        LIBRARY_INSTALLER_DATA_PATH,
        USER_INSTALLER_DATA_PATH,
        InstallerDataFileError,
        installer_data_file_text,
        load_installer_data_file,
    )

    try:
        library_installers = load_installer_data_file(path=LIBRARY_INSTALLER_DATA_PATH)["installers"]
    except InstallerDataFileError as error:
        return ActivityProblem(message=str(error))
    user_exists = USER_INSTALLER_DATA_PATH.exists()
    user_installers: list[InstallerData] = []
    user_problem = ""
    user_reformats = False
    if user_exists:
        try:
            user_catalog = load_installer_data_file(path=USER_INSTALLER_DATA_PATH)
        except InstallerDataFileError as error:
            user_problem = str(error)
        else:
            user_installers = user_catalog["installers"]
            # The refresh writes the whole file from what it loaded. A file that already reads back the same loses nothing but its old dates.
            user_reformats = installer_data_file_text(path=USER_INSTALLER_DATA_PATH, catalog=user_catalog) != USER_INSTALLER_DATA_PATH.read_text(encoding="utf-8")
    user_names = {installer["appName"].casefold() for installer in user_installers}
    library_projects, library_problems = read_catalog_projects(installers=library_installers, catalog="library", replaced_names=user_names)
    user_projects, user_problems = read_catalog_projects(installers=user_installers, catalog="user", replaced_names=set())
    # Rewriting the built-in catalog is the maintainer's job: it is only offered where StackOps runs from its source folder.
    source_root = developer_repo_root()
    library_tracked = source_root is not None and LIBRARY_INSTALLER_DATA_PATH.resolve().is_relative_to(source_root.resolve())
    return {
        "projects": [*library_projects, *user_projects],
        "catalogs": [
            describe_catalog(
                catalog="library", path=LIBRARY_INSTALLER_DATA_PATH, exists=True, entries=len(library_installers), projects=library_projects,
                problem=" ".join(library_problems), tracked=library_tracked, reformats=False,
            ),
            describe_catalog(
                catalog="user", path=USER_INSTALLER_DATA_PATH, exists=user_exists, entries=len(user_installers), projects=user_projects,
                problem=user_problem or " ".join(user_problems), tracked=False, reformats=user_reformats,
            ),
        ],
        "report_path": str(COMMIT_DATE_REPORT_PATH),
    }
