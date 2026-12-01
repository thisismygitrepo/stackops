import os
import shutil
import subprocess
from collections.abc import Mapping
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.terminal_pwsh_constants import (
    OH_MY_POSH_PROGRAM,
    PWSH_ANSWER_TIMEOUT_SECONDS,
    PWSH_FACTS_SCRIPT,
    PWSH_LOCAL_APP_DATA_VARIABLE,
    PWSH_PICKER_TOOL,
    PWSH_PROGRAM,
    PWSH_PROMPT_LINE,
    PWSH_PROMPT_SETTINGS,
    PWSH_THEME_FILE_ENDING,
    PWSH_THEMES_UNDER_APP_DATA,
    PWSH_THEMES_VARIABLE,
    PwshPromptInUse,
)


# What the PowerShell prompt sheet shows before anything is chosen. `themes_folder` is where the command looks for themes, empty when it has
# nowhere to look, and `themes_found` says the folder is there. `theme` is the name in use when `in_use` is "theme", and `settings_file` the
# file the profile's line names. Nothing of the profile's text leaves this module. When PowerShell is missing, only `installed`,
# `oh_my_posh`, `picker_tool` and the themes folder say anything.
class PwshThemeState(TypedDict):
    installed: bool
    version: str
    oh_my_posh: bool
    picker_tool: bool
    themes_folder: str
    themes_found: bool
    profile_path: str
    profile_exists: bool
    in_use: PwshPromptInUse
    theme: str
    settings_file: str
    problem: str


# `environment` is what a command started from the page runs with. `facts` keeps PowerShell's answer about its version and its profile, by
# the program's path: asking takes most of a second, and neither changes while the server runs.
def read_pwsh_theme_state(environment: Mapping[str, str], facts: dict[str, tuple[str, str]]) -> PwshThemeState:
    search_path = environment.get("PATH")
    themes_folder = environment.get(PWSH_THEMES_VARIABLE, "")
    if themes_folder == "" and environment.get(PWSH_LOCAL_APP_DATA_VARIABLE, "") != "":
        themes_folder = str(Path(environment[PWSH_LOCAL_APP_DATA_VARIABLE]).joinpath(*PWSH_THEMES_UNDER_APP_DATA))
    state: PwshThemeState = {
        "installed": False, "version": "", "oh_my_posh": shutil.which(OH_MY_POSH_PROGRAM, path=search_path) is not None,
        "picker_tool": shutil.which(PWSH_PICKER_TOOL, path=search_path) is not None,
        "themes_folder": themes_folder, "themes_found": themes_folder != "" and Path(themes_folder).is_dir(),
        "profile_path": "", "profile_exists": False, "in_use": "none", "theme": "", "settings_file": "", "problem": "",
    }
    program = shutil.which(PWSH_PROGRAM, path=search_path)
    if program is None:
        return state
    if program not in facts:
        answer = subprocess.run(
            [program, "-NoProfile", "-NoLogo", "-Command", PWSH_FACTS_SCRIPT], check=True, capture_output=True, encoding="utf-8", stdin=subprocess.DEVNULL,
            timeout=PWSH_ANSWER_TIMEOUT_SECONDS,
        )
        lines = [line.strip() for line in answer.stdout.splitlines() if line.strip() != ""]
        # The two answers are the last two lines: a PowerShell can print a notice of its own ahead of them.
        if len(lines) < 2:
            raise ValueError("PowerShell did not say where its profile is.")
        facts[program] = (lines[-2], lines[-1])
    version, profile_text = facts[program]
    profile = Path(profile_text)
    state = {**state, "installed": True, "version": version, "profile_path": str(profile), "profile_exists": profile.is_file()}
    if not state["profile_exists"]:
        return state
    try:
        text = profile.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        return {**state, "in_use": "unreadable", "problem": "It does not hold text."}
    except OSError as error:
        return {**state, "in_use": "unreadable", "problem": f"""{error.strerror or error}."""}
    line = PWSH_PROMPT_LINE.search(text)
    if line is None:
        return state
    named = PWSH_PROMPT_SETTINGS.search(line.group(0))
    if named is None:
        return {**state, "in_use": "builtin"}
    single, double, bare = named.groups()
    settings_file = single.replace("''", "'") if single is not None else double if double is not None else bare
    file_name = settings_file.replace("\\", "/").rsplit("/", maxsplit=1)[-1]
    # A theme is a file of the themes folder. Compared the way the system compares paths, so a different case on Windows still counts.
    in_folder = themes_folder != "" and os.path.normcase(os.path.normpath(os.path.dirname(settings_file))) == os.path.normcase(os.path.normpath(themes_folder))
    if in_folder and file_name.endswith(PWSH_THEME_FILE_ENDING):
        return {**state, "in_use": "theme", "theme": file_name.removesuffix(PWSH_THEME_FILE_ENDING), "settings_file": settings_file}
    return {**state, "in_use": "own", "settings_file": settings_file}
