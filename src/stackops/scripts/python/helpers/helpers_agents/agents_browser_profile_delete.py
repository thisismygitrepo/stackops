from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor, as_completed
import os
from pathlib import Path
import stat
import sys

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import BROWSER_PROFILE_PROGRESS_BATCH_SIZE


def remove_path_with_progress(
    *,
    path: Path,
    executor: ThreadPoolExecutor | None,
    on_files_removed: Callable[[int], None] | None,
) -> None:
    try:
        if path.is_junction():
            _remove_empty_directory(directory_path=os.fspath(path))
            if on_files_removed is not None:
                on_files_removed(1)
            return
        if path.is_symlink():
            _remove_symlink(entry_path=os.fspath(path))
            if on_files_removed is not None:
                on_files_removed(1)
            return
        if not path.is_dir():
            _unlink_file(file_path=os.fspath(path))
            if on_files_removed is not None:
                on_files_removed(1)
            return
        _remove_directory_tree(root_path=os.fspath(path), executor=executor, on_files_removed=on_files_removed)
    except OSError as error:
        raise RuntimeError(f"""Could not remove browser profile data at {path}: {error}""") from error


def _remove_directory_tree(
    *,
    root_path: str,
    executor: ThreadPoolExecutor | None,
    on_files_removed: Callable[[int], None] | None,
) -> None:
    pending_dirs: list[str] = [root_path]
    dirs_to_remove: list[str] = []
    while len(pending_dirs) > 0:
        current_dir = pending_dirs.pop()
        dirs_to_remove.append(current_dir)
        files_to_unlink: list[str] = []
        symlinks_to_remove: list[str] = []
        junctions_to_remove: list[str] = []
        with os.scandir(current_dir) as entries:
            for entry in entries:
                if entry.is_junction():
                    junctions_to_remove.append(entry.path)
                elif entry.is_symlink():
                    symlinks_to_remove.append(entry.path)
                elif entry.is_dir(follow_symlinks=False):
                    pending_dirs.append(entry.path)
                else:
                    files_to_unlink.append(entry.path)
        _unlink_files_in_batches(file_paths=files_to_unlink, executor=executor, on_files_removed=on_files_removed)
        for symlink_path in symlinks_to_remove:
            _remove_symlink(entry_path=symlink_path)
        for junction_path in junctions_to_remove:
            _remove_empty_directory(directory_path=junction_path)
        special_removed = len(symlinks_to_remove) + len(junctions_to_remove)
        if special_removed > 0 and on_files_removed is not None:
            on_files_removed(special_removed)
    for directory_path in reversed(dirs_to_remove):
        _remove_empty_directory(directory_path=directory_path)


def _unlink_files_in_batches(
    *,
    file_paths: list[str],
    executor: ThreadPoolExecutor | None,
    on_files_removed: Callable[[int], None] | None,
) -> None:
    if len(file_paths) == 0:
        return
    if executor is None or len(file_paths) < BROWSER_PROFILE_PROGRESS_BATCH_SIZE:
        for file_path in file_paths:
            _unlink_file(file_path=file_path)
        if on_files_removed is not None:
            on_files_removed(len(file_paths))
        return
    batches = [
        tuple(file_paths[start : start + BROWSER_PROFILE_PROGRESS_BATCH_SIZE])
        for start in range(0, len(file_paths), BROWSER_PROFILE_PROGRESS_BATCH_SIZE)
    ]
    futures: dict[Future[None], int] = {executor.submit(_unlink_file_batch, file_paths=batch): len(batch) for batch in batches}
    try:
        for future in as_completed(futures):
            future.result()
            if on_files_removed is not None:
                on_files_removed(futures[future])
    except BaseException:
        for future in futures:
            future.cancel()
        raise


def _unlink_file_batch(*, file_paths: tuple[str, ...]) -> None:
    for file_path in file_paths:
        _unlink_file(file_path=file_path)


def _unlink_file(*, file_path: str) -> None:
    try:
        os.unlink(file_path)
    except PermissionError:
        _make_path_writable(target_path=file_path)
        os.unlink(file_path)


def _remove_symlink(*, entry_path: str) -> None:
    try:
        os.unlink(entry_path)
    except PermissionError:
        if sys.platform == "win32" and os.path.isdir(entry_path):
            _remove_empty_directory(directory_path=entry_path)
            return
        _make_path_writable(target_path=entry_path)
        os.unlink(entry_path)


def _remove_empty_directory(*, directory_path: str) -> None:
    try:
        os.rmdir(directory_path)
    except PermissionError:
        _make_path_writable(target_path=directory_path)
        os.rmdir(directory_path)


def _make_path_writable(*, target_path: str) -> None:
    parent_path = os.path.dirname(target_path)
    if parent_path != "":
        try:
            os.chmod(parent_path, stat.S_IRWXU)
        except OSError:
            pass
    os.chmod(target_path, stat.S_IRWXU)
