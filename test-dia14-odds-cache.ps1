# Test E2E: Día 14 - SSE Broadcast Odds con Cache Redis
# Verifica:
# 1. Core publica odds.updated
# 2. Web API recibe y cachea en Redis (event:{eventId}:odds, TTL 30s)
# 3. Web API broadcast via SSE
# 4. Cliente SSE recibe el mensaje

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "  DÍA 14: SSE BROADCAST ODDS + CACHE" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# 1️⃣ Obtener eventId de un evento activo
Write-Host "1️⃣  Getting active event..." -ForegroundColor Yellow
$eventsResponse = Invoke-RestMethod -Uri "http://localhost:8080/api/events" -Method GET
$activeEvent = $eventsResponse | Where-Object { $_.status -eq 'active' } | Select-Object -First 1

if (-not $activeEvent) {
    Write-Host "❌ No active events found" -ForegroundColor Red
    exit 1
}

$eventId = $activeEvent.id
Write-Host "✅ Active event found: $eventId" -ForegroundColor Green

# 2️⃣ Verificar odds actuales en cache Redis (debería NO existir o estar expirado)
Write-Host "`n2️⃣  Checking Redis cache BEFORE update..." -ForegroundColor Yellow
docker exec -it redis redis-cli GET "event:$eventId:odds" 2>$null
$cacheBefore = $LASTEXITCODE

# 3️⃣ Conectar cliente SSE (background job)
Write-Host "`n3️⃣  Starting SSE client listener..." -ForegroundColor Yellow

$sseScript = {
    param($eventId)
    
    $url = "http://localhost:8080/api/sse"
    $token = Get-Content "token.txt" -Raw
    
    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.Headers.Add("Authorization", "Bearer $token")
    $request.Method = "GET"
    $request.Accept = "text/event-stream"
    $request.Timeout = 30000
    
    try {
        $response = $request.GetResponse()
        $stream = $response.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        
        $timeout = [DateTime]::Now.AddSeconds(25)
        
        while ([DateTime]::Now -lt $timeout) {
            if ($reader.Peek() -ge 0) {
                $line = $reader.ReadLine()
                
                if ($line -match "^data: (.+)") {
                    $data = $matches[1] | ConvertFrom-Json
                    
                    if ($data.type -eq 'odds-update' -and $data.data.eventId -eq $eventId) {
                        Write-Output "SSE_RECEIVED:$($data.data | ConvertTo-Json -Compress)"
                        return
                    }
                }
            }
            Start-Sleep -Milliseconds 200
        }
        
        Write-Output "SSE_TIMEOUT"
    } catch {
        Write-Output "SSE_ERROR:$($_.Exception.Message)"
    }
}

$job = Start-Job -ScriptBlock $sseScript -ArgumentList $eventId
Write-Host "✅ SSE client started (Job ID: $($job.Id))" -ForegroundColor Green

# 4️⃣ Esperar 2 segundos para establecer conexión SSE
Start-Sleep -Seconds 2

# 5️⃣ Publicar actualización de odds desde Core
Write-Host "`n4️⃣  Publishing odds.updated event from Core..." -ForegroundColor Yellow

docker exec wlsb-core node -e "
const amqp = require('amqplib');

(async () => {
  try {
    const conn = await amqp.connect('amqp://rabbitmq:5672');
    const ch = await conn.createChannel();
    
    await ch.assertExchange('events.topic', 'topic', { durable: true });
    
    const message = {
      eventId: '$eventId',
      odds: {
        home: 1.85,
        draw: 3.40,
        away: 4.20
      }
    };
    
    ch.publish('events.topic', 'odds.updated', Buffer.from(JSON.stringify(message)), {
      persistent: true,
      contentType: 'application/json',
      timestamp: Date.now()
    });
    
    console.log('✅ Published odds.updated event');
    
    await ch.close();
    await conn.close();
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
})();
"

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Failed to publish event" -ForegroundColor Red
    Stop-Job -Job $job
    Remove-Job -Job $job
    exit 1
}

Write-Host "✅ Event published to RabbitMQ" -ForegroundColor Green

# 6️⃣ Esperar respuesta SSE (máximo 20 segundos)
Write-Host "`n5️⃣  Waiting for SSE message..." -ForegroundColor Yellow

$jobResult = Wait-Job -Job $job -Timeout 20
$output = Receive-Job -Job $job

Stop-Job -Job $job
Remove-Job -Job $job

# 7️⃣ Verificar resultado SSE
Write-Host "`n6️⃣  Verifying SSE broadcast..." -ForegroundColor Yellow

if ($output -match "^SSE_RECEIVED:(.+)") {
    $receivedData = $matches[1] | ConvertFrom-Json
    Write-Host "✅ SSE message received:" -ForegroundColor Green
    Write-Host "   Event ID: $($receivedData.eventId)" -ForegroundColor White
    Write-Host "   Odds: 1=$($receivedData.odds.home) X=$($receivedData.odds.draw) 2=$($receivedData.odds.away)" -ForegroundColor White
} elseif ($output -match "SSE_TIMEOUT") {
    Write-Host "❌ SSE timeout - no message received" -ForegroundColor Red
    exit 1
} elseif ($output -match "SSE_ERROR:(.+)") {
    Write-Host "❌ SSE error: $($matches[1])" -ForegroundColor Red
    exit 1
} else {
    Write-Host "❌ Unknown SSE result: $output" -ForegroundColor Red
    exit 1
}

# 8️⃣ Verificar cache Redis DESPUÉS de la actualización
Write-Host "`n7️⃣  Verifying Redis cache AFTER update..." -ForegroundColor Yellow

Start-Sleep -Seconds 2

$cacheValue = docker exec -it redis redis-cli GET "event:$eventId:odds" 2>$null | Out-String

if ($cacheValue -match "^\s*$" -or $cacheValue -match "nil") {
    Write-Host "❌ Cache NOT found in Redis" -ForegroundColor Red
    exit 1
}

$cachedOdds = $cacheValue | ConvertFrom-Json
Write-Host "✅ Cache found in Redis:" -ForegroundColor Green
Write-Host "   Key: event:$eventId:odds" -ForegroundColor White
Write-Host "   Odds: 1=$($cachedOdds.home) X=$($cachedOdds.draw) 2=$($cachedOdds.away)" -ForegroundColor White

# 9️⃣ Verificar TTL del cache
$ttl = docker exec -it redis redis-cli TTL "event:$eventId:odds" 2>$null | Out-String
$ttl = $ttl.Trim() -as [int]

if ($ttl -gt 0 -and $ttl -le 30) {
    Write-Host "✅ Cache TTL: $ttl seconds (expected ≤30s)" -ForegroundColor Green
} else {
    Write-Host "⚠️  Cache TTL: $ttl seconds (expected ≤30s)" -ForegroundColor Yellow
}

# ✅ Resumen final
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "  ✅ DÍA 14 TEST: PASSED" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "✓ Core published odds.updated" -ForegroundColor Green
Write-Host "✓ Web API cached in Redis (TTL 30s)" -ForegroundColor Green
Write-Host "✓ Web API broadcast via SSE" -ForegroundColor Green
Write-Host "✓ Client received SSE message" -ForegroundColor Green
Write-Host "`n"
