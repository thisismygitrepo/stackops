import shlex


def parse_startup_command(command_text: str) -> tuple[str, ...]:
    if any(character in command_text for character in ("\n", "\r", "\0")):
        raise ValueError("Startup command must be a single line without control characters.")
    if command_text != command_text.strip():
        raise ValueError("Startup command must not have leading or trailing whitespace.")
    if command_text == "":
        raise ValueError("Startup command cannot be empty.")
    try:
        tokens = shlex.split(command_text)
    except ValueError as error:
        raise ValueError(f"""Invalid quoting in startup command '{command_text}': {error}""") from error
    if not tokens:
        raise ValueError("Startup command cannot be empty.")
    return tuple(tokens)
