# Starts JobHunt with everything it needs and opens it in the browser. Double-click start.cmd to run it.
# -Autostart is used when Windows starts: it asks no questions and does not open the browser.
# -Reset is reset.cmd: after one question and a backup the app starts with an empty database.
param([switch]$Autostart, [switch]$Reset)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# The version of pnpm is fixed by the project, so its advice to update would only mislead.
$env:PNPM_CONFIG_UPDATE_NOTIFIER = 'false'
. (Join-Path $PSScriptRoot 'common.ps1')
$taskUrl = 'http://127.0.0.1:43170'

function Write-Step([string]$Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

function Confirm-Step([string]$Question, [string]$Yes) {
    Write-Host ''
    Write-Host $Question -ForegroundColor Yellow
    if ($Autostart) { return $false }
    # A digit does not depend on the keyboard language.
    $taskPrompt = "Type 1 and press Enter to $Yes, or type 0 and press Enter to cancel"
    $taskAnswer = "$(Read-Host $taskPrompt)".Trim()
    # Enter alone is easy to press by mistake, so it is asked once more.
    if (-not $taskAnswer) { $taskAnswer = "$(Read-Host "Nothing was typed. $taskPrompt")".Trim() }
    return $taskAnswer -eq '1'
}

function Assert-Node {
    $taskMinimum = [regex]::Match($taskManifest.engines.node, '\d+').Value
    $taskNext = "Install Node.js $taskMinimum LTS from https://nodejs.org (the Windows Installer, all default answers), then double-click start.cmd again."
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "The program Node.js is missing. $taskNext" }
    $taskVersion = "$(& node --version)".Trim()
    if ([int][regex]::Match($taskVersion, '\d+').Value -lt [int]$taskMinimum) { throw "Node.js $taskVersion is too old. $taskNext" }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "The program npm, a part of Node.js, is missing. $taskNext" }
}

function Test-Pnpm([string]$Version) {
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) { return $false }
    $ErrorActionPreference = 'Continue'
    return "$(& pnpm --version 2>$null | Select-Object -Last 1)".Trim() -eq $Version
}

function Assert-Pnpm {
    $taskVersion = $taskManifest.packageManager.Split('@')[1].Split('+')[0]
    if (Test-Pnpm $taskVersion) { return }
    # The folder of npm programs can be missing from PATH.
    $env:PATH = "$(& npm prefix --global)".Trim() + [IO.Path]::PathSeparator + $env:PATH
    if (Test-Pnpm $taskVersion) { return }
    if (-not (Confirm-Step "JobHunt needs the free program pnpm $taskVersion. It is missing or has another version." 'install it from the internet')) {
        throw "pnpm $taskVersion is not installed. Double-click start.cmd again and agree to install it."
    }
    & npm install --global "pnpm@$taskVersion"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Pnpm $taskVersion)) { throw "pnpm $taskVersion was not installed. Check the internet connection and double-click start.cmd again." }
}

function Assert-Docker {
    $taskDesktop = @("$env:ProgramFiles/Docker/Docker/Docker Desktop.exe", "$env:LOCALAPPDATA/Programs/DockerDesktop/Docker Desktop.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        if (-not $taskDesktop) { throw 'The program Docker Desktop is missing. Install it from https://www.docker.com/products/docker-desktop/, restart the computer, open Docker Desktop once and accept its terms. Then double-click start.cmd again.' }
        $env:PATH = (Join-Path (Split-Path -Parent $taskDesktop) 'resources/bin') + [IO.Path]::PathSeparator + $env:PATH
    }
    if (Test-DockerReady) { return }
    $taskByHand = 'Open Docker Desktop yourself, accept its terms if it asks, and wait until it says that the engine is running. Then double-click start.cmd again.'
    if (-not $taskDesktop) { throw "Docker Desktop is not running. $taskByHand" }
    Write-Host 'Docker Desktop is not running. Starting it, this can take a few minutes ' -NoNewline
    Start-Process -FilePath $taskDesktop
    $taskDeadline = (Get-Date).AddMinutes(5)
    while (-not (Test-DockerReady)) {
        if ((Get-Date) -gt $taskDeadline) { Write-Host ''; throw "Docker Desktop did not become ready in 5 minutes. $taskByHand" }
        Write-Host '.' -NoNewline
        Start-Sleep -Seconds 2
    }
    Write-Host ' ready'
}

