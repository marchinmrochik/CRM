# Shared functions of the Windows scripts. Load it with a dot: . scripts/common.ps1
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskProject = 'jobhunt-crm'
$taskComposeFile = Join-Path $taskRoot 'compose.yaml'

# Child processes such as backup and runtime-role also invoke Compose.
function Set-ProjectCompose {
    $env:COMPOSE_PROJECT_NAME = $taskProject
    $env:COMPOSE_FILE = $taskComposeFile
}

# Runs a program without showing its output. Windows PowerShell 5.1 would turn hidden error output into an exception.
function Test-Native([scriptblock]$Command) {
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = 1
    & $Command *> $null
    return $LASTEXITCODE -eq 0
}

function Test-DockerReady { return Test-Native { docker ps --quiet } }

function Assert-PortFree([int]$Port, [string]$Purpose) {
    $taskListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    # Without this Windows shares a port that another program holds on all addresses.
    $taskListener.ExclusiveAddressUse = $true
    try { $taskListener.Start() } catch {
        $taskOwner = 'another program'
        try {
            $taskOwnerId = (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1).OwningProcess
            $taskOwner = "the program '$((Get-Process -Id $taskOwnerId -ErrorAction Stop).ProcessName)' (process $taskOwnerId)"
        } catch { Write-Verbose 'The program that holds the port is unknown.' }
        throw "Port $Port is needed for $Purpose, but $taskOwner uses it. Close that program or restart the computer, then try again. JobHunt did not touch it."
    } finally { $taskListener.Stop() }
}

# Folder of the working copy that created the existing database container. Nothing when there is no container.
function Get-DatabaseFolder {
    $taskContainers = @(& docker ps --all --quiet --no-trunc --filter "label=com.docker.compose.project=$taskProject" --filter 'label=com.docker.compose.service=postgres')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the list of Docker containers.' }
    if (-not $taskContainers) { return }
    $taskLabels = & docker inspect --format '{{json .Config.Labels}}' $taskContainers[0] | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the database container.' }
    $taskFolder = ($taskLabels | ConvertFrom-Json).'com.docker.compose.project.working_dir'
    if ($taskFolder) { return $taskFolder } else { return 'unknown' }
}

function Test-ProjectFolder([string]$Folder) {
    $taskSeparators = [char[]]'\/'
    return [IO.Path]::GetFullPath($Folder).TrimEnd($taskSeparators) -ieq [IO.Path]::GetFullPath($taskRoot).TrimEnd($taskSeparators)
}

# Only one start or stop runs at a time. Windows releases the file when the window is closed.
function Enter-AppLock {
    $taskRuntime = Join-Path $taskRoot 'storage/runtime'
    New-Item -ItemType Directory -Force -Path $taskRuntime | Out-Null
    try { return [IO.File]::Open((Join-Path $taskRuntime 'start.lock'), 'OpenOrCreate', 'ReadWrite', 'None') } catch {
        throw 'JobHunt is being started or stopped in another window. Wait until that window is finished, then try again.'
    }
}
