from typing import Final

# sudo takes its password prompt from this variable unless the command passes its own with `-p`.
SUDO_PROMPT_VARIABLE: Final[str] = "SUDO_PROMPT"
# What a task's sudo is given as its prompt: a mark only this task's watcher knows, then the usual words. sudo turns `%%` into `%` and
# `%p` into the account whose password it wants. sudo-rs prints the whole of it as it is.
SUDO_MARK_TEMPLATE: Final[str] = "[stackops-ask:{token}:%%]"
SUDO_PROMPT_WORDS: Final[str] = "[sudo] password for %p: "
SUDO_ACCOUNT_ESCAPE: Final[str] = "%p"
# The longest account name read out of a prompt.
SUDO_ACCOUNT_BYTES: Final[int] = 64
SUDO_TOKEN_BYTES: Final[int] = 8
# What sudo-rs is left showing between its own brackets once the mark is taken out: the word it shows when it is given no prompt.
SUDO_RS_PROMPT_WORDS: Final[bytes] = b"authenticate"
# Put into a task's output wherever its question starts or ends. A terminal shows nothing for it; the page takes it as the moment to ask
# the server how the task's question stands (`console_session.js` names the same number).
SUDO_NUDGE: Final[bytes] = b"\x1b]7717;sudo\x07"
# What a task printed since its last answer is kept up to this much, to tell a refused password from a new question.
SUDO_AFTER_ANSWER_BYTES: Final[int] = 1024
# The keys that end a question when typed: Enter as a terminal sends it and as a program does, and Ctrl+C and Ctrl+D.
SUDO_ANSWER_KEYS: Final[tuple[bytes, ...]] = (b"\r", b"\n")
SUDO_GIVE_UP_KEYS: Final[tuple[bytes, ...]] = (b"\x03", b"\x04")
SUDO_INTERRUPT_KEY: Final[bytes] = b"\x03"
