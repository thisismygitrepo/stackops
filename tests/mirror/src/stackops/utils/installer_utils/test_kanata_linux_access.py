import stat

import pytest

from stackops.utils.installer_utils.kanata_linux_access import build_input_access_script, grants_input_access


@pytest.mark.parametrize(
    ("device_mode", "device_group", "user_groups", "expected"),
    (
        (stat.S_IFCHR | 0o660, "uinput", frozenset({"input", "uinput"}), True),
        (stat.S_IFCHR | 0o660, "input", frozenset({"input"}), True),
        (stat.S_IFCHR | 0o600, "root", frozenset({"input", "uinput"}), False),
        (stat.S_IFCHR | 0o600, "uinput", frozenset({"input", "uinput"}), False),
        (stat.S_IFCHR | 0o660, "uinput", frozenset({"uinput"}), False),
        (stat.S_IFCHR | 0o660, "uinput", frozenset({"input"}), False),
    ),
)
def test_grants_input_access_needs_both_the_keyboards_and_uinput(
    device_mode: int, device_group: str, user_groups: frozenset[str], expected: bool
) -> None:
    assert grants_input_access(device_mode=device_mode, device_group=device_group, user_groups=user_groups) is expected


def test_input_access_script_changes_groups_only_after_uinput_is_available() -> None:
    script = build_input_access_script(user_name="some user")

    assert script.index("modprobe uinput") < script.index("groupadd") < script.index("udevadm trigger") < script.index("usermod")
    assert "usermod --append --groups input,uinput 'some user'" in script
