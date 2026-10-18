@echo off
title SaniAgri - Arret Local
cd /d "%~dp0"
echo ============================================================
echo   SaniAgri - Arret des services locaux
echo ============================================================
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-local.ps1"
echo.
pause
