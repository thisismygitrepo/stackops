import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import (
    BROWSER_COMMAND_SECONDS,
    BROWSER_FOLDER,
    BROWSER_FOLDER_VARIABLE,
    BROWSER_IDLE_TIMEOUT,
    BROWSER_PROGRAM,
    BROWSER_SESSION,
    BROWSER_VIEWPORT,
    RECORDER_SCRIPT,
    SCRIPTS_FOLDER,
)


@dataclass(frozen=True)
class BrowserSession:
    # The program with the flags every call carries: the check's own settings file and session.
    command: tuple[str, ...]
    environment: dict[str, str]


@dataclass(frozen=True)
class BrowserProblem:
    message: str


# On the search path, or where bun puts the programs it installs, which a server started outside a shell may not have on its path.
def find_browser_program() -> str | None:
    return shutil.which(BROWSER_PROGRAM, path=os.pathsep.join([os.environ["PATH"], str(Path.home().joinpath(".bun", "bin"))]))


def _call(session: BrowserSession, arguments: list[str], text: str | None) -> str | BrowserProblem:
    step = " ".join(argument for argument in arguments if not argument.startswith("http"))
    try:
        done = subprocess.run(
            [*session.command, *arguments], input=text, capture_output=True, text=True, encoding="utf-8", env=session.environment, timeout=BROWSER_COMMAND_SECONDS, check=False
        )
    except subprocess.TimeoutExpired:
        return BrowserProblem(message=f"""`{BROWSER_PROGRAM} {step}` gave no answer within {BROWSER_COMMAND_SECONDS:.0f} seconds.""")
    if done.returncode != 0:
        return BrowserProblem(message=f"""`{BROWSER_PROGRAM} {step}` failed: {" ".join((done.stderr or done.stdout).split())[-600:]}""")
    return done.stdout


# A headless browser session of the check's own. It shares nothing with the person's browsers or with their other agent-browser sessions:
# it reads a settings file of its own in place of theirs, none of their AGENT_BROWSER_ variables (which can name a profile, a running
# browser to attach to, or a window to show), and the session's files sit in the check's folder, `scratch`. Nothing is started here.
def new_browser_session(program: str, scratch: Path) -> BrowserSession:
    settings = scratch.joinpath("agent-browser.json")
    settings.write_text("{}", encoding="utf-8")
    folder = scratch.joinpath(BROWSER_FOLDER)
    folder.mkdir()
    environment = {key: value for key, value in os.environ.items() if not key.startswith("AGENT_BROWSER_")}
    environment[BROWSER_FOLDER_VARIABLE] = str(folder)
    # Its start-up look at whether the browser is out of date is a request to the outside, which a check has no use for.
    environment["AGENT_BROWSER_NO_VERSION_CHECK"] = "1"
    return BrowserSession(command=(program, "--config", str(settings), "--session", BROWSER_SESSION), environment=environment)


# Starts the browser, without a window, on the page behind `link`. The page is watched from its first script on by
# `webui_check_scripts/recorder.js`.
def open_page(session: BrowserSession, link: str) -> BrowserProblem | None:
    recorder = Path(__file__).with_name(SCRIPTS_FOLDER).joinpath(RECORDER_SCRIPT)
    opened = _call(session=session, arguments=["--headed", "false", "--idle-timeout", BROWSER_IDLE_TIMEOUT, "--init-script", str(recorder), "open", link], text=None)
    if isinstance(opened, BrowserProblem):
        return opened
    sized = _call(session=session, arguments=["set", "viewport", str(BROWSER_VIEWPORT[0]), str(BROWSER_VIEWPORT[1])], text=None)
    return sized if isinstance(sized, BrowserProblem) else None


# The value of a JavaScript expression in the page; a promise is waited for.
def ask_page(session: BrowserSession, expression: str) -> object | BrowserProblem:
    answer = _call(session=session, arguments=["eval", "--stdin", "--json"], text=expression)
    if isinstance(answer, BrowserProblem):
        return answer
    payload = cast(dict[str, object], json.loads(answer))
    if payload["success"] is not True:
        return BrowserProblem(message=f"""The page did not answer `{expression[:80]}`: {payload["error"]}""")
    return cast(dict[str, object], payload["data"])["result"]


# Closes the browser. One that does not answer is left to end by itself, which it does after BROWSER_IDLE_TIMEOUT: what else the check
# started still has to be stopped.
def close_browser(session: BrowserSession) -> None:
    try:
        subprocess.run([*session.command, "close"], capture_output=True, env=session.environment, timeout=BROWSER_COMMAND_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        return
