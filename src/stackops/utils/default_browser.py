from typing import Final, cast

from stackops.utils.schemas.config.browser_types import BrowserName
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH, read_stackops_config

BUILTIN_DEFAULT_BROWSER: Final[BrowserName] = "chrome"
DEFAULT_BROWSER_HELP: Final[str] = f"Defaults to `default_browser` in {DOTFILES_STACKOPS_CONFIG_PATH}, else {BUILTIN_DEFAULT_BROWSER}."


def resolve_browser[SupportedBrowser: BrowserName](browser: SupportedBrowser | None, supported: tuple[SupportedBrowser, ...]) -> SupportedBrowser:
    if browser is not None:
        return browser
    default_browser = read_stackops_config().get("default_browser", BUILTIN_DEFAULT_BROWSER) if DOTFILES_STACKOPS_CONFIG_PATH.exists() else BUILTIN_DEFAULT_BROWSER
    if default_browser not in supported:
        raise ValueError(f"""Default browser '{default_browser}' is not supported by this command. Pass --browser with one of: {", ".join(supported)}.""")
    return cast(SupportedBrowser, default_browser)
