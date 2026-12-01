import platform
import re
import shutil
import subprocess
import time
from pathlib import Path
from typing import cast

import psutil

from stackops.scripts.python.helpers.helpers_cloud.cloud_mount_background import launch_background_mount
from stackops.scripts.python.helpers.helpers_cloud.cloud_mount_directory import prepare_unix_mount_directory
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_constants import (
    DEFAULT_MOUNT_ROOT,
    LOG_LINE_LIMIT,
    LOG_TAIL_LINES,
    MOUNT_FLAGS,
    MOUNT_TIMEOUT_SECONDS,
    PROGRAM_ANSWER_SECONDS,
    READ_ONLY_FLAG,
    UNMOUNT_POLL_SECONDS,
    UNMOUNT_WAIT_SECONDS,
)
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_live import canonical_place, read_holders, read_mount_table
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_model import EndedMount, LiveMount, MountProblem, OpenedMount, StartedMount
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_needs import macfuse_loaded
from stackops.scripts.python.helpers.helpers_webui.cloud_mount_state import read_accounts, read_remotes

# How the command's background launcher ends a failure: with the file that holds what rclone wrote.
LOG_NAMED = re.compile(r"; see (.+)\.$")
RCLONE_STAMP = re.compile(r"^\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2} (?:[A-Z]+\s*: )?")


def _problem(status: int, message: str) -> MountProblem:
    return MountProblem(status=status, message=message, detail="", hint="", log="")


# Why a background mount did not come up, in the page's words, with rclone's own last lines. On a Mac whose macFUSE is not loaded a mount
# that never appears is most often macOS waiting for macFUSE to be allowed.
def _launch_failure(remote: str, error: Exception, timeout: float, system_name: str) -> MountProblem:
    said = str(error)
    named = LOG_NAMED.search(said)
    log = named.group(1) if named is not None else ""
    lines: list[str] = []
    if log != "":
        try:
            lines = [RCLONE_STAMP.sub("", line.strip())[:LOG_LINE_LIMIT] for line in Path(log).read_text(encoding="utf-8", errors="replace").splitlines() if line.strip()]
        except OSError:
            lines = []
    waited = "did not become ready" in said
    message = f"""{remote} did not appear within {timeout:g} seconds, so the mount was stopped.""" if waited else f"""rclone stopped before {remote} was mounted.""" if named is not None else said
    hint = "macFUSE is installed but not running. macOS may be waiting for you to allow it: look under System Settings › Privacy & Security, then try again." if waited and system_name == "Darwin" and not macfuse_loaded() else ""
    return MountProblem(status=409, message=message, detail="\n".join(lines[-LOG_TAIL_LINES:]), hint=hint, log=log)


# Mounts one account as a process of its own, with the command's launcher and flags, and waits until the folder is there. `place` empty is
# the command's usual place. The process is left running when this returns, and outlives the page.
def start_background_mount(body: object) -> StartedMount | MountProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    remote, place, read_only, timeout = payload.get("remote"), payload.get("place"), payload.get("read_only"), payload.get("timeout", MOUNT_TIMEOUT_SECONDS)
    if not isinstance(remote, str) or not isinstance(place, str) or not isinstance(read_only, bool) or isinstance(timeout, bool) or not isinstance(timeout, int | float) or timeout < 1:
        return _problem(status=400, message="Send `remote` and `place` as text, `read_only` as true or false, and `timeout` as a number of seconds from 1 up.")
    if shutil.which("rclone") is None:
        return _problem(status=409, message="rclone is not installed, so nothing can be mounted.")
    accounts = read_accounts()
    match accounts:
        case None:
            return _problem(status=404, message="No cloud account is set up yet.")
        case MountProblem():
            return accounts
        case _:
            if remote not in accounts.sections():
                return _problem(status=404, message=f"""{remote} is not one of the cloud accounts rclone knows.""")
    system_name = platform.system()
    folder = Path(canonical_place(text=place.strip() or f"""{DEFAULT_MOUNT_ROOT}/{remote}""", base_directory=str(Path.home())))
    try:
        if system_name == "Windows":
            folder.parent.mkdir(parents=True, exist_ok=True)
        else:
            prepare_unix_mount_directory(mount_path=folder, system_name="Linux" if system_name == "Linux" else "Darwin")
            if not folder.is_mount() and any(folder.iterdir()):
                return _problem(status=409, message=f"""{folder} is not empty. A mount needs an empty folder.""")
    except (OSError, subprocess.CalledProcessError) as error:
        return _problem(status=409, message=f"""The folder {folder} could not be made ready: {error}""")
    arguments = ["rclone", "mount", f"""{remote}:""", str(folder), *MOUNT_FLAGS, *([READ_ONLY_FLAG] if read_only else [])]
    try:
        receipt = launch_background_mount(remote=remote, arguments=arguments, mount_path=folder, timeout=float(timeout))
    except (OSError, RuntimeError) as error:
        return _launch_failure(remote=remote, error=error, timeout=float(timeout), system_name=system_name)
    return {"remote": remote, "place": receipt["mount_path"], "already": receipt["status"] == "already_mounted", "pid": receipt["pid"], "log": receipt["log_path"] or ""}


