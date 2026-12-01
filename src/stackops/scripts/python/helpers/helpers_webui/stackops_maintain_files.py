import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.machine_update_checkout import GIT_TIME_LIMIT
from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_constants import SKILL_REFERENCE_NAMES

type BuildId = Literal["cli-graph", "charts", "skill-refs", "graph"]
# What a tool's files are built from: StackOps's own Python code, the command snapshot, or the code together with the project file.
type BuildSource = Literal["code", "snapshot", "code_and_project"]
# Git's view of one file: as committed, changed since, new to git, left out by an ignore rule, or not there. `unknown` is a folder git cannot read.
type GitView = Literal["clean", "changed", "new", "ignored", "missing", "unknown"]
# `behind` means something a tool builds from changed after its files were written. It is a hint: the files may still come out the same.
type BuildStanding = Literal["missing", "behind", "current"]


@dataclass(frozen=True, slots=True)
class BuildSpec:
    id: BuildId
    arguments: tuple[str, ...]
    outputs: tuple[Path, ...]
    source: BuildSource
    needs_folder_install: bool


# `added` and `removed` count lines against the last commit, and are None where git has no such count (a new, ignored or binary file).
class BuiltFile(TypedDict):
    path: str
    exists: bool
    written_at: float | None
    size: int
    git: GitView
    added: int | None
    removed: int | None


# One tool with the files it writes. `rewrites` are files of another tool it writes on the way. `newer_sources` counts what it builds from
# that changed after its oldest file was written, and `source_changed_at` is the newest such change. `blocked` says the tool refuses to run
# here, because this web UI runs a copy of StackOps other than the source folder's.
class BuildTool(TypedDict):
    id: BuildId
    arguments: list[str]
    files: list[BuiltFile]
    rewrites: list[str]
    source: BuildSource
    sources: int
    newer_sources: int
    source_changed_at: float | None
    standing: BuildStanding
    blocked: bool


def build_specs() -> tuple[BuildSpec, ...]:
    from stackops.architecture_graph.cli import DEFAULT_OUTPUT_PATH
    from stackops.scripts.python.helpers.helpers_devops.cli_self_docs import CLI_GRAPH_RELATIVE_PATH, DOCS_ARTIFACT_SPECS
    from stackops.scripts.python.helpers.helpers_devops.stackops_skill_refs import STACKOPS_SKILL_REFERENCES_RELATIVE_PATH

    assets = ("devops", "self", "build-assets")
    return (
        BuildSpec(id="cli-graph", arguments=(*assets, "cli-graph"), outputs=(CLI_GRAPH_RELATIVE_PATH,), source="code", needs_folder_install=True),
        BuildSpec(
            id="charts", arguments=(*assets, "charts"), outputs=tuple(spec.output_relative_path for spec in DOCS_ARTIFACT_SPECS if spec.view == "sunburst"),
            source="snapshot", needs_folder_install=False,
        ),
        BuildSpec(
            id="skill-refs", arguments=(*assets, "skill-refs"), outputs=tuple(STACKOPS_SKILL_REFERENCES_RELATIVE_PATH / name for name in SKILL_REFERENCE_NAMES),
            source="code_and_project", needs_folder_install=True,
        ),
        BuildSpec(id="graph", arguments=("devops", "self", "build-graph"), outputs=(DEFAULT_OUTPUT_PATH,), source="code", needs_folder_install=False),
    )


# Git's word on each of `paths`, and the lines each one gained and lost since the last commit. Both only read.
def read_git_views(root: Path, paths: list[str]) -> tuple[dict[str, GitView], dict[str, tuple[int, int]]]:
    import git

    views: dict[str, GitView] = {}
    counts: dict[str, tuple[int, int]] = {}
    try:
        with git.Repo(root) as repo:
            repo.git.update_environment(GIT_OPTIONAL_LOCKS="0")
            status = str(repo.git.status("--porcelain=v1", "-z", "--ignored", "--untracked-files=all", "--", *paths, kill_after_timeout=GIT_TIME_LIMIT))
            tracked = set(str(repo.git.ls_files("-z", "--", *paths, kill_after_timeout=GIT_TIME_LIMIT)).split("\0"))
            # A folder with no commit yet has nothing to count against.
            numbers = str(repo.git.diff("--numstat", "HEAD", "--", *paths, kill_after_timeout=GIT_TIME_LIMIT)) if repo.head.is_valid() else ""
    except (git.InvalidGitRepositoryError, git.NoSuchPathError, git.GitCommandError):
        return {path: "unknown" for path in paths}, counts
    marks = {entry[3:]: entry[:2] for entry in status.split("\0") if len(entry) > 3}
    for path in paths:
        mark = marks.get(path, "")
        views[path] = "new" if mark == "??" else "ignored" if mark == "!!" else "changed" if mark != "" else "clean" if path in tracked else "missing"
    for line in numbers.splitlines():
        added, removed, name = line.split("\t", 2)
        if added.isdecimal() and removed.isdecimal():
            counts[name] = (int(added), int(removed))
    return views, counts


# Every tool with its files as they are on disk now and as git sees them. One walk over the code tells every tool how much of it changed
# since its files were written; nothing is built or compared by content.
def read_build_tools(root: Path, runs_from_folder: bool) -> list[BuildTool]:
    from stackops.architecture_graph.cli import DEFAULT_SOURCE_ROOT
    from stackops.scripts.python.helpers.helpers_devops.cli_self_docs import CLI_GRAPH_RELATIVE_PATH

    specs = build_specs()
    code_times: list[float] = []
    for folder, _folders, names in os.walk(root / DEFAULT_SOURCE_ROOT):
        code_times.extend(os.stat(os.path.join(folder, name)).st_mtime for name in names if name.endswith(".py"))
    snapshot = root / CLI_GRAPH_RELATIVE_PATH
    project = root / "pyproject.toml"
    source_times: dict[BuildSource, list[float]] = {
        "code": code_times,
        "snapshot": [snapshot.stat().st_mtime] if snapshot.is_file() else [],
        "code_and_project": [*code_times, *([project.stat().st_mtime] if project.is_file() else [])],
    }
    views, counts = read_git_views(root=root, paths=[output.as_posix() for spec in specs for output in spec.outputs])
    tools: list[BuildTool] = []
    for spec in specs:
        files: list[BuiltFile] = []
        for output in spec.outputs:
            name = output.as_posix()
            target = root / output
            exists = target.is_file()
            details = target.stat() if exists else None
            added, removed = counts.get(name, (None, None))
            files.append(
                {
                    "path": name, "exists": exists, "written_at": None if details is None else details.st_mtime, "size": 0 if details is None else details.st_size,
                    "git": views[name] if exists or views[name] == "unknown" else "missing", "added": added, "removed": removed,
                }
            )
        written = [entry["written_at"] for entry in files if entry["written_at"] is not None]
        times = source_times[spec.source]
        newer = sum(1 for moment in times if moment > min(written)) if len(written) > 0 else 0
        standing: BuildStanding = "missing" if len(written) < len(files) else "behind" if newer > 0 else "current"
        tools.append(
            {
                "id": spec.id,
                "arguments": list(spec.arguments),
                "files": files,
                # The skill's maps are made from a snapshot the tool writes afresh first.
                "rewrites": [CLI_GRAPH_RELATIVE_PATH.as_posix()] if spec.id == "skill-refs" else [],
                "source": spec.source,
                "sources": len(times),
                "newer_sources": newer,
                "source_changed_at": max(times) if len(times) > 0 else None,
                "standing": standing,
                "blocked": spec.needs_folder_install and not runs_from_folder,
            }
        )
    return tools
