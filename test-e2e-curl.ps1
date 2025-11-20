#!/usr/bin/env pwsh

Write-Host "`n=== TEST E2E: SSE + RABBITMQ ===" -ForegroundColor Cyan
Write-Host "Usando curl para conectar cliente SSE`n" -ForegroundColor Cyan

$token = Get-Content -Path ".\token.txt" -ErrorAction SilentlyContinue
if (-not $token) {
    Write-Host "ERROR: No se encontro token.txt" -ForegroundColor Red
    exit 1
}

# Event ID unico
$eventId = "test-event-$(Get-Random -Maximum 99999)"
$outputFile = "$env:TEMP\sse-$eventId.txt"

Write-Host "[1] Event ID: $eventId" -ForegroundColor Yellow
Write-Host "[2] Conectando cliente SSE con curl..." -ForegroundColor Yellow

# Iniciar curl en background
$curlJob = Start-Job -ScriptBlock {
    param($token, $outputFile, $eventId)
    
    # Ejecutar curl.exe y guardar output
    & curl.exe -N -H "Authorization: Bearer $token" `
           -H "Accept: text/event-stream" `
           "http://localhost:3000/events/stream" `
           -o $outputFile `
           --max-time 15 `
           --silent 2>&1
           
} -ArgumentList $token, $outputFile, $eventId

# Esperar que curl se conecte
Write-Host "    Esperando conexion..." -ForegroundColor Gray
Start-Sleep -Seconds 2

# Publicar mensaje
Write-Host "[3] Publicando mensaje a RabbitMQ..." -ForegroundColor Yellow
$publishResult = node .\scripts\test-publish-odds.js $eventId 2.10 3.30 1.85 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "    ERROR al publicar" -ForegroundColor Red
    Stop-Job $curlJob -ErrorAction SilentlyContinue
    Remove-Job $curlJob -Force -ErrorAction SilentlyContinue
    exit 1
}
Write-Host "    Publicado exitosamente" -ForegroundColor Green

# Esperar mensaje
Write-Host "[4] Esperando mensaje (max 10s)..." -ForegroundColor Yellow
$found = $false
for ($i = 0; $i -lt 10; $i++) {
    Start-Sleep -Seconds 1
    
    if (Test-Path $outputFile) {
        $content = Get-Content $outputFile -Raw -ErrorAction SilentlyContinue
        if ($content -match $eventId) {
            $found = $true
            break
        }
    }
    Write-Host "." -NoNewline -ForegroundColor Gray
}
Write-Host ""

# Detener curl
Stop-Job $curlJob -ErrorAction SilentlyContinue
Remove-Job $curlJob -Force -ErrorAction SilentlyContinue

# Resultado
Write-Host "`n[RESULTADO]" -ForegroundColor Cyan
if ($found) {
    Write-Host "PASS: E2E test completado exitosamente!" -ForegroundColor Green
    Write-Host "" -ForegroundColor Cyan
    Write-Host "Flujo validado:" -ForegroundColor Cyan
    Write-Host "  RabbitMQ -> Web API Consumer -> SSE Broadcast -> Cliente" -ForegroundColor Gray
    Write-Host "" -ForegroundColor Green
    Write-Host "DIA 13: SSE + RABBITMQ COMPLETADO!" -ForegroundColor Green
    
    # Mostrar snippet del mensaje
    if (Test-Path $outputFile) {
        Write-Host "`nSnippet del mensaje:" -ForegroundColor Yellow
        Get-Content $outputFile | Select-String -Pattern "data:|$eventId" | Select-Object -First 3 | ForEach-Object {
            Write-Host "  $_" -ForegroundColor Gray
        }
    }
    exit 0
} else {
    Write-Host "FAIL: Mensaje no recibido" -ForegroundColor Red
    
    # Debug
    if (Test-Path $outputFile) {
        Write-Host "`nContenido del archivo:" -ForegroundColor Yellow
        Get-Content $outputFile | Select-Object -First 15 | ForEach-Object {
            Write-Host "  $_" -ForegroundColor Gray
        }
    } else {
        Write-Host "  Archivo no creado: $outputFile" -ForegroundColor Red
    }
    
    # Verificar logs de Web API
    Write-Host "`nVerificando Web API..." -ForegroundColor Yellow
    $apiLogs = docker logs wlsb-web-api-oauth --tail 10 2>&1 | Select-String -Pattern "$eventId|broadcast"
    if ($apiLogs) {
        Write-Host "  Web API procesó el mensaje:" -ForegroundColor Green
        $apiLogs | Select-Object -First 3 | ForEach-Object {
            Write-Host "    $_" -ForegroundColor Gray
        }
    } else {
        Write-Host "  Web API no recibió el mensaje" -ForegroundColor Red
    }
    
    exit 1
}
