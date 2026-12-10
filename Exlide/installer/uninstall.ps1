# Removes Exlide (files, "exlide" command, shortcuts, Settings > Apps entry).
# Ollama and its models are left in place: remove them from Settings > Apps
# (Ollama) and the folder %USERPROFILE%\.ollama if they are not needed.
$ErrorActionPreference = 'Continue'
$dir = $PSScriptRoot

# The Exlide web server. Found by its command line: the port itself belongs to
# Windows' HTTP service (process 4), not to the PowerShell process serving it.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like "*$(Join-Path $dir 'server.ps1')*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$parts = @($userPath -split ';' | Where-Object { $_ -ne '' -and $_ -ne $dir })
[Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')

foreach ($link in @(
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'Exlide.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Exlide.lnk'))) {
  Remove-Item -Path $link -ErrorAction SilentlyContinue
}
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Exlide' -Recurse -ErrorAction SilentlyContinue

# The Groq key saved from Settings (by server.ps1). Only that file: nothing else of the user's.
Remove-Item -LiteralPath (Join-Path $env:LOCALAPPDATA 'Exlide\groq-key.txt') -ErrorAction SilentlyContinue
$keyDir = Join-Path $env:LOCALAPPDATA 'Exlide'
if ((Test-Path -LiteralPath $keyDir) -and -not (Get-ChildItem -LiteralPath $keyDir -Force)) { Remove-Item -LiteralPath $keyDir }

# This script lives in the folder it deletes, so the folder goes after it exits.
Start-Process -FilePath 'cmd.exe' -WindowStyle Hidden -ArgumentList "/c timeout /t 2 >nul & rmdir /s /q `"$dir`""
Write-Host 'Exlide was removed. Ollama and the AI model stay installed (remove them in Settings > Apps if not needed).'
