# Test E2E: Day 13 - Rate Limiting
Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  DAY 13: RATE LIMITING TEST" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$baseUrl = "http://localhost:3000"
$results = @{
    generalRateLimit = $false
    response429 = $false
    headers = $false
}

# TEST 1: General Rate Limit (100 requests per minute by IP)
Write-Host "TEST 1: General Rate Limit (100 per min)..." -ForegroundColor Yellow
Write-Host "  Sending 105 requests..." -ForegroundColor Gray

$responses = @()
$successCount = 0
for ($i = 1; $i -le 105; $i++) {
    try {
        $response = Invoke-WebRequest -Uri "$baseUrl/events" -Method GET -TimeoutSec 2 -ErrorAction Stop
        $successCount++
        
        if ($i % 20 -eq 0) {
            Write-Host "  Progress: $i of 105 (success: $successCount)" -ForegroundColor Gray
        }
    } catch {
        if ($_.Exception.Response.StatusCode.value__ -eq 429) {
            Write-Host "  SUCCESS: Got 429 at request #$i (after $successCount successful)" -ForegroundColor Green
            $results.response429 = $true
            
            $errorResponse = $_.Exception.Response
            $limitHeader = $errorResponse.Headers["X-RateLimit-Limit"]
            $remainingHeader = $errorResponse.Headers["X-RateLimit-Remaining"]
            $resetHeader = $errorResponse.Headers["X-RateLimit-Reset"]
            
            if ($limitHeader -and $remainingHeader -and $resetHeader) {
                Write-Host "  SUCCESS: Rate limit headers present" -ForegroundColor Green
                Write-Host "    X-RateLimit-Limit: $limitHeader" -ForegroundColor White
                Write-Host "    X-RateLimit-Remaining: $remainingHeader" -ForegroundColor White
                Write-Host "    X-RateLimit-Reset: $resetHeader" -ForegroundColor White
                $results.headers = $true
            }
            break
        }
    }
    Start-Sleep -Milliseconds 50
}

if ($successCount -ge 90) {
    Write-Host "  SUCCESS: $successCount requests succeeded before limit" -ForegroundColor Green
    $results.generalRateLimit = $true
} else {
    Write-Host "  WARNING: Only $successCount succeeded (expected ~100)" -ForegroundColor Yellow
}

Write-Host "`n======================================" -ForegroundColor Cyan
Write-Host "  RESULTS" -ForegroundColor Cyan
Write-Host "======================================`n" -ForegroundColor Cyan

$passed = 0
$total = 3

Write-Host "[1] General Rate Limit: " -NoNewline
if ($results.generalRateLimit) { Write-Host "PASSED" -ForegroundColor Green; $passed++ } else { Write-Host "FAILED" -ForegroundColor Red }

Write-Host "[2] 429 Response:       " -NoNewline
if ($results.response429) { Write-Host "PASSED" -ForegroundColor Green; $passed++ } else { Write-Host "FAILED" -ForegroundColor Red }

Write-Host "[3] Rate Limit Headers: " -NoNewline
if ($results.headers) { Write-Host "PASSED" -ForegroundColor Green; $passed++ } else { Write-Host "FAILED" -ForegroundColor Red }

Write-Host "`nScore: $passed of $total" -ForegroundColor $(if ($passed -eq $total) { "Green" } else { "Yellow" })

if ($passed -ge 2) {
    Write-Host "`nDAY 13 RATE LIMITING: PASSED`n" -ForegroundColor Green
} else {
    Write-Host "`nDAY 13 RATE LIMITING: FAILED`n" -ForegroundColor Red
}
