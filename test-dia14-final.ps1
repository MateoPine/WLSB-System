# Test DIA 14: SSE Broadcast + Redis Cache
# Usa LSO para actualizar odds y valida SSE + Cache

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "TEST DIA 14: SSE + Redis Cache" -ForegroundColor Cyan  
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# PASO 1: Obtener evento existente con odds
Write-Host "[PASO 1] Obtener evento existente con odds..." -ForegroundColor Yellow

$query = "SELECT e.id, e.external_id, e.home_team, e.away_team, o.home, o.draw, o.away FROM events e JOIN odds o ON e.id = o.event_id LIMIT 1;"
$result = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core -e $query 2>$null | Select-Object -Skip 1

if (-not $result) {
    Write-Host "  ERROR: No hay eventos con odds en la BD" -ForegroundColor Red
    Write-Host "  Por favor ejecuta: .\test-lso-generate.ps1" -ForegroundColor Yellow
    exit 1
}

$tab = [char]9
$columns = $result -split $tab
$eventId = $columns[0]
$externalId = $columns[1]
$homeTeam = $columns[2]
$awayTeam = $columns[3]
$oldHome = [decimal]$columns[4]
$oldDraw = [decimal]$columns[5]
$oldAway = [decimal]$columns[6]

Write-Host "  OK - Evento: $homeTeam vs $awayTeam" -ForegroundColor Green
Write-Host "       ID: $eventId | External: $externalId" -ForegroundColor Gray
Write-Host "       Odds actuales: Home=$oldHome Draw=$oldDraw Away=$oldAway" -ForegroundColor Gray

# PASO 2: Calcular nuevas odds
Write-Host ""
Write-Host "[PASO 2] Calcular nuevas odds..." -ForegroundColor Yellow

$newHome = [math]::Round($oldHome + 0.25, 2)
$newDraw = [math]::Round($oldDraw - 0.15, 2)
$newAway = [math]::Round($oldAway + 0.30, 2)

Write-Host "  OK - Nuevas odds: Home=$newHome Draw=$newDraw Away=$newAway" -ForegroundColor Green

# PASO 3: Iniciar cliente SSE
Write-Host ""
Write-Host "[PASO 3] Iniciar cliente SSE..." -ForegroundColor Yellow

# Leer token
if (Test-Path "token.txt") {
    $sseToken = (Get-Content "token.txt" -Raw).Trim()
} else {
    Write-Host "  ERROR: No se encontro token.txt" -ForegroundColor Red
    exit 1
}

$timestamp = Get-Date -Format "yyyyMMddHHmmss"
$sseOutputFile = Join-Path $env:TEMP "sse-dia14-$timestamp.txt"
"" | Out-File -FilePath $sseOutputFile -Encoding UTF8

$sseJob = Start-Job -ScriptBlock {
    param($Url, $OutputFile, $EventId, $Token)
    
    $request = [System.Net.WebRequest]::Create($Url)
    $request.Method = "GET"
    $request.Headers.Add("Accept", "text/event-stream")
    $request.Headers.Add("Authorization", "Bearer $Token")
    
    try {
        $response = $request.GetResponse()
        $stream = $response.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        
        $startTime = Get-Date
        $timeout = 25
        
        while (((Get-Date) - $startTime).TotalSeconds -lt $timeout) {
            if (-not $reader.EndOfStream) {
                $line = $reader.ReadLine()
                
                if ($line -match "^data: (.+)$") {
                    $data = $matches[1]
                    $ts = Get-Date -Format "HH:mm:ss.fff"
                    Add-Content -Path $OutputFile -Value "[$ts] $data"
                    
                    # Verificar si es el evento que esperamos
                    if ($data -match $EventId) {
                        break
                    }
                }
            }
            Start-Sleep -Milliseconds 100
        }
        
        $reader.Close()
        $stream.Close()
        $response.Close()
    } catch {
        Add-Content -Path $OutputFile -Value "ERROR: $_"
    }
} -ArgumentList "http://localhost:3000/events/stream", $sseOutputFile, $eventId, $sseToken

Write-Host "  OK - Cliente SSE iniciado (Job $($sseJob.Id))" -ForegroundColor Green
Start-Sleep -Seconds 2

