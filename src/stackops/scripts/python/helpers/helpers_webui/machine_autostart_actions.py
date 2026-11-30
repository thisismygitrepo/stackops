import subprocess
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.machine_autostart_admin import AdministratorRan, run_as_administrator
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_constants import GONE_MESSAGE, LAUNCHCTL, LOCKED_MESSAGE, OSASCRIPT
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_detail import find_launchd_job
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_launchd import launchd_locations, loaded_services, session_domain, user_domain
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_macos import read_boot_launchd_entries, read_session_launchd_entries
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_model import EntryAction, PasswordWanted, StartupEntry, StartupProblem

# The system's own way of putting a file in the Trash, so it lands where the person expects and can be dragged back out. Answers with what
# macOS said when it could not.
TRASH_SCRIPT = """function run(argv) {
  ObjC.import("Foundation");
  const error = $();
  const done = $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(argv[0]), null, error);
  return done ? "" : ObjC.unwrap(error.localizedDescription);
}"""


def _said(process: subprocess.CompletedProcess[str]) -> str:
    return " ".join((process.stderr or process.stdout).split()) or f"""It ended with code {process.returncode}."""


# What is asked for is looked up in a fresh read of the launch agents that start in the person's own session and only done when that read
# offers it. So a request can name nothing but a file in those two folders, and nothing that is part of macOS or starts with the computer,
# whatever the page sends.
def _offered(identifier: str, action: EntryAction) -> StartupEntry | StartupProblem:
    session_folders = [location.directory for location in launchd_locations() if location.scope == "login" and not location.stock]
    if Path(identifier.removeprefix("launchd:")).parent not in session_folders:
        return StartupProblem(reason="refused", message=f"""It does not start in your own session. {LOCKED_MESSAGE}""")
    entry = next((candidate for candidate in read_session_launchd_entries() if candidate["id"] == identifier), None)
    if entry is None:
        return StartupProblem(reason="unknown_entry", message=GONE_MESSAGE)
    if action not in entry["actions"]:
        return StartupProblem(reason="refused", message=f"""{entry["title"]}: {LOCKED_MESSAGE}""")
    return entry


def _loaded_in(label: str) -> str | None:
    return next((domain for domain in (session_domain(), user_domain()) if label in loaded_services(domain)), None)


def _unload(label: str) -> StartupProblem | None:
    domain = _loaded_in(label)
    if domain is None:
        return None
    process = subprocess.run([LAUNCHCTL, "bootout", f"""{domain}/{label}"""], capture_output=True, text=True, check=False)
    return None if process.returncode == 0 else StartupProblem(reason="failed", message=f"""macOS could not stop {label}: {_said(process)}""")


# Off is launchd's own switch for the account, the one `utils machine autostart` reads: the job is not loaded at the next sign-in. It is also
# stopped and unloaded now. The file is left as it is, which is what makes turning it back on possible.
def turn_off(identifier: str) -> StartupProblem | None:
    entry = _offered(identifier=identifier, action="turn_off")
    match entry:
        case StartupProblem():
            return entry
        case _:
            label = entry["name"]
    process = subprocess.run([LAUNCHCTL, "disable", f"""{user_domain()}/{label}"""], capture_output=True, text=True, check=False)
    if process.returncode != 0:
        return StartupProblem(reason="failed", message=f"""macOS could not turn {label} off: {_said(process)}""")
    return _unload(label)


# The switch is put back, and the job is loaded again the way a sign-in loads it, so it starts now if it is one that starts right away.
# A job that is kept out of the desktop session is left for the next sign-in to load.
def turn_on(identifier: str) -> StartupProblem | None:
    entry = _offered(identifier=identifier, action="turn_on")
    match entry:
        case StartupProblem():
            return entry
        case _:
            label = entry["name"]
    found = find_launchd_job(identifier)
    match found:
        case StartupProblem():
            return found
        case _:
            sessions = found[1].keys.get("LimitLoadToSessionType")
    process = subprocess.run([LAUNCHCTL, "enable", f"""{user_domain()}/{label}"""], capture_output=True, text=True, check=False)
    if process.returncode != 0:
        return StartupProblem(reason="failed", message=f"""macOS could not turn {label} back on: {_said(process)}""")
    kept_out = sessions is not None and "Aqua" not in (cast(list[object], sessions) if isinstance(sessions, list) else [sessions])
    if kept_out or _loaded_in(label) is not None:
        return None
    process = subprocess.run([LAUNCHCTL, "bootstrap", session_domain(), entry["file"]], capture_output=True, text=True, check=False)
    if process.returncode != 0:
        return StartupProblem(reason="failed", message=f"""{label} is on again and starts at your next sign-in, but macOS could not load it now: {_said(process)}""")
    return None


