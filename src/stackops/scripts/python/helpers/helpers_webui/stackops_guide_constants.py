from typing import Final

README_FILE_NAME: Final[str] = "README.md"
# The pictures a readme may show from the source folder. SVG is left out: it can carry scripts.
PICTURE_MEDIA_TYPES: Final[dict[str, str]] = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}

# How long the docs address on this machine is given to answer, and how much of the answer is read to tell the docs from another program.
DOCS_PROBE_SECONDS: Final[float] = 0.6
DOCS_PROBE_BYTES: Final[int] = 8192
DOCS_GENERATOR_MARK: Final[bytes] = b'content="zensical'
DOCS_BUILT_FOLDER: Final[str] = "site"
DOCS_SOURCE_FOLDER: Final[str] = "docs"
DOCS_TOOL_NAME: Final[str] = "zensical"

# How long adding up one folder may take before the page is told "at least this much".
SIZE_WALK_SECONDS: Final[float] = 3.0
# The folder inside the settings tree that a build leaves out: the installers themselves.
SETTINGS_LEFT_OUT: Final[str] = "offline_installers"
INSTALL_SCRIPT_NAMES: Final[tuple[str, ...]] = ("install.sh", "install.ps1")
# How many installers of one folder the page is shown, newest first.
INSTALLERS_SHOWN: Final[int] = 40
