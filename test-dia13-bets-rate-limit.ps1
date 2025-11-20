# Test E2E: Day 13 - Bets Rate Limiting (20 per min per user)
Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  DAY 13: BETS RATE LIMITING TEST" -ForegroundColor Cyan
Write-Host "  (20 bets per minute per user)" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$baseUrl = "http://localhost:3000"

# Step 1: Login with fiscal endpoint (validates against Core)
Write-Host "1. Logging in with test credentials..." -ForegroundColor Yellow

$loginBody = @{
    email = "test@example.com"
    password = "password123"
} | ConvertTo-Json

try {
    $loginResponse = Invoke-RestMethod -Uri "$baseUrl/auth/fiscal/login" -Method POST -Body $loginBody -ContentType "application/json"
    $token = $loginResponse.token
    Write-Host "   SUCCESS: Logged in successfully" -ForegroundColor Green
} catch {
    Write-Host "   FAILED: Cannot login with test credentials" -ForegroundColor Red
    Write-Host "   Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "`n   Attempting to use existing token from token.txt..." -ForegroundColor Yellow
    
    if (Test-Path "token.txt") {
        $token = Get-Content "token.txt" -Raw
        Write-Host "   SUCCESS: Using existing token" -ForegroundColor Green
    } else {
        Write-Host "   FAILED: No token.txt found" -ForegroundColor Red
        Write-Host "`n   Please ensure Core API is running and has test users" -ForegroundColor Yellow
        exit 1
    }
}

# Step 2: Load wallet with enough funds (skip if using existing token)
Write-Host "`n2. Checking wallet balance..." -ForegroundColor Yellow

try {
    # Extract email from token payload
    $tokenParts = $token.Split('.')
    if ($tokenParts.Length -ge 2) {
        $payload = $tokenParts[1]
        # Add padding if needed
        while ($payload.Length % 4 -ne 0) { $payload += "=" }
        $decodedBytes = [System.Convert]::FromBase64String($payload)
        $decodedJson = [System.Text.Encoding]::UTF8.GetString($decodedBytes)
        $tokenData = $decodedJson | ConvertFrom-Json
        $userEmail = $tokenData.email
        
        Write-Host "   User email: $userEmail" -ForegroundColor Gray
    } else {
        $userEmail = "test@example.com"
    }
    
    $headers = @{
        "Authorization" = "Bearer $token"
        "Content-Type" = "application/json"
    }
    
    # Check current balance
    $balanceResponse = Invoke-RestMethod -Uri "$baseUrl/wallet/balance/$userEmail" -Method GET -Headers $headers
    Write-Host "   Current balance: `$$($balanceResponse.balance)" -ForegroundColor Gray
    
    # Load wallet if balance is low
    if ($balanceResponse.balance -lt 300) {
        Write-Host "   Loading wallet with `$500..." -ForegroundColor Gray
        $walletBody = @{
            email = $userEmail
            amount = 500
        } | ConvertTo-Json
        
        $walletResponse = Invoke-RestMethod -Uri "$baseUrl/wallet/load" -Method POST -Body $walletBody -Headers $headers
        Write-Host "   SUCCESS: Wallet loaded" -ForegroundColor Green
    } else {
        Write-Host "   SUCCESS: Sufficient balance" -ForegroundColor Green
    }
} catch {
    Write-Host "   WARNING: Cannot verify/load wallet" -ForegroundColor Yellow
    Write-Host "   Continuing with test..." -ForegroundColor Gray
}

# Step 3: Get an active event
Write-Host "`n3. Getting active event..." -ForegroundColor Yellow
try {
    $events = Invoke-RestMethod -Uri "$baseUrl/events" -Method GET
    $activeEvent = $events | Where-Object { $_.status -eq 'active' } | Select-Object -First 1
    
    if (-not $activeEvent) {
        Write-Host "   FAILED: No active events found" -ForegroundColor Red
        exit 1
    }
    
    Write-Host "   SUCCESS: Using event ID: $($activeEvent.id)" -ForegroundColor Green
    Write-Host "   Event: $($activeEvent.home_team) vs $($activeEvent.away_team)" -ForegroundColor Gray
} catch {
    Write-Host "   FAILED: Cannot get events" -ForegroundColor Red
    exit 1
}

