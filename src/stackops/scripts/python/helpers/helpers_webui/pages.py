from pathlib import Path
from typing import Final

WEB_ASSETS_ROOT: Final = Path(__file__).with_name("web_assets")
ENTRY_PAGE: Final = Path("bundle", "index.html")
APP_PAGE: Final = WEB_ASSETS_ROOT.joinpath(ENTRY_PAGE).read_text(encoding="utf-8")
