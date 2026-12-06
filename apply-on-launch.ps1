<#
.SYNOPSIS
    Re-applies the "痛PC" MOD and then launches OpenChamber.

.DESCRIPTION
    An app update replaces web-dist and drops the injected stylesheet. Point
    your usual shortcut at this script instead of OpenChamber.exe and the MOD
    is restored before every launch.

    If OpenChamber is already running, Windows focuses that instance and the
    freshly copied CSS is not loaded; press Ctrl+R once in the window.

.PARAMETER WebDist
    Explicit path to the web-dist folder. Omitted: auto-detected.

.PARAMETER NoLaunch
    Only apply the MOD, do not start OpenChamber.

.PARAMETER BandWidth
    Width of the message-stream band (48rem, 760px, 90%, 100%, ...).
    Used by the band-only MOD (default). Defaults to install.ps1's 48rem.

.PARAMETER Legacy
    Apply the legacy full MOD (install-legacy.ps1: background image + panels)
    instead of the band-only MOD.

.PARAMETER Image
    Background image for the legacy full MOD. Defaults to bg.jpg next to
    install-legacy.ps1.

.EXAMPLE
    .\apply-on-launch.ps1

.EXAMPLE
    .\apply-on-launch.ps1 -Legacy -Image "E:\pictures\wallpaper.jpg"

.EXAMPLE
    .\apply-on-launch.ps1 -NoLaunch
#>
[CmdletBinding()]
param(
    [string]$WebDist,
    [string]$BandWidth,
    [string]$Image,
    [switch]$Legacy,
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'

$installName = if ($Legacy) { 'install-legacy.ps1' } else { 'install.ps1' }
$install = Join-Path $PSScriptRoot $installName
if (-not (Test-Path $install)) { throw "$installName not found next to this script." }

$logPath = Join-Path $PSScriptRoot 'apply-on-launch.log'

# A shortcut launches this script without a visible console, so a failure would
# be silent. Record every problem next to the script instead. Logging must never
# be the reason the app does not start, hence the swallowed write error.
function Write-LaunchLog {
    param([string]$Message)

    try {
        $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $Message
        Add-Content -LiteralPath $logPath -Value $line -Encoding utf8
    } catch {
    }
}

$installArgs = @{}
if ($WebDist) { $installArgs['WebDist'] = $WebDist }
if ($Legacy) {
    if ($BandWidth) {
        Write-Warning "BandWidth is only for the band-only MOD; ignoring it with -Legacy."
        Write-LaunchLog "BandWidth ignored with -Legacy: $BandWidth"
    }
    if ($Image) { $installArgs['Image'] = $Image }
} else {
    if ($Image) {
        Write-Warning "Image is only for the legacy MOD; pass -Legacy to use it."
        Write-LaunchLog "Image ignored without -Legacy: $Image"
    }
    if ($BandWidth) { $installArgs['BandWidth'] = $BandWidth }
}

# Applying the MOD is cosmetic: a failure must not stop OpenChamber from
# starting, so warn, log, and carry on.
try {
    & $install @installArgs
} catch {
    Write-LaunchLog "MOD apply failed: $($_.Exception.Message)"
    Write-Warning "痛PC MOD の適用に失敗しましたが、OpenChamber はそのまま起動します (MOD apply failed; OpenChamber starts anyway). 詳細: $($_.Exception.Message) — apply-on-launch.log にも記録しています"
}

if ($NoLaunch) { return }

$candidates = @()
if ($env:LOCALAPPDATA) {
    $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\@openchamberelectron\OpenChamber.exe')
}
if (${env:ProgramFiles}) {
    $candidates += (Join-Path ${env:ProgramFiles} '@openchamberelectron\OpenChamber.exe')
}

$exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exe) { throw "OpenChamber.exe not found. Start it yourself; the MOD is already applied." }

# Launching the app is the point of this script, so a failure here is fatal.
try {
    Start-Process -FilePath $exe
} catch {
    Write-LaunchLog "OpenChamber launch failed: $($_.Exception.Message)"
    throw
}