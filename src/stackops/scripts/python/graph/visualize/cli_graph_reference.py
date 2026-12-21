import json
import re
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.graph.visualize.cli_graph_read_only import (
    CHANGES_WITH_OPTIONS,
    READ_ONLY_COMMANDS,
    READ_ONLY_WITH_OPTIONS,
    SHELL_WITH_OPTIONS,
)
from stackops.scripts.python.graph.visualize.cli_graph_search import CliGraphSearchEntry, JsonObject, load_search_entries


class ReferenceCommand(TypedDict):
    path: str
    kind: str
    aliases: list[str]
    help: str
    readOnly: bool
    readOnlyWith: list[str]
    changesWith: list[str]
    shellWith: list[str]


ALIAS_MARK = re.compile(r"<[^<>\s]{1,3}>\s*")
SYMBOL = re.compile(r"[\u2190-\u2bff\ufe0f\U0001f000-\U0001faff]")


def plain_help(value: object) -> str:
    text = value if isinstance(value, str) else ""
    return " ".join(SYMBOL.sub("", ALIAS_MARK.sub("", text)).split())


def every_name(node: JsonObject, long_flags: tuple[str, ...]) -> list[str]:
    names: list[str] = []
    for _parameter, typer_info in typer_parameters(node=node):
        declared = typer_info.get("param_decls")
        spellings = [str(name) for name in cast(list[object], declared)] if isinstance(declared, list) else []
        if any(flag in spellings for flag in long_flags):
            names.extend(spellings)
    return names or list(long_flags)


def reference_command(entry: CliGraphSearchEntry) -> ReferenceCommand:
    node = entry.entry
    path = entry.command
    app = node.get("app")
    app_help = cast(JsonObject, app).get("help") if isinstance(app, dict) else None
    aliases = node.get("aliases")
    alias_names = [
        str(cast(JsonObject, alias)["name"]) for alias in cast(list[object], aliases) if isinstance(alias, dict) and cast(JsonObject, alias).get("name")
    ] if isinstance(aliases, list) else []
    return ReferenceCommand(
        path=path,
        kind=str(node.get("kind")),
        aliases=alias_names,
        help=plain_help(app_help or node.get("help") or node.get("doc")),
        readOnly=path in READ_ONLY_COMMANDS,
        readOnlyWith=every_name(node=node, long_flags=READ_ONLY_WITH_OPTIONS[path]) if path in READ_ONLY_WITH_OPTIONS else [],
        changesWith=every_name(node=node, long_flags=CHANGES_WITH_OPTIONS[path]) if path in CHANGES_WITH_OPTIONS else [],
        shellWith=every_name(node=node, long_flags=SHELL_WITH_OPTIONS[path]) if path in SHELL_WITH_OPTIONS else [],
    )


def typer_parameters(node: JsonObject) -> list[tuple[JsonObject, JsonObject]]:
    signature = node.get("signature")
    parameters = cast(JsonObject, signature).get("parameters") if isinstance(signature, dict) else None
    if not isinstance(parameters, list):
        return []
    found: list[tuple[JsonObject, JsonObject]] = []
    for parameter in cast(list[object], parameters):
        if isinstance(parameter, dict) and isinstance(cast(JsonObject, parameter).get("typer"), dict):
            found.append((cast(JsonObject, parameter), cast(JsonObject, cast(JsonObject, parameter)["typer"])))
    return found


def option_line(parameter: JsonObject, typer_info: JsonObject, command: ReferenceCommand) -> str:
    long_flags = typer_info.get("long_flags")
    flag = str(cast(list[object], long_flags)[0]) if isinstance(long_flags, list) and long_flags else f"""--{str(parameter.get("name")).replace("_", "-")}"""
    is_flag = parameter.get("type") == "bool"
    default = parameter.get("default")
    shown_default = (
        f""" (default {default})"""
        if not is_flag and default not in (None, "", False) and not (isinstance(default, str) and default.isupper())
        else ""
    )
    required = " (required)" if parameter.get("required") is True else ""
    mark = (
        " [read-only with this option]" if flag in command["readOnlyWith"]
        else " [changes something]" if flag in command["changesWith"]
        else " [runs a shell line]" if flag in command["shellWith"]
        else ""
    )
    return f"""  {flag}{"" if is_flag else " VALUE"}{shown_default}{required}: {plain_help(typer_info.get("help"))}{mark}"""


def command_block(entry: CliGraphSearchEntry, command: ReferenceCommand) -> list[str]:
    parameters = typer_parameters(node=entry.entry)
    arguments = [(parameter, info) for parameter, info in parameters if info.get("kind") == "argument"]
    options = [(parameter, info) for parameter, info in parameters if info.get("kind") != "argument"]
    usage = command["path"] + "".join(
        f""" {str(parameter.get("name")).upper()}""" if parameter.get("required") is True else f""" [{str(parameter.get("name")).upper()}]"""
        for parameter, _info in arguments
    )
    lines = [f"""{usage}{" [read-only]" if command["readOnly"] else ""}: {command["help"]}"""]
    lines.extend(
        f"""  {str(parameter.get("name")).upper()}: {plain_help(info.get("help"))}""" for parameter, info in arguments if plain_help(info.get("help"))
    )
    lines.extend(option_line(parameter=parameter, typer_info=info, command=command) for parameter, info in options)
    return lines


def reference_text(entries: list[CliGraphSearchEntry], version: str) -> str:
    commands = [(entry, reference_command(entry=entry)) for entry in entries]
    leaf_count = sum(1 for _entry, command in commands if command["kind"] == "command")
    lines = [
        "# StackOps command reference",
        "",
        f"""StackOps {version}: {leaf_count} commands in {len(commands) - leaf_count} groups.""",
        "Each command is one line, its path and arguments and what it does, followed by its arguments and options.",
        "An argument in CAPITALS is required, one in [BRACKETS] is optional, and an option that takes a value shows VALUE.",
        "[read-only] marks a command that changes nothing. Every other command can change this machine or remote data.",
        "The first word is the program. devops, cloud, terminal, agents, utils, fire, preview and seek are programs of their own; webui runs as `stackops webui`.",
    ]
    for entry, command in commands:
        lines.append("")
        if command["kind"] == "group":
            lines.append(f"""## {command["path"]}: {command["help"]}""")
        else:
            lines.extend(command_block(entry=entry, command=command))
    return "\n".join(lines) + "\n"


def render_reference(graph_path: Path, version: str, json_output: bool) -> str:
    entries = sorted(
        load_search_entries(graph_path=graph_path),
        key=lambda entry: tuple(
            (0 if depth == len(entry.command_tokens) - 1 and entry.entry.get("kind") == "command" else 1, token)
            for depth, token in enumerate(entry.command_tokens)
        ),
    )
    if json_output:
        return json.dumps({"version": version, "commands": [reference_command(entry=entry) for entry in entries]}, ensure_ascii=False)
    return reference_text(entries=entries, version=version)
