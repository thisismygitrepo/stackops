"""Cloud management commands - lazy loading subcommands."""

from stackops.utils.cli_utils.standard_streams import use_utf8_standard_streams
from stackops.utils.schemas.config.migration_until_2028_01_json_to_yaml import migrate_stackops_config_json_to_yaml
from stackops.utils.source_of_truth import DOTFILES_STACKOPS_CONFIG_PATH
from typing import Annotated, Literal
from pathlib import Path
from contextlib import redirect_stdout
import sys
import json

import typer

from stackops.utils.cli_utils.alias_markers import apply_alias_markers
from stackops.utils.cloud.defaults import DEFAULT_CLOUD_ENCRYPTION_HELP, DEFAULT_CLOUD_ROOT_HELP, read_default_cloud_config
from stackops.utils.default_multiplexer import DEFAULT_SESSION_MULTIPLEXER_HELP
from stackops.utils.cloud.encryption import EncryptionModeChoice, EncryptionModeOrNoneChoice
from stackops.utils.cloud.share_models import ShareLinkTypeChoice, ShareScopeChoice


defaults = read_default_cloud_config()


def sync(
    source: Annotated[str, typer.Argument(help="source")],
    target: Annotated[str, typer.Argument(help="target")],
    transfers: Annotated[int, typer.Option("--transfers", "-T", help="Number of threads in syncing.")] = 10,
    root: Annotated[str | None, typer.Option("--root", "-R", help=f"Remote root. {DEFAULT_CLOUD_ROOT_HELP}")] = None,
    bisync: Annotated[bool, typer.Option("--bisync", "-b", help="Bidirectional sync.")] = False,
    resync: Annotated[bool, typer.Option("--resync", "-r", help="Initialize or recover --bisync state. Omit for normal bidirectional syncs.")] = False,
    delete: Annotated[
        bool,
        typer.Option("--delete", "-D", help="Delete destination-only files during one-way sync. Bisync always propagates deletions; this flag changes their timing."),
    ] = False,
    verbose: Annotated[bool, typer.Option("--verbose", "-v", help="Show the rclone command being executed.")] = False,
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print a completion receipt as JSON.")] = False,
) -> None:
    """🔄 Synchronize files/folders between local and cloud storage."""
    from stackops.scripts.python.helpers.helpers_cloud.cloud_sync import main as sync_main
    from stackops.utils.cloud.defaults import resolve_cloud_root
    from stackops.utils.cloud.rclone import RcloneCommandError

    try:
        resolved_root = resolve_cloud_root(root=root)
        with redirect_stdout(sys.stderr if output_json else sys.stdout):
            receipt = sync_main(source=source, target=target, transfers=transfers, root=resolved_root, bisync=bisync, resync=resync, delete=delete, verbose=verbose)
        if output_json:
            typer.echo(json.dumps(receipt))
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RcloneCommandError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=error.returncode) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error