function Initialize-Setting {
    $taskFolder = Get-DatabaseFolder
    if ($taskFolder -and (Test-Path -LiteralPath $taskFolder) -and -not (Test-ProjectFolder $taskFolder)) {
        throw "JobHunt is already set up in another folder: $taskFolder. Double-click start.cmd in that folder. Nothing was changed."
    }
    if (Test-Path -LiteralPath '.env') { return $false }
    $taskVolumes = @(& docker volume ls --quiet)
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the list of Docker volumes.' }
    if ($taskVolumes -ccontains "${taskProject}_postgres_data") {
        throw "The file .env with your passwords is missing, but your database exists. Copy your saved .env file to $taskRoot and double-click start.cmd again. If you have no copy, ask for help and do not delete anything. Nothing was changed."
    }
    & (Join-Path $PSScriptRoot 'db.ps1') init | Out-Host
    return $true
}

# The same app can also run completely inside Docker and then holds the same ports.
function Clear-AppContainer {
    $taskRunning = @(& docker compose --profile app ps --status running --status restarting --services)
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the list of JobHunt containers.' }
    $taskRunning = @($taskRunning | Where-Object { $_ -in @('api', 'worker', 'web') })
    if (-not $taskRunning) { return }
    if (-not (Confirm-Step "JobHunt already runs inside Docker ($($taskRunning -join ', ')) and uses the same ports. These containers must be stopped first. Your data stays." 'stop them')) {
        throw 'The JobHunt containers still run. Double-click start.cmd again and agree to stop them.'
    }
    & docker compose --profile app stop api worker web
    if ($LASTEXITCODE -ne 0) { throw 'The JobHunt containers could not be stopped. Stop the group jobhunt-crm in Docker Desktop, then double-click start.cmd again.' }
}

function Invoke-Build {
    $taskNeeded = @(& node scripts/build-state.mjs check)
    if ($LASTEXITCODE -ne 0) { throw 'Cannot check the app files. The message above says why.' }
    if ($taskNeeded -contains 'install') {
        Write-Step 'Installing the packages of the app. This can take a few minutes'
        & pnpm install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'The packages were not installed. Check the internet connection and double-click start.cmd again.' }
    }
    & node scripts/configure-app.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The private settings could not be completed.' }
    & node --import tsx scripts/check-settings.mjs
    if ($LASTEXITCODE -ne 0) { throw "Open the file $(Join-Path $taskRoot '.env') in Notepad, correct the settings named above and double-click start.cmd again." }
    if ($taskNeeded -contains 'build') {
        Write-Step 'Building the app. This can take a few minutes'
        foreach ($taskCommand in @('db:generate', 'build')) {
            & pnpm $taskCommand
            if ($LASTEXITCODE -ne 0) { throw 'The app could not be built. The message above says why. Your data was not touched.' }
        }
    }
    if ($taskNeeded) {
        & node scripts/build-state.mjs save
        if ($LASTEXITCODE -ne 0) { throw 'The result of the build could not be saved.' }
    }
}

function Get-DatabaseRow([string]$Query) {
    $taskRows = @($Query | & docker compose exec -T postgres sh -c 'exec psql -U $POSTGRES_USER -d $POSTGRES_DB -At -v ON_ERROR_STOP=1')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the database. Double-click stop.cmd, then start.cmd.' }
    return $taskRows
}

