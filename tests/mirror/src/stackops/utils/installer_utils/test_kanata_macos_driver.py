import plistlib

import pytest

from stackops.utils.installer_utils.kanata_macos_driver import (
    KARABINER_DAEMON_EXE,
    KARABINER_DAEMON_LABEL,
    DriverAction,
    build_daemon_script,
    resolve_driver_action,
)


@pytest.mark.parametrize(
    ("installed_version", "has_karabiner_elements", "expected"),
    (
        (None, False, "install"),
        ("6.2.0", False, "install"),
        ("6.14.0", True, "update_karabiner_elements"),
        ("8.0.0", False, "keep"),
        ("9.1.0", True, "keep"),
        ("10.0.0", False, "keep"),
    ),
)
def test_resolve_driver_action(installed_version: str | None, has_karabiner_elements: bool, expected: DriverAction) -> None:
    assert resolve_driver_action(installed_version=installed_version, has_karabiner_elements=has_karabiner_elements) == expected


def test_daemon_script_embeds_a_plist_that_keeps_the_daemon_running() -> None:
    script = build_daemon_script()
    plist = plistlib.loads(script.split("<<'EOF'\n")[1].split("EOF\n")[0].encode("utf-8"))

    assert plist == {
        "Label": KARABINER_DAEMON_LABEL,
        "ProgramArguments": [str(KARABINER_DAEMON_EXE)],
        "RunAtLoad": True,
        "KeepAlive": True,
    }
