from pathlib import Path

import pytest

from stackops.jobs.installer.python_scripts.kanata import (
    build_windows_focus_helper_compile_command,
    resolve_kanata_binary_mappings,
    stage_kanata_binaries,
    verify_kanata_runs,
)
from stackops.utils.schemas.installer.installer_types import CPU_ARCHITECTURES, OPERATING_SYSTEMS


@pytest.mark.parametrize(
    ("operating_system", "architecture", "expected"),
    (
        ("linux", "amd64", (("kanata_linux_cmd_allowed_x64", "kanata"),)),
        ("linux", "arm64", (("kanata_linux_cmd_allowed_arm64", "kanata"),)),
        ("darwin", "amd64", (("kanata_macos_cmd_allowed_x64", "kanata"),)),
        ("darwin", "arm64", (("kanata_macos_cmd_allowed_arm64", "kanata"),)),
        (
            "windows",
            "amd64",
            (
                ("kanata_windows_tty_winIOv2_cmd_allowed_x64.exe", "kanata.exe"),
                ("kanata_windows_gui_winIOv2_cmd_allowed_x64.exe", "kanata-gui.exe"),
            ),
        ),
        (
            "windows",
            "arm64",
            (
                ("kanata_windows_tty_winIOv2_cmd_allowed_arm64.exe", "kanata.exe"),
                ("kanata_windows_gui_winIOv2_cmd_allowed_arm64.exe", "kanata-gui.exe"),
            ),
        ),
    ),
)
def test_resolve_kanata_binary_mappings_selects_cmd_allowed_binaries(
    operating_system: OPERATING_SYSTEMS,
    architecture: CPU_ARCHITECTURES,
    expected: tuple[tuple[str, str], ...],
) -> None:
    assert resolve_kanata_binary_mappings(operating_system=operating_system, architecture=architecture) == expected


def test_stage_kanata_binaries_copies_expected_windows_binaries(tmp_path: Path) -> None:
    extracted_root = tmp_path.joinpath("extracted")
    extracted_root.mkdir()
    extracted_root.joinpath("kanata_windows_tty_winIOv2_cmd_allowed_x64.exe").write_bytes(b"tty-bin")
    extracted_root.joinpath("kanata_windows_gui_winIOv2_cmd_allowed_x64.exe").write_bytes(b"gui-bin")
    extracted_root.joinpath("kanata_windows_tty_winIOv2_x64.exe").write_bytes(b"unused-bin")
    staged_root = tmp_path.joinpath("staged")

    stage_kanata_binaries(
        extracted_root=extracted_root,
        staged_root=staged_root,
        binary_mappings=resolve_kanata_binary_mappings(operating_system="windows", architecture="amd64"),
    )

    assert sorted(path.name for path in staged_root.iterdir()) == ["kanata-gui.exe", "kanata.exe"]
    assert staged_root.joinpath("kanata.exe").read_bytes() == b"tty-bin"
    assert staged_root.joinpath("kanata-gui.exe").read_bytes() == b"gui-bin"


def test_stage_kanata_binaries_raises_when_expected_binary_is_missing(tmp_path: Path) -> None:
    extracted_root = tmp_path.joinpath("extracted")
    extracted_root.mkdir()
    staged_root = tmp_path.joinpath("staged")

    with pytest.raises(FileNotFoundError, match="kanata_linux_cmd_allowed_x64"):
        stage_kanata_binaries(
            extracted_root=extracted_root,
            staged_root=staged_root,
            binary_mappings=resolve_kanata_binary_mappings(operating_system="linux", architecture="amd64"),
        )


def test_build_windows_focus_helper_compile_command_targets_winexe_with_uia(tmp_path: Path) -> None:
    framework_dir = tmp_path.joinpath("net4")
    source_path = tmp_path.joinpath("focus_or_open_url.cs")
    output_exe = tmp_path.joinpath("focus-or-open-url.exe")

    command = build_windows_focus_helper_compile_command(
        framework_dir=framework_dir,
        source_path=source_path,
        output_exe=output_exe,
    )

    assert command == [
        str(framework_dir.joinpath("csc.exe")),
        "/nologo",
        "/target:winexe",
        "/optimize+",
        f"""/r:{framework_dir.joinpath("WPF", "UIAutomationClient.dll")}""",
        f"""/r:{framework_dir.joinpath("WPF", "UIAutomationTypes.dll")}""",
        f"""/r:{framework_dir.joinpath("WPF", "WindowsBase.dll")}""",
        f"""/out:{output_exe}""",
        str(source_path),
    ]


@pytest.mark.parametrize(
    ("stderr", "expected"),
    (
        ("version `GLIBC_2.39' not found", "cargo install kanata --features cmd"),
        ("Bad CPU type", "exit code 1.*Bad CPU type"),
    ),
)
def test_verify_kanata_runs_explains_why_the_binary_does_not_start(tmp_path: Path, stderr: str, expected: str) -> None:
    binary = tmp_path.joinpath("kanata")
    binary.write_text(f"""#!/bin/sh
echo "{stderr.replace("`", "")}" >&2
exit 1
""", encoding="utf-8")
    binary.chmod(0o755)

    with pytest.raises(RuntimeError, match=expected):
        verify_kanata_runs(binary=binary)