# The mount the page names, looked up in a fresh read: only a mount of one of the person's cloud accounts can be opened or ended from here.
def _find_mount(body: object) -> LiveMount | MountProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    place = payload.get("place")
    if not isinstance(place, str) or place.strip() == "":
        return _problem(status=400, message="Send `place` as the folder of the mount.")
    wanted = canonical_place(text=place, base_directory=str(Path.home()))
    remotes = read_remotes(system_name=platform.system())
    match remotes:
        case None:
            remotes = []
        case MountProblem():
            return remotes
        case _:
            pass
    found = next((mount for remote in remotes for mount in remote["mounts"] if mount["place"] == wanted), None)
    return found if found is not None else _problem(status=404, message="Nothing of yours is mounted there any more.")


def _still_mounted(place: str) -> bool:
    return any(entry.place == place for entry in read_mount_table())


# Ends a mount by asking the rclone process that holds it to stop, which is how a mount is ended on every system: rclone unmounts the folder
# on its way out. One with no process this account can see is handed to the system's own unmount. Without `force`, a mount some program is
# using is left alone and the answer names the programs: rclone would unmount under them.
def end_mount(body: object) -> EndedMount | MountProblem:
    mount = _find_mount(body=body)
    match mount:
        case MountProblem():
            return mount
        case _:
            place, pid = mount["place"], mount["pid"]
    if not (isinstance(body, dict) and cast(dict[str, object], body).get("force") is True):
        holders = read_holders(place=place, mount_pid=pid)
        if len(holders) > 0:
            return {"place": place, "ended": False, "holders": holders}
    try:
        if pid is not None:
            process = psutil.Process(pid)
            if process.create_time() == mount["since"]:
                process.terminate()
                process.wait(timeout=UNMOUNT_WAIT_SECONDS)
        elif platform.system() == "Darwin":
            subprocess.run(["umount", place], capture_output=True, text=True, check=True, timeout=UNMOUNT_WAIT_SECONDS)
        else:
            subprocess.run([shutil.which("fusermount3") or "fusermount", "-u", place], capture_output=True, text=True, check=True, timeout=UNMOUNT_WAIT_SECONDS)
    except psutil.NoSuchProcess:
        pass
    except psutil.TimeoutExpired:
        return _problem(status=409, message=f"""The mount at {place} did not stop within {UNMOUNT_WAIT_SECONDS:g} seconds. A program may still be using it.""")
    except psutil.AccessDenied:
        return _problem(status=409, message="This mount belongs to another account on this machine, so it cannot be ended from here.")
    except subprocess.CalledProcessError as error:
        return _problem(status=409, message=f"""The system did not unmount it: {" ".join((error.stderr or "").split()) or f"exit code {error.returncode}"}""")
    except (OSError, subprocess.TimeoutExpired) as error:
        return _problem(status=409, message=f"""It could not be unmounted: {error}""")
    deadline = time.monotonic() + UNMOUNT_WAIT_SECONDS
    while _still_mounted(place=place):
        if time.monotonic() > deadline:
            return _problem(status=409, message=f"""The mount process stopped, but the system still lists {place} as mounted.""")
        time.sleep(UNMOUNT_POLL_SECONDS)
    return {"place": place, "ended": True, "holders": []}


# Shows a mounted folder in the file manager of the machine this server runs on.
def open_mount(body: object) -> OpenedMount | MountProblem:
    mount = _find_mount(body=body)
    match mount:
        case MountProblem():
            return mount
        case _:
            place = mount["place"]
    if not mount["mounted"]:
        return _problem(status=409, message="It is not mounted yet.")
    system_name = platform.system()
    try:
        if system_name == "Darwin":
            subprocess.run(["open", place], capture_output=True, text=True, check=True, timeout=PROGRAM_ANSWER_SECONDS)
        else:
            # Not waited for: Explorer reports failure even when it opens, and xdg-open can stay until the file manager is closed.
            subprocess.Popen(["explorer" if system_name == "Windows" else "xdg-open", place], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # pylint: disable=consider-using-with
    except subprocess.CalledProcessError as error:
        return _problem(status=409, message=f"""The file manager did not open it: {" ".join((error.stderr or "").split()) or f"exit code {error.returncode}"}""")
    except (OSError, subprocess.TimeoutExpired) as error:
        return _problem(status=409, message=f"""The file manager could not be started: {error}""")
    return {"place": place}
