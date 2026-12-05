from collections.abc import MutableMapping
import json
from pathlib import Path
import re
from typing import Final, cast, get_args

import tomlkit

from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.scripts.python.helpers.helpers_agents.mcp_catalog import collect_available_mcp_names, resolve_requested_mcp_servers
from stackops.scripts.python.helpers.helpers_agents.mcp_types import MCP_INSTALL_SCOPE, McpCatalogLocation, ResolvedMcpServer
from stackops.utils.files.read import remove_c_style_comments
from stackops.utils.repos.constants import PROJECT_ROOT_REQUIREMENT


MCP_PREVIEW_SIZE_PERCENT: Final[float] = 70.0

_AGENT_VALUES: Final[tuple[AGENTS, ...]] = cast(tuple[AGENTS, ...], get_args(AGENTS))
_AUTHORIZATION_BEARER_ENV_PATTERN: Final[re.Pattern[str]] = re.compile(
    r"""^Bearer\s+\$(?:\{(?P<braced>[A-Za-z_][A-Za-z0-9_]*)\}|(?P<plain>[A-Za-z_][A-Za-z0-9_]*))$"""
)
_OZ_MCP_SUPPORTED_FIELDS: Final[frozenset[str]] = frozenset({"warp_id", "command", "args", "env", "url", "headers"})


def parse_requested_agents(raw_value: str, scope: MCP_INSTALL_SCOPE) -> tuple[AGENTS, ...]:
    if raw_value.strip() == "":
        return tuple(
            agent for agent in _AGENT_VALUES if scope == "user" or not isinstance(agent_descriptor(agent=agent).mcp.workspace_path, str)
        )

    parts = [part.strip() for part in raw_value.split(",")]
    if any(part == "" for part in parts):
        raise ValueError("Agent names must be a comma-separated list without empty entries")

    resolved_agents: list[AGENTS] = []
    seen_agents: set[str] = set()
    for part in parts:
        if part not in _AGENT_VALUES:
            raise ValueError(f"Unsupported agent: {part}. Supported agents: {', '.join(_AGENT_VALUES)}")
        if part in seen_agents:
            continue
        seen_agents.add(part)
        resolved_agents.append(part)
    return tuple(resolved_agents)


def _format_mcp_selection_preview(*, resolved_server: ResolvedMcpServer) -> str:
    definition = resolved_server["definition"]
    return json.dumps(
        {
            "type": "mcp-server",
            "name": resolved_server["name"],
            "scope": resolved_server["scope"],
            "source_path": str(resolved_server["source_path"]),
            "transport": definition["transport"],
            "command": definition["command"],
            "args": definition["args"],
            "url": definition["url"],
            "cwd": definition["cwd"],
            "enabled": definition["enabled"],
            "description": definition["description"],
            "env_keys": sorted(definition["env"]),
            "header_keys": sorted(definition["headers"]),
        },
        indent=2,
    )


def build_mcp_selection_preview_mapping(*, locations: tuple[McpCatalogLocation, ...]) -> dict[str, str]:
    available_names = collect_available_mcp_names(locations=locations)
    resolved_servers = resolve_requested_mcp_servers(requested_names=available_names, locations=locations)
    return {resolved_server["name"]: _format_mcp_selection_preview(resolved_server=resolved_server) for resolved_server in resolved_servers}


def choose_requested_mcp_names(*, locations: tuple[McpCatalogLocation, ...]) -> tuple[str, ...]:
    from stackops.utils.options_utils import tv_options

    selection_preview_mapping = build_mcp_selection_preview_mapping(locations=locations)
    selection = tv_options.choose_from_dict_with_preview(
        options_to_preview_mapping=selection_preview_mapping,
        extension="json",
        multi=True,
        preview_size_percent=MCP_PREVIEW_SIZE_PERCENT,
    )
    if len(selection) == 0:
        raise ValueError("Selection cancelled for MCP servers")
    return tuple(selection)


def resolve_agent_launch_prefix(*, agent: AGENTS, repo_root: Path | None) -> list[str]:
    if repo_root is None:
        return []
    if agent == "cline":
        cline_dir = repo_root / ".cline"
        if cline_dir.is_dir():
            return ["--config", str(cline_dir)]
    if agent == "cortex":
        cortex_mcp_path = repo_root / ".cortex" / "mcp.json"
        if cortex_mcp_path.is_file():
            configuration = _load_json_object(path=cortex_mcp_path)
            _ensure_object_member(root=configuration, key="mcpServers", path=cortex_mcp_path)
            return ["--mcp-config", json.dumps(configuration)]
    return []


