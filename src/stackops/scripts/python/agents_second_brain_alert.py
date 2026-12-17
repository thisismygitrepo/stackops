import sys
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

import typer
from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import SECOND_BRAIN_PATH_HELP


def add(
    title: Annotated[str, typer.Argument(help="What happened, in a few words.")],
    body_file: Annotated[str, typer.Option("--body-file", "-b", help="File that holds the description. The default, -, reads it from standard input.")] = "-",
    severity: Annotated[Literal["low", "medium", "high"], typer.Option("--severity", "-s", help="How bad it is.")] = "medium",
    action: Annotated[str, typer.Option("--action", "-a", help="The one thing the person must do.")] = "",
    agent: Annotated[str, typer.Option("--agent", "-g", help="The agent that records the alert.")] = "",
    session: Annotated[str, typer.Option("--session", "-i", help="That agent's session ID, so the person can follow up.")] = "",
    day: Annotated[str | None, typer.Option("--date", "-d", help="Day it happened, as YYYY-MM-DD. Defaults to today.")] = None,
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import is_real_day
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import write_new_alert
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_constants import AGENT_STORED_LABEL
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_records import known_agent
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    alert_day = date.today().isoformat() if day is None else day.strip()
    if not is_real_day(text=alert_day):
        raise typer.BadParameter(f"""{alert_day} is not a day written as YYYY-MM-DD.""", param_hint="--date")
    if title.strip() == "":
        raise typer.BadParameter("The title is empty.", param_hint="TITLE")
    second_brain_root = resolve_second_brain_root(path=path)
    if not second_brain_root.is_dir():
        raise typer.BadParameter(f"""Second Brain directory is not available: {second_brain_root}""", param_hint="--path")
    try:
        body = sys.stdin.read() if body_file == "-" else Path(body_file).expanduser().read_bytes().decode("utf-8")
        if body.strip() == "":
            raise typer.BadParameter("The description is empty. Say what happened, where copies remain and what was done.", param_hint="--body-file")
        recording_agent = known_agent(label=agent.strip())
        alert_path = write_new_alert(
            second_brain_root=second_brain_root, title=title.strip(), day=alert_day, severity=severity, status="open", closed="",
            agent=agent.strip() if recording_agent is None else AGENT_STORED_LABEL[recording_agent],
            session=session.strip(), action=action.strip(), body=body,
        )
    except (OSError, UnicodeDecodeError) as error:
        typer.echo(f"""Could not record the alert: {error}""", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(alert_path.relative_to(second_brain_root).as_posix())


def close(
    alert_id: Annotated[str, typer.Argument(help="The alert's id: its file name without .md.")],
    day: Annotated[str | None, typer.Option("--date", "-d", help="Day it was dealt with, as YYYY-MM-DD. Defaults to today.")] = None,
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
) -> None:
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_file import CloseRefusal, is_real_day
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import close_alert_file
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    closed_day = date.today().isoformat() if day is None else day.strip()
    if not is_real_day(text=closed_day):
        raise typer.BadParameter(f"""{closed_day} is not a day written as YYYY-MM-DD.""", param_hint="--date")
    second_brain_root = resolve_second_brain_root(path=path)
    if not second_brain_root.is_dir():
        raise typer.BadParameter(f"""Second Brain directory is not available: {second_brain_root}""", param_hint="--path")
    try:
        closed = close_alert_file(second_brain_root=second_brain_root, alert_id=alert_id, day=closed_day)
    except OSError as error:
        typer.echo(f"""Could not close the alert: {error}""", err=True)
        raise typer.Exit(code=1) from error
    match closed:
        case CloseRefusal():
            typer.echo(closed.message, err=True)
            raise typer.Exit(code=1)
        case Path():
            typer.echo(f"""Closed {closed.relative_to(second_brain_root).as_posix()} on {closed_day}.""")


def list_alerts(
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the alerts as JSON.")] = False,
    include_closed: Annotated[bool, typer.Option("--all", "-a", help="Also list the closed alerts.")] = False,
    path: Annotated[Path | None, typer.Option("--path", "-p", help=SECOND_BRAIN_PATH_HELP)] = None,
) -> None:
    from dataclasses import asdict

    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_constants import STRAY_ALERTS_FILE
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_store import read_alerts
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_root import resolve_second_brain_root

    second_brain_root = resolve_second_brain_root(path=path)
    if not second_brain_root.is_dir():
        raise typer.BadParameter(f"""Second Brain directory is not available: {second_brain_root}""", param_hint="--path")
    try:
        alerts = [alert for alert in read_alerts(second_brain_root=second_brain_root) if include_closed or alert.open]
        has_stray_file = second_brain_root.joinpath(STRAY_ALERTS_FILE).is_file()
    except OSError as error:
        typer.echo(f"""Could not read the alerts: {error}""", err=True)
        raise typer.Exit(code=1) from error
    if json_output:
        emit_agent_json({
            "root": second_brain_root,
            "stray": has_stray_file,
            "alerts": [{key: value for key, value in asdict(alert).items() if key != "body"} for alert in alerts],
        })
        return
    from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_alert_report import show_second_brain_alerts

    show_second_brain_alerts(second_brain_root=second_brain_root, alerts=alerts, includes_closed=include_closed, has_stray_file=has_stray_file)


def get_app() -> typer.Typer:
    alert_app = typer.Typer(
        help="🚨 <A> Record, list and close alerts", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    alert_app.command(
        name="add",
        short_help="➕ <a> Record something the person must not miss",
        help="Record an alert as one file under alerts/ in the Second Brain. Never put the value of a secret into it.",
    )(add)
    alert_app.command(name="a", hidden=True)(add)
    alert_app.command(
        name="close",
        short_help="✅ <c> Mark an alert as dealt with",
        help="Mark an alert closed. Do this only after the person said it is dealt with.",
    )(close)
    alert_app.command(name="c", hidden=True)(close)
    alert_app.command(
        name="list",
        no_args_is_help=False,
        short_help="📋 <l> List the open alerts; --all adds the closed",
        help="List the alerts of the Second Brain. A file that cannot be read is listed as open, with the reason.",
    )(list_alerts)
    alert_app.command(name="l", no_args_is_help=False, hidden=True)(list_alerts)
    return alert_app
