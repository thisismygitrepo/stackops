from dataclasses import dataclass
from typing import Literal, TypedDict


# Something the page asked for that cannot be answered, in a sentence fit to show, with the HTTP status it goes out under.
@dataclass(frozen=True)
class ToolsProblem:
    status: int
    message: str


class PortProbe(TypedDict):
    port: int
    listening: bool


# Where the port in `SshPort` was read: the server's own answer, its settings file, or nowhere because the settings name none.
type PortSource = Literal["server", "file", "standard", ""]


# The port the SSH server of this machine listens on, as well as it can be read without administrator rights, and what the command that
# moves it will meet here. `supported` is whether that command works on this system at all.
class SshPort(TypedDict):
    system: str
    supported: bool
    wsl: bool
    installed: bool
    ports: list[int]
    source: PortSource
    file: str
    unread: list[str]
    problem: Literal["", "missing", "unreadable"]
    root: bool
    firewalls: list[str]
    selinux: bool


type ExclusionKind = Literal["private", "local", "special", "public"]


# One entry of WARP's list: a range or a single address. `count` is how many addresses it holds, left out for IPv6 ranges.
class Exclusion(TypedDict):
    text: str
    single: bool
    family: int
    prefix: int
    count: int | None
    kind: ExclusionKind


# `mode` is what WARP's list means: "exclude" keeps the listed out of WARP, "include" sends only the listed through it.
class Exclusions(TypedDict):
    installed: bool
    listed: bool
    mode: Literal["exclude", "include"]
    entries: list[Exclusion]


type AddressVerdict = Literal["new", "covered", "repeated", "range", "name", "private", "invalid"]


class CheckedAddress(TypedDict):
    typed: str
    verdict: AddressVerdict
    address: str
    by: str


# What was typed, word by word, and `send`: the addresses that go to the command.
class AddressCheck(TypedDict):
    entries: list[CheckedAddress]
    send: list[str]


type Side = Literal["wsl", "windows", "linux", "macos", "other"]
type LinkStanding = Literal["linked", "missing", "elsewhere", "blocked"]


# The link between the two home folders: where it goes, the folder it would lead to and how things stand now. `problem` is why that
# folder could not be worked out.
class HomeLink(TypedDict):
    path: str
    target: str
    standing: LinkStanding
    points_at: str
    problem: str


class WslOverview(TypedDict):
    side: Side
    distribution: str
    address: str
    link: HomeLink | None
    users: list[str]
    default_user: str


class PortBinding(TypedDict):
    listen_address: str
    listen_port: int
    connect_address: str
    connect_port: int


class FirewallRule(TypedDict):
    name: str
    ports: str
    enabled: bool


# What Windows holds for WSL right now. A list that is None could not be read.
class WindowsSide(TypedDict):
    bindings: list[PortBinding] | None
    rules: list[FirewallRule] | None


class PortSpec(TypedDict):
    ok: bool
    problem: str
    parts: list[str]
    count: int
    rule: str
