from typing import Annotated

import typer

from stackops.utils.cli_utils.interaction import require_interactive
from stackops.utils.schemas.config.browser_types import BrowserName
from stackops.utils.schemas.config.editor_types import Editor
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS

AGENT_SETUP_HELP = "Select the default coding agent and save it in the StackOps config."
EDITOR_SETUP_HELP = "Select the default editor and save it in the StackOps config."
BROWSER_SETUP_HELP = "Select the default browser and save it in the StackOps config."


def setup_agent(
    agent: Annotated[
        AGENTS | None,
        typer.Option("--agent", "-a", help="Use this agent instead of prompting."),
    ] = None,
) -> None:
    from typing import cast, get_args

    from rich.console import Console
    from rich.panel import Panel

    from stackops.scripts.python.helpers.helpers_devops.cli_config_setup_config import load_stackops_config_for_setup, write_stackops_config
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice
    from stackops.utils.managed_files import get_managed_file_spec

    if agent is None:
        require_interactive("Select the default agent; supply --agent NAME")
    existing_config = load_stackops_config_for_setup()
    configured_agent = existing_config.get("default_agent") if existing_config is not None else None
    agent_choices = cast(tuple[AGENTS, ...], get_args(AGENTS))
    selected_agent: AGENTS = agent if agent is not None else ask_choice(
        "Default agent",
        help_text="Agent commands that omit --agent use this one.",
        choices=agent_choices,
        default=configured_agent if configured_agent is not None else agent_choices[0],
    )
    write_stackops_config(existing_config=existing_config, values={"default_agent": selected_agent})
    Console().print(
        Panel(
            f"Default agent is now [bold]{selected_agent}[/bold] in {get_managed_file_spec("config").user_path}.",
            title="Configuration Saved",
            border_style="green",
            padding=(1, 2),
        )
    )


def setup_editor(
    editor: Annotated[
        Editor | None,
        typer.Option("--editor", "-e", help="Use this editor instead of prompting."),
    ] = None,
) -> None:
    from rich.console import Console
    from rich.panel import Panel

    from stackops.scripts.python.helpers.helpers_devops.cli_config_setup_config import load_stackops_config_for_setup, write_stackops_config
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice
    from stackops.utils.default_editor import BUILTIN_DEFAULT_EDITOR
    from stackops.utils.managed_files import get_managed_file_spec
    from stackops.utils.schemas.config.editor_types import EDITORS

    if editor is None:
        require_interactive("Select the default editor; supply --editor NAME")
    existing_config = load_stackops_config_for_setup()
    configured_editor = existing_config.get("default_editor") if existing_config is not None else None
    selected_editor: Editor = editor if editor is not None else ask_choice(
        "Default editor",
        help_text="Edit commands that omit --editor open the file with this one.",
        choices=EDITORS,
        default=configured_editor if configured_editor is not None else BUILTIN_DEFAULT_EDITOR,
    )
    write_stackops_config(existing_config=existing_config, values={"default_editor": selected_editor})
    Console().print(
        Panel(
            f"Default editor is now [bold]{selected_editor}[/bold] in {get_managed_file_spec("config").user_path}.",
            title="Configuration Saved",
            border_style="green",
            padding=(1, 2),
        )
    )


def setup_browser(
    browser: Annotated[
        BrowserName | None,
        typer.Option("--browser", "-b", help="Use this browser instead of prompting."),
    ] = None,
) -> None:
    from rich.console import Console
    from rich.panel import Panel

    from stackops.scripts.python.helpers.helpers_devops.cli_config_setup_config import load_stackops_config_for_setup, write_stackops_config
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice
    from stackops.utils.default_browser import BUILTIN_DEFAULT_BROWSER
    from stackops.utils.managed_files import get_managed_file_spec
    from stackops.utils.schemas.config.browser_types import BROWSER_NAMES

    if browser is None:
        require_interactive("Select the default browser; supply --browser NAME")
    existing_config = load_stackops_config_for_setup()
    configured_browser = existing_config.get("default_browser") if existing_config is not None else None
    selected_browser: BrowserName = browser if browser is not None else ask_choice(
        "Default browser",
        help_text="agents browser commands that omit --browser use this one. Saved profiles need chrome, brave, edge or firefox.",
        choices=BROWSER_NAMES,
        default=configured_browser if configured_browser is not None else BUILTIN_DEFAULT_BROWSER,
    )
    write_stackops_config(existing_config=existing_config, values={"default_browser": selected_browser})
    Console().print(
        Panel(
            f"Default browser is now [bold]{selected_browser}[/bold] in {get_managed_file_spec("config").user_path}.",
            title="Configuration Saved",
            border_style="green",
            padding=(1, 2),
        )
    )
