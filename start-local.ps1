# ============================================================
# SaniAgri - Demarrage LOCAL
# ============================================================

$root = $PSScriptRoot

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  SaniAgri - Lancement des services locaux   " -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verifications prealables
$errors = 0

# PostgreSQL
try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $tcp.Connect("127.0.0.1", 5432)
    $tcp.Close()
    Write-Host "[OK] PostgreSQL est actif sur localhost:5432" -ForegroundColor Green
} catch {
    Write-Host "[ERREUR] PostgreSQL non accessible sur localhost:5432" -ForegroundColor Red
    $errors++
}

# .NET SDK
try {
    $dotnetVer = & dotnet --version 2>&1
    Write-Host "[OK] .NET SDK: $dotnetVer" -ForegroundColor Green
} catch {
    Write-Host "[ERREUR] .NET SDK non trouve" -ForegroundColor Red
    $errors++
}

# Python
try {
    $pyVer = & python --version 2>&1
    Write-Host "[OK] Python: $pyVer" -ForegroundColor Green
} catch {
    Write-Host "[ERREUR] Python non trouve" -ForegroundColor Red
    $errors++
}

# Node.js
try {
    $nodeVer = & node --version 2>&1
    Write-Host "[OK] Node.js: $nodeVer" -ForegroundColor Green
} catch {
    Write-Host "[ERREUR] Node.js non trouve" -ForegroundColor Red
    $errors++
}

if ($errors -gt 0) {
    Write-Host ""
    Write-Host "Pre-requis manquants. Corrigez les erreurs ci-dessus puis relancez." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Lancement des services dans des fenetres dediees..." -ForegroundColor Yellow
Write-Host ""

# 2. Backend ASP.NET Core (port 5000)
Write-Host "-> Backend     : http://localhost:5000/swagger" -ForegroundColor Cyan
Start-Process powershell.exe -WorkingDirectory "$root\backend\SaniAgri.Api" -ArgumentList "-NoExit", "-Command", "`$env:ASPNETCORE_ENVIRONMENT='Development'; `$env:ASPNETCORE_URLS='http://localhost:5000'; Write-Host '=== SANIAGRI BACKEND (port 5000) ===' -ForegroundColor Cyan; dotnet run"

Start-Sleep -Seconds 2

# 3. AI Service FastAPI (port 8000)
Write-Host "-> AI Service  : http://localhost:8000/docs" -ForegroundColor Magenta
$venvPython = "$root\ai-service\.venv\Scripts\python.exe"
Start-Process powershell.exe -WorkingDirectory "$root\ai-service" -ArgumentList "-NoExit", "-Command", "`$env:AI_SERVICE_ENV='development'; `$env:AI_SERVICE_SECRET_KEY='saniagri_ai_dev_secret_2025'; Write-Host '=== SANIAGRI AI SERVICE (port 8000) ===' -ForegroundColor Magenta; & '$venvPython' -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

Start-Sleep -Seconds 2

# 4. Frontend Vite React (port 5173)
Write-Host "-> Frontend    : http://localhost:5173" -ForegroundColor Green
Start-Process powershell.exe -WorkingDirectory "$root\frontend" -ArgumentList "-NoExit", "-Command", "Write-Host '=== SANIAGRI FRONTEND (port 5173) ===' -ForegroundColor Green; npm run dev"

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  Tous les services sont en cours d'execution!" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Frontend   : http://localhost:5173" -ForegroundColor White
Write-Host "  Backend    : http://localhost:5000/swagger" -ForegroundColor White
Write-Host "  AI Service : http://localhost:8000/docs" -ForegroundColor White
Write-Host ""
Write-Host "Pour arreter tous les services : executez .\stop-local.ps1 ou double-cliquez sur stop-local.bat" -ForegroundColor Yellow
Write-Host ""