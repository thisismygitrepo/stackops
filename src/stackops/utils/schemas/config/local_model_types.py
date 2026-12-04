from typing import Final, Literal, TypeAlias, cast, get_args


LocalBackend: TypeAlias = Literal["ollama", "vllm"]

LOCAL_BACKENDS: Final[tuple[LocalBackend, ...]] = cast(tuple[LocalBackend, ...], get_args(LocalBackend))
