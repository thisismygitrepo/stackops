from dataclasses import dataclass
import os
from pathlib import Path
from typing import assert_never

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import (
    CHROMIUM_DEEP_PROFILE_CLEANUP_PATHS,
    CHROMIUM_EXTENSION_STORAGE_CLEANUP_PATHS,
    CHROMIUM_PROFILE_CLEANUP_PATHS,
    CHROMIUM_USER_DATA_CLEANUP_PATHS,
    CHROMIUM_WEBSTORAGE_CACHE_DIR_NAME,
    FIREFOX_DEEP_STORAGE_CACHE_DIR_NAME,
    FIREFOX_PROFILE_CLEANUP_PATHS,
    TEMPORARY_BROWSER_PROFILE_DIRECTORY_NAME,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import DeclutterTargetKind
from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_filesystem import path_is_filesystem_boundary_with_mounts
from stackops.utils.schemas.config.browser_types import BrowserName


@dataclass(frozen=True, slots=True)
class PlannedCleanupTarget:
    path: Path
    kind: DeclutterTargetKind


@dataclass(frozen=True, slots=True)
class ProfileCleanupPlan:
    cleanup_targets: tuple[PlannedCleanupTarget, ...]
    deep_hint_paths: frozenset[Path]
    skipped_active_temporary_paths: tuple[Path, ...]
    breakdown_drill_dirs: frozenset[Path]


def list_temporary_profile_children(*, profile_path: Path, linux_mount_points: frozenset[Path]) -> tuple[Path, ...]:
    temporary_root = profile_path.joinpath(TEMPORARY_BROWSER_PROFILE_DIRECTORY_NAME)
    if not temporary_root.exists() and not temporary_root.is_symlink():
        return ()
    if temporary_root.is_symlink() or temporary_root.is_junction() or path_is_filesystem_boundary_with_mounts(
        path=temporary_root, linux_mount_points=linux_mount_points
    ):
        raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {temporary_root}""")
    if not temporary_root.is_dir(follow_symlinks=False):
        return ()
    try:
        return tuple(sorted(temporary_root.iterdir(), key=lambda child: child.name.casefold()))
    except OSError as error:
        raise RuntimeError(f"""Could not inspect temporary browser profiles directory {temporary_root}: {error}""") from error


def build_profile_cleanup_plan(
    *,
    browser: BrowserName,
    profile_path: Path,
    temporary_children: tuple[Path, ...],
    process_ids_by_path: dict[Path, tuple[int, ...]],
    linux_mount_points: frozenset[Path],
    deep: bool,
) -> ProfileCleanupPlan:
    cleanup_candidates: list[PlannedCleanupTarget] = []
    deep_candidates: list[Path] = []
    breakdown_drill_dirs: list[Path] = []

    match browser:
        case "chrome" | "brave" | "edge":
            _append_relative_candidates(
                base_dir=profile_path,
                relative_paths=CHROMIUM_USER_DATA_CLEANUP_PATHS,
                linux_mount_points=linux_mount_points,
                destination=cleanup_candidates,
                kind="cache",
            )
            profile_roots = _chromium_profile_roots(profile_path=profile_path, linux_mount_points=linux_mount_points)
            breakdown_drill_dirs.extend(root for root in profile_roots if root != profile_path)
            for profile_root in profile_roots:
                _append_relative_candidates(
                    base_dir=profile_root,
                    relative_paths=CHROMIUM_PROFILE_CLEANUP_PATHS,
                    linux_mount_points=linux_mount_points,
                    destination=cleanup_candidates,
                    kind="cache",
                )
                deep_candidates.extend(
                    _resolve_relative_paths(
                        base_dir=profile_root, relative_paths=CHROMIUM_DEEP_PROFILE_CLEANUP_PATHS, linux_mount_points=linux_mount_points
                    )
                )
                deep_candidates.extend(_chromium_webstorage_cache_paths(profile_root=profile_root, linux_mount_points=linux_mount_points))
                for ext_def_dir in _chromium_extension_storage_roots(profile_root=profile_root, linux_mount_points=linux_mount_points):
                    _append_relative_candidates(
                        base_dir=ext_def_dir,
                        relative_paths=CHROMIUM_EXTENSION_STORAGE_CLEANUP_PATHS,
                        linux_mount_points=linux_mount_points,
                        destination=cleanup_candidates,
                        kind="cache",
                    )
                    deep_candidates.extend(
                        _resolve_relative_paths(
                            base_dir=ext_def_dir, relative_paths=CHROMIUM_DEEP_PROFILE_CLEANUP_PATHS, linux_mount_points=linux_mount_points
                        )
                    )
        case "firefox":
            _append_relative_candidates(
                base_dir=profile_path,
                relative_paths=FIREFOX_PROFILE_CLEANUP_PATHS,
                linux_mount_points=linux_mount_points,
                destination=cleanup_candidates,
                kind="cache",
            )
            deep_candidates.extend(_firefox_deep_storage_cache_paths(profile_path=profile_path, linux_mount_points=linux_mount_points))
        case "safari":
            raise ValueError("Safari does not support StackOps browser profiles")
        case _:
            assert_never(browser)

    skipped_active_temporary_paths: list[Path] = []
    for temp_child in temporary_children:
        if len(process_ids_by_path.get(temp_child, ())) > 0:
            skipped_active_temporary_paths.append(temp_child)
        else:
            cleanup_candidates.append(PlannedCleanupTarget(path=temp_child, kind="temporary"))

    existing_deep_paths = tuple(path for path in dict.fromkeys(deep_candidates) if path.exists() or path.is_symlink())
    if deep:
        cleanup_candidates.extend(PlannedCleanupTarget(path=path, kind="site_cache") for path in existing_deep_paths)
        deep_hint_paths = frozenset[Path]()
    else:
        deep_hint_paths = frozenset(existing_deep_paths)

    existing_cleanup = _deduplicate_and_prune_targets(
        targets=tuple(target for target in cleanup_candidates if target.path.exists() or target.path.is_symlink())
    )
    return ProfileCleanupPlan(
        cleanup_targets=existing_cleanup,
        deep_hint_paths=deep_hint_paths,
        skipped_active_temporary_paths=tuple(skipped_active_temporary_paths),
        breakdown_drill_dirs=frozenset(breakdown_drill_dirs),
    )


def _append_relative_candidates(
    *,
    base_dir: Path,
    relative_paths: tuple[tuple[str, ...], ...],
    linux_mount_points: frozenset[Path],
    destination: list[PlannedCleanupTarget],
    kind: DeclutterTargetKind,
) -> None:
    for resolved_path in _resolve_relative_paths(base_dir=base_dir, relative_paths=relative_paths, linux_mount_points=linux_mount_points):
        destination.append(PlannedCleanupTarget(path=resolved_path, kind=kind))


def _resolve_relative_paths(
    *, base_dir: Path, relative_paths: tuple[tuple[str, ...], ...], linux_mount_points: frozenset[Path]
) -> tuple[Path, ...]:
    resolved: list[Path] = []
    for relative_parts in relative_paths:
        if len(relative_parts) == 1:
            resolved.append(base_dir.joinpath(relative_parts[0]))
            continue
        parent_parts = relative_parts[:-1]
        intermediate_dirs = tuple(base_dir.joinpath(*parent_parts[:index]) for index in range(1, len(parent_parts)))
        safe_parent = _safe_descend_directory(
            directory=base_dir.joinpath(*parent_parts), intermediate_directories=intermediate_dirs, linux_mount_points=linux_mount_points
        )
        if safe_parent is not None:
            resolved.append(safe_parent.joinpath(relative_parts[-1]))
    return tuple(resolved)


def _chromium_profile_roots(*, profile_path: Path, linux_mount_points: frozenset[Path]) -> list[Path]:
    profile_roots = [profile_path]
    try:
        for child in profile_path.iterdir():
            if not _is_chromium_profile_directory_name(directory_name=child.name):
                continue
            if not child.is_dir(follow_symlinks=False) or child.is_junction():
                continue
            if path_is_filesystem_boundary_with_mounts(path=child, linux_mount_points=linux_mount_points):
                raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {child}""")
            profile_roots.append(child)
    except OSError as error:
        raise RuntimeError(f"""Could not inspect browser profile directory {profile_path}: {error}""") from error
    return profile_roots


