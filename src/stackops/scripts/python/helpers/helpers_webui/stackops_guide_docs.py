import http.client
import platform
import tomllib
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_guide_constants import (
    DOCS_BUILT_FOLDER,
    DOCS_GENERATOR_MARK,
    DOCS_PROBE_BYTES,
    DOCS_PROBE_SECONDS,
    DOCS_SOURCE_FOLDER,
    DOCS_TOOL_NAME,
)

type PortState = Literal["free", "docs", "other"]
type Blocker = Literal["", "no_source", "no_docs", "no_uv"]


class DocsState(TypedDict):
    source: str
    blocker: Blocker
    missing: list[str]
    pages: int
    tool_ready: bool
    uv_path: str
    built_at: float | None
    port: int
    site_path: str
    port_state: PortState
    network_address: str
    online: str
    map_possible: bool
    map_files: list[str]


# What answers at the docs address on this machine: nothing, the docs, or another program that holds the port.
def _probe_port(port: int, site_path: str) -> PortState:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=DOCS_PROBE_SECONDS)
    try:
        connection.request("GET", site_path)
        body = connection.getresponse().read(DOCS_PROBE_BYTES)
    except ConnectionRefusedError:
        return "free"
    except (OSError, http.client.HTTPException):
        return "other"
    finally:
        connection.close()
    return "docs" if DOCS_GENERATOR_MARK in body else "other"


# Whether `devops self docs` can run here and what it would find, read the way the command reads it: it needs the source folder with its
# docs and their settings file, and it starts the docs tool through uv in the home folder. Nothing is started or written by this.
def read_docs_state() -> DocsState:
    from stackops.scripts.python.helpers.helpers_devops import cli_self_docs
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
    from stackops.utils.network import address as address_helper
    from stackops.utils.source_of_truth import REPO_ROOT

    windows = platform.system() == "Windows"
    uv_path = Path.home().joinpath(".local", "bin", "uv.exe" if windows else "uv")
    state: DocsState = {
        "source": "", "blocker": "no_source", "missing": [], "pages": 0, "tool_ready": False, "uv_path": str(uv_path), "built_at": None,
        "port": cli_self_docs.DOCS_PORT, "site_path": cli_self_docs.DOCS_SITE_PATH,
        "port_state": _probe_port(port=cli_self_docs.DOCS_PORT, site_path=cli_self_docs.DOCS_SITE_PATH),
        "network_address": address_helper.select_lan_ipv4(prefer_vpn=False) or "", "online": "", "map_possible": False, "map_files": [],
    }
    repo_root = developer_repo_root()
    if repo_root is None:
        return state
    docs_folder = repo_root.joinpath(DOCS_SOURCE_FOLDER)
    settings_file = repo_root.joinpath(cli_self_docs.DOCS_CONFIG_FILE_NAME)
    missing = [name for name, present in ((f"""{DOCS_SOURCE_FOLDER} folder""", docs_folder.is_dir()), (settings_file.name, settings_file.is_file())) if not present]
    built_page = repo_root.joinpath(DOCS_BUILT_FOLDER, "index.html")
    tool_path = repo_root.joinpath(".venv", "Scripts" if windows else "bin", f"""{DOCS_TOOL_NAME}.exe""" if windows else DOCS_TOOL_NAME)
    online = ""
    if settings_file.is_file():
        try:
            online = str(tomllib.loads(settings_file.read_text(encoding="utf-8")).get("project", {}).get("site_url", ""))
        except (OSError, UnicodeError, tomllib.TOMLDecodeError):
            online = ""
    return {
        **state,
        "source": str(repo_root),
        "blocker": "no_docs" if missing else "" if uv_path.is_file() else "no_uv",
        "missing": missing,
        "pages": sum(1 for _page in docs_folder.rglob("*.md")) if docs_folder.is_dir() else 0,
        "tool_ready": tool_path.is_file(),
        "built_at": built_page.stat().st_mtime if built_page.is_file() else None,
        "online": online,
        # The command map is written into the source folder, so the command only redraws it when this StackOps is installed from that folder.
        "map_possible": REPO_ROOT.resolve() == repo_root.resolve(),
        "map_files": [cli_self_docs.CLI_GRAPH_RELATIVE_PATH.as_posix(), *(spec.output_relative_path.as_posix() for spec in cli_self_docs.DOCS_ARTIFACT_SPECS)],
    }
