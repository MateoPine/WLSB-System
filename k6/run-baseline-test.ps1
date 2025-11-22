<#
.SYNOPSIS
    Ejecuta el baseline load test con k6

.DESCRIPTION
    Script para ejecutar el test baseline de k6 y capturar resultados.
    - Verifica que k6 esté instalado
    - Verifica que el sistema esté levantado
    - Ejecuta el test
    - Guarda resultados en formato JSON

.EXAMPLE
    .\run-baseline-test.ps1
#>

param(
    [string]$BaseUrl = "http://localhost:80",
    [switch]$SkipHealthCheck = $false
)

$ErrorActionPreference = "Stop"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  K6 Baseline Load Test Runner" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verificar que k6 está instalado
Write-Host "Step 1: Checking k6 installation..." -ForegroundColor Yellow
$k6Installed = Get-Command k6 -ErrorAction SilentlyContinue

if (-not $k6Installed) {
    Write-Host "❌ k6 is not installed!" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please run first:" -ForegroundColor Yellow
    Write-Host "  .\install-k6.ps1" -ForegroundColor White
    Write-Host ""
    Write-Host "Or install manually from: https://k6.io/docs/get-started/installation/" -ForegroundColor Yellow
    exit 1
}

Write-Host "✅ k6 is installed" -ForegroundColor Green
k6 version
Write-Host ""

# 2. Verificar que el sistema está levantado
if (-not $SkipHealthCheck) {
    Write-Host "Step 2: Checking system health..." -ForegroundColor Yellow
    try {
        $healthResponse = Invoke-RestMethod -Uri "$BaseUrl/health" -Method Get -TimeoutSec 5
        Write-Host "✅ System is healthy: $healthResponse" -ForegroundColor Green
    } catch {
        Write-Host "❌ System health check failed!" -ForegroundColor Red
        Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host ""
        Write-Host "Please ensure the system is running:" -ForegroundColor Yellow
        Write-Host "  docker-compose up -d" -ForegroundColor White
        Write-Host ""
        Write-Host "Or skip health check with: -SkipHealthCheck" -ForegroundColor Yellow
        exit 1
    }
    Write-Host ""
}

# 3. Crear directorio de resultados
$resultsDir = Join-Path $PSScriptRoot "results"
if (-not (Test-Path $resultsDir)) {
    New-Item -ItemType Directory -Path $resultsDir | Out-Null
    Write-Host "Created results directory: $resultsDir" -ForegroundColor Green
}

# 4. Ejecutar el test
Write-Host "Step 3: Running baseline load test..." -ForegroundColor Yellow
Write-Host "Target: $BaseUrl" -ForegroundColor Cyan
Write-Host "Duration: ~3 minutes (30s ramp-up + 2min test + 30s ramp-down)" -ForegroundColor Cyan
Write-Host ""
Write-Host "⏳ Test is running..." -ForegroundColor Yellow
Write-Host ""

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$jsonResultsPath = Join-Path $resultsDir "baseline-results-$timestamp.json"
$summaryPath = Join-Path $resultsDir "baseline-summary-$timestamp.json"

try {
    # Ejecutar k6 con output JSON
    $env:BASE_URL = $BaseUrl
    k6 run --out json="$jsonResultsPath" (Join-Path $PSScriptRoot "baseline-test.js")
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "============================================" -ForegroundColor Green
        Write-Host "  ✅ Test Completed Successfully!" -ForegroundColor Green
        Write-Host "============================================" -ForegroundColor Green
    } else {
        Write-Host ""
        Write-Host "============================================" -ForegroundColor Yellow
        Write-Host "  ⚠️  Test Completed with Warnings" -ForegroundColor Yellow
        Write-Host "============================================" -ForegroundColor Yellow
    }
} catch {
    Write-Host ""
    Write-Host "============================================" -ForegroundColor Red
    Write-Host "  ❌ Test Failed!" -ForegroundColor Red
    Write-Host "============================================" -ForegroundColor Red
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "📊 Results saved to:" -ForegroundColor Cyan
Write-Host "  - JSON (detailed): $jsonResultsPath" -ForegroundColor White
if (Test-Path (Join-Path $resultsDir "baseline-summary.json")) {
    Write-Host "  - Summary: $(Join-Path $resultsDir 'baseline-summary.json')" -ForegroundColor White
}

Write-Host ""
Write-Host "📈 To analyze results:" -ForegroundColor Cyan
Write-Host "  1. View summary JSON:" -ForegroundColor White
Write-Host "     Get-Content '$summaryPath' | ConvertFrom-Json" -ForegroundColor Gray
Write-Host ""
Write-Host "  2. Generate HTML report (if k6-reporter installed):" -ForegroundColor White
Write-Host "     npm install -g k6-reporter" -ForegroundColor Gray
Write-Host "     k6-reporter '$jsonResultsPath'" -ForegroundColor Gray
Write-Host ""
Write-Host "  3. View detailed metrics in console (scroll up)" -ForegroundColor White
Write-Host ""

# 5. Mostrar resumen rápido si existe
$summaryFile = Join-Path $resultsDir "baseline-summary.json"
if (Test-Path $summaryFile) {
    Write-Host "Quick Summary:" -ForegroundColor Cyan
    Write-Host "============================================" -ForegroundColor Cyan
    try {
        $summary = Get-Content $summaryFile -Raw | ConvertFrom-Json
        Write-Host "HTTP Requests:" -ForegroundColor Yellow
        Write-Host "  Total: $($summary.http_requests.total)" -ForegroundColor White
        Write-Host "  Rate: $($summary.http_requests.rate)" -ForegroundColor White
        Write-Host "  Failed: $($summary.http_requests.failed)" -ForegroundColor White
        Write-Host ""
        Write-Host "Response Times:" -ForegroundColor Yellow
        Write-Host "  Average: $($summary.response_times.avg)" -ForegroundColor White
        Write-Host "  P95: $($summary.response_times.p95)" -ForegroundColor White
        Write-Host "  P99: $($summary.response_times.p99)" -ForegroundColor White
        Write-Host ""
        Write-Host "Checks:" -ForegroundColor Yellow
        Write-Host "  Passed: $($summary.checks.passed)" -ForegroundColor White
        Write-Host "  Failed: $($summary.checks.failed)" -ForegroundColor White
        Write-Host "  Rate: $($summary.checks.rate)" -ForegroundColor White
    } catch {
        Write-Host "Could not parse summary file" -ForegroundColor Yellow
    }
    Write-Host "============================================" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "✨ Baseline test completed!" -ForegroundColor Green
Write-Host ""
