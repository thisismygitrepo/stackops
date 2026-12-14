import os
import sys
from functools import partial
from typing import Annotated, Final

import typer
from typer._click.exceptions import UsageError


NON_INTERACTIVE_ENVIRONMENT: Final[dict[str, str]] = {"STACKOPS_NON_INTERACTIVE": "1", "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
PER_COMMAND_VARIABLES: Final[tuple[str, ...]] = (*NON_INTERACTIVE_ENVIRONMENT, "OP_PROGRAM_PATH")


def is_interactive() -> bool:
    disabled = os.environ.get("STACKOPS_NON_INTERACTIVE", "").casefold() in {"1", "true", "yes"}
    return not disabled and sys.stdin.isatty() and sys.stdout.isatty()


def describe_non_interactive_cause() -> str:
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        return "standard input or output is not a terminal"
    return "non-interactive mode is on here, through --non-interactive or STACKOPS_NON_INTERACTIVE in this shell's environment (`unset STACKOPS_NON_INTERACTIVE` turns the latter off)"


def require_interactive(action: str) -> None:
    if not is_interactive():
        raise UsageError(
            f"""{action} requires an interactive terminal, but {describe_non_interactive_cause()}. Supply explicit inputs or use the command's noninteractive alternative."""
        )


def terminal_session_environment() -> dict[str, str]:
    # A terminal session is for a person and outlives the command that starts it, so it is not given what describes that one command:
    # whether it may prompt, and where its shell wrapper waits for a handoff script. Its shells would otherwise inherit both for good.
    return {name: value for name, value in os.environ.items() if name not in PER_COMMAND_VARIABLES}


def _restore_environment(name: str, value: str | None) -> None:
    if value is None:
        os.environ.pop(name, None)
    else:
        os.environ[name] = value


def configure_interaction(
    ctx: typer.Context,
    non_interactive: Annotated[
        bool,
        typer.Option("--non-interactive", "-N", envvar="STACKOPS_NON_INTERACTIVE", help="Never prompt or open a picker/editor, including in a terminal. Also enabled automatically without a terminal."),
    ] = False,
) -> None:
    if non_interactive or not is_interactive():
        for name, value in NON_INTERACTIVE_ENVIRONMENT.items():
            previous = os.environ.get(name)
            os.environ[name] = value
            ctx.call_on_close(partial(_restore_environment, name, previous))
