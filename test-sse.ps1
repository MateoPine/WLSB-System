# Test SSE Connection - Sprint 2 Día 9
# Este script prueba la conexión al endpoint SSE

Write-Host "=== Test SSE Connection ===" -ForegroundColor Cyan

# Get JWT token
Write-Host "`n1. Obteniendo JWT token..." -ForegroundColor Yellow
$body = @{code='test-sse-789'} | ConvertTo-Json
$authResponse = Invoke-RestMethod -Uri 'http://localhost:3000/auth/external/callback' -Method POST -Body $body -ContentType 'application/json'
$token = $authResponse.token
Write-Host "✓ Token obtenido: $($token.Substring(0, 50))..." -ForegroundColor Green

# Test SSE endpoint
Write-Host "`n2. Conectando a /events/stream (SSE)..." -ForegroundColor Yellow
Write-Host "   Presiona Ctrl+C para detener" -ForegroundColor Gray

try {
    $request = [System.Net.HttpWebRequest]::Create("http://localhost:3000/events/stream")
    $request.Headers.Add("Authorization", "Bearer $token")
    $request.Method = "GET"
    $request.Accept = "text/event-stream"
    
    $response = $request.GetResponse()
    $stream = $response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream)
    
    Write-Host "✓ Conectado! Esperando eventos..." -ForegroundColor Green
    Write-Host ""
    
    $lineCount = 0
    while ($true) {
        $line = $reader.ReadLine()
        if ($line) {
            $lineCount++
            $timestamp = Get-Date -Format "HH:mm:ss"
            Write-Host "[$timestamp] $line" -ForegroundColor Cyan
            
            # Detener después de recibir 10 líneas (incluye heartbeats)
            if ($lineCount -ge 10) {
                Write-Host "`n✓ Test completado: recibimos $lineCount mensajes SSE" -ForegroundColor Green
                break
            }
        }
    }
    
    $reader.Close()
    $stream.Close()
    $response.Close()
    
} catch {
    Write-Host "✗ Error: $_" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
}

Write-Host "`n=== Test Completado ===" -ForegroundColor Cyan
