# Quick Test Script - Odds Updates via RabbitMQ
# This script demonstrates the automatic odds update flow

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  Testing Automatic Odds Updates via RabbitMQ                  " -ForegroundColor Cyan
Write-Host "================================================================`n" -ForegroundColor Cyan

# Step 1: Generate initial fixtures
Write-Host "Step 1: Generating initial fixtures..." -ForegroundColor Yellow
docker exec lso-generator npm run generate

if ($LASTEXITCODE -ne 0) {
    Write-Host "Failed to generate fixtures" -ForegroundColor Red
    exit 1
}

Write-Host "`nFixtures generated and published to RabbitMQ" -ForegroundColor Green
Write-Host "Waiting 15 seconds for processing..." -ForegroundColor Yellow
Start-Sleep -Seconds 15

# Step 2: Check events in database
Write-Host "`nStep 2: Checking events in database..." -ForegroundColor Yellow
docker exec -it wlsb-mysql mysql -uroot -proot_password -e "USE wlsb_core; SELECT COUNT(*) as total FROM events;" 2>$null

# Step 3: Instructions
Write-Host "`nStep 3: Starting odds updater..." -ForegroundColor Yellow
Write-Host "   This will run and generate odds updates every 60s" -ForegroundColor Gray

Write-Host "`nTo start the odds updater, run in another terminal:" -ForegroundColor Yellow
Write-Host "   docker exec lso-generator npm run start-odds-updater" -ForegroundColor White

# Step 4: Monitor logs
Write-Host "`nStep 4: Monitor the flow (choose one):" -ForegroundColor Yellow
Write-Host "   1. Generator logs:       docker logs -f lso-generator" -ForegroundColor White
Write-Host "   2. Adapter-worker logs:  docker logs -f lso-adapter-worker" -ForegroundColor White
Write-Host "   3. Core worker logs:     docker logs -f lso-worker" -ForegroundColor White

Write-Host "`nStep 5: Check odds in database (after 1-2 minutes):" -ForegroundColor Yellow
Write-Host "   docker exec -it wlsb-mysql mysql -uroot -proot_password -e ""USE wlsb_core; SELECT event_id, home, draw, away, updated_at FROM odds ORDER BY updated_at DESC LIMIT 5;""" -ForegroundColor White

Write-Host "`nIntegration ready! The flow is:" -ForegroundColor Green
Write-Host "   Generator -> RabbitMQ (odds_update) -> Adapter-Worker -> RabbitMQ (lso.odds.update) -> Core -> MySQL" -ForegroundColor Cyan

Write-Host "`nFor detailed guide, see: ODDS-UPDATES-GUIDE.md" -ForegroundColor Yellow
Write-Host ""
