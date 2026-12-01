import os
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_init_constants import VAULT_INIT_CUSTOM
from stackops.scripts.python.helpers.helpers_webui.vault_init_git import VaultInitGit, keep_out_of_git, read_git_standing, restore_ignore_file
from stackops.scripts.python.helpers.helpers_webui.vault_init_places import VaultInitPlace, describe_place, resolve_place, starter_logins
from stackops.utils.managed_file_operations import initialize_managed_file
from stackops.utils.managed_files import get_managed_file_spec

ALREADY_THERE = "A file is already there, so nothing was created. It was left exactly as it is."


# The place as it reads from the disk once the file is written. `private` says nobody but its owner can read the new file, `git` how Git
# stands to it now, and `ignored` is the line that was added to the repository's ignore file, empty when none was.
class VaultInitCreated(TypedDict):
    place: VaultInitPlace
    private: bool
    git: VaultInitGit
    ignored: str


# One place as it stands now: what the view shows under a path the person typed, before anything is written.
def look_at_place(base_directory: str, text: str) -> VaultInitPlace | VaultProblem:
    resolved = resolve_place(base_directory=base_directory, place=VAULT_INIT_CUSTOM, text=text)
    match resolved:
        case VaultProblem():
            return resolved
        case (name, path):
            spec = get_managed_file_spec("secrets")
            return describe_place(place=name, path=path, spec=spec, starter_names=[login["name"] for login in starter_logins(spec)])


# What `devops vault init` does for a place with nothing at it: the file, started from the example, with its schema beside it. A place that
# holds anything is refused here, so nothing is ever replaced or touched. With `ignore`, a file Git would commit is first put on the
# repository's ignore list, and taken off it again if the file is then not written.
def create_at_place(body: object) -> VaultInitCreated | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, place, text, ignore = payload.get("base"), payload.get("place"), payload.get("path", ""), payload.get("ignore")
    if not isinstance(base_directory, str) or not isinstance(place, str) or not isinstance(text, str) or not isinstance(ignore, bool):
        return VaultProblem(status=400, message="`base`, `place` and `path` must be text, and `ignore` true or false.")
    resolved = resolve_place(base_directory=base_directory, place=place, text=text)
    match resolved:
        case VaultProblem():
            return resolved
        case (name, path):
            pass
    spec = get_managed_file_spec("secrets")
    starter_names = [login["name"] for login in starter_logins(spec)]
    before = describe_place(place=name, path=path, spec=spec, starter_names=starter_names)
    match before["state"]:
        case "vault" | "unreadable":
            return VaultProblem(status=409, message=ALREADY_THERE)
        case "folder":
            return VaultProblem(status=422, message=f"""{path} is a folder. Add a file name to it, such as {spec.user_path.name}.""")
        case "blocked":
            return VaultProblem(status=422, message=before["trouble"])
        case "free":
            pass
    ignoring = ignore and before["git"]["state"] == "open"
    try:
        held = keep_out_of_git(before["git"]) if ignoring else None
    except OSError as error:
        return VaultProblem(status=422, message=f"""The line that keeps the file out of Git could not be written, so nothing was created. {error}""")
    try:
        initialize_managed_file(spec=spec, data_path=path)
    except (OSError, ValueError) as error:
        if ignoring:
            restore_ignore_file(standing=before["git"], before=held)
        return VaultProblem(status=409, message=ALREADY_THERE) if isinstance(error, FileExistsError) else VaultProblem(status=422, message=f"""The vault file could not be created. {error}""")
    return {
        "place": describe_place(place=name, path=path, spec=spec, starter_names=starter_names),
        # Windows keeps who may read a file somewhere these bits do not show.
        "private": os.name == "nt" or path.stat().st_mode & 0o077 == 0,
        "git": read_git_standing(path),
        "ignored": before["git"]["line"] if ignoring else "",
    }
