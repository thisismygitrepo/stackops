import os
import shutil
import tempfile
import time
from collections.abc import Callable
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.webui_check_browser import BrowserProblem, close_browser, find_browser_program, new_browser_session, open_page
from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import BROWSER_PROGRAM, SHORT_TEMPORARY_FOLDER
from stackops.scripts.python.helpers.helpers_webui.webui_check_model import BrowserPass, BrowserSkipped, CheckReport, Finding, Visit
from stackops.scripts.python.helpers.helpers_webui.webui_check_server import ScratchServer, ServerProblem, start_scratch_server, stop_scratch_server
from stackops.scripts.python.helpers.helpers_webui.webui_check_static import run_static_pass
from stackops.scripts.python.helpers.helpers_webui.webui_check_visits import visit_every_address


# Both passes over the web assets in `assets_root`. The files are read first; the pages are opened whatever that finds, since a broken file
# is easier to place once the addresses it breaks are named.
def run_check(assets_root: Path, static_only: bool, on_visit: Callable[[int, int, Visit], None]) -> CheckReport:
    started_at = time.time()
    began = time.monotonic()
    static = run_static_pass(assets_root=assets_root)
    browser: BrowserPass | BrowserSkipped
    program = find_browser_program()
    if static_only:
        browser = BrowserSkipped(reason="static_only", message="Only the files were read, as asked. No page was opened.")
    elif program is None:
        browser = BrowserSkipped(
            reason="no_browser",
            message=f"""{BROWSER_PROGRAM} is not installed, so no page was opened: the files were read and nothing else was checked. Install it (`devops software install {BROWSER_PROGRAM}`), or pass --static-only to check the files alone.""",
        )
    else:
        browser = _open_the_pages(program=program, assets_root=assets_root, on_visit=on_visit)
    return CheckReport(started_at=started_at, seconds=time.monotonic() - began, assets=str(assets_root), static=static, browser=browser)


# The server, the browser and their folder are the check's own, and all three are gone when this returns, however it ends.
def _open_the_pages(program: str, assets_root: Path, on_visit: Callable[[int, int, Visit], None]) -> BrowserPass:
    began = time.monotonic()
    scratch = Path(tempfile.mkdtemp(prefix="stackops-webui-check-", dir=SHORT_TEMPORARY_FOLDER if os.name == "posix" else None)).resolve()
    session = new_browser_session(program=program, scratch=scratch)
    server: ScratchServer | ServerProblem | None = None
    try:
        server = start_scratch_server(scratch=scratch, assets_root=assets_root)
        if isinstance(server, ServerProblem):
            return BrowserPass(seconds=time.monotonic() - began, visits=(), left_out=0, findings=(Finding(where="the check's server", kind="start", message=server.message),))
        problem = open_page(session=session, link=server.link)
        if isinstance(problem, BrowserProblem):
            return BrowserPass(seconds=time.monotonic() - began, visits=(), left_out=0, findings=(Finding(where="the check's browser", kind="start", message=problem.message),))
        return visit_every_address(session=session, home=server.home, on_visit=on_visit)
    finally:
        # The server first: a check that is stopped from the web UI has a few seconds before it is killed, and the browser ends by itself.
        if isinstance(server, ScratchServer):
            stop_scratch_server(process=server.process, scratch=scratch)
        # Closing a session that never opened does nothing, so it is asked for in every case: a start that was interrupted may have got as far as the browser.
        close_browser(session=session)
        shutil.rmtree(scratch, ignore_errors=True)
