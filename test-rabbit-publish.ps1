# ===================================
# Test: Publicar mensaje a RabbitMQ → Verificar SSE
# ===================================

Write-Host "=== Test RabbitMQ → SSE ===" -ForegroundColor Cyan
Write-Host ""

# Paso 1: Obtener JWT token
Write-Host "1. Obteniendo JWT token..." -ForegroundColor Yellow
$body = @{
    code = "test-rabbitmq-sse-123"
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "http://localhost:3000/auth/external/callback" `
        -Method POST `
        -Body $body `
        -ContentType "application/json"
    
    $token = $response.token
    Write-Host "   Token obtenido: $($token.Substring(0, 50))..." -ForegroundColor Green
} catch {
    Write-Host "   Error obteniendo token: $_" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Paso 2: Publicar mensaje a RabbitMQ usando Management API
Write-Host "2. Publicando mensaje de odds update a RabbitMQ..." -ForegroundColor Yellow

$rabbitPayload = @{
    properties = @{}
    routing_key = "odds.updated"
    payload = @{
        eventId = "evt_test_123"
        odds = @{
            home = 1.85
            draw = 3.20
            away = 4.50
        }
    } | ConvertTo-Json -Compress
    payload_encoding = "string"
} | ConvertTo-Json

# Credenciales de RabbitMQ
$rabbitUser = "wlsb"
$rabbitPass = "wlsb_rabbitmq_2024"
$rabbitAuth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${rabbitUser}:${rabbitPass}"))

try {
    $publishResponse = Invoke-RestMethod `
        -Uri "http://localhost:15672/api/exchanges/%2F/events.topic/publish" `
        -Method POST `
        -Headers @{ Authorization = "Basic $rabbitAuth" } `
        -Body $rabbitPayload `
        -ContentType "application/json"
    
    if ($publishResponse.routed) {
        Write-Host "   ✅ Mensaje publicado correctamente y ruteado" -ForegroundColor Green
    } else {
        Write-Host "   ⚠️ Mensaje publicado pero NO fue ruteado (no hay consumers)" -ForegroundColor Yellow
    }
} catch {
    Write-Host "   Error publicando mensaje: $_" -ForegroundColor Red
    Write-Host "   Asegúrate de que RabbitMQ Management está habilitado en localhost:15672" -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "3. Para verificar que el mensaje llegó, ejecuta:" -ForegroundColor Yellow
Write-Host "   .\test-sse-simple.ps1" -ForegroundColor Cyan
Write-Host ""
Write-Host "   O verifica los logs de Web API:" -ForegroundColor Yellow
Write-Host "   docker logs wlsb-web-api --tail 20" -ForegroundColor Cyan
Write-Host ""
Write-Host "=== Test completado ===" -ForegroundColor Cyan
