import ast
import json
import re
from collections import Counter, defaultdict
from collections.abc import Callable
from functools import cache
from pathlib import Path

FRONTEND = Path(__file__).resolve().parent
SOURCE = FRONTEND.parent / "src"
HELPERS = "stackops.scripts.python.helpers"
WEBUI = f"""{HELPERS}.helpers_webui"""
MODULES = sorted(f"""{WEBUI}.{path.stem}""" for path in SOURCE.joinpath(*WEBUI.split(".")).glob("*.py") if not path.stem.startswith("webui_check"))
PRIMITIVES = {"str": "string", "Path": "string", "date": "string", "datetime": "string", "int": "number", "float": "number", "bool": "boolean", "object": "unknown"}

type Symbol = tuple[str, str]
type Definition = ast.ClassDef | ast.expr


@cache
def parse(module: str) -> tuple[list[ast.stmt], list[ast.Call]]:
    path = SOURCE.joinpath(*module.split(".")).with_suffix(".py")
    source = path.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(path))
    statements: list[ast.stmt] = [node for node in tree.body if isinstance(node, ast.ImportFrom | ast.ClassDef | ast.TypeAlias | ast.AnnAssign | ast.Assign)]
    routes: list[ast.Call] = []
    if "Route" in source:
        routes = [node for node in ast.walk(tree) if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "Route"]
    return statements, routes


def api_routes() -> str:
    routes: defaultdict[str, set[str]] = defaultdict(set)
    for module in MODULES:
        _, calls = parse(module)
        for node in calls:
            match node.args:
                case [ast.Constant(value=str(path)), *_] if path.startswith("/api/"):
                    pass
                case [ast.JoinedStr(values=[ast.FormattedValue(), ast.Constant(value=str(suffix))]), *_] if suffix.startswith("/{name}/api/other-machines/"):
                    path = suffix.removeprefix("/{name}")
                case _:
                    continue
            methods = next((arg.value for arg in node.keywords if arg.arg == "methods"), None)
            for method in ast.literal_eval(methods) if methods else ["GET"]:
                routes[method].add(re.sub(r"\{[^}]+\}", "${string}", path))
    lines = ["export type ApiRoutes = {"]
    for method, paths in sorted(routes.items()):
        lines.append(f"""  {method}:""")
        lines.append("\n".join(f"""    | `{path}`""" for path in sorted(paths)) + ";")
    lines.extend(["};", "", "export type ApiMethod = keyof ApiRoutes;", "export type ApiPath<M extends ApiMethod> = ApiRoutes[M] | `${ApiRoutes[M]}?${string}`;"])
    return "\n".join(lines)


@cache
def declarations(module: str) -> dict[str, Definition | Symbol]:
    names: dict[str, Definition | Symbol] = {}
    statements, _ = parse(module)
    for statement in statements:
        match statement:
            case ast.ImportFrom(module=str(origin), names=items) if origin.startswith("stackops."):
                for item in items:
                    names[item.asname or item.name] = (origin, item.name)
            case ast.ClassDef(name=name):
                names[name] = statement
            case ast.TypeAlias(name=ast.Name(id=name), value=value):
                names[name] = value
            case ast.AnnAssign(target=ast.Name(id=name), annotation=ast.Name(id="TypeAlias"), value=ast.expr() as value):
                names[name] = value
            case ast.Assign(targets=[ast.Name(id=name)], value=ast.Subscript() as value):
                names[name] = value
            case ast.Assign(targets=[ast.Name(id=name)], value=ast.Call(func=ast.Name(id="NewType"), args=[_, value])):
                names[name] = value
            case _:
                pass
    return names


def is_typed_dict(module: str, node: ast.ClassDef) -> bool:
    for base in node.bases:
        if not isinstance(base, ast.Name):
            continue
        if base.id == "TypedDict":
            return True
        parent = declarations(module).get(base.id)
        origin = module
        if isinstance(parent, tuple):
            origin, name = parent
            parent = declarations(origin)[name]
        if isinstance(parent, ast.ClassDef) and is_typed_dict(origin, parent):
            return True
    return False