# Stopped and unloaded, then its file goes to the Trash. Nothing is deleted: the file can be dragged back into the folder it came from.
def remove_launch_agent(identifier: str) -> StartupProblem | None:
    entry = _offered(identifier=identifier, action="remove")
    match entry:
        case StartupProblem():
            return entry
        case _:
            problem = _unload(entry["name"])
    if problem is not None:
        return problem
    process = subprocess.run([OSASCRIPT, "-l", "JavaScript", "-e", TRASH_SCRIPT, entry["file"]], capture_output=True, text=True, check=False)
    refusal = _said(process) if process.returncode != 0 else process.stdout.strip()
    return StartupProblem(reason="failed", message=f"""The file could not be moved to the Trash: {refusal}""") if refusal else None


# Whether an entry is one an app set to start with the computer: those are switched by the administrator, the rest by the account itself.
def starts_with_the_computer(identifier: str) -> bool:
    folder = Path(identifier.removeprefix("launchd:")).parent
    return any(location.directory == folder for location in launchd_locations() if location.scope == "boot" and not location.stock)


# One launchctl command on the whole computer's services, as the administrator. Anything but a command that ran and ended well is handed
# back as it is, for the page to ask for a password or say what went wrong.
def _as_administrator(arguments: list[str], password: str | None, failed: str) -> StartupProblem | PasswordWanted | None:
    ran = run_as_administrator(command=[LAUNCHCTL, *arguments], password=password)
    match ran:
        case AdministratorRan(returncode=0):
            return None
        case AdministratorRan():
            return StartupProblem(reason="failed", message=f"""{failed}: {ran.said or f"launchctl ended with code {ran.returncode}."}""")
        case _:
            return ran


# The switch of what starts with the computer is launchd's own, for every account, and only the administrator may use it. It is looked up
# in a fresh read of what apps set to start with the computer and only used when that read offers it, so a request can name nothing that
# is part of macOS or that guards or manages the computer. Off also stops the service now; on loads it again the way a start of the
# computer does. The first command is the one a wrong password stops, so one is tried at most once.
def switch_daemon(identifier: str, on: bool, password: str | None) -> StartupProblem | PasswordWanted | None:
    action: EntryAction = "turn_on" if on else "turn_off"
    entry = next((candidate for candidate in read_boot_launchd_entries() if candidate["id"] == identifier), None) if starts_with_the_computer(identifier) else None
    if entry is None:
        return StartupProblem(reason="unknown_entry", message=GONE_MESSAGE)
    if action not in entry["actions"] or not entry["admin"]:
        return StartupProblem(reason="refused", message=f"""{entry["title"]}: {LOCKED_MESSAGE}""")
    label = entry["name"]
    switched = _as_administrator(
        arguments=["enable" if on else "disable", f"""system/{label}"""], password=password, failed=f"""macOS could not turn {label} {"back on" if on else "off"}""",
    )
    if switched is not None:
        return switched
    loaded = label in loaded_services("system")
    if on and not loaded:
        return _as_administrator(
            arguments=["bootstrap", "system", entry["file"]], password=password,
            failed=f"""{label} is on again and starts the next time the computer starts, but macOS could not load it now""",
        )
    if not on and loaded:
        return _as_administrator(
            arguments=["bootout", f"""system/{label}"""], password=password,
            failed=f"""{label} no longer starts with the computer, but macOS could not stop it now""",
        )
    return None