def copy(
    source: Annotated[str, typer.Argument(help="📂 file/folder path to be taken from here.")],
    target: Annotated[str, typer.Argument(help="🎯 file/folder path to be be sent to here.")],
    transfers: Annotated[int, typer.Option("--transfers", "-T", help="🔀 Number of concurrent file transfers.")] = 32,
    overwrite: Annotated[bool, typer.Option("--overwrite", "-o", help="📝 Overwrite existing file.")] = defaults["overwrite"],
    share_scope: Annotated[ShareScopeChoice | None, typer.Option("--share-scope", "-s", help="🔗 Share link scope: anonymous/a or organization/o.")] = None,
    share_type: Annotated[ShareLinkTypeChoice | None, typer.Option("--share-type", "-t", help="🔗 Share link type: view/v, edit/e, or embed/m.")] = None,
    record_group: Annotated[str, typer.Option("--record-group", "-g", help="🗂 Group name for mapper/data.yaml. Used when --record-name is passed.")] = "default",
    record_name: Annotated[str | None, typer.Option("--record-name", "-n", help="🏷 Record the upload in mapper/data.yaml with this entry name.")] = None,
    record_os: Annotated[str, typer.Option("--record-os", "-F", help="💻 OS filter for recorded uploads. Comma-separated: linux,darwin,windows. Defaults to all.")] = "linux,darwin,windows",
    rel2home: Annotated[bool, typer.Option("--relative-to-home", "-r", help="🏠 Relative to `myhome` folder")] = defaults["rel2home"],
    root: Annotated[str | None, typer.Option("--root", "-R", help=f"🌳 Remote root. {DEFAULT_CLOUD_ROOT_HELP}")] = None,
    pwd: Annotated[str | None, typer.Option("--password", "-p", help="🔒 Symmetric GPG encryption password. Implies --encryption symmetric when omitted.")] = defaults["pwd"],
    password_name: Annotated[
        str | None,
        typer.Option("--password-name", "-P", help="🔐 Exact StackOps secrets login name containing PASSWORD. Implies --encryption symmetric when omitted."),
    ] = None,
    encryption: Annotated[
        EncryptionModeOrNoneChoice | None,
        typer.Option("--encryption", "-e", help=f"🔐 Encryption mode: symmetric/s, asymmetric/a, or none/n for plaintext. A password implies symmetric. {DEFAULT_CLOUD_ENCRYPTION_HELP}"),
    ] = None,
    zip_: Annotated[bool, typer.Option("--zip", "-z", help="📦 Compress uploads and extract downloads.")] = defaults["zip"],
    os_specific: Annotated[bool, typer.Option("--os-specific", "-O", help="💻 choose path specific for this OS.")] = defaults["os_specific"],
    password_file: Annotated[Path | None, typer.Option("--password-file", "-f", help="Read the encryption password from a file; '-' reads stdin.")] = None,
    password_env: Annotated[str | None, typer.Option("--password-env", "-E", help="Environment variable containing the encryption password.")] = None,
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print resolved paths and share links as JSON.")] = False,
) -> None:
    """📤 Upload or 📥 Download files/folders to/from cloud storage services."""
    from stackops.scripts.python.helpers.helpers_cloud.cloud_copy import main as copy_main
    from stackops.utils.cloud.defaults import read_default_cloud_encryption, resolve_cloud_root

    supplied_password_sources = sum(password_source is not None for password_source in (pwd, password_name, password_file, password_env))
    if supplied_password_sources > 1:
        raise typer.BadParameter("Choose one password source: --password, --password-name, --password-file, or --password-env.")
    resolved_encryption: EncryptionModeChoice | None
    match encryption:
        case "none" | "n":
            if supplied_password_sources > 0:
                raise typer.BadParameter("--encryption none cannot be combined with a password.")
            resolved_encryption = None
        case None:
            resolved_encryption = read_default_cloud_encryption() if supplied_password_sources == 0 else None
        case _:
            resolved_encryption = encryption
    if output_json and resolved_encryption in {"symmetric", "s"} and supplied_password_sources == 0:
        raise typer.BadParameter("Provide --password-name, --password-file, or --password-env with symmetric encryption and --json.")
    if password_file is not None or password_env is not None:
        from stackops.utils.cli_utils.secret_input import read_secret_input

        pwd = read_secret_input(value=None, file=password_file, env=password_env, prompt="Encryption password")
    with redirect_stdout(sys.stderr if output_json else sys.stdout):
        receipt = copy_main(
            source=source, target=target, transfers=transfers, overwrite=overwrite,
            share_scope=share_scope, share_type=share_type, record_group=record_group,
            record_name=record_name, record_os=record_os, rel2home=rel2home, root=resolve_cloud_root(root=root),
            pwd=pwd, password_name=password_name, encryption=resolved_encryption, zip_=zip_, os_specific=os_specific,
        )
    if output_json:
        typer.echo(json.dumps(receipt))


