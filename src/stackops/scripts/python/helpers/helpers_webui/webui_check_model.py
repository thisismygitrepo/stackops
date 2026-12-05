from dataclasses import asdict, dataclass
from typing import Literal

# What the check found wrong. The first four come from the files alone, the rest from the pages in a browser:
#   tool            a program the check needs is missing or failed, so a part of it did not run
#   syntax          a module does not parse
#   missing-file    a module, stylesheet or picture that is asked for is not there
#   missing-export  a name is imported from a module that does not export it
#   start           the check's own server or browser did not start, or the app did not come up in it
#   console         the page logged an error or a warning
#   exception       an error nobody caught
#   request         a request the server failed, has no route for, or did not answer
#   notice          the app's own word that something did not load
#   placeholder     a part of the view is still a loading placeholder
#   empty           the view was shown with nothing in it
#   slow            the address was still loading when its time was up
type FindingKind = Literal["tool", "syntax", "missing-file", "missing-export", "start", "console", "exception", "request", "notice", "placeholder", "empty", "slow"]
# Where an address comes from: the rail, a page's list of views, the Toolbox's collections, a tool with a view built for it, or a link on a page.
type AddressKind = Literal["page", "view", "collection", "tool", "link"]
type SkipReason = Literal["static_only", "no_browser"]


@dataclass(frozen=True)
class Finding:
    # A file of the assets folder with its line, or an address of the app.
    where: str
    kind: FindingKind
    message: str


@dataclass(frozen=True)
class StaticPass:
    modules: int
    stylesheets: int
    seconds: float
    findings: tuple[Finding, ...]


@dataclass(frozen=True)
class Visit:
    address: str
    kind: AddressKind
    landed: str
    seconds: float
    findings: tuple[Finding, ...]


@dataclass(frozen=True)
class BrowserPass:
    seconds: float
    visits: tuple[Visit, ...]
    # Links that were seen and not opened: further items of a long list, and links on a page that was itself reached by a link.
    left_out: int
    # What stopped the pass before its first address or between two.
    findings: tuple[Finding, ...]


@dataclass(frozen=True)
class BrowserSkipped:
    reason: SkipReason
    message: str


@dataclass(frozen=True)
class CheckReport:
    started_at: float
    seconds: float
    assets: str
    static: StaticPass
    browser: BrowserPass | BrowserSkipped


def report_findings(report: CheckReport) -> list[Finding]:
    match report.browser:
        case BrowserPass():
            return [*report.static.findings, *report.browser.findings, *(finding for visit in report.browser.visits for finding in visit.findings)]
        case BrowserSkipped():
            return list(report.static.findings)


# A check that could not open the pages has not passed: only leaving them out on purpose counts.
def report_passed(report: CheckReport) -> bool:
    match report.browser:
        case BrowserPass():
            return not report_findings(report)
        case BrowserSkipped():
            return report.browser.reason == "static_only" and not report.static.findings


def report_payload(report: CheckReport) -> dict[str, object]:
    return {
        "passed": report_passed(report),
        "started_at": report.started_at,
        "seconds": report.seconds,
        "assets": report.assets,
        "static": asdict(report.static),
        "browser": {"ran": isinstance(report.browser, BrowserPass), **asdict(report.browser)},
    }
