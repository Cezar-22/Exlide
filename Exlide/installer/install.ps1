# Exlide installer (runs from Exlide-Setup-<version>.exe, or by hand from the
# unpacked files). Per-user, no admin rights needed:
#   1. copies Exlide to %LOCALAPPDATA%\Programs\Exlide
#   2. installs Ollama (the free local AI) if it is missing
#   3. downloads the AI model (one time, about 5 GB)
#   4. adds the "exlide" command, Start menu + desktop shortcuts and an
#      entry in Settings > Apps so it can be uninstalled
# Needs internet for steps 2 and 3. Ollama and the model stay installed if
# Exlide is uninstalled (other apps may use them).
param(
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Exlide'),
  [string]$Model = 'qwen3:8b',
  [switch]$SkipOllama,
  [switch]$SkipModel,
  [switch]$NoPath,
  [switch]$NoShortcuts,
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # Invoke-WebRequest is very slow with the progress bar
$source = $PSScriptRoot
$version = (Get-Content (Join-Path $source 'VERSION') -Raw).Trim()
$ollamaDir = Join-Path $env:LOCALAPPDATA 'Programs\Ollama'
$ollamaExe = Join-Path $ollamaDir 'ollama.exe'

function Step([string]$Text) { Write-Host ''; Write-Host $Text -ForegroundColor Green }
function Info([string]$Text) { Write-Host "  $Text" }
function Warn([string]$Text) { Write-Host "  $Text" -ForegroundColor Yellow }

function Test-Ollama {
  try {
    $null = Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/version' -UseBasicParsing -TimeoutSec 2
    return $true
  } catch {
    return $false
  }
}

function Find-Ollama {
  if (Test-Path $ollamaExe) { return $ollamaExe }
  $cmd = Get-Command ollama -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Install-Ollama {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Info 'Installing Ollama with winget...'
    & winget install --id Ollama.Ollama --exact --silent --accept-package-agreements --accept-source-agreements | Out-Host
    if (Find-Ollama) { return }
    Warn 'winget did not finish the install, downloading the installer instead.'
  }
  $setup = Join-Path $env:TEMP 'OllamaSetup.exe'
  Info 'Downloading Ollama (about 1 GB)...'
  Invoke-WebRequest -Uri 'https://ollama.com/download/OllamaSetup.exe' -OutFile $setup -UseBasicParsing
  Info 'Installing Ollama...'
  Start-Process -FilePath $setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait
  Remove-Item $setup -ErrorAction SilentlyContinue
}

function Start-Ollama([string]$Exe) {
  if (Test-Ollama) { return $true }
  $app = Join-Path (Split-Path $Exe) 'ollama app.exe'
  if (Test-Path $app) { Start-Process -FilePath $app } else { Start-Process -FilePath $Exe -ArgumentList 'serve' -WindowStyle Hidden }
  for ($i = 0; $i -lt 60; $i++) {
    if (Test-Ollama) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

function New-Shortcut([string]$Path, [string]$Target) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($Path)
  $link.TargetPath = 'powershell.exe'
  $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Target`""
  $link.WorkingDirectory = Split-Path $Target
  $link.IconLocation = (Join-Path (Split-Path $Target) 'exlide.ico')
  $link.Description = 'Exlide: speak, your slides follow'
  $link.Save()
}

Write-Host "Exlide $version setup" -ForegroundColor Green
Write-Host 'This installs Exlide, the free local AI (Ollama) and its model. Keep the internet on.'

# 1. Files
Step '[1/4] Copying Exlide'
# Stop an older Exlide web server that is being replaced. Found by its command
# line: the port belongs to Windows' HTTP service (process 4), not to PowerShell.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*\server.ps1*' -and $_.CommandLine -like "*$InstallDir*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
foreach ($name in 'index.html', 'favicon.png', 'exlide.ico', 'exlide.ps1', 'exlide.cmd', 'open-browser.ps1', 'server.ps1', 'uninstall.ps1', 'VERSION') {
  Copy-Item -Path (Join-Path $source $name) -Destination $InstallDir -Force
}
Info "Installed in $InstallDir"

# 2. Ollama
Step '[2/4] Local AI (Ollama)'
if ($SkipOllama) {
  Info 'Skipped.'
} else {
  $exe = Find-Ollama
  if ($exe) {
    Info "Already installed: $exe"
  } else {
    Install-Ollama
    $exe = Find-Ollama
  }
  if (-not $exe) {
    Warn 'Ollama could not be installed. Install it from https://ollama.com and run this setup again.'
  } elseif (-not (Start-Ollama $exe)) {
    Warn 'Ollama is installed but did not start. Restart the computer and run this setup again.'
  } else {
    Info 'Ollama is running.'
  }
}

# 3. Model
Step "[3/4] AI model $Model"
if ($SkipModel -or $SkipOllama) {
  Info 'Skipped.'
} elseif (-not (Test-Ollama)) {
  Warn "Skipped because Ollama is not running. Later, run:  ollama pull $Model"
} elseif (@(& (Find-Ollama) list) -match "^$([regex]::Escape($Model))\s") {
  Info 'Already downloaded.'
} else {
  Info 'Downloading once (about 5 GB). This can take a while on a slow connection.'
  & (Find-Ollama) pull $Model
  if ($LASTEXITCODE -ne 0) { Warn "The download did not finish. Run setup again, or later:  ollama pull $Model" }
}

# 4. Command, shortcuts, uninstall entry
Step '[4/4] exlide command and shortcuts'
if (-not $NoPath) {
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $parts = @($userPath -split ';' | Where-Object { $_ -ne '' })
  if ($parts -notcontains $InstallDir) {
    [Environment]::SetEnvironmentVariable('Path', (($parts + $InstallDir) -join ';'), 'User')
  }
  Info 'Type  exlide  in a new terminal window to start.'
}
if (-not $NoShortcuts) {
  $launcher = Join-Path $InstallDir 'exlide.ps1'
  New-Shortcut (Join-Path ([Environment]::GetFolderPath('Programs')) 'Exlide.lnk') $launcher
  New-Shortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Exlide.lnk') $launcher
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Exlide'
  New-Item -Path $key -Force | Out-Null
  $uninstall = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $InstallDir 'uninstall.ps1')`""
  $values = @{
    DisplayName = 'Exlide'; DisplayVersion = $version; Publisher = 'Exlide'
    DisplayIcon = (Join-Path $InstallDir 'exlide.ico'); InstallLocation = $InstallDir; UninstallString = $uninstall
  }
  foreach ($name in $values.Keys) { Set-ItemProperty -Path $key -Name $name -Value $values[$name] }
  Set-ItemProperty -Path $key -Name NoModify -Value 1 -Type DWord
  Set-ItemProperty -Path $key -Name NoRepair -Value 1 -Type DWord
  Info 'Added Exlide to the Start menu and the desktop.'
}

# Chrome check: Exlide opens in Chrome wherever it is installed, else in Edge.
$browser = & (Join-Path $InstallDir 'open-browser.ps1') -Find
if ($browser -notlike 'chrome|*' -and $browser -notlike 'custom|*') {
  Write-Host ''
  Warn 'Google Chrome was not found. Exlide works best in Chrome (speech recognition is more accurate).'
  Warn 'Install it from https://www.google.com/chrome/ - Exlide will use it automatically. Until then it opens in Edge.'
}

Write-Host ''
Write-Host 'Exlide is installed.' -ForegroundColor Green
Write-Host 'Start it with the Exlide icon on the desktop, or type  exlide  in a terminal.'
if (-not $NoLaunch) {
  $answer = Read-Host 'Start Exlide now? (Y/n)'
  if ($answer -notmatch '^[nN]') { & (Join-Path $InstallDir 'exlide.ps1') }
}
