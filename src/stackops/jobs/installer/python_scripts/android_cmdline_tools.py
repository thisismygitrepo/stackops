import platform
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
    write_unix_exec_wrapper,
)
from stackops.utils.installer_utils.installer_main_protocol import InstallerPythonScriptMain
from stackops.utils.path_core import delete_path
from stackops.utils.schemas.installer.installer_types import InstallerData, get_normalized_arch, get_os_name


UNIX_WRAPPER_SCRIPTS: Final[tuple[str, ...]] = ("sdkmanager", "avdmanager")


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = installer_data, update
    operating_system = get_os_name()
    architecture = get_normalized_arch()
    xml_bytes = fetch_android_repository_xml(url=ANDROID_REPOSITORY_XML_URL)
    archive = resolve_android_sdk_archive(
        xml_bytes=xml_bytes,
        package_kind="cmdline-tools",
        operating_system=operating_system,
        architecture=architecture,
        requested_version=version,
    )
    sdk_root = resolve_android_sdk_root()
    install_root = sdk_root.joinpath("cmdline-tools", "latest")
    android_executable = "android.exe" if platform.system() == "Windows" else "android"

    staging_dir = download_and_extract_android_archive(archive=archive)
    try:
        extracted_root = select_single_root_directory(extracted_path=staging_dir.joinpath("extracted"))
        if not extracted_root.joinpath("bin", android_executable).is_file():
            raise FileNotFoundError(f"""bin/{android_executable} not found inside extracted cmdline-tools archive at {extracted_root}""")
        replace_install_directory(
            source_dir=extracted_root,
            install_root=install_root,
            locked_hint="close any running android/sdkmanager process and retry.",
        )
    finally:
        delete_path(staging_dir, verbose=False)

    bin_dir = install_root.joinpath("bin")
    if platform.system() == "Windows":
        ensure_windows_user_path(directory=bin_dir, prepend=False)
        print(f"""✅ Installed Android Command-line Tools {archive.version} ({archive.package_path}) at {install_root}""")
        return
    link_unix_binary(target=bin_dir.joinpath("android"), link_name="android")
    for script_name in UNIX_WRAPPER_SCRIPTS:
        candidate = bin_dir.joinpath(script_name)
        if candidate.is_file():
            write_unix_exec_wrapper(target=candidate, wrapper_name=script_name)
    print(f"""✅ Installed Android Command-line Tools {archive.version} ({archive.package_path}) at {install_root}""")


if __name__ == "__main__":
    if TYPE_CHECKING:
        _main_protocol_check: InstallerPythonScriptMain = main
