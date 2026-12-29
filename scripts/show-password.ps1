$taskEnvFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
$taskLine = if (Test-Path -LiteralPath $taskEnvFile) { Get-Content -LiteralPath $taskEnvFile | Where-Object { $_ -match '^OWNER_PASSWORD=' } | Select-Object -Last 1 }
if (-not $taskLine) {
    Write-Host 'There is no password yet. Double-click start.cmd in the project folder first.'
    exit 1
}
Write-Host ($taskLine.Split('=',2)[1])
