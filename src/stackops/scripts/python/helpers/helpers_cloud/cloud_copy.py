"""
CC
"""

from pathlib import Path
from typing import TYPE_CHECKING, Literal
from zipfile import BadZipFile
from zlib import error as ZlibError

from stackops.scripts.python.helpers.helpers_cloud.cloud_copy_artifacts import (
    prepared_upload_path,
    restore_staged_download,
    staged_download,
)
from stackops.utils.io import GpgCommandError
from stackops.utils.cloud.encryption import EncryptionMode, EncryptionModeChoice, parse_encryption_mode
from stackops.utils.cloud import rclone_wrapper
from stackops.utils.cloud.rclone import (
    RcloneCommandError,
    RcloneConfigError,
    parse_share_link_type,
    parse_share_scope,
)
from stackops.utils.cloud.share_models import ShareLinkOptions, ShareLinkTypeChoice, ShareScopeChoice
from stackops.utils.cloud.defaults import CloudConfig, read_default_cloud_config
from stackops.utils.cloud.target_conflict import TargetConflictAction, TargetConflictError, apply_target_conflict_action

if TYPE_CHECKING:
    from stackops.scripts.python.helpers.helpers_cloud.backup_registration import BackupRegistrationResult


defaults = read_default_cloud_config()


class ShareUrlDownloadError(RuntimeError):
    pass


def _resolve_encryption_mode(*, encryption: EncryptionModeChoice | None, pwd: str | None) -> EncryptionMode | None:
    encryption_mode = None if encryption is None else parse_encryption_mode(encryption, label="--encryption")
    if pwd is not None:
        if pwd == "":
            raise ValueError("--password must be non-empty.")
        if encryption_mode == "asymmetric":
            raise ValueError("--password cannot be used with --encryption asymmetric.")
        encryption_mode = "symmetric"
    return encryption_mode


def _resolve_password(*, pwd: str | None, password_name: str | None) -> str | None:
    if pwd is not None and password_name is not None:
        raise ValueError("--password and --password-name cannot be used together.")
    if password_name is None:
        return pwd

    from stackops.secrets.passwords import read_named_password

    return read_named_password(password_name=password_name)


def _resolve_share_options(*, share_scope: ShareScopeChoice | None, share_type: ShareLinkTypeChoice | None) -> ShareLinkOptions | None:
    if share_scope is None and share_type is None:
        return None
    scope = None if share_scope is None else parse_share_scope(share_scope, label="--share-scope")
    link_type = None if share_type is None else parse_share_link_type(share_type, label="--share-type")
    return ShareLinkOptions(scope=scope, link_type=link_type)


def _download_url_to_path(*, url: str, destination: Path) -> Path:
    from urllib.parse import urlparse

    import requests

    parsed_url = urlparse(url)
    if parsed_url.scheme not in {"http", "https"} or parsed_url.netloc == "":
        raise ShareUrlDownloadError("share_url must be a valid http(s) URL.")

    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with requests.get(url, allow_redirects=True, stream=True, timeout=60) as response:
            try:
                response.raise_for_status()
            except requests.HTTPError as error:
                status_code = error.response.status_code if error.response is not None else "unknown"
                raise ShareUrlDownloadError(f"HTTP download failed with status code {status_code}.") from error
            with destination.open("wb") as output:
                for chunk in response.iter_content(chunk_size=8192 * 40):
                    if chunk:
                        output.write(chunk)
    except requests.RequestException as error:
        raise ShareUrlDownloadError(f"HTTP download failed: {type(error).__name__}.") from error
    except OSError as error:
        raise ShareUrlDownloadError(f"Could not write downloaded file: {error}") from error
    return destination


def download_from_share_url(
    *,
    share_url: str,
    target_path: Path,
    zip_requested: bool,
    encryption_mode: EncryptionMode | None,
    pwd: str | None,
    on_conflict: TargetConflictAction,
) -> Path:
    direct_download_url = rclone_wrapper.google_drive_direct_download_url(share_url=share_url)
    download_url = share_url if direct_download_url is None else direct_download_url
    with staged_download(
        target_path=target_path,
        zip_requested=zip_requested,
        encryption_mode=encryption_mode,
    ) as staged:
        _download_url_to_path(url=download_url, destination=staged.artifact_path)
        restored_path = restore_staged_download(
            staged=staged,
            zip_requested=zip_requested,
            encryption_mode=encryption_mode,
            pwd=pwd,
        )
        return apply_target_conflict_action(
            staged_path=restored_path,
            target_path=staged.target_path,
            on_conflict=on_conflict,
        )


def _split_remote_spec(value: str) -> tuple[str, str] | None:
    if ":" not in value or (len(value) > 1 and value[1] == ":"):
        return None
    cloud_name, remote_value = value.split(":", 1)
    return cloud_name, remote_value


