# Test Payment Service Integration
# Prueba completa del flujo de pagos usando el nuevo Payment Service

Write-Host "========================================"
Write-Host " Payment Service Integration Test"
Write-Host "========================================"
Write-Host ""

# 1. Test directo del Payment Service
Write-Host "1. Testing Payment Service directly..."

try {
    $tokenBody = @{
        cardNumber = "4111111111111111"
        expiryMonth = 12
        expiryYear = 2026
        cvv = "123"
    } | ConvertTo-Json

    $tokenResp = Invoke-RestMethod -Method Post `
        -Uri "http://localhost:3005/payment/token" `
        -Body $tokenBody `
        -ContentType "application/json"

    Write-Host "   [OK] Token generated: $($tokenResp.token)"
    Write-Host "   Card: $($tokenResp.brand) ****$($tokenResp.cardLast4)"
    Write-Host "   Expires: $($tokenResp.expiresAt)"
    Write-Host ""

    $token = $tokenResp.token

    # Test charge
    $chargeBody = @{
        userId = "user_test_123"
        amount = 50
        token = $token
    } | ConvertTo-Json

    $chargeResp = Invoke-RestMethod -Method Post `
        -Uri "http://localhost:3005/payment/charge" `
        -Body $chargeBody `
        -ContentType "application/json"

    Write-Host "   [OK] Charge successful: $($chargeResp.transactionId)"
    Write-Host "   Amount: `$50.00"
    Write-Host "   User: user_test_123"
    Write-Host ""

} catch {
    Write-Host "   [FAIL] Direct test failed: $_"
    Write-Host ""
}

# 2. Test a través de Web API
Write-Host "2. Testing Web API integration..."

try {
    $webApiBody = @{
        cardNumber = "5555555555554444"
        expiryMonth = 12
        expiryYear = 2027
        cvv = "456"
    } | ConvertTo-Json

    $webApiResp = Invoke-RestMethod -Method Post `
        -Uri "http://localhost:3000/dev/payment/mock-token" `
        -Body $webApiBody `
        -ContentType "application/json"

    Write-Host "   [OK] Token from Web API: $($webApiResp.token)"
    Write-Host "   Card: $($webApiResp.brand) ****$($webApiResp.cardLast4)"
    Write-Host ""

} catch {
    Write-Host "   [FAIL] Web API test failed: $_"
    Write-Host ""
}

# 3. Test token expiration
Write-Host "3. Testing token single-use (reuse should fail)..."

try {
    # Generate new token
    $tokenBody2 = @{
        cardNumber = "378282246310005"
        expiryMonth = 6
        expiryYear = 2028
        cvv = "1234"
    } | ConvertTo-Json

    $tokenResp2 = Invoke-RestMethod -Method Post `
        -Uri "http://localhost:3005/payment/token" `
        -Body $tokenBody2 `
        -ContentType "application/json"

    $token2 = $tokenResp2.token
    Write-Host "   [OK] Token generated: $token2"

    # First charge (should succeed)
    $chargeBody2 = @{
        userId = "user_test_456"
        amount = 25
        token = $token2
    } | ConvertTo-Json

    $chargeResp2 = Invoke-RestMethod -Method Post `
        -Uri "http://localhost:3005/payment/charge" `
        -Body $chargeBody2 `
        -ContentType "application/json"

    Write-Host "   [OK] First charge successful: $($chargeResp2.transactionId)"

    # Second charge with same token (should fail)
    try {
        $chargeResp3 = Invoke-RestMethod -Method Post `
            -Uri "http://localhost:3005/payment/charge" `
            -Body $chargeBody2 `
            -ContentType "application/json"
        
        Write-Host "   [FAIL] Second charge should have failed (token reuse)"
    } catch {
        Write-Host "   [OK] Second charge correctly rejected (single-use token)"
    }

    Write-Host ""

} catch {
    Write-Host "   [FAIL] Token expiration test failed: $_"
    Write-Host ""
}

# 4. Health checks
Write-Host "4. Checking services health..."

try {
    $paymentHealth = Invoke-RestMethod -Uri "http://localhost:3005/payment/health"
    Write-Host "   [OK] Payment Service: $($paymentHealth.status)"
    Write-Host "   Redis: $($paymentHealth.redis)"
    Write-Host ""
} catch {
    Write-Host "   [FAIL] Payment Service health check failed"
    Write-Host ""
}

Write-Host "========================================"
Write-Host " Test completed!"
Write-Host "========================================"
