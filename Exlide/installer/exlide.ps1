# "exlide" for the installed app: makes sure Ollama (the local AI) and the
# Exlide web server are running, then opens Exlide in Chrome (found wherever
# it is installed; Edge if there is no Chrome, see open-browser.ps1). Safe to
# run again while Exlide is already open: it only opens another window.
param(
  [int]$Port = 5174,
  [switch]$NoBrowser # start everything but do not open the browser (testing)
)

$ErrorActionPreference = 'Stop'
$url = "http://localhost:$Port/"

function Test-Url([string]$Target) {
  try {
    $null = Invoke-WebRequest -Uri $Target -UseBasicParsing -TimeoutSec 2
    return $true
  } catch {
    return $false
  }
}

function Wait-Url([string]$Target, [int]$Seconds) {
  for ($i = 0; $i -lt $Seconds * 2; $i++) {
    if (Test-Url $Target) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

# 1. Ollama. Normally it already runs from Windows startup; if not, start its tray app.
if (-not (Test-Url 'http://127.0.0.1:11434/api/version')) {
  Write-Host 'Starting the AI (Ollama)...'
  $dir = Join-Path $env:LOCALAPPDATA 'Programs\Ollama'
  $app = Join-Path $dir 'ollama app.exe'
  if (Test-Path $app) {
    Start-Process -FilePath $app
  } elseif (Get-Command ollama -ErrorAction SilentlyContinue) {
    Start-Process -FilePath 'ollama' -ArgumentList 'serve' -WindowStyle Hidden
  } else {
    Write-Host 'Ollama is not installed. Run the Exlide installer again.' -ForegroundColor Yellow
  }
  if (-not (Wait-Url 'http://127.0.0.1:11434/api/version' 30)) {
    Write-Host 'The AI did not start yet. Exlide opens anyway; slides appear once it runs.' -ForegroundColor Yellow
  }
}

# 2. The Exlide web server (hidden window, keeps running in the background).
if (-not (Test-Url $url)) {
  $server = Join-Path $PSScriptRoot 'server.ps1'
  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$server`"", '-Port', $Port
  )
  if (-not (Wait-Url $url 15)) {
    Write-Host "Exlide could not start its web server on port $Port." -ForegroundColor Red
    exit 1
  }
}

# 3. Chrome (speech recognition worked best there), else Edge, else the default browser.
if ($NoBrowser) { exit 0 }
& (Join-Path $PSScriptRoot 'open-browser.ps1') -Url $url
