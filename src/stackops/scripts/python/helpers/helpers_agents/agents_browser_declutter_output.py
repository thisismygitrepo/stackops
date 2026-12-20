from collections.abc import Callable
from typing import assert_never

from rich import box
from rich.console import Console, Group, RenderableType
from rich.markup import escape
from rich.progress import BarColumn, MofNCompleteColumn, Progress, SpinnerColumn, TextColumn, TimeElapsedColumn
from rich.table import Table
from rich.text import Text

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import (
    BROWSER_PROFILE_DEEP_HINT_MIN_BYTES,
    BROWSER_PROFILE_REMAINING_REPORT_MIN_BYTES,
    BROWSER_PROFILE_TOP_ITEMS_LIMIT,
    ProfileBrowserName,
)
from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import (
    BrowserProfileDeclutterResult,
    DeclutterDeleteProgressEvent,
    DeclutterDeleteStartEvent,
    DeclutterLockWaitEvent,
    DeclutterMeasureProgressEvent,
    DeclutterProcessCheckEvent,
    DeclutterProfileDoneEvent,
    DeclutterProfileStartEvent,
    DeclutterProgressCallback,
    DeclutterProgressEvent,
    DeclutterScanProgressEvent,
)


def format_byte_size(*, byte_count: int) -> str:
    if byte_count >= 1024**3:
        return f"""{byte_count / (1024**3):,.2f} GiB"""
    if byte_count >= 1024**2:
        return f"""{byte_count / (1024**2):,.1f} MiB"""
    if byte_count >= 1024:
        return f"""{byte_count / 1024:,.1f} KiB"""
    return f"""{byte_count:,} B"""


def run_declutter_with_progress(
    *,
    console: Console,
    run_declutter: Callable[[DeclutterProgressCallback], tuple[BrowserProfileDeclutterResult, ...]],
    dry_run: bool,
) -> tuple[BrowserProfileDeclutterResult, ...]:
    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        BarColumn(),
        MofNCompleteColumn(),
        TimeElapsedColumn(),
        console=console,
        transient=True,
    ) as progress:
        overall_task = progress.add_task("Preparing browser declutter...", total=None)
        step_task = progress.add_task("", total=None, visible=False)

        def on_progress(event: DeclutterProgressEvent) -> None:
            match event:
                case DeclutterLockWaitEvent():
                    progress.update(overall_task, description="Waiting for browser launch lock...")
                case DeclutterProcessCheckEvent():
                    progress.update(
                        overall_task,
                        description=f"""Checking running {event.browser} processes ({event.profile_count} profile(s))...""",
                    )
                case DeclutterProfileStartEvent():
                    progress.update(
                        overall_task,
                        description=f"""Profiles · {escape(event.profile_name)}""",
                        total=event.profile_count,
                        completed=event.profile_index - 1,
                    )
                    progress.update(
                        step_task,
                        description=f"""{escape(event.profile_name)} · Discovering cleanup targets...""",
                        total=None,
                        completed=0,
                        visible=True,
                    )
                case DeclutterScanProgressEvent():
                    progress.update(
                        step_task,
                        description=(
                            f"""{escape(event.profile_name)} · Scanning {event.target_count} target(s) """
                            f"""({event.scanned_files:,} files · {format_byte_size(byte_count=event.scanned_bytes)})"""
                        ),
                        total=None,
                        visible=True,
                    )
                case DeclutterDeleteStartEvent():
                    progress.update(
                        step_task,
                        description=(
                            f"""{escape(event.profile_name)} · Removing {event.target_count} target(s) """
                            f"""(0 B / {format_byte_size(byte_count=event.total_bytes)})"""
                        ),
                        total=max(event.total_files, 1),
                        completed=0,
                        visible=True,
                    )
                case DeclutterDeleteProgressEvent():
                    progress.update(
                        step_task,
                        description=(
                            f"""{escape(event.profile_name)} · Removing {escape(event.current_label)} """
                            f"""({format_byte_size(byte_count=event.deleted_bytes)} / {format_byte_size(byte_count=event.total_bytes)})"""
                        ),
                        total=max(event.total_files, 1),
                        completed=event.deleted_files,
                        visible=True,
                    )
                case DeclutterMeasureProgressEvent():
                    progress.update(
                        step_task,
                        description=(
                            f"""{escape(event.profile_name)} · Measuring remaining size """
                            f"""({event.scanned_files:,} files · {format_byte_size(byte_count=event.scanned_bytes)})"""
                        ),
                        total=None,
                        visible=True,
                    )
                case DeclutterProfileDoneEvent():
                    progress.update(overall_task, completed=event.profile_index, total=event.profile_count)
                    progress.update(step_task, visible=False)
                    progress.console.print(_format_profile_done_line(result=event.result, dry_run=dry_run))
                case _:
                    assert_never(event)

        return run_declutter(on_progress)


