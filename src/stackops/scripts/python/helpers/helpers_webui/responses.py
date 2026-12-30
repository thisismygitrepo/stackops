from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.catalog import CommandNode, ParameterSpec
from stackops.scripts.python.helpers.helpers_webui.field_choices import FieldChoices
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import OpenedFrom
from stackops.scripts.python.helpers.helpers_webui.runs import RunSummary


class Bootstrap(TypedDict):
    version: str
    user: str
    host: str
    platform: str
    home: str
    working_directory: str
    tree: CommandNode
    opened_from: OpenedFrom | None


class CommandDetail(TypedDict):
    path: str
    parameters: list[ParameterSpec] | None


class CommandChoices(TypedDict):
    fields: dict[str, FieldChoices]


class PathSuggestions(TypedDict):
    entries: list[str]


class Directory(TypedDict):
    path: str


class RunList(TypedDict):
    runs: list[RunSummary]
