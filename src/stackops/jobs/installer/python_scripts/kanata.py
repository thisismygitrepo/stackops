import os
import shutil
import subprocess
import tempfile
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
from stackops.utils.schemas.installer.installer_types import (
    CPU_ARCHITECTURES,
    InstallerData,
    InstallerFileNamePatterns,
    OPERATING_SYSTEMS,
    get_normalized_arch,
    get_os_name,
)
from stackops.utils.source_of_truth import LIBRARY_ROOT


WINDOWS_DOTNET_FRAMEWORK_DIR: Final[Path] = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319")
FOCUS_OR_OPEN_URL_SOURCE_RELATIVE: Final[Path] = Path("scripts", "windows", "focus_or_open_url.cs")
FOCUS_OR_OPEN_URL_EXE_NAME: Final[str] = "focus-or-open-url.exe"
WINDOWS_VC_RUNTIME_WINGET_IDS: Final[dict[CPU_ARCHITECTURES, str]] = {
    "amd64": "Microsoft.VCRedist.2015+.x64",
    "arm64": "Microsoft.VCRedist.2015+.arm64",
}


KANATA_RELEASE_FILE_NAME_PATTERN: Final[InstallerFileNamePatterns] = {
    "amd64": {
        "linux": "linux-binaries-x64.zip",
        "darwin": "macos-binaries-x64.zip",
        "windows": "windows-binaries-x64.zip",
    },
    "arm64": {
        "linux": "linux-binaries-arm64.zip",
        "darwin": "macos-binaries-arm64.zip",
        "windows": "windows-binaries-arm64.zip",
    },
}

KANATA_BINARY_MAPPINGS: Final[dict[tuple[OPERATING_SYSTEMS, CPU_ARCHITECTURES], tuple[tuple[str, str], ...]]] = {
    ("linux", "amd64"): (("kanata_linux_cmd_allowed_x64", "kanata"),),
    ("linux", "arm64"): (("kanata_linux_cmd_allowed_arm64", "kanata"),),
    ("darwin", "amd64"): (("kanata_macos_cmd_allowed_x64", "kanata"),),
    ("darwin", "arm64"): (("kanata_macos_cmd_allowed_arm64", "kanata"),),
    ("windows", "amd64"): (
        ("kanata_windows_tty_winIOv2_cmd_allowed_x64.exe", "kanata.exe"),
        ("kanata_windows_gui_winIOv2_cmd_allowed_x64.exe", "kanata-gui.exe"),
    ),
    ("windows", "arm64"): (
        ("kanata_windows_tty_winIOv2_cmd_allowed_arm64.exe", "kanata.exe"),
        ("kanata_windows_gui_winIOv2_cmd_allowed_arm64.exe", "kanata-gui.exe"),
    ),
}


def resolve_kanata_binary_mappings(
    operating_system: OPERATING_SYSTEMS,
    architecture: CPU_ARCHITECTURES,
) -> tuple[tuple[str, str], ...]:
    return KANATA_BINARY_MAPPINGS[(operating_system, architecture)]


def stage_kanata_binaries(
    extracted_root: Path,
    staged_root: Path,
    binary_mappings: tuple[tuple[str, str], ...],
) -> None:
    staged_root.mkdir(parents=True, exist_ok=True)
    for source_name, target_name in binary_mappings:
        source_path = extracted_root.joinpath(source_name)
        if not source_path.is_file():
            raise FileNotFoundError(f"""{source_name} not found inside extracted kanata archive at {extracted_root}""")
        staged_path = staged_root.joinpath(target_name)
        shutil.copy2(source_path, staged_path)
        staged_path.chmod(0o755)


def ensure_windows_vc_runtime(architecture: CPU_ARCHITECTURES) -> None:
    if Path(os.environ["SystemRoot"], "System32", "vcruntime140.dll").is_file():
        return
    print("📦 Installing the Visual C++ runtime, which kanata needs...")
    winget_id = WINDOWS_VC_RUNTIME_WINGET_IDS[architecture]
    subprocess.run(
        ["winget", "install", "--id", winget_id, "--exact", "--source", "winget", "--accept-package-agreements", "--accept-source-agreements"],
        check=True,
    )


def verify_kanata_runs(binary: Path) -> None:
    result = subprocess.run([str(binary), "--version"], capture_output=True, text=True, check=False)
    if result.returncode != 0:
        message = f"""The downloaded kanata does not start on this machine (exit code {result.returncode}): {result.stderr.strip()}"""
        if "GLIBC_" in result.stderr:
            message += "\nThis release needs a newer glibc. Upgrade the distribution, or build it here: cargo install kanata --features cmd"
        raise RuntimeError(message)


