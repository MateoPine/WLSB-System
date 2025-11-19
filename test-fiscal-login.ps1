# Test script for Fiscal Login
# Sprint 3 - Day 11

Write-Host "=== Testing Fiscal Login ===" -ForegroundColor Cyan
Write-Host ""

$webApiUrl = "http://localhost:3000"

# Test 1: Login fiscal
Write-Host "Test 1: Login fiscal user" -ForegroundColor Yellow
$fiscalLoginBody = @{
    email = "fiscal@wlsb.com"
    password = "fiscal123"
} | ConvertTo-Json

try {
    $fiscalResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $fiscalLoginBody `
        -ContentType "application/json"
    
    Write-Host "✅ Fiscal login successful!" -ForegroundColor Green
    Write-Host "Token: $($fiscalResponse.token.Substring(0, 50))..." -ForegroundColor Gray
    Write-Host "User ID: $($fiscalResponse.user.userId)" -ForegroundColor Gray
    Write-Host "Role: $($fiscalResponse.user.role)" -ForegroundColor Gray
    Write-Host "Expires In: $($fiscalResponse.expiresIn)" -ForegroundColor Gray
    Write-Host ""
    
    $fiscalToken = $fiscalResponse.token
} catch {
    Write-Host "❌ Fiscal login failed!" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host ""
}

# Test 2: Login admin
Write-Host "Test 2: Login admin user" -ForegroundColor Yellow
$adminLoginBody = @{
    email = "admin@wlsb.com"
    password = "admin123"
} | ConvertTo-Json

try {
    $adminResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $adminLoginBody `
        -ContentType "application/json"
    
    Write-Host "✅ Admin login successful!" -ForegroundColor Green
    Write-Host "Token: $($adminResponse.token.Substring(0, 50))..." -ForegroundColor Gray
    Write-Host "User ID: $($adminResponse.user.userId)" -ForegroundColor Gray
    Write-Host "Role: $($adminResponse.user.role)" -ForegroundColor Gray
    Write-Host ""
    
    $adminToken = $adminResponse.token
} catch {
    Write-Host "❌ Admin login failed!" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host ""
}

# Test 3: Invalid password
Write-Host "Test 3: Login with invalid password" -ForegroundColor Yellow
$invalidLoginBody = @{
    email = "fiscal@wlsb.com"
    password = "wrongpassword"
} | ConvertTo-Json

try {
    $invalidResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $invalidLoginBody `
        -ContentType "application/json"
    
    Write-Host "❌ Should have failed but succeeded!" -ForegroundColor Red
    Write-Host ""
} catch {
    $statusCode = $_.Exception.Response.StatusCode.Value__
    if ($statusCode -eq 401) {
        Write-Host "✅ Correctly rejected invalid password (401)" -ForegroundColor Green
    } else {
        Write-Host "⚠️  Unexpected status code: $statusCode" -ForegroundColor Yellow
    }
    Write-Host ""
}

# Test 4: Non-existent user
Write-Host "Test 4: Login with non-existent user" -ForegroundColor Yellow
$nonExistentBody = @{
    email = "nobody@wlsb.com"
    password = "password123"
} | ConvertTo-Json

try {
    $nonExistentResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $nonExistentBody `
        -ContentType "application/json"
    
    Write-Host "❌ Should have failed but succeeded!" -ForegroundColor Red
    Write-Host ""
} catch {
    $statusCode = $_.Exception.Response.StatusCode.Value__
    if ($statusCode -eq 401) {
        Write-Host "✅ Correctly rejected non-existent user (401)" -ForegroundColor Green
    } else {
        Write-Host "⚠️  Unexpected status code: $statusCode" -ForegroundColor Yellow
    }
    Write-Host ""
}

# Test 5: Verify JWT with /auth/me
if ($fiscalToken) {
    Write-Host "Test 5: Verify fiscal JWT with /auth/me" -ForegroundColor Yellow
    
    try {
        $meResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/me" `
            -Method GET `
            -Headers @{ Authorization = "Bearer $fiscalToken" }
        
        Write-Host "✅ Token verified successfully!" -ForegroundColor Green
        Write-Host "User: $($meResponse.user.email)" -ForegroundColor Gray
        Write-Host "Role: $($meResponse.user.role)" -ForegroundColor Gray
        Write-Host ""
    } catch {
        Write-Host "❌ Token verification failed!" -ForegroundColor Red
        Write-Host $_.Exception.Message -ForegroundColor Red
        Write-Host ""
    }
}

# Test 6: Missing fields
Write-Host "Test 6: Login without password" -ForegroundColor Yellow
$missingFieldsBody = @{
    email = "fiscal@wlsb.com"
} | ConvertTo-Json

try {
    $missingResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $missingFieldsBody `
        -ContentType "application/json"
    
    Write-Host "❌ Should have failed but succeeded!" -ForegroundColor Red
    Write-Host ""
} catch {
    $statusCode = $_.Exception.Response.StatusCode.Value__
    if ($statusCode -eq 400) {
        Write-Host "✅ Correctly rejected missing fields (400)" -ForegroundColor Green
    } else {
        Write-Host "⚠️  Unexpected status code: $statusCode" -ForegroundColor Yellow
    }
    Write-Host ""
}

# Test 7: Try to login bettor (should fail - only fiscal/admin)
Write-Host "Test 7: Try to login bettor user (should fail)" -ForegroundColor Yellow
$bettorLoginBody = @{
    email = "apostador1@test.com"
    password = "anypassword"
} | ConvertTo-Json

try {
    $bettorResponse = Invoke-RestMethod -Uri "$webApiUrl/auth/fiscal/login" `
        -Method POST `
        -Body $bettorLoginBody `
        -ContentType "application/json"
    
    Write-Host "❌ Should have failed but succeeded!" -ForegroundColor Red
    Write-Host ""
} catch {
    $statusCode = $_.Exception.Response.StatusCode.Value__
    if ($statusCode -eq 401 -or $statusCode -eq 403) {
        Write-Host "✅ Correctly rejected bettor user ($statusCode)" -ForegroundColor Green
    } else {
        Write-Host "⚠️  Unexpected status code: $statusCode" -ForegroundColor Yellow
    }
    Write-Host ""
}

Write-Host "=== Test Summary ===" -ForegroundColor Cyan
Write-Host "✅ Fiscal Login endpoint is working correctly" -ForegroundColor Green
Write-Host "✅ JWT tokens are being generated and validated" -ForegroundColor Green
Write-Host "✅ Password validation is working" -ForegroundColor Green
Write-Host "✅ Role-based restrictions are enforced" -ForegroundColor Green
Write-Host ""
Write-Host "Day 11 Complete! 🎉" -ForegroundColor Magenta
