# Creates the desktop shortcut, or turns starting with Windows on and off for the current user.
# Double-click desktop-shortcut.cmd or autostart.cmd in this folder to run it.
param([Parameter(Mandatory = $true)][ValidateSet('desktop', 'autostart')][string]$Kind)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
try {
    $taskShell = New-Object -ComObject WScript.Shell
    $taskPlace = if ($Kind -eq 'desktop') { 'Desktop' } else { 'Startup' }
    $taskFile = Join-Path $taskShell.SpecialFolders.Item($taskPlace) 'JobHunt.lnk'
    if ($Kind -eq 'autostart') {
        $taskOn = Test-Path -LiteralPath $taskFile
        Write-Host "Starting JobHunt together with Windows is $(if ($taskOn) { 'ON' } else { 'OFF' })."
        if ("$(Read-Host "Type 1 and press Enter to turn it $(if ($taskOn) { 'OFF' } else { 'ON' }). Press only Enter to change nothing")".Trim() -ne '1') {
            Write-Host 'Nothing was changed.'
            exit 0
        }
        if ($taskOn) {
            Remove-Item -LiteralPath $taskFile
            Write-Host 'JobHunt no longer starts together with Windows.' -ForegroundColor Green
            exit 0
        }
    }
    $taskShortcut = $taskShell.CreateShortcut($taskFile)
    $taskShortcut.TargetPath = Join-Path $taskRoot 'start.cmd'
    $taskShortcut.WorkingDirectory = $taskRoot
    $taskShortcut.Description = 'Start JobHunt'
    if ($Kind -eq 'autostart') {
        $taskShortcut.Arguments = '-Autostart'
        $taskShortcut.WindowStyle = 7 # minimized
    }
    $taskShortcut.Save()
    if ($Kind -eq 'desktop') { Write-Host 'The shortcut JobHunt is on your desktop. To remove it, delete it there.' -ForegroundColor Green }
    else { Write-Host 'JobHunt now starts together with Windows. The browser does not open by itself.' -ForegroundColor Green }
    exit 0
} catch {
    Write-Host 'The shortcut was not changed.' -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
