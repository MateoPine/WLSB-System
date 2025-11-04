# WLSB - Pre-flight Check
# Verifies all prerequisites before starting services

Write-Host "🔍 WLSB Pre-flight Check" -ForegroundColor Cyan
Write-Host "=" * 70
Write-Host ""

$allGood = $true

# Check Docker
Write-Host "🐳 Checking Docker..." -ForegroundColor Yellow
try {
    $dockerVersion = docker --version
    Write-Host "   ✅ Docker installed: $dockerVersion" -ForegroundColor Green
} catch {
    Write-Host "   ❌ Docker not found!" -ForegroundColor Red
    Write-Host "      Install Docker Desktop from: https://www.docker.com/products/docker-desktop" -ForegroundColor Gray
    $allGood = $false
}

# Check Docker Compose
Write-Host ""
Write-Host "📦 Checking Docker Compose..." -ForegroundColor Yellow
try {
    $composeVersion = docker-compose --version
    Write-Host "   ✅ Docker Compose installed: $composeVersion" -ForegroundColor Green
} catch {
    Write-Host "   ❌ Docker Compose not found!" -ForegroundColor Red
    $allGood = $false
}

# Check Docker is running
Write-Host ""
Write-Host "🚀 Checking Docker daemon..." -ForegroundColor Yellow
try {
    docker ps | Out-Null
    Write-Host "   ✅ Docker daemon is running" -ForegroundColor Green
} catch {
    Write-Host "   ❌ Docker daemon is not running!" -ForegroundColor Red
    Write-Host "      Start Docker Desktop" -ForegroundColor Gray
    $allGood = $false
}

# Check .env file
Write-Host ""
Write-Host "⚙️ Checking environment configuration..." -ForegroundColor Yellow
if (Test-Path ".env") {
    Write-Host "   ✅ .env file exists" -ForegroundColor Green
    
    # Check for CHANGE_ME placeholders
    $envContent = Get-Content ".env" -Raw
    if ($envContent -match "CHANGE_ME") {
        Write-Host "   ⚠️ Warning: .env contains CHANGE_ME placeholders" -ForegroundColor Yellow
        Write-Host "      Update passwords in .env before deploying to production" -ForegroundColor Gray
    }
} else {
    Write-Host "   ⚠️ .env file not found" -ForegroundColor Yellow
    Write-Host "      Copy .env.example to .env and configure it" -ForegroundColor Gray
    Write-Host "      Command: Copy-Item .env.example .env" -ForegroundColor Gray
    $allGood = $false
}

# Check required directories
Write-Host ""
Write-Host "📁 Checking required directories..." -ForegroundColor Yellow
$requiredDirs = @("wlsb-core", "wlsb-web-api", "nginx")
foreach ($dir in $requiredDirs) {
    if (Test-Path $dir) {
        Write-Host "   ✅ $dir exists" -ForegroundColor Green
    } else {
        Write-Host "   ❌ $dir not found!" -ForegroundColor Red
        $allGood = $false
    }
}

# Check Node.js (for tests)
Write-Host ""
Write-Host "📦 Checking Node.js (for tests)..." -ForegroundColor Yellow
try {
    $nodeVersion = node --version
    Write-Host "   ✅ Node.js installed: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "   ⚠️ Node.js not found" -ForegroundColor Yellow
    Write-Host "      Node.js is needed to run integration tests" -ForegroundColor Gray
}

# Check available ports
Write-Host ""
Write-Host "🔌 Checking port availability..." -ForegroundColor Yellow
$portsToCheck = @{
    "80" = "Nginx"
    "3000" = "Web API"
    "3001" = "Core"
    "3306" = "MySQL"
    "27017" = "MongoDB"
    "5672" = "RabbitMQ"
    "6379" = "Redis"
}

foreach ($port in $portsToCheck.Keys) {
    $connection = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    if ($connection) {
        Write-Host "   ⚠️ Port $port ($($portsToCheck[$port])) is already in use" -ForegroundColor Yellow
        Write-Host "      Stop the service using this port or change the port in docker-compose.yml" -ForegroundColor Gray
    } else {
        Write-Host "   ✅ Port $port ($($portsToCheck[$port])) is available" -ForegroundColor Green
    }
}

# Check disk space
Write-Host ""
Write-Host "💾 Checking disk space..." -ForegroundColor Yellow
$drive = Get-PSDrive C
$freeSpaceGB = [math]::Round($drive.Free / 1GB, 2)
if ($freeSpaceGB -gt 5) {
    Write-Host "   ✅ Free disk space: $freeSpaceGB GB" -ForegroundColor Green
} else {
    Write-Host "   ⚠️ Low disk space: $freeSpaceGB GB" -ForegroundColor Yellow
    Write-Host "      Docker images and volumes require at least 5GB" -ForegroundColor Gray
}

# Summary
Write-Host ""
Write-Host "=" * 70
if ($allGood) {
    Write-Host "✅ All checks passed! Ready to start services" -ForegroundColor Green
    Write-Host ""
    Write-Host "Next steps:" -ForegroundColor Cyan
    Write-Host "   1. docker-compose up -d --build" -ForegroundColor Gray
    Write-Host "   2. Wait ~30 seconds for health checks" -ForegroundColor Gray
    Write-Host "   3. docker-compose ps  (verify all healthy)" -ForegroundColor Gray
    Write-Host "   4. node test-e2e.js   (run integration tests)" -ForegroundColor Gray
} else {
    Write-Host "❌ Some checks failed. Fix the issues above before starting" -ForegroundColor Red
}
Write-Host "=" * 70
Write-Host ""
