from contextlib import nullcontext
from pathlib import Path

import pytest

from stackops.scripts.python.helpers.helpers_agents import agents_browser_profile_listing, agents_browser_profiles as profiles
from stackops.scripts.python.helpers.helpers_agents import agents_browser_resolution
from stackops.utils.schemas.config.browser_types import BrowserName


@pytest.fixture
def profiles_root(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    root = tmp_path.joinpath("browsers-profiles")
    root.mkdir()

    def no_browser_processes(*, browser: BrowserName, profile_path: Path) -> tuple[int, ...]:
        del browser, profile_path
        return ()

    monkeypatch.setattr(agents_browser_resolution, "BROWSER_PROFILES_ROOT", root)
    monkeypatch.setattr(agents_browser_profile_listing, "BROWSER_PROFILES_ROOT", root)
    monkeypatch.setattr(profiles, "find_browser_profile_process_ids", no_browser_processes)
    monkeypatch.setattr(profiles, "browser_launch_lock", nullcontext)
    return root


def _create_profile(*, profiles_root: Path, browser: BrowserName, name: str = "base") -> Path:
    profile_path = profiles_root.joinpath(browser, name)
    profile_path.mkdir(parents=True)
    return profile_path


def _write_sized_file(path: Path, size: int) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x" * size)
    return path


def test_replicate_creates_p1_through_pn_from_the_base_profile(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    _write_sized_file(source_path.joinpath("Default", "Cookies"), 13)

    result = profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2", "p3"), overwrite=False)

    expected_destinations = tuple(profiles_root.joinpath("chrome", f"p{index}") for index in range(1, 4))
    assert result.source_path == source_path
    assert result.destination_paths == expected_destinations
    assert result.source_size_bytes == 21
    for destination_path in expected_destinations:
        assert destination_path.joinpath("Local State").read_bytes() == b"x" * 8
        assert destination_path.joinpath("Default", "Cookies").read_bytes() == b"x" * 13


def test_replicate_excludes_temporary_profile_copies(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    _write_sized_file(source_path.joinpath(".tmp", "old-alias", "temporary.bin"), 13)

    result = profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1",), overwrite=False)

    destination_path = profiles_root.joinpath("chrome", "p1")
    assert result.source_size_bytes == 8
    assert destination_path.joinpath("Local State").read_bytes() == b"x" * 8
    assert not destination_path.joinpath(".tmp").exists()


def test_replicate_preflights_all_destination_collisions(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    collision_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p2")
    sentinel_path = _write_sized_file(collision_path.joinpath("keep.bin"), 5)

    with pytest.raises(ValueError, match=r"p2"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2", "p3"), overwrite=False)

    assert not profiles_root.joinpath("chrome", "p1").exists()
    assert sentinel_path.is_file()
    assert not profiles_root.joinpath("chrome", "p3").exists()


def test_replicate_does_not_remove_destination_created_after_preflight(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    collision_path = profiles_root.joinpath("chrome", "p2")
    sentinel_path = collision_path.joinpath("keep.bin")
    original_mkdir = Path.mkdir

    def create_p2_before_reservation(path: Path, mode: int = 0o777, parents: bool = False, exist_ok: bool = False) -> None:
        if path == collision_path and not path.exists():
            original_mkdir(path, mode=mode, parents=parents, exist_ok=exist_ok)
            sentinel_path.write_bytes(b"keep")
        original_mkdir(path, mode=mode, parents=parents, exist_ok=exist_ok)

    monkeypatch.setattr(Path, "mkdir", create_p2_before_reservation)

    with pytest.raises(RuntimeError, match="Could not replicate browser profile"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2", "p3"), overwrite=False)

    assert not profiles_root.joinpath("chrome", "p1").exists()
    assert sentinel_path.read_bytes() == b"keep"
    assert not profiles_root.joinpath("chrome", "p3").exists()


def test_replicate_rolls_back_all_reserved_destinations_after_partial_copy_failure(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    original_copy_directory = profiles.copy_directory_tree_excluding

    def fail_on_p2(*, source_directory: Path, destination_directory: Path, excluded_root_directory_names: frozenset[str]) -> None:
        if destination_directory.name == "p2":
            destination_directory.joinpath("partial.bin").write_bytes(b"partial")
            raise OSError("copy failed")
        original_copy_directory(
            source_directory=source_directory,
            destination_directory=destination_directory,
            excluded_root_directory_names=excluded_root_directory_names,
        )

    monkeypatch.setattr(profiles, "copy_directory_tree_excluding", fail_on_p2)

    with pytest.raises(RuntimeError, match="copy failed"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2", "p3"), overwrite=False)

    assert all(not profiles_root.joinpath("chrome", f"p{index}").exists() for index in range(1, 4))


def test_replicate_rolls_back_all_reserved_destinations_after_interruption(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)

    def interrupt_copy(*, source_directory: Path, destination_directory: Path, excluded_root_directory_names: frozenset[str]) -> None:
        del source_directory, excluded_root_directory_names
        destination_directory.joinpath("partial.bin").write_bytes(b"partial")
        raise KeyboardInterrupt

    monkeypatch.setattr(profiles, "copy_directory_tree_excluding", interrupt_copy)

    with pytest.raises(KeyboardInterrupt):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2"), overwrite=False)

    assert all(not profiles_root.joinpath("chrome", f"p{index}").exists() for index in range(1, 3))


def test_replicate_tracks_destination_before_interrupted_directory_creation(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    destination_path = profiles_root.joinpath("chrome", "p1")
    original_mkdir = Path.mkdir

    def interrupt_after_creation(path: Path, mode: int = 0o777, parents: bool = False, exist_ok: bool = False) -> None:
        original_mkdir(path, mode=mode, parents=parents, exist_ok=exist_ok)
        if path == destination_path:
            raise KeyboardInterrupt

    monkeypatch.setattr(Path, "mkdir", interrupt_after_creation)

    with pytest.raises(KeyboardInterrupt):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1",), overwrite=False)

    assert not destination_path.exists()


def test_replicate_refuses_nested_filesystem_boundary(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    boundary_path = source_path.joinpath("Default", "external")
    _write_sized_file(boundary_path.joinpath("outside.bin"), 8)
    original_is_junction = Path.is_junction

    def selected_directory_is_junction(path: Path) -> bool:
        return path == boundary_path or original_is_junction(path)

    monkeypatch.setattr(Path, "is_junction", selected_directory_is_junction)

    with pytest.raises(RuntimeError, match="refuses filesystem boundary"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1",), overwrite=False)

    assert not profiles_root.joinpath("chrome", "p1").exists()


def test_replicate_overwrite_deletes_existing_destinations_before_copying(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    stale_destination_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p2")
    stale_file = _write_sized_file(stale_destination_path.joinpath("stale.bin"), 5)

    result = profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2", "p3"), overwrite=True)

    assert result.destination_paths == tuple(profiles_root.joinpath("chrome", f"p{index}") for index in range(1, 4))
    assert not stale_file.exists()
    for destination_path in result.destination_paths:
        assert destination_path.joinpath("Local State").read_bytes() == b"x" * 8
        assert not destination_path.joinpath("stale.bin").exists()


def test_replicate_overwrite_refuses_a_destination_in_use(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    destination_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p1")
    sentinel_path = _write_sized_file(destination_path.joinpath("keep.bin"), 5)

    def running_browser_processes(*, browser: BrowserName, profile_path: Path) -> tuple[int, ...]:
        assert browser == "chrome"
        return (404,) if profile_path == destination_path else ()

    monkeypatch.setattr(profiles, "find_browser_profile_process_ids", running_browser_processes)

    with pytest.raises(RuntimeError, match=r"404"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2"), overwrite=True)

    assert sentinel_path.is_file()
    assert not profiles_root.joinpath("chrome", "p2").exists()


def test_replicate_overwrite_preflights_filesystem_boundaries_across_destinations(monkeypatch: pytest.MonkeyPatch, profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)
    first_destination_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p1")
    second_destination_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p2")
    sentinel_path = _write_sized_file(second_destination_path.joinpath("keep.bin"), 5)
    mounted_directory = first_destination_path.joinpath("external")
    _write_sized_file(mounted_directory.joinpath("outside.bin"), 13)
    original_is_mount = Path.is_mount

    def selected_directory_is_mount(path: Path) -> bool:
        return path == mounted_directory or original_is_mount(path)

    monkeypatch.setattr(Path, "is_mount", selected_directory_is_mount)

    with pytest.raises(RuntimeError, match="refuses filesystem boundary"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1", "p2"), overwrite=True)

    assert sentinel_path.is_file()


def test_replicate_refuses_the_source_profile_as_a_destination(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome", name="p1")
    _write_sized_file(source_path.joinpath("Local State"), 8)

    with pytest.raises(ValueError, match="Source profile must not be one of the replication destinations"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="p1", target_names=("p1", "p2"), overwrite=True)

    assert source_path.joinpath("Local State").is_file()


def test_replicate_rejects_empty_target_names(profiles_root: Path) -> None:
    _create_profile(profiles_root=profiles_root, browser="chrome")

    with pytest.raises(ValueError, match="At least one destination profile name is required"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=(), overwrite=False)


def test_replicate_rejects_duplicate_target_names(profiles_root: Path) -> None:
    source_path = _create_profile(profiles_root=profiles_root, browser="chrome")
    _write_sized_file(source_path.joinpath("Local State"), 8)

    with pytest.raises(ValueError, match="Destination profile names must be unique"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("work", "work"), overwrite=False)

    assert not profiles_root.joinpath("chrome", "work").exists()


def test_replicate_rejects_missing_source(profiles_root: Path) -> None:
    with pytest.raises(ValueError, match="does not exist or is not a directory"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="missing", target_names=("p1",), overwrite=False)


def test_replicate_rejects_safari_profiles(profiles_root: Path) -> None:
    del profiles_root
    with pytest.raises(ValueError, match="Safari does not support StackOps browser profiles"):
        profiles.replicate_browser_profile(browser="safari", profile_name="base", target_names=("p1",), overwrite=False)


def test_replicate_rejects_symlink_source(profiles_root: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    actual_profile = tmp_path.joinpath("actual-profile")
    actual_profile.mkdir()
    source_path = profiles_root.joinpath("chrome", "base")
    source_path.parent.mkdir(parents=True)
    try:
        source_path.symlink_to(actual_profile, target_is_directory=True)
    except OSError:
        source_path.mkdir()
        original_is_symlink = Path.is_symlink

        def selected_source_is_symlink(path: Path) -> bool:
            return path == source_path or original_is_symlink(path)

        monkeypatch.setattr(Path, "is_symlink", selected_source_is_symlink)

    with pytest.raises(ValueError, match="must not be a symbolic link"):
        profiles.replicate_browser_profile(browser="chrome", profile_name="base", target_names=("p1",), overwrite=False)
