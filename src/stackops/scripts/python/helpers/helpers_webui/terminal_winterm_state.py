import json
import shutil
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.terminal_winterm_constants import (
    WINDOWS_TERMINAL_SETTINGS_PLACES,
    WINDOWS_TERMINAL_SHELLS,
    WindowsTerminalInUse,
)


# What the Windows Terminal colours sheet shows before anything is chosen. `supported` is false off Windows, and `shell` says a PowerShell
# is there to run the command's script. `settings_path` is the settings file the command changes, empty when there is none. `scheme` is the
# name in use, or `light` and `dark` for a pair, and `listed` says the command's list holds it: the list is the schemes the file itself
# describes, which leaves out the ones built into Windows Terminal. `schemes` counts that list. `own_profiles` counts the profiles that set
# a scheme of their own and so do not follow the one chosen here. `comments` says the file has comments, which the command drops when it
# saves. Nothing else of the file leaves this module.
class WindowsTerminalState(TypedDict):
    supported: bool
    shell: bool
    settings_path: str
    problem: str
    in_use: WindowsTerminalInUse
    scheme: str
    light: str
    dark: str
    listed: bool
    schemes: int
    own_profiles: int
    comments: bool


# Windows Terminal allows comments in its settings file, which the JSON reader here does not. The text without them, and whether there were any.
def _without_comments(text: str) -> tuple[str, bool]:
    kept: list[str] = []
    found = False
    in_string = False
    index = 0
    while index < len(text):
        character = text[index]
        if in_string:
            # A backslash takes the next character with it, so an escaped quote does not end the string.
            step = 2 if character == "\\" else 1
            kept.append(text[index : index + step])
            in_string = character != '"'
            index += step
            continue
        ending = "\n" if text.startswith("//", index) else "*/" if text.startswith("/*", index) else ""
        if ending == "":
            in_string = character == '"'
            kept.append(character)
            index += 1
            continue
        found = True
        end = text.find(ending, index + 2)
        index = len(text) if end < 0 else end + (0 if ending == "\n" else 2)
    return "".join(kept), found


def _as_object(value: object) -> dict[str, object]:
    return cast(dict[str, object], value) if isinstance(value, dict) else {}


def _as_objects(value: object) -> list[dict[str, object]]:
    return [_as_object(item) for item in cast(list[object], value)] if isinstance(value, list) else []


def read_windows_terminal_state(system_name: str, local_app_data: str) -> WindowsTerminalState:
    state: WindowsTerminalState = {
        "supported": system_name == "Windows", "shell": any(shutil.which(shell) is not None for shell in WINDOWS_TERMINAL_SHELLS), "settings_path": "",
        "problem": "", "in_use": "none", "scheme": "", "light": "", "dark": "", "listed": False, "schemes": 0, "own_profiles": 0, "comments": False,
    }
    if not state["supported"] or local_app_data == "":
        return state
    settings_file = next((path for path in (Path(local_app_data).joinpath(*place) for place in WINDOWS_TERMINAL_SETTINGS_PLACES) if path.exists()), None)
    if settings_file is None:
        return state
    state["settings_path"] = str(settings_file)
    try:
        # PowerShell 5 writes the file with a byte order mark, which this encoding takes off.
        text, state["comments"] = _without_comments(text=settings_file.read_text(encoding="utf-8-sig"))
        settings = _as_object(json.loads(text))
    except (OSError, UnicodeDecodeError) as error:
        return {**state, "in_use": "unknown", "problem": str(error)}
    except json.JSONDecodeError as error:
        return {**state, "in_use": "unknown", "problem": f"""It is not valid JSON: {error.msg}, on line {error.lineno}."""}
    names = {name for name in (scheme.get("name") for scheme in _as_objects(settings.get("schemes"))) if isinstance(name, str) and name.strip() != ""}
    profiles = settings.get("profiles")
    # `profiles` is either the list of profiles itself or an object that holds the list beside the defaults every profile starts from.
    profile_list = _as_objects(profiles) if isinstance(profiles, list) else _as_objects(_as_object(profiles).get("list"))
    state = {**state, "schemes": len(names), "own_profiles": sum(1 for profile in profile_list if "colorScheme" in profile)}
    chosen = _as_object(_as_object(profiles).get("defaults")).get("colorScheme")
    if isinstance(chosen, str) and chosen != "":
        return {**state, "in_use": "scheme", "scheme": chosen, "listed": chosen in names}
    pair = _as_object(chosen)
    light, dark = pair.get("light"), pair.get("dark")
    if isinstance(light, str) and isinstance(dark, str):
        return {**state, "in_use": "pair", "light": light, "dark": dark}
    return state
