import json
from typing import cast

import pytest
import yaml
from jsonschema.validators import Draft7Validator

import stackops.utils.schemas.installer as installer_schema_assets
from stackops.utils.installer_utils import install_request_logic, installer_class, installer_runner
from stackops.utils.installer_utils.github_release_bulk import AssetInfo, ReleaseInfo
from stackops.utils.installer_utils.installer_class import Installer
from stackops.utils.installer_utils.linux_package_manager import LinuxDistribution, LinuxDistributionId
from stackops.utils.path_reference import get_path_reference_path
from stackops.utils.schemas.installer.installer_types import CPU_ARCHITECTURES, OPERATING_SYSTEMS, InstallRequest, InstallerData


def test_installer_catalog_matches_schema_and_has_unique_app_names() -> None:
    catalog_path = get_path_reference_path(module=installer_schema_assets, path_reference=installer_schema_assets.INSTALLER_DATA_PATH_REFERENCE)
    schema_path = get_path_reference_path(module=installer_schema_assets, path_reference=installer_schema_assets.INSTALLER_DATA_SCHEMA_PATH_REFERENCE)
    schema = cast(dict[str, object], json.loads(schema_path.read_text(encoding="utf-8")))
    catalog = cast(dict[str, object], yaml.load(catalog_path.read_text(encoding="utf-8"), Loader=yaml.CSafeLoader))

    Draft7Validator.check_schema(schema)
    Draft7Validator(schema).validate(catalog)
    installers = cast(list[InstallerData], catalog["installers"])
    app_names = [installer["appName"] for installer in installers]

    assert len(app_names) == len(set(app_names))


def test_browser_use_catalog_uses_upstream_uv_tool_contract() -> None:
    matching_installers = [
        installer
        for installer in installer_runner.get_installers(os="darwin", arch="arm64", which_cats=None)
        if installer["appName"] == "browser-use"
    ]
    assert len(matching_installers) == 1
    browser_use_installer = matching_installers[0]
    operating_systems: tuple[OPERATING_SYSTEMS, ...] = ("windows", "linux", "darwin")
    architectures: tuple[CPU_ARCHITECTURES, ...] = ("amd64", "arm64")
    expected_command = "uv tool install --python 3.12 --force browser-use"

    resolved_patterns = {
        install_request_logic.resolve_installer_pattern(
            installer_data=browser_use_installer, operating_system=operating_system, architecture=architecture
        )
        for operating_system in operating_systems
        for architecture in architectures
    }
    assert resolved_patterns == {expected_command}

    install_target = install_request_logic.build_install_target(repo_url=browser_use_installer["repoURL"], installer_value=expected_command)
    resolved_update_command = install_request_logic.resolve_installer_value(
        install_target=install_target, install_request=InstallRequest(version=None, update=True, user_scripts_root=None)
    )
    assert resolved_update_command == f"{expected_command} --upgrade"


def test_minimax_code_catalog_uses_official_scripts_and_mcode_executable() -> None:
    matching_installers = [
        installer
        for installer in installer_runner.get_installers(os="darwin", arch="arm64", which_cats=None)
        if installer["appName"] == "minimax-code"
    ]
    assert len(matching_installers) == 1
    minimax_code_installer = matching_installers[0]
    expected_unix_command = "curl -fsSL https://filecdn.minimax.chat/public/install.sh | bash"
    expected_windows_command = "powershell -c \"irm https://filecdn.minimax.chat/public/install.ps1 | iex\""
    expected_linux_pattern = {
        "apk": None,
        "apt": expected_unix_command,
        "dnf": expected_unix_command,
        "pacman": expected_unix_command,
    }

    assert minimax_code_installer["license"] == "MIT License"
    assert minimax_code_installer["repoURL"] == "https://github.com/MiniMax-AI/minimax-code"
    assert minimax_code_installer["categoryLabels"] == ["ai-agents-assistants"]
    assert minimax_code_installer["fileNamePattern"]["amd64"]["linux"] == expected_linux_pattern
    assert minimax_code_installer["fileNamePattern"]["amd64"]["darwin"] == expected_unix_command
    assert minimax_code_installer["fileNamePattern"]["amd64"]["windows"] == expected_windows_command
    assert minimax_code_installer["fileNamePattern"]["arm64"] == minimax_code_installer["fileNamePattern"]["amd64"]
    assert Installer(installer_data=minimax_code_installer).get_exe_name() == "mcode"


