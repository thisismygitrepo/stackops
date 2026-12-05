from typing import Final, Literal, TypeAlias, cast, get_args


BrowserName: TypeAlias = Literal["chrome", "brave", "edge", "firefox", "safari"]

BROWSER_NAMES: Final[tuple[BrowserName, ...]] = cast(tuple[BrowserName, ...], get_args(BrowserName))
