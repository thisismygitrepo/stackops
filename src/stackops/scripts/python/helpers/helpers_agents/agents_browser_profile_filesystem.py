from collections import deque
from collections.abc import Callable
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
import os
from pathlib import Path
import platform
import shutil

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import (
    BROWSER_PROFILE_FS_WORKERS,
    BROWSER_PROFILE_PROGRESS_BATCH_SIZE,
)


@dataclass(frozen=True, slots=True)
class DirectoryTreeStats:
    size_bytes: int
    file_count: int


@dataclass(frozen=True, slots=True)
class ProfileMeasurementResult:
    size_bytes: int
    file_count: int
    deep_bytes: int
    breakdown_bytes: dict[str, int]


@dataclass(frozen=True, slots=True)
class _SingleDirectoryScan:
    size_bytes: int
    file_count: int
    child_directories: tuple[str, ...]
    direct_file_sizes: tuple[tuple[str, int], ...]


def load_linux_mount_points() -> frozenset[Path]:
    if platform.system() != "Linux":
        return frozenset[Path]()
    mount_info_path = Path("/proc/self/mountinfo")
    try:
        mount_info_lines = mount_info_path.read_text(encoding="utf-8").splitlines()
    except OSError as error:
        raise RuntimeError(f"""Could not inspect Linux filesystem boundaries at {mount_info_path}: {error}""") from error
    mount_points: set[Path] = set()
    for line in mount_info_lines:
        fields = line.split()
        if len(fields) < 5:
            raise RuntimeError(f"""Invalid Linux mount information in {mount_info_path}: {line}""")
        decoded_mount_point = fields[4].replace(r"\040", " ").replace(r"\011", "\t").replace(r"\012", "\n").replace(r"\134", "\\")
        mount_points.add(Path(decoded_mount_point))
    return frozenset(mount_points)


def path_is_filesystem_boundary(*, path: Path) -> bool:
    return path_is_filesystem_boundary_with_mounts(path=path, linux_mount_points=load_linux_mount_points())


def path_is_filesystem_boundary_with_mounts(*, path: Path, linux_mount_points: frozenset[Path]) -> bool:
    if path.is_junction() or path.is_mount():
        return True
    if len(linux_mount_points) == 0:
        return False
    if path in linux_mount_points:
        return True
    return path.resolve(strict=False) in linux_mount_points


def require_tree_without_filesystem_boundaries(*, directory: Path, include_root: bool, excluded_root_directory_names: frozenset[str]) -> None:
    mount_points = load_linux_mount_points()
    _walk_directory_tree(
        directory=directory,
        include_root_boundary_check=include_root,
        fail_on_boundary=True,
        excluded_root_directory_names=excluded_root_directory_names,
        excluded_paths=frozenset(),
        deep_paths=frozenset(),
        breakdown_drill_dirs=frozenset(),
        collect_breakdown=False,
        linux_mount_points=mount_points,
        executor=None,
        on_progress=None,
        error_verb="inspect",
    )


