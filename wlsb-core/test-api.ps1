# test-api.ps1 - Script para probar los endpoints

Write-Host "🧪 Testing WLSB Core API" -ForegroundColor Green
Write-Host ""

# IDs from seed
$BETTOR_1_ID = "9523b433-ce9f-4031-a8cd-9b2ffbbdb888"
$EVENT_1_ID = "d97674c5-4ab6-44fa-a81a-dc40c29088ea"

$baseUrl = "http://localhost:3001"

# Test 1: Health Check
Write-Host "1. Testing Health Check..." -ForegroundColor Yellow
$health = Invoke-RestMethod -Uri "$baseUrl/health"
Write-Host "   Status: $($health.status)" -ForegroundColor Green
Write-Host ""

# Test 2: Get Balance
Write-Host "2. Testing Get Balance..." -ForegroundColor Yellow
try {
    $balance = Invoke-RestMethod -Uri "$baseUrl/internal/wallet/apostador1@test.com"
    Write-Host "   Email: $($balance.email)" -ForegroundColor Green
    Write-Host "   Balance: `$$($balance.balance)" -ForegroundColor Green
} catch {
    Write-Host "   Error: $_" -ForegroundColor Red
}
Write-Host ""

# Test 3: Load Wallet
Write-Host "3. Testing Load Wallet..." -ForegroundColor Yellow
$loadBody = @{
    userId = $BETTOR_1_ID
    amount = 100
    token = "tok_mock_test123"
} | ConvertTo-Json

try {
    $load = Invoke-RestMethod -Uri "$baseUrl/internal/wallet/load" `
        -Method Post `
        -Body $loadBody `
        -ContentType "application/json"
    
    Write-Host "   Success: $($load.success)" -ForegroundColor Green
    Write-Host "   New Balance: `$$($load.newBalance)" -ForegroundColor Green
    Write-Host "   Transaction: $($load.transactionId)" -ForegroundColor Green
} catch {
    Write-Host "   Error: $_" -ForegroundColor Red
}
Write-Host ""

# Test 4: Place Bet
Write-Host "4. Testing Place Bet..." -ForegroundColor Yellow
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
    
    Write-Host "   Success: $($bet.success)" -ForegroundColor Green
    Write-Host "   Bet ID: $($bet.bet.id)" -ForegroundColor Green
    Write-Host "   Option: $($bet.bet.option)" -ForegroundColor Green
    Write-Host "   Amount: `$$($bet.bet.amount)" -ForegroundColor Green
    Write-Host "   Potential Win: `$$($bet.bet.potentialWin)" -ForegroundColor Green
} catch {
    Write-Host "   Error: $_" -ForegroundColor Red
}
Write-Host ""

# Test 5: Get Balance Again (should be decreased)
Write-Host "5. Testing Balance After Bet..." -ForegroundColor Yellow
try {
    $balanceAfter = Invoke-RestMethod -Uri "$baseUrl/internal/wallet/apostador1@test.com"
    Write-Host "   New Balance: `$$($balanceAfter.balance)" -ForegroundColor Green
} catch {
    Write-Host "   Error: $_" -ForegroundColor Red
}
Write-Host ""

Write-Host "✅ Tests completed!" -ForegroundColor Green