# Step 4: Test bets rate limit (20 per minute)
Write-Host "`n4. Testing Bets Rate Limit..." -ForegroundColor Yellow
Write-Host "   Sending 25 bet requests rapidly..." -ForegroundColor Gray

$betTypes = @('home', 'draw', 'away')
$successfulBets = 0
$rateLimitHit = $false
$rateLimitAtBet = 0
$rateLimitHeaders = $null

for ($i = 1; $i -le 25; $i++) {
    $betBody = @{
        event_id = $activeEvent.id
        bet_type = $betTypes[($i % 3)]
        amount = 10
    } | ConvertTo-Json
    
    try {
        $headers = @{
            "Authorization" = "Bearer $token"
            "Content-Type" = "application/json"
        }
        
        $betResponse = Invoke-WebRequest -Uri "$baseUrl/bets" -Method POST -Body $betBody -Headers $headers -TimeoutSec 3 -ErrorAction Stop
        $successfulBets++
        
        if ($i % 5 -eq 0) {
            Write-Host "   Progress: $i of 25 bets ($successfulBets successful)" -ForegroundColor Gray
        }
        
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        
        if ($statusCode -eq 429) {
            Write-Host "`n   SUCCESS: Rate limit triggered at bet #$i" -ForegroundColor Green
            Write-Host "   Successful bets before limit: $successfulBets" -ForegroundColor White
            $rateLimitHit = $true
            $rateLimitAtBet = $i
            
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
            
        } elseif ($statusCode -eq 400) {
            # Could be insufficient funds or invalid bet - check error message
            try {
                $stream = $_.Exception.Response.GetResponseStream()
                $reader = New-Object System.IO.StreamReader($stream)
                $errorBody = $reader.ReadToEnd() | ConvertFrom-Json
                
                if ($errorBody.error -match "insufficient funds") {
                    Write-Host "`n   INFO: Insufficient funds at bet #$i" -ForegroundColor Cyan
                    Write-Host "   This is expected after multiple bets" -ForegroundColor Gray
                    break
                } else {
                    Write-Host "   WARNING: Bet #$i rejected: $($errorBody.error)" -ForegroundColor Yellow
                }
            } catch {
                Write-Host "   WARNING: Bet #$i rejected (400)" -ForegroundColor Yellow
            }
            
        } else {
            Write-Host "   ERROR: Bet #$i failed with status $statusCode" -ForegroundColor Red
        }
    }
    
    # Small delay between requests
    Start-Sleep -Milliseconds 100
}

# Results
Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  TEST RESULTS" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$passed = 0
$total = 3

Write-Host "[1] Bets processed before limit: " -NoNewline
if ($successfulBets -ge 15 -and $successfulBets -le 21) {
    Write-Host "PASSED ($successfulBets bets, expected ~20)" -ForegroundColor Green
    $passed++
} else {
    Write-Host "WARNING ($successfulBets bets, expected ~20)" -ForegroundColor Yellow
}

Write-Host "[2] 429 Response triggered:      " -NoNewline
if ($rateLimitHit) {
    Write-Host "PASSED (at bet #$rateLimitAtBet)" -ForegroundColor Green
    $passed++
} else {
    if ($successfulBets -ge 20) {
        Write-Host "NOT REACHED (sent only $successfulBets bets)" -ForegroundColor Yellow
    } else {
        Write-Host "FAILED (no 429 response)" -ForegroundColor Red
    }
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
    Write-Host "`nExpected behavior:" -ForegroundColor Cyan
    Write-Host "  - Limit: 20 bets per minute per user" -ForegroundColor Gray
    Write-Host "  - Actual limit from headers: $($rateLimitHeaders.Limit)" -ForegroundColor Gray
    Write-Host "  - Rate limit triggered: YES at bet #$rateLimitAtBet" -ForegroundColor Gray
    
    if ($rateLimitHeaders.Limit -eq "20") {
        Write-Host "`n  CORRECT: Limit matches architecture (20)" -ForegroundColor Green
    } else {
        Write-Host "`n  WARNING: Limit is $($rateLimitHeaders.Limit), expected 20" -ForegroundColor Yellow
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
