import os
import platform
import shutil
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Final

from stackops.utils.installer_utils.installer_class import Installer
from stackops.utils.installer_utils.installer_main_protocol import InstallerPythonScriptMain
from stackops.utils.path_core import delete_path
from stackops.utils.schemas.installer.installer_types import InstallerData
from stackops.utils.source_of_truth import LINUX_INSTALL_PATH


MACHINE_ENVIRONMENT_KEY: Final[str] = r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"
HWND_BROADCAST: Final[int] = 0xFFFF
WM_SETTINGCHANGE: Final[int] = 0x001A
SMTO_ABORTIFHUNG: Final[int] = 0x0002
BROADCAST_TIMEOUT_MS: Final[int] = 5000

powershell_release: InstallerData = {
    "appName": "powershell",
    "license": "MIT License",
    "repoURL": "https://github.com/PowerShell/PowerShell",
    "doc": "PowerShell release archives.",
    "categoryLabels": ["terminals-shells"],
    "fileNamePattern": {
        "amd64": {
            "windows": "PowerShell-{version}-win-x64.zip",
            "linux": "powershell-{version}-linux-x64.tar.gz",
            "darwin": "powershell-{version}-osx-x64.tar.gz",
        },
        "arm64": {
            "windows": "PowerShell-{version}-win-arm64.zip",
            "linux": "powershell-{version}-linux-arm64.tar.gz",
            "darwin": "powershell-{version}-osx-arm64.tar.gz",
        },
    },
}


def _require_windows_admin() -> None:
    if sys.platform != "win32":
        raise RuntimeError("Administrator rights are a Windows check.")
    import ctypes

    if not ctypes.windll.shell32.IsUserAnAdmin():
        raise PermissionError("PowerShell installs into Program Files: run this from an elevated (administrator) shell.")


def _prepend_to_machine_path(directory: Path) -> None:
    if sys.platform != "win32":
        raise RuntimeError("The machine PATH is only there on Windows.")
    import ctypes
    import winreg

    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, MACHINE_ENVIRONMENT_KEY, 0, winreg.KEY_READ | winreg.KEY_SET_VALUE) as key:
        raw_path, _kind = winreg.QueryValueEx(key, "Path")
        if not isinstance(raw_path, str):
            raise TypeError(f"Machine PATH is not a string: {raw_path!r}")
        if str(directory).rstrip("\\").casefold() in [entry.rstrip("\\").casefold() for entry in raw_path.split(";")]:
            return
        winreg.SetValueEx(key, "Path", 0, winreg.REG_EXPAND_SZ, f"{directory};{raw_path}")
    ctypes.windll.user32.SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, 0, "Environment", SMTO_ABORTIFHUNG, BROADCAST_TIMEOUT_MS, None)
    print(f"➕ Prepended {directory} to the machine PATH.")


def _replace_install_root(extracted: Path, install_root: Path) -> None:
    retired_root = install_root.with_name(f"{install_root.name}.retired")
    delete_path(retired_root, verbose=False)
    if install_root.exists():
        try:
            install_root.rename(retired_root)
        except PermissionError as error:
            delete_path(extracted, verbose=False)
            raise PermissionError(f"Cannot replace {install_root}: a running program holds files in it. Close every pwsh started from there and install again.") from error
    install_root.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(extracted, install_root)
    delete_path(retired_root, verbose=False)
    delete_path(extracted, verbose=False)


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = installer_data, update
    system = platform.system()
    match system:
        case "Windows":
            _require_windows_admin()
            install_root = Path(os.environ["ProgramFiles"]).joinpath("PowerShell", "7")
            exe_name = "pwsh.exe"
        case "Linux" | "Darwin":
            install_root = Path.home().joinpath(".local", "share", "powershell")
            exe_name = "pwsh"
        case _:
            raise NotImplementedError(f"PowerShell installer does not support {system}.")

    extracted, _version_installed = Installer(installer_data=powershell_release).binary_download(version=version)
    if not extracted.joinpath(exe_name).is_file():
        raise FileNotFoundError(f"{exe_name} is not at the top of the PowerShell archive extracted to {extracted}")
    _replace_install_root(extracted=extracted, install_root=install_root)

    if system == "Windows":
        _prepend_to_machine_path(directory=install_root)
        return
    link = Path(LINUX_INSTALL_PATH).joinpath("pwsh")
    link.parent.mkdir(parents=True, exist_ok=True)
    link.unlink(missing_ok=True)
    link.symlink_to(install_root.joinpath("pwsh"))
    print(f"🔗 {link} -> {install_root.joinpath('pwsh')}")


if __name__ == "__main__":
    if TYPE_CHECKING:
        _main_protocol_check: InstallerPythonScriptMain = main
