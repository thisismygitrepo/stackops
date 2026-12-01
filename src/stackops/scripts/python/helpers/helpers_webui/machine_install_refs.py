import os
import shutil
import subprocess
from dataclasses import dataclass
from time import time
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.machine_install_constants import REFS_CACHE_SECONDS, REFS_SHOWN, REFS_TIMEOUT_SECONDS
from stackops.scripts.python.helpers.helpers_webui.machine_install_folder import newest_first

# Why there is no list: git is not installed, or the repository did not answer in time.
type RefsTrouble = Literal["", "no_git", "no_answer"]


# The branches and tags the StackOps repository has, for the box that takes one. `default_branch` is the one a clone checks out when none is
# named. `more_tags` counts the older tags left out.
class RefsView(TypedDict):
    trouble: RefsTrouble
    default_branch: str
    branches: list[str]
    tags: list[str]
    more_tags: int
    checked_at: float


# The last answer, kept between requests.
@dataclass
class RefsMemory:
    answer: RefsView | None


# Asked of the public HTTPS address whichever way the clone itself will go: it is the same repository, and this way needs no key and cannot
# stop to ask for one. Git is told not to prompt, so a network that wants a sign-in gives "no answer" in place of a question nobody sees.
def read_remote_refs(memory: RefsMemory, fresh: bool) -> RefsView:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_clone import STACKOPS_REPO_HTTPS

    known = memory.answer
    if known is not None and not fresh and time() - known["checked_at"] < REFS_CACHE_SECONDS:
        return known
    git_path = shutil.which("git")
    if git_path is None:
        return {"trouble": "no_git", "default_branch": "", "branches": [], "tags": [], "more_tags": 0, "checked_at": time()}
    try:
        answer = subprocess.run(
            [git_path, "ls-remote", "--symref", "--", STACKOPS_REPO_HTTPS, "HEAD", "refs/heads/*", "refs/tags/*"],
            capture_output=True, text=True, check=False, stdin=subprocess.DEVNULL, timeout=REFS_TIMEOUT_SECONDS,
            env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"},
        )
    except (OSError, subprocess.TimeoutExpired):
        return {"trouble": "no_answer", "default_branch": "", "branches": [], "tags": [], "more_tags": 0, "checked_at": time()}
    if answer.returncode != 0:
        return {"trouble": "no_answer", "default_branch": "", "branches": [], "tags": [], "more_tags": 0, "checked_at": time()}
    names = [line.split("\t") for line in answer.stdout.splitlines() if "\t" in line]
    default_branch = next((first.removeprefix("ref: refs/heads/") for first, second in names if second == "HEAD" and first.startswith("ref: refs/heads/")), "")
    branches = sorted(second.removeprefix("refs/heads/") for _, second in names if second.startswith("refs/heads/"))
    # An annotated tag is listed twice, the second time with a mark for the commit it points at.
    tags = {second.removeprefix("refs/tags/") for _, second in names if second.startswith("refs/tags/") and not second.endswith("^{}")}
    view: RefsView = {
        "trouble": "",
        "default_branch": default_branch,
        "branches": branches[:REFS_SHOWN],
        "tags": newest_first(tags),
        "more_tags": max(0, len(tags) - REFS_SHOWN),
        "checked_at": time(),
    }
    memory.answer = view
    return view