def inspect_cleanup_path(
    *,
    path: Path,
    linux_mount_points: frozenset[Path],
    executor: ThreadPoolExecutor | None,
    on_progress: Callable[[int, int], None] | None,
) -> DirectoryTreeStats:
    if path.is_symlink() or path.is_junction():
        try:
            size_bytes = path.lstat().st_size
        except OSError as error:
            raise RuntimeError(f"""Could not inspect browser profile path {path}: {error}""") from error
        if on_progress is not None:
            on_progress(1, size_bytes)
        return DirectoryTreeStats(size_bytes=size_bytes, file_count=1)
    if path.is_dir():
        measurement = _walk_directory_tree(
            directory=path,
            include_root_boundary_check=True,
            fail_on_boundary=True,
            excluded_root_directory_names=frozenset(),
            excluded_paths=frozenset(),
            deep_paths=frozenset(),
            breakdown_drill_dirs=frozenset(),
            collect_breakdown=False,
            linux_mount_points=linux_mount_points,
            executor=executor,
            on_progress=on_progress,
            error_verb="inspect",
        )
        return DirectoryTreeStats(size_bytes=measurement.size_bytes, file_count=measurement.file_count)
    if path_is_filesystem_boundary_with_mounts(path=path, linux_mount_points=linux_mount_points):
        raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {path}""")
    try:
        size_bytes = path.lstat().st_size
    except OSError as error:
        raise RuntimeError(f"""Could not inspect browser profile path {path}: {error}""") from error
    if on_progress is not None:
        on_progress(1, size_bytes)
    return DirectoryTreeStats(size_bytes=size_bytes, file_count=1)


def measure_profile_tree(
    *,
    directory: Path,
    excluded_root_directory_names: frozenset[str],
    excluded_paths: frozenset[Path],
    deep_paths: frozenset[Path],
    breakdown_drill_dirs: frozenset[Path],
    linux_mount_points: frozenset[Path],
    executor: ThreadPoolExecutor | None,
    on_progress: Callable[[int, int], None] | None,
) -> ProfileMeasurementResult:
    return _walk_directory_tree(
        directory=directory,
        include_root_boundary_check=False,
        fail_on_boundary=False,
        excluded_root_directory_names=excluded_root_directory_names,
        excluded_paths=excluded_paths,
        deep_paths=deep_paths,
        breakdown_drill_dirs=breakdown_drill_dirs,
        collect_breakdown=True,
        linux_mount_points=linux_mount_points,
        executor=executor,
        on_progress=on_progress,
        error_verb="measure",
    )


def directory_size_bytes(*, directory: Path, excluded_root_directory_names: frozenset[str]) -> int:
    measurement = _walk_directory_tree(
        directory=directory,
        include_root_boundary_check=False,
        fail_on_boundary=False,
        excluded_root_directory_names=excluded_root_directory_names,
        excluded_paths=frozenset(),
        deep_paths=frozenset(),
        breakdown_drill_dirs=frozenset(),
        collect_breakdown=False,
        linux_mount_points=load_linux_mount_points(),
        executor=None,
        on_progress=None,
        error_verb="measure",
    )
    return measurement.size_bytes


def remove_owned_profile_directories(*, directories: tuple[Path, ...]) -> tuple[str, ...]:
    cleanup_failures: list[str] = []
    for directory in reversed(directories):
        try:
            if directory.is_junction():
                directory.rmdir()
            elif directory.is_dir() and not directory.is_symlink():
                shutil.rmtree(directory)
            elif directory.exists() or directory.is_symlink():
                directory.unlink()
        except OSError as error:
            cleanup_failures.append(f"""{directory}: {error}""")
    return tuple(cleanup_failures)


def copy_directory_tree_excluding(*, source_directory: Path, destination_directory: Path, excluded_root_directory_names: frozenset[str]) -> None:
    def ignored_root_directories(current_source: str, directory_names: list[str]) -> set[str]:
        if Path(current_source) != source_directory:
            return set()
        return set(directory_names).intersection(excluded_root_directory_names)

    shutil.copytree(source_directory, destination_directory, symlinks=True, dirs_exist_ok=True, ignore=ignored_root_directories)


def _walk_directory_tree(
    *,
    directory: Path,
    include_root_boundary_check: bool,
    fail_on_boundary: bool,
    excluded_root_directory_names: frozenset[str],
    excluded_paths: frozenset[Path],
    deep_paths: frozenset[Path],
    breakdown_drill_dirs: frozenset[Path],
    collect_breakdown: bool,
    linux_mount_points: frozenset[Path],
    executor: ThreadPoolExecutor | None,
    on_progress: Callable[[int, int], None] | None,
    error_verb: str,
) -> ProfileMeasurementResult:
    nested_mount_points, compare_resolved = _nested_linux_mount_points(
        directory=directory, include_root=include_root_boundary_check, all_mount_points=linux_mount_points
    )
    if include_root_boundary_check and _is_directory_boundary(
        path=directory, nested_linux_mount_points=nested_mount_points, compare_resolved_mount_paths=compare_resolved
    ):
        raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {directory}""")

    root_str = os.fspath(directory)
    root_norm = os.path.normcase(root_str)
    excluded_norms = frozenset(os.path.normcase(os.fspath(path)) for path in excluded_paths)
    deep_norms = frozenset(os.path.normcase(os.fspath(path)) for path in deep_paths)
    drill_norms = frozenset(os.path.normcase(os.fspath(path)) for path in breakdown_drill_dirs)

    total_bytes = 0
    total_files = 0
    deep_bytes = 0
    breakdown_bytes: dict[str, int] = {}
    reported_files = 0

    pending: deque[tuple[str, str | None, bool]] = deque([(root_str, None, root_norm in deep_norms)])
    in_flight: dict[Future[_SingleDirectoryScan], tuple[str, str | None, bool]] = {}
    max_in_flight = BROWSER_PROFILE_FS_WORKERS * 2

    def record_result(current_dir: str, bucket_label: str | None, inside_deep: bool, scan: _SingleDirectoryScan) -> None:
        nonlocal total_bytes, total_files, deep_bytes, reported_files
        total_bytes += scan.size_bytes
        total_files += scan.file_count
        if inside_deep:
            deep_bytes += scan.size_bytes
        if collect_breakdown:
            if bucket_label is not None:
                breakdown_bytes[bucket_label] = breakdown_bytes.get(bucket_label, 0) + scan.size_bytes
            else:
                for file_name, file_size in scan.direct_file_sizes:
                    label = _relative_breakdown_label(root_path=directory, parent_dir=current_dir, child_name=file_name)
                    breakdown_bytes[label] = breakdown_bytes.get(label, 0) + file_size
        for child_dir in scan.child_directories:
            child_norm = os.path.normcase(child_dir)
            child_bucket = bucket_label
            if collect_breakdown and child_bucket is None and child_norm not in drill_norms:
                child_bucket = _relative_breakdown_label(root_path=directory, parent_dir=current_dir, child_name=os.path.basename(child_dir))
            pending.append((child_dir, child_bucket, inside_deep or child_norm in deep_norms))
        if on_progress is not None and total_files - reported_files >= BROWSER_PROFILE_PROGRESS_BATCH_SIZE:
            reported_files = total_files
            on_progress(total_files, total_bytes)

    try:
        if executor is None:
            while len(pending) > 0:
                current_dir, bucket_label, inside_deep = pending.pop()
                scan = _scan_single_directory(
                    current_dir=current_dir,
                    is_root=os.path.normcase(current_dir) == root_norm,
                    excluded_root_directory_names=excluded_root_directory_names,
                    excluded_norms=excluded_norms,
                    fail_on_boundary=fail_on_boundary,
                    nested_linux_mount_points=nested_mount_points,
                    compare_resolved_mount_paths=compare_resolved,
                    collect_direct_file_sizes=collect_breakdown and bucket_label is None,
                    error_verb=error_verb,
                )
                record_result(current_dir, bucket_label, inside_deep, scan)
        else:
            while len(pending) > 0 or len(in_flight) > 0:
                while len(pending) > 0 and len(in_flight) < max_in_flight:
                    current_dir, bucket_label, inside_deep = pending.popleft()
                    future = executor.submit(
                        _scan_single_directory,
                        current_dir=current_dir,
                        is_root=os.path.normcase(current_dir) == root_norm,
                        excluded_root_directory_names=excluded_root_directory_names,
                        excluded_norms=excluded_norms,
                        fail_on_boundary=fail_on_boundary,
                        nested_linux_mount_points=nested_mount_points,
                        compare_resolved_mount_paths=compare_resolved,
                        collect_direct_file_sizes=collect_breakdown and bucket_label is None,
                        error_verb=error_verb,
                    )
                    in_flight[future] = (current_dir, bucket_label, inside_deep)
                completed, _ = wait(in_flight, return_when=FIRST_COMPLETED)
                for future in completed:
                    current_dir, bucket_label, inside_deep = in_flight.pop(future)
                    record_result(current_dir, bucket_label, inside_deep, future.result())
    except BaseException:
        for future in in_flight:
            future.cancel()
        raise

    if on_progress is not None and total_files != reported_files:
        on_progress(total_files, total_bytes)
    return ProfileMeasurementResult(size_bytes=total_bytes, file_count=total_files, deep_bytes=deep_bytes, breakdown_bytes=breakdown_bytes)