def wire_models() -> set[Symbol]:
    models: set[Symbol] = {
        (f"""{WEBUI}.capture""", "CaptureResult"),
        (f"""{WEBUI}.constants""", "VaultReveal"),
        (f"""{WEBUI}.run_requests""", "RunRequest"),
        (f"""{WEBUI}.run_requests""", "CaptureRequest"),
        (f"""{WEBUI}.software_versions""", "SoftwareVersion"),
        (f"""{WEBUI}.text_files""", "TextFile"),
        (f"""{WEBUI}.webui_check_model""", "CheckReport"),
        (f"""{HELPERS}.helpers_devops.routines_standing""", "RoutinesStanding"),
        (f"""{HELPERS}.helpers_devops.cloudflare_tunnel_runtime""", "ConnectorHostStatus"),
        (f"""{HELPERS}.helpers_devops.cloudflare_tunnel_runtime""", "TunnelHealth"),
        (f"""{HELPERS}.helpers_utils.environment_html""", "EnvironmentHtmlPayload"),
        (f"""{HELPERS}.helpers_agents.agents_run_prompt_catalog""", "PromptCatalog"),
        (f"""{HELPERS}.helpers_agents.agents_doctor.command""", "DoctorReportPayload"),
        (f"""{HELPERS}.helpers_agents.agents_doctor.cleanup_output""", "ResetPayload"),
        (f"""{HELPERS}.helpers_agents.agents_browser_status""", "OpenBrowserStatus"),
        (f"""{HELPERS}.helpers_agents.agents_browser_status""", "BrowserLaunchWindowsStatus"),
        (f"""{HELPERS}.helpers_agents.agents_browser_profile_inventory""", "BrowserProfileInventoryRow"),
        (f"""{HELPERS}.helpers_agents.agents_computer_status""", "ComputerStatus"),
        (f"""{HELPERS}.helpers_agents.agents_iter_models""", "IterWorkspaceStatus"),
        (f"""{HELPERS}.helpers_agents.agents_agent_ops_cache""", "AgentOpsCacheCleanResult"),
        (f"""{HELPERS}.helpers_agents.agents_doctor.hooks.models""", "HookEntry"),
        (f"""{HELPERS}.helpers_agents.agents_local.ollama""", "OllamaStatus"),
        (f"""{HELPERS}.helpers_agents.agents_local.vllm""", "VllmStatus"),
        (f"""{HELPERS}.helpers_agents.agents_local.catalog""", "CatalogModel"),
        (f"""{HELPERS}.helpers_agents.agents_local.vllm_catalog""", "VllmCatalogModel"),
        (f"""{HELPERS}.helpers_agents.agents_second_brain_records""", "UpdateFile"),
        (f"""{HELPERS}.helpers_agents.agents_second_brain_alert_store""", "AlertCounts"),
        (f"""{HELPERS}.helpers_agents.agents_second_brain_alert_file""", "Alert"),
        (f"""{HELPERS}.helpers_agents.agents_second_brain_activity""", "SecondBrainGitActivity"),
        (f"""{HELPERS}.helpers_agents.agents_second_brain_instruction_models""", "InstructionsReport"),
        (f"""{HELPERS}.helpers_agents.agents_status_models""", "StatusSnapshot"),
        (f"""{HELPERS}.helpers_devops.cli_repos_list""", "RepositoryListing"),
        (f"""{HELPERS}.helpers_devops.devops_status_constants""", "StatusLevel"),
        (f"""{HELPERS}.helpers_devops.devops_status_constants""", "StatusSection"),
        (f"""{HELPERS}.helpers_devops.devops_status_backup""", "BackupStatus"),
        (f"""{HELPERS}.helpers_devops.cli_config_dotfile_status_data""", "SyncStatus"),
        (f"""{HELPERS}.helpers_devops.cli_config_dotfile_status_data""", "Footprint"),
        ("stackops.profile.dotfiles_collect_plan", "CollectEntryPlan"),
        ("stackops.profile.linking.options", "CONFIG_SOURCE_LOOSE"),
        ("stackops.utils.machine.specs", "MachineSpecs"),
        ("stackops.utils.network.address", "PublicIpInfo"),
        ("stackops.utils.network.address", "InterfaceIPv4Address"),
        (f"""{HELPERS}.helpers_network.ssh.ssh_debug_models""", "SSHDebugResult"),
        (f"""{HELPERS}.helpers_seek.json_search""", "FileHit"),
        (f"""{HELPERS}.helpers_seek.json_search""", "TextHit"),
        ("stackops.utils.schemas.config.multiplexer_types", "SessionMultiplexer"),
        ("stackops.utils.schemas.config.local_model_types", "LocalBackend"),
        ("stackops.utils.schemas.layouts.layout_types", "TabConfig"),
        (f"""{HELPERS}.helpers_sessions._tuios_backend_models""", "WindowEntry"),
        (f"""{HELPERS}.helpers_sessions.session_trace_models""", "TracePaneState"),
        (f"""{HELPERS}.helpers_utils.clean_drive_render""", "CatalogRecord"),
        (f"""{HELPERS}.helpers_utils.clean_drive_render""", "ScanRecord"),
        ("stackops.scripts.python.terminal_summary", "AoeSessionSummary"),
        ("stackops.jobs.installer.checks.scan_overview", "InstalledAppView"),
        ("stackops.jobs.installer.checks.scan_overview", "RunView"),
    }
    for module in MODULES:
        for name, node in declarations(module).items():
            if isinstance(node, ast.ClassDef) and is_typed_dict(module, node) and name not in {"CommandSource", "LinkRequest"}:
                models.add((module, name))
    return models


