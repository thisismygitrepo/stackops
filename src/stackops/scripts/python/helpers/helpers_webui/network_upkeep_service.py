import plistlib
import shlex
import shutil
from pathlib import Path
from typing import Literal, TypedDict, cast
from xml.parsers.expat import ExpatError

import psutil
import yaml

from stackops.scripts.python.helpers.helpers_webui.network_constants import CLOUDFLARED_CONFIG_NAMES, CLOUDFLARED_SERVICE_CONFIG, CLOUDFLARED_SERVICE_NAME, CLOUDFLARED_USER_FOLDER
from stackops.scripts.python.helpers.helpers_webui.network_system import read_tool
from stackops.scripts.python.helpers.helpers_webui.network_tunnels import TunnelConfig, read_config
from stackops.scripts.python.helpers.helpers_webui.network_upkeep_constants import (
    CREDENTIALS_KEY,
    LAUNCHD_AGENT,
    LAUNCHD_DAEMON,
    REINSTALL_HOME_SETTINGS,
    SERVICE_PROCESS_NAMES,
    SERVICE_READ_SECONDS,
    SHARED_SETTINGS,
    SYSTEMD_READ_PROPERTIES,
    SYSTEMD_STARTS_STATES,
)

type ServiceManager = Literal["systemd", "launchd", "none"]
# When the service starts by itself: with the machine, when its account signs in, or never (someone starts it by hand).
type ServiceStart = Literal["machine", "login", "hand"]
type CredentialsStanding = Literal["present", "missing", "unnamed"]


# The installed service as its manager describes it. `arguments` is the command line it runs and stays in this module: a service set up
# from a token carries the token there.
class ServiceUnit(TypedDict):
    installed: bool
    running: bool
    starts: ServiceStart
    since: float | None
    defined_in: str
    arguments: list[str]


# How the service that keeps a tunnel running stands on this machine, and what a reinstall would work from. `settings` is the file the
# service reads now, or None when there is no service or it runs from a token. `home_settings` is the file the reinstall installs the
# service from. `blocker` is why the reinstall cannot work here, or empty when it can.
class ServiceStanding(TypedDict):
    system: str
    manager: ServiceManager
    installed: bool
    running: bool
    starts: ServiceStart
    since: float | None
    defined_in: str
    from_token: bool
    settings: TunnelConfig | None
    home_settings: TunnelConfig
    home_credentials: CredentialsStanding
    blocker: str


def read_systemd_unit() -> ServiceUnit:
    shown = read_tool(command=["systemctl", "show", CLOUDFLARED_SERVICE_NAME, f"""--property={SYSTEMD_READ_PROPERTIES}"""], seconds=SERVICE_READ_SECONDS) or ""
    fields = dict(line.split("=", 1) for line in shown.splitlines() if "=" in line)
    unit = fields.get("FragmentPath", "")
    try:
        lines = Path(unit).read_text(encoding="utf-8").splitlines() if unit != "" else []
    except (OSError, UnicodeDecodeError):
        lines = []
    arguments: list[str] = []
    for line in lines:
        if line.strip().startswith("ExecStart="):
            try:
                arguments = shlex.split(line.strip().removeprefix("ExecStart="))
            except ValueError:
                arguments = []
    running = fields.get("ActiveState") == "active"
    pid = fields.get("MainPID", "0")
    since: float | None = None
    if running and pid.isdecimal() and int(pid) > 0:
        try:
            since = psutil.Process(int(pid)).create_time()
        except psutil.Error:
            since = None
    return {
        "installed": fields.get("LoadState") == "loaded", "running": running, "starts": "machine" if fields.get("UnitFileState") in SYSTEMD_STARTS_STATES else "hand",
        "since": since, "defined_in": unit, "arguments": arguments,
    }


def read_launchd_unit() -> ServiceUnit:
    daemon = Path(LAUNCHD_DAEMON)
    agent = Path.home().joinpath(LAUNCHD_AGENT)
    path = daemon if daemon.is_file() else agent if agent.is_file() else None
    arguments: list[str] = []
    if path is not None:
        try:
            loaded: object = plistlib.loads(path.read_bytes())
        except (OSError, ValueError, ExpatError):
            loaded = None
        listed = cast(dict[str, object], loaded).get("ProgramArguments") if isinstance(loaded, dict) else None
        arguments = [str(word) for word in cast(list[object], listed)] if isinstance(listed, list) else []
    # launchd is the parent of what it keeps running. A cloudflared left behind by a closed terminal has the same parent, so this only
    # counts while the service is installed.
    since: float | None = None
    for process in psutil.process_iter(["name", "ppid", "create_time"]) if path is not None else ():
        if process.info["name"] in SERVICE_PROCESS_NAMES and process.info["ppid"] == 1:
            since = cast(float, process.info["create_time"])
    return {
        "installed": path is not None, "running": since is not None, "starts": "hand" if path is None else "machine" if path == daemon else "login",
        "since": since, "defined_in": "" if path is None else str(path), "arguments": arguments,
    }


