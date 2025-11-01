# 🧪 Testing Día 3 - Endpoints principales

## Requisitos previos
- Redis corriendo
- Web API corriendo (`npm run dev`)
- **NOTA**: El Core API (puerto 3001) NO está corriendo todavía (lo hace Dev 1)
  - Por ahora, los endpoints devolverán error 503 "Core not available"
  - Esto es **normal y esperado** hasta que Dev 1 complete su parte

---

## 1️⃣ Test Rate Limiting General

### Verificar límite general (100 req/min):

```powershell
# Hacer muchas requests rápido
1..5 | ForEach-Object {
    $response = Invoke-WebRequest -Uri http://localhost:3000/health
    Write-Host "Request $($_): $($response.StatusCode)"
    Write-Host "X-RateLimit-Remaining: $($response.Headers['X-RateLimit-Remaining'])"
}
```

**Resultado esperado:**
- ✅ Primeras requests: 200 OK
- ✅ Headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- ✅ Si llegas a 100 requests: 429 Too Many Requests

---

## 2️⃣ Test POST /bets (requiere autenticación)

### Primero, hacer login:
```powershell
$body = '{"code":"test-bets-user"}'
$authResponse = Invoke-RestMethod -Uri http://localhost:3000/auth/external/callback -Method POST -ContentType "application/json" -Body $body
$token = $authResponse.token
Write-Host "Token obtenido: $token"
```

### Test 1: POST /bets sin token (debe fallar)
```powershell
try {
    $betBody = @{
        eventId = "evt_123"
        option = "home"
        amount = 50
    } | ConvertTo-Json

    Invoke-RestMethod -Uri http://localhost:3000/bets -Method POST -ContentType "application/json" -Body $betBody
} catch {
    Write-Host "Error (esperado): $($_.Exception.Response.StatusCode)"
    $_.ErrorDetails.Message
}
```

**Resultado esperado:**
- ✅ Status 401 Unauthorized
- ✅ Error: "No authorization header provided"

---

