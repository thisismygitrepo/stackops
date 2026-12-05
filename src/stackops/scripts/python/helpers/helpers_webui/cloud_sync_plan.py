import shutil
from dataclasses import dataclass
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.cloud_sync_compare import Plan, assemble, compare, make_change, read_facts, side_exists
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_constants import FACTS_LIMIT, NEWER_SLACK_SECONDS
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_rclone import RcloneJob, SyncProblem
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_sides import Side, read_pair, side_argument
from stackops.scripts.python.helpers.helpers_webui.cloud_sync_two_way import two_way_plan
from stackops.utils.cloud.defaults import resolve_cloud_root


# What a preview is asked for, by the names of the command's own parameters: `bisync` is both ways, `delete` an exact copy one way, and
# `resync` a new start of a two-way pair.
@dataclass(frozen=True)
class PlanRequest:
    source: Side
    target: Side
    bisync: bool
    delete: bool
    resync: bool


def parse_plan_request(body: object) -> PlanRequest | SyncProblem:
    fields = cast(dict[str, object], body) if isinstance(body, dict) else {}
    source, target, base, root = fields.get("source"), fields.get("target"), fields.get("base"), fields.get("root")
    if not isinstance(source, str) or not isinstance(target, str) or not isinstance(base, str):
        return SyncProblem(status=400, kind="bad_request", message="`source`, `target` and `base` must be text.")
    bisync, delete, resync = fields.get("bisync"), fields.get("delete"), fields.get("resync")
    if not isinstance(bisync, bool) or not isinstance(delete, bool) or not isinstance(resync, bool):
        return SyncProblem(status=400, kind="bad_request", message="`bisync`, `delete` and `resync` must be true or false.")
    if resync and not bisync:
        return SyncProblem(status=400, kind="bad_request", message="Only a two-way sync can be started anew.")
    try:
        resolved_root = resolve_cloud_root(root=root if isinstance(root, str) else None)
    except ValueError as error:
        return SyncProblem(status=422, kind="failed", message=str(error))
    pair = read_pair(source=source, target=target, root=resolved_root, base_directory=base)
    match pair:
        case SyncProblem():
            return pair
        case (first, second):
            return PlanRequest(source=first, target=second, bisync=bisync, delete=delete, resync=resync)


# One way: new and changed files go from the source to the target, and with `exact` what is only in the target is deleted there. Without it
# those files are left alone, and are listed as such. A file that differs is replaced whichever copy is newer, so the dates of both are read.
def _one_way_plan(job: RcloneJob, source: Side, target: Side, exact: bool) -> Plan | SyncProblem:
    compared = compare(job, side_argument(source), side_argument(target), exact=exact)
    match compared:
        case SyncProblem():
            return compared
        case _:
            dated = compared.differ[:FACTS_LIMIT]
    sent = read_facts(job, side_argument(source), dated)
    replaced = read_facts(job, side_argument(target), dated)
    match sent, replaced:
        case SyncProblem(), _:
            return sent
        case _, SyncProblem():
            return replaced
        case dict(), dict():
            loses_newer = {path for path in dated if path in sent and path in replaced and replaced[path].modified > sent[path].modified + NEWER_SLACK_SECONDS}
    # Everything is new: the target may simply not be there yet, which is worth saying.
    target_new = False
    if len(compared.only_source) > 0 and compared.same == 0 and len(compared.differ) == 0 and len(compared.only_target) == 0:
        there = side_exists(job, target)
        match there:
            case SyncProblem():
                return there
            case bool():
                target_new = not there
    changes = [
        *[make_change(path=path, side="target", action="add", size=compared.copy_sizes.get(path), loses_newer=False) for path in compared.only_source],
        *[make_change(path=path, side="target", action="update", size=compared.copy_sizes.get(path), loses_newer=path in loses_newer) for path in compared.differ],
        *[make_change(path=path, side="target", action="delete" if exact else "keep", size=compared.delete_sizes.get(path), loses_newer=False) for path in compared.only_target],
    ]
    return assemble(way="exact" if exact else "add", first=False, swapped=False, same=compared.same, changes=changes, conflicts=[], target_new=target_new)


# What the sync asked for would do. It reads both sides and changes neither.
def read_plan(job: RcloneJob, asked: PlanRequest) -> Plan | SyncProblem:
    if shutil.which("rclone") is None:
        return SyncProblem(status=409, kind="no_rclone", message="rclone is not installed on this machine.")
    if asked.bisync:
        return two_way_plan(job, source=asked.source, target=asked.target, first=asked.resync)
    return _one_way_plan(job, source=asked.source, target=asked.target, exact=asked.delete)