def _strip_artifact_suffixes(remote_path: Path, *, zip_requested: bool, encryption_mode: EncryptionMode | None) -> str:
    remote_value = remote_path.as_posix()
    if encryption_mode is not None and remote_value.endswith(".gpg"):
        remote_value = remote_value.removesuffix(".gpg")
    if zip_requested and remote_value.endswith(".zip"):
        remote_value = remote_value.removesuffix(".zip")
    return remote_value


def _record_upload(
    *,
    source_path: Path,
    original_target: str,
    cloud: str,
    remote_path: Path,
    share_url: str | None,
    zip_requested: bool,
    encryption_mode: EncryptionMode | None,
    rel2home: bool,
    record_group: str,
    record_name: str,
    record_os: str,
    expand_symbol: str,
) -> "BackupRegistrationResult":
    from stackops.scripts.python.helpers.helpers_cloud.backup_registration import register_backup_entry

    original_target_parts = _split_remote_spec(original_target)
    if original_target_parts is not None and original_target_parts[1] == expand_symbol:
        path_cloud = f"{cloud}:{expand_symbol}"
    else:
        remote_value = _strip_artifact_suffixes(
            remote_path,
            zip_requested=zip_requested,
            encryption_mode=encryption_mode,
        )
        path_cloud = f"{cloud}:{remote_value}"
    return register_backup_entry(
        path_local=source_path.as_posix(),
        group=record_group,
        entry_name=record_name,
        path_cloud=path_cloud,
        share_url=share_url,
        zip_=zip_requested,
        encryption=encryption_mode,
        password=None,
        rel2home=rel2home,
        os=record_os,
        note=None,
    )


def _resolve_record_name(record_name: str | None) -> str | None:
    if record_name is None:
        return None
    normalized_record_name = record_name.strip()
    if normalized_record_name == "":
        raise ValueError("--record-name must be non-empty.")
    return normalized_record_name


