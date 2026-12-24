import json
from typing import Final, Literal, TypedDict, cast

from stackops.secrets.lock import LockedSecretsFile, lock_secrets_file
from stackops.secrets.models import Login, SecretsFile
from stackops.secrets.paths import SECRETS_DOFILE

WIFI_TAG: Final[str] = "wifi"


class SavedWifi(TypedDict):
    entry: str
    ssid: str
    password: str


class SaveOutcome(TypedDict):
    change: Literal["added", "replaced"]
    entry: str


class _WifiBundle(TypedDict):
    entry_index: int
    secret_index: int
    network: SavedWifi


# A saved network is a secret bundle holding `ssid` and `password`, tagged wifi on itself or on its login.
def _read_wifi_bundles() -> list[_WifiBundle]:
    from stackops.secrets.loader import SecretsSchemaError, load_secrets_file

    try:
        secrets_file = load_secrets_file(SECRETS_DOFILE)
    except SecretsSchemaError as error:
        raise RuntimeError(f"""The vault could not be read, so saved Wi-Fi networks are unknown: {error} Run `devops vault validate` for the details.""") from None
    bundles: list[_WifiBundle] = []
    for entry_index, login in enumerate(secrets_file["entries"]):
        for secret_index, secret in enumerate(login["secrets"]):
            values = secret["keyValues"]
            if (WIFI_TAG not in login.get("tags", []) and WIFI_TAG not in secret["tags"]) or "ssid" not in values or "password" not in values:
                continue
            ssid, password = values["ssid"], values["password"]
            if not isinstance(ssid, str) or not isinstance(password, str):
                raise RuntimeError(f"""Vault entry '{login["name"]}' must hold its ssid and password as text.""")
            bundles.append({"entry_index": entry_index, "secret_index": secret_index, "network": {"entry": login["name"], "ssid": ssid, "password": password}})
    return bundles


def read_saved_networks() -> list[SavedWifi]:
    if not SECRETS_DOFILE.exists():
        return []
    return [bundle["network"] for bundle in _read_wifi_bundles()]


def find_saved_network(wanted: str, saved: list[SavedWifi]) -> SavedWifi | None:
    matches = [network for network in saved if wanted in (network["entry"], network["ssid"])]
    if len(matches) > 1:
        raise RuntimeError(
            f"""{len(matches)} vault entries match '{wanted}': {", ".join(network["entry"] for network in matches)}. Keep one and remove the rest with `devops vault delete`."""
        )
    return matches[0] if len(matches) == 1 else None


def save_network(ssid: str, password: str) -> SaveOutcome:
    with lock_secrets_file(SECRETS_DOFILE) as locked:
        return _save_network(locked=locked, ssid=ssid, password=password)


def _save_network(*, locked: LockedSecretsFile, ssid: str, password: str) -> SaveOutcome:
    from stackops.secrets.writer import create_secrets_file, replace_secrets_file

    login: Login = {"name": ssid, "tags": [WIFI_TAG], "secrets": [{"name": "credentials", "tags": [], "scopes": [], "keyValues": {"ssid": ssid, "password": password}}]}
    if not SECRETS_DOFILE.exists():
        import stackops.secrets.assets as secrets_assets
        from stackops.secrets.constants import SECRETS_FILE_VERSION
        from stackops.utils.managed_files import ensure_managed_schema, get_managed_file_spec

        create_secrets_file(
            secrets_path=SECRETS_DOFILE,
            secrets_file={"$schema": f"""./{secrets_assets.SECRETS_SCHEMA_PATH_REFERENCE}""", "version": SECRETS_FILE_VERSION, "entries": [login]},
        )
        ensure_managed_schema(spec=get_managed_file_spec("secrets"), data_path=SECRETS_DOFILE)
        return {"change": "added", "entry": ssid}
    matches = [bundle for bundle in _read_wifi_bundles() if bundle["network"]["ssid"] == ssid]
    if len(matches) > 1:
        raise RuntimeError(
            f"""{len(matches)} vault entries hold '{ssid}': {", ".join(bundle["network"]["entry"] for bundle in matches)}. Keep one and remove the rest with `devops vault delete`."""
        )
    # The file is rewritten from its own JSON, so entries this command does not own stay exactly as they were written.
    secrets_file = cast(SecretsFile, json.loads(SECRETS_DOFILE.read_text(encoding="utf-8")))
    outcome: SaveOutcome
    if len(matches) == 1:
        place = matches[0]
        secrets_file["entries"][place["entry_index"]]["secrets"][place["secret_index"]]["keyValues"]["password"] = password
        outcome = {"change": "replaced", "entry": place["network"]["entry"]}
    else:
        secrets_file["entries"].append(login)
        outcome = {"change": "added", "entry": ssid}
    replace_secrets_file(locked=locked, secrets_file=secrets_file)
    return outcome
