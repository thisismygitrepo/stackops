import json
import re
import time
from dataclasses import dataclass
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.agents_fleet_constants import (
    FLEET_ASK_SECONDS,
    FLEET_ASK_WORDS,
    FLEET_BACKENDS,
    FLEET_NOT_FOUND_EXIT,
    FLEET_NOT_FOUND_WORDS,
    FLEET_PLAIN_WORD,
    FLEET_READ_SECONDS,
    FLEET_SAID_LINES,
    FLEET_SIGN_IN_WORDS,
    FLEET_SSH_FAILED_EXIT,
    FLEET_STATUS_WORDS,
    FLEET_USAGE_EXIT,
    FLEET_USAGE_WORDS,
    FleetState,
)
from stackops.scripts.python.helpers.helpers_webui.agents_fleet_ssh import CommandForm, Ran, Ssh, TimedOut, run_there

type Snapshot = dict[str, object]
# `agents status --json` prints one object, indented, so it starts at a line that holds nothing but its opening brace. Whatever a shell
# profile over there prints ahead of it is not read.
SNAPSHOT_START = re.compile(r"^\{\s*$", flags=re.MULTILINE)


# One other machine as the view shows it. `said` is the reason in the words of SSH or of StackOps there, for every state but `read`.
# `press_only` is true for a machine whose SSH settings use a proxy command: it is never read unless its button was pressed. `read_at`
# is when this answer came from the machine, and None for one that was not contacted. `snapshot` is what `agents status --json` printed
# there, and `ask_problems` says for each of its agents, in their order, why it cannot be asked for an update ("" when it can).
class MachineAnswer(TypedDict):
    name: str
    state: FleetState
    said: str
    press_only: bool
    read_at: float | None
    snapshot: Snapshot | None
    ask_problems: list[str]


@dataclass(frozen=True, slots=True)
class Outcome:
    state: FleetState
    said: str
    snapshot: Snapshot | None


@dataclass(frozen=True, slots=True)
class AskProblem:
    status: int
    message: str


def read_snapshot(text: str) -> Snapshot | None:
    start = SNAPSHOT_START.search(text)
    if start is None:
        return None
    try:
        value, _end = json.JSONDecoder().raw_decode(text[start.start() :])
    except json.JSONDecodeError:
        return None
    if not isinstance(value, dict) or not isinstance(cast(Snapshot, value).get("agents"), list):
        return None
    return cast(Snapshot, value)


# What was said last, as plain text: the frame a command line error is drawn in is left out.
def last_words(text: str) -> str:
    lines = [line.strip(" \t│") for line in text.splitlines() if not line.lstrip().startswith(("╭", "╰"))]
    return " ".join([line for line in lines if line != ""][-FLEET_SAID_LINES:])


def judge(ran: Ran | TimedOut) -> Outcome:
    match ran:
        case TimedOut():
            return Outcome(state="slow", said=f"""No answer within {ran.seconds:.0f} seconds.""", snapshot=None)
        case Ran():
            snapshot = read_snapshot(ran.stdout) if ran.exit_code == 0 else None
            if snapshot is not None:
                return Outcome(state="read", said="", snapshot=snapshot)
            said = last_words(ran.stderr) or last_words(ran.stdout) or f"""It ended with exit code {ran.exit_code} and said nothing."""
            if ran.exit_code == FLEET_SSH_FAILED_EXIT:
                return Outcome(state="sign_in" if any(words in ran.stderr for words in FLEET_SIGN_IN_WORDS) else "unreachable", said=said, snapshot=None)
            if found_no_program(ran):
                return Outcome(state="missing", said=said, snapshot=None)
            if ran.exit_code == FLEET_USAGE_EXIT and any(words in ran.stderr for words in FLEET_USAGE_WORDS):
                return Outcome(state="old", said=said, snapshot=None)
            return Outcome(state="failed", said=said, snapshot=None)


def found_no_program(ran: Ran | TimedOut) -> bool:
    return isinstance(ran, Ran) and (ran.exit_code == FLEET_NOT_FOUND_EXIT or FLEET_NOT_FOUND_WORDS in ran.stderr or FLEET_NOT_FOUND_WORDS in ran.stdout)


