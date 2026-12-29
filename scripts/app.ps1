param([Parameter(Mandatory = $true)][ValidateSet('start','stop','status')][string]$Action)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'common.ps1')
$taskRuntime = Join-Path $taskRoot 'storage/runtime'
New-Item -ItemType Directory -Force -Path $taskRuntime | Out-Null
$taskServices = @(
    @{ Name='api'; Port=43171; Url='http://127.0.0.1:43171/api/v1/health/ready'; Entry=(Join-Path $taskRoot 'apps/api/dist/main.js'); Args=@(); Directory=(Join-Path $taskRoot 'apps/api') },
    @{ Name='worker'; Port=43172; Url='http://127.0.0.1:43172'; Entry=(Join-Path $taskRoot 'apps/api/dist/worker.js'); Args=@(); Directory=(Join-Path $taskRoot 'apps/api') },
    @{ Name='web'; Port=43170; Url='http://127.0.0.1:43170'; Entry=(Join-Path $taskRoot 'apps/web/node_modules/next/dist/bin/next'); Args=@('start','--hostname','127.0.0.1','--port','43170'); Directory=(Join-Path $taskRoot 'apps/web') }
)
function Test-Ready([string]$Url) {
    try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5 | Out-Null; return $true } catch { return $false }
}
$taskAllReady = $true
foreach ($taskService in $taskServices) {
    $taskPidFile = Join-Path $taskRuntime "$($taskService.Name).pid"
    $taskProcess = $null
    if (Test-Path -LiteralPath $taskPidFile) {
        $taskStoredId = [int](Get-Content -LiteralPath $taskPidFile)
        $taskProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$taskStoredId"
        # Windows reuses process numbers, for example after a restart: a different program is left alone.
        if ($taskProcess -and "$($taskProcess.CommandLine)".IndexOf($taskService.Entry, [StringComparison]::OrdinalIgnoreCase) -lt 0) { $taskProcess = $null }
        if (-not $taskProcess) { Remove-Item -LiteralPath $taskPidFile }
    }
    if ($Action -eq 'status') {
        $taskState = 'stopped'
        if ($taskProcess) {
            $taskState = 'not responding'
            for ($taskAttempt = 0; $taskAttempt -lt 3; $taskAttempt++) {
                if (Test-Ready $taskService.Url) { $taskState = 'running'; break }
                Start-Sleep -Seconds 1
            }
        }
        if ($taskState -ne 'running') { $taskAllReady = $false }
        Write-Host "$($taskService.Name): $taskState (port $($taskService.Port))"; continue
    }
    if ($Action -eq 'stop') {
        if ($taskProcess) {
            Stop-Process -Id $taskProcess.ProcessId
            Wait-Process -Id $taskProcess.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath $taskPidFile
        }
        Write-Host "$($taskService.Name): stopped"; continue
    }
    if ($taskProcess) { Write-Host "$($taskService.Name): already running"; continue }
    if (-not (Test-Path -LiteralPath $taskService.Entry)) { throw 'The app is not built yet. Double-click start.cmd in the project folder.' }
    Assert-PortFree $taskService.Port "JobHunt ($($taskService.Name))"
    $taskArguments = @('"' + $taskService.Entry + '"') + $taskService.Args
    $taskStarted = Start-Process -FilePath (Get-Command node).Source -ArgumentList $taskArguments -WorkingDirectory $taskService.Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskRuntime "$($taskService.Name).log") -RedirectStandardError (Join-Path $taskRuntime "$($taskService.Name).error.log")
    Set-Content -LiteralPath $taskPidFile -Value $taskStarted.Id
    $taskReady = $false
    $taskDeadline = (Get-Date).AddSeconds(90)
    while (-not $taskReady -and -not $taskStarted.HasExited -and (Get-Date) -lt $taskDeadline) {
        $taskReady = Test-Ready $taskService.Url
        if (-not $taskReady) { Start-Sleep -Milliseconds 500 }
    }
    if (-not $taskReady) { throw "The part '$($taskService.Name)' did not start. Details are in the files $($taskService.Name).log and $($taskService.Name).error.log in $taskRuntime" }
    Write-Host "$($taskService.Name): ready at $($taskService.Url)"
}
if ($Action -eq 'status') { exit $(if ($taskAllReady) { 0 } else { 1 }) }
