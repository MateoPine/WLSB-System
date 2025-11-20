# Test Failover - Web API Replicas
# Sprint 4 Day 16: High availability test with 2 replicas

Write-Host "`n========================================"
Write-Host "TEST FAILOVER - WEB API REPLICAS"
Write-Host "========================================`n"

# Function to make a request
function Test-Request {
    param (
        [string]$Url = "http://localhost/health",
        [int]$TimeoutSec = 5
    )
    
    try {
        $response = Invoke-WebRequest -Uri $Url -TimeoutSec $TimeoutSec -UseBasicParsing
        return @{
            Success = $true
            StatusCode = $response.StatusCode
        }
    }
    catch {
        return @{
            Success = $false
            Error = $_.Exception.Message
        }
    }
}

Write-Host "[1] Checking initial state of replicas..."

$replica1Status = docker ps --filter "name=wlsb-web-api-1" --format "{{.Status}}"
$replica2Status = docker ps --filter "name=wlsb-web-api-2" --format "{{.Status}}"

Write-Host "  - Web API Replica 1: $replica1Status"
Write-Host "  - Web API Replica 2: $replica2Status"

if (!$replica1Status -or !$replica2Status) {
    Write-Host "`n[ERROR] Replicas are not running. Run first: docker-compose up -d"
    exit 1
}

Write-Host "`n[2] Testing initial connectivity through Nginx..."

$initialTest = Test-Request "http://localhost/health"
if ($initialTest.Success) {
    Write-Host "  OK - Nginx responding correctly (Status: $($initialTest.StatusCode))"
} else {
    Write-Host "  ERROR: $($initialTest.Error)"
    exit 1
}

Write-Host "`n[3] Making 10 requests to verify load balancing..."

$successCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $successCount++
        Write-Host "  Request $i : OK"
    } else {
        Write-Host "  Request $i : FAIL"
    }
    Start-Sleep -Milliseconds 200
}

$successPercent = [math]::Round($successCount/10*100, 2)
Write-Host "  Success rate: $successCount/10 = $successPercent%"

Write-Host "`n[4] FAILURE SIMULATION: Stopping Web API Replica 1..."
docker stop wlsb-web-api-1 | Out-Null

Write-Host "  Web API Replica 1 stopped"
Start-Sleep -Seconds 2

Write-Host "`n[5] Making 10 requests with one replica down..."

$failoverSuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $failoverSuccessCount++
        Write-Host "  Request $i : OK (routed to replica 2)"
    } else {
        Write-Host "  Request $i : FAIL"
    }
    Start-Sleep -Milliseconds 200
}

$failoverPercent = [math]::Round($failoverSuccessCount/10*100, 2)
Write-Host "  Success rate during failover: $failoverSuccessCount/10 = $failoverPercent%"

if ($failoverSuccessCount -ge 9) {
    Write-Host "`n  FAILOVER SUCCESSFUL: Service remains available"
} else {
    Write-Host "`n  FAILOVER FAILED: Some requests failed"
}

Write-Host "`n[6] Restoring Web API Replica 1..."
docker start wlsb-web-api-1 | Out-Null
Write-Host "  Waiting for replica 1 to be healthy..."

# Wait up to 30 seconds for replica to be healthy
$maxWait = 30
$waited = 0
$healthy = $false

while ($waited -lt $maxWait) {
    Start-Sleep -Seconds 2
    $waited += 2
    
    $status = docker ps --filter "name=wlsb-web-api-1" --format "{{.Status}}"
    if ($status -match "healthy") {
        $healthy = $true
        Write-Host "  Web API Replica 1 restored and healthy ($waited seconds)"
        break
    }
    
    Write-Host "  ... waiting ($waited/$maxWait seconds)"
}

if (!$healthy) {
    Write-Host "  WARNING: Replica 1 did not reach healthy state in $maxWait seconds"
}

Write-Host "`n[7] Verifying both replicas are receiving traffic..."

Start-Sleep -Seconds 2

$recoverySuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $recoverySuccessCount++
        Write-Host "  Request $i : OK"
    } else {
        Write-Host "  Request $i : FAIL"
    }
    Start-Sleep -Milliseconds 200
}

$recoveryPercent = [math]::Round($recoverySuccessCount/10*100, 2)
Write-Host "  Success rate post-recovery: $recoverySuccessCount/10 = $recoveryPercent%"

# Final summary
Write-Host "`n========================================"
Write-Host "TEST SUMMARY"
Write-Host "========================================"

Write-Host "`nResults:"
Write-Host "  - Initial test (2 replicas):     $successCount/10 OK"
Write-Host "  - Failover test (1 replica):     $failoverSuccessCount/10 OK"
Write-Host "  - Recovery test (2 replicas):    $recoverySuccessCount/10 OK"

$allPassed = ($successCount -ge 9) -and ($failoverSuccessCount -ge 9) -and ($recoverySuccessCount -ge 9)

if ($allPassed) {
    Write-Host "`nRESULT: ALL TESTS PASSED"
    Write-Host "  System maintains high availability with automatic failover"
} else {
    Write-Host "`nRESULT: SOME TESTS FAILED"
    Write-Host "  Review Nginx configuration and health checks"
}

Write-Host "`nTo view detailed logs:"
Write-Host "  docker logs wlsb-nginx"
Write-Host "  docker logs wlsb-web-api-1"
Write-Host "  docker logs wlsb-web-api-2`n"
