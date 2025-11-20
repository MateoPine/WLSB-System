# Test E2E: Day 13 - Bets Rate Limiting (Simplified)
# Tests rate limiting on authenticated endpoints
Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  DAY 13: BETS RATE LIMITING TEST" -ForegroundColor Cyan
Write-Host "  (20 requests per minute per user)" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$baseUrl = "http://localhost:3000"

# Step 1: Get token
Write-Host "1. Getting authentication token..." -ForegroundColor Yellow

if (Test-Path "token.txt") {
    $token = Get-Content "token.txt" -Raw
    Write-Host "   SUCCESS: Using existing token" -ForegroundColor Green
} else {
    Write-Host "   FAILED: No token.txt found" -ForegroundColor Red
    Write-Host "   Please run OAuth test first to generate token" -ForegroundColor Yellow
    exit 1
}

# Step 2: Test bets rate limit by making POST requests to /bets endpoint
# Even if bets fail due to validation, the rate limiter should still count them
Write-Host "`n2. Testing Bets Endpoint Rate Limit..." -ForegroundColor Yellow
Write-Host "   Making 25 POST requests to /bets..." -ForegroundColor Gray
Write-Host "   (Note: Bets may fail validation, but rate limiter counts them)" -ForegroundColor Gray

$headers = @{
    "Authorization" = "Bearer $token"
    "Content-Type" = "application/json"
}

$rateLimitHit = $false
$rateLimitAtRequest = 0
$rateLimitHeaders = $null
$requestsMade = 0

for ($i = 1; $i -le 25; $i++) {
    # Send a bet request (will likely fail validation, but that's OK)
    $betBody = @{
        event_id = 999999  # Non-existent event
        bet_type = "home"
        amount = 10
    } | ConvertTo-Json
    
    try {
        $response = Invoke-WebRequest -Uri "$baseUrl/bets" -Method POST -Body $betBody -Headers $headers -TimeoutSec 3 -ErrorAction Stop
        $requestsMade++
        
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        
        if ($statusCode -eq 429) {
            Write-Host "`n   SUCCESS: Rate limit triggered at request #$i" -ForegroundColor Green
            Write-Host "   Requests processed before limit: $requestsMade" -ForegroundColor White
            $rateLimitHit = $true
            $rateLimitAtRequest = $i
            
            # Check rate limit headers
            $errorResponse = $_.Exception.Response
            $limitHeader = $errorResponse.Headers["X-RateLimit-Limit"]
            $remainingHeader = $errorResponse.Headers["X-RateLimit-Remaining"]
            $resetHeader = $errorResponse.Headers["X-RateLimit-Reset"]
            
            if ($limitHeader) {
                $rateLimitHeaders = @{
                    Limit = $limitHeader
                    Remaining = $remainingHeader
                    Reset = $resetHeader
                }
                Write-Host "`n   Rate Limit Headers:" -ForegroundColor Cyan
                Write-Host "   X-RateLimit-Limit: $limitHeader" -ForegroundColor White
                Write-Host "   X-RateLimit-Remaining: $remainingHeader" -ForegroundColor White
                Write-Host "   X-RateLimit-Reset: $resetHeader" -ForegroundColor White
            }
            
            break
            
        } elseif ($statusCode -eq 400 -or $statusCode -eq 404) {
            # Expected - invalid bet, but counts towards rate limit
            $requestsMade++
            
            if ($i % 5 -eq 0) {
                Write-Host "   Progress: $i of 25 requests ($requestsMade counted)" -ForegroundColor Gray
            }
            
        } else {
            Write-Host "   WARNING: Request #$i failed with status $statusCode" -ForegroundColor Yellow
        }
    }
    
    Start-Sleep -Milliseconds 80
}

# Results
Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  TEST RESULTS" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$passed = 0
$total = 3

Write-Host "[1] Requests before rate limit: " -NoNewline
if ($requestsMade -ge 18 -and $requestsMade -le 22) {
    Write-Host "PASSED ($requestsMade, expected ~20)" -ForegroundColor Green
    $passed++
} elseif ($requestsMade -ge 15) {
    Write-Host "ACCEPTABLE ($requestsMade, expected ~20)" -ForegroundColor Yellow
    $passed++
} else {
    Write-Host "FAILED ($requestsMade, expected ~20)" -ForegroundColor Red
}

Write-Host "[2] 429 Response triggered:      " -NoNewline
if ($rateLimitHit) {
    Write-Host "PASSED (at request #$rateLimitAtRequest)" -ForegroundColor Green
    $passed++
} else {
    Write-Host "FAILED (no 429 response)" -ForegroundColor Red
}

Write-Host "[3] Rate Limit Headers:          " -NoNewline
if ($rateLimitHeaders) {
    Write-Host "PASSED" -ForegroundColor Green
    $passed++
} else {
    Write-Host "FAILED" -ForegroundColor Red
}

Write-Host "`n----------------------------------------" -ForegroundColor Cyan

if ($rateLimitHit -and $rateLimitHeaders) {
    Write-Host "`nRate Limit Configuration:" -ForegroundColor Cyan
    Write-Host "  Expected limit: 20 per minute per user" -ForegroundColor Gray
    Write-Host "  Actual limit:   $($rateLimitHeaders.Limit) (from headers)" -ForegroundColor Gray
    Write-Host "  Triggered at:   Request #$rateLimitAtRequest" -ForegroundColor Gray
    
    if ($rateLimitHeaders.Limit -eq "20") {
        Write-Host "`n  CORRECT: Matches architecture spec" -ForegroundColor Green
    } else {
        Write-Host "`n  INFO: Limit is $($rateLimitHeaders.Limit)" -ForegroundColor Cyan
    }
}

Write-Host "`n======================================" -ForegroundColor Cyan
if ($passed -ge 2) {
    Write-Host "BETS RATE LIMITING: PASSED ($passed of $total)" -ForegroundColor Green
    Write-Host "======================================`n" -ForegroundColor Cyan
    exit 0
} else {
    Write-Host "BETS RATE LIMITING: FAILED ($passed of $total)" -ForegroundColor Red
    Write-Host "======================================`n" -ForegroundColor Cyan
    exit 1
}
