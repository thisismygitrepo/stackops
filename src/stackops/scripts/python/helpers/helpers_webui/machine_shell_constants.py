from typing import Final

SHELL_MAX_SESSIONS: Final[int] = 8
SHELL_SCROLLBACK_BYTES: Final[int] = 2 * 1024 * 1024
SHELL_DEFAULT_ROWS: Final[int] = 30
SHELL_DEFAULT_COLUMNS: Final[int] = 110
SHELL_STOP_GRACE_SECONDS: Final[float] = 3.0
SHELL_SHUTDOWN_JOIN_SECONDS: Final[float] = 2.0
SHELL_WINDOWS_CANDIDATES: Final[tuple[str, ...]] = ("pwsh.exe", "powershell.exe", "cmd.exe")
SHELL_POSIX_FALLBACKS: Final[tuple[str, ...]] = ("/bin/zsh", "/bin/bash", "/bin/sh")
SHELL_LOGIN_FLAG_NAMES: Final[frozenset[str]] = frozenset({"bash", "zsh", "fish", "ksh", "dash", "sh", "nu", "tcsh", "csh"})
