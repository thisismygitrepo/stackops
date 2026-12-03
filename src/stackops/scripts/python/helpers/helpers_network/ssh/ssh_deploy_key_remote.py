import base64
import shlex
from dataclasses import dataclass

from rich import box
from rich.console import Console
from rich.panel import Panel

from stackops.scripts.python.helpers.helpers_network.ssh.ssh_public_keys import PublicKeyRecord
from stackops.scripts.python.helpers.helpers_network.ssh.ssh_remote_connection import (
    ConnectedRemote,
    RemoteCommandResult,
    encode_powershell_command,
    open_remote_connection,
    run_remote_command,
)


console = Console()
WINDOWS_MARKER = "STACKOPS_WINDOWS"
DEPLOYMENT_MARKER = "STACKOPS_KEY_READY"


def deploy_keys_to_remote(remote_target: str, records: list[PublicKeyRecord], password: str | None) -> bool:
    if not records:
        console.print(Panel("No validated public-key records were supplied.", title="[bold red]Error[/bold red]", border_style="red"))
        return False
    console.print(
        Panel(
            f"Deploying {len(records)} public key record(s) to [cyan]{remote_target}[/cyan]",
            title="[bold blue]Remote SSH Key Deployment[/bold blue]",
            border_style="blue",
        )
    )

    try:
        with open_remote_connection(remote_target=remote_target, password=password) as connection:
            remote_system = _detect_remote_system(connection=connection)
            console.print(f"Remote authorization target: [cyan]{remote_system}[/cyan]")
            for index, record in enumerate(records, start=1):
                deployment = build_key_deployment_command(record=record, windows=remote_system == "Windows")
                result = run_remote_command(connection=connection, command=deployment.command, stdin_text=deployment.stdin_text)
                _require_deployment_success(result=result, record_number=index)
    except Exception as error:
        console.print(Panel(f"Remote key deployment failed: {error}", title="[bold red]Error[/bold red]", border_style="red"))
        return False

    console.print(
        Panel(
            f"Authorized all {len(records)} public key record(s) on [green]{remote_target}[/green]",
            title="[bold green]Success[/bold green]",
            border_style="green",
            box=box.DOUBLE_EDGE,
        )
    )
    return True


def _detect_remote_system(connection: ConnectedRemote) -> str:
    posix_result = run_remote_command(connection=connection, command="command -v uname >/dev/null 2>&1 && uname -s", stdin_text=None)
    if posix_result.return_code == 0 and posix_result.stdout.strip() != "":
        posix_name = posix_result.stdout.strip().splitlines()[-1]
        if not posix_name.casefold().startswith(("mingw", "msys")):
            return f"POSIX ({posix_name})"

    windows_detection = encode_powershell_command(
        script=f"""if ([Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {{ exit 3 }}
Write-Output '{WINDOWS_MARKER}'"""
    )
    windows_result = run_remote_command(connection=connection, command=windows_detection, stdin_text=None)
    if windows_result.return_code == 0 and WINDOWS_MARKER in windows_result.stdout.splitlines():
        return "Windows"
    raise RuntimeError(
        f"Unable to detect a native Windows or POSIX remote environment. "
        f"uname error: {posix_result.stderr.strip()!r}; PowerShell error: {windows_result.stderr.strip()!r}"
    )


@dataclass(frozen=True, slots=True)
class KeyDeploymentCommand:
    command: str
    stdin_text: str | None


def build_key_deployment_command(record: PublicKeyRecord, windows: bool) -> KeyDeploymentCommand:
    """Remote command (plus stdin, if any) that authorizes one public key idempotently and prints DEPLOYMENT_MARKER on success.

    Windows: elevated admins go to ProgramData/ssh/administrators_authorized_keys, other users to ~/.ssh/authorized_keys,
    with locked-down ACLs. POSIX: ~/.ssh/authorized_keys, adding a missing trailing newline before appending."""
    if windows:
        encoded_record = base64.b64encode(record.text.encode("utf-8")).decode("ascii")
        # Encoded inline, the script is ~10k characters, over the 8191 limit of cmd.exe (Windows OpenSSH's default shell), so it travels over stdin.
        return KeyDeploymentCommand(
            command=encode_powershell_command(script="$script = [Console]::In.ReadToEnd(); & ([scriptblock]::Create($script))"),
            stdin_text=_windows_deployment_script().replace("__PUBLIC_KEY_BASE64__", encoded_record),
        )
    quoted_record = shlex.quote(record.text)
    return KeyDeploymentCommand(command=f"""set -eu
ssh_directory="$HOME/.ssh"
authorized_keys="$ssh_directory/authorized_keys"
public_key={quoted_record}
umask 077
mkdir -p "$ssh_directory"
chmod 700 "$ssh_directory"
touch "$authorized_keys"
chmod 600 "$authorized_keys"
if [ -s "$authorized_keys" ] && [ -n "$(tail -c 1 "$authorized_keys")" ]; then
    printf '\n' >> "$authorized_keys"
fi
if grep -F -x -q "$public_key" "$authorized_keys"; then
    :
else
    grep_status=$?
    if [ "$grep_status" -ne 1 ]; then
        exit "$grep_status"
    fi
    printf '%s\n' "$public_key" >> "$authorized_keys"
fi
chmod 600 "$authorized_keys"
printf '%s\n' {shlex.quote(DEPLOYMENT_MARKER)}
""", stdin_text=None)


