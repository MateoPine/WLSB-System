# 🧪 Testing - Día 4: Cache + Payment Mock

## ⚙️ Prerequisitos

El servidor debe estar corriendo:
```bash
cd web-api
npm run dev
```

## 📋 Tests del Día 4

### Test 1: GET /dev/info - Información de endpoints dev

```powershell
Write-Host "`n=== TEST 1: Dev Info ===" -ForegroundColor Cyan
Invoke-RestMethod -Uri http://localhost:3000/dev/info -Method GET | ConvertTo-Json -Depth 4
```

**Resultado esperado:**
- Status: 200 OK
- Lista de endpoints dev disponibles
- Ejemplo de uso de mock-token

---

### Test 2: POST /dev/payment/mock-token - Generar token válido

```powershell
Write-Host "`n=== TEST 2: Generar Token Mock (Visa) ===" -ForegroundColor Cyan
$tokenBody = @{
    cardNumber = "4532015112830366"
    expiryMonth = 12
    expiryYear = 2026
} | ConvertTo-Json

$tokenResponse = Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
$tokenResponse | ConvertTo-Json
$global:paymentToken = $tokenResponse.token
Write-Host "`nToken guardado: $global:paymentToken" -ForegroundColor Green
```

**Resultado esperado:**
```json
{
  "success": true,
  "token": "tok_mock_1730471234567_abc123",
  "cardLast4": "0366",
  "brand": "Visa",
  "expiresAt": "2025-11-01T16:30:00.000Z",
  "message": "Mock payment token generated successfully (for testing only)",
  "timestamp": "2025-11-01T15:30:00.000Z"
}
```

---

### Test 3: POST /dev/payment/mock-token - Validación de campos

#### 3a. Sin cardNumber

```powershell
Write-Host "`n=== TEST 3a: Sin cardNumber ===" -ForegroundColor Cyan
try {
    $tokenBody = @{
        expiryMonth = 12
        expiryYear = 2026
    } | ConvertTo-Json
    Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
} catch {
    Write-Host "Error esperado:" -ForegroundColor Yellow
    $_.ErrorDetails.Message
}
```

#### 3b. Mes inválido

```powershell
Write-Host "`n=== TEST 3b: Mes inválido ===" -ForegroundColor Cyan
try {
    $tokenBody = @{
        cardNumber = "4532015112830366"
        expiryMonth = 13
        expiryYear = 2026
    } | ConvertTo-Json
    Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
} catch {
    Write-Host "Error esperado:" -ForegroundColor Yellow
    $_.ErrorDetails.Message
}
```

#### 3c. Año expirado

```powershell
Write-Host "`n=== TEST 3c: Año expirado ===" -ForegroundColor Cyan
try {
    $tokenBody = @{
        cardNumber = "4532015112830366"
        expiryMonth = 12
        expiryYear = 2020
    } | ConvertTo-Json
    Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
} catch {
    Write-Host "Error esperado:" -ForegroundColor Yellow
    $_.ErrorDetails.Message
}
```

---

### Test 4: Diferentes marcas de tarjetas

#### 4a. Visa (empieza con 4)

```powershell
Write-Host "`n=== TEST 4a: Visa ===" -ForegroundColor Cyan
$tokenBody = @{
    cardNumber = "4111111111111111"
    expiryMonth = 12
    expiryYear = 2026
} | ConvertTo-Json
$response = Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
Write-Host "Brand: $($response.brand)" -ForegroundColor Green
```

#### 4b. Mastercard (51-55)

```powershell
Write-Host "`n=== TEST 4b: Mastercard ===" -ForegroundColor Cyan
$tokenBody = @{
    cardNumber = "5425233430109903"
    expiryMonth = 12
    expiryYear = 2026
} | ConvertTo-Json
$response = Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
Write-Host "Brand: $($response.brand)" -ForegroundColor Green
```

#### 4c. American Express (34 o 37)

```powershell
Write-Host "`n=== TEST 4c: American Express ===" -ForegroundColor Cyan
$tokenBody = @{
    cardNumber = "378282246310005"
    expiryMonth = 12
    expiryYear = 2026
} | ConvertTo-Json
$response = Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
Write-Host "Brand: $($response.brand)" -ForegroundColor Green
```

---

### Test 5: Flujo completo - Generar token → Cargar wallet

```powershell
Write-Host "`n=== TEST 5: Flujo Completo ===" -ForegroundColor Cyan

# 1. Login
Write-Host "`n1. Login..." -ForegroundColor Yellow
$authBody = '{"code":"test-dia4"}'
$authResponse = Invoke-RestMethod -Uri http://localhost:3000/auth/external/callback -Method POST -ContentType "application/json" -Body $authBody
$token = $authResponse.token
Write-Host "   Token obtenido ✓" -ForegroundColor Green

# 2. Generar payment token
Write-Host "`n2. Generar payment token..." -ForegroundColor Yellow
$tokenBody = @{
    cardNumber = "4532015112830366"
    expiryMonth = 12
    expiryYear = 2026
} | ConvertTo-Json
$tokenResponse = Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody
$paymentToken = $tokenResponse.token
Write-Host "   Payment token: $($tokenResponse.cardLast4) ($($tokenResponse.brand)) ✓" -ForegroundColor Green

