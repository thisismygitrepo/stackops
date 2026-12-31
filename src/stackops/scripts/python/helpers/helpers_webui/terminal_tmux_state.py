import inspect
import shutil
import subprocess
from typing import TypedDict, get_args

from stackops.scripts.python.helpers.helpers_devops.cli_config_tmux import (
    TMUX_PRESET_COLOURS,
    TmuxInstallLocation,
    _paths,  # pyright: ignore[reportPrivateUsage]
    _stackops_local_config_text,  # pyright: ignore[reportPrivateUsage]
    status,
)
from stackops.scripts.python.helpers.helpers_sessions._tmux_backend import list_session_names
from stackops.scripts.python.helpers.helpers_webui.terminal_tmux_constants import (
    TMUX_ANSWER_TIMEOUT_SECONDS,
    TMUX_BARE_SPECIALS,
    TMUX_COLOUR_OPTION,
    TMUX_DOUBLE_QUOTED,
    TMUX_ESCAPED_CHARACTER,
    TMUX_FRAMEWORK_FILES,
    TMUX_OPTION_LINE,
    TMUX_PROGRAM,
    TMUX_SHELL_READS,
)


# `sessions` counts what is running in tmux. None running means no tmux to reload.
class TmuxProgram(TypedDict):
    installed: bool
    version: str
    sessions: int


# `elsewhere` says the framework is not in the folder the commands install it in, and was found where the file tmux reads leads: Oh My
# Tmux's own installer keeps it in a folder of its own choosing. The commands neither install nor update it there.
class TmuxFramework(TypedDict):
    path: str
    exists: bool
    elsewhere: bool


# The file tmux reads. `link_target` is where it leads when it is a link, and `leads_to_framework` says that place is inside Oh My Tmux.
class TmuxSettingsFile(TypedDict):
    path: str
    exists: bool
    link_target: str
    leads_to_framework: bool


# The file the person's own look is kept in. `stackops` says it is the look StackOps ships, unchanged. `colours` holds the theme colours it
# sets, in a preset's order, and is empty unless it sets all of them as plain text; `preset` names the preset they equal, or is empty.
class TmuxLook(TypedDict):
    path: str
    exists: bool
    problem: str
    stackops: bool
    colours: list[str]
    preset: str


# One option the look's file sets. `value` is what to type to set it again: the text itself when `plain`, and the right-hand side as the file
# has it when the shell would read more into it (another option's name behind a dollar sign). The file can set an option more than once, the
# last line wins, and the command rewrites the first: `places` counts the lines.
class TmuxOption(TypedDict):
    name: str
    value: str
    plain: bool
    places: int


class TmuxPreset(TypedDict):
    name: str
    colours: list[str]


# One of the two places tmux keeps its settings in, with the file it reads there. `in_use` says that file or the look beside it is there,
# which is what makes the place worth offering.
class TmuxPlace(TypedDict):
    location: TmuxInstallLocation
    path: str
    in_use: bool


# What the tmux style page shows before anything is pressed. `supported` is false on Windows itself, where the commands refuse to run.
class TmuxStyleState(TypedDict):
    supported: bool
    location: TmuxInstallLocation
    default_location: TmuxInstallLocation
    places: list[TmuxPlace]
    tmux: TmuxProgram
    framework: TmuxFramework
    settings: TmuxSettingsFile
    look: TmuxLook
    options: list[TmuxOption]
    presets: list[TmuxPreset]


# The place the commands act on when none is named, read from the command itself.
TMUX_DEFAULT_LOCATION: TmuxInstallLocation = inspect.signature(status).parameters["location"].default


# What to type for the right-hand side of an assignment, and whether that is plain text.
def _read_value(written: str) -> tuple[str, bool]:
    if written.startswith("'"):
        end = written.find("'", 1)
        return (written[1:end], True) if end > 0 else (written, False)
    if written.startswith('"'):
        quoted = TMUX_DOUBLE_QUOTED.match(written)
        if quoted is None:
            return written, False
        if TMUX_SHELL_READS.search(quoted.group(1)) is not None:
            return quoted.group(0), False
        return TMUX_ESCAPED_CHARACTER.sub(r"\1", quoted.group(1)), True
    bare = written.split(maxsplit=1)[0] if written != "" else ""
    return bare, not any(character in bare for character in TMUX_BARE_SPECIALS)


def read_tmux_style(location: TmuxInstallLocation, system_name: str) -> TmuxStyleState:
    paths = _paths(location)
    link_target = paths.config_path.resolve(strict=False) if paths.config_path.is_symlink() else None
    framework_dir = paths.framework_dir
    if (
        link_target is not None
        and not link_target.is_relative_to(framework_dir.resolve())
        and link_target.name == TMUX_FRAMEWORK_FILES[0]
        and all(link_target.with_name(name).is_file() for name in TMUX_FRAMEWORK_FILES)
    ):
        framework_dir = link_target.parent
    tmux: TmuxProgram = {"installed": False, "version": "", "sessions": 0}
    program = shutil.which(TMUX_PROGRAM)
    if program is not None and system_name != "Windows":
        answer = subprocess.run([program, "-V"], check=True, capture_output=True, encoding="utf-8", stdin=subprocess.DEVNULL, timeout=TMUX_ANSWER_TIMEOUT_SECONDS)
        tmux = {"installed": True, "version": answer.stdout.strip().removeprefix(TMUX_PROGRAM).strip(), "sessions": len(list_session_names())}
    look: TmuxLook = {"path": str(paths.local_config_path), "exists": paths.local_config_path.exists(), "problem": "", "stackops": False, "colours": [], "preset": ""}
    options: dict[str, TmuxOption] = {}
    text = ""
    if look["exists"]:
        try:
            text = paths.local_config_path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            look["problem"] = "It does not hold text."
        except OSError as error:
            look["problem"] = f"""{error.strerror or error}."""
    look["stackops"] = text != "" and text == _stackops_local_config_text()
    for line in text.splitlines():
        found = TMUX_OPTION_LINE.match(line)
        if found is None:
            continue
        name = found.group(1)
        value, plain = _read_value(written=found.group(2).strip())
        options[name] = {"name": name, "value": value, "plain": plain, "places": options[name]["places"] + 1 if name in options else 1}
    presets: list[TmuxPreset] = [{"name": name, "colours": list(colours)} for name, colours in TMUX_PRESET_COLOURS.items()]
    colour_names = [TMUX_COLOUR_OPTION.format(place=place) for place in range(1, len(presets[0]["colours"]) + 1)]
    if all(name in options and options[name]["plain"] for name in colour_names):
        look["colours"] = [options[name]["value"] for name in colour_names]
        lowered = [colour.lower() for colour in look["colours"]]
        look["preset"] = next((preset["name"] for preset in presets if [colour.lower() for colour in preset["colours"]] == lowered), "")
    return {
        "supported": system_name != "Windows",
        "location": location,
        "default_location": TMUX_DEFAULT_LOCATION,
        "places": [
            {"location": place, "path": str(_paths(place).config_path), "in_use": _paths(place).config_path.exists() or _paths(place).local_config_path.exists()}
            for place in get_args(TmuxInstallLocation)
        ],
        "tmux": tmux,
        "framework": {"path": str(framework_dir), "exists": framework_dir.exists(), "elsewhere": framework_dir != paths.framework_dir},
        "settings": {
            "path": str(paths.config_path), "exists": paths.config_path.exists(), "link_target": "" if link_target is None else str(link_target),
            "leads_to_framework": link_target is not None and link_target.is_relative_to(framework_dir.resolve()),
        },
        "look": look,
        "options": list(options.values()),
        "presets": presets,
    }