def install_resolved_mcp_servers(
    *,
    agent: AGENTS,
    scope: MCP_INSTALL_SCOPE,
    resolved_servers: tuple[ResolvedMcpServer, ...],
    repo_root: Path | None,
    home_dir: Path,
) -> Path:
    path = resolve_install_path(agent=agent, scope=scope, repo_root=repo_root, home_dir=home_dir)
    agent_descriptor(agent=agent).mcp.write(path=path, scope=scope, resolved_servers=resolved_servers)
    return path


def resolve_install_path(
    *,
    agent: AGENTS,
    scope: MCP_INSTALL_SCOPE,
    repo_root: Path | None,
    home_dir: Path,
) -> Path:
    mcp = agent_descriptor(agent=agent).mcp
    if scope == "workspace":
        if repo_root is None:
            raise ValueError(f"""Workspace MCP installation requires {PROJECT_ROOT_REQUIREMENT}""")
        if isinstance(mcp.workspace_path, str):
            raise ValueError(mcp.workspace_path)
        return mcp.workspace_path(repo_root)
    return mcp.user_path(home_dir)


def _load_json_object(*, path: Path) -> dict[str, object]:
    if not path.exists():
        return {}
    if not path.is_file():
        raise ValueError(f"Config path exists but is not a file: {path}")
    raw_text = path.read_text(encoding="utf-8")
    if raw_text.strip() == "":
        return {}
    parsed: object = json.loads(remove_c_style_comments(raw_text))
    if not isinstance(parsed, dict):
        raise ValueError(f"Config file at {path} must contain a JSON object")
    return cast(dict[str, object], parsed)


def _write_json_object(*, path: Path, root: dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(root, indent=2) + "\n", encoding="utf-8")


def _ensure_object_member(*, root: dict[str, object], key: str, path: Path) -> dict[str, object]:
    existing_value = root.get(key)
    if existing_value is None:
        created_value: dict[str, object] = {}
        root[key] = created_value
        return created_value
    if not isinstance(existing_value, dict):
        raise ValueError(f"Config field '{key}' in {path} must be a JSON object")
    return cast(dict[str, object], existing_value)


def _resolved_server_to_generic_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "command": command,
            "args": list(definition["args"]),
            "enabled": definition["enabled"],
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
    else:
        url = definition["url"]
        if url is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
        entry = {
            "url": url,
            "enabled": definition["enabled"],
        }
        if len(definition["headers"]) > 0:
            entry["headers"] = dict(definition["headers"])
    if definition["description"] is not None:
        entry["description"] = definition["description"]
    return entry