def main(
    source: str,
    target: str,
    transfers: int,
    overwrite: bool,
    share_scope: ShareScopeChoice | None,
    share_type: ShareLinkTypeChoice | None,
    record_group: str,
    record_name: str | None,
    record_os: str,
    rel2home: bool,
    root: str,
    pwd: str | None,
    password_name: str | None,
    encryption: EncryptionModeChoice | None,
    zip_: bool,
    os_specific: bool,
) -> dict[str, str | None]:
    """📤 Upload or 📥 Download files/folders to/from cloud storage services like Google Drive, Dropbox, OneDrive, etc."""
    from rich.console import Console
    from rich.text import Text
    from stackops.scripts.python.helpers.helpers_cloud.cloud_copy_summary import cloud_copy_summary
    from stackops.scripts.python.helpers.helpers_cloud.cloud_path_resolver import ES, parse_cloud_source_target
    from stackops.utils.cloud.default_remote import DefaultRcloneRemoteConfigError
    console = Console()
    error_console = Console(stderr=True)
    original_source = source
    original_target = target

    try:
        resolved_pwd = _resolve_password(pwd=pwd, password_name=password_name)
        encryption_mode = _resolve_encryption_mode(encryption=encryption, pwd=resolved_pwd)
        if encryption_mode == "symmetric" and resolved_pwd is None:
            from stackops.utils.cli_utils.secret_input import read_secret_input

            resolved_pwd = read_secret_input(value=None, file=None, env=None, prompt="Encryption password; alternatively pass --password-name, --password-file, or --password-env")
        share_options = _resolve_share_options(share_scope=share_scope, share_type=share_type)
        resolved_record_name = _resolve_record_name(record_name)
    except (OSError, TypeError, ValueError) as error:
        error_console.print(Text(f"""❌ Invalid cloud copy configuration: {error}""", style="red"))
        raise SystemExit(1) from None

    cloud_config_explicit = CloudConfig(
        cloud="",
        overwrite=overwrite,
        share=share_options is not None,
        rel2home=rel2home,
        root=root,
        pwd=resolved_pwd,
        encryption=encryption_mode,
        zip=zip_,
        os_specific=os_specific,
    )

    try:
        cloud, source, target = parse_cloud_source_target(
            cloud_config_explicit=cloud_config_explicit,
            source=source,
            target=target,
        )
    except DefaultRcloneRemoteConfigError as error:
        error_console.print(
            Text(
                f"""❌ {error}
For this command, replace a leading :path with REMOTE:path.""",
                style="red",
            )
        )
        raise SystemExit(1) from None
    except ValueError as error:
        error_console.print(Text(f"""❌ Invalid cloud copy paths: {error}""", style="red"))
        raise SystemExit(1) from None

    operation: Literal["download", "upload"]
    # The remote side is the one written as CLOUD:path. A cloud's name can also occur inside a local path, so only that prefix counts.
    if source.startswith(f"{cloud}:"):
        operation = "download"
        if resolved_record_name is not None:
            error_console.print(Text("❌ --record-name is only supported for uploads to cloud targets.", style="red"))
            raise SystemExit(1)
        target = str(Path(target).expanduser().absolute())
    elif target.startswith(f"{cloud}:"):
        operation = "upload"
        source = str(Path(source).expanduser().absolute())
    else:
        error_console.print(Text(f"""❌ Cloud '{cloud}' not found in source or target""", style="red"))
        raise SystemExit(1)

    if resolved_record_name is not None:
        from stackops.scripts.python.helpers.helpers_cloud.backup_registration import resolve_backup_registration_options

        try:
            resolve_backup_registration_options(local_path=Path(source), os_filter=record_os, rel2home=rel2home)
        except ValueError as error:
            error_console.print(Text(f"""❌ Invalid upload recording options: {error}""", style="red"))
            raise SystemExit(1) from None

    console.print(
        cloud_copy_summary(
            operation=operation,
            cloud=cloud,
            original_source=original_source,
            original_target=original_target,
            source=source,
            target=target,
            config=cloud_config_explicit,
            transfers=transfers,
            share_options=share_options,
        )
    )

    share_url: str | None = None
    if operation == "download":
        target_path = Path(target)
        remote_path = Path(source.replace(cloud + ":", ""))
        try:
            with staged_download(
                target_path=target_path,
                zip_requested=cloud_config_explicit["zip"],
                encryption_mode=cloud_config_explicit["encryption"],
            ) as staged:
                rclone_wrapper.from_cloud(
                    local_path=staged.artifact_path,
                    cloud=cloud,
                    remote_path=remote_path,
                    transfers=transfers,
                    verbose=False,
                    show_progress=True,
                )
                restored_path = restore_staged_download(
                    staged=staged,
                    zip_requested=cloud_config_explicit["zip"],
                    encryption_mode=cloud_config_explicit["encryption"],
                    pwd=cloud_config_explicit["pwd"],
                )
                downloaded_path = apply_target_conflict_action(
                    staged_path=restored_path,
                    target_path=staged.target_path,
                    on_conflict="overwrite-target" if cloud_config_explicit["overwrite"] else "throw-error",
                )
        except TargetConflictError:
            error_console.print(
                Text(
                    f"""❌ Download failed: Target contains conflicting files: {target_path}
Use --overwrite to replace the target, or choose a different target.""",
                    style="red",
                )
            )
            raise SystemExit(1) from None
        except (BadZipFile, GpgCommandError, OSError, RcloneCommandError, RcloneConfigError, ValueError, ZlibError) as error:
            error_console.print(Text(f"""❌ Download failed: {error}""", style="red"))
            raise SystemExit(1) from None
        console.print(Text(f"""✅ Download completed. Saved to: {downloaded_path}""", style="green"))

    else:
        source_path = Path(source)
        remote_path = Path(target.replace(cloud + ":", ""))
        try:
            with prepared_upload_path(
                local_path=source_path,
                zip_requested=cloud_config_explicit["zip"],
                encryption_mode=cloud_config_explicit["encryption"],
                pwd=cloud_config_explicit["pwd"],
            ) as upload_path:
                share_url = rclone_wrapper.to_cloud(
                    local_path=upload_path,
                    cloud=cloud,
                    remote_path=remote_path,
                    overwrite=cloud_config_explicit["overwrite"],
                    share=cloud_config_explicit["share"],
                    share_options=share_options,
                    verbose=False,
                    show_progress=True,
                    transfers=transfers,
                )
        except (GpgCommandError, OSError, RcloneCommandError, RcloneConfigError) as error:
            error_console.print(Text(f"""❌ Upload failed: {error}""", style="red"))
            raise SystemExit(1) from None
        console.print(Text(f"""✅ Upload completed. Saved to: {target}""", style="green"))

        if cloud_config_explicit["share"] and share_url is None:
            raise RuntimeError("Share was requested but rclone did not return a share URL.")
        if resolved_record_name is not None:
            try:
                registration = _record_upload(
                    source_path=source_path,
                    original_target=original_target,
                    cloud=cloud,
                    remote_path=remote_path,
                    share_url=share_url,
                    zip_requested=cloud_config_explicit["zip"],
                    encryption_mode=cloud_config_explicit["encryption"],
                    rel2home=cloud_config_explicit["rel2home"],
                    record_group=record_group,
                    record_name=resolved_record_name,
                    record_os=record_os,
                    expand_symbol=ES,
                )
            except (OSError, ValueError) as error:
                error_console.print(Text(f"""❌ Upload succeeded, but recording failed: {error}""", style="red"))
                raise SystemExit(1) from None
            action = "Updated" if registration["replaced"] else "Added"
            console.print(Text(f"""📝 {action} backup entry: {registration['entry_name']}
Data file: {registration['backup_path']}"""))
        if share_url is not None:
            console.print(Text(f"""🔗 Share URL: {share_url}"""))
            direct_download_url = rclone_wrapper.google_drive_direct_download_url(share_url=share_url)
            if direct_download_url is not None:
                console.print(Text(f"""⬇️ Direct download URL: {direct_download_url}"""))
    return {"status": "completed", "operation": operation, "source": source, "target": target, "remote": cloud, "share_url": share_url}