def render(definition: Definition, reference: Callable[[str], str]) -> str:
    def translate(node: ast.expr) -> str:
        match node:
            case ast.Name(id=name):
                return PRIMITIVES[name] if name in PRIMITIVES else reference(name)
            case ast.Constant(value=None):
                return "null"
            case ast.Constant(value=str(name)):
                return reference(name)
            case ast.BinOp(left=left, op=ast.BitOr(), right=right):
                return f"""{translate(left)} | {translate(right)}"""
            case ast.Subscript(value=ast.Name(id="Literal"), slice=values):
                items = values.elts if isinstance(values, ast.Tuple) else [values]
                return " | ".join(json.dumps(item.value) if isinstance(item, ast.Constant) else translate(item) for item in items)
            case ast.Subscript(value=ast.Name(id="list" | "set"), slice=item):
                return f"""Array<{translate(item)}>"""
            case ast.Subscript(value=ast.Name(id="tuple"), slice=ast.Tuple(elts=[item, ast.Constant(value=value)])) if value is Ellipsis:
                return f"""Array<{translate(item)}>"""
            case ast.Subscript(value=ast.Name(id="tuple"), slice=ast.Tuple(elts=items)):
                return "[" + ", ".join(translate(item) for item in items) + "]"
            case ast.Subscript(value=ast.Name(id="dict"), slice=ast.Tuple(elts=[key, value])):
                return f"""Record<{translate(key)}, {translate(value)}>"""
            case _:
                raise ValueError(f"""Unsupported wire annotation: {ast.unparse(node)}""")

    if not isinstance(definition, ast.ClassDef):
        return translate(definition)
    bases = [translate(base) for base in definition.bases if not (isinstance(base, ast.Name) and base.id == "TypedDict")]
    partial = any(key.arg == "total" and isinstance(key.value, ast.Constant) and key.value.value is False for key in definition.keywords)
    rows: list[str] = []
    for field in definition.body:
        if not isinstance(field, ast.AnnAssign) or not isinstance(field.target, ast.Name):
            continue
        annotation = field.annotation
        optional = partial
        if isinstance(annotation, ast.Subscript) and isinstance(annotation.value, ast.Name) and annotation.value.id == "NotRequired":
            optional = True
            annotation = annotation.slice
        rows.append(f"""  {field.target.id}{"?" if optional else ""}: {translate(annotation)};""")
    return " & ".join([*bases, "{\n" + "\n".join(rows) + "\n}"])


def contracts() -> str:
    models = wire_models()
    names: dict[Symbol, str] = {}

    def describe(module: str, name: str) -> str:
        def reference(local: str) -> str:
            node = declarations(module)[local]
            symbol = node if isinstance(node, tuple) else (module, local)
            models.add(symbol)
            return names.get(symbol, local)

        definition = declarations(module)[name]
        if isinstance(definition, tuple):
            raise ValueError(f"""Expected a declaration for {module}.{name}""")
        return render(definition, reference)

    discovered: set[Symbol] = set()
    while pending := models - discovered:
        for symbol in pending:
            describe(*symbol)
            discovered.add(symbol)

    counts = Counter(name for _, name in models)
    for module, name in models:
        exported = name
        if counts[name] > 1 and module != f"""{WEBUI}.runs""":
            prefix = module.split(".")[-1].title().replace("_", "")
            exported = prefix.removesuffix(name) + name
        names[module, name] = exported

    sections = ["// Generated by webui/generate_contracts.py from the Python API models.", api_routes()]
    constants, _ = parse(f"""{WEBUI}.constants""")
    for statement in constants:
        match statement:
            case ast.AnnAssign(target=ast.Name(id="FINISHED_RUNS_KEPT"), value=ast.Constant(value=int(limit))):
                sections.append(f"""export const FINISHED_RUNS_KEPT = {limit};""")
            case _:
                pass
    for symbol, name in sorted(names.items()):
        sections.append(f"""export type {name} = {describe(*symbol)};""")
    return "\n\n".join(sections) + "\n"


if __name__ == "__main__":
    target = FRONTEND / "src" / "api" / "contracts.ts"
    target.parent.mkdir(parents=True, exist_ok=True)
    rendered = contracts()
    if not target.exists() or target.read_text(encoding="utf-8") != rendered:
        target.write_text(rendered, encoding="utf-8")
