import grp
import os
import pwd
import shlex
import subprocess
from pathlib import Path
from typing import Final


INPUT_GROUP: Final[str] = "input"
UINPUT_GROUP: Final[str] = "uinput"
UINPUT_DEVICE: Final[Path] = Path("/dev/uinput")
UINPUT_RULE_PATH: Final[Path] = Path("/etc/udev/rules.d/99-kanata-uinput.rules")
GROUP_READ_WRITE: Final[int] = 0o060


def grants_input_access(device_mode: int, device_group: str, user_groups: frozenset[str]) -> bool:
    return device_mode & GROUP_READ_WRITE == GROUP_READ_WRITE and {INPUT_GROUP, device_group} <= user_groups


def build_input_access_script(user_name: str) -> str:
    return f"""set -euo pipefail
sudo modprobe uinput
sudo groupadd --system --force {UINPUT_GROUP}
sudo tee {UINPUT_RULE_PATH} > /dev/null <<'EOF'
KERNEL=="uinput", MODE="0660", GROUP="{UINPUT_GROUP}", OPTIONS+="static_node=uinput"
EOF
sudo udevadm control --reload
sudo udevadm trigger --sysname-match=uinput
sudo udevadm settle
sudo usermod --append --groups {INPUT_GROUP},{UINPUT_GROUP} {shlex.quote(user_name)}
"""


def _user_has_input_access(user_name: str) -> bool:
    if not UINPUT_DEVICE.exists():
        return False
    device = UINPUT_DEVICE.stat()
    return grants_input_access(
        device_mode=device.st_mode,
        device_group=grp.getgrgid(device.st_gid).gr_name,
        user_groups=frozenset(group.gr_name for group in grp.getgrall() if user_name in group.gr_mem),
    )


def ensure_linux_input_access() -> None:
    if os.geteuid() == 0:
        return
    user_name = pwd.getpwuid(os.geteuid()).pw_name
    if not _user_has_input_access(user_name=user_name):
        print(f"""🔐 Giving {user_name} access to the keyboard devices and {UINPUT_DEVICE}, so kanata runs without sudo...""")
        subprocess.run(["bash", "-c", build_input_access_script(user_name=user_name)], check=True)
        if not _user_has_input_access(user_name=user_name):
            raise RuntimeError(f"""{user_name} still has no access to {UINPUT_DEVICE} after applying {UINPUT_RULE_PATH}""")
    required_groups = {grp.getgrnam(INPUT_GROUP).gr_gid, UINPUT_DEVICE.stat().st_gid}
    if not required_groups <= set(os.getgroups()):
        print("""ℹ️ Log out and back in (or reboot) before starting kanata: the new group membership only applies to new logins.""")
