# Smoke test (PowerShell) for WLSB stack
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1

function Wait-ForUrl {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 120,
        [int]$IntervalSeconds = 2
    )

    $start = Get-Date
    while ((Get-Date) -lt $start.AddSeconds($TimeoutSeconds)) {
        try {
            $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($r.StatusCode -eq 200) { return }
        } catch {
            # ignore
        }
        Start-Sleep -Seconds $IntervalSeconds
    }
    throw "Timeout waiting for $Url"
}

try {
    Write-Host "1) Waiting for Nginx health..."
    Wait-ForUrl -Url 'http://localhost/health' -TimeoutSeconds 120
    Write-Host " -> Nginx healthy`n"

    Write-Host "2) Running seed inside core container..."
    # Run seed (non-interactive) and tolerate 'already seeded' errors
    try {
        $seedOut = & docker-compose exec -T core npm run seed 2>&1
        $seedExit = $LASTEXITCODE
    } catch {
        $seedOut = $_.Exception.Message
        $seedExit = 1
    }
    if ($seedExit -ne 0) {
        # If it's a duplicate-entry / already seeded situation, continue; otherwise fail
        if ($seedOut -match 'Duplicate entry' -or $seedOut -match 'unique violation' -or $seedOut -match 'SequelizeUniqueConstraintError') {
            Write-Warning "Seed reported duplicates but we'll continue: $seedOut"
        } else {
            throw "Seeding failed (exit $seedExit): $seedOut"
        }
    } else {
        Write-Host " -> Seed completed`n"
    }

    Write-Host "3) Reading wallet for apostador1@test.com"
    $wallet = Invoke-RestMethod -Uri 'http://localhost/internal/wallet/apostador1@test.com' -Method Get -TimeoutSec 10
    if (-not $wallet -or -not $wallet.userId) { throw "Wallet response malformed" }
    $userId = $wallet.userId
    $beforeBalance = [decimal]$wallet.balance
    Write-Host " -> userId=$userId, balance=$beforeBalance`n"

    Write-Host "4) Listing events and selecting a live event"
    $eventsResp = Invoke-RestMethod -Uri 'http://localhost/internal/events' -Method Get -TimeoutSec 10
    if (-not $eventsResp -or -not $eventsResp.events -or $eventsResp.events.Count -eq 0) { throw 'No events returned' }
    $event = $eventsResp.events | Where-Object { $_.status -eq 'live' } | Select-Object -First 1
    if (-not $event) { $event = $eventsResp.events[0] }
    $eventId = $event.id
    Write-Host " -> picked eventId=$eventId ($($event.homeTeam) vs $($event.awayTeam))`n"

    Write-Host "5) Generating JWT for seeded user inside web-api container"
    $signJs = "const jwt=require('jsonwebtoken');console.log(jwt.sign({userId:'$userId',email:'apostador1@test.com',role:'bettor'}, process.env.JWT_SECRET||'your-super-secret-jwt-key-change-in-production', {issuer:'wlsb-web-api', expiresIn: process.env.JWT_EXPIRES_IN||'24h'}));"
    # Build command with properly escaped double-quotes for PowerShell
    $nodeCmd = "docker-compose exec -T web-api node -e `"$signJs`""
    Write-Host " -> running: $nodeCmd"
    $token = Invoke-Expression $nodeCmd
    if (-not $token) { throw 'Failed to generate token' }
    $token = $token.Trim()
    Write-Host " -> token generated (length=$($token.Length))`n"

    Write-Host "6) Placing a bet via Web API (amount 100)"
    $betBody = @{ eventId = $eventId; option = 'home'; amount = 100 }
    $betResp = Invoke-RestMethod -Uri 'http://localhost/api/bets' -Method Post -Body ($betBody | ConvertTo-Json -Depth 4) -ContentType 'application/json' -Headers @{ Authorization = "Bearer $token" } -TimeoutSec 10
    Write-Host " -> bet response:`n"; $betResp | ConvertTo-Json -Depth 6 | Write-Host

    Write-Host "7) Verifying wallet balance after bet"
    $walletAfter = Invoke-RestMethod -Uri 'http://localhost/internal/wallet/apostador1@test.com' -Method Get -TimeoutSec 10
    $afterBalance = [decimal]$walletAfter.balance
    Write-Host " -> before=$beforeBalance after=$afterBalance`n"

    if ($afterBalance -ne ($beforeBalance - 100)) {
        throw "Balance mismatch after bet: expected $($beforeBalance - 100) got $afterBalance"
    }

    Write-Host "`nSMOKE TEST SUCCESS: bet placed and wallet updated correctly"
    exit 0
} catch {
    Write-Error "SMOKE TEST FAILED: $($_.Exception.Message)"
    exit 2
}
