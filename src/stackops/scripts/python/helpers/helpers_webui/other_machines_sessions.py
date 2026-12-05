import asyncio
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_webui.constants import MACHINE_OUTPUT_KEPT_BYTES, PTY_READ_CHUNK_BYTES
from stackops.scripts.python.helpers.helpers_webui.other_machines_constants import KEPT_STOP_MARK
from stackops.scripts.python.helpers.helpers_webui.runs import Run, stop_run, subscribe

# The access link the other machine prints when its web UI is up. What follows the token has to be there too, so half a token is never taken.
LINK_PATTERN = re.compile(rb"http://127\.0\.0\.1:(\d+)/\?token=([A-Za-z0-9_-]+)(?=[^A-Za-z0-9_-])")
# The whole line the other machine prints when its web UI has stopped (`other_machines_kept.py`).
STOP_PATTERN = re.compile(re.escape(KEPT_STOP_MARK.encode()) + rb"[^\r\n]*[\r\n]")


# One SSH process that carries, or is about to carry, another machine's web UI: what it and the other machine said, the latest access link
# among that as (port, token), and how it ended. `by_person` says the person stopped it, `gone` that the other machine said its web UI has
# stopped. `pump` is the task that reads it.
@dataclass
class SshSession:
    output: bytearray
    link: tuple[int, str] | None
    link_seen: asyncio.Event
    ended: asyncio.Event
    exit_code: int | None
    by_person: bool
    gone: bool
    stop: Callable[[], None]
    pump: asyncio.Task[None] | None


def feed_session(session: SshSession, chunk: bytes) -> None:
    session.output.extend(chunk)
    links: list[tuple[bytes, bytes]] = LINK_PATTERN.findall(session.output)
    if links:
        # The latest one counts: a web UI restarted in place prints a new link on the same connection.
        session.link = (int(links[-1][0]), links[-1][1].decode())
        session.link_seen.set()
    # SSH does not end with the command on the other machine while a browser still holds a connection through the tunnel, which can be
    # minutes. So the command's last line is taken as the end, and SSH is ended from here.
    if not session.gone and STOP_PATTERN.search(session.output) is not None:
        session.gone = True
        session.stop()
    del session.output[: max(0, len(session.output) - MACHINE_OUTPUT_KEPT_BYTES)]


def end_session(session: SshSession, exit_code: int, by_person: bool) -> None:
    session.exit_code = exit_code
    session.by_person = by_person
    session.ended.set()
    # Whoever waits for a link is told there will be none.
    session.link_seen.set()


# SSH with no terminal at all. It, a jump host's own SSH and a proxy command then have nowhere to ask a question, so a sign-in that needs an
# answer fails at once and says so, instead of waiting where nobody sees it. Its input stays open and unused: the command on the other
# machine reads the end of it as the end of the connection, which is also what it gets when this server is killed.
async def start_batch_session(argv: list[str], environment: dict[str, str]) -> SshSession:
    process = await asyncio.create_subprocess_exec(
        *argv,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
        env={**environment, "SSH_ASKPASS_REQUIRE": "never"},
        cwd=str(Path.home()),
        start_new_session=True,
    )

    def stop() -> None:
        if process.returncode is None:
            process.terminate()

    session = SshSession(
        output=bytearray(), link=None, link_seen=asyncio.Event(), ended=asyncio.Event(), exit_code=None, by_person=False, gone=False, stop=stop, pump=None
    )

    async def pump() -> None:
        assert process.stdout is not None
        while chunk := await process.stdout.read(PTY_READ_CHUNK_BYTES):
            feed_session(session, chunk)
        end_session(session, exit_code=await process.wait(), by_person=False)

    session.pump = asyncio.create_task(pump())
    return session


# SSH running as a task of the activity panel, where the person answers what it asks. What it prints is read from the task's output, and
# stopping the task is how the person, or this server, ends the connection.
def adopt_run_session(run: Run) -> SshSession:
    snapshot, queue = subscribe(run)
    session = SshSession(
        output=bytearray(), link=None, link_seen=asyncio.Event(), ended=asyncio.Event(), exit_code=None, by_person=False, gone=False, stop=lambda: stop_run(run), pump=None
    )
    feed_session(session, snapshot)

    async def pump() -> None:
        while run.outcome is None:
            event = await queue.get()
            if isinstance(event, bytes):
                feed_session(session, event)
        run.subscribers.discard(queue)
        end_session(session, exit_code=run.outcome.exit_code, by_person=run.stop_requested)

    session.pump = asyncio.create_task(pump())
    return session