def _chromium_extension_storage_roots(*, profile_root: Path, linux_mount_points: frozenset[Path]) -> tuple[Path, ...]:
    ext_root = _safe_descend_directory(
        directory=profile_root.joinpath("Storage", "ext"),
        intermediate_directories=(profile_root.joinpath("Storage"),),
        linux_mount_points=linux_mount_points,
    )
    if ext_root is None:
        return ()
    storage_roots: list[Path] = []
    for ext_dir in _iter_safe_subdirectories(parent=ext_root, linux_mount_points=linux_mount_points, label="browser extension storage"):
        def_dir = _safe_descend_directory(directory=ext_dir.joinpath("def"), intermediate_directories=(), linux_mount_points=linux_mount_points)
        if def_dir is not None:
            storage_roots.append(def_dir)
    return tuple(storage_roots)


def _chromium_webstorage_cache_paths(*, profile_root: Path, linux_mount_points: frozenset[Path]) -> tuple[Path, ...]:
    webstorage_root = _safe_descend_directory(
        directory=profile_root.joinpath("WebStorage"), intermediate_directories=(), linux_mount_points=linux_mount_points
    )
    if webstorage_root is None:
        return ()
    return tuple(
        bucket_dir.joinpath(CHROMIUM_WEBSTORAGE_CACHE_DIR_NAME)
        for bucket_dir in _iter_safe_subdirectories(parent=webstorage_root, linux_mount_points=linux_mount_points, label="browser web storage")
    )