### Test 2: POST /bets con token válido
```powershell
$betBody = @{
    eventId = "evt_123"
    option = "home"
    amount = 50
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/bets `
        -Method POST `
        -ContentType "application/json" `
        -Headers @{Authorization="Bearer $token"} `
        -Body $betBody
} catch {
    Write-Host "Status: $($_.Exception.Response.StatusCode)"
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado (por ahora):**
- ✅ Status 503 Service Unavailable
- ✅ Error: "Failed to place bet" / "connect ECONNREFUSED 127.0.0.1:3001"
- ✅ Esto es NORMAL - El Core no está corriendo aún

**En los logs del servidor deberías ver:**
```json
{"type":"bet","action":"forward_to_core","userId":"...","eventId":"evt_123","option":"home","amount":50,...}
```

---

### Test 3: Validaciones de campos

#### Sin eventId:
```powershell
$betBody = @{
    option = "home"
    amount = 50
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/bets -Method POST -ContentType "application/json" -Headers @{Authorization="Bearer $token"} -Body $betBody
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado:**
- ✅ Status 400
- ✅ Error: "Missing required fields"

---

#### Option inválida:
```powershell
$betBody = @{
    eventId = "evt_123"
    option = "invalid"
    amount = 50
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/bets -Method POST -ContentType "application/json" -Headers @{Authorization="Bearer $token"} -Body $betBody
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado:**
- ✅ Status 400
- ✅ Error: "Invalid option"

---

#### Amount negativo:
```powershell
$betBody = @{
    eventId = "evt_123"
    option = "home"
    amount = -10
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/bets -Method POST -ContentType "application/json" -Headers @{Authorization="Bearer $token"} -Body $betBody
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado:**
- ✅ Status 400
- ✅ Error: "Invalid amount"

---

### Test 4: Rate Limiting de Bets (20/minuto)

```powershell
$token = $authResponse.token

1..25 | ForEach-Object {
    $betBody = @{
        eventId = "evt_$($_)"
        option = "home"
        amount = 10
    } | ConvertTo-Json

    try {
        $response = Invoke-WebRequest -Uri http://localhost:3000/bets `
            -Method POST `
            -ContentType "application/json" `
            -Headers @{Authorization="Bearer $token"} `
            -Body $betBody
        
        Write-Host "Bet $($_): $($response.StatusCode) - Remaining: $($response.Headers['X-RateLimit-Remaining'])"
    } catch {
        if ($_.Exception.Response.StatusCode -eq 429) {
            Write-Host "Bet $($_): RATE LIMITED (esperado después de 20)"
        } else {
            Write-Host "Bet $($_): $($_.Exception.Response.StatusCode)"
        }
    }
}
```

**Resultado esperado:**
- ✅ Primeras 20 requests: 503 (Core no disponible, pero pasa rate limit)
- ✅ Request 21+: 429 Too Many Requests

---

## 3️⃣ Test GET /wallet/balance/:email

### Test 1: Sin token (debe fallar)
```powershell
try {
    Invoke-RestMethod -Uri http://localhost:3000/wallet/balance/test@example.com
} catch {
    Write-Host "Error (esperado): $($_.Exception.Response.StatusCode)"
    $_.ErrorDetails.Message
}
```

**Resultado esperado:**
- ✅ Status 401 Unauthorized

---

### Test 2: Con token válido
```powershell
try {
    Invoke-RestMethod -Uri http://localhost:3000/wallet/balance/user_test-bets-user@example.com `
        -Headers @{Authorization="Bearer $token"}
} catch {
    Write-Host "Status: $($_.Exception.Response.StatusCode)"
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado (por ahora):**
- ✅ Status 503 Service Unavailable
- ✅ Error: "Failed to get wallet balance" / Core not available
- ✅ Esto es NORMAL

---

## 4️⃣ Test POST /wallet/load

### Test 1: Sin token (debe fallar)
```powershell
try {
    $loadBody = @{
        amount = 100
        paymentToken = "tok_mock_123"
    } | ConvertTo-Json

    Invoke-RestMethod -Uri http://localhost:3000/wallet/load -Method POST -ContentType "application/json" -Body $loadBody
} catch {
    Write-Host "Error (esperado): $($_.Exception.Response.StatusCode)"
}
```

**Resultado esperado:**
- ✅ Status 401 Unauthorized

---

### Test 2: Validaciones de campos

#### Monto muy bajo:
```powershell
$loadBody = @{
    amount = 5
    paymentToken = "tok_mock_123"
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/wallet/load `
        -Method POST `
        -ContentType "application/json" `
        -Headers @{Authorization="Bearer $token"} `
        -Body $loadBody
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado:**
- ✅ Status 400
- ✅ Error: "Amount too low" / "Minimum load amount is $10"

---

#### Monto muy alto:
```powershell
$loadBody = @{
    amount = 15000
    paymentToken = "tok_mock_123"
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri http://localhost:3000/wallet/load `
        -Method POST `
        -ContentType "application/json" `
        -Headers @{Authorization="Bearer $token"} `
        -Body $loadBody
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json
}
```

**Resultado esperado:**
- ✅ Status 400
- ✅ Error: "Amount too high" / "Maximum load amount is $10,000"

---

### Test 3: Rate Limiting Wallet Load (5/minuto)

```powershell
1..7 | ForEach-Object {
    $loadBody = @{
        amount = 100
        paymentToken = "tok_mock_$($_)"
    } | ConvertTo-Json

    try {
        $response = Invoke-WebRequest -Uri http://localhost:3000/wallet/load `
            -Method POST `
            -ContentType "application/json" `
            -Headers @{Authorization="Bearer $token"} `
            -Body $loadBody
        
        Write-Host "Load $($_): $($response.StatusCode) - Remaining: $($response.Headers['X-RateLimit-Remaining'])"
    } catch {
        if ($_.Exception.Response.StatusCode -eq 429) {
            Write-Host "Load $($_): RATE LIMITED (esperado después de 5)"
            ($_.ErrorDetails.Message | ConvertFrom-Json).retryAfter
        } else {
            Write-Host "Load $($_): $($_.Exception.Response.StatusCode)"
        }
    }
}
```

**Resultado esperado:**
- ✅ Primeras 5 requests: 503 (Core no disponible)
- ✅ Request 6+: 429 Too Many Requests
- ✅ Header `retryAfter: 60` segundos

---

## 5️⃣ Test Rate Limiting Auth (10/minuto)

```powershell
1..12 | ForEach-Object {
    $body = '{"code":"test-rate-' + $_ + '"}'
    
    try {
        $response = Invoke-WebRequest -Uri http://localhost:3000/auth/external/callback `
            -Method POST `
            -ContentType "application/json" `
            -Body $body
        
        Write-Host "Auth $($_): $($response.StatusCode) - Remaining: $($response.Headers['X-RateLimit-Remaining'])"
    } catch {
        if ($_.Exception.Response.StatusCode -eq 429) {
            Write-Host "Auth $($_): RATE LIMITED (esperado después de 10)"
        }
    }
}
```

**Resultado esperado:**
- ✅ Primeras 10 requests: 200 OK
- ✅ Request 11+: 429 Too Many Requests

---

## ✅ Checklist Día 3

- [ ] Rate limiting general funciona (100 req/min)
- [ ] POST /bets requiere autenticación
- [ ] POST /bets valida campos correctamente
- [ ] POST /bets tiene rate limit (20/min)
- [ ] GET /wallet/balance requiere autenticación
- [ ] POST /wallet/load requiere autenticación
- [ ] POST /wallet/load valida montos (min $10, max $10,000)
- [ ] POST /wallet/load tiene rate limit (5/min)
- [ ] Rate limiting auth funciona (10/min)
- [ ] Headers X-RateLimit-* presentes en responses

---

## 📊 Verificar Logs del Servidor

Durante los tests, deberías ver logs estructurados como:

```json
{"type":"bet","action":"forward_to_core","userId":"...","eventId":"evt_123",...}
{"type":"wallet","action":"get_balance","email":"...",...}
{"type":"wallet","action":"load","userId":"...","amount":100,...}
{"type":"rate_limit","action":"blocked","identifier":"...","prefix":"bets","current":21,"max":20,...}
```

---

## 🎯 Integración Futura (cuando Core esté listo)

Cuando Dev 1 complete el Core API (puerto 3001), estos endpoints deberían funcionar end-to-end:
- POST /bets → Apuesta guardada en DB
- GET /wallet/balance → Saldo real del usuario
- POST /wallet/load → Wallet recargada

**Por ahora, el objetivo es verificar:**
1. ✅ Autenticación funciona
2. ✅ Validaciones funcionan
3. ✅ Rate limiting funciona
4. ✅ Logs estructurados
5. ✅ Forward al Core se intenta (aunque falle por Core no disponible)
