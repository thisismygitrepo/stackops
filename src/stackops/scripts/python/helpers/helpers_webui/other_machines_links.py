import asyncio
import json
import re
import shutil
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_CHECK_SECONDS, MACHINE_PORT_ATTEMPTS, MACHINE_PROBLEM_LINES, STOP_GRACE_SECONDS, TOKEN_COOKIE_PREFIX
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import KEPT_EXIT_NOT_STARTED, KEPT_NOT_STARTED_MARK, MACHINE_RETRY_DELAYS, WINDOWS_NO_SH, WINDOWS_NO_STACKOPS
from stackops.scripts.python.helpers.helpers_webui.other_machines_marker import MachineSummary
from stackops.scripts.python.helpers.helpers_webui.other_machines_plan import LinkPlan
from stackops.scripts.python.helpers.helpers_webui.other_machines_sessions import SshSession
from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment

TERMINAL_CODES = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]")
SSH_GOODBYE = re.compile(r"(Shared c|C)onnection to \S+ closed\.")
# The line the activity panel ends a task's output with (`runs.py`), which a sign-in answered there carries.
TASK_ENDING = re.compile(r"\[(done|stopped|exit -?\d+) · [\d.]+s\]")
# What SSH says when a sign-in needs an answer and it had nobody to ask: a password, a key's passphrase, a one-time code, a new host key.
SSH_ASKS = ("Permission denied", "Host key verification failed", "Too many authentication failures")

# "stopped" is a web UI that ended on the other machine, by its own rule or on request; "lost" is a connection that is not coming back by itself.
type LinkState = Literal["connected", "reconnecting", "lost", "stopped"]


# A machine opened from this server. `terminal` says its sign-in asked a question, answered in the activity terminal; `automatic` that this
# server may connect again by itself. `state`, `reason`, `attempt` and `next_try_at` are what the page shows. `follower` is the task that
# waits for the connection to end, and `standin` answers on the tunnel's port while it is down, where `held` are the page's live views waiting
# for it to come back. `busy` lets one press of a button work at a time.
@dataclass
class MachineLink:
    plan: LinkPlan
    there: MachineSummary
    session: SshSession
    terminal: bool
    automatic: bool
    state: LinkState
    reason: str
    attempt: int
    next_try_at: float | None
    follower: asyncio.Task[None] | None
    standin: asyncio.Server | None
    held: set[asyncio.StreamWriter]
    busy: asyncio.Lock


@dataclass(frozen=True)
class LinkProblem:
    reason: Literal["port_taken", "missing", "outdated", "asks", "windows", "other_port", "failed"]
    message: str
    port: int | None


# A connection as the page shows it, on this machine's page and in the tab that shows the other machine.
class LinkView(TypedDict):
    state: LinkState
    reason: str
    attempt: int
    tries: int
    retry_in: float | None
    terminal: bool


def describe_link(link: MachineLink) -> LinkView:
    return {
        "state": link.state,
        "reason": link.reason,
        "attempt": link.attempt,
        "tries": len(MACHINE_RETRY_DELAYS),
        "retry_in": None if link.next_try_at is None else max(0.0, link.next_try_at - time.time()),
        "terminal": link.terminal,
    }


# What SSH or the other machine said last, as plain text. The line with the access link is left out.
def read_last_words(output: bytearray) -> str:
    text = TERMINAL_CODES.sub("", output.decode(encoding="utf-8", errors="replace")).replace("\r", "\n")
    lines = [line.strip(" \t│") for line in text.split("\n") if not line.lstrip().startswith(("╭", "╰"))]
    kept = [line for line in lines if line != "" and "token=" not in line and SSH_GOODBYE.fullmatch(line) is None and TASK_ENDING.fullmatch(line) is None]
    return " ".join(kept[-MACHINE_PROBLEM_LINES:])


# Why a connection ended before the other machine's web UI was up. `batch` is SSH run without a terminal, where a question could not be asked.
def explain_ending(name: str, session: SshSession, batch: bool) -> LinkProblem:
    said = read_last_words(session.output)
    text = session.output.decode(encoding="utf-8", errors="replace")
    if WINDOWS_NO_SH in text:
        return LinkProblem(reason="windows", message=f"""{name} runs Windows, which is spoken to in another way.""", port=None)
    # The exit code of a command a Unix shell did not find, and what a Windows shell says about one.
    if session.exit_code == 127 or WINDOWS_NO_STACKOPS in text:
        return LinkProblem(reason="missing", message=f"""StackOps is not installed on {name}, or not where an SSH command there looks for it.""", port=None)
    # What a StackOps from before this way of opening it says to `webui --opened-from`. Its exit code is 2, or 1 where PowerShell is the shell.
    if session.exit_code in (1, 2) and ("No such option" in text or "No such command" in text):
        message = f"""StackOps on {name} is older than this one: it cannot keep its web UI running when the connection drops. Update StackOps on {name}."""
        return LinkProblem(reason="outdated", message=message, port=None)
    if session.exit_code == KEPT_EXIT_NOT_STARTED or KEPT_NOT_STARTED_MARK in text:
        why = said.partition(KEPT_NOT_STARTED_MARK)[2] or said
        if "Cannot listen on" in text:
            return LinkProblem(reason="port_taken", message=f"""{name} has no free port for its web UI among the {MACHINE_PORT_ATTEMPTS} kept for it: {why}""", port=None)
        return LinkProblem(reason="failed", message=f"""{name} could not start its web UI: {why}""", port=None)
    if session.by_person:
        return LinkProblem(reason="failed", message=f"""The sign-in to {name} was stopped.""", port=None)
    if session.exit_code == 255:
        if batch and any(words in text for words in SSH_ASKS):
            return LinkProblem(reason="asks", message=f"""{name} asks a question at sign-in. SSH said: {said}""", port=None)
        return LinkProblem(reason="failed", message=f"""SSH could not connect to {name}. It said: {said}""", port=None)
    return LinkProblem(reason="failed", message=f"""{name} did not start its web UI and stopped with exit code {session.exit_code}. It said: {said}""", port=None)


