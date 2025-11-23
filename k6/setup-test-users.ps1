<#
.SYNOPSIS
    Crea usuarios de prueba para k6 load testing

.DESCRIPTION
    Script para crear 5 usuarios de prueba en el sistema WLSB.
    Estos usuarios serán utilizados por los scripts de k6.

.EXAMPLE
    .\setup-test-users.ps1
#>

param(
    [string]$ApiUrl = "http://localhost:80/api"
)

$ErrorActionPreference = "Stop"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Setup Test Users for k6" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

$testUsers = @(
    @{ email = "user1@test.com"; password = "password123"; name = "Test User 1" }
    @{ email = "user2@test.com"; password = "password123"; name = "Test User 2" }
    @{ email = "user3@test.com"; password = "password123"; name = "Test User 3" }
    @{ email = "user4@test.com"; password = "password123"; name = "Test User 4" }
    @{ email = "user5@test.com"; password = "password123"; name = "Test User 5" }
)

$successCount = 0
$existingCount = 0
$failedCount = 0

foreach ($user in $testUsers) {
    Write-Host "Creating user: $($user.email)..." -ForegroundColor Yellow -NoNewline
    
    try {
        $body = @{
            email = $user.email
            password = $user.password
            name = $user.name
        } | ConvertTo-Json

        $response = Invoke-RestMethod -Uri "$ApiUrl/auth/register" `
            -Method Post `
            -Body $body `
            -ContentType "application/json" `
            -TimeoutSec 10

        Write-Host " ✅ Created" -ForegroundColor Green
        $successCount++
    }
    catch {
        if ($_.Exception.Response.StatusCode -eq 409 -or $_.ErrorDetails.Message -match "already exists") {
            Write-Host " ⚠️  Already exists" -ForegroundColor Yellow
            $existingCount++
        }
        else {
            Write-Host " ❌ Failed" -ForegroundColor Red
            Write-Host "   Error: $($_.Exception.Message)" -ForegroundColor Red
            $failedCount++
        }
    }
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "Summary:" -ForegroundColor Cyan
Write-Host "  Created: $successCount" -ForegroundColor Green
Write-Host "  Already existed: $existingCount" -ForegroundColor Yellow
Write-Host "  Failed: $failedCount" -ForegroundColor $(if ($failedCount -gt 0) { "Red" } else { "Gray" })
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

$totalAvailable = $successCount + $existingCount

if ($totalAvailable -ge 5) {
    Write-Host "✅ All 5 test users are ready for k6 testing!" -ForegroundColor Green
} elseif ($totalAvailable -gt 0) {
    Write-Host "⚠️  Only $totalAvailable users are available (need 5 for optimal testing)" -ForegroundColor Yellow
} else {
    Write-Host "❌ No test users available!" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please check:" -ForegroundColor Yellow
    Write-Host "  1. Is the system running? (docker-compose up -d)" -ForegroundColor White
    Write-Host "  2. Is the API accessible at: $ApiUrl" -ForegroundColor White
    Write-Host "  3. Check logs: docker-compose logs web-api" -ForegroundColor White
    exit 1
}

Write-Host ""
Write-Host "Test users credentials:" -ForegroundColor Cyan
Write-Host "  Email: user1@test.com to user5@test.com" -ForegroundColor White
Write-Host "  Password: password123" -ForegroundColor White
Write-Host ""
Write-Host "You can now run the baseline test:" -ForegroundColor Green
Write-Host "  .\run-baseline-test.ps1" -ForegroundColor White
Write-Host ""