def mount(
    clouds: Annotated[
        list[str] | None,
        typer.Argument(help="Comma-separated cloud names to mount, for example drive,dropbox. Omit to select multiple interactively."),
    ] = None,
    destination: Annotated[str | None, typer.Option("--destination", "-d", help="destination to mount")] = None,
    network: Annotated[str | None, typer.Option("--network", "-n", help="Windows network mount target, for example X:")] = None,
    backend: Annotated[Literal["tmux", "t", "tuios", "u"] | None, typer.Option("--backend", "-b", help=f"Session multiplexer for Linux/macOS: tmux/t or tuios/u. {DEFAULT_SESSION_MULTIPLEXER_HELP}")] = None,
    daemon: Annotated[bool, typer.Option("--daemon", "-D", help="Keep mounts running in the background independently of a terminal.")] = False,
    output_json: Annotated[bool, typer.Option("--json", "-j", help="Print background mount locations and process identities as JSON.")] = False,
    timeout: Annotated[float, typer.Option("--timeout", "-T", min=1, help="Seconds to wait for each background mount.")] = 30.0,
) -> None:
    """🔗 Mount cloud storage services as local drives."""
    from stackops.scripts.python.helpers.helpers_cloud.cloud_mount import mount as mount_main
    with redirect_stdout(sys.stderr if output_json else sys.stdout):
        receipt = mount_main(clouds=clouds, destination=destination, network=network, backend=backend, daemon=daemon, output_json=output_json, timeout=timeout)
    if output_json:
        typer.echo(json.dumps(receipt))


def transfer(
    source: Annotated[str, typer.Argument(help="Source path (machine:path)")],
    target: Annotated[str, typer.Argument(help="Target path (machine:path)")],
    recursive: Annotated[bool, typer.Option("--recursive", "-r", help="Send recursively.")] = False,
    zip_first: Annotated[bool, typer.Option("--zip-first", "-z", help="Zip before sending.")] = False,
    cloud: Annotated[bool, typer.Option("--cloud", "-c", help="Transfer through the cloud.")] = False,
    overwrite_existing: Annotated[bool, typer.Option("--overwrite", "-o", help="Overwrite existing files on remote when sending from local to remote.")] = False,
    password_file: Annotated[Path | None, typer.Option("--password-file", "-f", help="Read the SSH password from a file; '-' reads stdin.")] = None,
    password_env: Annotated[str | None, typer.Option("--password-env", "-E", help="Environment variable containing the SSH password.")] = None,
) -> None:
    """📦 File transfer utility through SSH."""
    from stackops.scripts.python.ftpx import ftpx as ftpx_impl
    ftpx_impl(source=source, target=target, recursive=recursive, zip_first=zip_first, cloud=cloud, overwrite_existing=overwrite_existing, password_file=password_file, password_env=password_env)


def get_app() -> typer.Typer:
    from stackops.utils.cli_utils.interaction import configure_interaction
    from stackops.utils.cloud.onedrive.cli import get_app as get_onedrive_app
    from stackops.utils.constants import AGENT_SKILL_HINT

    app = typer.Typer(
        add_completion=False, no_args_is_help=True, help="☁ Cloud management commands", epilog=AGENT_SKILL_HINT,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    app.callback()(configure_interaction)

    app.command(name="sync", no_args_is_help=True, short_help="🔄 <s> Synchronize files/folders between local and cloud storage.")(sync)
    app.command(name="s", no_args_is_help=True, hidden=True)(sync)

    app.command(name="copy", no_args_is_help=True, short_help="📤 <c> Upload or 📥 Download files/folders to/from cloud storage.")(copy)
    app.command(name="c", no_args_is_help=True, hidden=True)(copy)

    app.command(name="mount", short_help="🔗 <m> Mount cloud storage services as local drives.")(mount)
    app.command(name="m", hidden=True)(mount)

    app.command(name="transfer", no_args_is_help=True, short_help="📦 <t> Transfer files between machine:path endpoints through SSH.")(transfer)
    app.command(name="t", no_args_is_help=True, hidden=True)(transfer)

    app.add_typer(get_onedrive_app(), name="onedrive", help="🔷 <o> Access OneDrive through Microsoft Graph.")
    app.add_typer(get_onedrive_app(), name="o", help="Access OneDrive through Microsoft Graph.", hidden=True)

    return apply_alias_markers(app)


def main() -> None:
    use_utf8_standard_streams()
    migrate_stackops_config_json_to_yaml(config_path=DOTFILES_STACKOPS_CONFIG_PATH)
    app = get_app()
    app()


if __name__ == "__main__":
    main()
