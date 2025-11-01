# WLSB - Stop Script
# Stops all services

Write-Host "🛑 Stopping WLSB Services..." -ForegroundColor Yellow

docker-compose down

Write-Host ""
Write-Host "✅ Services stopped!" -ForegroundColor Green
Write-Host ""
Write-Host "💡 To also remove volumes (reset data):" -ForegroundColor Cyan
Write-Host "   docker-compose down -v" -ForegroundColor Gray