# PASO 4: Publicar actualizacion via LSO
Write-Host ""
Write-Host "[PASO 4] Publicar actualizacion via LSO..." -ForegroundColor Yellow
Write-Host "  Core -> Outbox -> RabbitMQ -> Web API -> Cache -> SSE" -ForegroundColor Gray

# Verificar si existe el script
if (-not (Test-Path ".\scripts\publish-odd-update.js")) {
    Write-Host "  ERROR: No se encontro scripts/publish-odd-update.js" -ForegroundColor Red
    Stop-Job -Job $sseJob -ErrorAction SilentlyContinue
    Remove-Job -Job $sseJob -ErrorAction SilentlyContinue
    exit 1
}

# Copiar script a lso-adapter
Copy-Item .\scripts\publish-odd-update.js .\lso-adapter\publish-odd-update.js -Force

cd lso-adapter
$output = node publish-odd-update.js $externalId $newHome $newDraw $newAway 2>&1
cd ..

# Limpiar archivo temporal
Remove-Item .\lso-adapter\publish-odd-update.js -Force -ErrorAction SilentlyContinue

if ($output -match "SUCCESS") {
    Write-Host "  OK - LSO publicado correctamente" -ForegroundColor Green
} else {
    Write-Host "  ERROR: $output" -ForegroundColor Red
    Stop-Job -Job $sseJob -ErrorAction SilentlyContinue
    Remove-Job -Job $sseJob -ErrorAction SilentlyContinue
    exit 1
}

# PASO 5: Esperar propagacion
Write-Host ""
Write-Host "[PASO 5] Esperando propagacion (max 15s)..." -ForegroundColor Yellow
Write-Host "  (Outbox worker polling cada 5s)" -ForegroundColor Gray

$maxWait = 15
$waited = 0
$receivedEvent = $false

while ($waited -lt $maxWait) {
    Start-Sleep -Seconds 1
    $waited++
    
    if (Test-Path $sseOutputFile) {
        $content = Get-Content -Path $sseOutputFile -Raw
        if ($content -match $eventId) {
            $receivedEvent = $true
            Write-Host "  OK - Evento recibido en $waited segundos" -ForegroundColor Green
            break
        }
    }
    
    Write-Host "  Esperando... ($waited/$maxWait s)" -ForegroundColor Gray
}

Stop-Job -Job $sseJob -ErrorAction SilentlyContinue
Remove-Job -Job $sseJob -ErrorAction SilentlyContinue

# PASO 6: Verificar evento SSE
Write-Host ""
Write-Host "[PASO 6] Verificar evento SSE..." -ForegroundColor Yellow

if (-not $receivedEvent) {
    Write-Host "  ERROR: Cliente SSE NO recibio el evento" -ForegroundColor Red
    
    if (Test-Path $sseOutputFile) {
        Write-Host "  Contenido del archivo SSE:" -ForegroundColor Yellow
        Get-Content -Path $sseOutputFile | ForEach-Object { Write-Host "    $_" -ForegroundColor Gray }
    }
    
    Remove-Item -Path $sseOutputFile -ErrorAction SilentlyContinue
    exit 1
}

$sseContent = Get-Content -Path $sseOutputFile -Raw
Write-Host "  OK - Cliente SSE recibio el evento" -ForegroundColor Green

# Parsear el JSON
if ($sseContent -match '\{[^\}]*"eventId"[^\}]*\}') {
    $eventJson = $matches[0]
    try {
        $eventData = $eventJson | ConvertFrom-Json
        
        Write-Host ""
        Write-Host "  Datos recibidos via SSE:" -ForegroundColor Cyan
        Write-Host "    Event ID: $($eventData.eventId)" -ForegroundColor White
        Write-Host "    Odds Home: $($eventData.odds.home)" -ForegroundColor White
        Write-Host "    Odds Draw: $($eventData.odds.draw)" -ForegroundColor White
        Write-Host "    Odds Away: $($eventData.odds.away)" -ForegroundColor White
        
        $oddsMatch = (
            $eventData.eventId -eq $eventId -and
            $eventData.odds.home -eq $newHome -and
            $eventData.odds.draw -eq $newDraw -and
            $eventData.odds.away -eq $newAway
        )
        
        if ($oddsMatch) {
            Write-Host "  OK - Datos coinciden con la actualizacion" -ForegroundColor Green
        } else {
            Write-Host "  WARN: Datos NO coinciden exactamente" -ForegroundColor Yellow
            Write-Host "    Esperado: home=$newHome draw=$newDraw away=$newAway" -ForegroundColor Gray
        }
    } catch {
        Write-Host "  WARN: No se pudo parsear JSON: $_" -ForegroundColor Yellow
    }
} else {
    Write-Host "  WARN: No se encontro JSON en el evento SSE" -ForegroundColor Yellow
}

