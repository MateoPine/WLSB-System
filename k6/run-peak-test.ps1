<#
.SYNOPSIS
    Ejecuta el peak load test (1000 usuarios) con k6

.DESCRIPTION
    Script para ejecutar el test de pico de k6 y capturar resultados.
    - Verifica que k6 esté instalado
    - Verifica que el sistema esté levantado
    - Ejecuta el test peak (1000 usuarios × 5 min)
    - Guarda resultados en formato JSON
    - Analiza degradación vs baseline

.EXAMPLE
    .\run-peak-test.ps1

.EXAMPLE
    .\run-peak-test.ps1 -BaseUrl "http://localhost:80" -CaptureScreenshots
#>

param(
    [string]$BaseUrl = "http://localhost:80",
    [switch]$SkipHealthCheck = $false,
    [switch]$CaptureScreenshots = $false
)

$ErrorActionPreference = "Stop"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  K6 Peak Load Test Runner (10x Baseline)" -ForegroundColor Cyan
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
        Write-Host "✅ System is healthy" -ForegroundColor Green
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

# 4. Advertencia sobre el test
Write-Host "⚠️  WARNING: Peak Load Test" -ForegroundColor Yellow
Write-Host "============================================" -ForegroundColor Yellow
Write-Host "This test will:" -ForegroundColor White
Write-Host "  • Simulate 1000 concurrent users (10x baseline)" -ForegroundColor White
Write-Host "  • Run for approximately 12 minutes total" -ForegroundColor White
Write-Host "  • Generate significant system load" -ForegroundColor White
Write-Host "  • Test endpoints: login, events, wallet, bets" -ForegroundColor White
Write-Host ""
Write-Host "Make sure your system has sufficient resources!" -ForegroundColor Yellow
Write-Host "============================================" -ForegroundColor Yellow
Write-Host ""

$confirm = Read-Host "Continue with peak test? (y/N)"
if ($confirm -ne "y" -and $confirm -ne "Y") {
    Write-Host "Test cancelled by user." -ForegroundColor Yellow
    exit 0
}

Write-Host ""

# 5. Ejecutar el test
Write-Host "Step 3: Running peak load test..." -ForegroundColor Yellow
Write-Host "Target: $BaseUrl" -ForegroundColor Cyan
Write-Host "Duration: ~12 minutes (4min ramp-up + 5min peak + 3min ramp-down)" -ForegroundColor Cyan
Write-Host "Peak Load: 1000 concurrent users" -ForegroundColor Cyan
Write-Host ""
Write-Host "⏳ Test is running... This will take approximately 12 minutes" -ForegroundColor Yellow
Write-Host ""
Write-Host "💡 Tip: Monitor system resources in another terminal:" -ForegroundColor Cyan
Write-Host "   docker stats" -ForegroundColor Gray
Write-Host ""

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$jsonResultsPath = Join-Path $resultsDir "peak-results-$timestamp.json"

