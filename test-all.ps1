# WLSB - Test Suite Runner
# Runs all integration and infrastructure tests

Write-Host "🧪 WLSB Test Suite" -ForegroundColor Cyan
Write-Host "=" * 70

# Check if services are running
Write-Host ""
Write-Host "📊 Checking service status..." -ForegroundColor Yellow
$status = docker-compose ps -q
if ($status.Count -eq 0) {
    Write-Host "❌ Services are not running!" -ForegroundColor Red
    Write-Host "   Start services with: docker-compose up -d" -ForegroundColor Gray
    exit 1
}

Write-Host "✅ Services are running" -ForegroundColor Green

# Test 1: End-to-End Integration Test
Write-Host ""
Write-Host "=" * 70
Write-Host "📡 Test 1: End-to-End Integration (Client → Nginx → Web API → Core)" -ForegroundColor Cyan
Write-Host "=" * 70
node test-e2e.js
$e2eResult = $LASTEXITCODE

# Test 2: Core Infrastructure Test
Write-Host ""
Write-Host "=" * 70
Write-Host "🏗️ Test 2: Core Infrastructure (MySQL + MongoDB + RabbitMQ)" -ForegroundColor Cyan
Write-Host "=" * 70
Push-Location wlsb-core
npm run build | Out-Null
node test-infrastructure.js
$infraResult = $LASTEXITCODE
Pop-Location

# Test 3: Core Integration Test (Jest)
Write-Host ""
Write-Host "=" * 70
Write-Host "🔄 Test 3: Core Integration (Bet Flow + Outbox + Audit)" -ForegroundColor Cyan
Write-Host "=" * 70
Push-Location wlsb-core
npm test -- tests/integration/betAuditFlow.test.ts -i --silent
$jestResult = $LASTEXITCODE
Pop-Location

# Summary
Write-Host ""
Write-Host "=" * 70
Write-Host "📊 TEST SUITE SUMMARY" -ForegroundColor Cyan -NoNewline
Write-Host ""
Write-Host "=" * 70

$allPassed = $true

if ($e2eResult -eq 0) {
    Write-Host "✅ End-to-End Integration Test: PASSED" -ForegroundColor Green
} else {
    Write-Host "❌ End-to-End Integration Test: FAILED" -ForegroundColor Red
    $allPassed = $false
}

if ($infraResult -eq 0) {
    Write-Host "✅ Core Infrastructure Test: PASSED" -ForegroundColor Green
} else {
    Write-Host "❌ Core Infrastructure Test: FAILED" -ForegroundColor Red
    $allPassed = $false
}

if ($jestResult -eq 0) {
    Write-Host "✅ Core Integration Test (Jest): PASSED" -ForegroundColor Green
} else {
    Write-Host "❌ Core Integration Test (Jest): FAILED" -ForegroundColor Red
    $allPassed = $false
}

Write-Host "=" * 70

if ($allPassed) {
    Write-Host ""
    Write-Host "🎉 ALL TESTS PASSED! Sprint completed successfully!" -ForegroundColor Green
    Write-Host ""
    exit 0
} else {
    Write-Host ""
    Write-Host "⚠️ Some tests failed. Check the output above for details." -ForegroundColor Yellow
    Write-Host ""
    exit 1
}
