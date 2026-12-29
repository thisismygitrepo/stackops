import os
import platform
import shutil
import sys
from typing import Literal, TypeAlias

import typer

TransferProgram: TypeAlias = Literal["croc", "gpg"]


def install_missing_programs(programs: tuple[TransferProgram, ...]) -> None:
    from stackops.scripts.python.helpers.helpers_devops.network_service import install_service_dependency
    from stackops.utils.cli_utils.command_lookup import check_tool_exists

    for program in programs:
        if check_tool_exists(program):
            continue
        if program == "gpg" and sys.platform == "win32":
            # Held to this shell's rights, the GnuPG installer installs for this user alone instead of asking for an administrator.
            os.environ["__COMPAT_LAYER"] = "RunAsInvoker"
        typer.echo(f"⏳ {program} not found. Installing...", err=True)
        install_service_dependency(program)
        # On Windows this also brings the folder the installer added to PATH into this process.
        check_tool_exists(program)


def require_programs(programs: tuple[TransferProgram, ...]) -> None:
    from stackops.utils.source_of_truth import LINUX_INSTALL_PATH, WINDOWS_INSTALL_PATH

    # A computer that StackOps was not set up on does not have the folder StackOps installs programs into on its PATH.
    install_folder = WINDOWS_INSTALL_PATH if platform.system() == "Windows" else LINUX_INSTALL_PATH
    folders = os.environ["PATH"].split(os.pathsep)
    if install_folder not in folders:
        os.environ["PATH"] = os.pathsep.join([*folders, install_folder])
    for program in programs:
        if shutil.which(program) is None:
            typer.echo(f"❌ Error: {program} is not installed. Add --install-dep to install it.", err=True)
            raise typer.Exit(code=1)
