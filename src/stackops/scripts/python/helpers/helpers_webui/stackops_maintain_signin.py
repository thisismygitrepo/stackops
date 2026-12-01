import os
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_constants import DOCKER_REGISTRY_KEYS


# One secret of a vault entry, by name: the names of its values, never a value.
class SignInSecret(TypedDict):
    name: str
    keys: list[str]


# One entry of the person's vault as the image publisher could use it. `usual` says it holds a value under one of the names the build
# command looks for by itself.
class SignInEntry(TypedDict):
    name: str
    account: str
    has_username: bool
    usual: bool
    secrets: list[SignInSecret]


# The names in the person's own vault file, which is the one the build command reads its registry sign-in from. `default_name` is the entry
# the command takes when none is named and `token_keys` the value names it looks for, in its order.
class SignInList(TypedDict):
    path: str
    exists: bool
    problem: str
    default_name: str
    token_keys: list[str]
    entries: list[SignInEntry]


# Why a choice does not give one sign-in: no entry of that name, an entry without a username, no token under the names looked for, or more
# than one secret that fits.
type SignInStanding = Literal["ready", "no_file", "unreadable", "no_entry", "no_username", "no_token", "several"]


# What the build command would publish with for one choice of entry, secret and token name, as its own lookup decides. `account` is the
# entry's username, which the registry knows the images under. `registry` says where the images go: Docker Hub, or another registry that
# the entry or this server's environment names. No value of the vault is in here.
class SignInCheck(TypedDict):
    standing: SignInStanding
    entry: str
    secret: str
    token_key: str
    account: str
    registry: Literal["hub", "entry", "environment"]
    candidates: list[str]


def read_sign_in_list() -> SignInList:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_docker import DOCKER_DEFAULT_LOGIN_NAME, DOCKER_TOKEN_KEY_CANDIDATES
    from stackops.secrets.loader import SecretsSchemaError, load_secrets_file
    from stackops.secrets.paths import SECRETS_DOFILE

    listing: SignInList = {
        "path": str(SECRETS_DOFILE), "exists": SECRETS_DOFILE.is_file(), "problem": "", "default_name": DOCKER_DEFAULT_LOGIN_NAME,
        "token_keys": list(DOCKER_TOKEN_KEY_CANDIDATES), "entries": [],
    }
    if not listing["exists"]:
        return listing
    try:
        logins = load_secrets_file(SECRETS_DOFILE)["entries"]
    except (SecretsSchemaError, OSError, UnicodeDecodeError):
        # What is wrong with the file is the Vault page's to say: it reads the same file and shows the place.
        listing["problem"] = "unreadable"
        return listing
    for login in logins:
        secrets: list[SignInSecret] = [{"name": secret["name"], "keys": list(secret["keyValues"])} for secret in login["secrets"]]
        listing["entries"].append(
            {
                "name": login["name"],
                "account": login.get("accountName", ""),
                "has_username": login.get("username", "").strip() != "",
                "usual": any(key in DOCKER_TOKEN_KEY_CANDIDATES for secret in secrets for key in secret["keys"]),
                "secrets": secrets,
            }
        )
    return listing


# The choice is settled by the command's own lookup, so the page never says "ready" for something the command would refuse. When the
# lookup refuses, the names in the vault say which of its reasons it was.
def check_sign_in(name: str, account: str, secret: str, token_key: str) -> SignInCheck:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_docker import DockerCredentialError, resolve_docker_credentials

    listing = read_sign_in_list()
    wanted = name.strip() or listing["default_name"]
    check: SignInCheck = {"standing": "ready", "entry": wanted, "secret": secret.strip(), "token_key": token_key.strip(), "account": "", "registry": "hub", "candidates": []}
    if not listing["exists"] or listing["problem"] != "":
        check["standing"] = "unreadable" if listing["exists"] else "no_file"
        return check
    try:
        found = resolve_docker_credentials(
            secrets_path=None, login_name=wanted, account_name=account.strip() or None, secret_name=secret.strip() or None, secret_tags=None, scopes=None, token_key=token_key.strip() or None
        )
    except DockerCredentialError:
        entries = [entry for entry in listing["entries"] if entry["name"] == wanted and (account.strip() == "" or entry["account"] == account.strip())]
        keys = [token_key.strip()] if token_key.strip() else listing["token_keys"]
        fitting = [
            (entry, held) for entry in entries for held in entry["secrets"] if (secret.strip() == "" or held["name"] == secret.strip()) and any(key in held["keys"] for key in keys)
        ]
        if len(entries) == 0:
            check["standing"] = "no_entry"
        elif len(fitting) == 0:
            check["standing"] = "no_token"
        elif any(not entry["has_username"] for entry, _held in fitting):
            check["standing"] = "no_username"
        else:
            check["standing"] = "several"
            check["candidates"] = [f"""{entry["account"]} / {held["name"]}""" if entry["account"] else held["name"] for entry, held in fitting]
        return check
    check["secret"] = found.secret_name
    check["token_key"] = found.token_env_key
    check["account"] = found.username
    # The build script takes the first of the registry names that is set, and an entry's values go over this server's environment.
    for key in DOCKER_REGISTRY_KEYS:
        if key in found.key_values or os.environ.get(key, "") != "":
            check["registry"] = "entry" if key in found.key_values else "environment"
            break
    return check