def _scan_single_directory(
    *,
    current_dir: str,
    is_root: bool,
    excluded_root_directory_names: frozenset[str],
    excluded_norms: frozenset[str],
    fail_on_boundary: bool,
    nested_linux_mount_points: frozenset[Path],
    compare_resolved_mount_paths: bool,
    collect_direct_file_sizes: bool,
    error_verb: str,
) -> _SingleDirectoryScan:
    size_bytes = 0
    file_count = 0
    child_directories: list[str] = []
    direct_file_sizes: list[tuple[str, int]] = []
    has_nested_linux_mounts = len(nested_linux_mount_points) > 0
    has_excluded_paths = len(excluded_norms) > 0
    try:
        with os.scandir(current_dir) as entries:
            for entry in entries:
                if is_root and entry.name in excluded_root_directory_names:
                    continue
                if has_excluded_paths and os.path.normcase(entry.path) in excluded_norms:
                    continue
                if entry.is_symlink():
                    entry_size = entry.stat(follow_symlinks=False).st_size
                    size_bytes += entry_size
                    file_count += 1
                    if collect_direct_file_sizes:
                        direct_file_sizes.append((entry.name, entry_size))
                    continue
                if entry.is_junction() or entry.is_dir(follow_symlinks=False):
                    entry_path = Path(entry.path)
                    if _is_directory_boundary(
                        path=entry_path,
                        nested_linux_mount_points=nested_linux_mount_points,
                        compare_resolved_mount_paths=compare_resolved_mount_paths,
                    ):
                        if fail_on_boundary:
                            raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {entry_path}""")
                        entry_size = entry.stat(follow_symlinks=False).st_size
                        size_bytes += entry_size
                        file_count += 1
                        if collect_direct_file_sizes:
                            direct_file_sizes.append((entry.name, entry_size))
                        continue
                    child_directories.append(entry.path)
                    continue
                if has_nested_linux_mounts and _is_path_in_linux_mounts(
                    path=Path(entry.path),
                    nested_linux_mount_points=nested_linux_mount_points,
                    compare_resolved_mount_paths=compare_resolved_mount_paths,
                ):
                    if fail_on_boundary:
                        raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {entry.path}""")
                    entry_size = entry.stat(follow_symlinks=False).st_size
                    size_bytes += entry_size
                    file_count += 1
                    if collect_direct_file_sizes:
                        direct_file_sizes.append((entry.name, entry_size))
                    continue
                if entry.is_file(follow_symlinks=False):
                    entry_size = entry.stat(follow_symlinks=False).st_size
                    size_bytes += entry_size
                    file_count += 1
                    if collect_direct_file_sizes:
                        direct_file_sizes.append((entry.name, entry_size))
    except OSError as error:
        raise RuntimeError(f"""Could not {error_verb} browser profile directory {current_dir}: {error}""") from error
    return _SingleDirectoryScan(
        size_bytes=size_bytes,
        file_count=file_count,
        child_directories=tuple(child_directories),
        direct_file_sizes=tuple(direct_file_sizes),
    )


