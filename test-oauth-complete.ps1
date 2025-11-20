# Test completo del flujo OAuth2 con Google
# Valida autenticación, token JWT y funcionalidad del usuario

Write-Host "`n=== TEST OAUTH2 GOOGLE - FLUJO COMPLETO ===" -ForegroundColor Cyan
Write-Host "Este script valida todo el flujo de autenticación OAuth2`n" -ForegroundColor Gray

# El token obtenido del login OAuth (reemplazar con el token real)
$token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIzODhlOTA0OC0yYzNjLTQ0MmEtOWI5OS1iNTgwOGUwZjk1ZDUiLCJlbWFpbCI6InIuZG9uYWdyYW5kaS5zZWdyZWRvQGdtYWlsLmNvbSIsInJvbGUiOiJiZXR0b3IiLCJpYXQiOjE3NjM2MDc0MzEsImV4cCI6MTc2MzY5MzgzMSwiaXNzIjoid2xzYi13ZWItYXBpIn0.C4Zb-fPRyf64oceJeR5px2mtL6-l63PUXuZdni1LJgw"

$baseUrl = "http://localhost:3000"
$testsPassed = 0
$testsFailed = 0

# Test 1: Verificar información del usuario autenticado
Write-Host "`n[Test 1] Verificar información del usuario (GET /auth/me)" -ForegroundColor Yellow
try {
    $headers = @{
        "Authorization" = "Bearer $token"
        "Content-Type" = "application/json"
    }
    
    $response = Invoke-RestMethod -Uri "$baseUrl/auth/me" -Method Get -Headers $headers -ErrorAction Stop
    
    if ($response.success -and $response.user.email -eq "r.donagrandi.segredo@gmail.com" -and $response.user.role -eq "bettor") {
        Write-Host "✅ PASS: Usuario OAuth validado correctamente" -ForegroundColor Green
        Write-Host "   User ID: $($response.user.userId)" -ForegroundColor Gray
        Write-Host "   Email: $($response.user.email)" -ForegroundColor Gray
        Write-Host "   Role: $($response.user.role)" -ForegroundColor Gray
        $testsPassed++
    } else {
        Write-Host "❌ FAIL: Respuesta inesperada" -ForegroundColor Red
        Write-Host ($response | ConvertTo-Json) -ForegroundColor Gray
        $testsFailed++
    }
} catch {
    Write-Host "❌ FAIL: Error al verificar usuario - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}

# Test 2: Verificar wallet del usuario bettor
Write-Host "`n[Test 2] Verificar wallet del usuario bettor" -ForegroundColor Yellow
try {
    $headers = @{
        "Authorization" = "Bearer $token"
        "Content-Type" = "application/json"
    }
    
    $response = Invoke-RestMethod -Uri "$baseUrl/wallet" -Method Get -Headers $headers -ErrorAction Stop
    
    if ($response.success -and $response.wallet) {
        Write-Host "✅ PASS: Wallet encontrado para usuario OAuth" -ForegroundColor Green
        Write-Host "   Wallet ID: $($response.wallet.walletId)" -ForegroundColor Gray
        Write-Host "   Balance: `$$($response.wallet.balance)" -ForegroundColor Gray
        $testsPassed++
    } else {
        Write-Host "❌ FAIL: Wallet no encontrado" -ForegroundColor Red
        Write-Host ($response | ConvertTo-Json) -ForegroundColor Gray
        $testsFailed++
    }
} catch {
    Write-Host "❌ FAIL: Error al obtener wallet - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}

# Test 3: Verificar eventos disponibles
Write-Host "`n[Test 3] Consultar eventos disponibles para apuestas" -ForegroundColor Yellow
try {
    $headers = @{
        "Authorization" = "Bearer $token"
        "Content-Type" = "application/json"
    }
    
    $response = Invoke-RestMethod -Uri "$baseUrl/events" -Method Get -Headers $headers -ErrorAction Stop
    
    if ($response.success) {
        Write-Host "✅ PASS: Eventos consultados correctamente" -ForegroundColor Green
        Write-Host "   Total eventos: $($response.events.Count)" -ForegroundColor Gray
        if ($response.events.Count -gt 0) {
            Write-Host "   Primer evento: $($response.events[0].homeTeam) vs $($response.events[0].awayTeam)" -ForegroundColor Gray
        }
        $testsPassed++
    } else {
        Write-Host "❌ FAIL: Error al consultar eventos" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "❌ FAIL: Error en consulta de eventos - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}

# Test 4: Verificar que el token es válido y no ha expirado
Write-Host "`n[Test 4] Validar token JWT no expirado" -ForegroundColor Yellow
try {
    # Decodificar payload del JWT (solo para mostrar info, no verifica firma)
    $parts = $token.Split('.')
    $payload = $parts[1]
    # Agregar padding si es necesario
    while ($payload.Length % 4 -ne 0) {
        $payload += "="
    }
    $payloadJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($payload))
    $payloadObj = $payloadJson | ConvertFrom-Json
    
    $exp = [DateTimeOffset]::FromUnixTimeSeconds($payloadObj.exp).DateTime
    $now = [DateTime]::UtcNow
    
    if ($exp -gt $now) {
        $hoursRemaining = [math]::Round(($exp - $now).TotalHours, 2)
        Write-Host "✅ PASS: Token válido, expira en $hoursRemaining horas" -ForegroundColor Green
        Write-Host "   Expira: $exp UTC" -ForegroundColor Gray
        Write-Host "   Issued by: $($payloadObj.iss)" -ForegroundColor Gray
        $testsPassed++
    } else {
        Write-Host "❌ FAIL: Token expirado" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "❌ FAIL: Error al validar token - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}

# Test 5: Verificar sesión en Redis
Write-Host "`n[Test 5] Verificar sesión activa en Redis" -ForegroundColor Yellow
try {
    $userId = "388e9048-2c3c-442a-9b99-b5808e0f95d5"
    $sessionCheck = docker exec wlsb-redis redis-cli EXISTS "session:$userId"
    
    if ($sessionCheck -eq "1") {
        Write-Host "✅ PASS: Sesión encontrada en Redis" -ForegroundColor Green
        
        # Obtener datos de la sesión
        $sessionData = docker exec wlsb-redis redis-cli GET "session:$userId"
        Write-Host "   Session data: $sessionData" -ForegroundColor Gray
        $testsPassed++
    } else {
        Write-Host "❌ FAIL: Sesión no encontrada en Redis" -ForegroundColor Red
        $testsFailed++
    }
} catch {
    Write-Host "❌ FAIL: Error al verificar sesión - $($_.Exception.Message)" -ForegroundColor Red
    $testsFailed++
}

# Resumen
Write-Host "`n==================================" -ForegroundColor Cyan
Write-Host "RESUMEN DE TESTS" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Tests pasados: $testsPassed" -ForegroundColor Green
Write-Host "Tests fallidos: $testsFailed" -ForegroundColor Red
Write-Host "Total: $($testsPassed + $testsFailed)" -ForegroundColor White

if ($testsFailed -eq 0) {
    Write-Host "`n🎉 ¡TODOS LOS TESTS PASARON! OAuth2 funcionando correctamente" -ForegroundColor Green
    exit 0
} else {
    Write-Host "`n⚠️  Algunos tests fallaron" -ForegroundColor Yellow
    exit 1
}
