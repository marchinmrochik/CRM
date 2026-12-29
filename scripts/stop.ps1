# Stops JobHunt: its own processes and its own containers. Double-click stop.cmd to run it.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
$taskLock = $null
Push-Location -LiteralPath $taskRoot
try {
    $taskLock = Enter-AppLock
    & (Join-Path $PSScriptRoot 'app.ps1') stop
    if (-not (Get-Command docker -ErrorAction SilentlyContinue) -or -not (Test-DockerReady)) {
        Write-Host 'Docker does not run, so there is no database to stop.'
    } else {
        $taskFolder = Get-DatabaseFolder
        if ($taskFolder -and (Test-ProjectFolder $taskFolder)) {
            & docker compose -p $taskProject -f $taskComposeFile --profile app stop
            if ($LASTEXITCODE -ne 0) { throw 'The database could not be stopped. Stop the group jobhunt-crm in Docker Desktop.' }
        } elseif ($taskFolder) { Write-Host "The database belongs to another folder and keeps running: $taskFolder" }
    }
    Write-Host 'JobHunt is stopped. Your data stays on this computer. To start it again, double-click start.cmd.' -ForegroundColor Green
    exit 0
} catch {
    Write-Host ''
    Write-Host 'JobHunt was not stopped completely.' -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally {
    if ($taskLock) { $taskLock.Dispose() }
    Pop-Location
}
