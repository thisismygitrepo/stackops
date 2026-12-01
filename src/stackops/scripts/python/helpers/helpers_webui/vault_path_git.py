import re
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_path_constants import VaultPathGitState

# What `git check-ignore -v` prints before the path: the file a rule is in, its line there, and the rule as written.
_IGNORE_SOURCE = re.compile(r"^(.*):(\d+):(.*)$")
# The signs that mean something other than themselves in a line of .gitignore.
_IGNORE_SIGNS = re.compile(r"([*?\[\]\\])")
IGNORE_FILE_NAME = ".gitignore"


# How git stands to the file a place leads to. `root` is the top folder of the repository the file is in. `rule` is the line that makes git
# leave it out, in `rule_file` at `rule_line`. `line` is what "keep it out of git" would add to the repository's .gitignore.
# `remotes` are the names of the places the repository is pushed to, never their addresses.
class VaultPathGit(TypedDict):
    state: VaultPathGitState
    root: str
    rule: str
    rule_file: str
    rule_line: int
    line: str
    remotes: list[str]


def describe_git(path: Path) -> VaultPathGit:
    from git import InvalidGitRepositoryError, Repo

    outside: VaultPathGit = {"state": "outside", "root": "", "rule": "", "rule_file": "", "rule_line": 0, "line": "", "remotes": []}
    # Git is asked about the file itself, not a link to it, and from the nearest folder that exists, so a place with nothing in it yet is
    # answered as well: what would become of a file created there.
    real = path.resolve()
    folder = next((parent for parent in real.parents if parent.is_dir()), None)
    if folder is None:
        return outside
    try:
        repo = Repo(folder, search_parent_directories=True)
    except InvalidGitRepositoryError:
        return outside
    with repo:
        if repo.working_tree_dir is None:
            return outside
        root = Path(repo.working_tree_dir).resolve()
        relative = real.relative_to(root).as_posix()
        found: VaultPathGit = {**outside, "root": str(root), "line": f"""/{_IGNORE_SIGNS.sub(r"\\\1", relative)}""", "remotes": [remote.name for remote in repo.remotes]}
        kept, _, _ = repo.git.ls_files("--error-unmatch", "--", relative, with_extended_output=True, with_exceptions=False)
        if kept == 0:
            return {**found, "state": "tracked"}
        status, said, _ = repo.git.check_ignore("-v", "--", relative, with_extended_output=True, with_exceptions=False)
    match status:
        case 0:
            source = _IGNORE_SOURCE.match(said.partition("\t")[0])
            if source is None:
                return {**found, "state": "ignored"}
            rule_file = Path(source.group(1))
            return {**found, "state": "ignored", "rule": source.group(3), "rule_file": str(rule_file if rule_file.is_absolute() else root / rule_file), "rule_line": int(source.group(2))}
        case 1:
            return {**found, "state": "exposed"}
        case _:
            return {**found, "state": "unknown"}


# Adds the file to the .gitignore at the top of its repository, creating that file where there is none. Only for a file git would otherwise
# take with the next commit of everything: one it already keeps has to be taken out of the repository first, which this does not do.
def keep_out_of_git(path: Path) -> VaultPathGit | VaultProblem:
    git = describe_git(path)
    match git["state"]:
        case "exposed":
            ignore_path = Path(git["root"]) / IGNORE_FILE_NAME
            try:
                content = ignore_path.read_text(encoding="utf-8") if ignore_path.is_file() else ""
                ignore_path.write_text(f"""{content}{"" if content == "" or content.endswith("\n") else "\n"}{git["line"]}\n""", encoding="utf-8")
            except OSError as error:
                return VaultProblem(status=422, message=f"""The project's {IGNORE_FILE_NAME} could not be written. {error}""")
            return describe_git(path)
        case "tracked":
            return VaultProblem(status=409, message="Git already keeps this file, so a line in .gitignore would change nothing. It has to be taken out of the repository first.")
        case "ignored":
            return VaultProblem(status=409, message="Git already leaves this file out. The page is reading the places again.")
        case "outside" | "unknown":
            return VaultProblem(status=409, message="This file is not in a git repository that could be asked to leave it out.")
