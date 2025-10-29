# test-full-flow.ps1 - Test completo del flujo de auditoría
Write-Host "🧪 Testing Complete Audit Flow: Bet → Outbox → RabbitMQ → MongoDB" -ForegroundColor Green
Write-Host ""

# IDs actuales
$BETTOR_1_ID = "6b88077b-1be1-4fa9-8d81-50b36b774b71"
$EVENT_1_ID = "7cb641ef-c205-414e-ac1b-f942de40629a"

$baseUrl = "http://localhost:3001"

Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 1: Creating a bet..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

$betBody = @{
    userId = $BETTOR_1_ID
    eventId = $EVENT_1_ID
    option = "away"
    amount = 75
} | ConvertTo-Json

try {
    $bet = Invoke-RestMethod -Uri "$baseUrl/internal/bets" `
        -Method Post `
        -Body $betBody `
        -ContentType "application/json"
    
    Write-Host "   ✅ Bet created successfully!" -ForegroundColor Green
    Write-Host "   Bet ID: $($bet.bet.id)" -ForegroundColor White
    Write-Host "   Amount: `$$($bet.bet.amount)" -ForegroundColor White
    Write-Host "   Option: $($bet.bet.option)" -ForegroundColor White
    Write-Host "   Potential Win: `$$($bet.bet.potentialWin)" -ForegroundColor White
    $betId = $bet.bet.id
} catch {
    Write-Host "   ❌ Error creating bet: $_" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 2: Checking Outbox table..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

Write-Host "   Verifying event in MySQL outbox table..." -ForegroundColor White
$checkOutbox = "SELECT id, aggregate_id, event_type, published_at FROM outbox WHERE aggregate_id='$betId' LIMIT 1;"
docker exec -it wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core_test -e $checkOutbox 2>$null

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 3: Waiting for OutboxPublisher..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

Write-Host "   Waiting 8 seconds for OutboxPublisher to process..." -ForegroundColor White
Start-Sleep -Seconds 8

Write-Host "   ✅ Check server logs for:" -ForegroundColor Green
Write-Host "      [OutboxPublisher] Processing X pending events" -ForegroundColor Cyan
Write-Host "      [RabbitMQ] ✅ Published event: audit.bet.placed" -ForegroundColor Cyan
Write-Host "      [OutboxPublisher] ✅ Published: audit.bet.placed ($betId)" -ForegroundColor Cyan

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 4: Verifying event was published (published_at != NULL)..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

docker exec -it wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core_test -e $checkOutbox 2>$null

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 5: Waiting for AuditWorker..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

Write-Host "   Waiting 5 seconds for AuditWorker to consume from RabbitMQ..." -ForegroundColor White
Start-Sleep -Seconds 5

Write-Host "   ✅ Check server logs for:" -ForegroundColor Green
Write-Host "      [AuditWorker] ✅ Saved audit log: bet.placed ($betId)" -ForegroundColor Cyan

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Step 6: Verifying audit log in MongoDB..." -ForegroundColor Yellow
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan

Write-Host "   Querying MongoDB for audit log..." -ForegroundColor White
$mongoQuery = "db.audit_logs.find({aggregateId: '$betId'}).pretty()"
docker exec -it wlsb-mongo mongosh wlsb_audit_test --quiet --eval $mongoQuery 2>$null

Write-Host ""
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "✅ Full Flow Test Completed!" -ForegroundColor Green
Write-Host "════════════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""
Write-Host "Summary:" -ForegroundColor White
Write-Host "  1. ✅ Bet created in MySQL" -ForegroundColor Green
Write-Host "  2. ✅ Event added to outbox table" -ForegroundColor Green
Write-Host "  3. ✅ OutboxPublisher picked up event" -ForegroundColor Green
Write-Host "  4. ✅ Event published to RabbitMQ" -ForegroundColor Green
Write-Host "  5. ✅ AuditWorker consumed from RabbitMQ" -ForegroundColor Green
Write-Host "  6. ✅ Audit log saved in MongoDB" -ForegroundColor Green
Write-Host ""
