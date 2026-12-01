import re
from dataclasses import dataclass

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_compare import (
    Plan,
    PlanAction,
    PlanChange,
    SideName,
    assemble,
    compare,
    make_change,
    read_facts,
    side_exists,
)
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_constants import FACTS_LIMIT, NEWER_SLACK_SECONDS, NO_RECORD_MARKER, TRIAL_FLAGS, TRIAL_TIMEOUT_SECONDS
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, SyncProblem, failure_words, log_entries, plain_message, run_rclone
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import LocalSide, Side, side_argument

# A line of the two-way run's log: who it is about, what is said, and the file or the side it is said of.
LOG_ROW = re.compile(r"- (\S+)\s+(.+?)\s+- (.*)")
OTHER_PATH = {"Path1": "Path2", "Path2": "Path1"}


# The pair has no two-way record with the sides in this order.
@dataclass(frozen=True)
class NoRecord:
    pass


# A pair that has been synced both ways before: rclone compares each side with its record of the last run and says what it would carry over.
# Its log names the files that are new on a side, the ones changed on both, then the copies and deletes it would make on each side in turn.
# `names` says which side of the request each of rclone's two paths is.
def _record_plan(job: RcloneJob, first: str, second: str, names: dict[str, SideName], swapped: bool) -> Plan | NoRecord | SyncProblem:
    output = run_rclone(job, ["bisync", first, second, *TRIAL_FLAGS, "--verbose"], piped="", timeout=TRIAL_TIMEOUT_SECONDS)
    entries = log_entries(output.stderr)
    if any(NO_RECORD_MARKER in plain_message(entry) for entry in entries):
        return NoRecord()
    if output.code != 0:
        return SyncProblem(status=502, kind="failed", message=failure_words(output))
    new_on: dict[str, set[str]] = {"Path1": set(), "Path2": set()}
    conflicts: list[str] = []
    changes: list[PlanChange] = []
    receiving = ""
    for entry in entries:
        row = LOG_ROW.fullmatch(plain_message(entry))
        if row is not None:
            who, said, what = row.groups()
            if who in new_on and said == "File is new":
                new_on[who].add(what)
            elif who == "WARNING" and said.startswith("New or changed in both"):
                conflicts.append(what)
            elif said.endswith("copies to") and what in new_on:
                receiving = what
            continue
        match entry:
            case {"skipped": "copy" | "delete" as skipped, "object": str() as path} if receiving != "":
                size = entry.get("size")
                action: PlanAction = "delete" if skipped == "delete" else "add" if path in new_on[OTHER_PATH[receiving]] else "update"
                changes.append(make_change(path=path, side=names[receiving], action=action, size=size if isinstance(size, int) else None, loses_newer=False))
            case _:
                continue
    return assemble(way="two_way", first=False, swapped=swapped, same=None, changes=changes, conflicts=conflicts, target_new=False)


# The first two-way run of a pair brings both sides together and deletes nothing: a file on one side only is copied to the other, and where
# both have a file and the two differ, the first side's copy replaces the other's. One comparison of the two sides shows all of that.
def _first_plan(job: RcloneJob, source: Side, target: Side) -> Plan | SyncProblem:
    for side in (source, target):
        there = side_exists(job, side)
        match there:
            case SyncProblem():
                return there
            case False:
                where = "on this computer" if isinstance(side, LocalSide) else "in the cloud"
                return SyncProblem(status=409, kind="local_missing" if isinstance(side, LocalSide) else "cloud_missing", message=f"""Two-way sync needs both folders to be there, and the one {where} is not.""")
            case True:
                continue
    compared = compare(job, side_argument(source), side_argument(target), exact=False)
    match compared:
        case SyncProblem():
            return compared
        case _:
            dated = compared.differ[:FACTS_LIMIT]
    kept = read_facts(job, side_argument(source), dated)
    there_now = read_facts(job, side_argument(target), [*dated, *compared.only_target[:FACTS_LIMIT]])
    match kept, there_now:
        case SyncProblem(), _:
            return kept
        case _, SyncProblem():
            return there_now
        case dict(), dict():
            loses_newer = {path for path in dated if path in kept and path in there_now and there_now[path].modified > kept[path].modified + NEWER_SLACK_SECONDS}
    changes = [
        *[make_change(path=path, side="target", action="add", size=compared.copy_sizes.get(path), loses_newer=False) for path in compared.only_source],
        *[make_change(path=path, side="target", action="update", size=compared.copy_sizes.get(path), loses_newer=path in loses_newer) for path in compared.differ],
        *[make_change(path=path, side="source", action="add", size=there_now[path].size if path in there_now else None, loses_newer=False) for path in compared.only_target],
    ]
    return assemble(way="two_way", first=True, swapped=False, same=compared.same, changes=changes, conflicts=[], target_new=False)


# A record is looked for with the sides in the order given, then the other way round: a pair synced before with the cloud named first keeps
# its record under that order, and starting a second one would bring back what was deleted since. `first` asks for a new start regardless.
def two_way_plan(job: RcloneJob, source: Side, target: Side, first: bool) -> Plan | SyncProblem:
    if not first:
        given, turned = side_argument(source), side_argument(target)
        for swapped in (False, True):
            found = (
                _record_plan(job, turned, given, names={"Path1": "target", "Path2": "source"}, swapped=True)
                if swapped
                else _record_plan(job, given, turned, names={"Path1": "source", "Path2": "target"}, swapped=False)
            )
            match found:
                case NoRecord():
                    continue
                case _:
                    return found
    return _first_plan(job, source, target)
