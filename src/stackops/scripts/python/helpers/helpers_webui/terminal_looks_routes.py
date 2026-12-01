import os
import platform
import subprocess
from typing import cast, get_args

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from stackops.scripts.python.helpers.helpers_devops.cli_config_tmux import TmuxInstallLocation
from stackops.scripts.python.helpers.helpers_webui.runs import build_run_environment
from stackops.scripts.python.helpers.helpers_webui.terminal_pwsh_state import read_pwsh_theme_state
from stackops.scripts.python.helpers.helpers_webui.terminal_tmux_state import TMUX_DEFAULT_LOCATION, read_tmux_style
from stackops.scripts.python.helpers.helpers_webui.terminal_winterm_constants import WINDOWS_TERMINAL_APP_DATA_VARIABLE
from stackops.scripts.python.helpers.helpers_webui.terminal_winterm_state import read_windows_terminal_state


# What the tmux style page and the PowerShell prompt and Windows Terminal colours sheets read beyond what their commands print: where each
# look stands on this machine. Every change goes through the commands themselves, so nothing here writes. The three sit under
# /api/terminal/tmux-style, /api/terminal/pwsh-theme and /api/terminal/windows-terminal-theme.
def terminal_looks_routes() -> list[Route]:
    pwsh_facts: dict[str, tuple[str, str]] = {}

    def tmux_style(request: Request) -> JSONResponse:
        location = request.query_params.get("location", TMUX_DEFAULT_LOCATION)
        if location not in get_args(TmuxInstallLocation):
            return JSONResponse({"error": f"""`location` must be one of {", ".join(get_args(TmuxInstallLocation))}."""}, status_code=400)
        try:
            return JSONResponse(read_tmux_style(location=cast(TmuxInstallLocation, location), system_name=platform.system()))
        except (OSError, subprocess.SubprocessError) as error:
            return JSONResponse({"error": f"""tmux is installed but did not answer: {error}"""}, status_code=502)

    def pwsh_theme(_request: Request) -> JSONResponse:
        try:
            return JSONResponse(read_pwsh_theme_state(environment=build_run_environment(interactive=False), facts=pwsh_facts))
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            return JSONResponse({"error": f"""PowerShell is installed but did not answer: {error}"""}, status_code=502)

    def windows_terminal_theme(_request: Request) -> JSONResponse:
        return JSONResponse(read_windows_terminal_state(system_name=platform.system(), local_app_data=os.environ.get(WINDOWS_TERMINAL_APP_DATA_VARIABLE, "")))

    return [
        Route("/api/terminal/tmux-style", tmux_style),
        Route("/api/terminal/pwsh-theme", pwsh_theme),
        Route("/api/terminal/windows-terminal-theme", windows_terminal_theme),
    ]
