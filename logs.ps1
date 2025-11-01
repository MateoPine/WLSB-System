# WLSB - Logs Script
# Shows logs from all services or a specific one

param(
    [string]$Service = ""
)

if ($Service -eq "") {
    Write-Host "📋 Showing logs from all services..." -ForegroundColor Cyan
    Write-Host "   Press Ctrl+C to stop" -ForegroundColor Gray
    Write-Host ""
    docker-compose logs -f
} else {
    Write-Host "📋 Showing logs from $Service..." -ForegroundColor Cyan
    Write-Host "   Press Ctrl+C to stop" -ForegroundColor Gray
    Write-Host ""
    docker-compose logs -f $Service
}
