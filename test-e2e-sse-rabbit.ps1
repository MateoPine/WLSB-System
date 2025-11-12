# ===================================
# Test End-to-End: SSE + RabbitMQ
# ===================================

Write-Host "=== Test E2E: SSE + RabbitMQ ===" -ForegroundColor Cyan
Write-Host ""

# Paso 1: Obtener JWT token
Write-Host "1. Obteniendo JWT token..." -ForegroundColor Yellow
$body = @{
    code = "test-e2e-sse-rabbit-456"
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "http://localhost:3000/auth/external/callback" `
        -Method POST `
        -Body $body `
        -ContentType "application/json"
    
    $token = $response.token
    Write-Host "   Token obtenido!" -ForegroundColor Green
} catch {
    Write-Host "   Error obteniendo token: $_" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Paso 2: Conectar SSE en background job
Write-Host "2. Conectando a SSE stream..." -ForegroundColor Yellow

$sseJob = Start-Job -ScriptBlock {
    param($token)
    
    $request = [System.Net.HttpWebRequest]::Create("http://localhost:3000/events/stream")
    $request.Method = "GET"
    $request.Headers.Add("Authorization", "Bearer $token")
    $request.Timeout = 30000 # 30 segundos
    
    try {
        $response = $request.GetResponse()
        $stream = $response.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        
        $messages = @()
        $startTime = Get-Date
        
        while (((Get-Date) - $startTime).TotalSeconds -lt 25) {
            if ($reader.EndOfStream) { break }
            
            $line = $reader.ReadLine()
            if ($line) {
                $timestamp = Get-Date -Format "HH:mm:ss"
                $messages += "[$timestamp] $line"
                
                # Detectar mensaje de odds-update
                if ($line -match "odds-update") {
                    $messages += "[DETECTED] Odds update received!"
                }
            }
        }
        
        $reader.Close()
        $response.Close()
        
        return $messages
    } catch {
        return @("ERROR: $_")
    }
} -ArgumentList $token

# Esperar a que se establezca la conexión SSE
Start-Sleep -Seconds 3
Write-Host "   SSE conectado, esperando mensajes..." -ForegroundColor Green

Write-Host ""

# Paso 3: Publicar 3 mensajes de odds updates
Write-Host "3. Publicando 3 mensajes de odds updates..." -ForegroundColor Yellow

$rabbitUser = "wlsb"
$rabbitPass = "wlsb_rabbitmq_2024"
$rabbitAuth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${rabbitUser}:${rabbitPass}"))

for ($i = 1; $i -le 3; $i++) {
    $eventId = "evt_e2e_$i"
    $homeOdds = [math]::Round((Get-Random -Minimum 150 -Maximum 300) / 100, 2)
    $drawOdds = [math]::Round((Get-Random -Minimum 280 -Maximum 350) / 100, 2)
    $awayOdds = [math]::Round((Get-Random -Minimum 200 -Maximum 500) / 100, 2)
    
    $rabbitPayload = @{
        properties = @{}
        routing_key = "odds.updated"
        payload = @{
            eventId = $eventId
            odds = @{
                home = $homeOdds
                draw = $drawOdds
                away = $awayOdds
            }
        } | ConvertTo-Json -Compress
        payload_encoding = "string"
    } | ConvertTo-Json
    
    try {
        $publishResponse = Invoke-RestMethod `
            -Uri "http://localhost:15672/api/exchanges/%2F/events.topic/publish" `
            -Method POST `
            -Headers @{ Authorization = "Basic $rabbitAuth" } `
            -Body $rabbitPayload `
            -ContentType "application/json"
        
        Write-Host "   [$i/3] Published: $eventId (odds: $homeOdds / $drawOdds / $awayOdds)" -ForegroundColor Green
    } catch {
        Write-Host "   [$i/3] Error: $_" -ForegroundColor Red
    }
    
    Start-Sleep -Milliseconds 500
}

Write-Host ""

# Paso 4: Esperar y recoger mensajes SSE
Write-Host "4. Esperando mensajes SSE (20 segundos)..." -ForegroundColor Yellow
Wait-Job -Job $sseJob -Timeout 20 | Out-Null

$sseMessages = Receive-Job -Job $sseJob
Remove-Job -Job $sseJob -Force

Write-Host ""
Write-Host "=== Mensajes SSE recibidos ===" -ForegroundColor Cyan
if ($sseMessages -and $sseMessages.Count -gt 0) {
    $sseMessages | ForEach-Object { Write-Host $_ -ForegroundColor White }
    
    # Contar odds-update events
    $oddsUpdateCount = ($sseMessages | Where-Object { $_ -match "odds-update" }).Count
    Write-Host ""
    Write-Host "✅ Test completado: $oddsUpdateCount odds updates recibidos via SSE" -ForegroundColor Green
} else {
    Write-Host "⚠️  No se recibieron mensajes SSE" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "=== Verificar logs del servidor ===" -ForegroundColor Cyan
Write-Host "docker logs wlsb-web-api --tail 50 | Select-String -Pattern 'Broadcasting|Message received'" -ForegroundColor White
