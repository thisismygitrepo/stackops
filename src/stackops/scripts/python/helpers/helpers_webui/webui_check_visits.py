import json
import re
import time
from collections.abc import Callable
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.webui_check_browser import BrowserProblem, BrowserSession, ask_page
from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import (
    ADDRESS_SECONDS,
    LOAD_FAILURE_WORDS,
    PLACEHOLDER_MILLISECONDS,
    QUIET_MILLISECONDS,
    SIBLING_LINKS_FOLLOWED,
    START_SECONDS,
    WAIT_MILLISECONDS,
)
from stackops.scripts.python.helpers.helpers_webui.webui_check_model import AddressKind, BrowserPass, Finding, FindingKind, Visit

RECORDER = "window.__stackopsCheck"
START_ADDRESS = "#/"
WAITS = f"""{QUIET_MILLISECONDS}, {PLACEHOLDER_MILLISECONDS}, {WAIT_MILLISECONDS}"""


class PageEvent(TypedDict):
    kind: FindingKind
    text: str


class PageNotice(TypedDict):
    title: str
    body: str


class PageLook(TypedDict):
    quiet: bool
    events: list[PageEvent]
    landed: str
    started: bool
    start_note: str
    texts: list[int]
    placeholders: int
    notices: list[PageNotice]
    links: list[str]
    waiting: list[str]


class PageAddress(TypedDict):
    kind: AddressKind
    address: str


class PageAddresses(TypedDict):
    home: str
    addresses: list[PageAddress]


# Asks the page until it has gone quiet or `seconds` are up. `first` goes to an address; the questions after it only wait.
def _watch(session: BrowserSession, first: str, seconds: float) -> PageLook | BrowserProblem:
    deadline = time.monotonic() + seconds
    question = first
    while True:
        answer = ask_page(session=session, expression=question)
        if isinstance(answer, BrowserProblem):
            return answer
        look = cast(PageLook, answer)
        if look["quiet"] or time.monotonic() >= deadline:
            return look
        question = f"""{RECORDER}.wait({WAITS})"""


# What a look at the page says went wrong, in the words of `FindingKind`. `home` is written as ~ so that a message reads the same on every run.
def _findings(address: str, look: PageLook, home: str) -> tuple[Finding, ...]:
    uncaught = " ".join(event["text"] for event in look["events"] if event["kind"] == "exception")
    found: list[tuple[FindingKind, str]] = [
        # The app shows an error nobody caught as a message of its own, which would say the same thing twice.
        (event["kind"], event["text"]) for event in look["events"] if not (event["kind"] == "notice" and event["text"] in uncaught)
    ]
    found.extend(("notice", f"""{notice["title"]}: {notice["body"]}""") for notice in look["notices"] if re.search(LOAD_FAILURE_WORDS, notice["title"], flags=re.IGNORECASE))
    if look["placeholders"] > 0:
        found.append(("placeholder", f"""{look["placeholders"]} loading placeholders are still showing, so a part of the view never arrived."""))
    if not look["texts"] or min(look["texts"]) == 0:
        found.append(("empty", "The view was shown with nothing in it."))
    if not look["quiet"]:
        found.append(("slow", f"""Still loading after {ADDRESS_SECONDS:.0f} seconds, waiting for {", ".join(look["waiting"]) or "the page to stop changing"}."""))
    return tuple(Finding(where=address, kind=kind, message=message.replace(home, "~")) for kind, message in dict.fromkeys(found))


# Opens every address the app knows, one after the other, in the page the browser already shows. The addresses are read from the app's own
# lists (`recorder.js`). The links on those pages are followed one step, so a view no list names is opened as long as a listed page leads to
# it; the links on a page reached that way are not, which keeps the check out of every item of every tree and list.
# `on_visit` hears of each address as it is done: how many are done, how many are known so far, and what was found.
def visit_every_address(session: BrowserSession, home: Path, on_visit: Callable[[int, int, Visit], None]) -> BrowserPass:
    started = time.monotonic()

    def not_started(problem: str) -> BrowserPass:
        return BrowserPass(seconds=time.monotonic() - started, visits=(), left_out=0, findings=(Finding(where=START_ADDRESS, kind="start", message=problem),))

    start = _watch(session=session, first=f"""{RECORDER}.wait({WAITS})""", seconds=START_SECONDS)
    if isinstance(start, BrowserProblem):
        return not_started(problem=start.message)
    if not start["started"]:
        said = "; ".join([start["start_note"], *(event["text"] for event in start["events"])])
        return not_started(problem=f"""The app did not start, so no address was opened. {said}""")
    listed = ask_page(session=session, expression=f"""{RECORDER}.addresses()""")
    if isinstance(listed, BrowserProblem):
        return not_started(problem=f"""The app's lists of pages and views could not be read, so no address was opened. {listed.message}""")
    known = cast(PageAddresses, listed)
    if Path(known["home"]).resolve() != home.resolve():
        return not_started(problem=f"""The server the browser reached is not the check's own: its home folder is {known["home"]}. No address was opened.""")

    # What the page logged or threw while the app came up, before any address was asked for.
    while_starting = tuple(Finding(where=START_ADDRESS, kind=event["kind"], message=f"""While the app started: {event["text"]}""") for event in start["events"])
    pending: list[PageAddress] = []
    seen: set[str] = set()
    for item in known["addresses"]:
        if item["address"] not in seen:
            seen.add(item["address"])
            pending.append(item)
    followed: dict[str, int] = {}
    not_opened: set[str] = set()
    visits: list[Visit] = []
    # The list grows while it is walked, as pages name further addresses.
    for item in pending:
        address = item["address"]
        began = time.monotonic()
        look = _watch(session=session, first=f"""{RECORDER}.visit({json.dumps(address)}, {WAITS})""", seconds=ADDRESS_SECONDS)
        if isinstance(look, BrowserProblem):
            stopped = Finding(where=address, kind="start", message=f"""The browser stopped answering here, so the addresses after it were not opened. {look.message}""")
            return BrowserPass(seconds=time.monotonic() - started, visits=tuple(visits), left_out=len(not_opened), findings=(*while_starting, stopped))
        for link in look["links"]:
            parent = link.rpartition("/")[0]
            if link in seen:
                continue
            if item["kind"] == "link" or followed.get(parent, 0) >= SIBLING_LINKS_FOLLOWED:
                not_opened.add(link)
                continue
            followed[parent] = followed.get(parent, 0) + 1
            seen.add(link)
            not_opened.discard(link)
            pending.append({"kind": "link", "address": link})
        visit = Visit(address=address, kind=item["kind"], landed=look["landed"], seconds=time.monotonic() - began, findings=_findings(address=address, look=look, home=str(home)))
        visits.append(visit)
        on_visit(len(visits), len(pending), visit)
    return BrowserPass(seconds=time.monotonic() - started, visits=tuple(visits), left_out=len(not_opened), findings=while_starting)
