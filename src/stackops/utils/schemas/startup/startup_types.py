from typing import Literal, NotRequired, TypedDict

from stackops.profile.dotfiles_constants import OsName

type StartupKind = Literal["script", "layout", "command"]
type StartupWhen = Literal["login", "boot"]
type StartupFileVersion = Literal["0.1"]


class StartupEntryConfig(TypedDict):
    kind: StartupKind
    name: str
    os: list[OsName]
    hosts: NotRequired[list[str]]
    when: StartupWhen


class StartupFile(TypedDict):
    version: StartupFileVersion
    entries: list[StartupEntryConfig]
