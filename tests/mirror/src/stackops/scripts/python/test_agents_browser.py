from pathlib import Path

import pytest
from typer.testing import CliRunner

from stackops.scripts.python import agents_browser
from stackops.scripts.python.helpers.helpers_agents import (
    agents_browser_close,
    agents_browser_declutter,
    agents_browser_launch,
    agents_browser_profile_listing,
    agents_browser_profiles,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_close import (
    BrowserLaunchCloseResult,
    ClosedBrowserLaunch,
    NamedProfileBrowserLaunches,
    SavedProfileBrowserLaunches,
    SingleBrowserLaunch,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import REMOTE_DEBUGGING_LAN, BrowserRuntime, ProfileBrowserName
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import (
    BrowserProfileDeclutterResult,
    DeclutteredTarget,
    DeclutterProfileDoneEvent,
    DeclutterProgressCallback,
    RemainingFolderSummary,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch_models import BrowserLaunchResult, NewBrowserLaunchResult
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profiles import BrowserProfileReplicationResult
from stackops.utils.network.address import InterfaceIPv4Address
from stackops.utils.network import address
from stackops.utils.schemas.config.browser_types import BrowserName


type LaunchCall = tuple[BrowserName, int, str | None, bool, bool, BrowserRuntime]


def test_launch_browser_lan_selects_address_before_launch_and_renders_it(monkeypatch: pytest.MonkeyPatch) -> None:
    selector_preferences: list[bool] = []
    launch_calls: list[LaunchCall] = []
    selected_address = InterfaceIPv4Address(interface="Ethernet", ipv4_address="10.0.26.200", mac_address="00:11:22:33:44:55")

    def select_address(prefer_vpn: bool) -> InterfaceIPv4Address:
        selector_preferences.append(prefer_vpn)
        return selected_address

    def launch(*, browser: BrowserName, port: int, profile_name: str | None, temporary: bool, lan: bool, runtime: BrowserRuntime) -> BrowserLaunchResult:
        launch_calls.append((browser, port, profile_name, temporary, lan, runtime))
        return NewBrowserLaunchResult(
            browser=browser,
            browser_path=Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
            command=("chrome.exe",),
            endpoint_label="Chrome DevTools Protocol",
            endpoint_short_label="CDP",
            process_label="Chrome",
            host=REMOTE_DEBUGGING_LAN,
            port=port,
            browser_port=57632,
            profile_path=Path("C:/Users/eng_a/data/browsers-profiles/chrome/p1"),
            process_id=30852,
            relay_process_id=17176,
            windows=None,
        )

    monkeypatch.setattr(address, "select_lan_interface_ipv4", select_address)
    monkeypatch.setattr(agents_browser_launch, "launch_browser", launch)

    result = CliRunner().invoke(
        agents_browser.get_app(), ["launch", "--port", "9000", "--runtime", "detached", "--lan", "--profile", "p1", "-t"], terminal_width=140
    )

    assert result.exit_code == 0, result.output
    assert selector_preferences == [False]
    assert launch_calls == [("chrome", 9000, "p1", True, True, "detached")]
    assert "Chrome launched" in result.output
    assert "http://10.0.26.200:9000" in result.output
    assert "Ethernet" in result.output
    assert "LAN exposure" in result.output


def test_launch_browser_lan_exits_before_launch_when_address_selection_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    selector_preferences: list[bool] = []
    launch_calls: list[LaunchCall] = []

    def select_address(prefer_vpn: bool) -> None:
        selector_preferences.append(prefer_vpn)

    def launch(*, browser: BrowserName, port: int, profile_name: str | None, temporary: bool, lan: bool, runtime: BrowserRuntime) -> BrowserLaunchResult:
        launch_calls.append((browser, port, profile_name, temporary, lan, runtime))
        raise AssertionError("Browser launch must not run without a selected LAN address")

    monkeypatch.setattr(address, "select_lan_interface_ipv4", select_address)
    monkeypatch.setattr(agents_browser_launch, "launch_browser", launch)

    result = CliRunner().invoke(agents_browser.get_app(), ["launch", "--lan"])

    assert result.exit_code == 1, result.output
    assert selector_preferences == [False]
    assert launch_calls == []
    assert "Could not determine a local LAN IPv4 address" in result.output


def test_batch_launch_launches_every_saved_profile_on_assigned_ports(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    profiles_root = tmp_path.joinpath("browsers-profiles")
    chrome_root = profiles_root.joinpath("chrome")
    for profile_name in ("p2", "base", "p1"):
        chrome_root.joinpath(profile_name).mkdir(parents=True)
    chrome_root.joinpath("README.txt").write_text("not a profile", encoding="utf-8")
    launch_calls: list[LaunchCall] = []

    def launch(*, browser: BrowserName, port: int, profile_name: str | None, temporary: bool, lan: bool, runtime: BrowserRuntime) -> BrowserLaunchResult:
        launch_calls.append((browser, port, profile_name, temporary, lan, runtime))
        assert profile_name is not None
        return NewBrowserLaunchResult(
            browser=browser,
            browser_path=Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
            command=("chrome.exe",),
            endpoint_label="Chrome DevTools Protocol",
            endpoint_short_label="CDP",
            process_label="Chrome",
            host="127.0.0.1",
            port=port,
            browser_port=port,
            profile_path=chrome_root.joinpath(profile_name),
            process_id=1000 + port,
            relay_process_id=None,
            windows=None,
        )

    monkeypatch.setattr(agents_browser_profile_listing, "BROWSER_PROFILES_ROOT", profiles_root)
    monkeypatch.setattr(agents_browser_launch, "launch_browser", launch)

    result = CliRunner().invoke(
        agents_browser.get_app(), ["batch-launch", "--browser", "chrome", "--port-start", "61000", "--runtime", "detached"], terminal_width=180
    )

    assert result.exit_code == 0, result.output
    assert launch_calls == [
        ("chrome", 61001, "p1", False, False, "detached"),
        ("chrome", 61002, "p2", False, False, "detached"),
        ("chrome", 61003, "base", False, False, "detached"),
    ]
    assert "Chrome profiles ready · 3 endpoint(s)" in result.output
    assert "p1" in result.output
    assert "p2" in result.output
    assert "base" in result.output
    assert "127.0.0.1" in result.output
    assert "61001" in result.output
    assert "61003" in result.output


def test_batch_commands_are_listed_with_uppercase_aliases() -> None:
    runner = CliRunner()

    help_result = runner.invoke(agents_browser.get_app(), ["--help"], terminal_width=140)
    launch_alias_help_result = runner.invoke(agents_browser.get_app(), ["L", "--help"], terminal_width=140)
    single_launch_help_result = runner.invoke(agents_browser.get_app(), ["l", "--help"], terminal_width=140)
    close_help_result = runner.invoke(agents_browser.get_app(), ["c", "--help"], terminal_width=140)
    close_alias_help_result = runner.invoke(agents_browser.get_app(), ["C", "--help"], terminal_width=140)
    old_command_result = runner.invoke(agents_browser.get_app(), ["launch-browser", "--help"], terminal_width=140)

    assert help_result.exit_code == 0, help_result.output
    assert "batch-launch" in help_result.output
    assert "launch-browser" not in help_result.output
    assert "<L> Launch every saved profile for one browser" in help_result.output
    assert "close" in help_result.output
    assert "<c> Close tracked endpoints by port or profile names" in help_result.output
    assert "batch-close" in help_result.output
    assert "<C> Close tracked saved-profile browser launches" in help_result.output
    assert launch_alias_help_result.exit_code == 0, launch_alias_help_result.output
    assert single_launch_help_result.exit_code == 0, single_launch_help_result.output
    assert "--tmp" in single_launch_help_result.output
    assert "-t" in single_launch_help_result.output
    assert "--port-start" in launch_alias_help_result.output
    assert "60000" in launch_alias_help_result.output
    assert "--max-profiles" in launch_alias_help_result.output
    assert close_help_result.exit_code == 0, close_help_result.output
    assert "--port" in close_help_result.output
    assert "9331" in close_help_result.output
    assert "--browser" in close_help_result.output
    assert close_alias_help_result.exit_code == 0, close_alias_help_result.output
    assert "--browser" in close_alias_help_result.output
    assert old_command_result.exit_code == 2, old_command_result.output


def test_batch_launch_caps_requested_count_to_available_profiles(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    profiles_root = tmp_path.joinpath("browsers-profiles")
    firefox_root = profiles_root.joinpath("firefox")
    firefox_root.joinpath("p1").mkdir(parents=True)
    firefox_root.joinpath("p2").mkdir()
    launch_calls: list[LaunchCall] = []

    def launch(*, browser: BrowserName, port: int, profile_name: str | None, temporary: bool, lan: bool, runtime: BrowserRuntime) -> BrowserLaunchResult:
        launch_calls.append((browser, port, profile_name, temporary, lan, runtime))
        assert profile_name is not None
        return NewBrowserLaunchResult(
            browser=browser,
            browser_path=Path("C:/Program Files/Mozilla Firefox/firefox.exe"),
            command=("firefox.exe",),
            endpoint_label="WebDriver BiDi",
            endpoint_short_label="BiDi",
            process_label="Firefox",
            host="127.0.0.1",
            port=port,
            browser_port=port,
            profile_path=firefox_root.joinpath(profile_name),
            process_id=port,
            relay_process_id=None,
            windows=None,
        )

    monkeypatch.setattr(agents_browser_profile_listing, "BROWSER_PROFILES_ROOT", profiles_root)
    monkeypatch.setattr(agents_browser_launch, "launch_browser", launch)

    limited_result = CliRunner().invoke(agents_browser.get_app(), ["L", "--browser", "firefox", "-n", "1", "--runtime", "detached"])

    assert limited_result.exit_code == 0, limited_result.output
    assert launch_calls == [("firefox", 60001, "p1", False, False, "detached")]
    assert "Firefox profiles ready · 1 endpoint(s)" in limited_result.output

    launch_calls.clear()
    available_result = CliRunner().invoke(agents_browser.get_app(), ["L", "--browser", "firefox", "-n", "5", "--runtime", "detached"])

    assert available_result.exit_code == 0, available_result.output
    assert launch_calls == [("firefox", 60001, "p1", False, False, "detached"), ("firefox", 60002, "p2", False, False, "detached")]
    assert "Firefox profiles ready · 2 endpoint(s)" in available_result.output


def test_launch_browser_tmp_requires_a_named_profile() -> None:
    result = CliRunner().invoke(agents_browser.get_app(), ["launch", "--tmp"])

    assert result.exit_code == 2, result.output
    assert "--tmp requires --profile" in result.output


def test_close_closes_the_tracked_launch_for_browser_and_port(monkeypatch: pytest.MonkeyPatch) -> None:
    close_calls: list[tuple[BrowserName, int]] = []

    def close(*, browser: BrowserName, port: int) -> BrowserLaunchCloseResult:
        close_calls.append((browser, port))
        return BrowserLaunchCloseResult(
                scope=SingleBrowserLaunch(browser=browser, port=port), closed=(ClosedBrowserLaunch(launch_id=f"{browser}-p1", runtime="tmux"),)
        )

    monkeypatch.setattr(agents_browser_close, "close_browser_launch", close)

    result = CliRunner().invoke(agents_browser.get_app(), ["close", "--browser", "chrome", "--port", "9331"])

    assert result.exit_code == 0, result.output
    assert close_calls == [("chrome", 9331)]
    assert "Closed chrome launch on port 9331 (1 tmux)." in result.output


def test_close_defaults_to_chrome_on_the_default_port_and_is_idempotent(monkeypatch: pytest.MonkeyPatch) -> None:
    close_calls: list[tuple[BrowserName, int]] = []

    def close(*, browser: BrowserName, port: int) -> BrowserLaunchCloseResult:
        close_calls.append((browser, port))
        return BrowserLaunchCloseResult(scope=SingleBrowserLaunch(browser=browser, port=port), closed=())

    monkeypatch.setattr(agents_browser_close, "close_browser_launch", close)

    result = CliRunner().invoke(agents_browser.get_app(), ["close"])

    assert result.exit_code == 0, result.output
    assert close_calls == [("chrome", 9331)]
    assert "No active chrome launch found on port 9331." in result.output


def test_close_reports_runtime_errors_on_stderr_and_exits_nonzero(monkeypatch: pytest.MonkeyPatch) -> None:
    def close(*, browser: BrowserName, port: int) -> BrowserLaunchCloseResult:
        raise RuntimeError("Could not close the chrome launch on port 9331:\n- detached launch close failure")

    monkeypatch.setattr(agents_browser_close, "close_browser_launch", close)

    result = CliRunner().invoke(agents_browser.get_app(), ["close", "--port", "9331"])

    assert result.exit_code == 1, result.output
    assert "Could not close the chrome launch on port 9331" in result.output


def test_close_accepts_comma_separated_profiles_and_closes_them(monkeypatch: pytest.MonkeyPatch) -> None:
    close_calls: list[tuple[BrowserName, tuple[str, ...]]] = []

    def close_named(*, browser: BrowserName, profile_names: tuple[str, ...]) -> BrowserLaunchCloseResult:
        close_calls.append((browser, profile_names))
        return BrowserLaunchCloseResult(
            scope=NamedProfileBrowserLaunches(browser=browser, profile_names=profile_names),
            closed=(
                ClosedBrowserLaunch(launch_id="chrome-p1", runtime="tmux"),
                ClosedBrowserLaunch(launch_id="chrome-p2", runtime="tuios"),
                ClosedBrowserLaunch(launch_id="chrome-p2-detached", runtime="detached"),
            ),
        )

    monkeypatch.setattr(agents_browser_close, "close_named_browser_profile_launches", close_named)

    result = CliRunner().invoke(agents_browser.get_app(), ["close", "--browser", "chrome", "--profile", "p1,p2"])

    assert result.exit_code == 0, result.output
    assert close_calls == [("chrome", ("p1", "p2"))]
    assert "Closed 3 chrome saved-profile launch(es) for p1, p2 (1 detached, 1 tmux, 1 tuios)." in result.output


def test_close_is_idempotent_for_profiles_with_no_active_launches(monkeypatch: pytest.MonkeyPatch) -> None:
    def close_named(*, browser: BrowserName, profile_names: tuple[str, ...]) -> BrowserLaunchCloseResult:
        return BrowserLaunchCloseResult(
            scope=NamedProfileBrowserLaunches(browser=browser, profile_names=profile_names), closed=()
        )

    monkeypatch.setattr(agents_browser_close, "close_named_browser_profile_launches", close_named)

    result = CliRunner().invoke(agents_browser.get_app(), ["c", "-r", "base"])

    assert result.exit_code == 0, result.output
    assert "No active chrome saved-profile launches found for: base." in result.output


@pytest.mark.parametrize("arguments", [["close", "--profile", "p1", "--port", "9331"], ["close", "--profile", "p1", "--browser", "safari"]])
def test_close_rejects_profile_combined_with_port_or_safari(arguments: list[str]) -> None:
    result = CliRunner().invoke(agents_browser.get_app(), arguments)

    assert result.exit_code == 2, result.output
    assert ("Choose either --port or --profile, not both" in result.output) or ("Safari does not support saved profiles" in result.output)


@pytest.mark.parametrize("profile_value", ["", "p1,,p2", "p1,p1"])
def test_close_rejects_malformed_profile_lists(profile_value: str) -> None:
    result = CliRunner().invoke(agents_browser.get_app(), ["close", "--profile", profile_value])

    assert result.exit_code == 2, result.output
    assert "--profile entries" in result.output


def test_batch_close_closes_selected_browser_launches_across_modes(monkeypatch: pytest.MonkeyPatch) -> None:
    close_calls: list[ProfileBrowserName] = []

    def close(*, browser: ProfileBrowserName) -> BrowserLaunchCloseResult:
        close_calls.append(browser)
        return BrowserLaunchCloseResult(
            scope=SavedProfileBrowserLaunches(browser=browser),
            closed=(
                ClosedBrowserLaunch(launch_id="brave-profile-p1", runtime="tmux"),
                ClosedBrowserLaunch(launch_id="brave-profile-p2", runtime="tmux"),
                ClosedBrowserLaunch(launch_id="brave-profile-p3", runtime="detached"),
            ),
        )

    monkeypatch.setattr(agents_browser_close, "close_all_browser_profile_launches", close)

    result = CliRunner().invoke(agents_browser.get_app(), ["batch-close", "--browser", "brave"])

    assert result.exit_code == 0, result.output
    assert close_calls == ["brave"]
    assert "Closed 3 Brave saved-profile launch(es) (1 detached, 2 tmux)." in result.output


def test_batch_close_is_idempotent_when_no_launches_are_active(monkeypatch: pytest.MonkeyPatch) -> None:
    def close(*, browser: ProfileBrowserName) -> BrowserLaunchCloseResult:
        return BrowserLaunchCloseResult(scope=SavedProfileBrowserLaunches(browser=browser), closed=())

    monkeypatch.setattr(agents_browser_close, "close_all_browser_profile_launches", close)

    result = CliRunner().invoke(agents_browser.get_app(), ["batch-close"])

    assert result.exit_code == 0, result.output
    assert "No active Chrome saved-profile launches found." in result.output


def test_declutter_defaults_to_chrome_and_reports_recovered_size_and_deep_hint(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[BrowserName, tuple[str, ...], bool, bool]] = []

    def declutter_profiles(
        *,
        browser: BrowserName,
        profile_names: tuple[str, ...],
        dry_run: bool,
        deep: bool,
        on_progress: DeclutterProgressCallback | None,
    ) -> tuple[BrowserProfileDeclutterResult, ...]:
        calls.append((browser, profile_names, dry_run, deep))
        declutter_result = BrowserProfileDeclutterResult(
            browser=browser,
            profile_path=Path("C:/Users/eng_a/data/browsers-profiles/chrome/base"),
            dry_run=dry_run,
            deep=deep,
            removed_targets=(
                DeclutteredTarget(
                    path=Path("OptGuideOnDeviceModel"),
                    relative_label="OptGuideOnDeviceModel",
                    size_bytes=3 * 1024 * 1024,
                    file_count=5,
                    kind="cache",
                ),
                DeclutteredTarget(
                    path=Path("Default/Cache"),
                    relative_label="Default/Cache",
                    size_bytes=1 * 1024 * 1024,
                    file_count=120,
                    kind="cache",
                ),
            ),
            removed_paths=(Path("OptGuideOnDeviceModel"), Path("Default/Cache")),
            skipped_active_temporary_paths=(),
            deep_reclaimable_bytes=2 * 1024 * 1024,
            largest_remaining=(RemainingFolderSummary(relative_label="Default/IndexedDB", size_bytes=1 * 1024 * 1024),),
            size_before_bytes=5 * 1024 * 1024,
            size_after_bytes=1 * 1024 * 1024,
            recovered_bytes=4 * 1024 * 1024,
            removed_file_count=125,
        )
        if on_progress is not None:
            on_progress(DeclutterProfileDoneEvent(profile_index=1, profile_count=1, result=declutter_result))
        return (declutter_result,)

    monkeypatch.setattr(agents_browser_declutter, "declutter_browser_profiles", declutter_profiles)

    result = CliRunner().invoke(agents_browser.get_app(), ["declutter", "--profile", "base"], env={"COLUMNS": "160"})

    assert result.exit_code == 0, result.output
    assert calls == [("chrome", ("base",), False, False)]
    assert "Decluttered chrome" in result.output
    assert "4.0 MiB" in result.output
    assert "1.0 MiB" in result.output
    assert "Profiles decluttered: 1" in result.output
    assert "OptGuideOnDeviceModel" in result.output
    assert "pass --deep to remove it too" in result.output


def test_declutter_all_supports_deep_and_dry_run_and_reports_totals(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[ProfileBrowserName, bool, bool]] = []

    def declutter_all(
        *,
        browser: ProfileBrowserName,
        dry_run: bool,
        deep: bool,
        on_progress: DeclutterProgressCallback | None,
    ) -> tuple[BrowserProfileDeclutterResult, ...]:
        calls.append((browser, dry_run, deep))
        first = BrowserProfileDeclutterResult(
            browser=browser,
            profile_path=Path("C:/Users/eng_a/data/browsers-profiles/brave/base"),
            dry_run=dry_run,
            deep=deep,
            removed_targets=(
                DeclutteredTarget(path=Path("ShaderCache"), relative_label="ShaderCache", size_bytes=1 * 1024 * 1024, file_count=10, kind="cache"),
            ),
            removed_paths=(Path("ShaderCache"),),
            skipped_active_temporary_paths=(Path("C:/Users/eng_a/data/browsers-profiles/brave/base/.tmp/live"),),
            deep_reclaimable_bytes=0,
            largest_remaining=(),
            size_before_bytes=3 * 1024 * 1024,
            size_after_bytes=2 * 1024 * 1024,
            recovered_bytes=1 * 1024 * 1024,
            removed_file_count=10,
        )
        second = BrowserProfileDeclutterResult(
            browser=browser,
            profile_path=Path("C:/Users/eng_a/data/browsers-profiles/brave/p1"),
            dry_run=dry_run,
            deep=deep,
            removed_targets=(),
            removed_paths=(),
            skipped_active_temporary_paths=(),
            deep_reclaimable_bytes=0,
            largest_remaining=(),
            size_before_bytes=2 * 1024 * 1024,
            size_after_bytes=2 * 1024 * 1024,
            recovered_bytes=0,
            removed_file_count=0,
        )
        if on_progress is not None:
            on_progress(DeclutterProfileDoneEvent(profile_index=1, profile_count=2, result=first))
            on_progress(DeclutterProfileDoneEvent(profile_index=2, profile_count=2, result=second))
        return (first, second)

    monkeypatch.setattr(agents_browser_declutter, "declutter_all_browser_profiles", declutter_all)

    result = CliRunner().invoke(
        agents_browser.get_app(), ["declutter", "--all", "--browser", "brave", "--deep", "--dry-run"], env={"COLUMNS": "160"}
    )

    assert result.exit_code == 0, result.output
    assert calls == [("brave", True, True)]
    assert "Dry run" in result.output
    assert "Profiles scanned: 2" in result.output
    assert "Total reclaimable: 1.0 MiB" in result.output
    assert "Skipped 1 active .tmp" in result.output
    assert "Dry run: nothing was deleted." in result.output


def test_declutter_accepts_comma_separated_profiles(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, ...]] = []

    def declutter_profiles(
        *,
        browser: BrowserName,
        profile_names: tuple[str, ...],
        dry_run: bool,
        deep: bool,
        on_progress: DeclutterProgressCallback | None,
    ) -> tuple[BrowserProfileDeclutterResult, ...]:
        del on_progress
        calls.append(profile_names)
        return tuple(
            BrowserProfileDeclutterResult(
                browser=browser,
                profile_path=Path(f"""C:/Users/eng_a/data/browsers-profiles/chrome/{name}"""),
                dry_run=dry_run,
                deep=deep,
                removed_targets=(),
                removed_paths=(),
                skipped_active_temporary_paths=(),
                deep_reclaimable_bytes=0,
                largest_remaining=(),
                size_before_bytes=0,
                size_after_bytes=0,
                recovered_bytes=0,
                removed_file_count=0,
            )
            for name in profile_names
        )

    monkeypatch.setattr(agents_browser_declutter, "declutter_browser_profiles", declutter_profiles)

    result = CliRunner().invoke(agents_browser.get_app(), ["d", "-r", "base, p1"])

    assert result.exit_code == 0, result.output
    assert calls == [("base", "p1")]


@pytest.mark.parametrize("arguments", [["declutter"], ["declutter", "--all", "--profile", "base"], ["declutter", "--profile", "p1,,p2"]])
def test_declutter_requires_exactly_one_of_profile_or_all(arguments: list[str]) -> None:
    result = CliRunner().invoke(agents_browser.get_app(), arguments)

    assert result.exit_code != 0


def test_replicate_defaults_to_chrome_base_and_expands_count_into_target_names(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[BrowserName, str, tuple[str, ...], bool]] = []

    def replicate(*, browser: BrowserName, profile_name: str, target_names: tuple[str, ...], overwrite: bool) -> BrowserProfileReplicationResult:
        calls.append((browser, profile_name, target_names, overwrite))
        return BrowserProfileReplicationResult(
            browser=browser,
            source_path=Path("C:/Users/eng_a/data/browsers-profiles/chrome/base"),
            destination_paths=(Path("p1"), Path("p2"), Path("p3")),
            source_size_bytes=2 * 1024 * 1024,
        )

    monkeypatch.setattr(agents_browser_profiles, "replicate_browser_profile", replicate)

    result = CliRunner().invoke(agents_browser.get_app(), ["replicate", "--count", "3"])

    assert result.exit_code == 0, result.output
    assert calls == [("chrome", "base", ("p1", "p2", "p3"), False)]
    assert result.output.count("Created:") == 3
    assert "Source size: 2.0 MiB" in result.output


def test_replicate_overwrite_forwards_the_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[BrowserName, str, tuple[str, ...], bool]] = []

    def replicate(*, browser: BrowserName, profile_name: str, target_names: tuple[str, ...], overwrite: bool) -> BrowserProfileReplicationResult:
        calls.append((browser, profile_name, target_names, overwrite))
        return BrowserProfileReplicationResult(
            browser=browser,
            source_path=Path("C:/Users/eng_a/data/browsers-profiles/chrome/base"),
            destination_paths=(Path("p1"),),
            source_size_bytes=2 * 1024 * 1024,
        )

    monkeypatch.setattr(agents_browser_profiles, "replicate_browser_profile", replicate)

    result = CliRunner().invoke(agents_browser.get_app(), ["replicate", "--count", "5", "--browser", "brave", "--profile", "alex-copy", "--overwrite"])

    assert result.exit_code == 0, result.output
    assert calls == [("brave", "alex-copy", ("p1", "p2", "p3", "p4", "p5"), True)]


def test_replicate_target_forwards_named_destinations(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[BrowserName, str, tuple[str, ...], bool]] = []

    def replicate(*, browser: BrowserName, profile_name: str, target_names: tuple[str, ...], overwrite: bool) -> BrowserProfileReplicationResult:
        calls.append((browser, profile_name, target_names, overwrite))
        return BrowserProfileReplicationResult(
            browser=browser,
            source_path=Path("C:/Users/eng_a/data/browsers-profiles/chrome/base"),
            destination_paths=(Path("work"), Path("personal")),
            source_size_bytes=2 * 1024 * 1024,
        )

    monkeypatch.setattr(agents_browser_profiles, "replicate_browser_profile", replicate)

    result = CliRunner().invoke(agents_browser.get_app(), ["replicate", "--target", "work, personal"])

    assert result.exit_code == 0, result.output
    assert calls == [("chrome", "base", ("work", "personal"), False)]
    assert result.output.count("Created:") == 2
