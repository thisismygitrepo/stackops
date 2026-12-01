import fnmatch
import glob
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import SSH_CONFIG_INCLUDE_DEPTH
from stackops.scripts.python.helpers.helpers_webui.other_machines_hosts import CONFIG_LINE, CONFIG_WORD, read_ssh_hosts


# One machine of the SSH settings as the transfer view lists it. `user` and `port` are empty where the settings leave them to SSH.
class TransferMachine(TypedDict):
    name: str
    address: str
    user: str
    port: str


class SettingsBlock(TypedDict):
    patterns: list[str]
    settings: dict[str, str]


# The machines of the SSH settings, the ones the machine switcher lists, each with the user and port its settings give it. Design choice: the
# settings file is read here, as `other_machines_hosts.py` reads it for names and addresses. Asking `ssh -G` would be exact, but it answers for
# one machine at a time and a settings file can name hundreds. The machine that is picked is then asked about exactly (`cloud_transfer_remote.py`).
def read_transfer_machines() -> list[TransferMachine]:
    ssh_folder = Path.home().joinpath(".ssh")
    blocks: list[SettingsBlock] = []

    # `patterns` are the machines the file's first lines are for: every machine, or those of the block that includes the file.
    def read_file(path: Path, depth: int, patterns: list[str]) -> None:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return
        block: SettingsBlock = {"patterns": patterns, "settings": {}}
        blocks.append(block)
        for line in text.splitlines():
            parts = CONFIG_LINE.fullmatch(line.strip())
            if parts is None:
                continue
            keyword = parts.group(1).lower()
            words = [quoted or bare for quoted, bare in CONFIG_WORD.findall(parts.group(2))]
            match keyword:
                case "host" | "match":
                    # A `Match` block depends on more than the name, so it is taken to fit no machine.
                    block = {"patterns": words if keyword == "host" else [], "settings": {}}
                    blocks.append(block)
                case "user" | "port" if words:
                    block["settings"].setdefault(keyword, words[0])
                case "include" if depth < SSH_CONFIG_INCLUDE_DEPTH:
                    for word in words:
                        pattern = Path(word).expanduser()
                        for included in sorted(glob.glob(str(pattern if pattern.is_absolute() else ssh_folder.joinpath(pattern)))):
                            read_file(Path(included), depth + 1, block["patterns"])
                case _:
                    continue

    read_file(ssh_folder.joinpath("config"), 0, ["*"])

    # SSH keeps the first value it meets among the blocks that fit the name; a pattern led by `!` rules its block out.
    def setting(name: str, key: str) -> str:
        for block in blocks:
            patterns = block["patterns"]
            fits = any(fnmatch.fnmatchcase(name, pattern) for pattern in patterns if not pattern.startswith("!"))
            if key in block["settings"] and fits and not any(fnmatch.fnmatchcase(name, pattern[1:]) for pattern in patterns if pattern.startswith("!")):
                return block["settings"][key]
        return ""

    return [{"name": host["name"], "address": host["address"], "user": setting(host["name"], "user"), "port": setting(host["name"], "port")} for host in read_ssh_hosts()]
