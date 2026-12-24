from pathlib import Path

from stackops.paths import DOTFILES_STACKOPS_ROOT

SECRETS_DOFILE: Path = DOTFILES_STACKOPS_ROOT.joinpath("secrets/secrets.json")
SECRETS_WRITE_LOCK_PATH: Path = Path.home().joinpath(".config/stackops/secrets/write.lock")
