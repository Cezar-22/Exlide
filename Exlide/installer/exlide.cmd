@echo off
rem "exlide" command of the installed app: starts the AI and opens Exlide in Chrome.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0exlide.ps1" %*
