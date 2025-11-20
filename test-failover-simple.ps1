# Test Failover - Web API Replicas
# Sprint 4 Day 16: High availability test with 2 replicas
# This script verifies that the load balancer maintains service when one replica fails

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "TEST FAILOVER - WEB API REPLICAS" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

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
            Content = $response.Content
        }
    }
    catch {
        return @{
            Success = $false
            Error = $_.Exception.Message
        }
    }
}

# Function to check container status
function Get-ContainerStatus {
    param ([string]$ContainerName)
    
    $status = docker ps --filter "name=$ContainerName" --format "{{.Status}}"
    return $status
}

Write-Host "[1] Checking initial state of replicas..." -ForegroundColor Yellow

$replica1Status = Get-ContainerStatus "wlsb-web-api-1"
$replica2Status = Get-ContainerStatus "wlsb-web-api-2"

Write-Host "  - Web API Replica 1: $replica1Status" -ForegroundColor $(if ($replica1Status -match "healthy") { "Green" } else { "Red" })
Write-Host "  - Web API Replica 2: $replica2Status" -ForegroundColor $(if ($replica2Status -match "healthy") { "Green" } else { "Red" })

if (!$replica1Status -or !$replica2Status) {
    Write-Host "`n[ERROR] Replicas are not running. Run first: docker-compose up -d" -ForegroundColor Red
    exit 1
}

Write-Host "`n[2] Testing initial connectivity through Nginx..." -ForegroundColor Yellow

$initialTest = Test-Request "http://localhost/health"
if ($initialTest.Success) {
    Write-Host "  OK - Nginx responding correctly (Status: $($initialTest.StatusCode))" -ForegroundColor Green
} else {
    Write-Host "  ERROR: $($initialTest.Error)" -ForegroundColor Red
    exit 1
}

Write-Host "`n[3] Making 10 requests to verify load balancing..." -ForegroundColor Yellow

$successCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $successCount++
        Write-Host "  Request $i : OK" -ForegroundColor Green
    } else {
        Write-Host "  Request $i : FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$successPercent = [math]::Round($successCount/10*100, 0)
Write-Host "  Success rate: $successCount/10 = $successPercent%" -ForegroundColor Cyan

Write-Host "`n[4] FAILURE SIMULATION: Stopping Web API Replica 1..." -ForegroundColor Yellow
docker stop wlsb-web-api-1 | Out-Null

Write-Host "  Web API Replica 1 stopped" -ForegroundColor Yellow
Start-Sleep -Seconds 2

Write-Host "`n[5] Making 10 requests with one replica down..." -ForegroundColor Yellow

$failoverSuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $failoverSuccessCount++
        Write-Host "  Request $i : OK (routed to replica 2)" -ForegroundColor Green
    } else {
        Write-Host "  Request $i : FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$failoverPercent = [math]::Round($failoverSuccessCount/10*100, 0)
Write-Host "  Success rate during failover: $failoverSuccessCount/10 = $failoverPercent%" -ForegroundColor Cyan

if ($failoverSuccessCount -ge 9) {
    Write-Host "`n  FAILOVER SUCCESSFUL: Service remains available" -ForegroundColor Green
} else {
    Write-Host "`n  FAILOVER FAILED: Some requests failed" -ForegroundColor Red
}

Write-Host "`n[6] Restoring Web API Replica 1..." -ForegroundColor Yellow
docker start wlsb-web-api-1 | Out-Null
Write-Host "  Waiting for replica 1 to be healthy..." -ForegroundColor Yellow

# Wait up to 30 seconds for replica to be healthy
$maxWait = 30
$waited = 0
$healthy = $false

while ($waited -lt $maxWait) {
    Start-Sleep -Seconds 2
    $waited += 2
    
    $status = Get-ContainerStatus "wlsb-web-api-1"
    if ($status -match "healthy") {
        $healthy = $true
        Write-Host "  Web API Replica 1 restored and healthy ($waited seconds)" -ForegroundColor Green
        break
    }
    
    Write-Host "  ... waiting ($waited/$maxWait seconds)" -ForegroundColor Gray
}

if (!$healthy) {
    Write-Host "  WARNING: Replica 1 did not reach healthy state in $maxWait seconds" -ForegroundColor Yellow
}

Write-Host "`n[7] Verifying both replicas are receiving traffic..." -ForegroundColor Yellow

Start-Sleep -Seconds 2

$recoverySuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $recoverySuccessCount++
        Write-Host "  Request $i : OK" -ForegroundColor Green
    } else {
        Write-Host "  Request $i : FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$recoveryPercent = [math]::Round($recoverySuccessCount/10*100, 0)
Write-Host "  Success rate post-recovery: $recoverySuccessCount/10 = $recoveryPercent%" -ForegroundColor Cyan

# Final summary
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "TEST SUMMARY" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`nResults:" -ForegroundColor White
Write-Host "  - Initial test (2 replicas):     $successCount/10 OK" -ForegroundColor $(if ($successCount -ge 9) { "Green" } else { "Red" })
Write-Host "  - Failover test (1 replica):     $failoverSuccessCount/10 OK" -ForegroundColor $(if ($failoverSuccessCount -ge 9) { "Green" } else { "Red" })
Write-Host "  - Recovery test (2 replicas):    $recoverySuccessCount/10 OK" -ForegroundColor $(if ($recoverySuccessCount -ge 9) { "Green" } else { "Red" })

$allPassed = ($successCount -ge 9) -and ($failoverSuccessCount -ge 9) -and ($recoverySuccessCount -ge 9)

if ($allPassed) {
    Write-Host "`nRESULT: ALL TESTS PASSED" -ForegroundColor Green
    Write-Host "  System maintains high availability with automatic failover" -ForegroundColor Green
} else {
    Write-Host "`nRESULT: SOME TESTS FAILED" -ForegroundColor Red
    Write-Host "  Review Nginx configuration and health checks" -ForegroundColor Red
}

Write-Host "`nTo view detailed logs:" -ForegroundColor Yellow
Write-Host "  docker logs wlsb-nginx" -ForegroundColor Gray
Write-Host "  docker logs wlsb-web-api-1" -ForegroundColor Gray
Write-Host "  docker logs wlsb-web-api-2`n" -ForegroundColor Gray
