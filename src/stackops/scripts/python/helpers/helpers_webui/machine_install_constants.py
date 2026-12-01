from typing import Final

# How long git is given to say which branches and tags the repository has. Past this the page gets "no answer" and its box takes typed text.
REFS_TIMEOUT_SECONDS: Final[float] = 8.0
# How long that answer is kept, so opening the sheet again does not ask again.
REFS_CACHE_SECONDS: Final[float] = 600.0
# How many branches and how many tags the page is given, newest tags first.
REFS_SHOWN: Final[int] = 40
# How many things inside a folder are counted before the page says "or more".
ENTRIES_COUNTED: Final[int] = 200

# uv's own installers, the ones StackOps's setup scripts run. They put uv where the install commands look for it.
UV_INSTALLER_POSIX: Final[str] = "curl -LsSf https://astral.sh/uv/install.sh | sh"
UV_INSTALLER_WINDOWS: Final[str] = '''powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"'''
