@echo off
rem "exlide" command: starts the Exlide dev server and opens it in Chrome
rem (wherever it is installed; Edge if there is no Chrome, see installer\open-browser.ps1).
rem bin\ is on the user PATH, so this works from any cmd or PowerShell window.
rem Set EXLIDE_NO_BROWSER=1 to skip opening the browser.
setlocal
cd /d "%~dp0.."
if not exist node_modules (
  echo Installing dependencies, first run only...
  call npm install || exit /b 1
)
if not "%EXLIDE_NO_BROWSER%"=="1" (
  start "" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0..\installer\open-browser.ps1" -Url http://localhost:5173/ -WaitSeconds 30
)
call npm run dev
