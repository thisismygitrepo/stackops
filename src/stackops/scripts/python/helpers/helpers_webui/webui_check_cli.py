from pathlib import Path
from typing import Annotated

import typer


def check_webui(
    static_only: Annotated[bool, typer.Option("--static-only", "-s", help="Read the files only: no server is started and no page is opened.")] = False,
    assets: Annotated[
        Path | None, typer.Option("--assets", "-a", help="Check this copy of the web assets folder instead of the installed one, before it is moved in.")
    ] = None,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the result as JSON.")] = False,
) -> None:
    import json
    import signal

    from stackops.scripts.python.helpers.helpers_webui.cli_webui import ensure_webui_bundle
    from stackops.scripts.python.helpers.helpers_webui.constants import ENTRY_PAGE, WEB_ASSETS_ROOT
    from stackops.scripts.python.helpers.helpers_webui.webui_check_model import Visit, report_passed, report_payload
    from stackops.scripts.python.helpers.helpers_webui.webui_check_report import print_report, save_last_result
    from stackops.scripts.python.helpers.helpers_webui.webui_check_run import run_check

    if assets is None:
        ensure_webui_bundle()
    assets_root = WEB_ASSETS_ROOT if assets is None else assets.expanduser().resolve()
    if not (assets_root / ENTRY_PAGE).is_file():
        raise typer.BadParameter(f"""{assets_root} is not a web assets folder: it has no bundle/index.html.""", param_hint="--assets")

    # Stopped from the web UI or by a closed terminal, the check still has a server and a browser to stop: both arrive as Ctrl+C does.
    def interrupt(_number: int, _frame: object) -> None:
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupt)
    if hasattr(signal, "SIGHUP"):
        signal.signal(signal.SIGHUP, interrupt)

    def on_visit(done: int, known: int, visit: Visit) -> None:
        if json_output:
            return
        typer.echo(f"""[{done}/{known}] {"ok  " if not visit.findings else "FAIL"} {visit.seconds:5.1f}s  {visit.address}""", err=True)

    try:
        report = run_check(assets_root=assets_root, static_only=static_only, on_visit=on_visit)
    except KeyboardInterrupt:
        typer.echo("The check was stopped. Its server and its browser are closed.", err=True)
        raise typer.Exit(code=130) from None
    payload = report_payload(report)
    save_last_result(payload=payload)
    if json_output:
        typer.echo(json.dumps(payload, indent=2, ensure_ascii=False))
    else:
        print_report(report=report)
    if not report_passed(report):
        raise typer.Exit(code=1)
