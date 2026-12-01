import io
import json
import sys
from contextlib import redirect_stdout
from typing import cast

import typer

from stackops.scripts.python.helpers.helpers_webui.projects_job_orders import RESULT_MARKER, JobOrder


# A run that takes a password typed in the page. `devops repos guard` and `devops repos version checkout` take a password only as an option,
# and an option is part of a command line, which every list of processes shows. So the web UI starts this module instead and writes the
# order, the password in it, to its standard input. It then calls the function the command itself is, so the run does what the command does.
def run() -> None:
    order = cast(JobOrder, json.loads(sys.stdin.readline()))
    try:
        match order["job"]:
            case "guard":
                from stackops.scripts.python.helpers.helpers_repos.cloud_repo_sync import main as guard_repository

                outcome: object = guard_repository(
                    repo=order["repo"], cloud=order["cloud"] or None, message=order["message"] or None, mode=order["mode"], on_conflict=order["on_conflict"],
                    pwd=order["password"], gitignore=order["gitignore"] or None, specs_path=None, create_remote=order["create_remote"],
                )
            case "checkout":
                from stackops.scripts.python.helpers.helpers_devops.cli_repos_version import checkout

                # With JSON asked for, the command prints its progress on the error stream and the result alone on this one.
                printed = io.StringIO()
                with redirect_stdout(printed):
                    checkout(version=order["version"], directory=order["directory"], dry_run=False, specs_path=None, password=order["password"], json_output=True)
                outcome = json.loads(printed.getvalue())
    except typer.Exit as stop:
        sys.exit(stop.exit_code)
    print(f"""{RESULT_MARKER}{json.dumps(outcome)}""", flush=True)


if __name__ == "__main__":
    run()
