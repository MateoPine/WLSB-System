#!/usr/bin/env pwsh

Write-Host "`n=== TEST E2E: SSE + RABBITMQ ===" -ForegroundColor Cyan
Write-Host "Conectando cliente SSE y publicando mensaje a RabbitMQ`n" -ForegroundColor Cyan

$token = Get-Content -Path ".\token.txt" -ErrorAction SilentlyContinue
if (-not $token) {
    Write-Host "ERROR: No se encontro token en token.txt" -ForegroundColor Red
    exit 1
}

# Generar eventId unico
$eventId = "test-event-$(Get-Random -Maximum 99999)"
Write-Host "[1] Event ID generado: $eventId" -ForegroundColor Yellow

# Conectar cliente SSE y guardar en archivo
Write-Host "[2] Conectando cliente SSE..." -ForegroundColor Yellow
$sseOutput = "$env:TEMP\sse-output-$eventId.txt"

$sseJob = Start-Job -ScriptBlock {
    param($token, $outputFile)
    
    $headers = @{
        "Authorization" = "Bearer $token"
        "Accept" = "text/event-stream"
    }
    
    try {
        $client = [System.Net.Http.HttpClient]::new()
        $client.Timeout = [System.Threading.Timeout]::InfiniteTimeSpan
        
        foreach ($header in $headers.GetEnumerator()) {
            $client.DefaultRequestHeaders.Add($header.Key, $header.Value)
        }
        
        $response = $client.GetAsync("http://localhost:3000/events/stream", [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).Result
        $stream = $response.Content.ReadAsStreamAsync().Result
        $reader = [System.IO.StreamReader]::new($stream)
        
        "CONNECTED" | Out-File -FilePath $outputFile -Append
        
        $timeout = [DateTime]::Now.AddSeconds(20)
        while ([DateTime]::Now -lt $timeout) {
            if ($reader.Peek() -ge 0) {
                $line = $reader.ReadLine()
                $line | Out-File -FilePath $outputFile -Append
            }
            Start-Sleep -Milliseconds 100
        }
    } catch {
        "ERROR: $($_.Exception.Message)" | Out-File -FilePath $outputFile -Append
    } finally {
        if ($reader) { $reader.Dispose() }
        if ($stream) { $stream.Dispose() }
        if ($response) { $response.Dispose() }
        if ($client) { $client.Dispose() }
    }
} -ArgumentList $token, $sseOutput

# Esperar conexion
Start-Sleep -Seconds 2
if (Test-Path $sseOutput) {
    $connected = Get-Content $sseOutput | Select-String "CONNECTED"
    if ($connected) {
        Write-Host "    Cliente SSE conectado" -ForegroundColor Green
    }
}

# Publicar mensaje
Write-Host "[3] Publicando mensaje a RabbitMQ..." -ForegroundColor Yellow
Write-Host "    Event ID: $eventId" -ForegroundColor Gray
$publishResult = node .\scripts\test-publish-odds.js $eventId 2.10 3.30 1.85 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "    Mensaje publicado exitosamente" -ForegroundColor Green
} else {
    Write-Host "    ERROR al publicar: $publishResult" -ForegroundColor Red
    Stop-Job $sseJob -ErrorAction SilentlyContinue
    Remove-Job $sseJob -Force -ErrorAction SilentlyContinue
    exit 1
}

# Esperar a que llegue el mensaje
Write-Host "[4] Esperando mensaje SSE (max 10s)..." -ForegroundColor Yellow
$found = $false
$maxWait = 10
for ($i = 0; $i -lt $maxWait; $i++) {
    Start-Sleep -Seconds 1
    
    if (Test-Path $sseOutput) {
        $content = Get-Content $sseOutput -Raw
        if ($content -match $eventId) {
            $found = $true
            Write-Host "    Mensaje recibido!" -ForegroundColor Green
            break
        }
    }
    
    Write-Host "." -NoNewline -ForegroundColor Gray
}

Write-Host ""

# Detener job
Stop-Job $sseJob -ErrorAction SilentlyContinue
Remove-Job $sseJob -Force -ErrorAction SilentlyContinue

# Resultado
Write-Host "`n[RESULTADO]" -ForegroundColor Cyan
if ($found) {
    Write-Host "PASS: Flujo completo E2E validado!" -ForegroundColor Green
    Write-Host "" -ForegroundColor Cyan
    Write-Host "Flujo:" -ForegroundColor Cyan
    Write-Host "  1. Cliente SSE conectado a /events/stream" -ForegroundColor Gray
    Write-Host "  2. Mensaje publicado a RabbitMQ (events.topic)" -ForegroundColor Gray
    Write-Host "  3. Web API consume de RabbitMQ (web.updates.queue)" -ForegroundColor Gray
    Write-Host "  4. Web API hace broadcast SSE" -ForegroundColor Gray
    Write-Host "  5. Cliente recibe mensaje en tiempo real" -ForegroundColor Gray
    
    Write-Host "" -ForegroundColor Green
    Write-Host "DIA 13 COMPLETADO!" -ForegroundColor Green
    
    # Mostrar mensaje recibido
    if (Test-Path $sseOutput) {
        Write-Host "`nDatos recibidos:" -ForegroundColor Yellow
        $relevantLines = Get-Content $sseOutput | Select-String -Pattern "data:|$eventId" | Select-Object -First 5
        $relevantLines | ForEach-Object { Write-Host "  $_" -ForegroundColor Gray }
    }
    
    exit 0
} else {
    Write-Host "FAIL: El cliente no recibio el mensaje" -ForegroundColor Red
    Write-Host "  Event ID esperado: $eventId" -ForegroundColor Gray
    
    # Debug: mostrar archivo
    if (Test-Path $sseOutput) {
        Write-Host "`nContenido recibido:" -ForegroundColor Yellow
        Get-Content $sseOutput | Select-Object -First 20 | ForEach-Object { 
            Write-Host "  $_" -ForegroundColor Gray 
        }
    } else {
        Write-Host "  Archivo de salida no existe: $sseOutput" -ForegroundColor Red
    }
    
    exit 1
}