def _nested_linux_mount_points(*, directory: Path, include_root: bool, all_mount_points: frozenset[Path]) -> tuple[frozenset[Path], bool]:
    if len(all_mount_points) == 0:
        return frozenset[Path](), False
    directory_abs = directory.absolute()
    directory_resolved = directory.resolve(strict=False)
    compare_resolved = directory_resolved != directory_abs
    nested: set[Path] = set()
    for mount_point in all_mount_points:
        if not include_root and mount_point in {directory_abs, directory_resolved}:
            continue
        if mount_point.is_relative_to(directory_abs) or (compare_resolved and mount_point.is_relative_to(directory_resolved)):
            nested.add(mount_point)
    return frozenset(nested), compare_resolved


def _is_directory_boundary(*, path: Path, nested_linux_mount_points: frozenset[Path], compare_resolved_mount_paths: bool) -> bool:
    if path.is_junction() or path.is_mount():
        return True
    if len(nested_linux_mount_points) == 0:
        return False
    return _is_path_in_linux_mounts(
        path=path, nested_linux_mount_points=nested_linux_mount_points, compare_resolved_mount_paths=compare_resolved_mount_paths
    )


def _is_path_in_linux_mounts(*, path: Path, nested_linux_mount_points: frozenset[Path], compare_resolved_mount_paths: bool) -> bool:
    return path in nested_linux_mount_points or (compare_resolved_mount_paths and path.resolve(strict=False) in nested_linux_mount_points)


def _relative_breakdown_label(*, root_path: Path, parent_dir: str, child_name: str) -> str:
    return Path(parent_dir, child_name).relative_to(root_path).as_posix()
