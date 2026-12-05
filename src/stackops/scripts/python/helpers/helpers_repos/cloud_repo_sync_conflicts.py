from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal, TypeAlias


if TYPE_CHECKING:
    from git.repo import Repo
    from rich.console import Console


type ConflictResolutionAction = Literal["ask", "stop-on-conflict", "merge-accept-remote", "merge-accept-local"]
ConflictResolutionOption: TypeAlias = Literal["ask", "a", "stop-on-conflict", "s", "merge-accept-remote", "r", "merge-accept-local", "l"]
type MergeConflictResolutionSide = Literal["local", "remote"]
type ConflictPathState = Literal["present", "deleted"]


@dataclass(frozen=True)
class MergeConflict:
    path: str
    local: ConflictPathState
    remote: ConflictPathState


class GuardMergeConflictError(RuntimeError):
    def __init__(self, repo_root: Path, conflicts: tuple[MergeConflict, ...], integration_root: Path) -> None:
        conflict_paths = ", ".join(conflict.path for conflict in conflicts)
        super().__init__(
            f"""Merge conflict in {len(conflicts)} path(s): {conflict_paths}. Live repository is unchanged; isolated merge kept at {integration_root}. """
            f"""Resolve with: devops repos guard {repo_root} --on-conflict ask (or merge-accept-remote / merge-accept-local)."""
        )


def get_merge_conflicts(repo: "Repo") -> tuple[MergeConflict, ...]:
    conflicts: list[MergeConflict] = []
    for path, stage_blobs in sorted(repo.index.unmerged_blobs().items()):
        stages = frozenset(stage for stage, _blob in stage_blobs)
        if 2 not in stages and 3 not in stages:
            raise RuntimeError(f"Unmerged path has neither a local nor remote version: {path}")
        conflicts.append(MergeConflict(path=str(path), local="present" if 2 in stages else "deleted", remote="present" if 3 in stages else "deleted"))
    return tuple(conflicts)


def resolve_conflict_action(on_conflict: ConflictResolutionOption) -> ConflictResolutionAction:
    on_conflict_mapper: dict[ConflictResolutionOption, ConflictResolutionAction] = {
        "a": "ask",
        "ask": "ask",
        "s": "stop-on-conflict",
        "stop-on-conflict": "stop-on-conflict",
        "r": "merge-accept-remote",
        "merge-accept-remote": "merge-accept-remote",
        "l": "merge-accept-local",
        "merge-accept-local": "merge-accept-local",
    }
    return on_conflict_mapper[on_conflict]


def continue_manual_merge(repo: "Repo", remote_commit: str, console: "Console") -> bool:
    conflicts = get_merge_conflicts(repo=repo)
    if conflicts:
        conflict_paths = "\n".join(f"""• {conflict.path}""" for conflict in conflicts)
        console.print(f"""Unresolved paths remain. Resolve and stage them in {repo.working_dir}, then recheck.
{conflict_paths}""", markup=False)
        return False
    if repo.is_dirty(index=False, untracked_files=True):
        console.print(f"""Unstaged or untracked changes remain in {repo.working_dir}. Finish and stage your changes, then recheck.""", markup=False)
        return False
    if Path(repo.git_dir).joinpath("MERGE_HEAD").is_file():
        repo.git.commit("--no-edit")
    if repo.is_dirty(untracked_files=True):
        console.print(f"""Uncommitted changes remain in {repo.working_dir}. Finish committing your changes, then recheck.""", markup=False)
        return False
    if not repo.is_ancestor(repo.commit(remote_commit), repo.head.commit):
        console.print("The isolated worktree does not contain the remote commit. Complete the merge, then recheck.")
        return False
    return True


def resolve_merge_conflicts(repo: "Repo", expected_conflicts: tuple[MergeConflict, ...], accept_side: MergeConflictResolutionSide) -> str:
    current_conflicts = get_merge_conflicts(repo=repo)
    if current_conflicts != expected_conflicts:
        raise RuntimeError("Merge conflicts changed after they were presented for resolution.")

    checkout_flag = "--ours" if accept_side == "local" else "--theirs"
    present_paths: list[str] = []
    deleted_paths: list[str] = []
    for conflict in current_conflicts:
        selected_state = conflict.local if accept_side == "local" else conflict.remote
        match selected_state:
            case "present":
                present_paths.append(conflict.path)
            case "deleted":
                deleted_paths.append(conflict.path)

    if len(present_paths) > 0:
        repo.git.checkout(checkout_flag, "--", *present_paths)
        repo.git.add("--", *present_paths)
    if len(deleted_paths) > 0:
        repo.git.rm("--", *deleted_paths)

    unresolved_conflicts = get_merge_conflicts(repo=repo)
    if len(unresolved_conflicts) > 0:
        unresolved_paths = ", ".join(conflict.path for conflict in unresolved_conflicts)
        raise RuntimeError(f"Merge resolution left unresolved paths: {unresolved_paths}")
    repo.git.commit("--no-edit")
    return str(repo.head.commit.hexsha)
