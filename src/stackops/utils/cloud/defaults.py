from typing import Final, TypedDict

from stackops.utils.cloud.encryption import EncryptionMode
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH, read_stackops_config

BUILTIN_DEFAULT_CLOUD_ROOT: Final[str] = "myhome"
DEFAULT_CLOUD_ROOT_HELP: Final[str] = f"Defaults to `default_cloud_root` in {DOTFILES_STACKOPS_CONFIG_PATH}, else {BUILTIN_DEFAULT_CLOUD_ROOT}."
DEFAULT_CLOUD_ENCRYPTION_HELP: Final[str] = f"Without a password, defaults to `default_cloud_encryption` in {DOTFILES_STACKOPS_CONFIG_PATH}, else plaintext."


class CloudConfig(TypedDict, total=True):
    cloud: str
    root: str
    rel2home: bool
    pwd: str | None
    encryption: EncryptionMode | None
    os_specific: bool
    zip: bool
    share: bool
    overwrite: bool


def read_default_cloud_config() -> CloudConfig:
    return {
        "cloud": "mycloud101",
        "root": BUILTIN_DEFAULT_CLOUD_ROOT,
        "rel2home": False,
        "pwd": None,
        "encryption": None,
        "os_specific": False,
        "zip": False,
        "share": False,
        "overwrite": False,
    }


def resolve_cloud_root(root: str | None) -> str:
    if root is not None:
        return root
    if not DOTFILES_STACKOPS_CONFIG_PATH.exists():
        return BUILTIN_DEFAULT_CLOUD_ROOT
    return read_stackops_config().get("default_cloud_root", BUILTIN_DEFAULT_CLOUD_ROOT)


def read_default_cloud_encryption() -> EncryptionMode | None:
    if not DOTFILES_STACKOPS_CONFIG_PATH.exists():
        return None
    return read_stackops_config().get("default_cloud_encryption")
