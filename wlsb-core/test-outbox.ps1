# test-outbox.ps1
Write-Host "🧪 Testing Outbox Publisher" -ForegroundColor Green
Write-Host ""

# IDs actuales de la base de datos
$BETTOR_1_ID = "6b88077b-1be1-4fa9-8d81-50b36b774b71"  # apostador1@test.com
$EVENT_1_ID = "7cb641ef-c205-414e-ac1b-f942de40629a"  # Nacional vs Peñarol (live)

$baseUrl = "http://localhost:3001"

# 1. Hacer una apuesta (esto crea un evento en outbox)
Write-Host "1. Placing bet..." -ForegroundColor Yellow
$betBody = @{
    userId = $BETTOR_1_ID
    eventId = $EVENT_1_ID
    option = "home"
    amount = 50
} | ConvertTo-Json

try {
    $bet = Invoke-RestMethod -Uri "$baseUrl/internal/bets" `
        -Method Post `
        -Body $betBody `
        -ContentType "application/json"
    
    Write-Host "   ✅ Bet placed: $($bet.bet.id)" -ForegroundColor Green
    Write-Host "   Amount: `$$($bet.bet.amount)" -ForegroundColor Cyan
    Write-Host "   Potential Win: `$$($bet.bet.potentialWin)" -ForegroundColor Cyan
} catch {
    Write-Host "   ❌ Error: $_" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "2. Waiting 10 seconds for Outbox Worker to process..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

Write-Host "   ✅ Check the server logs for:" -ForegroundColor Green
Write-Host "      [OutboxPublisher] Processing X pending events" -ForegroundColor Cyan
Write-Host "      [RabbitMQ] ✅ Published event: audit.bet.placed" -ForegroundColor Cyan
Write-Host ""
