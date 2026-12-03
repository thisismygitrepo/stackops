from typing import Callable, Any, cast, Union, Literal, override
from contextlib import ExitStack
import subprocess
from pathlib import Path, PurePosixPath, PureWindowsPath
import platform
from tempfile import TemporaryDirectory, TemporaryFile

import rich.console

from stackops.utils.machine.specs import MachineSpecs
from stackops.utils.code import get_uv_command
from stackops.utils.cli_utils.terminal import Response
from stackops.utils.accessories import pprint, randstr
from stackops.utils.meta import lambda_to_python_script
from stackops.utils.ssh_utils.abc import DEFAULT_PICKLE_SUBDIR, STACKOPS_REQUIREMENT
from stackops.utils.ssh_utils.connection_target import resolve_ssh_connection_profile
from stackops.utils.ssh_utils.open_ssh_config import lookup_open_ssh_config
from stackops.utils.ssh_utils.transfer_archive import create_transfer_archive, extract_uploaded_archive, remote_transfer_archive


class SSH:
    @staticmethod
    def _callable_name(func: Callable[..., Any]) -> str:
        func_name = getattr(func, "__name__", None)
        if isinstance(func_name, str):
            return func_name
        return func.__class__.__name__

    @staticmethod
    def from_config_file(host: str) -> "SSH":
        return SSH(host=host, username=None, hostname=None, ssh_key_path=None, password=None, port=22, enable_compression=False)

    def __init__(
        self,
        host: str | None,
        username: str | None,
        hostname: str | None,
        ssh_key_path: str | None,
        password: str | None,
        port: int,
        enable_compression: bool,
    ):
        self.password = password
        self.enable_compression = enable_compression

        self.host: str | None = None
        self.hostname: str
        self.username: str
        self.port: int = port
        self.proxycommand: str | None = None
        import paramiko
        import getpass
        from stackops.utils.ssh_utils.host_key_verification import connect_with_verified_host_key

        connection_profile = resolve_ssh_connection_profile(
            host=host,
            username=username,
            hostname=hostname,
            ssh_key_path=ssh_key_path,
            port=port,
            local_username=getpass.getuser(),
            ssh_config_lookup=lookup_open_ssh_config,
        )
        connection_target = connection_profile.target
        self.host = connection_target.host
        self.hostname = connection_target.hostname
        self.username = connection_target.username
        self.port = connection_target.port
        self.proxycommand = connection_target.proxy_command
        self.ssh_key_path = (
            str(Path(connection_target.ssh_key_path).expanduser().absolute()) if connection_target.ssh_key_path is not None else None
        )
        pprint(
            {
                "host": self.host,
                "hostname": self.hostname,
                "username": self.username,
                "password": "***",
                "port": self.port,
                "key_filename": self.ssh_key_path,
                "proxycommand": self.proxycommand,
            },
            title="SSHing To",
        )
        use_automatic_authentication = password is None
        self.ssh: paramiko.SSHClient = connect_with_verified_host_key(
            profile=connection_profile,
            password=self.password,
            passphrase=None,
            key_filename=self.ssh_key_path,
            allow_agent=use_automatic_authentication,
            look_for_keys=use_automatic_authentication,
            compress=self.enable_compression,
        ).client
        try:
            self.sftp: paramiko.SFTPClient | None = self.ssh.open_sftp()
        except Exception as err:
            self.sftp = None
            print(f"""WARNING: Failed to open SFTP connection to {self.hostname}. Error Details: {err}\nData transfer may be affected!""")
        from rich.progress import Progress, SpinnerColumn, TextColumn, BarColumn, FileSizeColumn, TransferSpeedColumn

        class RichProgressWrapper:
            def __init__(self, **kwargs: Any):
                self.kwargs = kwargs
                self.progress: Progress | None = None
                self.task: Any | None = None

            def __enter__(self) -> "RichProgressWrapper":
                self.progress = Progress(
                    SpinnerColumn(), TextColumn("[bold blue]{task.description}"), BarColumn(), FileSizeColumn(), TransferSpeedColumn()
                )
                self.progress.start()
                self.task = self.progress.add_task("Transferring...", total=0)
                return self

            def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
                if self.progress:
                    self.progress.stop()

            def view_bar(self, transferred: int, total: int) -> None:
                if self.progress and self.task is not None:
                    self.progress.update(self.task, completed=transferred, total=total)

        self.tqdm_wrap = RichProgressWrapper
        from stackops.utils.machine.specs import get_machine_specs, MACHINE_SPECS_COMMAND_NAME

        self.local_specs: MachineSpecs = get_machine_specs()
        # The remote OS is unknown here: POSIX shells expand ~, Windows OpenSSH's default cmd needs %USERPROFILE%, PowerShell needs $env:USERPROFILE.
        specs_commands = (
            f"""~/.local/bin/utils machine {MACHINE_SPECS_COMMAND_NAME}""",
            f"""%USERPROFILE%\\.local\\bin\\utils.exe machine {MACHINE_SPECS_COMMAND_NAME}""",
            f"""& "$env:USERPROFILE\\.local\\bin\\utils.exe" machine {MACHINE_SPECS_COMMAND_NAME}""",
        )
        json_str = ""
        for specs_command in specs_commands:
            json_str = self.run_shell_cmd_on_remote(
                command=specs_command, verbose_output=False, description="Getting remote machine specs", strict_stderr=False, strict_return_code=False
            ).op.strip()
            if json_str.startswith("{"):
                break
        if not json_str.startswith("{"):
            raise RuntimeError(f"""Could not read machine specs from {self.hostname}; is the stackops `utils` CLI installed in ~/.local/bin there?""")
        import ast

        self.remote_specs: MachineSpecs = cast(MachineSpecs, ast.literal_eval(json_str))
        self.terminal_responses: list[Response] = []

        from rich import inspect

        console = rich.console.Console()

        from io import StringIO

        local_buffer = StringIO()
        remote_buffer = StringIO()
        local_console = rich.console.Console(file=local_buffer, width=40)
        remote_console = rich.console.Console(file=remote_buffer, width=40)
        inspect(
            type("LocalInfo", (object,), dict(self.local_specs))(),
            value=False,
            title="SSHing From",
            docs=False,
            dunder=False,
            sort=False,
            console=local_console,
        )
        inspect(
            type("RemoteInfo", (object,), dict(self.remote_specs))(),
            value=False,
            title="SSHing To",
            docs=False,
            dunder=False,
            sort=False,
            console=remote_console,
        )
        local_lines = local_buffer.getvalue().split("\n")
        remote_lines = remote_buffer.getvalue().split("\n")
        max_lines = max(len(local_lines), len(remote_lines))
        for i in range(max_lines):
            left = local_lines[i] if i < len(local_lines) else ""
            right = remote_lines[i] if i < len(remote_lines) else ""
            console.print(f"{left:<50} {right}")

    def __enter__(self) -> "SSH":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        self.close()

    def close(self) -> None:
        if self.sftp is not None:
            self.sftp.close()
            self.sftp = None
        self.ssh.close()

    def restart_computer(self) -> Response:
        return self.run_shell_cmd_on_remote(
            command="Restart-Computer -Force" if self.remote_specs["system"] == "Windows" else "sudo reboot",
            verbose_output=True,
            description="",
            strict_stderr=False,
            strict_return_code=False,
        )

    def send_ssh_key(self, pubkey_path: str | None) -> Response:
        """Authorize a local public key on the remote (Windows or POSIX), idempotently.

        pubkey_path None picks the first of ~/.ssh/id_ed25519.pub, id_ecdsa.pub, id_rsa.pub that exists."""
        from stackops.scripts.python.helpers.helpers_network.ssh.ssh_deploy_key_remote import DEPLOYMENT_MARKER, build_key_deployment_command
        from stackops.scripts.python.helpers.helpers_network.ssh.ssh_public_keys import read_public_key_file

        if pubkey_path is None:
            default_keys = [Path.home() / ".ssh" / name for name in ("id_ed25519.pub", "id_ecdsa.pub", "id_rsa.pub")]
            key_file = next((path for path in default_keys if path.is_file()), None)
            if key_file is None:
                raise RuntimeError(f"""No public key found (tried {", ".join(str(path) for path in default_keys)}); pass pubkey_path.""")
        else:
            key_file = Path(pubkey_path).expanduser().absolute()
        windows = self.remote_specs["system"] == "Windows"
        deployments = [build_key_deployment_command(record=record, windows=windows) for record in read_public_key_file(path=key_file)]
        responses = [
            self._execute_remote_command(
                command=deployment.command,
                verbose_output=False,
                description=f"Authorizing {key_file.name} on {self.hostname}",
                strict_stderr=False,
                strict_return_code=True,
                input_text=deployment.stdin_text,
            )
            for deployment in deployments
        ]
        for response in responses:
            if response.op.strip() != DEPLOYMENT_MARKER:
                raise RuntimeError(f"""Key deployment on {self.hostname} did not confirm success: {response.op.strip() or "<empty>"}""")
        return responses[-1]

    def get_remote_repr(self, add_machine: bool = False) -> str:
        return f"{self.username}@{self.hostname}:{self.port}" + (
            f" [{self.remote_specs['system']}][{self.remote_specs['distro']}]" if add_machine else ""
        )

    def get_local_repr(self, add_machine: bool = False) -> str:
        import getpass

        return f"{getpass.getuser()}@{platform.node()}" + (f" [{platform.system()}][{self.local_specs['distro']}]" if add_machine else "")

    def get_ssh_conn_str(self, command: str) -> str:
        return (
            "ssh "
            + (f" -i {self.ssh_key_path}" if self.ssh_key_path is not None else "")
            + self.get_remote_repr(add_machine=False).replace(":", " -p ")
            + (f" -t {command} " if command != "" else " ")
        )

    @override
    def __repr__(self) -> str:
        return f"local {self.get_local_repr(add_machine=True)} >>> SSH TO >>> remote {self.get_remote_repr(add_machine=True)}"

    def run_shell_cmd_on_local(self, command: str) -> Response:
        print(f"""[LOCAL EXECUTION] Running command on node: {self.local_specs["system"]} Command: {command}""")
        res = Response(cmd=command)
        res.output.returncode = subprocess.run(command, shell=True, check=False).returncode
        return res

    def run_shell_cmd_on_remote(
        self, command: str, verbose_output: bool, description: str, strict_stderr: bool, strict_return_code: bool
    ) -> Response:
        return self._execute_remote_command(command, verbose_output, description, strict_stderr, strict_return_code, input_text=None)

    def _execute_remote_command(
        self, command: str, verbose_output: bool, description: str, strict_stderr: bool, strict_return_code: bool, input_text: str | None
    ) -> Response:
        raw = self.ssh.exec_command(command)
        if input_text is not None:
            with raw[0] as stdin:
                stdin.write(input_text.encode("utf-8"))
        res = Response(stdin=raw[0], stdout=raw[1], stderr=raw[2], cmd=command, desc=description)  # type: ignore
        res.capture()
        stdout_channel = getattr(raw[1], "channel", None)
        if stdout_channel is not None:
            res.output.returncode = stdout_channel.recv_exit_status()
        is_successful = res.is_successful(strict_returcode=strict_return_code, strict_err=strict_stderr)
        if verbose_output:
            res.print(capture=False)
        else:
            res.print_if_unsuccessful(
                desc=description, strict_err=strict_stderr, strict_returncode=strict_return_code, assert_success=False
            )
        if not is_successful:
            command_description = description or "remote command"
            stdout = res.op or "<empty>"
            stderr = res.err or "<empty>"
            raise RuntimeError(
                f"""Remote command failed: {command_description}
Return code: {res.returncode}
stdout:
{stdout}
stderr:
{stderr}"""
            )
        return res

    def _run_py_prep(self, python_code: str, uv_with: list[str] | None, uv_project_dir: str | None, on: Literal["local", "remote"]) -> str:
        py_path = Path.home().joinpath(f"""{DEFAULT_PICKLE_SUBDIR}/ssh_runpy_{randstr()}.py""")
        py_path.parent.mkdir(parents=True, exist_ok=True)
        py_path.write_text(python_code, encoding="utf-8")
        self.copy_from_here(source_path=str(py_path), target_rel2home=None, compress_with_zip=False, recursive=False, overwrite_existing=False)
        if uv_with is not None and len(uv_with) > 0:
            with_clause = " --with " + '"' + ",".join(uv_with) + '"'
        else:
            with_clause = ""
        if uv_project_dir is not None:
            with_clause += f" --project {uv_project_dir}"
        else:
            with_clause += ""
        match on:
            case "local":
                uv_cmd = get_uv_command(platform=self.local_specs["system"])
                py_rel_path = str(py_path.relative_to(Path.home()))
            case "remote":
                uv_cmd = get_uv_command(platform=self.remote_specs["system"])
                py_rel_path = py_path.relative_to(Path.home()).as_posix()
            case _:
                raise ValueError(f"Invalid value for 'on': {on}. Must be 'local' or 'remote'")
        uv_cmd = f"""{uv_cmd} run {with_clause} python {py_rel_path}"""
        return uv_cmd

    def run_py_remotely(
        self,
        python_code: str,
        uv_with: list[str] | None,
        uv_project_dir: str | None,
        description: str,
        verbose_output: bool,
        strict_stderr: bool,
        strict_return_code: bool,
    ) -> Response:
        uv_cmd = self._run_py_prep(python_code=python_code, uv_with=uv_with, uv_project_dir=uv_project_dir, on="remote")
        return self.run_shell_cmd_on_remote(
            command=uv_cmd,
            verbose_output=verbose_output,
            description=description or f"run_py on {self.get_remote_repr(add_machine=False)}",
            strict_stderr=strict_stderr,
            strict_return_code=strict_return_code,
        )

    def run_lambda_function(self, func: Callable[..., Any], import_module: bool, uv_with: list[str] | None, uv_project_dir: str | None) -> Response:
        command = lambda_to_python_script(func, in_global=True, import_module=import_module)
        uv_cmd = self._run_py_prep(python_code=command, uv_with=uv_with, uv_project_dir=uv_project_dir, on="remote")
        if self.remote_specs["system"] == "Linux":
            uv_cmd_modified = f'bash -l -c "{uv_cmd}"'
        else:
            uv_cmd_modified = uv_cmd
        return self.run_shell_cmd_on_remote(
            command=uv_cmd_modified,
            verbose_output=True,
            description=f"run_py_func {self._callable_name(func)} on {self.get_remote_repr(add_machine=False)}",
            strict_stderr=False,
            strict_return_code=True,
        )

    def simple_sftp_get(self, remote_path: str, local_path: Path) -> None:
        if self.sftp is None:
            raise RuntimeError(f"SFTP connection not available for {self.hostname}")
        local_path.parent.mkdir(parents=True, exist_ok=True)
        self.sftp.get(remotepath=remote_path, localpath=str(local_path))

    def _build_remote_path(self, home_dir: str, rel_path: str) -> str:
        if self.remote_specs["system"] == "Windows":
            return str(PureWindowsPath(home_dir) / rel_path)
        return str(PurePosixPath(home_dir) / PurePosixPath(rel_path.replace("\\", "/")))

    def _build_remote_json_output_path(self) -> str:
        output_filename = f"return_{randstr()}.json"
        output_relative_path = f"{DEFAULT_PICKLE_SUBDIR}/{output_filename}"
        return self._build_remote_path(self.remote_specs["home_dir"], output_relative_path)

    def _normalize_rel_path_for_remote(self, rel_path: str) -> str:
        if self.remote_specs["system"] == "Windows":
            return str(PureWindowsPath(rel_path))
        return rel_path.replace("\\", "/")

    def _run_transfer_script(self, script: str, description: str) -> Response:
        return self._execute_remote_command(
            command=f"""{get_uv_command(platform=self.remote_specs["system"])} run python -""",
            input_text=script,
            verbose_output=False,
            description=description,
            strict_stderr=False,
            strict_return_code=True,
        )

    def create_parent_dir_and_check_if_exists(self, path_rel2home: str, overwrite_existing: bool) -> None:
        path_rel2home_normalized = self._normalize_rel_path_for_remote(path_rel2home)

        def create_target_dir(target_rel2home: str, overwrite: bool) -> None:
            from pathlib import Path  # pylint: disable=redefined-outer-name,reimported  # body is emitted as a standalone remote script
            import shutil
            target_path_abs = Path(target_rel2home).expanduser()
            if not target_path_abs.is_absolute():
                target_path_abs = Path.home().joinpath(target_path_abs)
            if overwrite and target_path_abs.exists():
                if str(target_path_abs) == str(Path.home()):
                    raise RuntimeError("Refusing to overwrite home directory!")
                if target_path_abs.is_dir():
                    shutil.rmtree(target_path_abs)
                else:
                    target_path_abs.unlink()
            print(f"Creating directory for path: {target_path_abs}")
            target_path_abs.parent.mkdir(parents=True, exist_ok=True)

        command = lambda_to_python_script(
            lambda: create_target_dir(target_rel2home=path_rel2home_normalized, overwrite=overwrite_existing),
            in_global=True, import_module=False,
        )
        resp = self._run_transfer_script(command, f"Creating target dir {path_rel2home}")
        resp.print(desc=f"Created target dir {path_rel2home}")

    def check_remote_is_dir(self, source_path: Union[str, Path]) -> bool:
        def check_is_dir(path_to_check: str, json_output_path: str) -> bool:
            from pathlib import Path  # pylint: disable=redefined-outer-name,reimported  # body is emitted as a standalone remote script
            import json
            is_directory = Path(path_to_check).expanduser().absolute().is_dir()
            json_result_path = Path(json_output_path)
            json_result_path.parent.mkdir(parents=True, exist_ok=True)
            json_result_path.write_text(json.dumps(is_directory, indent=2), encoding="utf-8")
            print(json_result_path.as_posix())
            return is_directory

        remote_json_output = self._build_remote_json_output_path()
        command = lambda_to_python_script(
            lambda: check_is_dir(path_to_check=str(source_path), json_output_path=remote_json_output),
            in_global=True, import_module=False,
        )
        response = self.run_py_remotely(
            python_code=command,
            uv_with=[STACKOPS_REQUIREMENT],
            uv_project_dir=None,
            description=f"Check if source `{source_path}` is a dir",
            verbose_output=False,
            strict_stderr=False,
            strict_return_code=True,
        )
        remote_json_path = response.op.strip()
        if not remote_json_path:
            raise RuntimeError(f"Failed to check if {source_path} is directory - no response from remote")
        local_json = Path.home().joinpath(f"{DEFAULT_PICKLE_SUBDIR}/local_{randstr()}.json")
        self.simple_sftp_get(remote_path=remote_json_path, local_path=local_json)
        import json
        try:
            result = json.loads(local_json.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, FileNotFoundError) as err:
            raise RuntimeError(f"Failed to check if {source_path} is directory - invalid JSON response: {err}") from err
        finally:
            if local_json.exists():
                local_json.unlink()
        assert isinstance(result, bool), f"Failed to check if {source_path} is directory"
        return result

    def expand_remote_path(self, source_path: Union[str, Path]) -> str:
        source_text = str(source_path)
        if source_text.startswith("~"):
            rel_path = source_text[1:].lstrip("/\\")
            return self._build_remote_path(self.remote_specs["home_dir"], rel_path)
        if self.remote_specs["system"] == "Windows":
            windows_path = PureWindowsPath(source_text)
            if windows_path.is_absolute():
                return str(windows_path)
            return self._build_remote_path(self.remote_specs["home_dir"], source_text)
        posix_path = source_text.replace("\\", "/")
        if posix_path.startswith("/"):
            return posix_path
        return self._build_remote_path(self.remote_specs["home_dir"], posix_path)

    def copy_from_here(
        self, source_path: str, target_rel2home: str | None, compress_with_zip: bool, recursive: bool, overwrite_existing: bool
    ) -> None:
        if self.sftp is None:
            raise RuntimeError(f"SFTP connection not available for {self.hostname}. Cannot transfer files.")
        sftp = self.sftp
        source_obj = Path(source_path).expanduser().absolute()
        if not source_obj.exists():
            raise RuntimeError(f"SSH Error: source `{source_obj}` does not exist!")
        if target_rel2home is None:
            try:
                target_rel2home = str(source_obj.relative_to(Path.home()))
            except ValueError as exc:
                raise RuntimeError(
                    f"If target is not specified, source must be relative to home directory, but got: {source_obj}"
                ) from exc
        if target_rel2home.startswith("~"):
            target_rel2home = target_rel2home[1:].lstrip("/\\")
        if not compress_with_zip and source_obj.is_dir():
            if not recursive:
                raise RuntimeError(
                    f"SSH Error: source `{source_obj}` is a directory! Set `recursive=True` for recursive sending or `compress_with_zip=True` to zip it first."
                )
            file_paths_to_upload: list[Path] = [
                file_path for file_path in source_obj.rglob("*") if file_path.is_file()
            ]
            self.create_parent_dir_and_check_if_exists(
                path_rel2home=target_rel2home, overwrite_existing=overwrite_existing
            )
            for idx, file_path in enumerate(file_paths_to_upload):
                print(f"   {idx + 1:03d}. {file_path}")
            for file_path in file_paths_to_upload:
                remote_file_target = Path(target_rel2home).joinpath(
                    file_path.relative_to(source_obj)
                )
                self.copy_from_here(
                    source_path=str(file_path),
                    target_rel2home=str(remote_file_target),
                    compress_with_zip=False,
                    recursive=False,
                    overwrite_existing=overwrite_existing,
                )
            return None
        if compress_with_zip and not target_rel2home.endswith(".zip"):
            target_rel2home += ".zip"
        remote_path = PureWindowsPath if self.remote_specs["system"] == "Windows" else PurePosixPath
        if remote_path(self._normalize_rel_path_for_remote(target_rel2home)).parent != remote_path("."):
            self.create_parent_dir_and_check_if_exists(
                path_rel2home=target_rel2home, overwrite_existing=overwrite_existing and not compress_with_zip
            )
        target = remote_path(self._build_remote_path(self.remote_specs["home_dir"], target_rel2home))
        with ExitStack() as scratch:
            upload_obj = source_obj
            remote_target_full = str(target)
            if compress_with_zip:
                temporary = scratch.enter_context(TemporaryDirectory(prefix=".stackops-", dir=source_obj.parent))
                upload_obj = Path(temporary) / "payload.zip"
                create_transfer_archive(source_path=str(source_obj), archive_path=str(upload_obj))
                remote_target_full = scratch.enter_context(remote_transfer_archive(sftp, target.parent))
            print(f"""[SFTP UPLOAD] Sending file: {repr(upload_obj)}  ==>  Remote Path: {remote_target_full}""")
            with self.tqdm_wrap(ascii=True, unit="b", unit_scale=True) as pbar:
                print(f"Uploading {upload_obj} to\n{remote_target_full}")
                file_size = upload_obj.stat().st_size
                transferred = 0
                # Paramiko uses 'w' for write access and 'x' for exclusive creation.
                mode = "w" if overwrite_existing and not compress_with_zip else "wx"
                with upload_obj.open("rb") as source, sftp.open(remote_target_full, mode) as destination:
                    destination.set_pipelined(True)
                    while chunk := source.read(32 * 1024):
                        destination.write(chunk)
                        transferred += len(chunk)
                        pbar.view_bar(transferred, file_size)
                remote_size = sftp.stat(remote_target_full).st_size
                if remote_size != transferred:
                    raise OSError(f"""Upload size mismatch for {remote_target_full}: sent {transferred} bytes, found {remote_size}""")
            if compress_with_zip:
                import stat
                archive_root = source_obj if source_obj.is_dir() else source_obj.parent
                root_mode = None if "Windows" in (platform.system(), self.remote_specs["system"]) else stat.S_IMODE(archive_root.stat().st_mode)
                extract_to = target.parent / target.stem
                command = lambda_to_python_script(
                    lambda: extract_uploaded_archive(archive_path=remote_target_full, target_path=str(extract_to), overwrite=overwrite_existing, root_mode=root_mode),
                    in_global=True, import_module=False,
                )
                self._run_transfer_script(command, f"Extracting upload to {extract_to}")
        return None

    def copy_to_here(
        self,
        source: Union[str, Path],
        target: Union[str, Path] | None,
        compress_with_zip: bool,
        recursive: bool,
        internal_call: bool,
    ) -> None:
        if self.sftp is None:
            raise RuntimeError(f"SFTP connection not available for {self.hostname}. Cannot transfer files.")
        sftp = self.sftp
        if not internal_call:
            print(f"SFTP DOWNLOADING FROM `{source}` TO `{target}`")
        source_obj = Path(source)
        expanded_source = self.expand_remote_path(source_path=source_obj)
        if not compress_with_zip:
            is_dir = self.check_remote_is_dir(source_path=expanded_source)
            if is_dir:
                if not recursive:
                    raise RuntimeError(
                        f"SSH Error: source `{source_obj}` is a directory! Set recursive=True for recursive transfer or compress_with_zip=True to zip it."
                    )

                def search_files(directory_path: str, json_output_path: str) -> list[str]:
                    from pathlib import Path  # pylint: disable=redefined-outer-name,reimported  # body is emitted as a standalone remote script
                    import json
                    file_paths_list = [
                        file_path.as_posix() for file_path in Path(directory_path).expanduser().absolute().rglob("*") if file_path.is_file()
                    ]
                    json_result_path = Path(json_output_path)
                    json_result_path.parent.mkdir(parents=True, exist_ok=True)
                    json_result_path.write_text(json.dumps(file_paths_list, indent=2), encoding="utf-8")
                    print(json_result_path.as_posix())
                    return file_paths_list

                remote_json_output = self._build_remote_json_output_path()
                command = lambda_to_python_script(
                    lambda: search_files(directory_path=expanded_source, json_output_path=remote_json_output),
                    in_global=True, import_module=False,
                )
                response = self.run_py_remotely(
                    python_code=command,
                    uv_with=[STACKOPS_REQUIREMENT],
                    uv_project_dir=None,
                    description="Searching for files in source",
                    verbose_output=False,
                    strict_stderr=False,
                    strict_return_code=True,
                )
                remote_json_path = response.op.strip()
                if not remote_json_path:
                    raise RuntimeError(f"Could not resolve source path {source} - no response from remote")
                local_json = Path.home().joinpath(f"{DEFAULT_PICKLE_SUBDIR}/local_{randstr()}.json")
                self.simple_sftp_get(remote_path=remote_json_path, local_path=local_json)
                import json
                try:
                    source_list_str = json.loads(local_json.read_text(encoding="utf-8"))
                except (json.JSONDecodeError, FileNotFoundError) as err:
                    raise RuntimeError(f"Could not resolve source path {source} - invalid JSON response: {err}") from err
                finally:
                    if local_json.exists():
                        local_json.unlink()
                assert isinstance(source_list_str, list), f"Could not resolve source path {source}"
                file_paths_to_download = [Path(file_path_str) for file_path_str in source_list_str]
                if target is None:
                    def collapse_to_home_dir(absolute_path: str, json_output_path: str) -> str:
                        from pathlib import Path  # pylint: disable=redefined-outer-name,reimported  # body is emitted as a standalone remote script
                        import json
                        source_absolute_path = Path(absolute_path).expanduser().absolute()
                        try:
                            relative_to_home = source_absolute_path.relative_to(Path.home())
                            collapsed_path_posix = (Path("~") / relative_to_home).as_posix()
                            json_result_path = Path(json_output_path)
                            json_result_path.parent.mkdir(parents=True, exist_ok=True)
                            json_result_path.write_text(json.dumps(collapsed_path_posix, indent=2), encoding="utf-8")
                            print(json_result_path.as_posix())
                            return collapsed_path_posix
                        except ValueError as exc:
                            raise RuntimeError(f"Source path must be relative to home directory: {source_absolute_path}") from exc

                    remote_json_output = self._build_remote_json_output_path()
                    command = lambda_to_python_script(
                        lambda: collapse_to_home_dir(absolute_path=expanded_source, json_output_path=remote_json_output),
                        in_global=True, import_module=False,
                    )
                    response = self.run_py_remotely(
                        python_code=command,
                        uv_with=[STACKOPS_REQUIREMENT],
                        uv_project_dir=None,
                        description="Finding default target via relative source path",
                        verbose_output=False,
                        strict_stderr=False,
                        strict_return_code=True,
                    )
                    remote_json_path_dir = response.op.strip()
                    if not remote_json_path_dir:
                        raise RuntimeError("Could not resolve target path - no response from remote")
                    local_json_dir = Path.home().joinpath(f"{DEFAULT_PICKLE_SUBDIR}/local_{randstr()}.json")
                    self.simple_sftp_get(remote_path=remote_json_path_dir, local_path=local_json_dir)
                    import json
                    try:
                        target_dir_str = json.loads(local_json_dir.read_text(encoding="utf-8"))
                    except (json.JSONDecodeError, FileNotFoundError) as err:
                        raise RuntimeError(f"Could not resolve target path - invalid JSON response: {err}") from err
                    finally:
                        if local_json_dir.exists():
                            local_json_dir.unlink()
                    assert isinstance(target_dir_str, str), "Could not resolve target path"
                    target = Path(target_dir_str)
                target_dir = Path(target).expanduser().absolute()
                for idx, file_path in enumerate(file_paths_to_download):
                    print(f"   {idx + 1:03d}. {file_path}")
                for file_path in file_paths_to_download:
                    local_file_target = target_dir.joinpath(Path(file_path).relative_to(expanded_source))
                    self.copy_to_here(source=file_path, target=local_file_target, compress_with_zip=False, recursive=False, internal_call=True)
                return None
        if compress_with_zip:
            import zipfile
            remote_source = PureWindowsPath(expanded_source) if self.remote_specs["system"] == "Windows" else PurePosixPath(expanded_source)
            if target is None:
                default_target = remote_source.parent / f"{remote_source.name}_archive"
                try:
                    relative = default_target.relative_to(self.remote_specs["home_dir"])
                except ValueError as exc:
                    raise RuntimeError(f"Source path must be relative to home directory: {expanded_source}") from exc
                extract_to = Path.home().joinpath(*relative.parts)
            else:
                extract_to = Path(target).expanduser().absolute()
                if extract_to.suffix == ".zip":
                    extract_to = extract_to.with_suffix("")
            extract_to.parent.mkdir(parents=True, exist_ok=True)
            print(f"""[DOWNLOAD] Receiving: {expanded_source}  ==>  Local Path: {extract_to}""")
            with remote_transfer_archive(sftp, remote_source.parent) as remote_zip, TemporaryFile(dir=extract_to.parent) as local_zip:
                command = lambda_to_python_script(
                    lambda: create_transfer_archive(source_path=expanded_source, archive_path=remote_zip),
                    in_global=True, import_module=False,
                )
                self._run_transfer_script(command, f"Zipping source {source}")
                with self.tqdm_wrap(ascii=True, unit="b", unit_scale=True) as pbar:
                    sftp.getfo(remote_zip, local_zip, callback=pbar.view_bar)
                with zipfile.ZipFile(local_zip, "r") as archive:
                    archive.extractall(extract_to)
            return
        if target is None:
            def collapse_to_home(absolute_path: str, json_output_path: str) -> str:
                from pathlib import Path  # pylint: disable=redefined-outer-name,reimported  # body is emitted as a standalone remote script
                import json
                source_absolute_path = Path(absolute_path).expanduser().absolute()
                try:
                    relative_to_home = source_absolute_path.relative_to(Path.home())
                    collapsed_path_posix = (Path("~") / relative_to_home).as_posix()
                    json_result_path = Path(json_output_path)
                    json_result_path.parent.mkdir(parents=True, exist_ok=True)
                    json_result_path.write_text(json.dumps(collapsed_path_posix, indent=2), encoding="utf-8")
                    print(json_result_path.as_posix())
                    return collapsed_path_posix
                except ValueError as exc:
                    raise RuntimeError(f"Source path must be relative to home directory: {source_absolute_path}") from exc

            remote_json_output = self._build_remote_json_output_path()
            command = lambda_to_python_script(
                lambda: collapse_to_home(absolute_path=expanded_source, json_output_path=remote_json_output),
                in_global=True, import_module=False,
            )
            response = self.run_py_remotely(
                python_code=command,
                uv_with=[STACKOPS_REQUIREMENT],
                uv_project_dir=None,
                description="Finding default target via relative source path",
                verbose_output=False,
                strict_stderr=False,
                strict_return_code=True,
            )
            remote_json_path = response.op.strip()
            if not remote_json_path:
                raise RuntimeError("Could not resolve target path - no response from remote")
            local_json = Path.home().joinpath(f"{DEFAULT_PICKLE_SUBDIR}/local_{randstr()}.json")
            self.simple_sftp_get(remote_path=remote_json_path, local_path=local_json)
            import json
            try:
                target_str = json.loads(local_json.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, FileNotFoundError) as err:
                raise RuntimeError(f"Could not resolve target path - invalid JSON response: {err}") from err
            finally:
                if local_json.exists():
                    local_json.unlink()
            assert isinstance(target_str, str), "Could not resolve target path"
            target = Path(target_str)
            assert str(target).startswith("~"), f"If target is not specified, source must be relative to home.\n{target=}"
        target_obj = Path(target).expanduser().resolve()
        target_obj.parent.mkdir(parents=True, exist_ok=True)
        print(f"""[DOWNLOAD] Receiving: {expanded_source}  ==>  Local Path: {target_obj}""")
        with TemporaryDirectory(prefix=".stackops-", dir=target_obj.parent) as temporary:
            downloaded = Path(temporary) / "download"
            with self.tqdm_wrap(ascii=True, unit="b", unit_scale=True) as pbar:
                sftp.get(remotepath=expanded_source, localpath=str(downloaded), callback=pbar.view_bar)
            if target_obj.is_file():
                downloaded.chmod(target_obj.stat().st_mode & 0o777)
            downloaded.replace(target_obj)
        print("\n")
        return None


if __name__ == "__main__":
    ssh = SSH(host="p51s", username=None, hostname=None, ssh_key_path=None, password=None, port=22, enable_compression=False)
