# OAuth2 Integration - Final Test
Write-Host "`n=============================================" -ForegroundColor Cyan
Write-Host "OAuth2 Google Integration - Day 12 Sprint 3" -ForegroundColor Cyan
Write-Host "=============================================`n" -ForegroundColor Cyan

$passed = 0
$failed = 0

# Test 1: Server Health
Write-Host "Test 1: Server Health Check" -ForegroundColor Yellow
try {
    $health = Invoke-RestMethod -Uri "http://localhost:3000/health" -Method GET -TimeoutSec 5
    if ($health.status -eq "healthy") {
        Write-Host "PASS: Server is healthy" -ForegroundColor Green
        $passed++
    } else {
        Write-Host "FAIL: Server unhealthy" -ForegroundColor Red
        $failed++
    }
} catch {
    Write-Host "FAIL: Health check failed" -ForegroundColor Red
    $failed++
}

# Test 2: OAuth Init
Write-Host "`nTest 2: OAuth Initiation Endpoint" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3000/auth/google/login" -Method GET -MaximumRedirection 0 -TimeoutSec 5 -ErrorAction SilentlyContinue
    if ($response.StatusCode -eq 302) {
        Write-Host "PASS: Redirects to Google" -ForegroundColor Green
        $passed++
    }
} catch {
    if ($_.Exception.Response.StatusCode.value__ -eq 302) {
        Write-Host "PASS: Endpoint returns 302" -ForegroundColor Green
        $passed++
    } else {
        Write-Host "FAIL: Unexpected response" -ForegroundColor Red
        $failed++
    }
}

# Test 3: OAuth Config
Write-Host "`nTest 3: OAuth Configuration" -ForegroundColor Yellow
try {
    $logs = docker logs wlsb-web-api-oauth 2>&1 | Select-String -Pattern "OAuth.*configured"
    if ($logs) {
        Write-Host "PASS: OAuth configured" -ForegroundColor Green
        $passed++
    } else {
        Write-Host "FAIL: OAuth config not found" -ForegroundColor Red
        $failed++
    }
} catch {
    Write-Host "FAIL: Could not check logs" -ForegroundColor Red
    $failed++
}

# Test 4: Passport
Write-Host "`nTest 4: Passport Google Strategy" -ForegroundColor Yellow
try {
    $logs = docker logs wlsb-web-api-oauth 2>&1 | Select-String -Pattern "Passport.*Strategy"
    if ($logs) {
        Write-Host "PASS: Passport configured" -ForegroundColor Green
        $passed++
    } else {
        Write-Host "FAIL: Passport not found" -ForegroundColor Red
        $failed++
    }
} catch {
    Write-Host "FAIL: Could not verify" -ForegroundColor Red
    $failed++
}

# Test 5: Redis
Write-Host "`nTest 5: Redis Connection" -ForegroundColor Yellow
try {
    $logs = docker logs wlsb-web-api-oauth 2>&1 | Select-String -Pattern "Redis connected"
    if ($logs) {
        Write-Host "PASS: Redis connected" -ForegroundColor Green
        $passed++
    } else {
        Write-Host "FAIL: Redis not connected" -ForegroundColor Red
        $failed++
    }
} catch {
    Write-Host "FAIL: Could not check" -ForegroundColor Red
    $failed++
}

# Summary
Write-Host "`n=============================================" -ForegroundColor Cyan
Write-Host "SUMMARY" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "Passed: $passed / Failed: $failed" -ForegroundColor $(if($failed -eq 0){"Green"}else{"Yellow"})

if ($failed -eq 0) {
    Write-Host "`nALL TESTS PASSED!" -ForegroundColor Green
    Write-Host "`nManual Test: http://localhost:3000/auth/google/login" -ForegroundColor Cyan
    exit 0
} else {
    Write-Host "`nSOME TESTS FAILED" -ForegroundColor Red
    exit 1
}
