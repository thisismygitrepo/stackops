import platform
import subprocess
from pathlib import Path
from typing import TYPE_CHECKING, Final

from stackops.utils.installer_utils.android_sdk_repository import (
    ANDROID_REPOSITORY_XML_URL,
    download_and_extract_android_archive,
    fetch_android_repository_xml,
    resolve_android_sdk_archive,
    resolve_android_sdk_root,
)
from stackops.utils.installer_utils.directory_bundle_install import (
    ensure_windows_user_path,
    link_unix_binary,
    replace_install_directory,
    select_single_root_directory,
)
from stackops.utils.installer_utils.installer_main_protocol import InstallerPythonScriptMain
from stackops.utils.path_core import delete_path
from stackops.utils.schemas.installer.installer_types import InstallerData, get_normalized_arch, get_os_name


UNIX_EXPOSED_BINARIES: Final[tuple[str, ...]] = ("adb", "fastboot")


def _stop_running_adb_server(install_root: Path, executable_name: str) -> None:
    adb_binary = install_root.joinpath(executable_name)
    if not adb_binary.is_file():
        return
    subprocess.run([str(adb_binary), "kill-server"], capture_output=True, text=True, check=False)


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = installer_data, update
    operating_system = get_os_name()
    architecture = get_normalized_arch()
    xml_bytes = fetch_android_repository_xml(url=ANDROID_REPOSITORY_XML_URL)
    archive = resolve_android_sdk_archive(
        xml_bytes=xml_bytes,
        package_kind="platform-tools",
        operating_system=operating_system,
        architecture=architecture,
        requested_version=version,
    )
    sdk_root = resolve_android_sdk_root()
    install_root = sdk_root.joinpath("platform-tools")
    executable_name = "adb.exe" if platform.system() == "Windows" else "adb"

    staging_dir = download_and_extract_android_archive(archive=archive)
    try:
        extracted_root = select_single_root_directory(extracted_path=staging_dir.joinpath("extracted"))
        if not extracted_root.joinpath(executable_name).is_file():
            raise FileNotFoundError(f"""{executable_name} not found inside extracted platform-tools archive at {extracted_root}""")
        _stop_running_adb_server(install_root=install_root, executable_name=executable_name)
        replace_install_directory(
            source_dir=extracted_root,
            install_root=install_root,
            locked_hint="an adb/fastboot process is still holding files open. Stop adb and retry.",
        )
    finally:
        delete_path(staging_dir, verbose=False)

    if platform.system() == "Windows":
        ensure_windows_user_path(directory=install_root, prepend=True)
        return
    for binary_name in UNIX_EXPOSED_BINARIES:
        candidate = install_root.joinpath(binary_name)
        if candidate.is_file():
            link_unix_binary(target=candidate, link_name=binary_name)
    print(f"""✅ Installed Android Platform-Tools {archive.version} ({archive.channel_id}) at {install_root}""")


if __name__ == "__main__":
    if TYPE_CHECKING:
        _main_protocol_check: InstallerPythonScriptMain = main
