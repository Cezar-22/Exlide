# Opens Exlide in Chrome, wherever Chrome is installed; Edge if there is no
# Chrome; the default browser as a last resort. In real lessons speech
# recognition worked clearly better in Chrome than in Edge, and other browsers
# (Firefox, Opera) have none.
# Used by the installed "exlide" command (exlide.ps1), the installer (Chrome
# check) and the developer "exlide" command (bin/exlide.cmd, bin/exlide).
#
#   open-browser.ps1 -Url http://localhost:5174/          open it
#   open-browser.ps1 -Url ... -WaitSeconds 30             first wait until the URL answers
#   open-browser.ps1 -Find                                only print the browser it would use
#
# EXLIDE_BROWSER=<path to a browser .exe> overrides the search.
param(
  [string]$Url = '',
  [int]$WaitSeconds = 0,
  [switch]$Find,
  [switch]$NoRegistry # testing: search the folders only
)

$ErrorActionPreference = 'Stop'

function Get-RegistryPath([string]$Key, [string]$Value) {
  if ($NoRegistry) { return $null }
  foreach ($hive in 'HKCU:', 'HKLM:', 'HKLM:\SOFTWARE\WOW6432Node') {
    $path = if ($hive -like '*WOW6432Node') { "$hive\$Key" } else { "$hive\SOFTWARE\$Key" }
    try {
      $item = Get-ItemProperty -Path $path -ErrorAction Stop
      $found = $item.$Value
      if ($found) { return [string]$found }
    } catch { }
  }
  return $null
}

function Get-FolderRoots {
  # Per-machine installs (64- and 32-bit Program Files) and per-user installs (AppData\Local).
  $roots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432, $env:LOCALAPPDATA)
  return $roots | Where-Object { $_ } | Select-Object -Unique
}

function Test-Exe([string]$Path) {
  if (-not $Path) { return $false }
  $clean = $Path.Trim().Trim('"')
  return ($clean -like '*.exe') -and (Test-Path -LiteralPath $clean -PathType Leaf)
}

function Find-Chrome {
  $candidates = New-Object System.Collections.Generic.List[string]
  # 1. Where Windows says chrome.exe is (set by both per-user and per-machine installs).
  $candidates.Add((Get-RegistryPath 'Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' '(default)'))
  # 2. The usual folders.
  foreach ($root in Get-FolderRoots) { $candidates.Add((Join-Path $root 'Google\Chrome\Application\chrome.exe')) }
  # 3. Chrome's uninstall entry.
  $location = Get-RegistryPath 'Microsoft\Windows\CurrentVersion\Uninstall\Google Chrome' 'InstallLocation'
  if ($location) { $candidates.Add((Join-Path $location.Trim('"') 'chrome.exe')) }
  # 4. On the PATH.
  $onPath = Get-Command chrome.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($onPath) { $candidates.Add($onPath.Source) }
  # 5. Beta, Dev and Canary builds, last.
  foreach ($root in Get-FolderRoots) {
    foreach ($channel in 'Chrome Beta', 'Chrome Dev', 'Chrome SxS') {
      $candidates.Add((Join-Path $root "Google\$channel\Application\chrome.exe"))
    }
  }
  foreach ($path in $candidates) {
    if (Test-Exe $path) { return $path.Trim().Trim('"') }
  }
  return $null
}

function Find-Edge {
  $candidates = @(Get-RegistryPath 'Microsoft\Windows\CurrentVersion\App Paths\msedge.exe' '(default)')
  foreach ($root in Get-FolderRoots) { $candidates += (Join-Path $root 'Microsoft\Edge\Application\msedge.exe') }
  foreach ($path in $candidates) {
    if (Test-Exe $path) { return $path.Trim().Trim('"') }
  }
  return $null
}

function Find-Browser {
  if (Test-Exe $env:EXLIDE_BROWSER) { return @{ Kind = 'custom'; Path = $env:EXLIDE_BROWSER.Trim().Trim('"') } }
  $chrome = Find-Chrome
  if ($chrome) { return @{ Kind = 'chrome'; Path = $chrome } }
  $edge = Find-Edge
  if ($edge) { return @{ Kind = 'edge'; Path = $edge } }
  return @{ Kind = 'default'; Path = $null }
}

$browser = Find-Browser
if ($Find) {
  # Machine-readable for install.ps1 and tests: "<kind>|<path>".
  Write-Output ("{0}|{1}" -f $browser.Kind, $browser.Path)
  exit 0
}
if (-not $Url) { throw 'open-browser.ps1: -Url is required (or use -Find).' }

for ($i = 0; $i -lt $WaitSeconds * 2; $i++) {
  try {
    $null = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
    break
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

if ($browser.Path) {
  Start-Process -FilePath $browser.Path -ArgumentList $Url
} else {
  try {
    Start-Process -FilePath 'msedge' -ArgumentList $Url
  } catch {
    Start-Process -FilePath $Url
  }
}
if ($browser.Kind -ne 'chrome' -and $browser.Kind -ne 'custom') {
  Write-Host 'Exlide works best in Google Chrome (https://www.google.com/chrome/). Using another browser until Chrome is installed.' -ForegroundColor Yellow
}
