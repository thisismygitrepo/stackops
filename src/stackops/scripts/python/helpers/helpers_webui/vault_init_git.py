import re
import subprocess
from pathlib import Path
from typing import Final, TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_init_constants import VAULT_INIT_GIT_TIMEOUT_SECONDS, VAULT_INIT_IGNORE_FILE, VaultInitGitState


# `root` is the top folder of the repository that holds the path. `rule_file` and `rule` say which line keeps the path out, for an ignored
# one. `line` is what would be added to the repository's ignore file to keep an open one out.
class VaultInitGit(TypedDict):
    state: VaultInitGitState
    root: str
    rule_file: str
    rule: str
    line: str


OUTSIDE_GIT: Final[VaultInitGit] = {"state": "outside", "root": "", "rule_file": "", "rule": "", "line": ""}


def _git(folder: Path, arguments: list[str]) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(["git", "-C", str(folder), *arguments], capture_output=True, text=True, check=False, timeout=VAULT_INIT_GIT_TIMEOUT_SECONDS)
    except (OSError, subprocess.TimeoutExpired):
        return None


# Whether Git would commit a file written at `path`, which need not exist yet. A machine without Git, or a folder Git refuses to read, counts
# as no repository: there is then nothing that would commit the file.
def read_git_standing(path: Path) -> VaultInitGit:
    folder = next((parent for parent in path.parents if parent.is_dir()), None)
    top = None if folder is None else _git(folder, ["rev-parse", "--show-toplevel"])
    if top is None or top.returncode != 0 or top.stdout.strip() == "":
        return OUTSIDE_GIT
    root = Path(top.stdout.strip())
    try:
        inside = path.resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return OUTSIDE_GIT
    tracked = _git(root, ["ls-files", "--error-unmatch", "--", inside])
    if tracked is not None and tracked.returncode == 0:
        return {**OUTSIDE_GIT, "state": "tracked", "root": str(root)}
    ignored = _git(root, ["check-ignore", "--verbose", "--", inside])
    # Git prints "<file>:<line number>:<pattern><tab><path>" for the rule that decides. A rule that starts with "!" lets the path back in.
    found = None if ignored is None or ignored.returncode != 0 else re.match(r"(?P<file>.*):\d+:(?P<rule>[^\t]*)\t", ignored.stdout)
    if found is not None and not found["rule"].startswith("!"):
        return {**OUTSIDE_GIT, "state": "ignored", "root": str(root), "rule_file": found["file"], "rule": found["rule"]}
    return {**OUTSIDE_GIT, "state": "open", "root": str(root), "line": f"""/{inside}"""}


# Adds the line that keeps an open path out to the repository's ignore file, and returns what the file held before (None when there was no
# file), so the change can be taken back if the vault file is then not created.
def keep_out_of_git(standing: VaultInitGit) -> str | None:
    ignore_file = Path(standing["root"]) / VAULT_INIT_IGNORE_FILE
    before = ignore_file.read_text(encoding="utf-8") if ignore_file.is_file() else None
    held = before or ""
    gap = "" if held == "" or held.endswith("\n") else "\n"
    ignore_file.write_text(f"""{held}{gap}{standing["line"]}\n""", encoding="utf-8")
    return before


def restore_ignore_file(standing: VaultInitGit, before: str | None) -> None:
    ignore_file = Path(standing["root"]) / VAULT_INIT_IGNORE_FILE
    if before is None:
        ignore_file.unlink(missing_ok=True)
    else:
        ignore_file.write_text(before, encoding="utf-8")
