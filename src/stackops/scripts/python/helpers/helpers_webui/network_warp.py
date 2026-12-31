import platform
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
from dataclasses import dataclass
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_network.warp_status import WARP_STATE, read_warp_status, request_warp_action
from stackops.scripts.python.helpers.helpers_webui.network_constants import WARP_COMMAND, WARP_STATUS_SECONDS

# What the page shows: the states `warp-cli` reports, and two of its own for a machine without it and one whose answer did not come.
type WarpStanding = WARP_STATE | Literal["not_installed", "unreadable"]

# Systems the CLI's installer has a recipe for (`jobs/installer/python_scripts/cloudflare_warp_cli.py`).
INSTALLABLE_SYSTEMS = frozenset({"Linux", "Darwin"})


# WARP could not be switched off, in a sentence fit to show, with the HTTP status it goes out under.
@dataclass(frozen=True, slots=True)
class WarpProblem:
    status: int
    message: str


class WarpOverview(TypedDict):
    standing: WarpStanding
    detail: str
    installable: bool
    system: str


# One reading of WARP through the CLI's own reader, which asks `warp-cli` for its status. Reading it never connects or disconnects anything.
def read_warp_overview() -> WarpOverview:
    system = platform.system()
    overview: WarpOverview = {"standing": "not_installed", "detail": "", "installable": system in INSTALLABLE_SYSTEMS, "system": "macOS" if system == "Darwin" else system}
    if shutil.which(WARP_COMMAND) is None:
        return overview
    # A WARP whose background service hangs keeps its command waiting. The wait is cut short here, and the reading is left to end by itself.
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        status = pool.submit(read_warp_status).result(timeout=WARP_STATUS_SECONDS)
    except FutureTimeoutError:
        return {**overview, "standing": "unreadable", "detail": f"""{WARP_COMMAND} did not answer within {WARP_STATUS_SECONDS:g} seconds."""}
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        return {**overview, "standing": "unreadable", "detail": str(error)}
    finally:
        pool.shutdown(wait=False)
    return {**overview, "standing": status.state, "detail": status.detail or ""}


# Switching WARP off. The CLI has a command that connects WARP and none that disconnects it, so `warp-cli` is asked through the helper the
# CLI's own commands ask it through. It answers within a second or two; what comes back is how WARP stands afterwards.
def disconnect_warp() -> WarpOverview | WarpProblem:
    if shutil.which(WARP_COMMAND) is None:
        return WarpProblem(status=409, message="WARP is not installed on this machine.")
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        rejection = pool.submit(request_warp_action, ("disconnect",)).result(timeout=WARP_STATUS_SECONDS)
    except FutureTimeoutError:
        return WarpProblem(status=504, message=f"""WARP did not answer within {WARP_STATUS_SECONDS:g} seconds, so it may still be on.""")
    except ValueError:
        return WarpProblem(status=502, message="WARP did not switch off, and what it said about it could not be read.")
    except (OSError, subprocess.SubprocessError) as error:
        return WarpProblem(status=502, message=f"""WARP could not be asked to switch off: {error}""")
    finally:
        pool.shutdown(wait=False)
    if rejection is not None:
        return WarpProblem(status=502, message=f"""WARP did not switch off. It said: {rejection.message}""")
    return read_warp_overview()