# Tables that the first migration did not create come from an older version. Migrations cannot update them.
function Test-OldDatabase {
    $taskTables = @(Get-DatabaseRow "SELECT tablename FROM pg_tables WHERE schemaname = 'public';")
    if (-not ($taskTables | Where-Object { $_ -ne '_prisma_migrations' })) { return $false }
    if ($taskTables -notcontains '_prisma_migrations') { return $true }
    $taskBaseline = (Get-ChildItem -LiteralPath 'apps/api/prisma/migrations' -Directory | Sort-Object Name | Select-Object -First 1).Name
    $taskApplied = @(Get-DatabaseRow 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;')
    return $taskApplied -notcontains $taskBaseline
}

function Clear-Database {
    & node scripts/backup.mjs create
    if ($LASTEXITCODE -ne 0) { throw 'The backup copy was not saved. Nothing was erased.' }
    # The owner has just agreed to exactly this, and the copy is saved.
    & (Join-Path $PSScriptRoot 'db.ps1') reset -Confirmed
}

function Invoke-Migration {
    if ($Reset) {
        Clear-Database
    } elseif (Test-OldDatabase) {
        $taskQuestion = 'Your database was created by an older version of JobHunt and cannot be updated. ' +
            'It will be erased with all vacancies, applications and the profile in it, and an empty one is created. A copy is saved in the folder backups first.'
        $taskStopped = 'The app was not started, because the database is from an older version. Nothing was erased. Double-click start.cmd again when you are ready.'
        if (-not (Confirm-Step $taskQuestion 'save the copy and create an empty database')) { throw $taskStopped }
        Clear-Database
        if (Test-OldDatabase) { throw $taskStopped }
    }
    & pnpm db:migrate
    if ($LASTEXITCODE -ne 0) { throw 'The database could not be updated. The message above says why. Your data was not erased.' }
    # Needed after new migrations; it also creates the Redis password on the first start.
    & node scripts/runtime-role.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The restricted database user could not be set up. Your data was not erased.' }
}

function Enable-RedisContainer {
    $taskRunning = & docker compose --profile app ps --status running --quiet redis
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the state of Redis.' }
    if (-not $taskRunning) { Assert-PortFree 46379 'Redis' }
    & docker compose --profile app up --detach --wait --wait-timeout 120 redis
    if ($LASTEXITCODE -ne 0) { throw 'Redis did not start. Restart Docker Desktop and double-click start.cmd again.' }
}

$taskLock = $null
$taskPreviousProject = $env:COMPOSE_PROJECT_NAME
$taskPreviousFile = $env:COMPOSE_FILE
Push-Location -LiteralPath $taskRoot
try {
    Set-ProjectCompose
    $taskManifest = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
    $taskLock = Enter-AppLock
    & (Join-Path $PSScriptRoot 'app.ps1') status
    if ($LASTEXITCODE -eq 0 -and -not $Reset) {
        $taskLock.Dispose()
        Write-Host "JobHunt is already running: $taskUrl"
        if ($Autostart) { exit 0 }
        Start-Process $taskUrl
        if (& node scripts/build-state.mjs check) {
            Write-Host 'The app files were changed after this start. To use the new version, double-click stop.cmd and then start.cmd.' -ForegroundColor Yellow
            Read-Host 'Press Enter to close this window' | Out-Null
        }
        exit 0
    }

    Write-Step 'Checking programs'
    Assert-Node
    Assert-Pnpm
    Assert-Docker
    $taskFirstStart = Initialize-Setting
    if ($Reset -and -not $taskFirstStart) {
        $taskQuestion = 'Start from zero? All companies, vacancies, applications, the profile, resumes, answers and settings of the app are erased. ' +
            'A copy is saved in the folder backups first. Your password, questions in storage\questions and speech models stay.'
        if (-not (Confirm-Step $taskQuestion 'save the copy and erase everything')) { throw 'Nothing was erased. To start the app as it was, double-click start.cmd.' }
    } else { $Reset = $false }
    Clear-AppContainer
    # A part of the app can still run after an error.
    & (Join-Path $PSScriptRoot 'app.ps1') stop | Out-Null
    foreach ($taskPort in @(43170, 43171, 43172)) { Assert-PortFree $taskPort 'JobHunt' }

    Invoke-Build

    Write-Step 'Starting the database. The first time it is downloaded'
    & (Join-Path $PSScriptRoot 'db.ps1') start
    Invoke-Migration
    Enable-RedisContainer

    Write-Step 'Starting the app'
    & (Join-Path $PSScriptRoot 'app.ps1') start
    $taskLock.Dispose()
    Write-Host ''
    Write-Host "JobHunt is ready: $taskUrl" -ForegroundColor Green
    Write-Host 'You can close this window, the app keeps running. To stop the app, double-click stop.cmd.'
    if ($Autostart) { exit 0 }
    Start-Process $taskUrl
    if ($taskFirstStart) {
        Write-Host 'You need a password to sign in. To see it at any time, double-click scripts\show-password.cmd.'
        if (Confirm-Step 'Show the password now? Make sure that nobody else sees the screen.' 'show it') { & (Join-Path $PSScriptRoot 'show-password.ps1') }
        Read-Host 'Press Enter to close this window' | Out-Null
    }
    exit 0
} catch {
    Write-Host ''
    Write-Host 'JobHunt was not started.' -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally {
    if ($taskLock) { $taskLock.Dispose() }
    $env:COMPOSE_PROJECT_NAME = $taskPreviousProject
    $env:COMPOSE_FILE = $taskPreviousFile
    Pop-Location
}
