import os
import shlex
import shutil
import sys
from pathlib import Path
from typing import Final

from stackops.utils.path_core import delete_path
from stackops.utils.source_of_truth import LINUX_INSTALL_PATH


USER_ENVIRONMENT_KEY: Final[str] = "Environment"
HWND_BROADCAST: Final[int] = 0xFFFF
WM_SETTINGCHANGE: Final[int] = 0x001A
SMTO_ABORTIFHUNG: Final[int] = 0x0002
BROADCAST_TIMEOUT_MS: Final[int] = 5000


def select_single_root_directory(extracted_path: Path) -> Path:
    if not extracted_path.is_dir():
        raise NotADirectoryError(f"""Expected an extracted directory, got: {extracted_path}""")
    children = [child for child in extracted_path.iterdir() if child.name not in {".", ".."}]
    if len(children) == 1 and children[0].is_dir():
        return children[0]
    return extracted_path


def replace_install_directory(source_dir: Path, install_root: Path, locked_hint: str) -> None:
    retired_root = install_root.with_name(f"""{install_root.name}.retired""")
    delete_path(retired_root, verbose=False)
    had_existing = install_root.exists() or install_root.is_symlink()
    if had_existing:
        try:
            install_root.rename(retired_root)
        except PermissionError as error:
            raise PermissionError(f"""Cannot replace {install_root}: {locked_hint}""") from error
    install_root.parent.mkdir(parents=True, exist_ok=True)
    try:
        shutil.copytree(source_dir, install_root, symlinks=True)
    except Exception:
        delete_path(install_root, verbose=False)
        if had_existing and retired_root.exists():
            retired_root.rename(install_root)
        raise
    delete_path(retired_root, verbose=False)


def link_unix_binary(target: Path, link_name: str) -> Path:
    if not target.is_file():
        raise FileNotFoundError(f"""Expected executable at {target}""")
    target.chmod(target.stat().st_mode | 0o111)
    link = Path(LINUX_INSTALL_PATH).joinpath(link_name)
    link.parent.mkdir(parents=True, exist_ok=True)
    link.unlink(missing_ok=True)
    link.symlink_to(target)
    print(f"""🔗 {link} -> {target}""")
    return link


def write_unix_exec_wrapper(target: Path, wrapper_name: str) -> Path:
    if not target.is_file():
        raise FileNotFoundError(f"""Expected executable at {target}""")
    target.chmod(target.stat().st_mode | 0o111)
    wrapper = Path(LINUX_INSTALL_PATH).joinpath(wrapper_name)
    wrapper.parent.mkdir(parents=True, exist_ok=True)
    wrapper.unlink(missing_ok=True)
    wrapper.write_text(f"""#!/bin/sh
exec {shlex.quote(str(target))} "$@"
""", encoding="utf-8")
    wrapper.chmod(0o755)
    print(f"""🔗 {wrapper} (exec) -> {target}""")
    return wrapper


def ensure_windows_user_path(directory: Path, prepend: bool) -> None:
    if sys.platform != "win32":
        raise RuntimeError("Windows user PATH updates are only supported on Windows.")
    import ctypes
    import winreg

    normalized_target = str(directory).rstrip("\\").casefold()
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, USER_ENVIRONMENT_KEY, 0, winreg.KEY_READ | winreg.KEY_SET_VALUE) as key:
        try:
            raw_path, _kind = winreg.QueryValueEx(key, "Path")
        except FileNotFoundError:
            raw_path = ""
        if not isinstance(raw_path, str):
            raise TypeError(f"""User PATH is not a string: {raw_path!r}""")
        entries = [entry for entry in raw_path.split(";") if entry != ""]
        if normalized_target not in [entry.rstrip("\\").casefold() for entry in entries]:
            updated_entries = [str(directory), *entries] if prepend else [*entries, str(directory)]
            winreg.SetValueEx(key, "Path", 0, winreg.REG_EXPAND_SZ, ";".join(updated_entries))
            ctypes.windll.user32.SendMessageTimeoutW(
                HWND_BROADCAST,
                WM_SETTINGCHANGE,
                0,
                "Environment",
                SMTO_ABORTIFHUNG,
                BROADCAST_TIMEOUT_MS,
                None,
            )
            action = "Prepended" if prepend else "Appended"
            print(f"""➕ {action} {directory} to the user PATH.""")

    process_entries = [entry for entry in os.environ.get("PATH", "").split(os.pathsep) if entry != ""]
    if normalized_target not in [entry.rstrip("\\").casefold() for entry in process_entries]:
        updated_process_entries = [str(directory), *process_entries] if prepend else [*process_entries, str(directory)]
        os.environ["PATH"] = os.pathsep.join(updated_process_entries)
