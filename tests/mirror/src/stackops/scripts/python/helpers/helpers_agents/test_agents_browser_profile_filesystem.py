from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import stat

import pytest

from stackops.scripts.python.helpers.helpers_agents import agents_browser_profile_delete as profile_delete
from stackops.scripts.python.helpers.helpers_agents import agents_browser_profile_filesystem as profile_filesystem


def test_linux_mountinfo_rejects_same_filesystem_bind_mount(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    profile_path = tmp_path.joinpath("profile")
    bind_mount_path = profile_path.joinpath("Cache", "mounted data")
    bind_mount_path.mkdir(parents=True)
    encoded_mount_path = str(bind_mount_path).replace(" ", r"\040")
    mount_info = f"42 1 0:1 / {encoded_mount_path} rw - none none rw\n"
    original_read_text = Path.read_text

    def read_mount_info(path: Path, encoding: str | None = None, errors: str | None = None) -> str:
        if path == Path("/proc/self/mountinfo"):
            assert encoding == "utf-8"
            return mount_info
        return original_read_text(path, encoding=encoding, errors=errors)

    monkeypatch.setattr(profile_filesystem.platform, "system", lambda: "Linux")
    monkeypatch.setattr(Path, "read_text", read_mount_info)
    monkeypatch.setattr(Path, "is_mount", lambda _path: False)

    assert profile_filesystem.path_is_filesystem_boundary(path=bind_mount_path) is True
    with pytest.raises(RuntimeError, match="refuses filesystem boundary"):
        profile_filesystem.require_tree_without_filesystem_boundaries(
            directory=profile_path, include_root=False, excluded_root_directory_names=frozenset()
        )


def test_linux_mountinfo_rejects_same_filesystem_file_bind_mount(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    profile_path = tmp_path.joinpath("profile")
    bind_mount_path = profile_path.joinpath("Cache", "mounted file")
    bind_mount_path.parent.mkdir(parents=True)
    bind_mount_path.write_bytes(b"external")
    encoded_mount_path = str(bind_mount_path).replace(" ", r"\040")
    mount_info = f"42 1 0:1 / {encoded_mount_path} rw - none none rw\n"
    original_read_text = Path.read_text

    def read_mount_info(path: Path, encoding: str | None = None, errors: str | None = None) -> str:
        if path == Path("/proc/self/mountinfo"):
            assert encoding == "utf-8"
            return mount_info
        return original_read_text(path, encoding=encoding, errors=errors)

    monkeypatch.setattr(profile_filesystem.platform, "system", lambda: "Linux")
    monkeypatch.setattr(Path, "read_text", read_mount_info)
    monkeypatch.setattr(Path, "is_mount", lambda _path: False)

    with pytest.raises(RuntimeError, match="refuses filesystem boundary"):
        profile_filesystem.require_tree_without_filesystem_boundaries(
            directory=profile_path, include_root=False, excluded_root_directory_names=frozenset()
        )


def test_tree_inspection_never_calls_is_mount_or_is_junction_on_regular_files(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    cache_dir = tmp_path.joinpath("Cache")
    cache_dir.mkdir()
    for index in range(10):
        cache_dir.joinpath(f"""entry_{index}.bin""").write_bytes(b"a" * 17)
    checked_mount_paths: list[Path] = []
    checked_junction_paths: list[Path] = []
    original_is_mount = Path.is_mount
    original_is_junction = Path.is_junction

    def record_is_mount(path: Path) -> bool:
        checked_mount_paths.append(path)
        return original_is_mount(path)

    def record_is_junction(path: Path) -> bool:
        checked_junction_paths.append(path)
        return original_is_junction(path)

    monkeypatch.setattr(Path, "is_mount", record_is_mount)
    monkeypatch.setattr(Path, "is_junction", record_is_junction)

    stats = profile_filesystem.inspect_cleanup_path(
        path=cache_dir, linux_mount_points=frozenset(), executor=None, on_progress=None
    )

    assert stats.file_count == 10
    assert stats.size_bytes == 170
    assert all(not path.name.startswith("entry_") for path in checked_mount_paths)
    assert all(not path.name.startswith("entry_") for path in checked_junction_paths)


def test_remove_path_with_progress_removes_read_only_files_and_reports_batches(tmp_path: Path) -> None:
    cache_dir = tmp_path.joinpath("Cache")
    nested_dir = cache_dir.joinpath("sub")
    nested_dir.mkdir(parents=True)
    for index in range(140):
        cache_dir.joinpath(f"""f_{index}.bin""").write_bytes(b"x")
    readonly_file = nested_dir.joinpath("readonly.bin")
    readonly_file.write_bytes(b"y")
    readonly_file.chmod(stat.S_IREAD)
    removed_counts: list[int] = []

    with ThreadPoolExecutor(max_workers=4) as executor:
        profile_delete.remove_path_with_progress(
            path=cache_dir, executor=executor, on_files_removed=removed_counts.append
        )

    assert not cache_dir.exists()
    assert sum(removed_counts) == 141
    assert len(removed_counts) >= 2
