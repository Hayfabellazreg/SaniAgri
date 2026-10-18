# ============================================================
# SaniAgri - Arret des services locaux
# ============================================================

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  SaniAgri - Arret des services locaux      " -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

$ports = @(5000, 8000, 5173)
$stopped = 0

foreach ($port in $ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($connections) {
        foreach ($conn in $connections) {
            $pidToKill = $conn.OwningProcess
            try {
                $proc = Get-Process -Id $pidToKill -ErrorAction SilentlyContinue
                if ($proc) {
                    Write-Host "Arret du processus $($proc.ProcessName) (PID: $pidToKill) sur le port $port..." -ForegroundColor Yellow
                    Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
                    $stopped++
                }
            } catch {
                # Ignorer si deja arrete
            }
        }
    }
}

if ($stopped -gt 0) {
    Write-Host "[OK] Services locaux arretes avec succes ($stopped processus termines)." -ForegroundColor Green
} else {
    Write-Host "[INFO] Aucun service en ecoute sur les ports 5000, 8000 ou 5173." -ForegroundColor Gray
}

Write-Host ""