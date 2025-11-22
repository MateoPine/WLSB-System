<#
.SYNOPSIS
    Script completo para setup y ejecución de k6 baseline test

.DESCRIPTION
    Este script automatiza todo el proceso:
    1. Verifica/instala k6
    2. Verifica que el sistema esté levantado
    3. Crea usuarios de prueba
    4. Ejecuta el test baseline
    5. Muestra resultados

.EXAMPLE
    .\run-full-baseline-test.ps1
#>

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  WLSB - K6 Baseline Test - Full Setup" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

$scriptDir = $PSScriptRoot

# Step 1: Verificar k6
Write-Host "Step 1: Checking k6 installation..." -ForegroundColor Yellow
$k6Installed = Get-Command k6 -ErrorAction SilentlyContinue

if (-not $k6Installed) {
    Write-Host "k6 is not installed. Installing..." -ForegroundColor Yellow
    Write-Host ""
    
    & "$scriptDir\install-k6.ps1"
    
    Write-Host ""
    Write-Host "⚠️  Please restart your PowerShell terminal and run this script again." -ForegroundColor Yellow
    Write-Host ""
    exit 0
} else {
    Write-Host "✅ k6 is installed" -ForegroundColor Green
    k6 version
}

Write-Host ""

# Step 2: Verificar sistema
Write-Host "Step 2: Checking if system is running..." -ForegroundColor Yellow
try {
    $healthResponse = Invoke-RestMethod -Uri "http://localhost:80/health" -Method Get -TimeoutSec 5
    Write-Host "✅ System is running: $healthResponse" -ForegroundColor Green
} catch {
    Write-Host "❌ System is not running!" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please start the system first:" -ForegroundColor Yellow
    Write-Host "  cd .." -ForegroundColor White
    Write-Host "  docker-compose up -d" -ForegroundColor White
    Write-Host ""
    exit 1
}

Write-Host ""

# Step 3: Crear usuarios de prueba
Write-Host "Step 3: Setting up test users..." -ForegroundColor Yellow
& "$scriptDir\setup-test-users.ps1"

Write-Host ""
Write-Host "Press any key to continue with the load test..." -ForegroundColor Cyan
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
Write-Host ""

# Step 4: Ejecutar test
Write-Host "Step 4: Running baseline load test..." -ForegroundColor Yellow
& "$scriptDir\run-baseline-test.ps1"

Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host "  🎉 Full baseline test completed!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green
Write-Host ""