def test_deepseek_harness_catalog_uses_published_npm_cli() -> None:
    matching_installers = [
        installer
        for installer in installer_runner.get_installers(os="darwin", arch="arm64", which_cats=None)
        if installer["appName"] == "deepseek-harness"
    ]
    assert len(matching_installers) == 1
    deepseek_harness_installer = matching_installers[0]
    expected_command = "npm install -g @deepseek-ai/dsh"
    operating_systems: tuple[OPERATING_SYSTEMS, ...] = ("windows", "linux", "darwin")
    architectures: tuple[CPU_ARCHITECTURES, ...] = ("amd64", "arm64")

    assert deepseek_harness_installer["license"] == "MIT License"
    assert deepseek_harness_installer["repoURL"] == "https://github.com/deepseek-ai/deepseek-harness"
    assert deepseek_harness_installer["categoryLabels"] == ["ai-agents-assistants"]
    agent_installers = installer_runner.get_installers(os="darwin", arch="arm64", which_cats=["agents"])
    assert any(installer["appName"] == "deepseek-harness" for installer in agent_installers)
    resolved_patterns = {
        install_request_logic.resolve_installer_pattern(
            installer_data=deepseek_harness_installer, operating_system=operating_system, architecture=architecture
        )
        for operating_system in operating_systems
        for architecture in architectures
    }
    assert resolved_patterns == {expected_command}
    install_target = install_request_logic.build_install_target(
        repo_url=deepseek_harness_installer["repoURL"], installer_value=expected_command
    )
    assert install_target.installer_kind == "package_manager"
    assert Installer(installer_data=deepseek_harness_installer).get_exe_name() == "dsh"


@pytest.fixture(scope="module")
def rustdesk_installer_data() -> InstallerData:
    matching_installers = [
        installer for installer in installer_runner.get_installers(os="windows", arch="amd64", which_cats=None) if installer["appName"] == "rustdesk"
    ]
    assert len(matching_installers) == 1
    return matching_installers[0]


@pytest.fixture(scope="module")
def rustdesk_server_installer_data() -> InstallerData:
    matching_installers = [
        installer
        for installer in installer_runner.get_installers(os="windows", arch="amd64", which_cats=None)
        if installer["appName"] == "rustdesk-server"
    ]
    assert len(matching_installers) == 1
    return matching_installers[0]


@pytest.mark.parametrize(
    ("operating_system", "architecture", "expected_pattern"),
    (
        ("linux", "amd64", "rustdesk_server.py"),
        ("linux", "arm64", "rustdesk_server.py"),
        ("windows", "amd64", "rustdesk_server.py"),
        ("windows", "arm64", None),
        ("darwin", "amd64", None),
        ("darwin", "arm64", None),
    ),
)
def test_rustdesk_server_is_only_available_for_upstream_release_targets(
    operating_system: OPERATING_SYSTEMS, architecture: CPU_ARCHITECTURES, expected_pattern: str | None, rustdesk_server_installer_data: InstallerData
) -> None:
    resolved_pattern = install_request_logic.resolve_installer_pattern(
        installer_data=rustdesk_server_installer_data, operating_system=operating_system, architecture=architecture
    )

    assert resolved_pattern == expected_pattern
    assert Installer(installer_data=rustdesk_server_installer_data).get_exe_name() == "hbbs"