def _windows_deployment_script() -> str:
    return r"""$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$administratorsSid = "S-1-5-32-544"
$systemSid = "S-1-5-18"
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$groupSids = @($identity.Groups | ForEach-Object { $_.Value })
$isAdministrator = $groupSids -contains $administratorsSid
$userSid = $identity.User.Value

if ($isAdministrator) {
    $adminSidObject = [System.Security.Principal.SecurityIdentifier]::new($administratorsSid)
    $principal = [System.Security.Principal.WindowsPrincipal]::new($identity)
    if (-not $principal.IsInRole($adminSidObject)) {
        throw "Administrator account is not elevated; refusing to write ProgramData SSH authorization."
    }
    if ([string]::IsNullOrWhiteSpace($env:ProgramData)) {
        throw "ProgramData is unavailable for the administrator SSH authorization path."
    }
    $sshDirectory = Join-Path $env:ProgramData "ssh"
    $authorizedKeys = Join-Path $sshDirectory "administrators_authorized_keys"
    $fileTrustees = @($administratorsSid, $systemSid)
    $ownerSid = $administratorsSid
} else {
    if ([string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        throw "USERPROFILE is unavailable for the standard-user SSH authorization path."
    }
    $sshDirectory = Join-Path $env:USERPROFILE ".ssh"
    $authorizedKeys = Join-Path $sshDirectory "authorized_keys"
    $fileTrustees = @($userSid, $systemSid, $administratorsSid)
    $ownerSid = $userSid
}

New-Item -ItemType Directory -Path $sshDirectory -Force | Out-Null
if (-not (Test-Path -LiteralPath $authorizedKeys -PathType Leaf)) {
    New-Item -ItemType File -Path $authorizedKeys -Force | Out-Null
}

function Set-RestrictedAcl {
    param([string]$Path, [string[]]$TrusteeSids, [string]$OwnerSid, [bool]$Directory)
    $security = if ($Directory) {
        [System.Security.AccessControl.DirectorySecurity]::new()
    } else {
        [System.Security.AccessControl.FileSecurity]::new()
    }
    $security.SetAccessRuleProtection($true, $false)
    $security.SetOwner([System.Security.Principal.SecurityIdentifier]::new($OwnerSid))
    $inheritance = if ($Directory) {
        [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    } else {
        [System.Security.AccessControl.InheritanceFlags]::None
    }
    foreach ($trusteeSid in $TrusteeSids) {
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new(
            [System.Security.Principal.SecurityIdentifier]::new($trusteeSid),
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            $inheritance,
            [System.Security.AccessControl.PropagationFlags]::None,
            [System.Security.AccessControl.AccessControlType]::Allow
        )
        [void]$security.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $Path -AclObject $security
}

Set-RestrictedAcl -Path $sshDirectory -TrusteeSids $fileTrustees -OwnerSid $ownerSid -Directory $true
Set-RestrictedAcl -Path $authorizedKeys -TrusteeSids $fileTrustees -OwnerSid $ownerSid -Directory $false

$utf8 = [System.Text.UTF8Encoding]::new($false)
$publicKey = $utf8.GetString([Convert]::FromBase64String("__PUBLIC_KEY_BASE64__"))
$existingLines = @([System.IO.File]::ReadAllLines($authorizedKeys, $utf8))
if ($existingLines -cnotcontains $publicKey) {
    $existingLines += $publicKey
}
$content = ($existingLines -join "`n") + "`n"
[System.IO.File]::WriteAllText($authorizedKeys, $content, $utf8)
Set-RestrictedAcl -Path $authorizedKeys -TrusteeSids $fileTrustees -OwnerSid $ownerSid -Directory $false
Write-Output "STACKOPS_KEY_READY"
"""


def _require_deployment_success(result: RemoteCommandResult, record_number: int) -> None:
    if result.return_code == 0 and result.stdout.strip() == DEPLOYMENT_MARKER:
        return
    raise RuntimeError(
        f"public-key record {record_number} failed with exit code {result.return_code}; "
        f"stdout={result.stdout.strip()!r}; stderr={result.stderr.strip()!r}"
    )
