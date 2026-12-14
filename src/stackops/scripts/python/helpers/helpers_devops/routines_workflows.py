import re
from pathlib import Path
from typing import TypedDict, cast

import yaml

from stackops.scripts.python.helpers.helpers_devops.routines_constants import (
    MACHINE_GUARD_EVAL,
    MACHINE_GUARD_EXPECTED_PATTERN,
    ROUTINE_KINDS,
    WORKFLOW_SUFFIXES,
    RoutineKind,
    RoutineReach,
)


# One workflow file as a person asks about it: when it runs, what it runs and where. `schedule` is empty for one that is only started by
# hand, `command` is what its first step runs, `kind` is what a starter was written for, `machine` is the machine its guard names, and
# `problem` says why the file could not be read, in which case the rest is empty.
class RoutineSummary(TypedDict):
    name: str
    path: str
    description: str
    schedule: str
    command: str
    steps: int
    kind: RoutineKind | None
    reach: RoutineReach
    machine: str | None
    problem: str | None


# The workflow files of the folder, read as written and not as Dagu resolves them: this shows what is registered, and Dagu says what runs.
def read_routines(workflow_folder: Path, machine: str) -> list[RoutineSummary]:
    routines: list[RoutineSummary] = []
    for path in sorted(candidate for candidate in workflow_folder.rglob("*") if candidate.suffix in WORKFLOW_SUFFIXES and candidate.is_file()):
        summary: RoutineSummary = {
            "name": path.stem, "path": str(path), "description": "", "schedule": "", "command": "", "steps": 0, "kind": None, "reach": "every_machine", "machine": None, "problem": None,
        }
        routines.append(summary)
        try:
            loaded: object = next(yaml.safe_load_all(path.read_text(encoding="utf-8")), None)
        except (OSError, yaml.YAMLError) as error:
            summary["problem"] = " ".join(str(error).split())
            continue
        if not isinstance(loaded, dict):
            summary["problem"] = "The file does not hold a workflow."
            continue
        workflow = cast(dict[str, object], loaded)
        description, schedule, steps, labels, preconditions = (workflow.get(key) for key in ("description", "schedule", "steps", "labels", "preconditions"))
        if isinstance(description, str):
            summary["description"] = description
        if isinstance(schedule, str):
            summary["schedule"] = schedule
        elif schedule is not None:
            summary["schedule"] = yaml.safe_dump(schedule, default_flow_style=True).strip()
        if isinstance(steps, list):
            listed_steps = cast(list[object], steps)
            summary["steps"] = len(listed_steps)
            first = listed_steps[0] if listed_steps else None
            run = cast(dict[str, object], first).get("run") if isinstance(first, dict) else None
            if isinstance(run, str):
                summary["command"] = run
        if isinstance(labels, list) and "stackops" in cast(list[object], labels):
            summary["kind"] = next((kind for kind in ROUTINE_KINDS if kind in cast(list[object], labels)), None)
        conditions = cast(list[object], preconditions) if isinstance(preconditions, list) else [] if preconditions is None else [preconditions]
        if conditions:
            summary["reach"] = "own_conditions"
            for condition in conditions:
                if not isinstance(condition, dict):
                    continue
                expected = cast(dict[str, object], condition).get("expected")
                guard = re.fullmatch(MACHINE_GUARD_EXPECTED_PATTERN, expected) if cast(dict[str, object], condition).get("eval") == MACHINE_GUARD_EVAL and isinstance(expected, str) else None
                if guard is not None:
                    summary["machine"] = guard["machine"]
                    summary["reach"] = "this_machine" if guard["machine"] == machine else "another_machine"
    return routines
