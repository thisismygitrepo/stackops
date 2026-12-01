import json
import platform
import shutil
from pathlib import Path
from typing import Literal, TypedDict, cast

from stackops.scripts.python.graph.visualize.graph_paths import DEFAULT_GRAPH_PATH

SELF_GROUP_PATH = "devops self"
GRAPHVIZ_PROGRAM = "dot"

type RawNode = dict[str, object]


class OptionNote(TypedDict):
    name: str
    kind: Literal["option", "argument"]
    flags: list[str]
    help: str
    required: bool


class CommandNote(TypedDict):
    options: list[OptionNote]
    aliases: list[str]
    file: str
    callable: str


class ExportPrograms(TypedDict):
    uv: bool
    dot: bool
    uv_path: str
    uv_installer: str


class CommandsView(TypedDict):
    source_folder: str | None
    graph_file: str
    absent: list[str]
    notes: dict[str, CommandNote]
    programs: ExportPrograms


def read_option(parameter: RawNode) -> OptionNote | None:
    name = cast(str, parameter["name"])
    declared = cast(dict[str, object] | None, parameter.get("typer"))
    required = bool(parameter.get("required"))
    if declared is None:
        # A parameter the command takes without declaring how: Typer reads one that has no default as an argument, and any other as an option.
        if "Context" in cast(str, parameter.get("type") or ""):
            return None
        return {"name": name, "kind": "argument" if required else "option", "flags": [] if required else [f"""--{name.replace("_", "-")}"""], "help": "", "required": required}
    kind: Literal["option", "argument"] = "argument" if declared.get("kind") == "argument" else "option"
    flags = [*cast(list[str], declared.get("long_flags") or []), *cast(list[str], declared.get("short_flags") or [])] if kind == "option" else []
    return {"name": name, "kind": kind, "flags": flags, "help": " ".join(cast(str, declared.get("help") or "").split()), "required": required}


def read_notes(root: RawNode) -> dict[str, CommandNote]:
    notes: dict[str, CommandNote] = {}

    def visit(node: RawNode) -> None:
        if node["kind"] != "root":
            source = cast(dict[str, str], node.get("source") or {})
            signature = cast(dict[str, object], node.get("signature") or {})
            options = [read_option(parameter) for parameter in cast(list[RawNode], signature.get("parameters") or [])]
            notes[cast(str, node["fullPath"])] = {
                "options": [option for option in options if option is not None],
                "aliases": [cast(str, alias["name"]) for alias in cast(list[RawNode], node.get("aliases") or []) if alias.get("name")],
                "file": source.get("file", ""),
                "callable": source.get("callable", ""),
            }
        for child in cast(list[RawNode], node.get("children") or []):
            visit(child)

    visit(root)
    return notes


# The commands the graph lists under `devops self` that this copy of StackOps does not have. The graph is written from the source, where every
# command is declared; `cli_self.get_app` leaves some out unless StackOps runs from its source folder. It is the only group that does so.
def read_absent_commands(root: RawNode) -> list[str]:
    import typer.main

    from stackops.scripts.python.helpers.helpers_devops import cli_self

    registered = set(typer.main.get_group(cli_self.get_app()).commands)
    absent: list[str] = []

    def visit(node: RawNode) -> None:
        if node["fullPath"] == SELF_GROUP_PATH:
            absent.extend(cast(str, child["fullPath"]) for child in cast(list[RawNode], node.get("children") or []) if child["name"] not in registered)
            return
        for child in cast(list[RawNode], node.get("children") or []):
            visit(child)

    visit(root)
    return absent


# Whether the programs the exports of both explorers need are on this machine. The chart and the terminal browser are started with uv, and
# their commands do not look it up on the search path: they call the one in the home folder, as `get_uv_command` writes it for a shell, so
# that is the file whose presence says whether they can run. Graphviz is looked up on the search path a run is given, since drawing a
# written file is left to the person's own terminal.
def read_export_programs(run_path: str) -> ExportPrograms:
    from stackops.scripts.python.helpers.helpers_webui.machine_install_constants import UV_INSTALLER_POSIX, UV_INSTALLER_WINDOWS
    from stackops.utils.code import get_uv_command

    uv_path = Path(get_uv_command(platform=platform.system()).strip().removeprefix("&").strip().strip('"').replace("$HOME", str(Path.home())))
    return {
        "uv": uv_path.is_file(),
        "dot": shutil.which(GRAPHVIZ_PROGRAM, path=run_path) is not None,
        "uv_path": str(uv_path),
        "uv_installer": UV_INSTALLER_WINDOWS if platform.system() == "Windows" else UV_INSTALLER_POSIX,
    }


# What the Every command view adds to the command tree the app already holds: each command's options for the search, its other names and
# where its code is, which commands this copy lacks, and whether the programs its exports need are there.
def read_commands_view(run_path: str) -> CommandsView:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root

    root = cast(RawNode, cast(dict[str, object], json.loads(DEFAULT_GRAPH_PATH.read_text(encoding="utf-8")))["root"])
    source_folder = developer_repo_root()
    return {
        "source_folder": None if source_folder is None else str(source_folder),
        "graph_file": str(DEFAULT_GRAPH_PATH),
        "absent": read_absent_commands(root),
        "notes": read_notes(root),
        "programs": read_export_programs(run_path=run_path),
    }