try {
    # Ejecutar k6 con output JSON
    $env:BASE_URL = $BaseUrl
    k6 run --out json="$jsonResultsPath" (Join-Path $PSScriptRoot "peak-test.js")
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "============================================" -ForegroundColor Green
        Write-Host "  ✅ Peak Test Completed Successfully!" -ForegroundColor Green
        Write-Host "============================================" -ForegroundColor Green
    } else {
        Write-Host ""
        Write-Host "============================================" -ForegroundColor Yellow
        Write-Host "  ⚠️  Peak Test Completed with Warnings" -ForegroundColor Yellow
        Write-Host "============================================" -ForegroundColor Yellow
        Write-Host "Some thresholds may have been exceeded." -ForegroundColor Yellow
        Write-Host "This is expected under 10x load." -ForegroundColor Yellow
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
if (Test-Path (Join-Path $resultsDir "peak-summary.json")) {
    Write-Host "  - Summary: $(Join-Path $resultsDir 'peak-summary.json')" -ForegroundColor White
}

Write-Host ""

# 6. Mostrar resumen rápido
$summaryFile = Join-Path $resultsDir "peak-summary.json"
if (Test-Path $summaryFile) {
    Write-Host "Quick Summary:" -ForegroundColor Cyan
    Write-Host "============================================" -ForegroundColor Cyan
    try {
        $summary = Get-Content $summaryFile -Raw | ConvertFrom-Json
        
        Write-Host "Test Info:" -ForegroundColor Yellow
        Write-Host "  Type: $($summary.test_info.test_type)" -ForegroundColor White
        Write-Host "  Load Multiplier: $($summary.test_info.load_multiplier)" -ForegroundColor White
        Write-Host "  Max VUs: $($summary.test_info.vus_max)" -ForegroundColor White
        Write-Host ""
        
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
        
        Write-Host "Custom Metrics:" -ForegroundColor Yellow
        Write-Host "  Successful Requests: $($summary.custom_metrics.successful_requests)" -ForegroundColor White
        Write-Host "  Failed Requests: $($summary.custom_metrics.failed_requests)" -ForegroundColor White
        Write-Host "  Successful Bets: $($summary.custom_metrics.successful_bets)" -ForegroundColor White
        Write-Host "  Failed Bets: $($summary.custom_metrics.failed_bets)" -ForegroundColor White
        Write-Host "  Error Rate: $($summary.custom_metrics.error_rate)" -ForegroundColor White
        Write-Host ""
        
        Write-Host "Checks:" -ForegroundColor Yellow
        Write-Host "  Passed: $($summary.checks.passed)" -ForegroundColor White
        Write-Host "  Failed: $($summary.checks.failed)" -ForegroundColor White
        Write-Host "  Rate: $($summary.checks.rate)" -ForegroundColor White
        Write-Host ""
        
        Write-Host "Degradation Analysis:" -ForegroundColor Yellow
        Write-Host "  Baseline p95: $($summary.degradation_analysis.baseline_p95)" -ForegroundColor White
        Write-Host "  Current p95: $($summary.degradation_analysis.current_p95)" -ForegroundColor White
        Write-Host "  Degradation Factor: $($summary.degradation_analysis.degradation_factor)" -ForegroundColor White
        Write-Host "  Target: $($summary.degradation_analysis.target)" -ForegroundColor White
        Write-Host "  Status: $($summary.degradation_analysis.status)" -ForegroundColor White
        
    } catch {
        Write-Host "Could not parse summary file" -ForegroundColor Yellow
    }
    Write-Host "============================================" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "📈 Analysis Tips:" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor White
Write-Host "1. Compare with baseline results:" -ForegroundColor White
Write-Host "   - Baseline p95: 6.34ms" -ForegroundColor Gray
Write-Host "   - Target degradation: < 3x (< 19ms)" -ForegroundColor Gray
Write-Host ""
Write-Host "2. Check system metrics:" -ForegroundColor White
Write-Host "   docker stats" -ForegroundColor Gray
Write-Host ""
Write-Host "3. Review logs for errors:" -ForegroundColor White
Write-Host "   docker-compose logs --tail=100" -ForegroundColor Gray
Write-Host ""
Write-Host "4. Generate HTML report:" -ForegroundColor White
Write-Host "   npm install -g k6-reporter" -ForegroundColor Gray
Write-Host "   k6-reporter '$jsonResultsPath'" -ForegroundColor Gray
Write-Host ""

# 7. Captura de screenshots (opcional)
if ($CaptureScreenshots) {
    Write-Host "📸 Capturing screenshots..." -ForegroundColor Cyan
    Write-Host "Please manually capture:" -ForegroundColor Yellow
    Write-Host "  1. k6 output summary (scroll up)" -ForegroundColor White
    Write-Host "  2. docker stats output" -ForegroundColor White
    Write-Host "  3. Grafana dashboards (if available)" -ForegroundColor White
    Write-Host ""
    Read-Host "Press Enter when screenshots are captured"
}

Write-Host ""
Write-Host "✨ Peak test completed!" -ForegroundColor Green
Write-Host "📝 Next steps: Document results in RESULTADOS-DIA-17.md" -ForegroundColor Cyan
Write-Host ""
