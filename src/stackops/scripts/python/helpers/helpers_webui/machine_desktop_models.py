from dataclasses import dataclass
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.novnc_assets import NovncSource

type DesktopEnvironment = Literal["virtual", "headed-x11", "headed-wayland", "headed-windows", "headed-macos", "headless"]
type DesktopSetupKind = Literal[
    "open_macos_sharing",
    "open_macos_screen_recording",
    "start_x11vnc",
    "install_x11vnc",
    "install_windows_vnc",
    "instructions",
]


class VncTarget(TypedDict):
    port: int
    display: str
    label: str
    rfb_version: str
    apple_ard: bool


class DesktopSetupAction(TypedDict):
    kind: DesktopSetupKind
    title: str
    summary: str
    button_label: str
    command: str
    steps: list[str]


class DesktopStatus(TypedDict):
    platform: str
    environment: DesktopEnvironment
    headed: bool
    has_desktop: bool
    vnc_ready: bool
    vnc_targets: list[VncTarget]
    peek_ready: bool
    peek_reason: str
    novnc_source: NovncSource
    setup: DesktopSetupAction | None
    summary: str


@dataclass(frozen=True)
class DesktopProblem:
    status: int
    message: str
