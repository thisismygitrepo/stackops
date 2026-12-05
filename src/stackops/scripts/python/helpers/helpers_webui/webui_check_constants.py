from typing import Final

# `devops self check-webui`: the files of its two passes, which sit beside this module.
SCRIPTS_FOLDER: Final[str] = "webui_check_scripts"
STATIC_SCRIPT: Final[str] = "static_check.mjs"
RECORDER_SCRIPT: Final[str] = "recorder.js"

# The static pass links every module in node without running it, which node offers behind this flag.
NODE_PROGRAM: Final[str] = "node"
NODE_FLAGS: Final[tuple[str, ...]] = ("--experimental-vm-modules", "--no-warnings")
STATIC_SECONDS: Final[float] = 120.0

# The browser pass drives agent-browser in a session of its own, apart from any the person has open: it keeps the session's files in the
# check's own folder (AGENT_BROWSER_SOCKET_DIR) in place of the person's ~/.agent-browser.
BROWSER_PROGRAM: Final[str] = "agent-browser"
BROWSER_SESSION: Final[str] = "check"
BROWSER_FOLDER: Final[str] = "browser"
BROWSER_FOLDER_VARIABLE: Final[str] = "AGENT_BROWSER_SOCKET_DIR"
# The check's folder holds a socket, whose whole path has to stay under about a hundred characters. The temporary folder of macOS is half
# of that already, so on POSIX systems the check's folder is made here.
SHORT_TEMPORARY_FOLDER: Final[str] = "/tmp"
# A session that the check could not close (the check was killed) ends by itself after this long.
BROWSER_IDLE_TIMEOUT: Final[str] = "5m"
BROWSER_COMMAND_SECONDS: Final[float] = 60.0
BROWSER_VIEWPORT: Final[tuple[int, int]] = (1440, 900)

# The first start on a machine can spend a while fetching the server's two packages.
SERVER_START_SECONDS: Final[float] = 120.0
SERVER_STOP_SECONDS: Final[float] = 5.0
SERVER_LINK_PATTERN: Final[str] = r"http://127\.0\.0\.1:\d+/\?token=\S+"
# What the check's server keeps of the person's environment even when it names a folder of their home: where programs are found, and where
# Windows puts temporary files.
KEPT_VARIABLES: Final[frozenset[str]] = frozenset({"PATH", "TEMP", "TMP"})
# What it never keeps: where settings, data and caches are kept when that is not the home folder's own place for them.
DROPPED_VARIABLES: Final[frozenset[str]] = frozenset({"XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"})
# The sessions and agents the person has running are not in the home folder: each multiplexer finds them through a socket. The check's
# server forgets the session the check itself was started in (variables that start like this), and looks for sockets in a folder of the
# check's own, where nothing listens, so its pages list no session and no agent of the person.
MULTIPLEXER_VARIABLE_STARTS: Final[tuple[str, ...]] = ("TMUX", "TUIOS_", "ZELLIJ", "HERDR_")
RUNTIME_FOLDER: Final[str] = "runtime"
SOCKET_FOLDER_VARIABLES: Final[tuple[str, ...]] = ("TMUX_TMPDIR", "ZELLIJ_SOCKET_DIR")
# tuios finds its daemon under the system's folder for sockets, which this names.
RUNTIME_FOLDER_VARIABLE: Final[str] = "XDG_RUNTIME_DIR"
# Windows names two folders of the home folder for settings by variables of their own. The check's server gets them under its new home.
WINDOWS_HOME_FOLDERS: Final[dict[str, tuple[str, ...]]] = {"APPDATA": ("AppData", "Roaming"), "LOCALAPPDATA": ("AppData", "Local")}
# How often the check's server looks whether the check is still there. It stops itself when it is not, so a check that was killed leaves
# no server behind.
SERVER_WATCH_SECONDS: Final[float] = 1.0

# An address counts as shown once no request is on its way and nothing on the page has changed for this long.
QUIET_MILLISECONDS: Final[int] = 300
# A loading placeholder that is still showing holds the address back for this long with nothing happening, then counts as one that never left.
PLACEHOLDER_MILLISECONDS: Final[int] = 8000
# One question to the page stays under agent-browser's own limit of about thirty seconds; a slow address is asked again until its time is up.
WAIT_MILLISECONDS: Final[int] = 12000
ADDRESS_SECONDS: Final[float] = 45.0
START_SECONDS: Final[float] = 30.0
# Links on the pages the app lists lead to views no list names (a page's tabs, the parts of a view), and are followed one step. A long list
# of items under one address (every app, every module) is sampled: this many of them are followed.
SIBLING_LINKS_FOLLOWED: Final[int] = 12
# How the app words a part that did not load, in the title of a red notice. A red notice about the machine (a program that is not installed,
# a service that is not running) is how things stand there, not a failure of the page.
LOAD_FAILURE_WORDS: Final[str] = r"didn.t (load|run)|did not (load|run|show)|could not be (read|listed|opened|checked|drawn|compared|made)|cannot be read|came back empty"

# The last result, for the view of the check: under the cache folder, as the vendor files are.
RESULT_FOLDER: Final[str] = "webui-check"
RESULT_FILE: Final[str] = "last.json"