@pytest.mark.parametrize(
    ("architecture", "distribution_id", "expected_pattern"),
    (
        ("amd64", "alpine", None),
        ("amd64", "ubuntu", "rustdesk-{version}-x86_64.deb"),
        ("amd64", "fedora", "rustdesk-{version}-0.x86_64.rpm"),
        ("amd64", "arch", "rustdesk-{version}-0-x86_64.pkg.tar.zst"),
        ("arm64", "alpine", None),
        ("arm64", "ubuntu", "rustdesk-{version}-aarch64.deb"),
        ("arm64", "fedora", "rustdesk-{version}-0.aarch64.rpm"),
        ("arm64", "arch", None),
    ),
)
def test_rustdesk_resolves_exact_linux_package_for_distribution_and_architecture(
    architecture: CPU_ARCHITECTURES,
    distribution_id: LinuxDistributionId,
    expected_pattern: str | None,
    rustdesk_installer_data: InstallerData,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def detect_distribution() -> LinuxDistribution:
        return LinuxDistribution(distribution_id=distribution_id)

    monkeypatch.setattr(install_request_logic, "detect_current_linux_distribution", detect_distribution)

    resolved_pattern = install_request_logic.resolve_installer_pattern(
        installer_data=rustdesk_installer_data, operating_system="linux", architecture=architecture
    )

    assert resolved_pattern == expected_pattern


@pytest.mark.parametrize(
    ("operating_system", "architecture", "expected_pattern"),
    (
        ("windows", "amd64", "rustdesk-{version}-x86_64.msi"),
        ("windows", "arm64", "rustdesk-{version}-aarch64.msi"),
        ("darwin", "amd64", "rustdesk-{version}-x86_64.dmg"),
        ("darwin", "arm64", "rustdesk-{version}-aarch64.dmg"),
    ),
)
def test_rustdesk_resolves_exact_headed_desktop_installer_pattern(
    operating_system: OPERATING_SYSTEMS, architecture: CPU_ARCHITECTURES, expected_pattern: str, rustdesk_installer_data: InstallerData
) -> None:
    resolved_pattern = install_request_logic.resolve_installer_pattern(
        installer_data=rustdesk_installer_data, operating_system=operating_system, architecture=architecture
    )

    assert resolved_pattern == expected_pattern


@pytest.mark.parametrize(
    ("operating_system", "architecture", "distribution_id", "expected_asset_name"),
    (
        ("linux", "amd64", "ubuntu", "rustdesk-1.4.9-x86_64.deb"),
        ("linux", "amd64", "fedora", "rustdesk-1.4.9-0.x86_64.rpm"),
        ("linux", "amd64", "arch", "rustdesk-1.4.9-0-x86_64.pkg.tar.zst"),
        ("linux", "arm64", "ubuntu", "rustdesk-1.4.9-aarch64.deb"),
        ("linux", "arm64", "fedora", "rustdesk-1.4.9-0.aarch64.rpm"),
        ("windows", "amd64", None, "rustdesk-1.4.9-x86_64.msi"),
        ("windows", "arm64", None, "rustdesk-1.4.9-aarch64.msi"),
        ("darwin", "amd64", None, "rustdesk-1.4.9-x86_64.dmg"),
        ("darwin", "arm64", None, "rustdesk-1.4.9-aarch64.dmg"),
    ),
)
def test_rustdesk_resolves_exact_mocked_github_release_asset_offline(
    operating_system: OPERATING_SYSTEMS,
    architecture: CPU_ARCHITECTURES,
    distribution_id: LinuxDistributionId | None,
    expected_asset_name: str,
    rustdesk_installer_data: InstallerData,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    release_version = "1.4.9"
    expected_download_url = f"https://github.com/rustdesk/rustdesk/releases/download/{release_version}/{expected_asset_name}"

    def get_os_name() -> OPERATING_SYSTEMS:
        return operating_system

    def get_architecture() -> CPU_ARCHITECTURES:
        return architecture

    def detect_distribution() -> LinuxDistribution:
        if distribution_id is None:
            raise AssertionError("Linux distribution detection must only run for Linux release resolution.")
        return LinuxDistribution(distribution_id=distribution_id)

    def get_release_info(username: str, repo_name: str, version: str | None) -> ReleaseInfo:
        assert (username, repo_name, version) == ("rustdesk", "rustdesk", release_version)
        asset = AssetInfo(
            name=expected_asset_name,
            size=1,
            download_count=0,
            content_type="application/octet-stream",
            created_at="2026-08-13T00:00:00Z",
            updated_at="2026-08-13T00:00:00Z",
            browser_download_url=expected_download_url,
        )
        return ReleaseInfo(tag_name=release_version, name=release_version, published_at="2026-08-13T00:00:00Z", assets=[asset], assets_count=1)

    monkeypatch.setattr(installer_class, "get_os_name", get_os_name)
    monkeypatch.setattr(installer_class, "get_normalized_arch", get_architecture)
    monkeypatch.setattr(install_request_logic, "detect_current_linux_distribution", detect_distribution)
    monkeypatch.setattr(installer_class, "get_release_info", get_release_info)

    download_url, resolved_version = Installer(installer_data=rustdesk_installer_data).get_github_release(
        repo_url=rustdesk_installer_data["repoURL"], version=release_version
    )

    assert download_url == expected_download_url
    assert resolved_version == release_version


@pytest.mark.parametrize(
    ("app_name", "expected_exe", "expected_by_target"),
    (
        (
            "adb",
            "adb",
            {
                ("linux", "amd64"): "adb.py",
                ("linux", "arm64"): None,
                ("darwin", "amd64"): "adb.py",
                ("darwin", "arm64"): "adb.py",
                ("windows", "amd64"): "adb.py",
                ("windows", "arm64"): None,
            },
        ),
        (
            "android-cmdline-tools",
            "android",
            {
                ("linux", "amd64"): "android_cmdline_tools.py",
                ("linux", "arm64"): None,
                ("darwin", "amd64"): "android_cmdline_tools.py",
                ("darwin", "arm64"): "android_cmdline_tools.py",
                ("windows", "amd64"): "android_cmdline_tools.py",
                ("windows", "arm64"): None,
            },
        ),
        (
            "scrcpy",
            "scrcpy",
            {
                ("linux", "amd64"): "scrcpy.py",
                ("linux", "arm64"): None,
                ("darwin", "amd64"): "scrcpy.py",
                ("darwin", "arm64"): "scrcpy.py",
                ("windows", "amd64"): "scrcpy.py",
                ("windows", "arm64"): "scrcpy.py",
            },
        ),
        (
            "kanata",
            "kanata",
            {
                ("linux", "amd64"): "kanata.py",
                ("linux", "arm64"): "kanata.py",
                ("darwin", "amd64"): "kanata.py",
                ("darwin", "arm64"): "kanata.py",
                ("windows", "amd64"): "kanata.py",
                ("windows", "arm64"): "kanata.py",
            },
        ),
    ),
)
def test_android_device_tool_installers_resolve_to_script_installers(
    app_name: str,
    expected_exe: str,
    expected_by_target: dict[tuple[OPERATING_SYSTEMS, CPU_ARCHITECTURES], str | None],
) -> None:
    matching_installers = [
        installer for installer in installer_runner.get_installers(os="darwin", arch="amd64", which_cats=None) if installer["appName"] == app_name
    ]
    assert len(matching_installers) == 1
    installer_data = matching_installers[0]
    assert Installer(installer_data=installer_data).get_exe_name() == expected_exe
    for (operating_system, architecture), expected_pattern in expected_by_target.items():
        resolved_pattern = install_request_logic.resolve_installer_pattern(
            installer_data=installer_data,
            operating_system=operating_system,
            architecture=architecture,
        )
        assert resolved_pattern == expected_pattern


@pytest.fixture(scope="module")
def tailremote_installer_data() -> InstallerData:
    matching_installers = [
        installer for installer in installer_runner.get_installers(os="linux", arch="amd64", which_cats=None) if installer["appName"] == "tailremote"
    ]
    assert len(matching_installers) == 1
    return matching_installers[0]


@pytest.mark.parametrize(
    ("architecture", "distribution_id", "expected_pattern"),
    (
        ("amd64", "alpine", None),
        ("amd64", "ubuntu", "tailremote-amd64.deb"),
        ("amd64", "fedora", None),
        ("amd64", "arch", "tailremote-x86_64.pkg.tar.zst"),
        ("arm64", "alpine", None),
        ("arm64", "ubuntu", "tailremote-arm64.deb"),
        ("arm64", "fedora", None),
        ("arm64", "arch", None),
    ),
)
def test_tailremote_resolves_linux_package_for_distribution_and_architecture(
    architecture: CPU_ARCHITECTURES,
    distribution_id: LinuxDistributionId,
    expected_pattern: str | None,
    tailremote_installer_data: InstallerData,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def detect_distribution() -> LinuxDistribution:
        return LinuxDistribution(distribution_id=distribution_id)

    monkeypatch.setattr(install_request_logic, "detect_current_linux_distribution", detect_distribution)

    resolved_pattern = install_request_logic.resolve_installer_pattern(
        installer_data=tailremote_installer_data, operating_system="linux", architecture=architecture
    )

    assert resolved_pattern == expected_pattern
    assert Installer(installer_data=tailremote_installer_data).get_exe_name() == "tailremote"