# Asks the other machine's web UI, through the tunnel, who it is. This is also the proof that the tunnel carries a page.
def ask_machine(name: str, tunnel_port: int, remote_port: int, token: str) -> MachineSummary | LinkProblem:
    request = urllib.request.Request(f"""http://127.0.0.1:{tunnel_port}/api/other-machines""", headers={"Cookie": f"""{TOKEN_COOKIE_PREFIX}_{remote_port}={token}"""})
    try:
        # No proxy: one set for this machine's web traffic would be asked for a loopback address.
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=MACHINE_CHECK_SECONDS) as response:
            answer: dict[str, MachineSummary] = json.loads(response.read())
    except urllib.error.HTTPError as error:
        return LinkProblem(reason="failed", message=f"""The web UI on {name} started, but answered this machine with status {error.code}.""", port=None)
    except OSError as error:
        return LinkProblem(reason="failed", message=f"""The web UI on {name} started, but did not answer through the SSH tunnel: {error}""", port=None)
    except ValueError:
        message = f"""The SSH tunnel to {name} did not lead to its web UI. Something else on this machine answers on port {tunnel_port}."""
        return LinkProblem(reason="failed", message=message, port=None)
    return answer["here"]


# Waits for a connection that was just started to carry the other machine's web UI, or to end, and says which.
async def settle_session(plan: LinkPlan, session: SshSession, batch: bool, seconds: float) -> MachineLink | LinkProblem:
    link: MachineLink | None = None
    try:
        try:
            await asyncio.wait_for(session.link_seen.wait(), timeout=seconds)
        except TimeoutError:
            message = f"""{plan.name} did not start its web UI within {seconds:.0f} seconds. {read_last_words(session.output)}""".rstrip()
            return LinkProblem(reason="failed", message=message, port=None)
        if session.link is None:
            return explain_ending(name=plan.name, session=session, batch=batch)
        port, token = session.link
        # A web UI that was already running there keeps the port it has. The tunnel has to be made again, to that port.
        if port != plan.remote_port:
            return LinkProblem(reason="other_port", message=f"""The web UI on {plan.name} is already running, on port {port}.""", port=port)
        there = await asyncio.to_thread(ask_machine, name=plan.name, tunnel_port=plan.tunnel_port, remote_port=plan.remote_port, token=token)
        match there:
            case LinkProblem():
                return there
            case _:
                # What is kept from here on is what was said after the web UI came up: the words a connection that ends later ends with.
                session.output.clear()
                link = MachineLink(
                    plan=plan, there=there, session=session, terminal=not batch, automatic=False, state="connected", reason="", attempt=0, next_try_at=None,
                    follower=None, standin=None, held=set(), busy=asyncio.Lock(),
                )
                return link
    finally:
        # However this ends without a machine to show, a cancelled request included, SSH does not stay behind.
        if link is None and session.exit_code is None:
            session.stop()


# The `ssh` command and the environment it runs in, the same as a task started from the page gets.
def find_ssh() -> tuple[str, dict[str, str]] | LinkProblem:
    environment = build_run_environment(interactive=False)
    ssh = shutil.which("ssh", path=environment["PATH"])
    if ssh is None:
        return LinkProblem(reason="failed", message="This machine has no `ssh` command to reach other machines with.", port=None)
    return ssh, environment


# Lets go of the live views that waited for the connection (`other_machines_standin.py`). Each then asks again, at the same address.
def release_held(link: MachineLink) -> None:
    for writer in list(link.held):
        writer.close()
    link.held.clear()


# Ends the connection and everything this server keeps for it. The web UI on the other machine stays as it is.
async def close_link(link: MachineLink) -> None:
    if link.follower is not None:
        link.follower.cancel()
        await asyncio.gather(link.follower, return_exceptions=True)
        link.follower = None
    if link.standin is not None:
        link.standin.close()
        link.standin = None
    release_held(link)
    if link.session.exit_code is None:
        link.session.stop()
        try:
            await asyncio.wait_for(link.session.ended.wait(), timeout=STOP_GRACE_SECONDS)
        except TimeoutError:  # SSH takes its time to end; it has been told to, and nothing here waits for it any longer.
            pass


async def close_links(links: dict[str, MachineLink]) -> None:
    for link in list(links.values()):
        await close_link(link)
