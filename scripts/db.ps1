param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('init', 'start', 'status', 'logs', 'stop', 'restart', 'shell', 'reset')]
    [string]$Action,
    # Only for start.ps1, which has asked the owner and saved a backup.
    [switch]$Confirmed
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
$taskPreviousProject = $env:COMPOSE_PROJECT_NAME
$taskPreviousFile = $env:COMPOSE_FILE
$taskPreviousHost = $env:DOCKER_HOST
$taskPreviousContext = $env:DOCKER_CONTEXT
$taskPreviousDatabaseHost = $env:DATABASE_HOST
$taskPreviousPort = $env:POSTGRES_PORT
$taskPreviousDatabase = $env:POSTGRES_DB
Push-Location -LiteralPath $taskRoot
try {
    Set-ProjectCompose
    if ($Action -eq 'init') {
        if (Test-Path -LiteralPath '.env') {
            Write-Host 'Existing .env preserved.'
            return
        }
        $taskBytes = New-Object byte[] 32
        $taskRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $taskRng.GetBytes($taskBytes) } finally { $taskRng.Dispose() }
        $taskPassword = -join ($taskBytes | ForEach-Object { $_.ToString('x2') })
        $taskEnv = (Get-Content -LiteralPath '.env.example' -Raw).Replace('replace_with_a_random_local_password', $taskPassword)
        foreach ($taskPlaceholder in @('replace_with_a_random_session_secret', 'replace_with_a_random_owner_password')) {
            $taskSecretBytes = New-Object byte[] 32
            $taskSecretRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
            try { $taskSecretRng.GetBytes($taskSecretBytes) } finally { $taskSecretRng.Dispose() }
            $taskSecret = -join ($taskSecretBytes | ForEach-Object { $_.ToString('x2') })
            $taskEnv = $taskEnv.Replace($taskPlaceholder, $taskSecret)
        }
        [System.IO.File]::WriteAllText((Join-Path $taskRoot '.env'), $taskEnv, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host 'Created ignored .env with random database, session and owner credentials. Do not share it.'
        return
    }
    if (-not (Test-Path -LiteralPath '.env')) { throw 'Missing .env. Run: ./scripts/db.ps1 init' }
    Get-Command docker -ErrorAction Stop | Out-Null
    if ($Action -eq 'reset') {
        $taskLocalEngines = @('npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine', 'unix:///var/run/docker.sock')
        $taskDockerError = 'Reset requires a local Docker engine. Check the active context and DOCKER_HOST. Nothing was erased.'
        if ($taskPreviousHost -and $taskPreviousHost -cnotin $taskLocalEngines) { throw $taskDockerError }
        $taskEngine = & docker context inspect --format '{{.Endpoints.docker.Host}}'
        if ($LASTEXITCODE -ne 0 -or $taskEngine -isnot [string] -or $taskEngine -cnotin $taskLocalEngines) {
            throw $taskDockerError
        }
        # Keep the verified endpoint even if the active context changes during confirmation.
        $env:DOCKER_CONTEXT = $null
        $env:DOCKER_HOST = $taskEngine
    }
    if (-not (Test-DockerReady)) { throw 'Docker Desktop is not running. Open Docker Desktop, wait until it says that the engine is running, and try again.' }
    & docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Compose configuration validation failed.' }
    $taskPortLine = Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^POSTGRES_PORT=' } | Select-Object -Last 1
    $taskPort = 45432
    if ($taskPortLine) { $taskPort = [int]($taskPortLine.Split('=', 2)[1].Trim()) }
    if ($taskPort -lt 1024 -or $taskPort -gt 65535 -or $taskPort -in @(3000, 5000, 8000, 1433, 5432, 6379)) {
        throw 'POSTGRES_PORT must be a valid non-default project host port.'
    }
    if ($env:POSTGRES_PORT -and [int]$env:POSTGRES_PORT -ne $taskPort) {
        throw 'Shell POSTGRES_PORT conflicts with .env. Clear the override before running this script.'
    }
    switch ($Action) {
        'start' {
            $taskFolder = Get-DatabaseFolder
            $taskRecreate = @()
            if ($taskFolder -and -not (Test-ProjectFolder $taskFolder)) {
                if ($taskFolder -eq 'unknown' -or (Test-Path -LiteralPath $taskFolder)) { throw "The database belongs to another copy of the project: $taskFolder. Start the app from that folder. Nothing was changed." }
                Write-Host "The project was moved from $taskFolder. The database container is created again for this folder, your data stays."
                $taskRecreate = @('--force-recreate')
            }
            $taskRunning = & docker compose ps --status running --quiet postgres
            if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the project container.' }
            if (-not $taskRunning) {
                Assert-PortFree $taskPort 'the database'
            }
            & docker compose up --detach --wait --wait-timeout 120 @taskRecreate postgres
        }
        'status' {
            & docker compose ps --all
            if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect project services.' }
            $taskContainer = & docker compose ps --all --quiet postgres
            if ($taskContainer) {
                & docker inspect --format 'State={{.State.Status}} Health={{if .State.Health}}{{.State.Health.Status}}{{else}}unknown{{end}} RestartCount={{.RestartCount}} StartedAt={{.State.StartedAt}} ExitCode={{.State.ExitCode}} Error={{.State.Error}}' $taskContainer
            }
        }
        'logs' { & docker compose logs --tail 100 --timestamps postgres }
        'stop' { & docker compose stop postgres }
        'restart' { & docker compose restart postgres }
        'shell' { & docker compose exec postgres sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' }
        'reset' {
            $taskVolume = 'jobhunt-crm_postgres_data'
            foreach ($taskTool in @('node', 'pnpm')) { Get-Command $taskTool -ErrorAction Stop | Out-Null }
            if (-not (Test-Path -LiteralPath 'apps/api/node_modules')) { throw 'Packages are missing. Run pnpm install --frozen-lockfile first. Nothing was erased.' }
            $taskFolder = Get-DatabaseFolder
            if ($taskFolder -and -not (Test-ProjectFolder $taskFolder)) {
                throw "The database belongs to another copy of the project: $taskFolder. Run reset there. If you moved the project to this folder, start the app here once and run reset again. Nothing was erased."
            }
            # The resolved configuration contains passwords: read it, never print it.
            $taskConfig = & docker compose config --format json | Out-String | ConvertFrom-Json
            if ($LASTEXITCODE -ne 0 -or $taskConfig.name -cne $taskProject -or $taskConfig.volumes.postgres_data.name -cne $taskVolume) {
                throw 'Compose points to a different project or volume. Clear COMPOSE_PROJECT_NAME and COMPOSE_FILE. Nothing was erased.'
            }
            $taskDatabase = $taskConfig.services.postgres.environment.POSTGRES_DB
            if ([string]::IsNullOrWhiteSpace($taskDatabase)) { throw 'Missing POSTGRES_DB. Nothing was erased.' }
            & node --import tsx scripts/check-settings.mjs --reset $taskPort $taskDatabase
            if ($LASTEXITCODE -ne 0) { throw 'Correct the settings named above and run reset again. Nothing was erased.' }
            $taskBinding = @($taskConfig.services.postgres.ports)
            if ($taskBinding.Count -ne 1 -or
                $taskBinding[0].target -ne 5432 -or $taskBinding[0].protocol -cne 'tcp' -or
                $taskBinding[0].host_ip -cne '127.0.0.1' -or "$taskPort" -cne $taskBinding[0].published) {
                throw 'Compose must publish postgres on 127.0.0.1 at the migration port. Check POSTGRES_PORT and COMPOSE_ENV_FILES. Nothing was erased.'
            }
            $taskVolumes = @(& docker volume ls --quiet)
            if ($LASTEXITCODE -ne 0) { throw 'Cannot list Docker volumes. Nothing was erased.' }
            $taskOwned = @(& docker volume ls --quiet --filter "label=com.docker.compose.project=$taskProject" --filter 'label=com.docker.compose.volume=postgres_data')
            if ($LASTEXITCODE -ne 0) { throw 'Cannot list Docker volumes. Nothing was erased.' }
            $taskVolumeExists = $taskVolumes -ccontains $taskVolume
            if ($taskVolumeExists -and $taskOwned -cnotcontains $taskVolume) { throw "Volume $taskVolume was not created by this project. Nothing was erased." }

            Write-Host "Project folder: $taskRoot"
            if ($taskVolumeExists -and -not $taskFolder) { Write-Host 'Attention: there is no database container, so it is unknown which copy of the project created this data.' }
            Write-Host 'This permanently erases the local app database:'
            Write-Host "  - database '$taskDatabase': all companies, vacancies, applications, notes, interviews,"
            Write-Host '    profile, resume drafts and versions, background tasks and sign-in sessions'
            Write-Host "  - Docker volume $taskVolume and the postgres container of project $taskProject"
            Write-Host 'The app is stopped first. Then an empty database is created with the current tables and the restricted database role from .env.'
            Write-Host 'Not erased: .env with your owner password, backups, Redis, the test stack and other Docker projects.'
            Write-Host 'PDF files in storage/resumes stay on disk, but the empty database no longer knows them and the app cannot show them.'
            Write-Host 'Copy the ones you need, then delete the rest yourself.'
            if (-not $Confirmed) {
                Write-Host 'To keep a copy of everything, cancel and run: node scripts/backup.mjs create'
                Write-Host 'Then check that the copy can be restored: node scripts/backup.mjs verify backups/<printed-directory>'
            }
            if (-not $Confirmed -and (Read-Host "Type 'reset $taskProject' to continue") -cne "reset $taskProject") {
                Write-Host 'Cancelled. Nothing was erased.'
                return
            }

            # Compose and Prisma read settings again after confirmation. Keep both on the verified endpoint.
            $env:DATABASE_HOST = '127.0.0.1'
            $env:POSTGRES_PORT = $taskPort
            $env:POSTGRES_DB = $taskDatabase
            # A running container can still publish the old port after a settings change.
            $taskRunning = @(& docker compose ps --status running --quiet postgres)
            if ($LASTEXITCODE -ne 0 -or $taskRunning.Count -gt 1) { throw 'Cannot identify the running postgres container. Nothing was erased.' }
            $taskPublished = @()
            if ($taskRunning.Count -eq 1) {
                $taskPublished = @(& docker port $taskRunning[0] 5432/tcp)
                if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the postgres port. Nothing was erased.' }
            }
            if ($taskPublished -cnotcontains "127.0.0.1:$taskPort") {
                Assert-PortFree $taskPort 'the database'
            }
            & (Join-Path $PSScriptRoot 'app.ps1') stop
            & docker compose --profile app stop api worker web
            if ($LASTEXITCODE -ne 0) { throw 'Cannot stop the app containers. Nothing was erased.' }
            & docker compose rm --stop --force postgres
            if ($LASTEXITCODE -ne 0) { throw 'Cannot remove the database container. The data was not erased.' }
            if ($taskVolumeExists) {
                & docker volume rm $taskVolume
                if ($LASTEXITCODE -ne 0) { throw "Cannot remove volume $taskVolume. The data was not erased." }
            }
            $taskRetry = 'The old data is erased, but the new database is not ready. Fix the error above and run reset again.'
            & docker compose up --detach --wait --wait-timeout 120 postgres
            if ($LASTEXITCODE -ne 0) { throw $taskRetry }
            & pnpm db:migrate
            if ($LASTEXITCODE -ne 0) { throw $taskRetry }
            # A new volume has no roles: create the one named in .env again and apply its table permissions.
            & node scripts/runtime-role.mjs
            if ($LASTEXITCODE -ne 0) { throw $taskRetry }
            Write-Host 'The database is empty and ready. Start the app and sign in with the same owner password.'
        }
    }
    if ($LASTEXITCODE -ne 0) { throw "Database action '$Action' failed. Run status and logs for details." }
} finally {
    if ($Action -eq 'reset') {
        $env:DOCKER_HOST = $taskPreviousHost
        $env:DOCKER_CONTEXT = $taskPreviousContext
        $env:DATABASE_HOST = $taskPreviousDatabaseHost
        $env:POSTGRES_PORT = $taskPreviousPort
        $env:POSTGRES_DB = $taskPreviousDatabase
    }
    $env:COMPOSE_PROJECT_NAME = $taskPreviousProject
    $env:COMPOSE_FILE = $taskPreviousFile
    Pop-Location
}
