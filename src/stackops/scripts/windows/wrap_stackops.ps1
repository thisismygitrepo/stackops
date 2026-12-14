function wrap_in_shell_script {
    param(
        [Parameter(Mandatory=$true)]
        [string]$Command,
        
        [Parameter(ValueFromRemainingArguments=$true)]
        [string[]]$Arguments
    )
    
    # Generate a random name (based on current timestamp hashed with SHA256)
    # Compute SHA256 of the timestamp string (don't pipe the string to Get-FileHash
    # because that attempts to treat the input as a path). Take the first 16 hex
    # chars as the random name.
    $ts = Get-Date -Format o
    try {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($ts)
        $hashBytes = $sha.ComputeHash($bytes)
        $hash = [System.BitConverter]::ToString($hashBytes).Replace("-", "").ToLower()
        $randomName = $hash.Substring(0, 16)
    } finally {
        if ($sha) { $sha.Dispose() }
    }

    # Define the output path
    $commandPrefix = [System.IO.Path]::GetFileNameWithoutExtension($Command).ToLowerInvariant() -replace '[^a-z0-9_]', '_'
    $handoffPath = "$HOME/tmp_results/tmp_scripts/stackops/${commandPrefix}_${randomName}.ps1"

    # Run the specified command with its arguments. Only the command is told where to leave its handoff script: kept in the
    # environment while that script runs, the path would also reach whatever the script starts (a terminal session, an agent)
    # and stay in the environment of its shells.
    $env:OP_PROGRAM_PATH = $handoffPath
    & $Command @Arguments
    Remove-Item Env:\OP_PROGRAM_PATH -ErrorAction SilentlyContinue

    # Check if the file exists
    if (Test-Path $handoffPath) {
        if ($env:STACKOPS_VERBOSE -eq "1") {
            Write-Host "🚀 Taking over from python script @ $handoffPath"
        }
        & $handoffPath
        # Write-Host "✅ '$Command' execution completed."

    } else {
        # Write-Host "✅ '$Command' execution completed."
        Write-Host " "
    }
}

# Call the function with any arguments passed to the script
if ($args.Count -gt 0) {
    $command = $args[0]
    $arguments = if ($args.Count -gt 1) { $args[1..($args.Count - 1)] } else { @() }
    wrap_in_shell_script -Command $command -Arguments $arguments
}
