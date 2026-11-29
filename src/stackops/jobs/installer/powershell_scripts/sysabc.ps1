# a line starting with ::step:: opens a step in the group install view
Write-Host "::step::1/6 winget"
$winget = Get-Command winget -ErrorAction SilentlyContinue
if (-not $winget) {
    Write-Host "winget not found. Installing..."
    $finalUrl = (Invoke-WebRequest 'https://github.com/microsoft/winget-cli/releases/latest' -UseBasicParsing).BaseResponse.ResponseUri.AbsoluteUri
    $releaseTag = $finalUrl.Split('/')[-1]
    $DownloadUrl = "https://github.com/microsoft/winget-cli/releases/download/$releaseTag/Microsoft.DesktopAppInstaller_8wekyb3d8bbwe.msixbundle"
    $DestDir     = Join-Path $HOME "Downloads"
    $DestFile    = Join-Path $DestDir "Microsoft.DesktopAppInstaller_8wekyb3d8bbwe.msixbundle"
    # Create folder if it doesn't exist
    if (-not (Test-Path $DestDir)) {
        New-Item -ItemType Directory -Path $DestDir | Out-Null
    }
    Write-Host "Downloading winget installer..."
    # Invoke-WebRequest -Uri $DownloadUrl -OutFile $DestFile
    # Start-BitsTransfer -Source $DownloadUrl -Destination $DestFile  # 
    #Invoke-WebRequest -Uri $DownloadUrl -OutFile $DestFile -UseBasicParsing
    curl.exe -L -o $DestFile $DownloadUrl
    Write-Host "Saved to: $DestFile"
    # We MUST run Add-AppxPackage in Windows PowerShell
    Write-Host "Installing package via Windows PowerShell..."
    powershell.exe -NoLogo -NoProfile -Command "Add-AppxPackage -Path `"$DestFile`" "
    Write-Host "Installation complete."
    }
else {
    Write-Host "winget already available. Skipping installation."
}

Write-Host "::step::2/6 PowerShell"
winget install --no-upgrade --name "Powershell"                   --Id "Microsoft.PowerShell"       --source winget --scope user --accept-package-agreements --accept-source-agreements  # powershell require admin
Write-Host "::step::3/6 Windows Terminal"
winget install --no-upgrade --name "Windows Terminal"             --Id "Microsoft.WindowsTerminal"  --source winget --scope user --accept-package-agreements --accept-source-agreements  # Terminal is is installed by default on W 11
Write-Host "::step::4/6 Git"
winget install --no-upgrade --name "Git"                          --Id "Git.Git"                    --source winget --accept-package-agreements --accept-source-agreements  # no --scope: it would hide a machine-wide Git from the already-installed check
Write-Host "::step::5/6 GnuPG"
# the installer takes admin rights whenever Windows offers them, which is the UAC prompt; held to this shell's rights it installs for this user alone
$env:__COMPAT_LAYER = "RunAsInvoker"
winget install --no-upgrade --name "GNU Privacy Guard"            --Id "GnuPG.GnuPG"                --source winget --accept-package-agreements --accept-source-agreements
Remove-Item Env:__COMPAT_LAYER
# done with winget: the group install lets the next system installer run while bun downloads
Write-Host "::system-ready::"
Write-Host "::step::6/6 bun"
powershell -c "irm bun.sh/install.ps1|iex"
# installers the group install starts after this one get bun's folder on their PATH
Write-Host "::path::$HOME\.bun\bin"

# Install-Module -Name Terminal-Icons -Repository PSGallery -Force -AcceptLicense -PassThru -Confirm  # -RequiredVersion 2.5.10
# [System.Environment]::SetEnvironmentVariable('PYTHONUTF8', '1', 'User')
# [System.Environment]::SetEnvironmentVariable('PYTHONIOENCODING', 'utf-8', 'User')

