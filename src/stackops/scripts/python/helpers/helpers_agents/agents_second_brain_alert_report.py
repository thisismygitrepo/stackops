from pathlib import Path

from rich import box
from rich.console import Console
from rich.table import Table
from rich.text import Text

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_constants import ALERTS_FOLDER, STRAY_ALERTS_FILE
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import Alert


def show_second_brain_alerts(*, second_brain_root: Path, alerts: list[Alert], includes_closed: bool, has_stray_file: bool) -> None:
    console = Console()
    console.print(Text(str(second_brain_root.joinpath(ALERTS_FOLDER)), style="dim", overflow="fold"))
    if not alerts:
        console.print(Text("No alerts." if includes_closed else "No open alerts.", style="bold green"))
    else:
        severity_styles = {"high": "bold red", "medium": "yellow", "low": "dim", "": "bold red"}
        listing = Table(box=box.ROUNDED, border_style="dim", header_style="bold cyan", expand=True)
        listing.add_column("Date", no_wrap=True)
        listing.add_column("Severity", no_wrap=True)
        listing.add_column("Alert", overflow="fold", ratio=2)
        listing.add_column("To do", overflow="fold", ratio=2)
        listing.add_column("Id", overflow="fold", ratio=2)
        for alert in alerts:
            if alert.problem_code != "":
                listing.add_row(
                    alert.date or "-", Text("unreadable", style="bold red"), Text(alert.title), Text(f"""Repair the file. {alert.problem}""", style="red"),
                    Text(alert.id, style="dim"),
                )
                continue
            title = Text(alert.title) if alert.open else Text(f"""{alert.title} (closed{f" {alert.closed}" if alert.closed else ""})""", style="dim")
            listing.add_row(alert.date, Text(alert.severity, style=severity_styles[alert.severity]), title, Text(alert.action or "-"), Text(alert.id, style="dim"))
        console.print(listing)
    if has_stray_file:
        console.print(
            Text.assemble(
                (f"""{STRAY_ALERTS_FILE} is at the root of the brain again and its entries are not listed here. """, "yellow"),
                "Turn them into alert files with: ",
                ("agents second-brain init", "bold cyan"),
            )
        )