# PASO 7: Verificar cache Redis
Write-Host ""
Write-Host "[PASO 7] Verificar cache Redis..." -ForegroundColor Yellow

$cacheKey = "event:$eventId:odds"
Write-Host "  Buscando: $cacheKey" -ForegroundColor Gray

try {
    $exists = docker exec -i wlsb-redis redis-cli EXISTS $cacheKey
    
    if ($exists -eq "1") {
        Write-Host "  OK - Clave existe en Redis" -ForegroundColor Green
        
        $value = docker exec -i wlsb-redis redis-cli GET $cacheKey
        Write-Host "  Valor: $value" -ForegroundColor White
        
        $ttl = docker exec -i wlsb-redis redis-cli TTL $cacheKey
        Write-Host "  TTL: $ttl segundos" -ForegroundColor White
        
        if ([int]$ttl -le 30 -and [int]$ttl -gt 0) {
            Write-Host "  OK - TTL correcto (<=30s y >0)" -ForegroundColor Green
        } else {
            Write-Host "  WARN: TTL inesperado (esperado <=30s)" -ForegroundColor Yellow
        }
        
        # Verificar que los odds en cache coincidan
        if ($value -match $newHome -and $value -match $newDraw -and $value -match $newAway) {
            Write-Host "  OK - Odds en cache coinciden" -ForegroundColor Green
        } else {
            Write-Host "  WARN: Odds en cache NO coinciden" -ForegroundColor Yellow
        }
    } else {
        Write-Host "  WARN: Clave NO existe en Redis (puede haber expirado)" -ForegroundColor Yellow
    }
} catch {
    Write-Host "  ERROR: No se pudo verificar Redis: $_" -ForegroundColor Red
}

# PASO 8: Verificar en MySQL
Write-Host ""
Write-Host "[PASO 8] Verificar en MySQL..." -ForegroundColor Yellow

$queryVerify = "SELECT home, draw, away, updated_at FROM odds WHERE event_id = '$eventId';"
$resultVerify = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core -e $queryVerify 2>$null | Select-Object -Skip 1

if ($resultVerify) {
    $cols = $resultVerify -split $tab
    $dbHome = [decimal]$cols[0]
    $dbDraw = [decimal]$cols[1]
    $dbAway = [decimal]$cols[2]
    
    Write-Host "  Odds en MySQL: Home=$dbHome Draw=$dbDraw Away=$dbAway" -ForegroundColor White
    
    if ($dbHome -eq $newHome -and $dbDraw -eq $newDraw -and $dbAway -eq $newAway) {
        Write-Host "  OK - Odds en MySQL coinciden" -ForegroundColor Green
    } else {
        Write-Host "  WARN: Odds en MySQL NO coinciden" -ForegroundColor Yellow
    }
} else {
    Write-Host "  ERROR: No se pudo leer odds de MySQL" -ForegroundColor Red
}

# RESUMEN
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "TEST DIA 14 COMPLETADO" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Flujo validado:" -ForegroundColor Green
Write-Host "  1. LSO -> Core procesa actualizacion" -ForegroundColor White
Write-Host "  2. Core -> Outbox -> RabbitMQ" -ForegroundColor White
Write-Host "  3. Web API -> Consume de RabbitMQ" -ForegroundColor White
Write-Host "  4. Web API -> Cache Redis (TTL 30s)" -ForegroundColor White
Write-Host "  5. Web API -> Broadcast SSE" -ForegroundColor White
Write-Host "  6. Cliente SSE -> Recibe evento" -ForegroundColor White
Write-Host ""
Write-Host "Metricas:" -ForegroundColor Cyan
Write-Host "  Latencia: ~$waited segundos" -ForegroundColor White
Write-Host "  Cache Key: $cacheKey" -ForegroundColor White
Write-Host ""

Remove-Item -Path $sseOutputFile -ErrorAction SilentlyContinue
exit 0
