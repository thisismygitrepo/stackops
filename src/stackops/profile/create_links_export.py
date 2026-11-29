from typing import Annotated, Never

import typer

from stackops.profile.linking.options import (
    CONFIG_SOURCE_LOOSE,
    CONFIG_SOURCE_MAP,
    DIRECTION_LOOSE,
    DIRECTION_MAP,
    METHOD_LOOSE,
    METHOD_MAP,
)
from stackops.profile.linking.conflict import ON_CONFLICT_LOOSE, ON_CONFLICT_MAPPER


def _exit_with_error(message: str) -> Never:
    typer.echo(typer.style("Error: ", fg=typer.colors.RED) + message)
    raise SystemExit(1)


def main_from_parser(
    direction: Annotated[
        DIRECTION_LOOSE,
        typer.Argument(..., help="Direction of sync: 'up' pushes default paths into the managed location, 'down' applies managed files back to default paths."),
    ],
    method: Annotated[METHOD_LOOSE, typer.Option(..., "--method", "-m", help="Method to use for linking files")] = "symlink",
    source: Annotated[CONFIG_SOURCE_LOOSE, typer.Option(..., "--source", "-s", help="Mapper source: library for packaged settings, user for your mappings, or all for both. A user entry replaces the library entry with the same group and name.")] = "all",
    on_conflict: Annotated[ON_CONFLICT_LOOSE, typer.Option(..., "--on-conflict", "-c", help="Action to take on conflict")] = "throw-error",
    which: Annotated[str | None, typer.Option(..., "--which", "-w", help="Items to process, comma-separated, or 'all' for every item found on this machine (an entry with no file on either side is skipped). Omit to select interactively.")] = None,
) -> None:
    """Terminology:
    UP = Config-File-Default-Path -> Self-Managed-Config-File-Path
    DOWN = Self-Managed-Config-File-Path -> Config-File-Default-Path
    For config files in the library repo, copy packaged settings first when syncing down."""
    from stackops.profile.create_links import ConfigMapper, read_mapper
    from stackops.utils.cli_utils.interaction import require_interactive

    if which is None:
        require_interactive("Select dotfile groups; supply --which GROUP or --which all")
    source_key = CONFIG_SOURCE_MAP[source]
    try:
        mapper_full = read_mapper(source=source_key)
    except (OSError, TypeError, ValueError) as exc:
        _exit_with_error(str(exc))

    if which is None:
        from stackops.utils.options_utils.tv_options import choose_from_dict_with_preview
        import pprint
        options_with_preview: dict[str, str] = {key: pprint.pformat(value, width=88, sort_dicts=True) for key, value in mapper_full.items()}
        items_chosen = choose_from_dict_with_preview(options_with_preview, extension="yaml", multi=True, preview_size_percent=75.0)
    else:
        which_stripped = which.strip()
        if which_stripped == "all":
            items_chosen = list(mapper_full.keys())
        else:
            items_chosen = [item.strip() for item in which_stripped.split(",")]
            if "" in items_chosen:
                _exit_with_error("--which contains an empty item.")
            unknown_items = [item for item in items_chosen if item not in mapper_full]
            if len(unknown_items) > 0:
                _exit_with_error(f"Unknown --which item(s): {', '.join(unknown_items)}")
    items_objects: dict[str, list[ConfigMapper]] = {item: mapper_full[item] for item in items_chosen}
    if len(items_objects) == 0:
        _exit_with_error("No valid items selected.")

    method_key = METHOD_MAP[method]
    from stackops.profile.create_links import apply_mapper

    apply_mapper(
        mapper_data=items_objects,
        on_conflict=ON_CONFLICT_MAPPER[on_conflict],
        method=method_key,
        direction=DIRECTION_MAP[direction],
        absent_entries="skip" if which is not None and which.strip() == "all" else "report",
    )