def _firefox_deep_storage_cache_paths(*, profile_path: Path, linux_mount_points: frozenset[Path]) -> tuple[Path, ...]:
    default_storage = _safe_descend_directory(
        directory=profile_path.joinpath("storage", "default"),
        intermediate_directories=(profile_path.joinpath("storage"),),
        linux_mount_points=linux_mount_points,
    )
    if default_storage is None:
        return ()
    return tuple(
        origin_dir.joinpath(FIREFOX_DEEP_STORAGE_CACHE_DIR_NAME)
        for origin_dir in _iter_safe_subdirectories(parent=default_storage, linux_mount_points=linux_mount_points, label="Firefox storage")
    )


def _iter_safe_subdirectories(*, parent: Path, linux_mount_points: frozenset[Path], label: str) -> tuple[Path, ...]:
    subdirectories: list[Path] = []
    try:
        for child in parent.iterdir():
            if not child.is_dir(follow_symlinks=False) or child.is_junction():
                continue
            if path_is_filesystem_boundary_with_mounts(path=child, linux_mount_points=linux_mount_points):
                raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {child}""")
            subdirectories.append(child)
    except OSError as error:
        raise RuntimeError(f"""Could not inspect {label} directory {parent}: {error}""") from error
    return tuple(subdirectories)


def _safe_descend_directory(
    *, directory: Path, intermediate_directories: tuple[Path, ...], linux_mount_points: frozenset[Path]
) -> Path | None:
    for candidate in (*intermediate_directories, directory):
        if not candidate.exists() and not candidate.is_symlink():
            return None
        if candidate.is_symlink() or candidate.is_junction() or not candidate.is_dir(follow_symlinks=False):
            return None
        if path_is_filesystem_boundary_with_mounts(path=candidate, linux_mount_points=linux_mount_points):
            raise RuntimeError(f"""Browser profile operation refuses filesystem boundary: {candidate}""")
    return directory


def _deduplicate_and_prune_targets(*, targets: tuple[PlannedCleanupTarget, ...]) -> tuple[PlannedCleanupTarget, ...]:
    unique_by_norm: dict[str, PlannedCleanupTarget] = {}
    for target in targets:
        key = os.path.normcase(os.fspath(target.path))
        if key not in unique_by_norm:
            unique_by_norm[key] = target
    ordered = sorted(unique_by_norm.values(), key=lambda target: len(target.path.parts))
    kept: list[PlannedCleanupTarget] = []
    for target in ordered:
        if any(target.path.is_relative_to(existing.path) for existing in kept):
            continue
        kept.append(target)
    return tuple(kept)


def _is_chromium_profile_directory_name(*, directory_name: str) -> bool:
    return directory_name in {"Default", "Guest Profile", "System Profile"} or directory_name.startswith("Profile ")
