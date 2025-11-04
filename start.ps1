# WLSB - Start Script
# Builds and starts all services

Write-Host "🚀 Starting WLSB Services..." -ForegroundColor Cyan
Write-Host ""

# Build and start all services
Write-Host "📦 Building and starting services..." -ForegroundColor Yellow
docker-compose up -d --build

Write-Host ""
Write-Host "⏳ Waiting for services to be healthy..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

# Check status
Write-Host ""
Write-Host "📊 Service Status:" -ForegroundColor Cyan
docker-compose ps

Write-Host ""
Write-Host "🔍 Health Checks:" -ForegroundColor Cyan
Write-Host "   Nginx:    http://localhost/health"
Write-Host "   Web API:  http://localhost/api/health"
Write-Host "   Core:     http://localhost/core/health"

Write-Host ""
Write-Host "✅ Services started! To view logs:" -ForegroundColor Green
Write-Host "   docker-compose logs -f" -ForegroundColor Gray

Write-Host ""
Write-Host "🧪 To run integration tests:" -ForegroundColor Cyan
Write-Host "   node test-e2e.js" -ForegroundColor Gray
