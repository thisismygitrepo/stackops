from typing import Annotated

import typer

from stackops.utils.cli_utils.interaction import require_interactive
from stackops.utils.cloud.encryption import EncryptionModeOrNoneChoice

CLOUD_SETUP_HELP = "Select an rclone remote, its root folder and the encryption of copies, and create or update the StackOps config and schema."
SETUP_HELP = "Guided creation of StackOps user configuration files."


def _select_remote(remote_names: tuple[str, ...], configured_remote: str | None) -> str:
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice

    default_remote = configured_remote if configured_remote in remote_names else remote_names[0]
    return ask_choice(
        "Default rclone remote",
        help_text=(
            "StackOps stores the name of an existing rclone remote here; credentials remain in rclone's own config. "
            "The name is saved without its trailing colon."
        ),
        choices=remote_names,
        default=default_remote,
    )


def setup_cloud(
    cloud: Annotated[
        str | None,
        typer.Option("--cloud", "-c", help="Use this existing rclone remote instead of prompting."),
    ] = None,
    root: Annotated[
        str | None,
        typer.Option("--root", "-R", help="Use this folder on the remote as the root of inferred paths instead of prompting."),
    ] = None,
    encryption: Annotated[
        EncryptionModeOrNoneChoice | None,
        typer.Option("--encryption", "-e", help="Encrypt cloud copy by default: symmetric/s, asymmetric/a, or none/n for plaintext, instead of prompting."),
    ] = None,
    yes: Annotated[bool, typer.Option("--yes", "-y", help="Write without confirmation or further questions. Requires --cloud; leaves a root or encryption that is not passed as it is.")] = False,
) -> None:
    from rich.console import Console
    from rich.panel import Panel
    from rich.table import Table

    from stackops.scripts.python.helpers.helpers_devops.cli_config_setup_config import (
        exit_with_setup_error,
        load_stackops_config_for_setup,
        write_stackops_config,
    )
    from stackops.scripts.python.helpers.helpers_devops.register_interactive import ask_choice, ask_text
    from stackops.utils.cloud.defaults import BUILTIN_DEFAULT_CLOUD_ROOT
    from stackops.utils.cloud.encryption import ENCRYPTION_MODES, EncryptionMode, parse_encryption_mode
    from stackops.utils.cloud.rclone import list_remote_names
    from stackops.utils.managed_files import get_managed_file_spec, managed_schema_path
    from stackops.utils.schemas.config.config_types import StackOpsConfigValues

    if yes and cloud is None:
        exit_with_setup_error("--yes requires --cloud so the selected remote is explicit.")
    if cloud is None or not yes:
        require_interactive("Configure a cloud; supply --cloud NAME --yes")

    try:
        remote_names = list_remote_names()
    except RuntimeError as exc:
        exit_with_setup_error(
            f"Could not inspect rclone remotes:\n{exc}\n\n"
            "Create or repair an rclone remote with:\n"
            "  rclone config"
        )
    if len(remote_names) == 0:
        exit_with_setup_error(
            "No rclone remotes are configured. StackOps stores a remote name, not cloud credentials.\n\n"
            "Create a remote first:\n"
            "  rclone config\n\n"
            "Then rerun:\n"
            "  devops config setup cloud"
        )

    config_spec = get_managed_file_spec("config")
    config_path = config_spec.user_path
    schema_path = managed_schema_path(spec=config_spec, data_path=config_path)
    existing_config = load_stackops_config_for_setup()
    configured_remote = existing_config.get("default_rclone_config") if existing_config is not None else None
    if cloud is None:
        selected_remote = _select_remote(remote_names=remote_names, configured_remote=configured_remote)
    else:
        selected_remote = cloud.strip()
        if selected_remote == "":
            exit_with_setup_error("--cloud must name an existing rclone remote.")
        if selected_remote.endswith(":"):
            exit_with_setup_error("Pass the rclone remote name without its trailing colon.")
        if selected_remote not in remote_names:
            exit_with_setup_error(
                f"Rclone remote {selected_remote!r} does not exist. Available remotes: {', '.join(remote_names)}\n\n"
                "Create another remote with:\n"
                "  rclone config"
            )

    selected_root = existing_config.get("default_cloud_root") if existing_config is not None else None
    if root is not None:
        selected_root = root.strip()
        if selected_root == "":
            exit_with_setup_error("--root must name a folder on the remote.")
    elif not yes:
        selected_root = ask_text(
            "Remote root",
            help_text="The folder on the remote that cloud sync and cloud copy keep inferred paths under when --root is omitted.",
            default=selected_root if selected_root is not None else BUILTIN_DEFAULT_CLOUD_ROOT,
        )
    selected_encryption: EncryptionMode | None = existing_config.get("default_cloud_encryption") if existing_config is not None else None
    if encryption is not None or not yes:
        encryption_answer = encryption if encryption is not None else ask_choice(
            "Encryption of cloud copies",
            help_text="What cloud copy does when neither --encryption nor a password is passed. An encrypted copy is kept as NAME.gpg on the remote.",
            choices=("none", *ENCRYPTION_MODES),
            default=selected_encryption if selected_encryption is not None else "none",
        )
        selected_encryption = None if encryption_answer in ("none", "n") else parse_encryption_mode(encryption_answer, label="--encryption")
    values: StackOpsConfigValues = {"default_rclone_config": selected_remote}
    if selected_root is not None:
        values["default_cloud_root"] = selected_root
    if selected_encryption is not None:
        values["default_cloud_encryption"] = selected_encryption
    elif existing_config is not None:
        existing_config.pop("default_cloud_encryption", None)

    config_action = "Create" if existing_config is None else "Update"

    summary = Table.grid(padding=(0, 2))
    summary.add_column(style="bold cyan", no_wrap=True)
    summary.add_column(overflow="fold")
    summary.add_row("Action", config_action)
    summary.add_row("Rclone remote", selected_remote)
    summary.add_row("Remote root", selected_root if selected_root is not None else f"{BUILTIN_DEFAULT_CLOUD_ROOT} (built-in)")
    summary.add_row("Copy encryption", selected_encryption if selected_encryption is not None else "none")
    summary.add_row("Config", config_path.as_posix())
    summary.add_row("Schema", schema_path.as_posix())
    console = Console()
    console.print(Panel(summary, title="Cloud Configuration", border_style="cyan", padding=(1, 2)))
    if not yes and not typer.confirm("Write this configuration?", default=True):
        raise typer.Exit(code=0)

    write_stackops_config(existing_config=existing_config, values=values)
    console.print(
        Panel(
            f"Default cloud is now [bold]{selected_remote}[/bold].\n"
            "Commands that omit --cloud will use this rclone remote.",
            title="Configuration Saved",
            border_style="green",
            padding=(1, 2),
        )
    )


