# OAuth2 Google Integration Tests
$BASE_URL = "http://localhost:3000"
$CORE_URL = "http://localhost:3001"

Write-Host "`n================================================================" -ForegroundColor Cyan
Write-Host "OAUTH2 GOOGLE INTEGRATION TESTS" -ForegroundColor Cyan
Write-Host "================================================================`n" -ForegroundColor Cyan

$testsPassed = 0
$testsFailed = 0

# Test 1: OAuth initiation endpoint
Write-Host "Test 1: GET /auth/google/login" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$BASE_URL/auth/google/login" -Method GET -MaximumRedirection 0 -ErrorAction SilentlyContinue
    if ($response.StatusCode -eq 302) {
        Write-Host "PASS: Redirects to Google" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Expected 302" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    if ($statusCode -eq 302) {
        Write-Host "PASS: Returns 302" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Status $statusCode" -ForegroundColor Red
        $testsFailed++
    }
}
Start-Sleep -Milliseconds 500

# Test 2: OAuth callback endpoint
Write-Host "`nTest 2: GET /auth/external/callback" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$BASE_URL/auth/external/callback" -Method GET -ErrorAction Stop
    Write-Host "FAIL: Should error without auth code" -ForegroundColor Red
    $testsFailed++
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    if ($statusCode -in @(400, 401, 500, 302)) {
        Write-Host "PASS: Endpoint exists (status $statusCode)" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Unexpected status $statusCode" -ForegroundColor Red
        $testsFailed++
    }
}
Start-Sleep -Milliseconds 500

# Test 3: OAuth environment variables
Write-Host "`nTest 3: OAuth Environment Configuration" -ForegroundColor Yellow
try {
    $envCheck = docker exec wlsb-web-api printenv GOOGLE_CLIENT_ID 2>&1
    if ($LASTEXITCODE -eq 0 -and $envCheck -and $envCheck.Length -gt 0) {
        Write-Host "PASS: GOOGLE_CLIENT_ID configured" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: GOOGLE_CLIENT_ID not configured" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "FAIL: Error checking environment" -ForegroundColor Red
    $testsFailed++
}
Start-Sleep -Milliseconds 500

# Test 4: Passport initialization
Write-Host "`nTest 4: Passport Initialization Check" -ForegroundColor Yellow
try {
    $logs = docker logs wlsb-web-api --tail 50 2>&1
    $hasOAuthError = $logs | Select-String -Pattern "OAuth configuration error" -Quiet
    $hasPassportError = $logs | Select-String -Pattern "passport.*error" -CaseSensitive:$false -Quiet
    if ($hasOAuthError -or $hasPassportError) {
        Write-Host "FAIL: OAuth/Passport errors in logs" -ForegroundColor Red
        $testsFailed++
    } else {
        Write-Host "PASS: No OAuth/Passport errors" -ForegroundColor Green
        $testsPassed++
    }
} catch {
    Write-Host "FAIL: Error checking logs" -ForegroundColor Red
    $testsFailed++
}
Start-Sleep -Milliseconds 500

# Test 5: Invalid OAuth callback
Write-Host "`nTest 5: Invalid OAuth callback" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$BASE_URL/auth/external/callback?code=invalid&state=invalid" -Method GET -ErrorAction Stop
    Write-Host "FAIL: Should reject invalid callback" -ForegroundColor Red
    $testsFailed++
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    if ($statusCode -in @(400, 401, 500)) {
        Write-Host "PASS: Invalid callback rejected (status $statusCode)" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Unexpected status $statusCode" -ForegroundColor Red
        $testsFailed++
    }
}
Start-Sleep -Milliseconds 500

# Test 6: Fiscal login backward compatibility
Write-Host "`nTest 6: Fiscal login (backward compatibility)" -ForegroundColor Yellow
try {
    $body = @{
        email = "fiscal@wlsb.com"
        password = "fiscal123"
    } | ConvertTo-Json
    $response = Invoke-RestMethod -Uri "$BASE_URL/auth/fiscal/login" -Method POST -Body $body -ContentType "application/json"
    if ($response.token -and $response.user) {
        Write-Host "PASS: Fiscal login working" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Fiscal login broken" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "FAIL: Fiscal login error - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}
Start-Sleep -Milliseconds 500

# Test 7: Core users endpoint
Write-Host "`nTest 7: Core API /internal/users endpoint" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$CORE_URL/internal/users" -Method POST -ErrorAction Stop
    Write-Host "FAIL: Should require JWS authentication" -ForegroundColor Red
    $testsFailed++
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    if ($statusCode -in @(401, 403, 400)) {
        Write-Host "PASS: Endpoint exists and requires auth (status $statusCode)" -ForegroundColor Green
        $testsPassed++
    } else {
        Write-Host "FAIL: Unexpected status $statusCode" -ForegroundColor Red
        $testsFailed++
    }
}

# Summary
Write-Host "`n================================================================" -ForegroundColor Cyan
Write-Host "TEST SUMMARY" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "Tests Passed: $testsPassed" -ForegroundColor Green
Write-Host "Tests Failed: $testsFailed" -ForegroundColor Red
Write-Host "Total Tests: $($testsPassed + $testsFailed)" -ForegroundColor White

if ($testsFailed -eq 0) {
    Write-Host "`nALL TESTS PASSED!" -ForegroundColor Green
    Write-Host "`nNOTE: Real OAuth2 flow requires:" -ForegroundColor Yellow
    Write-Host "1. Open: http://localhost:3000/auth/google/login" -ForegroundColor Cyan
    Write-Host "2. Sign in with Google" -ForegroundColor Cyan
    Write-Host "3. Verify JWT in callback response" -ForegroundColor Cyan
    exit 0
} else {
    Write-Host "`nSOME TESTS FAILED" -ForegroundColor Red
    exit 1
}
