# Test combinado: SSE + Publish RabbitMQ
Write-Host "=== Test SSE + RabbitMQ (Manual) ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "INSTRUCCIONES:" -ForegroundColor Yellow
Write-Host "1. Este script conectará a SSE y esperará 60 segundos" -ForegroundColor White
Write-Host "2. En OTRA terminal, ejecuta: .\test-rabbit-publish.ps1" -ForegroundColor White
Write-Host "3. Deberías ver el mensaje de odds-update aparecer aquí" -ForegroundColor White
Write-Host ""
Read-Host "Presiona ENTER para conectar a SSE"

# Obtener token
Write-Host "Obteniendo JWT token..." -ForegroundColor Yellow
$body = @{ code='test-manual-sse-rabbit' } | ConvertTo-Json
$response = Invoke-RestMethod -Uri 'http://localhost:3000/auth/external/callback' -Method POST -Body $body -ContentType 'application/json'
$token = $response.token
Write-Host "Token obtenido!" -ForegroundColor Green
Write-Host ""

# Conectar SSE
Write-Host "Conectando a /events/stream (esperará 60s)..." -ForegroundColor Yellow
Write-Host "Ahora ejecuta en otra terminal: .\test-rabbit-publish.ps1" -ForegroundColor Cyan
Write-Host "" 

$request = [System.Net.HttpWebRequest]::Create("http://localhost:3000/events/stream")
$request.Method = "GET"
$request.Headers.Add("Authorization", "Bearer $token")
$request.Timeout = 65000

try {
    $response = $request.GetResponse()
    $stream = $response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream)
    
    $messageCount = 0
    $maxMessages = 20
    
    while ($messageCount -lt $maxMessages) {
        if ($reader.EndOfStream) { break }
        
        $line = $reader.ReadLine()
        if ($line) {
            $timestamp = Get-Date -Format "HH:mm:ss"
            Write-Host "[$timestamp] $line" -ForegroundColor White
            $messageCount++
        }
    }
    
    $reader.Close()
    $response.Close()
    
    Write-Host ""
    Write-Host "Test completado: recibimos $messageCount mensajes SSE" -ForegroundColor Green
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}
