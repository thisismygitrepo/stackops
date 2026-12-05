import json
import shutil
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.webui_check_browser import find_browser_program
from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import BROWSER_PROGRAM, NODE_PROGRAM
from stackops.scripts.python.helpers.helpers_webui.webui_check_report import last_result_path


# What the view of the check shows before anything is run: whether the two programs the check needs are on this machine, and the result the
# last run left behind (`webui_check_report.save_last_result`).
def read_check_state() -> dict[str, object]:
    path = last_result_path()
    result: dict[str, object] | None = None
    problem = ""
    if path.is_file():
        try:
            result = cast(dict[str, object], json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError) as error:
            problem = f"""The last result is kept in {path}, which could not be read: {error}"""
    return {
        "node": shutil.which(NODE_PROGRAM) is not None,
        "browser": find_browser_program() is not None,
        "browser_program": BROWSER_PROGRAM,
        "result": result,
        "result_problem": problem,
    }
