from typing import Final, Literal, TypeAlias, cast, get_args


Editor: TypeAlias = Literal["hx", "nano", "code"]

EDITORS: Final[tuple[Editor, ...]] = cast(tuple[Editor, ...], get_args(Editor))
