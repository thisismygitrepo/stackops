import platform
from pathlib import Path
from typing import TYPE_CHECKING, Final

from stackops.utils.installer_utils.directory_bundle_install import (
    ensure_windows_user_path,
    link_unix_binary,
    replace_install_directory,
    select_single_root_directory,
)
from stackops.utils.installer_utils.installer_class import Installer
from stackops.utils.installer_utils.installer_main_protocol import InstallerPythonScriptMain
from stackops.utils.path_core import delete_path
from stackops.utils.schemas.installer.installer_types import InstallerData, InstallerFileNamePatterns


SCRCPY_RELEASE_FILE_NAME_PATTERN: Final[InstallerFileNamePatterns] = {
    "amd64": {
        "linux": "scrcpy-linux-x86_64-{version}.tar.gz",
        "darwin": "scrcpy-macos-x86_64-{version}.tar.gz",
        "windows": "scrcpy-win64-{version}.zip",
    },
    "arm64": {
        "linux": None,
        "darwin": "scrcpy-macos-aarch64-{version}.tar.gz",
        "windows": "scrcpy-winarm64-{version}.zip",
    },
}


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = update
    system = platform.system()
    match system:
        case "Windows":
            executable_name = "scrcpy.exe"
        case "Linux" | "Darwin":
            executable_name = "scrcpy"
        case unsupported_os:
            raise NotImplementedError(f"""scrcpy installer does not support {unsupported_os}.""")

    release_installer_data = InstallerData(
        appName=installer_data["appName"],
        license=installer_data["license"],
        repoURL=installer_data["repoURL"],
        doc=installer_data["doc"],
        categoryLabels=installer_data["categoryLabels"],
        fileNamePattern=SCRCPY_RELEASE_FILE_NAME_PATTERN,
    )
    downloaded_root, resolved_version = Installer(installer_data=release_installer_data).binary_download(version=version)
    install_root = Path.home().joinpath(".local", "share", "scrcpy")
    try:
        extracted_root = select_single_root_directory(extracted_path=downloaded_root)
        if not extracted_root.joinpath(executable_name).is_file():
            raise FileNotFoundError(f"""{executable_name} not found inside extracted scrcpy archive at {extracted_root}""")
        if not extracted_root.joinpath("scrcpy-server").is_file():
            raise FileNotFoundError(f"""scrcpy-server not found inside extracted scrcpy archive at {extracted_root}""")
        replace_install_directory(
            source_dir=extracted_root,
            install_root=install_root,
            locked_hint="close any running scrcpy instance and retry.",
        )
    finally:
        delete_path(downloaded_root, verbose=False)

    if system == "Windows":
        ensure_windows_user_path(directory=install_root, prepend=False)
        print(f"""✅ Installed scrcpy {resolved_version} at {install_root}""")
        return
    link_unix_binary(target=install_root.joinpath("scrcpy"), link_name="scrcpy")
    print(f"""✅ Installed scrcpy {resolved_version} at {install_root}""")


if __name__ == "__main__":
    if TYPE_CHECKING:
        _main_protocol_check: InstallerPythonScriptMain = main
