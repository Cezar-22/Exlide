@echo off
rem Entry point of Exlide-Setup-<version>.exe (IExpress runs it from the unpacked files).
title Exlide setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
if errorlevel 1 (
  echo.
  echo Setup stopped with an error. See the messages above.
  pause
)