def build_browser_declutter_summary(
    *,
    browser: ProfileBrowserName,
    results: tuple[BrowserProfileDeclutterResult, ...],
    dry_run: bool,
    deep: bool,
) -> Group:
    action_column = "Reclaimable" if dry_run else "Recovered"
    top_column = "Top reclaimable" if dry_run else "Top cleaned"
    title = (
        f"""Dry run · {browser} declutter plan · {len(results)} profile(s)"""
        if dry_run
        else f"""✓ Decluttered {browser} · {len(results)} profile(s)"""
    )
    table = Table(title=title, box=box.ROUNDED, header_style="bold cyan", show_lines=False)
    table.add_column("Profile", style="bold white")
    table.add_column("Paths", justify="right")
    table.add_column("Files", justify="right")
    table.add_column(action_column, justify="right")
    table.add_column("Before", justify="right")
    table.add_column("After", justify="right")
    table.add_column(top_column, overflow="fold")

    total_paths = 0
    total_files = 0
    total_recovered = 0
    total_before = 0
    total_after = 0
    total_deep_reclaimable = 0
    total_active_tmp = 0
    remaining_by_label: dict[str, int] = {}

    for result in results:
        total_paths += len(result.removed_paths)
        total_files += result.removed_file_count
        total_recovered += result.recovered_bytes
        total_before += result.size_before_bytes
        total_after += result.size_after_bytes
        total_deep_reclaimable += result.deep_reclaimable_bytes
        total_active_tmp += len(result.skipped_active_temporary_paths)
        for folder in result.largest_remaining:
            remaining_by_label[folder.relative_label] = remaining_by_label.get(folder.relative_label, 0) + folder.size_bytes
        recovered_cell = Text(
            format_byte_size(byte_count=result.recovered_bytes),
            style="bold green" if result.recovered_bytes > 0 else "dim",
        )
        top_items = ", ".join(
            f"""{target.relative_label} ({format_byte_size(byte_count=target.size_bytes)})"""
            for target in result.removed_targets[:BROWSER_PROFILE_TOP_ITEMS_LIMIT]
        )
        table.add_row(
            result.profile_path.name,
            f"""{len(result.removed_paths):,}""",
            f"""{result.removed_file_count:,}""",
            recovered_cell,
            format_byte_size(byte_count=result.size_before_bytes),
            format_byte_size(byte_count=result.size_after_bytes),
            Text(top_items) if top_items != "" else Text("-", style="dim"),
        )

    if len(results) > 1:
        table.add_section()
        table.add_row(
            Text("Total", style="bold cyan"),
            Text(f"""{total_paths:,}""", style="bold"),
            Text(f"""{total_files:,}""", style="bold"),
            Text(format_byte_size(byte_count=total_recovered), style="bold green" if total_recovered > 0 else "dim"),
            Text(format_byte_size(byte_count=total_before), style="bold"),
            Text(format_byte_size(byte_count=total_after), style="bold"),
            Text(""),
        )

    renderables: list[RenderableType] = [
        table,
        Text(
            f"""Profiles {"scanned" if dry_run else "decluttered"}: {len(results)} · """
            f"""Total {"reclaimable" if dry_run else "recovered"}: {format_byte_size(byte_count=total_recovered)} """
            f"""({total_files:,} files) · Remaining: {format_byte_size(byte_count=total_after)}""",
            style="bold",
        ),
    ]
    if not deep and total_deep_reclaimable >= BROWSER_PROFILE_DEEP_HINT_MIN_BYTES:
        renderables.append(
            Text(
                f"""Additional {format_byte_size(byte_count=total_deep_reclaimable)} in site CacheStorage; pass --deep to remove it too.""",
                style="yellow",
            )
        )
    if total_active_tmp > 0:
        renderables.append(
            Text(
                f"""Skipped {total_active_tmp} active .tmp copy/copies currently open in a running browser.""",
                style="dim",
            )
        )
    if total_after >= BROWSER_PROFILE_REMAINING_REPORT_MIN_BYTES and len(remaining_by_label) > 0:
        top_remaining = ", ".join(
            f"""{label} ({format_byte_size(byte_count=size_bytes)})"""
            for label, size_bytes in sorted(remaining_by_label.items(), key=lambda item: item[1], reverse=True)[:BROWSER_PROFILE_TOP_ITEMS_LIMIT]
        )
        renderables.append(Text(f"""Largest remaining: {top_remaining}""", style="dim"))
    if dry_run:
        renderables.append(Text("Dry run: nothing was deleted.", style="dim"))
    return Group(*renderables)


def _format_profile_done_line(*, result: BrowserProfileDeclutterResult, dry_run: bool) -> Text:
    marker = "•" if dry_run else "✓"
    marker_style = "cyan" if dry_run else "bold green"
    verb = "would recover" if dry_run else "recovered"
    return Text.assemble(
        (f"""{marker} """, marker_style),
        (result.profile_path.name, "bold white"),
        (f""" · {len(result.removed_paths):,} path(s) ({result.removed_file_count:,} files) · """, "dim"),
        (f"""{verb} {format_byte_size(byte_count=result.recovered_bytes)}""", "green" if result.recovered_bytes > 0 else "dim"),
        (f""" · remaining {format_byte_size(byte_count=result.size_after_bytes)}""", "dim"),
    )