# Whether the credentials file a settings file names is there. Only the name is read, never what the file holds.
def read_credentials_standing(settings: Path) -> CredentialsStanding:
    try:
        loaded: object = yaml.safe_load(settings.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, yaml.YAMLError):
        return "unnamed"
    named = cast(dict[str, object], loaded).get(CREDENTIALS_KEY) if isinstance(loaded, dict) else None
    if not isinstance(named, str) or named == "":
        return "unnamed"
    return "present" if Path(named).expanduser().is_file() else "missing"


# Why `reinstall-tunnel-service` cannot work here, in the order it would fail. The command updates cloudflared, removes the service,
# deletes the service's settings file and installs the service again from the settings in the home folder (`cli_cloudflare.py`).
def reinstall_blocker(system: str, home_settings: TunnelConfig, credentials: CredentialsStanding) -> str:
    shown = f"""~/{CLOUDFLARED_USER_FOLDER}/{REINSTALL_HOME_SETTINGS}"""
    if system == "Windows":
        return "The reinstall is a shell script written for Linux. Windows cannot run it."
    if system == "Darwin":
        return f"""The reinstall deletes {CLOUDFLARED_SERVICE_CONFIG}, and on a Mac cloudflared does not write that file again from your home settings, as it does on Linux. A service that reads it would come back with nothing to run."""
    if shutil.which("sudo") is None:
        return "This machine has no sudo, and every step that touches the service needs it."
    if not home_settings["exists"]:
        return f"""There is no {shown} on this machine. The service is installed from that file, so the old service would be removed and nothing put in its place."""
    if home_settings["problem"] != "":
        return f"""{shown} cannot be used. {home_settings["problem"]}"""
    if home_settings["tunnel"] == "":
        return f"""{shown} names no tunnel, and cloudflared refuses to install a service from such a file."""
    match credentials:
        case "unnamed":
            return f"""{shown} names no credentials file, and cloudflared refuses to install a service from such a file."""
        case "missing":
            return f"""The credentials file that {shown} names is not there, so the new service would not start."""
        case "present":
            return ""


def read_service_standing(system: str) -> ServiceStanding:
    manager: ServiceManager = "systemd" if system == "Linux" and shutil.which("systemctl") is not None else "launchd" if system == "Darwin" else "none"
    match manager:
        case "systemd":
            unit = read_systemd_unit()
        case "launchd":
            unit = read_launchd_unit()
        case "none":
            unit = ServiceUnit(installed=False, running=False, starts="hand", since=None, defined_in="", arguments=[])
    arguments = unit["arguments"]
    named = next((arguments[position + 1] for position, word in enumerate(arguments[:-1]) if word == "--config"), "") or next((word.partition("=")[2] for word in arguments if word.startswith("--config=")), "")
    from_token = any(word.partition("=")[0] in ("--token", "--token-file") for word in arguments)
    folder = Path.home().joinpath(CLOUDFLARED_USER_FOLDER)
    # A service started without a file of its own reads the first one it finds: one that belongs to an account looks in that account's
    # folder first, and one that belongs to the machine only in the shared places.
    found = [*(folder.joinpath(name) for name in CLOUDFLARED_CONFIG_NAMES if unit["starts"] == "login"), *(Path(place) for place in SHARED_SETTINGS)]
    settings_path = Path(named).expanduser() if named != "" else next((path for path in found if path.is_file()), Path(CLOUDFLARED_SERVICE_CONFIG))
    home_path = folder.joinpath(REINSTALL_HOME_SETTINGS)
    home_settings = read_config(path=home_path)
    credentials = read_credentials_standing(settings=home_path)
    return {
        "system": "macOS" if system == "Darwin" else system,
        "manager": manager,
        "installed": unit["installed"],
        "running": unit["running"],
        "starts": unit["starts"],
        "since": unit["since"],
        "defined_in": unit["defined_in"],
        "from_token": from_token,
        "settings": read_config(path=settings_path) if unit["installed"] and not from_token else None,
        "home_settings": home_settings,
        "home_credentials": credentials,
        "blocker": reinstall_blocker(system=system, home_settings=home_settings, credentials=credentials),
    }
