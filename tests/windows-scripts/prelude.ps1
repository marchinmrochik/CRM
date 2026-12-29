# Loaded before a script under test. Records what would open or ask, and replaces what exists only on Windows.
$testWindows = [Environment]::OSVersion.Platform -eq 'Win32NT'
$testBin = $PSScriptRoot
$testAnswers = [Collections.Generic.Queue[string]]::new()
foreach ($testAnswer in "$env:TEST_ANSWERS".Split('|')) { $testAnswers.Enqueue($testAnswer) }
function Write-Call([string]$Text) { [IO.File]::AppendAllText((Join-Path $testBin 'calls.log'), "$Text`n") }

function Read-Host([string]$Prompt) {
    Write-Host "ASK $Prompt"
    if ($env:TEST_EDIT_DESTINATION) {
        Add-Content -LiteralPath '.env' -Value "`nDATABASE_HOST=database.example.com`nPOSTGRES_PORT=1`nPOSTGRES_DB=changed_after_prompt"
    }
    if ($testAnswers.Count) { return $testAnswers.Dequeue() }
}

function Start-Process {
    param([string]$FilePath, [string[]]$ArgumentList, [string]$WorkingDirectory, [string]$WindowStyle, [switch]$PassThru, [string]$RedirectStandardOutput, [string]$RedirectStandardError)
    if ($FilePath.StartsWith('http')) { Write-Call "open $FilePath"; return }
    if ($FilePath.EndsWith('Docker Desktop.exe')) {
        Write-Call 'open Docker Desktop'
        $testState = Join-Path $testBin 'state.json'
        [IO.File]::WriteAllText($testState, [IO.File]::ReadAllText($testState).Replace('"dockerRunning":false', '"dockerRunning":true'))
        return
    }
    if ($testWindows) { return Microsoft.PowerShell.Management\Start-Process @PSBoundParameters }
    $testCommand = @($WorkingDirectory, $RedirectStandardOutput, $RedirectStandardError, $FilePath) + ($ArgumentList | ForEach-Object { $_.Trim('"') })
    $testId = & /bin/sh -c 'cd "$1"; out=$2; err=$3; shift 3; "$@" >"$out" 2>"$err" </dev/null & echo $!' sh @testCommand
    return Get-Process -Id $testId
}

if (-not $testWindows) {
    function Get-CimInstance([string]$ClassName, [string]$Filter) {
        $testId = $Filter.Split('=')[1]
        $testLine = & /bin/ps -p $testId -o args=
        if ($testLine) { return [pscustomobject]@{ ProcessId = [int]$testId; CommandLine = "$testLine" } }
    }
}

# Shortcuts go to folders next to this script instead of the real desktop.
if ($env:TEST_SHORTCUTS) {
    function New-Object([string]$ComObject) {
        $testFolders = [pscustomobject]@{}
        $testFolders | Add-Member ScriptMethod Item { param($Name) return Join-Path $testBin $Name }
        $testShell = [pscustomobject]@{ Kind = $ComObject; SpecialFolders = $testFolders }
        $testShell | Add-Member ScriptMethod CreateShortcut {
            param($Path)
            $testLink = [pscustomobject]@{ Path = $Path; TargetPath = ''; WorkingDirectory = ''; Description = ''; Arguments = ''; WindowStyle = 1 }
            $testLink | Add-Member ScriptMethod Save { [IO.File]::WriteAllText($this.Path, ($this | ConvertTo-Json)) }
            return $testLink
        }
        return $testShell
    }
}
