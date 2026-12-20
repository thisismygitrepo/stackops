from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
import os
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import (
    BROWSER_PROFILE_FS_WORKERS,
    BROWSER_PROFILE_TOP_ITEMS_LIMIT,
    TEMPORARY_BROWSER_PROFILE_DIRECTORY_NAME,
    ProfileBrowserName,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import (
    BrowserProfileDeclutterResult,
    DeclutterDeleteProgressEvent,
    DeclutterDeleteStartEvent,
    DeclutteredTarget,
    DeclutterLockWaitEvent,
    DeclutterMeasureProgressEvent,
    DeclutterProcessCheckEvent,
    DeclutterProfileDoneEvent,
    DeclutterProfileStartEvent,
    DeclutterProgressCallback,
    DeclutterProgressEvent,
    DeclutterScanProgressEvent,
    RemainingFolderSummary,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_plan import (
    PlannedCleanupTarget,
    build_profile_cleanup_plan,
    list_temporary_profile_children,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_detached_processes import find_browser_profile_process_ids_by_path
from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch_lock import browser_launch_lock
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_delete import remove_path_with_progress
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_filesystem import (
    inspect_cleanup_path,
    load_linux_mount_points,
    measure_profile_tree,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_listing import list_browser_profile_paths
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profiles import require_browser_profile_directory
from stackops.scripts.python.helpers.helpers_agents.agents_browser_resolution import resolve_named_profile_path
from stackops.utils.schemas.config.browser_types import BrowserName


def declutter_browser_profile(
    *,
    browser: BrowserName,
    profile_name: str,
    dry_run: bool,
    deep: bool,
    on_progress: DeclutterProgressCallback | None,
) -> BrowserProfileDeclutterResult:
    return declutter_browser_profiles(
        browser=browser,
        profile_names=(profile_name,),
        dry_run=dry_run,
        deep=deep,
        on_progress=on_progress,
    )[0]


def declutter_all_browser_profiles(
    *,
    browser: ProfileBrowserName,
    dry_run: bool,
    deep: bool,
    on_progress: DeclutterProgressCallback | None,
) -> tuple[BrowserProfileDeclutterResult, ...]:
    profile_paths = list_browser_profile_paths(browser=browser)
    return declutter_browser_profiles(
        browser=browser,
        profile_names=tuple(profile_path.name for profile_path in profile_paths),
        dry_run=dry_run,
        deep=deep,
        on_progress=on_progress,
    )


def declutter_browser_profiles(
    *,
    browser: BrowserName,
    profile_names: tuple[str, ...],
    dry_run: bool,
    deep: bool,
    on_progress: DeclutterProgressCallback | None,
) -> tuple[BrowserProfileDeclutterResult, ...]:
    if len(profile_names) == 0:
        raise ValueError("At least one browser profile name is required")
    profile_paths = tuple(resolve_named_profile_path(browser=browser, profile_name=profile_name) for profile_name in profile_names)
    _emit(on_progress=on_progress, event=DeclutterLockWaitEvent())
    with browser_launch_lock():
        for profile_path in profile_paths:
            require_browser_profile_directory(profile_path=profile_path)
        linux_mount_points = load_linux_mount_points()
        temporary_children_by_profile: dict[Path, tuple[Path, ...]] = {
            profile_path: list_temporary_profile_children(profile_path=profile_path, linux_mount_points=linux_mount_points)
            for profile_path in profile_paths
        }
        all_checked_paths = (
            *profile_paths,
            *(temp_child for children in temporary_children_by_profile.values() for temp_child in children),
        )
        _emit(on_progress=on_progress, event=DeclutterProcessCheckEvent(browser=browser, profile_count=len(profile_paths)))
        process_ids_by_path = find_browser_profile_process_ids_by_path(browser=browser, profile_paths=all_checked_paths)
        for profile_path in profile_paths:
            running_pids = process_ids_by_path.get(profile_path, ())
            if len(running_pids) > 0:
                process_list = ", ".join(str(process_id) for process_id in running_pids)
                raise RuntimeError(
                    f"""The selected browser is running under process ID(s) {process_list}. Close it before changing profile: {profile_path}"""
                )
        results: list[BrowserProfileDeclutterResult] = []
        with ThreadPoolExecutor(max_workers=BROWSER_PROFILE_FS_WORKERS, thread_name_prefix="browser-declutter") as executor:
            profile_count = len(profile_paths)
            for profile_index, profile_path in enumerate(profile_paths, start=1):
                result = _declutter_single_profile(
                    browser=browser,
                    profile_path=profile_path,
                    profile_index=profile_index,
                    profile_count=profile_count,
                    temporary_children=temporary_children_by_profile[profile_path],
                    process_ids_by_path=process_ids_by_path,
                    linux_mount_points=linux_mount_points,
                    dry_run=dry_run,
                    deep=deep,
                    executor=executor,
                    on_progress=on_progress,
                )
                results.append(result)
                _emit(
                    on_progress=on_progress,
                    event=DeclutterProfileDoneEvent(profile_index=profile_index, profile_count=profile_count, result=result),
                )
        return tuple(results)


def _declutter_single_profile(
    *,
    browser: BrowserName,
    profile_path: Path,
    profile_index: int,
    profile_count: int,
    temporary_children: tuple[Path, ...],
    process_ids_by_path: dict[Path, tuple[int, ...]],
    linux_mount_points: frozenset[Path],
    dry_run: bool,
    deep: bool,
    executor: ThreadPoolExecutor,
    on_progress: DeclutterProgressCallback | None,
) -> BrowserProfileDeclutterResult:
    profile_name = profile_path.name
    _emit(
        on_progress=on_progress,
        event=DeclutterProfileStartEvent(profile_index=profile_index, profile_count=profile_count, profile_name=profile_name),
    )
    plan = build_profile_cleanup_plan(
        browser=browser,
        profile_path=profile_path,
        temporary_children=temporary_children,
        process_ids_by_path=process_ids_by_path,
        linux_mount_points=linux_mount_points,
        deep=deep,
    )
    measured_targets = _scan_cleanup_targets(
        profile_path=profile_path,
        profile_name=profile_name,
        planned_targets=plan.cleanup_targets,
        linux_mount_points=linux_mount_points,
        executor=executor,
        on_progress=on_progress,
    )
    if not dry_run and len(measured_targets) > 0:
        _delete_cleanup_targets(profile_name=profile_name, targets=measured_targets, executor=executor, on_progress=on_progress)
        _remove_empty_temporary_root(profile_path=profile_path)
    excluded_paths = frozenset((*plan.skipped_active_temporary_paths, *(target.path for target in measured_targets if dry_run)))

    def on_measure_progress(scanned_files: int, scanned_bytes: int) -> None:
        _emit(
            on_progress=on_progress,
            event=DeclutterMeasureProgressEvent(profile_name=profile_name, scanned_files=scanned_files, scanned_bytes=scanned_bytes),
        )

    measurement = measure_profile_tree(
        directory=profile_path,
        excluded_root_directory_names=frozenset({TEMPORARY_BROWSER_PROFILE_DIRECTORY_NAME}),
        excluded_paths=excluded_paths,
        deep_paths=plan.deep_hint_paths,
        breakdown_drill_dirs=plan.breakdown_drill_dirs,
        linux_mount_points=linux_mount_points,
        executor=executor,
        on_progress=on_measure_progress,
    )
    recovered_bytes = sum(target.size_bytes for target in measured_targets)
    removed_file_count = sum(target.file_count for target in measured_targets)
    size_after_bytes = measurement.size_bytes
    largest_remaining = tuple(
        RemainingFolderSummary(relative_label=label, size_bytes=size_bytes)
        for label, size_bytes in sorted(measurement.breakdown_bytes.items(), key=lambda item: item[1], reverse=True)[:BROWSER_PROFILE_TOP_ITEMS_LIMIT]
        if size_bytes > 0
    )
    return BrowserProfileDeclutterResult(
        browser=browser,
        profile_path=profile_path,
        dry_run=dry_run,
        deep=deep,
        removed_targets=measured_targets,
        removed_paths=tuple(target.path for target in measured_targets),
        skipped_active_temporary_paths=plan.skipped_active_temporary_paths,
        deep_reclaimable_bytes=measurement.deep_bytes,
        largest_remaining=largest_remaining,
        size_before_bytes=size_after_bytes + recovered_bytes,
        size_after_bytes=size_after_bytes,
        recovered_bytes=recovered_bytes,
        removed_file_count=removed_file_count,
    )


def _scan_cleanup_targets(
    *,
    profile_path: Path,
    profile_name: str,
    planned_targets: tuple[PlannedCleanupTarget, ...],
    linux_mount_points: frozenset[Path],
    executor: ThreadPoolExecutor,
    on_progress: DeclutterProgressCallback | None,
) -> tuple[DeclutteredTarget, ...]:
    measured: list[DeclutteredTarget] = []
    cumulative_files = 0
    cumulative_bytes = 0
    target_count = len(planned_targets)
    if target_count > 0:
        _emit(
            on_progress=on_progress,
            event=DeclutterScanProgressEvent(profile_name=profile_name, target_count=target_count, scanned_files=0, scanned_bytes=0),
        )
    for target in planned_targets:
        scan_callback = partial(
            _emit_scan_progress,
            on_progress=on_progress,
            profile_name=profile_name,
            target_count=target_count,
            base_files=cumulative_files,
            base_bytes=cumulative_bytes,
        )
        stats = inspect_cleanup_path(
            path=target.path, linux_mount_points=linux_mount_points, executor=executor, on_progress=scan_callback
        )
        cumulative_files += stats.file_count
        cumulative_bytes += stats.size_bytes
        measured.append(
            DeclutteredTarget(
                path=target.path,
                relative_label=target.path.relative_to(profile_path).as_posix(),
                size_bytes=stats.size_bytes,
                file_count=stats.file_count,
                kind=target.kind,
            )
        )
    return tuple(sorted(measured, key=lambda target: target.size_bytes, reverse=True))


def _delete_cleanup_targets(
    *,
    profile_name: str,
    targets: tuple[DeclutteredTarget, ...],
    executor: ThreadPoolExecutor,
    on_progress: DeclutterProgressCallback | None,
) -> None:
    total_files = sum(target.file_count for target in targets)
    total_bytes = sum(target.size_bytes for target in targets)
    _emit(
        on_progress=on_progress,
        event=DeclutterDeleteStartEvent(profile_name=profile_name, target_count=len(targets), total_files=total_files, total_bytes=total_bytes),
    )
    deleted_files = 0
    deleted_bytes = 0
    for target in targets:
        target_callback, get_deleted_files = _make_target_delete_callback(
            on_progress=on_progress,
            profile_name=profile_name,
            target=target,
            base_deleted_files=deleted_files,
            base_deleted_bytes=deleted_bytes,
            total_files=total_files,
            total_bytes=total_bytes,
        )
        remove_path_with_progress(path=target.path, executor=executor, on_files_removed=target_callback)
        deleted_files = get_deleted_files()
        deleted_bytes += target.size_bytes
        _emit(
            on_progress=on_progress,
            event=DeclutterDeleteProgressEvent(
                profile_name=profile_name,
                current_label=target.relative_label,
                deleted_files=min(deleted_files, total_files),
                total_files=total_files,
                deleted_bytes=min(deleted_bytes, total_bytes),
                total_bytes=total_bytes,
            ),
        )


def _emit_scan_progress(
    files: int,
    byte_count: int,
    *,
    on_progress: DeclutterProgressCallback | None,
    profile_name: str,
    target_count: int,
    base_files: int,
    base_bytes: int,
) -> None:
    _emit(
        on_progress=on_progress,
        event=DeclutterScanProgressEvent(
            profile_name=profile_name,
            target_count=target_count,
            scanned_files=base_files + files,
            scanned_bytes=base_bytes + byte_count,
        ),
    )


def _make_target_delete_callback(
    *,
    on_progress: DeclutterProgressCallback | None,
    profile_name: str,
    target: DeclutteredTarget,
    base_deleted_files: int,
    base_deleted_bytes: int,
    total_files: int,
    total_bytes: int,
) -> tuple[Callable[[int], None], Callable[[], int]]:
    target_deleted_files = 0

    def on_files_removed(removed_count: int) -> None:
        nonlocal target_deleted_files
        target_deleted_files += removed_count
        estimated_target_bytes = (
            target.size_bytes
            if target.file_count == 0
            else min(target.size_bytes, (target.size_bytes * target_deleted_files) // target.file_count)
        )
        _emit(
            on_progress=on_progress,
            event=DeclutterDeleteProgressEvent(
                profile_name=profile_name,
                current_label=target.relative_label,
                deleted_files=min(base_deleted_files + target_deleted_files, total_files),
                total_files=total_files,
                deleted_bytes=min(base_deleted_bytes + estimated_target_bytes, total_bytes),
                total_bytes=total_bytes,
            ),
        )

    def current_deleted_files() -> int:
        return base_deleted_files + target_deleted_files

    return on_files_removed, current_deleted_files


def _remove_empty_temporary_root(*, profile_path: Path) -> None:
    temporary_root = profile_path.joinpath(TEMPORARY_BROWSER_PROFILE_DIRECTORY_NAME)
    if not temporary_root.is_dir(follow_symlinks=False) or temporary_root.is_junction():
        return
    try:
        with os.scandir(temporary_root) as entries:
            if next(entries, None) is None:
                temporary_root.rmdir()
    except OSError:
        return


def _emit(*, on_progress: DeclutterProgressCallback | None, event: DeclutterProgressEvent) -> None:
    if on_progress is not None:
        on_progress(event)
