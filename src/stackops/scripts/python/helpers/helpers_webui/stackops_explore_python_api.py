import json
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.stackops_explore_commands import ExportPrograms, read_export_programs

type RawNode = dict[str, object]


class ApiEntry(TypedDict):
    name: str
    kind: str
    help: str
    doc: str
    signature: str
    file: str
    line: int | None
    module: str
    owner: str
    pages: list[str]


class ModuleReason(TypedDict):
    whole: bool
    named: list[str]
    pages: list[str]


class ShippedList(TypedDict):
    entries: int
    modules: int
    missing: list[str]
    gone: list[str]


class ApiSummary(TypedDict):
    live: bool
    entries: int
    modules: int
    behind: int


class ApiView(TypedDict):
    live: bool
    source_folder: str | None
    shipped_file: str
    shipped: ShippedList | None
    rules: list[str]
    entries: list[ApiEntry]
    reasons: dict[str, ModuleReason]
    programs: ExportPrograms


MODULE_KINDS = ("module", "package")


# Whether the list can be read afresh from the code and the docs, by the rule the commands themselves follow (`resolve_python_api_graph_path`):
# the graph module sits in a source tree that has its API docs. An installed package has neither, and reads the file shipped with it.
def reads_live() -> bool:
    from stackops.scripts.python.graph.python_api_graph import BUNDLED_GRAPH_PATH, DOCS_API_ROOT, SRC_ROOT

    return BUNDLED_GRAPH_PATH.is_relative_to(SRC_ROOT) and DOCS_API_ROOT.is_dir()


def read_shipped_root() -> RawNode:
    from stackops.scripts.python.graph.python_api_graph import BUNDLED_GRAPH_PATH

    return cast(RawNode, cast(dict[str, object], json.loads(BUNDLED_GRAPH_PATH.read_text(encoding="utf-8")))["root"])


# The graph the commands work on: built from the code and the docs where that can be done, without writing anything, else the shipped file.
def read_root(live: bool) -> RawNode:
    from stackops.scripts.python.graph.python_api_graph import REPO_ROOT, build_python_api_graph

    return cast(RawNode, build_python_api_graph(repo_root=REPO_ROOT)["root"]) if live else read_shipped_root()


def flatten(root: RawNode) -> list[ApiEntry]:
    entries: list[ApiEntry] = []

    def visit(node: RawNode, owner: str, module: str) -> None:
        name = cast(str, node.get("qualified_name") or "")
        kind = cast(str, node.get("kind") or "")
        holder = name if kind in MODULE_KINDS else module
        if kind != "root" and name:
            source = cast(dict[str, object], node.get("source") or {})
            signature = cast(dict[str, object], node.get("signature") or {})
            line = source.get("line")
            entries.append(
                {
                    "name": name,
                    "kind": kind,
                    "help": cast(str, node.get("help") or ""),
                    "doc": cast(str, node.get("doc") or ""),
                    "signature": cast(str, signature.get("text") or ""),
                    "file": cast(str, source.get("file") or ""),
                    "line": line if isinstance(line, int) else None,
                    "module": holder,
                    "owner": owner,
                    "pages": cast(list[str], source.get("docs_pages") or []),
                }
            )
        for child in cast(list[RawNode], node.get("children") or []):
            visit(child, "" if kind == "root" else name, holder)

    visit(root, "", "")
    return entries


def compare_shipped(live_names: set[str]) -> ShippedList:
    shipped = flatten(read_shipped_root())
    shipped_names = {entry["name"] for entry in shipped}
    return {
        "entries": len(shipped),
        "modules": sum(1 for entry in shipped if entry["kind"] in MODULE_KINDS and entry["file"]),
        "missing": sorted(live_names - shipped_names),
        "gone": sorted(shipped_names - live_names),
    }


def read_rules() -> list[str]:
    from stackops.scripts.python.graph.visualize.python_api_graph_app import _filter_explanation  # pyright: ignore[reportPrivateUsage]

    return [line.removeprefix("- ").strip() for line in _filter_explanation().splitlines() if line.startswith("- ")]


def read_reasons() -> dict[str, ModuleReason]:
    from stackops.scripts.python.graph.python_api_graph import REPO_ROOT, collect_api_module_selections

    return {
        module: {"whole": selection.include_all, "named": sorted(selection.explicit_names), "pages": sorted(selection.docs_pages)}
        for module, selection in collect_api_module_selections(repo_root=REPO_ROOT).items()
    }


# What the Python API view shows: every entry of the graph as one flat list, why each module is in it, the rules in the command's own words,
# how the file shipped with StackOps compares with what the code offers now, and whether the programs its exports need are there.
def read_api_view(run_path: str) -> ApiView:
    from stackops.scripts.python.graph.python_api_graph import BUNDLED_GRAPH_PATH, REPO_ROOT

    live = reads_live()
    entries = flatten(read_root(live))
    return {
        "live": live,
        "source_folder": str(REPO_ROOT) if live else None,
        "shipped_file": str(BUNDLED_GRAPH_PATH),
        "shipped": compare_shipped({entry["name"] for entry in entries}) if live else None,
        "rules": read_rules(),
        "entries": entries,
        "reasons": read_reasons() if live else {},
        "programs": read_export_programs(run_path=run_path),
    }


# A few numbers for the card on the page's overview, counted the way the view counts: an entry is something to import, not a module.
def read_api_summary() -> ApiSummary:
    live = reads_live()
    entries = flatten(read_root(live))
    members = [entry["name"] for entry in entries if entry["kind"] not in MODULE_KINDS]
    behind = 0
    if live:
        compared = compare_shipped({entry["name"] for entry in entries})
        missing = set(compared["missing"])
        behind = sum(1 for name in members if name in missing) + len(compared["gone"])
    return {"live": live, "entries": len(members), "modules": sum(1 for entry in entries if entry["kind"] in MODULE_KINDS and entry["file"]), "behind": behind}