# 3. Cargar wallet (fallará porque Core no está, pero valida el token)
Write-Host "`n3. Intentar cargar wallet..." -ForegroundColor Yellow
try {
    $loadBody = @{
        amount = 100
        paymentToken = $paymentToken
    } | ConvertTo-Json
    $loadResponse = Invoke-RestMethod -Uri http://localhost:3000/wallet/load -Method POST -ContentType "application/json" -Headers @{Authorization="Bearer $token"} -Body $loadBody
    Write-Host "   Wallet cargada exitosamente ✓" -ForegroundColor Green
    $loadResponse | ConvertTo-Json
} catch {
    Write-Host "   Error esperado (Core no disponible):" -ForegroundColor Yellow
    $_.ErrorDetails.Message | ConvertFrom-Json | Format-List
}
```

**Resultado esperado:**
1. Login exitoso ✓
2. Payment token generado ✓
3. Error ECONNREFUSED del Core (normal, Core no está implementado aún)

---

### Test 6: Cache - Verificar keys en Redis

Si tienes redis-cli instalado o Docker con Redis, puedes verificar las keys de cache:

```powershell
# Listar todas las keys de cache
Write-Host "`n=== TEST 6: Verificar keys en Redis ===" -ForegroundColor Cyan
Write-Host "Conectar a Redis y ejecutar:" -ForegroundColor Yellow
Write-Host "  KEYS email:*"
Write-Host "  KEYS wallet:*"
Write-Host "  KEYS session:*"
```

**Keys esperadas:**
- `email:user_test-dia4@example.com` → userId (TTL: 1h)
- `wallet:{userId}` → balance (TTL: 5min)
- `session:{userId}` → session data (TTL: 24h)

---

### Test 7: Cache Hit vs Cache Miss

```powershell
Write-Host "`n=== TEST 7: Cache Performance ===" -ForegroundColor Cyan

# Login
$authBody = '{"code":"cache-test"}'
$authResponse = Invoke-RestMethod -Uri http://localhost:3000/auth/external/callback -Method POST -ContentType "application/json" -Body $authBody
$token = $authResponse.token
$email = $authResponse.user.email

Write-Host "`n1. Primera llamada (Cache MISS)..." -ForegroundColor Yellow
$start = Get-Date
try {
    Invoke-RestMethod -Uri "http://localhost:3000/wallet/balance/$email" -Method GET -Headers @{Authorization="Bearer $token"}
} catch {
    $elapsed1 = ((Get-Date) - $start).TotalMilliseconds
    Write-Host "   Tiempo: $elapsed1 ms (esperado: falla por Core)" -ForegroundColor Yellow
}

Write-Host "`n2. Segunda llamada (Cache HIT potencial)..." -ForegroundColor Yellow
$start = Get-Date
try {
    Invoke-RestMethod -Uri "http://localhost:3000/wallet/balance/$email" -Method GET -Headers @{Authorization="Bearer $token"}
} catch {
    $elapsed2 = ((Get-Date) - $start).TotalMilliseconds
    Write-Host "   Tiempo: $elapsed2 ms" -ForegroundColor Yellow
}

Write-Host "`nComparación:" -ForegroundColor Cyan
Write-Host "  Primera: $elapsed1 ms"
Write-Host "  Segunda: $elapsed2 ms"
```

---

### Test 8: Rate Limiting en /dev/payment/mock-token

```powershell
Write-Host "`n=== TEST 8: Rate Limit en Dev Endpoint ===" -ForegroundColor Cyan
Write-Host "Nota: /dev endpoints NO tienen rate limit específico, usan el general (100/min)" -ForegroundColor Yellow

$count = 0
for ($i=1; $i -le 10; $i++) {
    try {
        $tokenBody = @{
            cardNumber = "411111111111111$i"
            expiryMonth = 12
            expiryYear = 2026
        } | ConvertTo-Json
        Invoke-RestMethod -Uri http://localhost:3000/dev/payment/mock-token -Method POST -ContentType "application/json" -Body $tokenBody | Out-Null
        $count++
    } catch {
        Write-Host "Request #$i - Error: $($_.Exception.Response.StatusCode)" -ForegroundColor Red
    }
}
Write-Host "`nTokens generados: $count/10" -ForegroundColor Cyan
```

---

## 📊 Resumen de Funcionalidades del Día 4

### ✅ Cache Service
- Cache de `email:{email}` → userId (TTL: 1h)
- Cache de `wallet:{userId}` → balance (TTL: 5min)
- Invalidación automática en transacciones
- Logs estructurados de cache hits/misses

### ✅ Payment Adapter Mock
- Generación de tokens de pago mock
- Validación de tarjetas (número, expiración)
- Detección de marca (Visa, Mastercard, Amex, Discover)
- Simulación de procesamiento con latencia
- Simulación de fallos aleatorios (5%)

### ✅ Endpoint Dev
- `POST /dev/payment/mock-token` - Genera tokens para testing
- `GET /dev/info` - Documentación de endpoints dev
- Protección: Solo disponible en desarrollo/test
- Sin rate limiting específico (usa el general)

### ✅ Integración
- Wallet endpoints usan cache para reducir carga al Core
- Cache invalidado automáticamente en cargas
- Forward al Core con tokens de pago
- Logging completo de operaciones

---

## 🎯 Comportamiento Esperado

Debido a que el **Core API no está implementado** (responsabilidad de Dev 1):

✅ **Funcionan correctamente:**
- Generación de tokens mock
- Validaciones de tarjetas
- Detección de marcas
- Cache de Redis (set/get/invalidate)
- Rate limiting
- Autenticación

❌ **Fallan con ECONNREFUSED (esperado):**
- `GET /wallet/balance/:email` → Core no responde
- `POST /wallet/load` → Core no responde

Cuando Dev 1 complete el Core, estos endpoints funcionarán end-to-end.

---

## 🔄 Próximo Paso (Día 5)

Docker Compose unificado con:
- Core API (Dev 1)
- Web API (Dev 2)
- Redis
- MySQL
- Nginx
- Health checks
