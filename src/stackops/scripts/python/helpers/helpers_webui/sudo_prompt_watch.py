import re
import secrets
from collections.abc import Callable
from dataclasses import dataclass

from stackops.scripts.python.helpers.helpers_webui.pty_process import TypingState
from stackops.scripts.python.helpers.helpers_webui.sudo_prompt_constants import (
    SUDO_ACCOUNT_BYTES,
    SUDO_ACCOUNT_ESCAPE,
    SUDO_AFTER_ANSWER_BYTES,
    SUDO_ANSWER_KEYS,
    SUDO_GIVE_UP_KEYS,
    SUDO_MARK_TEMPLATE,
    SUDO_NUDGE,
    SUDO_PROMPT_WORDS,
    SUDO_RS_PROMPT_WORDS,
    SUDO_TOKEN_BYTES,
)


# Whether one task's sudo is asking for a password, read off what the task prints and what is typed into it. The task's sudo is given a
# prompt that starts with a mark made for this task (`prompt`), so its question is told from an SSH or archive password. `asking` holds
# from the mark until an answer or an interrupt is typed, by a person in the terminal or by the page for them. `ask` counts the task's
# questions. `refused` says this one came straight after an answer sudo did not accept. `whose` is the account sudo named, empty when
# it named none. Only the event loop reads or changes it.
@dataclass
class SudoWatch:
    prompt: str
    marks: re.Pattern[bytes]
    mark_length: int
    # The end of what the task printed so far, as long as the longest prompt less one byte.
    tail: bytes
    tail_length: int
    asking: bool
    ask: int
    refused: bool
    whose: str
    # What the task printed since the last answer was typed. None when no answer came before, or too much was printed since for the
    # next question to be about that answer.
    after_answer: bytes | None


def new_sudo_watch() -> SudoWatch:
    mark = SUDO_MARK_TEMPLATE.format(token=secrets.token_hex(SUDO_TOKEN_BYTES))
    prompt = f"""{mark}{SUDO_PROMPT_WORDS}"""
    expanded = mark.replace("%%", "%").encode()
    before_account, after_account = (re.escape(words.encode()) for words in SUDO_PROMPT_WORDS.split(SUDO_ACCOUNT_ESCAPE))
    # First the prompt as it was given, then the mark as sudo prints it with the words and the name it puts in them.
    marks = re.compile(
        b"(" + re.escape(prompt.encode()) + b")|" + re.escape(expanded) + b"(?:" + before_account + b"([^\r\n]{1,%d}?)" % SUDO_ACCOUNT_BYTES + after_account + b")?"
    )
    return SudoWatch(
        prompt=prompt, marks=marks, mark_length=len(expanded), tail=b"", tail_length=len(prompt) + SUDO_ACCOUNT_BYTES,
        asking=False, ask=0, refused=False, whose="", after_answer=None,
    )


# What to show of a piece of the task's output: the mark is taken out, and a nudge is put where a question starts. A mark counts as a
# question only while the terminal hides what is typed. That leaves out a task that prints its own environment, and a sudo that reads
# its password from a pipe (`-S`): it prints the same prompt, but the terminal still shows typing, and a password typed there would show.
# A mark cut in two by a read is still found, through the end of the piece before; the half already shown stays shown.
def watch_output(watch: SudoWatch, chunk: bytes, typing: Callable[[], TypingState]) -> bytes:
    text = watch.tail + chunk
    start = len(watch.tail)
    position = start
    shown = bytearray()
    for match in watch.marks.finditer(text):
        as_given = match.group(1) is not None
        mark_end = match.end() if as_given else match.start() + watch.mark_length
        if mark_end <= start:
            continue
        before = text[position : max(match.start(), position)]
        shown += before
        _note_printed(watch, before)
        hidden = typing().hidden
        if hidden:
            lines = [] if watch.after_answer is None else [line for line in watch.after_answer.split(b"\n")[:-1] if line.strip() != b""]
            watch.asking, watch.ask, watch.refused, watch.after_answer = True, watch.ask + 1, len(lines) == 1, None
            watch.whose = "" if match.group(2) is None else match.group(2).decode(errors="replace")
            shown += SUDO_NUDGE
        if as_given:
            shown += SUDO_RS_PROMPT_WORDS if hidden else text[max(match.start(), position) : match.end()]
        else:
            shown += text[max(mark_end, position) : match.end()]
        position = match.end()
    rest = text[position:]
    shown += rest
    _note_printed(watch, rest)
    watch.tail = text[-watch.tail_length :]
    return bytes(shown)


# Called with everything typed into the task. Says whether the task's question ended with it, which the pages are then told.
def watch_input(watch: SudoWatch, data: bytes) -> bool:
    if not watch.asking:
        return False
    if any(key in data for key in SUDO_GIVE_UP_KEYS):
        watch.asking, watch.after_answer = False, None
        return True
    if any(key in data for key in SUDO_ANSWER_KEYS):
        watch.asking, watch.after_answer = False, b""
        return True
    return False


def _note_printed(watch: SudoWatch, printed: bytes) -> None:
    if watch.after_answer is None:
        return
    watch.after_answer += printed
    if len(watch.after_answer) > SUDO_AFTER_ANSWER_BYTES:
        watch.after_answer = None
