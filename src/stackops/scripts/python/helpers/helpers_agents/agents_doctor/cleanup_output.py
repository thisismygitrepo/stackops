from pathlib import Path
from typing import Literal, TypedDict

from rich import box
from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from stackops.scripts.python.helpers.helpers_agents.agents_doctor.cleanup_interactive import CleanupSelection
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.cleanup_models import CleanupPlan, CleanupRemoval, CleanupResult
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.cleanup_sizes import describe_change_size
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.constants import CLEANUP_ORIGIN_LABELS
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.hooks.models import HookAgent, HookEntry, HookInventory
from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorContext, DoctorOrigin


class ResetChangePayload(TypedDict):
    path: Path
    action: Literal["remove", "edit"]


class ResetPlanPayload(TypedDict):
    entries: tuple[HookEntry, ...]
    changes: list[ResetChangePayload]
    blockers: tuple[str, ...]


class ResetPayload(TypedDict):
    applied: bool
    selection: CleanupSelection
    plan: ResetPlanPayload
    result: CleanupResult | None


def _display_path(*, path: Path, context: DoctorContext) -> str:
    for root, prefix in ((context.project_root, "."), (context.home_directory, "~")):
        if path.is_relative_to(root):
            relative = path.relative_to(root)
            return prefix if relative == Path(".") else f"""{prefix}/{relative}"""
    return str(path)


def _render_resources(*, console: Console, entries: list[HookEntry], context: DoctorContext) -> None:
    first = entries[0]
    table = Table(
        title=Text(f"""{first.agent} · {CLEANUP_ORIGIN_LABELS[first.origin]}""", style="bold cyan"),
        box=box.SIMPLE, header_style="bold", expand=True,
    )
    table.add_column("Resource", ratio=2, overflow="fold")
    table.add_column("State / action", ratio=1, overflow="fold")
    table.add_column("Source / command", ratio=3, overflow="fold")
    for entry in entries:
        action = "read-only" if entry.removal is None or entry.origin in ("admin", "system") else entry.removal.action
        resource = Text(entry.name, style="bold")
        resource.append(f"""\n{entry.event}""", style="dim")
        state = Text(entry.state, style="green" if entry.state in ("active", "configured") else "dim")
        state.append(f"""\n{action}""", style="red" if action == "read-only" else "yellow")
        source = Text(_display_path(path=entry.path, context=context), style="cyan")
        if entry.command:
            source.append(f"""\n{entry.command}""", style="dim")
        table.add_row(resource, state, source)
    console.print(table)


def cleanup_inspection_notes(
    *, plan: CleanupPlan, inventory: HookInventory, context: DoctorContext, selection: CleanupSelection
) -> tuple[str, ...]:
    notes: dict[str, None] = {}
    for diagnostic in inventory.diagnostics:
        if selection.scope not in ("all", CLEANUP_ORIGIN_LABELS[diagnostic.origin]):
            continue
        if diagnostic.severity == "error" and f"""{diagnostic.path}: {diagnostic.message}""" in plan.blockers:
            continue
        label = "Notice" if diagnostic.severity == "notice" else "Inspection error covered by whole-source reset"
        path = _display_path(path=diagnostic.path, context=context)
        notes[f"""{label}: {path}: {diagnostic.message}"""] = None
    return tuple(notes)


def render_cleanup_plan(
    *, console: Console, error_console: Console, plan: CleanupPlan, inventory: HookInventory,
    context: DoctorContext, selection: CleanupSelection, applying: bool, verbose: bool,
) -> None:
    status = "Blocked" if plan.blockers else "Ready" if plan.changes else "Nothing to reset"
    status_style = "red" if plan.blockers else "cyan" if plan.changes else "green"
    overview = Table.grid(padding=(0, 2))
    overview.add_column(style="bold", no_wrap=True)
    overview.add_column(overflow="fold")
    overview.add_row("Status", Text(f"""{status} · {len(plan.entries)} resources · {len(plan.changes)} paths""", style=status_style))
    overview.add_row("Workspace", Text(str(context.project_root)))
    overview.add_row("Selection", Text(f"""{selection.agent} · {selection.scope} · {selection.resource}"""))
    if selection.match is not None:
        overview.add_row("Match", Text(selection.match))
    if selection.scope != "user" and any(kind.strip().casefold() in ("all", "workspace") for kind in selection.resource.split(",")):
        overview.add_row("Workspace scan", Text("working directory and nested repositories" if selection.recursive else "working directory and direct child repositories"))
    console.print(Panel(overview, title="Depoison · Apply" if applying else "Depoison · Preview", border_style=status_style))

    grouped: dict[tuple[HookAgent, DoctorOrigin], list[HookEntry]] = {}
    for entry in plan.entries:
        grouped.setdefault((entry.agent, entry.origin), []).append(entry)
    if plan.changes and not plan.blockers:
        sizes: dict[Path, str] = {}
        if verbose:
            with console.status("Measuring paths..."):
                sizes = {change.path: describe_change_size(change=change) for change in plan.changes}
        changes = Table(title="Planned changes", box=box.SIMPLE, header_style="bold cyan", expand=True)
        changes.add_column("Action", style="yellow")
        if verbose:
            changes.add_column("Size", justify="right", no_wrap=True)
        changes.add_column("Path", overflow="fold", ratio=1)
        for change in sorted(plan.changes, key=lambda item: str(item.path)):
            cells = [Text("Delete" if isinstance(change, CleanupRemoval) else "Edit configuration")]
            if verbose:
                cells.append(Text(sizes[change.path]))
            cells.append(Text(_display_path(path=change.path, context=context)))
            changes.add_row(*cells)
        changes.caption = "Deletes are permanent and nothing is backed up; edits rewrite the configuration in place."
        console.print(changes)
    elif not plan.blockers:
        console.print("[dim]No matching resources need changes.[/dim]")

    if verbose:
        for _group, entries in sorted(grouped.items()):
            _render_resources(console=console, entries=entries, context=context)
    elif plan.entries:
        console.print("[dim]Use --verbose to show path sizes, resource names, states, commands, and sources.[/dim]")

    notes = cleanup_inspection_notes(plan=plan, inventory=inventory, context=context, selection=selection)
    if notes:
        console.print(Panel(Text("\n".join(notes)), title="Inspection notes", border_style="yellow"))
    if plan.blockers:
        error_console.print(Panel(
            Text("\n".join(f"""• {blocker}""" for blocker in plan.blockers)),
            title="Blocked: reset cannot proceed", border_style="red",
        ))


def render_cleanup_result(*, console: Console, result: CleanupResult) -> None:
    summary = Text(f"""Reset {len(result.changed_paths)} path(s).""", style="bold green")
    if result.changed_paths:
        summary.append("\nRestart the agent to load the reset configuration.", style="default")
    console.print(Panel(summary, title="Reset complete", border_style="green"))
