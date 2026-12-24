import plistlib
import shlex
import subprocess
from pathlib import Path
from typing import Final, Literal

from stackops.utils.installer_utils.installer_helper import download_and_prepare
from stackops.utils.path_core import delete_path


# Kanata 1.13 speaks client protocol 7, which the driver introduced in 8.0.0.
KARABINER_DRIVER_VERSION: Final[str] = "8.0.0"
KARABINER_DRIVER_URL: Final[str] = (
    "https://github.com/pqrs-org/Karabiner-DriverKit-VirtualHIDDevice/releases/download/"
    f"v{KARABINER_DRIVER_VERSION}/Karabiner-DriverKit-VirtualHIDDevice-{KARABINER_DRIVER_VERSION}.pkg"
)
KARABINER_ELEMENTS_APP: Final[Path] = Path("/Applications/Karabiner-Elements.app")
KARABINER_MANAGER_APP: Final[Path] = Path("/Applications/.Karabiner-VirtualHIDDevice-Manager.app")
KARABINER_MANAGER_EXE: Final[Path] = KARABINER_MANAGER_APP.joinpath("Contents", "MacOS", "Karabiner-VirtualHIDDevice-Manager")
KARABINER_DAEMON_EXE: Final[Path] = Path(
    "/Library/Application Support/org.pqrs/Karabiner-DriverKit-VirtualHIDDevice/Applications",
    "Karabiner-VirtualHIDDevice-Daemon.app/Contents/MacOS/Karabiner-VirtualHIDDevice-Daemon",
)
KARABINER_DAEMON_LABEL: Final[str] = "org.pqrs.Karabiner-VirtualHIDDevice-Daemon"
KARABINER_DAEMON_PLIST: Final[Path] = Path("/Library/LaunchDaemons", f"{KARABINER_DAEMON_LABEL}.plist")

type DriverAction = Literal["keep", "install", "update_karabiner_elements"]


def _parse_version(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def resolve_driver_action(installed_version: str | None, has_karabiner_elements: bool) -> DriverAction:
    if installed_version is not None and _parse_version(installed_version) >= _parse_version(KARABINER_DRIVER_VERSION):
        return "keep"
    return "update_karabiner_elements" if has_karabiner_elements else "install"


def build_daemon_script() -> str:
    plist = plistlib.dumps(
        {"Label": KARABINER_DAEMON_LABEL, "ProgramArguments": [str(KARABINER_DAEMON_EXE)], "RunAtLoad": True, "KeepAlive": True}
    ).decode("utf-8")
    return f"""set -euo pipefail
sudo tee {KARABINER_DAEMON_PLIST} > /dev/null <<'EOF'
{plist}EOF
sudo chown root:wheel {KARABINER_DAEMON_PLIST}
sudo chmod 644 {KARABINER_DAEMON_PLIST}
sudo launchctl bootstrap system {KARABINER_DAEMON_PLIST}
"""


def _read_installed_driver_version() -> str | None:
    info_path = KARABINER_MANAGER_APP.joinpath("Contents", "Info.plist")
    if not info_path.is_file():
        return None
    return str(plistlib.loads(info_path.read_bytes())["CFBundleShortVersionString"])


def ensure_macos_driver() -> None:
    has_karabiner_elements = KARABINER_ELEMENTS_APP.is_dir()
    installed_version = _read_installed_driver_version()
    match resolve_driver_action(installed_version=installed_version, has_karabiner_elements=has_karabiner_elements):
        case "keep":
            print(f"""✅ Karabiner virtual keyboard driver {installed_version} is already installed.""")
        case "update_karabiner_elements":
            raise RuntimeError(
                f"""kanata needs Karabiner driver {KARABINER_DRIVER_VERSION} or newer, but Karabiner-Elements provides {installed_version}. """
                """Update Karabiner-Elements and retry."""
            )
        case "install":
            print(f"""🔐 Installing Karabiner virtual keyboard driver {KARABINER_DRIVER_VERSION}, which kanata types through...""")
            package = download_and_prepare(KARABINER_DRIVER_URL)
            try:
                subprocess.run(["sudo", "installer", "-pkg", str(package), "-target", "/"], check=True)
            finally:
                delete_path(package, verbose=False)
    if has_karabiner_elements:
        return
    daemon_state = subprocess.run(["launchctl", "print", f"system/{KARABINER_DAEMON_LABEL}"], capture_output=True, check=False)
    if daemon_state.returncode != 0:
        subprocess.run(["bash", "-c", build_daemon_script()], check=True)


def print_macos_approval_steps(kanata_binary: Path) -> None:
    print(f"""ℹ️ macOS only lets you approve these by hand:
  1. Run {shlex.quote(str(KARABINER_MANAGER_EXE))} activate
     and turn the driver on in System Settings > General > Login Items & Extensions > Driver Extensions.
  2. In System Settings > Privacy & Security, add {kanata_binary}
     to both Input Monitoring and Accessibility. After an update, turn both off and on again.
  3. Start it with: sudo {shlex.quote(str(kanata_binary))}""")
