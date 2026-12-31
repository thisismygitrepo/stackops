from typing import Final

from stackops.scripts.python.helpers.helpers_webui.constants import ENTRY_PAGE, WEB_ASSETS_ROOT

APP_PAGE: Final = WEB_ASSETS_ROOT.joinpath(ENTRY_PAGE).read_text(encoding="utf-8")
