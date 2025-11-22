# Quick baseline test para core directamente
$ErrorActionPreference = "Stop"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  K6 Baseline Test - Core Direct" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# Verificar k6
if (-not (Get-Command k6 -ErrorAction SilentlyContinue)) {
    Write-Host "❌ k6 not installed!" -ForegroundColor Red
    exit 1
}

# Verificar Core
try {
    $healthResponse = Invoke-RestMethod -Uri "http://localhost:3011/health" -Method Get -TimeoutSec 5
    Write-Host "✅ Core is healthy" -ForegroundColor Green
} catch {
    Write-Host "❌ Core health check failed!" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "⏳ Running baseline test (3 minutes)..." -ForegroundColor Yellow
Write-Host ""

# Ejecutar k6 usando nombre corto de archivo
$scriptPath = Join-Path $PSScriptRoot "baseline-test-core-only.js"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$resultsPath = Join-Path $PSScriptRoot "results" "baseline-results-$timestamp.json"

$env:CORE_URL = "http://localhost:3011"

# Cambiar al directorio k6 y ejecutar
Push-Location $PSScriptRoot
try {
    k6 run --out "json=$resultsPath" "baseline-test-core-only.js"
    $exitCode = $LASTEXITCODE
} finally {
    Pop-Location
}

Write-Host ""
if ($exitCode -eq 0) {
    Write-Host "✅ Test completed successfully!" -ForegroundColor Green
} else {
    Write-Host "⚠️  Test completed with warnings" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Results saved to: $resultsPath" -ForegroundColor Cyan
Write-Host ""