def build_windows_focus_helper_compile_command(
    framework_dir: Path,
    source_path: Path,
    output_exe: Path,
) -> list[str]:
    csc_exe = framework_dir.joinpath("csc.exe")
    wpf_dir = framework_dir.joinpath("WPF")
    return [
        str(csc_exe),
        "/nologo",
        "/target:winexe",
        "/optimize+",
        f"""/r:{wpf_dir.joinpath("UIAutomationClient.dll")}""",
        f"""/r:{wpf_dir.joinpath("UIAutomationTypes.dll")}""",
        f"""/r:{wpf_dir.joinpath("WindowsBase.dll")}""",
        f"""/out:{output_exe}""",
        str(source_path),
    ]


def compile_windows_focus_helper(staged_root: Path) -> Path:
    source_path = LIBRARY_ROOT.joinpath(FOCUS_OR_OPEN_URL_SOURCE_RELATIVE)
    if not source_path.is_file():
        raise FileNotFoundError(f"""Missing Windows focus helper source at {source_path}""")
    csc_exe = WINDOWS_DOTNET_FRAMEWORK_DIR.joinpath("csc.exe")
    if not csc_exe.is_file():
        raise FileNotFoundError(f"""Missing .NET C# compiler at {csc_exe}""")
    output_exe = staged_root.joinpath(FOCUS_OR_OPEN_URL_EXE_NAME)
    command = build_windows_focus_helper_compile_command(
        framework_dir=WINDOWS_DOTNET_FRAMEWORK_DIR,
        source_path=source_path,
        output_exe=output_exe,
    )
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        details = "\n".join(part for part in (result.stdout.strip(), result.stderr.strip()) if part)
        raise RuntimeError(f"""Failed to compile {FOCUS_OR_OPEN_URL_EXE_NAME}: {details}""")
    return output_exe


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = update
    operating_system = get_os_name()
    architecture = get_normalized_arch()
    binary_mappings = resolve_kanata_binary_mappings(operating_system=operating_system, architecture=architecture)

    release_installer_data = InstallerData(
        appName=installer_data["appName"],
        license=installer_data["license"],
        repoURL=installer_data["repoURL"],
        doc=installer_data["doc"],
        categoryLabels=installer_data["categoryLabels"],
        fileNamePattern=KANATA_RELEASE_FILE_NAME_PATTERN,
    )
    downloaded_root, resolved_version = Installer(installer_data=release_installer_data).binary_download(version=version)
    install_root = Path.home().joinpath(".local", "share", "kanata")
    install_root.parent.mkdir(parents=True, exist_ok=True)
    staged_root = Path(tempfile.mkdtemp(prefix="kanata-stage-", dir=install_root.parent))
    try:
        extracted_root = select_single_root_directory(extracted_path=downloaded_root)
        stage_kanata_binaries(
            extracted_root=extracted_root,
            staged_root=staged_root,
            binary_mappings=binary_mappings,
        )
        if operating_system == "windows":
            ensure_windows_vc_runtime(architecture=architecture)
            compile_windows_focus_helper(staged_root=staged_root)
        verify_kanata_runs(binary=staged_root.joinpath(binary_mappings[0][1]))
        replace_install_directory(
            source_dir=staged_root,
            install_root=install_root,
            locked_hint="close any running kanata or kanata-gui instance and retry.",
        )
    finally:
        delete_path(staged_root, verbose=False)
        delete_path(downloaded_root, verbose=False)

    match operating_system:
        case "windows":
            ensure_windows_user_path(directory=install_root, prepend=False)
            print(f"""ℹ️ Next to kanata.exe: kanata-gui.exe (tray icon, no console window) and {FOCUS_OR_OPEN_URL_EXE_NAME}""")
        case "linux":
            from stackops.utils.installer_utils.kanata_linux_access import ensure_linux_input_access

            link_unix_binary(target=install_root.joinpath("kanata"), link_name="kanata")
            ensure_linux_input_access()
        case "darwin":
            from stackops.utils.installer_utils.kanata_macos_driver import ensure_macos_driver, print_macos_approval_steps

            link_unix_binary(target=install_root.joinpath("kanata"), link_name="kanata")
            ensure_macos_driver()
            print_macos_approval_steps(kanata_binary=install_root.joinpath("kanata"))
    print(f"""✅ Installed kanata {resolved_version} at {install_root}""")


if __name__ == "__main__":
    if TYPE_CHECKING:
        _main_protocol_check: InstallerPythonScriptMain = main