def get_app() -> typer.Typer:
    from stackops.scripts.python.helpers.helpers_devops import cli_config_setup_domains as setup_domains
    from stackops.scripts.python.helpers.helpers_devops import cli_config_setup_local_model as setup_local_model
    from stackops.scripts.python.helpers.helpers_devops import cli_config_setup_multiplexer as setup_multiplexer
    from stackops.scripts.python.helpers.helpers_devops import cli_config_setup_tools as setup_tools

    app = typer.Typer(
        help=SETUP_HELP, no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    app.command("cloud", no_args_is_help=False, help=f"⛅ <c> {CLOUD_SETUP_HELP}")(setup_cloud)
    app.command("c", no_args_is_help=False, help=CLOUD_SETUP_HELP, hidden=True)(setup_cloud)
    app.command("agent", no_args_is_help=False, help=f"🤖 <a> {setup_tools.AGENT_SETUP_HELP}")(setup_tools.setup_agent)
    app.command("a", no_args_is_help=False, help=setup_tools.AGENT_SETUP_HELP, hidden=True)(setup_tools.setup_agent)
    app.command("multiplexer", no_args_is_help=False, help=f"🪟 <m> {setup_multiplexer.MULTIPLEXER_SETUP_HELP}")(setup_multiplexer.setup_multiplexer)
    app.command("m", no_args_is_help=False, help=setup_multiplexer.MULTIPLEXER_SETUP_HELP, hidden=True)(setup_multiplexer.setup_multiplexer)
    app.command("local-model", no_args_is_help=False, help=f"🦙 <L> {setup_local_model.LOCAL_MODEL_SETUP_HELP}")(setup_local_model.setup_local_model)
    app.command("L", no_args_is_help=False, help=setup_local_model.LOCAL_MODEL_SETUP_HELP, hidden=True)(setup_local_model.setup_local_model)
    app.command("editor", no_args_is_help=False, help=f"📝 <e> {setup_tools.EDITOR_SETUP_HELP}")(setup_tools.setup_editor)
    app.command("e", no_args_is_help=False, help=setup_tools.EDITOR_SETUP_HELP, hidden=True)(setup_tools.setup_editor)
    app.command("browser", no_args_is_help=False, help=f"🌐 <b> {setup_tools.BROWSER_SETUP_HELP}")(setup_tools.setup_browser)
    app.command("b", no_args_is_help=False, help=setup_tools.BROWSER_SETUP_HELP, hidden=True)(setup_tools.setup_browser)
    app.command("data", no_args_is_help=False, help=f"💾 <d> {setup_domains.DATA_SETUP_HELP}")(setup_domains.setup_data)
    app.command("d", no_args_is_help=False, help=setup_domains.DATA_SETUP_HELP, hidden=True)(setup_domains.setup_data)
    app.command("dotfiles", no_args_is_help=False, help=f"📄 <f> {setup_domains.DOTFILES_SETUP_HELP}")(setup_domains.setup_dotfiles)
    app.command("f", no_args_is_help=False, help=setup_domains.DOTFILES_SETUP_HELP, hidden=True)(setup_domains.setup_dotfiles)
    app.command("layouts", no_args_is_help=False, help=f"🧩 <l> {setup_domains.LAYOUTS_SETUP_HELP}")(setup_domains.setup_layouts)
    app.command("l", no_args_is_help=False, help=setup_domains.LAYOUTS_SETUP_HELP, hidden=True)(setup_domains.setup_layouts)
    app.command("secrets", no_args_is_help=False, help=f"🔐 <s> {setup_domains.SECRETS_SETUP_HELP}")(setup_domains.setup_secrets)
    app.command("s", no_args_is_help=False, help=setup_domains.SECRETS_SETUP_HELP, hidden=True)(setup_domains.setup_secrets)
    return app
