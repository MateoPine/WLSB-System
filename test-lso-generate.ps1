# Test LSO E2E
Write-Host "`nTEST LSO FIXTURE GENERATION" -ForegroundColor Cyan
$ErrorActionPreference = "Continue"
$testsPassed = 0
$testsFailed = 0

# Paso 1: Servicios Docker
Write-Host "`n[Paso 1: Verificar servicios Docker]" -ForegroundColor Yellow
$containers = docker ps --format "{{.Names}}"
$services = @("wlsb-mysql", "wlsb-rabbitmq", "lso-generator", "lso-adapter", "lso-worker")
foreach ($svc in $services) {
    if ($containers -match $svc) {
        Write-Host "  OK $svc" -ForegroundColor Gray
    } else {
        Write-Host "  FALTA $svc" -ForegroundColor Red
        $testsFailed++
    }
}
if ($testsFailed -eq 0) { $testsPassed++ }

# Paso 2: Health lso-generator
Write-Host "`n[Paso 2: Health lso-generator]" -ForegroundColor Yellow
try {
    $r = Invoke-RestMethod -Uri "http://localhost:3004/health" -Method Get -TimeoutSec 5
    if ($r.status -eq "healthy") {
        Write-Host "  OK" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "  FAIL" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "  ERROR: $_" -ForegroundColor Red
    $testsFailed++
}

# Paso 3: Health lso-adapter
Write-Host "`n[Paso 3: Health lso-adapter]" -ForegroundColor Yellow
try {
    $r = Invoke-RestMethod -Uri "http://localhost:3003/health" -Method Get -TimeoutSec 5
    if ($r.status -eq "healthy") {
        Write-Host "  OK" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "  FAIL" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "  ERROR: $_" -ForegroundColor Red
    $testsFailed++
}

# Paso 4: GEMINI_API_KEY
Write-Host "`n[Paso 4: GEMINI_API_KEY]" -ForegroundColor Yellow
$env = docker exec lso-generator sh -c 'echo $GEMINI_API_KEY' 2>&1
if ($env -and $env.Trim().Length -gt 5) {
    Write-Host "  OK configurada" -ForegroundColor Green
    $testsPassed++
} else {
    Write-Host "  FAIL no configurada" -ForegroundColor Red
    $testsFailed++
}

# Paso 5: Generar fixtures
Write-Host "`n[Paso 5: POST /generate - PUEDE TARDAR 2-5 MINUTOS]" -ForegroundColor Yellow
try {
    $start = Get-Date
    $r = Invoke-RestMethod -Uri "http://localhost:3004/generate" -Method Post -TimeoutSec 300
    $duration = ((Get-Date) - $start).TotalSeconds
    Write-Host "  Duracion: $duration segundos" -ForegroundColor Gray
    if ($r.status -eq "success") {
        Write-Host "  OK generado" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "  FAIL" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "  ERROR: $_" -ForegroundColor Red
    $testsFailed++
}

# Paso 6: Esperar y verificar MySQL
Write-Host "`n[Paso 6: Verificar MySQL - esperando 15 segundos]" -ForegroundColor Yellow
Start-Sleep -Seconds 15

$eventsCount = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_password wlsb_core -e "SELECT COUNT(*) FROM events;" -s -N 2>$null
$oddsCount = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_password wlsb_core -e "SELECT COUNT(*) FROM odds;" -s -N 2>$null

Write-Host "  Events: $eventsCount" -ForegroundColor Gray
Write-Host "  Odds: $oddsCount" -ForegroundColor Gray

if ([int]$eventsCount -gt 0 -and [int]$oddsCount -gt 0) {
    Write-Host "  OK datos en MySQL" -ForegroundColor Green
    $testsPassed++
} else {
    Write-Host "  FAIL sin datos" -ForegroundColor Red
    $testsFailed++
}

# Resumen
Write-Host "`n=== RESUMEN ===" -ForegroundColor Cyan
Write-Host "Pasados: $testsPassed" -ForegroundColor Green
Write-Host "Fallidos: $testsFailed" -ForegroundColor Red

if ($testsFailed -eq 0) {
    Write-Host "`nTODOS LOS TESTS PASARON" -ForegroundColor Green
    exit 0
} else {
    Write-Host "`nALGUNOS TESTS FALLARON" -ForegroundColor Red
    exit 1
}
