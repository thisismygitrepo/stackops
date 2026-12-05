import json
import os
from collections import Counter
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import RESULT_FILE, RESULT_FOLDER
from stackops.scripts.python.helpers.helpers_webui.webui_check_model import BrowserPass, BrowserSkipped, CheckReport, report_findings, report_passed


# Where the last result is kept for the view of the check: under the cache folder, by the rule the vendor files follow.
def last_result_path() -> Path:
    cache_home = os.environ.get("XDG_CACHE_HOME", "")
    return (Path(cache_home).expanduser() if cache_home != "" else Path.home().joinpath(".cache")).joinpath("stackops", RESULT_FOLDER, RESULT_FILE)


def save_last_result(payload: dict[str, object]) -> None:
    path = last_result_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"""{path.name}.{os.getpid()}.part""")
    partial.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    partial.replace(path)


def _count(amount: int, word: str, ending: str) -> str:
    return f"""{amount} {word}{"" if amount == 1 else ending}"""


def _took(seconds: float) -> str:
    return f"""{seconds:.1f}s""" if seconds < 60 else f"""{int(seconds // 60)}m {int(seconds % 60)}s"""


# For a person: how each pass went, then every problem with where it is. A problem that several addresses show is one row with all of them.
def print_report(report: CheckReport) -> None:
    from rich.console import Console
    from rich.table import Table

    console = Console()
    findings = report_findings(report)
    console.print(f"""Web UI check of {report.assets}""", soft_wrap=True)
    passes = Table(show_header=True)
    for column in ("Pass", "Checked", "Took", "Result"):
        passes.add_column(column)
    static = report.static
    passes.add_row("Files", f"""{static.modules} modules, {static.stylesheets} stylesheets""", _took(static.seconds), "no problem" if not static.findings else _count(amount=len(static.findings), word="problem", ending="s"))
    match report.browser:
        case BrowserPass():
            kinds = Counter(visit.kind for visit in report.browser.visits)
            failed = sum(1 for visit in report.browser.visits if visit.findings)
            checked = f"""{len(report.browser.visits)} addresses ({", ".join(f"{count} {kind}" for kind, count in kinds.items())})"""
            if report.browser.left_out:
                checked += f"""; {report.browser.left_out} further links not opened"""
            outcome = "no problem" if failed == 0 and not report.browser.findings else f"""{_count(amount=failed, word="address", ending="es")} with a problem""" if not report.browser.findings else "did not finish"
            passes.add_row("Pages", checked, _took(report.browser.seconds), outcome)
        case BrowserSkipped():
            passes.add_row("Pages", "not opened", "", report.browser.message)
    console.print(passes)
    if findings:
        places: dict[tuple[str, str], list[str]] = {}
        for finding in findings:
            places.setdefault((finding.kind, finding.message), []).append(finding.where)
        problems = Table(title=_count(amount=len(places), word="problem", ending="s"), title_justify="left", show_lines=True)
        problems.add_column("Where", overflow="fold")
        problems.add_column("What")
        problems.add_column("Message", overflow="fold")
        for (kind, message), where in places.items():
            problems.add_row("\n".join(where), kind, message)
        console.print(problems)
    console.print(f"""{"✅ The web UI check passed" if report_passed(report) else "❌ The web UI check failed"} in {_took(report.seconds)}.""")
