import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Final, Literal, TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_constants import LISTING_FLAGS, LISTING_TIMEOUT_SECONDS, MISSING_FOLDER_MARKER, PLAN_ROWS_LIMIT, TRIAL_FLAGS, TRIAL_TIMEOUT_SECONDS
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, SyncProblem, failure_words, log_entries, run_rclone
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import CloudSide, LocalSide, Side, side_argument

type SideName = Literal["source", "target"]
# What happens to a file on one side: it arrives, it is replaced, it is deleted, or it is only there and left alone.
type PlanAction = Literal["add", "update", "delete", "keep"]
type PlanWay = Literal["add", "exact", "two_way"]

ACTION_ORDER: Final[dict[PlanAction, int]] = {"delete": 0, "update": 1, "add": 2, "keep": 3}


# `side` is where it happens. `loses_newer` marks a replaced copy that is the newer of the two.
class PlanChange(TypedDict):
    path: str
    side: SideName
    action: PlanAction
    size: int | None
    loses_newer: bool


class Tally(TypedDict):
    count: int
    bytes: int


# What a sync would do, read from a trial run that changes nothing. `first` says a two-way pair has no record yet, so its run has to start one;
# `swapped` that its record names the target first, so the run has to as well. `same` is unknown for a pair with a record, which only reports
# what changed. `changes` and `conflicts` are cut at a limit, with `left_out` more changes; `totals`, `conflict_count` and `loses_newer` count all.
class Plan(TypedDict):
    way: PlanWay
    first: bool
    swapped: bool
    same: int | None
    changes: list[PlanChange]
    left_out: int
    totals: dict[SideName, dict[PlanAction, Tally]]
    conflicts: list[str]
    conflict_count: int
    loses_newer: int
    target_new: bool


# The two sides held against each other, as one trial run of a one-way copy reports them.
@dataclass(frozen=True)
class Comparison:
    only_source: list[str]
    differ: list[str]
    only_target: list[str]
    same: int
    copy_sizes: dict[str, int]
    delete_sizes: dict[str, int]


@dataclass(frozen=True)
class FileFacts:
    size: int
    modified: float


# rclone's own trial run: its report names every file with a sign (only in the source, only in the target, different, the same) and its log
# gives the size of each copy and each delete it would make. `exact` is the run that also deletes.
def compare(job: RcloneJob, source: str, target: str, exact: bool) -> Comparison | SyncProblem:
    output = run_rclone(job, ["sync" if exact else "copy", source, target, *TRIAL_FLAGS, "--combined", "-"], piped="", timeout=TRIAL_TIMEOUT_SECONDS)
    if output.code != 0:
        said = failure_words(output)
        return SyncProblem(status=404, kind="source_missing", message=said) if MISSING_FOLDER_MARKER in said else SyncProblem(status=502, kind="failed", message=said)
    signs: dict[str, list[str]] = {"+": [], "*": [], "-": [], "=": []}
    for line in output.stdout.splitlines():
        if line[:1] in signs and line[1:2] == " ":
            signs[line[0]].append(line[2:])
    copy_sizes: dict[str, int] = {}
    delete_sizes: dict[str, int] = {}
    for entry in log_entries(output.stderr):
        match entry:
            case {"skipped": "copy", "object": str() as path, "size": int() as size}:
                copy_sizes[path] = size
            case {"skipped": "delete", "object": str() as path, "size": int() as size}:
                delete_sizes[path] = size
            case _:
                continue
    return Comparison(only_source=signs["+"], differ=signs["*"], only_target=signs["-"], same=len(signs["="]), copy_sizes=copy_sizes, delete_sizes=delete_sizes)


# The size and date of the named files on one side, for saying which copy of a file is the newer one.
def read_facts(job: RcloneJob, side: str, paths: list[str]) -> dict[str, FileFacts] | SyncProblem:
    if len(paths) == 0:
        return {}
    output = run_rclone(
        job, ["lsjson", side, "--recursive", "--files-only", "--no-mimetype", "--use-json-log", "--files-from-raw", "-"], piped="\n".join(paths) + "\n", timeout=TRIAL_TIMEOUT_SECONDS
    )
    if output.code != 0:
        return SyncProblem(status=502, kind="failed", message=failure_words(output))
    facts: dict[str, FileFacts] = {}
    rows: object = json.loads(output.stdout)
    for row in cast(list[object], rows) if isinstance(rows, list) else []:
        match row:
            case {"Path": str() as path, "Size": int() as size, "ModTime": str() as stamp}:
                try:
                    facts[path] = FileFacts(size=size, modified=datetime.fromisoformat(stamp).timestamp())
                except ValueError:  # A service that keeps no date for a file gives none to compare.
                    facts[path] = FileFacts(size=size, modified=0.0)
            case _:
                continue
    return facts


def side_exists(job: RcloneJob, side: Side) -> bool | SyncProblem:
    match side:
        case LocalSide():
            return Path(side.path).is_dir()
        case CloudSide():
            output = run_rclone(job, ["lsjson", side_argument(side), "--dirs-only", "--no-mimetype", "--no-modtime", "--use-json-log", *LISTING_FLAGS], piped="", timeout=LISTING_TIMEOUT_SECONDS)
    if output.code == 0:
        return True
    said = failure_words(output)
    return False if MISSING_FOLDER_MARKER in said else SyncProblem(status=502, kind="failed", message=said)


def make_change(path: str, side: SideName, action: PlanAction, size: int | None, loses_newer: bool) -> PlanChange:
    return {"path": path, "side": side, "action": action, "size": size, "loses_newer": loses_newer}


# The plan as the page gets it: what cannot be undone first, and within that a replaced copy that is the newer one ahead of the rest.
def assemble(way: PlanWay, first: bool, swapped: bool, same: int | None, changes: list[PlanChange], conflicts: list[str], target_new: bool) -> Plan:
    sides: tuple[SideName, SideName] = ("source", "target")
    totals: dict[SideName, dict[PlanAction, Tally]] = {side: {action: {"count": 0, "bytes": 0} for action in ACTION_ORDER} for side in sides}
    for change in changes:
        tally = totals[change["side"]][change["action"]]
        tally["count"] += 1
        tally["bytes"] += change["size"] or 0
    ordered = sorted(changes, key=lambda change: (ACTION_ORDER[change["action"]], not change["loses_newer"], change["path"].casefold()))
    return {
        "way": way, "first": first, "swapped": swapped, "same": same, "changes": ordered[:PLAN_ROWS_LIMIT], "left_out": max(0, len(ordered) - PLAN_ROWS_LIMIT),
        "totals": totals, "conflicts": conflicts[:PLAN_ROWS_LIMIT], "conflict_count": len(conflicts), "loses_newer": sum(change["loses_newer"] for change in changes), "target_new": target_new,
    }
