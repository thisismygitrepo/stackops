from collections.abc import Sequence
from contextlib import nullcontext
from pathlib import Path

import pytest

from stackops.scripts.python.helpers.helpers_agents import (
    agents_browser_declutter as declutter,
    agents_browser_profile_listing,
    agents_browser_resolution,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import (
    DeclutterDeleteProgressEvent,
    DeclutterDeleteStartEvent,
    DeclutterLockWaitEvent,
    DeclutterMeasureProgressEvent,
    DeclutterProcessCheckEvent,
    DeclutterProfileDoneEvent,
    DeclutterProfileStartEvent,
    DeclutterProgressEvent,
    DeclutterScanProgressEvent,
)
from stackops.utils.schemas.config.browser_types import BrowserName


@pytest.fixture
def profiles_root(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    root = tmp_path.joinpath("browsers-profiles")
    root.mkdir()

    def no_browser_processes(*, browser: BrowserName, profile_paths: Sequence[Path]) -> dict[Path, tuple[int, ...]]:
        del browser
        return {profile_path: () for profile_path in profile_paths}

    monkeypatch.setattr(agents_browser_resolution, "BROWSER_PROFILES_ROOT", root)
    monkeypatch.setattr(agents_browser_profile_listing, "BROWSER_PROFILES_ROOT", root)
    monkeypatch.setattr(declutter, "find_browser_profile_process_ids_by_path", no_browser_processes)
    monkeypatch.setattr(declutter, "browser_launch_lock", nullcontext)
    return root


def _create_profile(*, profiles_root: Path, browser: BrowserName, name: str = "base") -> Path:
    profile_path = profiles_root.joinpath(browser, name)
    profile_path.mkdir(parents=True)
    return profile_path


def _write_sized_file(path: Path, size: int) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x" * size)
    return path


@pytest.mark.parametrize("browser", ["chrome", "brave", "edge"])
def test_declutter_chromium_removes_expanded_caches_and_closed_tmp_while_keeping_user_data(
    browser: BrowserName, profiles_root: Path
) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser=browser)
    removed_files = {
        _write_sized_file(profile_path.joinpath("OptGuideOnDeviceModel", "model.bin"), 101),
        _write_sized_file(profile_path.joinpath("WasmTtsEngine", "tts.wasm"), 41),
        _write_sized_file(profile_path.joinpath("Crashpad", "reports", "dump.dmp"), 43),
        _write_sized_file(profile_path.joinpath("BrowserMetrics", "metrics.pma"), 47),
        _write_sized_file(profile_path.joinpath("Snapshots", "130.0", "backup.bin"), 53),
        _write_sized_file(profile_path.joinpath("ShaderCache", "cache.bin"), 11),
        _write_sized_file(profile_path.joinpath("Default", "Cache", "http.bin"), 23),
        _write_sized_file(profile_path.joinpath("Default", "Service Worker", "ScriptCache", "sw.js"), 29),
        _write_sized_file(profile_path.joinpath("Default", "Shared Dictionary", "cache", "dict.bin"), 31),
        _write_sized_file(profile_path.joinpath("Default", "Storage", "ext", "abc", "def", "GPUCache", "gpu.bin"), 59),
        _write_sized_file(profile_path.joinpath("Profile 1", "Code Cache", "code.bin"), 37),
        _write_sized_file(profile_path.joinpath(".tmp", "old-alias", "profile.bin"), 103),
    }
    persistent_files = {
        _write_sized_file(profile_path.joinpath("Local State"), 5),
        _write_sized_file(profile_path.joinpath("Default", "Cookies"), 7),
        _write_sized_file(profile_path.joinpath("Default", "History"), 13),
        _write_sized_file(profile_path.joinpath("Default", "Preferences"), 17),
        _write_sized_file(profile_path.joinpath("Default", "Service Worker", "Database", "CURRENT"), 61),
        _write_sized_file(profile_path.joinpath("Default", "Service Worker", "CacheStorage", "data.bin"), 19),
    }

    result = declutter.declutter_browser_profile(
        browser=browser, profile_name="base", dry_run=False, deep=False, on_progress=None
    )

    removed_bytes = 101 + 41 + 43 + 47 + 53 + 11 + 23 + 29 + 31 + 59 + 37 + 103
    persistent_bytes = 5 + 7 + 13 + 17 + 61 + 19
    assert result.profile_path == profile_path
    assert result.size_before_bytes == removed_bytes + persistent_bytes
    assert result.size_after_bytes == persistent_bytes
    assert result.recovered_bytes == removed_bytes
    assert result.removed_file_count == len(removed_files)
    assert result.deep_reclaimable_bytes == 19
    assert {path.relative_to(profile_path).as_posix() for path in result.removed_paths} == {
        "OptGuideOnDeviceModel",
        "WasmTtsEngine",
        "Crashpad",
        "BrowserMetrics",
        "Snapshots",
        "ShaderCache",
        "Default/Cache",
        "Default/Service Worker/ScriptCache",
        "Default/Shared Dictionary",
        "Default/Storage/ext/abc/def/GPUCache",
        "Profile 1/Code Cache",
        ".tmp/old-alias",
    }
    assert all(not path.exists() for path in removed_files)
    assert not profile_path.joinpath(".tmp").exists()
    assert all(path.is_file() for path in persistent_files)


def test_declutter_preserves_running_tmp_copy_while_removing_closed_tmp_copy(
    monkeypatch: pytest.MonkeyPatch, profiles_root: Path
) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    closed_tmp = _write_sized_file(profile_path.joinpath(".tmp", "closed-alias", "profile.bin"), 50)
    active_tmp_dir = profile_path.joinpath(".tmp", "active-alias")
    active_tmp_file = _write_sized_file(active_tmp_dir.joinpath("profile.bin"), 80)
    _write_sized_file(profile_path.joinpath("Local State"), 12)

    def running_tmp_only(*, browser: BrowserName, profile_paths: Sequence[Path]) -> dict[Path, tuple[int, ...]]:
        assert browser == "chrome"
        return {path: ((999,) if path == active_tmp_dir else ()) for path in profile_paths}

    monkeypatch.setattr(declutter, "find_browser_profile_process_ids_by_path", running_tmp_only)

    result = declutter.declutter_browser_profile(
        browser="chrome", profile_name="base", dry_run=False, deep=False, on_progress=None
    )

    assert not closed_tmp.exists()
    assert active_tmp_file.is_file()
    assert result.skipped_active_temporary_paths == (active_tmp_dir,)
    assert result.recovered_bytes == 50
    assert result.size_after_bytes == 12


def test_declutter_deep_removes_chromium_site_cache_storage_and_webstorage_caches(profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    cache_storage_file = _write_sized_file(profile_path.joinpath("Default", "Service Worker", "CacheStorage", "pwa.bin"), 200)
    webstorage_cache_file = _write_sized_file(profile_path.joinpath("Default", "WebStorage", "1", "CacheStorage", "bucket.bin"), 150)
    ext_cache_storage = _write_sized_file(
        profile_path.joinpath("Default", "Storage", "ext", "ext1", "def", "Service Worker", "CacheStorage", "ext.bin"), 75
    )
    kept_files = {
        _write_sized_file(profile_path.joinpath("Default", "Cookies"), 10),
        _write_sized_file(profile_path.joinpath("Default", "Service Worker", "Database", "CURRENT"), 20),
        _write_sized_file(profile_path.joinpath("Default", "WebStorage", "QuotaManager"), 30),
        _write_sized_file(profile_path.joinpath("Default", "IndexedDB", "site.db"), 40),
    }

    result = declutter.declutter_browser_profile(
        browser="chrome", profile_name="base", dry_run=False, deep=True, on_progress=None
    )

    assert result.deep is True
    assert result.deep_reclaimable_bytes == 0
    assert result.recovered_bytes == 200 + 150 + 75
    assert result.size_after_bytes == 10 + 20 + 30 + 40
    assert not cache_storage_file.exists()
    assert not webstorage_cache_file.exists()
    assert not ext_cache_storage.exists()
    assert all(path.is_file() for path in kept_files)


def test_declutter_firefox_removes_expanded_caches_and_supports_deep_origin_caches(profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="firefox")
    removed_files = {
        _write_sized_file(profile_path.joinpath("cache2", "entries", "cache.bin"), 13),
        _write_sized_file(profile_path.joinpath("shader-cache", "shader.bin"), 17),
        _write_sized_file(profile_path.joinpath("startupCache", "startup.bin"), 19),
        _write_sized_file(profile_path.joinpath("minidumps", "crash.dmp"), 21),
        _write_sized_file(profile_path.joinpath("thumbnails", "thumb.png"), 25),
        _write_sized_file(profile_path.joinpath("storage", "temporary", "temp.bin"), 31),
        _write_sized_file(profile_path.joinpath("storage", "to-be-removed", "dead.bin"), 33),
        _write_sized_file(profile_path.joinpath("safebrowsing", "list.sbstore"), 35),
    }
    origin_cache_file = _write_sized_file(profile_path.joinpath("storage", "default", "https+++example.com", "cache", "c.bin"), 90)
    persistent_files = {
        _write_sized_file(profile_path.joinpath("cookies.sqlite"), 23),
        _write_sized_file(profile_path.joinpath("storage", "default", "https+++example.com", "idb", "data.bin"), 29),
    }

    standard_result = declutter.declutter_browser_profile(
        browser="firefox", profile_name="base", dry_run=False, deep=False, on_progress=None
    )

    assert standard_result.recovered_bytes == 13 + 17 + 19 + 21 + 25 + 31 + 33 + 35
    assert standard_result.deep_reclaimable_bytes == 90
    assert all(not path.exists() for path in removed_files)
    assert origin_cache_file.is_file()
    assert all(path.is_file() for path in persistent_files)

    deep_result = declutter.declutter_browser_profile(
        browser="firefox", profile_name="base", dry_run=False, deep=True, on_progress=None
    )

    assert deep_result.recovered_bytes == 90
    assert deep_result.size_after_bytes == 23 + 29
    assert not origin_cache_file.exists()
    assert all(path.is_file() for path in persistent_files)


def test_declutter_dry_run_reports_exact_sizes_without_deleting_anything(profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    cache_file = _write_sized_file(profile_path.joinpath("Default", "Cache", "a.bin"), 120)
    deep_file = _write_sized_file(profile_path.joinpath("Default", "Service Worker", "CacheStorage", "b.bin"), 60)
    kept_file = _write_sized_file(profile_path.joinpath("Default", "Cookies"), 20)

    result = declutter.declutter_browser_profile(
        browser="chrome", profile_name="base", dry_run=True, deep=False, on_progress=None
    )

    assert result.dry_run is True
    assert result.recovered_bytes == 120
    assert result.size_after_bytes == 80
    assert result.size_before_bytes == 200
    assert result.deep_reclaimable_bytes == 60
    assert cache_file.is_file()
    assert deep_file.is_file()
    assert kept_file.is_file()


def test_declutter_emits_structured_progress_events(profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(profile_path.joinpath("Default", "Cache", "entry.bin"), 64)
    _write_sized_file(profile_path.joinpath("Local State"), 16)
    events: list[DeclutterProgressEvent] = []

    declutter.declutter_browser_profile(
        browser="chrome", profile_name="base", dry_run=False, deep=False, on_progress=events.append
    )

    event_types = [type(event) for event in events]
    assert DeclutterLockWaitEvent in event_types
    assert DeclutterProcessCheckEvent in event_types
    assert DeclutterProfileStartEvent in event_types
    assert DeclutterScanProgressEvent in event_types
    assert DeclutterDeleteStartEvent in event_types
    assert DeclutterDeleteProgressEvent in event_types
    assert DeclutterMeasureProgressEvent in event_types
    assert isinstance(events[-1], DeclutterProfileDoneEvent)


def test_declutter_refuses_to_change_a_profile_while_browser_is_running(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    cache_file = _write_sized_file(profile_path.joinpath("Cache", "data.bin"), 8)

    def running_browser_processes(*, browser: BrowserName, profile_paths: Sequence[Path]) -> dict[Path, tuple[int, ...]]:
        assert browser == "chrome"
        assert profile_path in profile_paths
        return {path: ((101, 202) if path == profile_path else ()) for path in profile_paths}

    monkeypatch.setattr(declutter, "find_browser_profile_process_ids_by_path", running_browser_processes)

    with pytest.raises(RuntimeError, match=r"101, 202"):
        declutter.declutter_browser_profile(
            browser="chrome", profile_name="base", dry_run=False, deep=False, on_progress=None
        )

    assert cache_file.is_file()


def test_declutter_refuses_nested_mount_before_removing_anything(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    profile_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    model_file = _write_sized_file(profile_path.joinpath("OptGuideOnDeviceModel", "model.bin"), 8)
    mounted_directory = profile_path.joinpath("Default", "Cache", "external")
    cache_file = _write_sized_file(mounted_directory.joinpath("cache.bin"), 13)
    original_is_mount = Path.is_mount

    def selected_directory_is_mount(path: Path) -> bool:
        return path == mounted_directory or original_is_mount(path)

    monkeypatch.setattr(Path, "is_mount", selected_directory_is_mount)

    with pytest.raises(RuntimeError, match="refuses filesystem boundary"):
        declutter.declutter_browser_profile(
            browser="chrome", profile_name="base", dry_run=False, deep=False, on_progress=None
        )

    assert model_file.is_file()
    assert cache_file.is_file()


def test_declutter_all_declutters_every_saved_profile_and_checks_processes_once(
    monkeypatch: pytest.MonkeyPatch, profiles_root: Path
) -> None:
    for profile_name in ("base", "p1", "p2"):
        profile_path = _create_profile(profiles_root=profiles_root, browser="chrome", name=profile_name)
        _write_sized_file(profile_path.joinpath("ShaderCache", "cache.bin"), 11)
        _write_sized_file(profile_path.joinpath("Local State"), 5)
    process_scan_calls = 0

    def single_scan(*, browser: BrowserName, profile_paths: Sequence[Path]) -> dict[Path, tuple[int, ...]]:
        nonlocal process_scan_calls
        assert browser == "chrome"
        process_scan_calls += 1
        return {path: () for path in profile_paths}

    monkeypatch.setattr(declutter, "find_browser_profile_process_ids_by_path", single_scan)

    results = declutter.declutter_all_browser_profiles(
        browser="chrome", dry_run=False, deep=False, on_progress=None
    )

    assert process_scan_calls == 1
    assert tuple(result.profile_path.name for result in results) == ("base", "p1", "p2")
    assert all(not result.profile_path.joinpath("ShaderCache").exists() for result in results)
    assert all(result.profile_path.joinpath("Local State").is_file() for result in results)
    assert all(result.recovered_bytes == 11 for result in results)


def test_declutter_all_requires_at_least_one_profile(profiles_root: Path) -> None:
    profiles_root.joinpath("chrome").mkdir()

    with pytest.raises(RuntimeError, match="No browser profiles found"):
        declutter.declutter_all_browser_profiles(browser="chrome", dry_run=False, deep=False, on_progress=None)


def test_declutter_all_refuses_a_running_profile_before_modifying_earlier_profiles(
    monkeypatch: pytest.MonkeyPatch, profiles_root: Path
) -> None:
    base_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="base")
    p1_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p1")
    base_cache = _write_sized_file(base_path.joinpath("ShaderCache", "cache.bin"), 11)
    _write_sized_file(p1_path.joinpath("ShaderCache", "cache.bin"), 11)

    def running_p1(*, browser: BrowserName, profile_paths: Sequence[Path]) -> dict[Path, tuple[int, ...]]:
        assert browser == "chrome"
        return {path: ((303,) if path == p1_path else ()) for path in profile_paths}

    monkeypatch.setattr(declutter, "find_browser_profile_process_ids_by_path", running_p1)

    with pytest.raises(RuntimeError, match=r"303"):
        declutter.declutter_all_browser_profiles(browser="chrome", dry_run=False, deep=False, on_progress=None)

    assert base_cache.is_file()
