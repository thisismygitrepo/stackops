import hashlib
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.vault_delete_constants import NOT_THERE, NOTHING_TICKED
from stackops.scripts.python.helpers.helpers_webui.vault_delete_model import FilePicks, SecretPick
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_store import MOVED_ON
from stackops.scripts.python.helpers.helpers_webui.vault_views import vault_sources
from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
from stackops.secrets.models import SecretsFile

BAD_REQUEST = "Send `base` as text and `files` as a list, each with its `source`, the `version` it was read in, and its `picks`."
BAD_PICK = "Each pick names a `login` and a `secret` by their places in the file, and the `keys` that go."


# What the view sends, for a plan and for the removal alike: per vault file, the secrets ticked in it by their places, each with the names of
# its ticked values. Every file is opened and checked against the version the page was shown before anything is done with any of them: a place
# only means the same secret while the file is the same.
def open_picks(body: object) -> tuple[str, list[FilePicks]] | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base_directory, files_raw = payload.get("base"), payload.get("files")
    if not isinstance(base_directory, str) or not isinstance(files_raw, list):
        return VaultProblem(status=400, message=BAD_REQUEST)
    try:
        sources = dict(vault_sources(base_directory))
    except ValueError as error:
        return VaultProblem(status=400, message=str(error))
    opened: list[FilePicks] = []
    for file_raw in cast(list[object], files_raw):
        asked = cast(dict[str, object], file_raw) if isinstance(file_raw, dict) else {}
        source, version, picks_raw = asked.get("source"), asked.get("version"), asked.get("picks")
        if not isinstance(source, str) or not isinstance(version, str) or not isinstance(picks_raw, list) or any(source == file.source for file in opened):
            return VaultProblem(status=400, message=BAD_REQUEST)
        path = sources.get(source)
        if path is None:
            return VaultProblem(status=404, message=f"""There is no vault file called {source} for this folder.""")
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != version:
            return VaultProblem(status=409, message=MOVED_ON)
        try:
            secrets_file = load_secrets_file(path)
        except SecretsSchemaError as error:
            return VaultProblem(status=422, message=str(error))
        picks = _picks(picks_raw=cast(list[object], picks_raw), secrets_file=secrets_file)
        match picks:
            case VaultProblem():
                return picks
            case _:
                if len(picks) > 0:
                    opened.append(FilePicks(source=source, path=path, secrets_file=secrets_file, picks=picks))
    return VaultProblem(status=400, message=NOTHING_TICKED) if len(opened) == 0 else (base_directory, opened)


# A secret whose every value is ticked goes as a whole, and so does one that holds no value; otherwise only the ticked values go and the
# secret stays. That is the view's own rule: the command, told to remove a secret's last value, leaves the secret behind with nothing in it.
def _picks(picks_raw: list[object], secrets_file: SecretsFile) -> tuple[SecretPick, ...] | VaultProblem:
    entries = secrets_file["entries"]
    picks: dict[tuple[int, int], SecretPick] = {}
    for pick_raw in picks_raw:
        asked = cast(dict[str, object], pick_raw) if isinstance(pick_raw, dict) else {}
        login, secret, keys_raw = asked.get("login"), asked.get("secret"), asked.get("keys")
        if not isinstance(login, int) or isinstance(login, bool) or not isinstance(secret, int) or isinstance(secret, bool) or not isinstance(keys_raw, list):
            return VaultProblem(status=400, message=BAD_PICK)
        if (login, secret) in picks or not all(isinstance(key, str) for key in cast(list[object], keys_raw)):
            return VaultProblem(status=400, message=BAD_PICK)
        if not 0 <= login < len(entries) or not 0 <= secret < len(entries[login]["secrets"]):
            return VaultProblem(status=409, message=NOT_THERE)
        held = entries[login]["secrets"][secret]["keyValues"]
        wanted = cast(list[object], keys_raw)
        if any(key not in held for key in wanted):
            return VaultProblem(status=409, message=NOT_THERE)
        keys = tuple(key for key in held if key in wanted)
        if len(keys) == 0 and len(held) > 0:
            return VaultProblem(status=400, message=BAD_PICK)
        picks[(login, secret)] = SecretPick(login=login, secret=secret, keys=keys, whole=len(keys) == len(held))
    return tuple(picks[place] for place in sorted(picks))
