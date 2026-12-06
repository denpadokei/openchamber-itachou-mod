<#
.SYNOPSIS
    Installs the native OpenChamber 2.9.0 "Itachou" themes.

.DESCRIPTION
    Copies themes\itachou-dark.json and themes\itachou-light.json into the
    OpenChamber themes folder, together with the background image they name.
    The themes appear under Settings > Appearance after a moment.

    This theme supplies the background, panels and colours. The band-only MOD
    (install.ps1) can be applied on top to draw the centred message band.

.PARAMETER Image
    Background image to install. Defaults to bg.jpg next to this script.
    Accepts jpg, jpeg, png and webp.

.PARAMETER ThemeDir
    Themes folder. Defaults to ~/.config/openchamber/themes (or the
    OPENCHAMBER_CONFIG_DIR equivalent).

.EXAMPLE
    .\install-theme.ps1 -Image "E:\pictures\wallpaper.jpg"
#>
[CmdletBinding()]
param(
    [string]$Image,
    [string]$ThemeDir
)

$ErrorActionPreference = 'Stop'

if (-not $ThemeDir) {
    $configDir = if ($env:OPENCHAMBER_CONFIG_DIR) {
        $env:OPENCHAMBER_CONFIG_DIR
    } else {
        Join-Path $env:USERPROFILE '.config\openchamber'
    }
    $ThemeDir = Join-Path $configDir 'themes'
}

$source = if ($Image) { $Image } else { Join-Path $PSScriptRoot 'bg.jpg' }
if (-not (Test-Path -LiteralPath $source)) {
    throw "Background image not found: '$source'. Save your image as bg.jpg next to install-theme.ps1, or pass -Image <path>."
}

$ext = [System.IO.Path]::GetExtension($source).ToLowerInvariant()
if ($ext -eq '.jpeg') { $ext = '.jpg' }
if (@('.jpg', '.png', '.webp') -notcontains $ext) {
    throw "Unsupported image type '$ext'. Use jpg, jpeg, png or webp."
}

$imageName = "itachou-bg$ext"
$themeNames = @('itachou-dark', 'itachou-light')
foreach ($name in $themeNames) {
    $path = Join-Path $PSScriptRoot "themes\$name.json"
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Theme file not found: '$path'."
    }
}

New-Item -ItemType Directory -Force -Path $ThemeDir | Out-Null
Copy-Item -LiteralPath $source -Destination (Join-Path $ThemeDir $imageName) -Force

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
foreach ($name in $themeNames) {
    $sourcePath = Join-Path $PSScriptRoot "themes\$name.json"
    $json = Get-Content -LiteralPath $sourcePath -Raw -Encoding UTF8
    $json = $json -replace '"image"\s*:\s*"itachou-bg\.jpg"', ('"image": "' + $imageName + '"')
    [System.IO.File]::WriteAllText((Join-Path $ThemeDir "$name.json"), $json, $utf8NoBom)
}

Write-Host ""
Write-Host "Itachou themes installed:"
Write-Host "  themes : $ThemeDir"
Write-Host "  image  : $imageName"
Write-Host ""
Write-Host "Open Settings > Appearance and choose the theme named 'Itachou' in the dark and/or light list."
Write-Host "The band-only MOD (install.ps1) can be applied on top of this theme."
