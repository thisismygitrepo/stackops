from rich.console import Console, Group
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import (
    ACTION_WORDS,
    ACTIONS_THAT_NEED_THE_PERSON,
    CHECK_ACTION_WORDS,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instruction_models import InstructionsReport


def show_instructions_report(*, report: InstructionsReport) -> None:
    console = Console()
    needs_repair = any(item.action == "refused" for item in report.items) or any(migration.action == "failed" for migration in report.migrations)
    needs_person = needs_repair or any(item.action in ACTIONS_THAT_NEED_THE_PERSON or item.beside is not None for item in report.items)
    did_something = any(item.action not in ("unchanged", "kept", "refused") for item in report.items) or any(
        migration.action == "converted" for migration in report.migrations
    )
    if not report.applied:
        message = "Checked only, nothing was changed. " + ("A run would update this brain." if report.update_available else "This brain is up to date.")
        result_style = "red" if needs_repair else "yellow" if report.update_available or needs_person else "green"
    else:
        message = (
            "Updated what could be updated. The rest needs you, see below."
            if needs_repair
            else "Updated the Second Brain instructions."
            if did_something
            else "The Second Brain instructions are up to date."
        )
        result_style = "red" if needs_repair else "yellow" if needs_person else "green"

    details = Table.grid(padding=(0, 2))
    details.add_column(style="bold", no_wrap=True)
    details.add_column(overflow="fold")
    details.add_row("Directory", Text(str(report.root)))
    came_from = "" if report.installed_by in (None, report.stackops) else f""", last installed by {report.installed_by}"""
    details.add_row("StackOps", Text(f"""{report.stackops}{came_from}"""))
    words = ACTION_WORDS if report.applied else CHECK_ACTION_WORDS
    for item in report.items:
        item_style = "red" if item.action == "refused" else "yellow" if item.action in ACTIONS_THAT_NEED_THE_PERSON else "dim" if item.action == "unchanged" else "green"
        details.add_row(Text(item.path), Text(words[item.action], style=item_style))
    for migration in report.migrations:
        if migration.pending:
            details.add_row(Text(migration.id), Text(migration.note, style="red" if migration.action == "failed" else "green"))
    console.print(
        Panel(
            Group(Text(message, style=f"""bold {result_style}"""), Text(), details),
            title=Text("Second Brain instructions", style="bold"),
            title_align="left",
            border_style=result_style,
            padding=(0, 1),
        )
    )
    for item in report.items:
        if item.note != "":
            console.print(Text(item.note))
        elif item.action == "kept" and item.beside is not None:
            console.print(Text(f"""You changed {item.path}. The shipped text is beside it as {item.beside}. Merge what you want, then delete that file."""))
        elif item.action == "kept":
            console.print(
                Text.assemble(f"""You changed {item.path}, so it is kept. To take the shipped text instead: """, ("agents second-brain init --overwrite", "bold cyan"))
            )