def write_mcp_servers_file(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_generic_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def write_cortex_mcp_config(*, path: Path, scope: MCP_INSTALL_SCOPE, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    disabled_path = path.with_name("mcp-disabled.json")
    disabled_names: set[str] = set()
    if scope == "user" and disabled_path.exists():
        disabled_value: object = json.loads(disabled_path.read_text(encoding="utf-8"))
        if not isinstance(disabled_value, list) or not all(isinstance(name, str) for name in disabled_value):
            raise ValueError(f"""Cortex disabled MCP servers must be a JSON array of names in {disabled_path}""")
        disabled_names.update(cast(list[str], disabled_value))
    for server in resolved_servers:
        enabled = server["definition"]["enabled"]
        if scope == "workspace" and not enabled:
            raise ValueError(
                f"""Cortex stores disabled MCP servers in user configuration; install disabled server '{server['name']}' with --scope user"""
            )
        entry = _resolved_server_to_generic_entry(resolved_server=server)
        entry["type"] = server["definition"]["transport"]
        del entry["enabled"]
        entry.pop("description", None)
        mcp_servers[server["name"]] = entry
        if enabled:
            disabled_names.discard(server["name"])
        else:
            disabled_names.add(server["name"])
    _write_json_object(path=path, root=root)
    if scope == "user" and (disabled_names or disabled_path.exists()):
        disabled_path.write_text(json.dumps(sorted(disabled_names), indent=2) + "\n", encoding="utf-8")


def _load_oz_mcp_root(*, path: Path) -> dict[str, object]:
    root = _load_json_object(path=path)
    legacy_mcp_servers = root.get("mcpServers")
    if legacy_mcp_servers is None:
        return _sanitize_existing_oz_mcp_root(root=root, path=path)
    if not isinstance(legacy_mcp_servers, dict):
        raise ValueError(f"Config field 'mcpServers' in {path} must be a JSON object")
    return _sanitize_existing_oz_mcp_root(root=dict(cast(dict[str, object], legacy_mcp_servers)), path=path)


def _sanitize_existing_oz_mcp_root(*, root: dict[str, object], path: Path) -> dict[str, object]:
    sanitized_root: dict[str, object] = {}
    for server_name, raw_entry in root.items():
        if server_name.startswith("$"):
            continue
        if not isinstance(raw_entry, dict):
            raise ValueError(f"Oz MCP server '{server_name}' in {path} must be a JSON object")
        sanitized_root[server_name] = {
            field_name: field_value for field_name, field_value in raw_entry.items() if field_name in _OZ_MCP_SUPPORTED_FIELDS
        }
    return sanitized_root


def _resolved_server_to_oz_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if not definition["enabled"]:
        raise ValueError(f"""Oz --mcp cannot install disabled MCP server '{resolved_server['name']}'""")
    if definition["cwd"] is not None:
        raise ValueError(
            f"Oz MCP config for '{resolved_server['name']}' cannot include cwd because oz --mcp config files do not support it"
        )
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "command": command,
            "args": list(definition["args"]),
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        return entry

    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
    entry = {"url": url}
    if len(definition["headers"]) > 0:
        entry["headers"] = dict(definition["headers"])
    return entry


def write_oz_mcp_file(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_oz_mcp_root(path=path)
    for resolved_server in resolved_servers:
        root[resolved_server["name"]] = _resolved_server_to_oz_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def resolve_oz_mcp_config_paths(*, repo_root: Path | None, home_dir: Path) -> list[Path]:
    paths: list[Path] = []
    if repo_root is not None:
        project_path = resolve_install_path(agent="oz", scope="workspace", repo_root=repo_root, home_dir=home_dir)
        if project_path.is_file():
            paths.append(project_path)
    user_path = resolve_install_path(agent="oz", scope="user", repo_root=repo_root, home_dir=home_dir)
    if user_path.is_file():
        paths.append(user_path)
    return paths


def _resolved_server_to_muse_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["cwd"] is not None:
        raise ValueError(f"Muse MCP config for '{resolved_server['name']}' cannot include cwd because Muse stdio servers do not support it")
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "transport": "stdio",
            "command": command,
            "args": list(definition["args"]),
            "enabled": definition["enabled"],
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        return entry
    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
    entry = {"transport": "streamable_http", "url": url, "enabled": definition["enabled"]}
    if len(definition["headers"]) > 0:
        entry["headers"] = dict(definition["headers"])
    return entry


def write_muse_settings(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    if "schema_version" not in root:
        root["schema_version"] = 1
    mcp_servers = _ensure_object_member(root=root, key="mcp_servers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_muse_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def _resolved_server_to_antigravity_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {"command": command}
        if len(definition["args"]) > 0:
            entry["args"] = list(definition["args"])
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
    else:
        url = definition["url"]
        if url is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
        entry = {"serverUrl": url}
        if len(definition["headers"]) > 0:
            entry["headers"] = dict(definition["headers"])
    if not definition["enabled"]:
        entry["disabled"] = True
    return entry


def write_antigravity_mcp_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_antigravity_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def _resolved_server_to_pi_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if not definition["enabled"]:
        raise ValueError(f"""The Pi MCP installer cannot install disabled MCP server '{resolved_server['name']}'""")
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "command": command,
            "args": list(definition["args"]),
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
    else:
        url = definition["url"]
        if url is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
        entry = {"url": url}
        if len(definition["headers"]) > 0:
            entry["headers"] = dict(definition["headers"])
    return entry


def write_pi_mcp_adapter_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_pi_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def write_settings_with_mcp_servers(
    *,
    path: Path,
    resolved_servers: tuple[ResolvedMcpServer, ...],
    ensure_mcp_enabled: bool,
) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_generic_entry(resolved_server=resolved_server)
    if ensure_mcp_enabled:
        mcp_settings = _ensure_object_member(root=root, key="mcp", path=path)
        mcp_settings["enabled"] = True
    _write_json_object(path=path, root=root)


def _resolved_server_to_copilot_cli_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    tools: list[str] = ["*"] if definition["enabled"] else []
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "type": "local",
            "command": command,
            "args": list(definition["args"]),
            "tools": tools,
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
        return entry

    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
    entry = {
        "type": "http",
        "url": url,
        "tools": tools,
    }
    if len(definition["headers"]) > 0:
        entry["headers"] = dict(definition["headers"])
    return entry


def write_copilot_cli_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_copilot_cli_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def _resolved_server_to_cline_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "type": "stdio",
            "command": command,
            "args": list(definition["args"]),
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
    else:
        url = definition["url"]
        if url is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
        entry = {
            "type": "streamableHttp",
            "url": url,
        }
        if len(definition["headers"]) > 0:
            entry["headers"] = dict(definition["headers"])
    if not definition["enabled"]:
        entry["disabled"] = True
    return entry


def write_cline_mcp_settings(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp_servers = _ensure_object_member(root=root, key="mcpServers", path=path)
    for resolved_server in resolved_servers:
        mcp_servers[resolved_server["name"]] = _resolved_server_to_cline_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def _resolved_server_to_opencode_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["cwd"] is not None:
        raise ValueError(f"OpenCode MCP config does not support 'cwd' for server '{resolved_server['name']}'")
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "type": "local",
            "command": [command, *definition["args"]],
            "enabled": definition["enabled"],
        }
        if len(definition["env"]) > 0:
            entry["environment"] = dict(definition["env"])
        return entry

    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
    entry = {
        "type": "remote",
        "url": url,
        "enabled": definition["enabled"],
    }
    if len(definition["headers"]) > 0:
        entry["headers"] = dict(definition["headers"])
    return entry


def write_opencode_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp = _ensure_object_member(root=root, key="mcp", path=path)
    for resolved_server in resolved_servers:
        mcp[resolved_server["name"]] = _resolved_server_to_opencode_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def _resolved_server_to_crush_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    definition = resolved_server["definition"]
    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a command")
        entry: dict[str, object] = {
            "type": "stdio",
            "disabled": not definition["enabled"],
            "command": command,
            "args": list(definition["args"]),
        }
        if len(definition["env"]) > 0:
            entry["env"] = dict(definition["env"])
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
        return entry

    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{resolved_server['name']}' is missing a URL")
    entry = {
        "type": "http",
        "disabled": not definition["enabled"],
        "url": url,
    }
    if len(definition["headers"]) > 0:
        entry["headers"] = dict(definition["headers"])
    return entry


def write_crush_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    root = _load_json_object(path=path)
    mcp = _ensure_object_member(root=root, key="mcp", path=path)
    for resolved_server in resolved_servers:
        mcp[resolved_server["name"]] = _resolved_server_to_crush_entry(resolved_server=resolved_server)
    _write_json_object(path=path, root=root)


def write_codex_config(*, path: Path, resolved_servers: tuple[ResolvedMcpServer, ...]) -> None:
    if path.exists() and not path.is_file():
        raise ValueError(f"Config path exists but is not a file: {path}")

    document = tomlkit.parse(path.read_text(encoding="utf-8")) if path.exists() else tomlkit.document()
    raw_servers = document.setdefault("mcp_servers", tomlkit.table())
    if not isinstance(raw_servers, MutableMapping):
        raise ValueError(f"Codex MCP configuration must contain an mcp_servers table: {path}")
    servers = cast(MutableMapping[str, object], raw_servers)
    for resolved_server in resolved_servers:
        servers[resolved_server["name"]] = _resolved_server_to_codex_entry(resolved_server=resolved_server)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(tomlkit.dumps(document), encoding="utf-8")


def _resolved_server_to_codex_entry(*, resolved_server: ResolvedMcpServer) -> dict[str, object]:
    name = resolved_server["name"]
    definition = resolved_server["definition"]

    if definition["transport"] == "stdio":
        command = definition["command"]
        if command is None:
            raise ValueError(f"Resolved MCP server '{name}' is missing a command")
        entry: dict[str, object] = {"command": command, "args": definition["args"], "enabled": definition["enabled"]}
        if definition["cwd"] is not None:
            entry["cwd"] = definition["cwd"]
        if definition["env"]:
            entry["env"] = definition["env"]
        return entry

    url = definition["url"]
    if url is None:
        raise ValueError(f"Resolved MCP server '{name}' is missing a URL")
    entry = {"url": url, "enabled": definition["enabled"]}
    if definition["headers"]:
        entry["bearer_token_env_var"] = _extract_bearer_token_env_var(headers=definition["headers"], server_name=name)
    return entry


def _extract_bearer_token_env_var(*, headers: dict[str, str], server_name: str) -> str:
    if len(headers) != 1 or "Authorization" not in headers:
        raise ValueError(
            f"Codex MCP config only supports bearer-token HTTP auth. Unsupported headers for server '{server_name}': {', '.join(headers)}"
        )
    authorization_value = headers["Authorization"]
    match = _AUTHORIZATION_BEARER_ENV_PATTERN.match(authorization_value)
    if match is None:
        raise ValueError(
            f"Codex MCP config only supports Authorization headers of the form 'Bearer $ENV_VAR' for server '{server_name}'"
        )
    braced_name = match.group("braced")
    plain_name = match.group("plain")
    bearer_token_env_var = braced_name if braced_name is not None else plain_name
    if not isinstance(bearer_token_env_var, str):
        raise ValueError(f"Failed to resolve bearer token env var for server '{server_name}'")
    return bearer_token_env_var
