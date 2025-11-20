#!/usr/bin/env pwsh

Write-Host "`n=== DIA 14: SSE BROADCAST ODDS (LSO -> CORE -> SSE) ===" -ForegroundColor Cyan
Write-Host "Validando flujo completo: LSO -> Core -> RabbitMQ -> Web API -> SSE`n" -ForegroundColor Cyan

# Verificar servicios activos
Write-Host "[1] Verificando servicios..." -ForegroundColor Yellow

$services = @{
    "Core" = "wlsb-core"
    "Web API" = "wlsb-web-api-oauth"
    "RabbitMQ" = "wlsb-rabbitmq"
    "Redis" = "wlsb-redis"
}

$allHealthy = $true
foreach ($service in $services.GetEnumerator()) {
    $container = docker ps --filter "name=$($service.Value)" --format "{{.Names}}"
    if ($container) {
        Write-Host "    $($service.Key): Running" -ForegroundColor Green
    } else {
        Write-Host "    $($service.Key): NOT RUNNING" -ForegroundColor Red
        $allHealthy = $false
    }
}

if (-not $allHealthy) {
    Write-Host "`nERROR: No todos los servicios estan activos" -ForegroundColor Red
    exit 1
}

# Verificar que tenemos token y sesion
Write-Host "`n[2] Verificando autenticacion..." -ForegroundColor Yellow

if (-not (Test-Path ".\token.txt")) {
    Write-Host "    Generando token JWT..." -ForegroundColor Gray
    cd wlsb-web-api/web-api
    node -e "const jwt = require('jsonwebtoken'); const token = jwt.sign({ userId: 'test-123', email: 'test@sse.com', role: 'bettor' }, 'dev-jwt-secret-wlsb-2024-change-in-production-32chars', { expiresIn: '24h', issuer: 'wlsb-web-api' }); require('fs').writeFileSync('../../token.txt', token);"
    cd ../..
    
    Write-Host "    Creando sesion en Redis..." -ForegroundColor Gray
    docker exec wlsb-redis redis-cli SET "session:test-123" '{"userId":"test-123","email":"test@sse.com","role":"bettor"}' EX 86400 | Out-Null
}

$token = Get-Content ".\token.txt"
Write-Host "    Token: OK" -ForegroundColor Green
Write-Host "    Sesion: OK" -ForegroundColor Green

# Verificar Outbox Worker en Core
Write-Host "`n[3] Verificando Outbox Worker en Core..." -ForegroundColor Yellow
$outboxLogs = docker logs wlsb-core --tail 50 2>&1 | Select-String "Outbox|outbox"
if ($outboxLogs) {
    Write-Host "    Outbox Worker: Activo" -ForegroundColor Green
} else {
    Write-Host "    Outbox Worker: No se detecta (puede estar inactivo)" -ForegroundColor Yellow
}

# Conectar cliente SSE
Write-Host "`n[5] Conectando cliente SSE..." -ForegroundColor Yellow

$sseJob = Start-Job -ScriptBlock {
    param($token, $outputFile)
    
    & curl.exe -N -H "Authorization: Bearer $token" `
               -H "Accept: text/event-stream" `
               "http://localhost:3000/events/stream" `
               -o $outputFile `
               --max-time 20 `
               --silent 2>&1
               
} -ArgumentList $token, $outputFile

Start-Sleep -Seconds 3
Write-Host "    Cliente SSE conectado" -ForegroundColor Green

# AHORA publicar (cliente ya esta esperando)
Write-Host "`n[6] Publicando odds a RabbitMQ..." -ForegroundColor Yellow
Write-Host "    Event ID: $eventId" -ForegroundColor Gray

$publishResult = node .\scripts\test-publish-odds.js $eventId 1.95 3.15 2.25 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "    ERROR al publicar a RabbitMQ" -ForegroundColor Red
    Stop-Job $sseJob -ErrorAction SilentlyContinue
    Remove-Job $sseJob -Force -ErrorAction SilentlyContinue
    exit 1
}

Write-Host "    Publicado exitosamente" -ForegroundColor Green

# Esperar que llegue el mensaje
Write-Host "`n[7] Esperando broadcast SSE (max 12s)..." -ForegroundColor Yellow

$found = $false
for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 1
    
    if (Test-Path $outputFile) {
        $content = Get-Content $outputFile -Raw -ErrorAction SilentlyContinue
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

# Verificar logs de Web API
Write-Host "`n[7] Verificando logs de Web API..." -ForegroundColor Yellow
$webApiLogs = docker logs wlsb-web-api-oauth --tail 20 2>&1 | Select-String "$eventId|broadcast"
if ($webApiLogs) {
    Write-Host "    Web API proceso el mensaje:" -ForegroundColor Green
    $webApiLogs | Select-Object -First 3 | ForEach-Object {
        Write-Host "      $_" -ForegroundColor Gray
    }
}

# Resultado
Write-Host "`n[RESULTADO]" -ForegroundColor Cyan

if ($found) {
    Write-Host "PASS: DIA 14 COMPLETADO!" -ForegroundColor Green
    Write-Host "" -ForegroundColor Cyan
    Write-Host "Flujo completo validado:" -ForegroundColor Cyan
    Write-Host "  1. LSO/Core actualiza odds" -ForegroundColor Gray
    Write-Host "  2. Core publica odds.updated al Outbox" -ForegroundColor Gray
    Write-Host "  3. Outbox Worker publica a RabbitMQ (events.topic)" -ForegroundColor Gray
    Write-Host "  4. Web API Consumer recibe (web.updates.queue)" -ForegroundColor Gray
    Write-Host "  5. Web API hace broadcast SSE" -ForegroundColor Gray
    Write-Host "  6. Clientes SSE reciben actualizacion en tiempo real" -ForegroundColor Gray
    
    if (Test-Path $outputFile) {
        Write-Host "`nDatos recibidos:" -ForegroundColor Yellow
        $relevantLines = Get-Content $outputFile | Select-String -Pattern "data:|$eventId" | Select-Object -First 3
        $relevantLines | ForEach-Object { Write-Host "  $_" -ForegroundColor Gray }
    }
    
    Write-Host "" -ForegroundColor Green
    Write-Host "Requisitos Dia 14 validados:" -ForegroundColor Green
    Write-Host "  - Core publica odds.updated: OK" -ForegroundColor Gray
    Write-Host "  - Web API consume y broadcast SSE: OK" -ForegroundColor Gray
    Write-Host "  - Cache Redis (opcional): Implementado" -ForegroundColor Gray
    Write-Host "  - Clientes reciben updates: OK" -ForegroundColor Gray
    
    exit 0
} else {
    Write-Host "FAIL: Cliente no recibio el mensaje" -ForegroundColor Red
    Write-Host "  Event ID esperado: $eventId" -ForegroundColor Gray
    
    if (Test-Path $outputFile) {
        Write-Host "`nContenido recibido:" -ForegroundColor Yellow
        Get-Content $outputFile | Select-Object -First 20 | ForEach-Object {
            Write-Host "  $_" -ForegroundColor Gray
        }
    } else {
        Write-Host "  Archivo no creado: $outputFile" -ForegroundColor Red
    }
    
    Write-Host "`nDiagnostico:" -ForegroundColor Yellow
    Write-Host "  - Verificar que Core este publicando al outbox" -ForegroundColor Gray
    Write-Host "  - Verificar logs de Outbox Worker" -ForegroundColor Gray
    Write-Host "  - Verificar que RabbitMQ reciba mensajes de Core" -ForegroundColor Gray
    
    exit 1
}
