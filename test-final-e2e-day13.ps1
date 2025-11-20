# Test Final E2E: Cliente SSE recibe broadcast de RabbitMQ
# Día 13: Validación completa del flujo

Write-Host "=== TEST FINAL E2E: SSE + RABBITMQ ===" -ForegroundColor Cyan
Write-Host "Conectando cliente SSE y publicando mensaje a RabbitMQ`n" -ForegroundColor Gray

$baseUrl = "http://localhost:3000"
$token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIzODhlOTA0OC0yYzNjLTQ0MmEtOWI5OS1iNTgwOGUwZjk1ZDUiLCJlbWFpbCI6InIuZG9uYWdyYW5kaS5zZWdyZWRvQGdtYWlsLmNvbSIsInJvbGUiOiJiZXR0b3IiLCJpYXQiOjE3NjM2MDc0MzEsImV4cCI6MTc2MzY5MzgzMSwiaXNzIjoid2xzYi13ZWItYXBpIn0.C4Zb-fPRyf64oceJeR5px2mtL6-l63PUXuZdni1LJgw"
$eventId = "test-event-$(Get-Random -Minimum 10000 -Maximum 99999)"

Write-Host "[1] Iniciando cliente SSE en background..." -ForegroundColor Yellow

# Cliente SSE que escucha mensajes
$sseJob = Start-Job -ScriptBlock {
    param($url, $token, $targetEventId)
    
    try {
        $webRequest = [System.Net.WebRequest]::Create($url)
        $webRequest.Method = "GET"
        $webRequest.Headers.Add("Authorization", "Bearer $token")
        $webRequest.Timeout = 25000
        
        $response = $webRequest.GetResponse()
        $stream = $response.GetResponseStream()
        $reader = [System.IO.StreamReader]::new($stream)
        
        $foundMessage = $false
        $startTime = Get-Date
        
        while (((Get-Date) - $startTime).TotalSeconds -lt 20 -and -not $foundMessage) {
            if ($reader.Peek() -ge 0) {
                $line = $reader.ReadLine()
                
                # Buscar mensaje con nuestro eventId
                if ($line -match $targetEventId) {
                    $foundMessage = $true
                    return @{
                        Success = $true
                        Found = $true
                        Message = $line
                        EventId = $targetEventId
                    }
                }
            }
            Start-Sleep -Milliseconds 50
        }
        
        $reader.Close()
        $response.Close()
        
        return @{
            Success = $true
            Found = $foundMessage
            EventId = $targetEventId
        }
    } catch {
        return @{
            Success = $false
            Error = $_.Exception.Message
        }
    }
} -ArgumentList "$baseUrl/events/stream", $token, $eventId

# Esperar a que el cliente se conecte
Start-Sleep -Seconds 3
Write-Host "    Cliente SSE conectado" -ForegroundColor Green

Write-Host "`n[2] Publicando mensaje de odds a RabbitMQ..." -ForegroundColor Yellow
Write-Host "    Event ID: $eventId" -ForegroundColor Gray

# Publicar mensaje
$publishOutput = node .\scripts\test-publish-odds.js $eventId 2.50 3.80 1.75 2>&1

if ($LASTEXITCODE -eq 0) {
    Write-Host "    Mensaje publicado exitosamente" -ForegroundColor Green
} else {
    Write-Host "    Error al publicar: $publishOutput" -ForegroundColor Red
}

# Esperar a que el mensaje llegue al cliente
Write-Host "`n[3] Esperando que el cliente reciba el mensaje (max 15s)..." -ForegroundColor Yellow

$result = Wait-Job $sseJob -Timeout 17 | Receive-Job
Remove-Job $sseJob -Force

Write-Host "`n[RESULTADO]" -ForegroundColor Cyan

if ($result.Success -and $result.Found) {
    Write-Host "PASS: El cliente SSE recibio el mensaje!" -ForegroundColor Green
    Write-Host "" -ForegroundColor Cyan
    Write-Host "Flujo completo validado:" -ForegroundColor Cyan
    Write-Host "  1. Cliente SSE conectado a /events/stream" -ForegroundColor Gray
    Write-Host "  2. Mensaje publicado a RabbitMQ (exchange: events.topic)" -ForegroundColor Gray
    Write-Host "  3. Web API consumer recibe mensaje (queue: web.updates.queue)" -ForegroundColor Gray
    Write-Host "  4. Web API hace broadcast SSE a clientes conectados" -ForegroundColor Gray
    Write-Host "  5. Cliente recibe actualizacion en tiempo real" -ForegroundColor Gray
    
    if ($result.Message) {
        Write-Host "" -ForegroundColor Yellow
        Write-Host "Mensaje recibido:" -ForegroundColor Yellow
        Write-Host "  $($result.Message)" -ForegroundColor Gray
    }
    
    Write-Host "" -ForegroundColor Green
    Write-Host "DIA 13 COMPLETADO EXITOSAMENTE!" -ForegroundColor Green
    exit 0
} elseif ($result.Success) {
    Write-Host "FAIL: El cliente no recibio el mensaje esperado" -ForegroundColor Red
    Write-Host "  Event ID esperado: $eventId" -ForegroundColor Gray
    exit 1
} else {
    Write-Host "FAIL: Error en el test" -ForegroundColor Red
    Write-Host "  Error: $($result.Error)" -ForegroundColor Gray
    exit 1
}
