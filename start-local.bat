@echo off
title SaniAgri - Demarrage Local
cd /d "%~dp0"
echo ============================================================
echo   SaniAgri - Lancement des services locaux
echo ============================================================
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1"
echo.
pause