# Runs the words there in the form that answered before. A machine is first asked with the plain words, and a POSIX shell that finds no
# `stackops` on its bare PATH is asked once more through `sh` with the install folders (`agents_fleet_constants.py`); the form that got
# further is kept in `forms` for the next time. With `one_connection`, for a machine behind a proxy command, there is no second try: each
# connection can open a sign-in window, and a press stands for one. Such a machine is asked through `sh` first, the form a stock install
# on Linux and macOS needs, and where that found no program the other form is kept for the next press.
async def run_stackops(ssh: Ssh, name: str, words: tuple[str, ...], seconds: float, forms: dict[str, CommandForm], one_connection: bool) -> Ran | TimedOut:
    form = forms.get(name, "posix" if one_connection else "plain")
    ran = await run_there(ssh=ssh, name=name, words=words, form=form, seconds=seconds)
    if one_connection:
        forms[name] = ("plain" if form == "posix" else "posix") if found_no_program(ran) else form
        return ran
    if isinstance(ran, Ran) and ran.exit_code == FLEET_NOT_FOUND_EXIT:
        if form == "posix":
            forms.pop(name, None)
        else:
            ran = await run_there(ssh=ssh, name=name, words=words, form="posix", seconds=seconds)
            if not (isinstance(ran, Ran) and ran.exit_code == FLEET_NOT_FOUND_EXIT):
                forms[name] = "posix"
    return ran


def agents_of(snapshot: Snapshot) -> list[dict[str, object]]:
    return [cast(dict[str, object], agent) for agent in cast(list[object], snapshot["agents"]) if isinstance(agent, dict)]


# The words that ask one agent of a snapshot for an update, or why they cannot be written. Every word goes on the other machine's command
# line as it is, since no way of quoting is read alike by bash, zsh, PowerShell and cmd; so only plain words are sent. A session is named
# by its id where it has one.
def ask_words(snapshot: Snapshot, agent: dict[str, object]) -> tuple[str, ...] | str:
    backend, pane = snapshot.get("backend"), agent.get("window_id")
    if not isinstance(backend, str) or backend not in FLEET_BACKENDS:
        return "StackOps there did not say which session manager its agents run in."
    plain = [word for word in (pane, agent.get("session_id"), agent.get("session")) if isinstance(word, str) and re.fullmatch(FLEET_PLAIN_WORD, word) is not None]
    if pane not in plain or (backend != "t3" and len(plain) < 2):
        return "Its session or pane has a space or a sign in its name that cannot be written safely on another machine's command line."
    return (*FLEET_ASK_WORDS, "--backend", backend, *(("--agent-session", plain[0]) if backend == "t3" else ("--session", plain[1], "--pane", plain[0])))


async def read_machine(ssh: Ssh, name: str, press_only: bool, forms: dict[str, CommandForm]) -> MachineAnswer:
    outcome = judge(await run_stackops(ssh=ssh, name=name, words=FLEET_STATUS_WORDS, seconds=FLEET_READ_SECONDS, forms=forms, one_connection=press_only))
    problems: list[str] = []
    if outcome.snapshot is not None:
        for agent in agents_of(outcome.snapshot):
            words = ask_words(snapshot=outcome.snapshot, agent=agent)
            problems.append(words if isinstance(words, str) else "")
    return {"name": name, "state": outcome.state, "said": outcome.said, "press_only": press_only, "read_at": time.time(), "snapshot": outcome.snapshot, "ask_problems": problems}


# Asks one agent on the other machine for an update: `agents status --btw` there, narrowed to that agent. It spends model turns on that
# machine, so nothing but the person's own press leads here. Returns the answers as the command printed them.
async def ask_agent(ssh: Ssh, name: str, snapshot: Snapshot, session: str, pane: str, forms: dict[str, CommandForm], one_connection: bool) -> list[object] | AskProblem:
    agent = next((agent for agent in agents_of(snapshot) if agent.get("session") == session and agent.get("window_id") == pane), None)
    if agent is None:
        return AskProblem(status=404, message=f"""That agent is not in the list read from {name}. Read {name} again.""")
    words = ask_words(snapshot=snapshot, agent=agent)
    if isinstance(words, str):
        return AskProblem(status=409, message=words)
    outcome = judge(await run_stackops(ssh=ssh, name=name, words=words, seconds=FLEET_ASK_SECONDS, forms=forms, one_connection=one_connection))
    if outcome.snapshot is None:
        return AskProblem(status=502, message=f"""Asking the agent on {name} did not work. {outcome.said}""")
    asked = agents_of(outcome.snapshot)
    answers = asked[0].get("btw") if len(asked) == 1 else None
    if not isinstance(answers, list) or len(cast(list[object], answers)) == 0:
        return AskProblem(status=502, message=f"""{name} no longer lists that agent, so it was not asked.""")
    return cast(list[object], answers)
