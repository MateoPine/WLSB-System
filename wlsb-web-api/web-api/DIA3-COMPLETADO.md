# ✅ Sprint 1 - Día 3 - COMPLETADO

## 📋 Tareas Realizadas

### ✅ POST /bets → Forward a Core (HTTP sin JWS aún)
- [x] Endpoint POST /bets implementado
- [x] Requiere autenticación (middleware `authenticate`)
- [x] Rate limiting específico (20 apuestas/minuto por usuario)
- [x] Validaciones:
  - Campos requeridos: eventId, option, amount
  - Option válida: 'home', 'draw', 'away'
  - Amount positivo
- [x] Forward al Core API (HTTP sin JWS - se agregará en Sprint 2 Día 6)
- [x] Manejo de errores del Core
- [x] Logging estructurado de apuestas

### ✅ GET /wallet/balance/:email → Forward a Core
- [x] Endpoint GET /wallet/balance/:email implementado
- [x] Requiere autenticación
- [x] Forward al Core API
- [x] Manejo de errores del Core
- [x] Logging estructurado

### ✅ POST /wallet/load (recibe token, sin Payment aún)
- [x] Endpoint POST /wallet/load implementado
- [x] Requiere autenticación
- [x] Rate limiting específico (5 cargas/minuto por usuario)
- [x] Validaciones:
  - Campos requeridos: amount, paymentToken
  - Monto mínimo: $10
  - Monto máximo: $10,000
  - Amount positivo
- [x] Forward al Core API con token de pago
- [x] Timeout extendido (10 segundos) para operaciones de pago
- [x] Manejo de errores del Core
- [x] Logging estructurado de cargas

### ✅ Rate limiting básico (Redis)
- [x] Middleware de rate limiting implementado
- [x] Usa Redis para contadores (sliding window)
- [x] Expiración automática con TTL
- [x] Headers informativos:
  - `X-RateLimit-Limit`: Límite máximo
  - `X-RateLimit-Remaining`: Requests restantes
  - `X-RateLimit-Reset`: Timestamp de reset
- [x] Response 429 cuando se excede el límite
- [x] Logging de eventos de rate limiting
- [x] Fail-open en caso de error con Redis

#### Rate limits implementados:
- **General**: 100 req/min por IP
- **Bets**: 20 apuestas/min por usuario
- **Wallet Load**: 5 cargas/min por usuario
- **Auth**: 10 logins/min por IP

## 📁 Archivos Creados

```
src/
├── types/
│   └── bet.types.ts                  ✅ Tipos para bets y wallet
├── middlewares/
│   └── rateLimit.ts                  ✅ Middleware rate limiting
└── routes/
    ├── bets.ts                       ✅ Rutas de apuestas
    └── wallet.ts                     ✅ Rutas de wallet

TESTING-DIA3.md                       ✅ Guía de testing
```

## 🔧 Endpoints Implementados

### 1. POST /bets
**Realiza una apuesta** (requiere token + rate limit 20/min)

Request:
```json
{
  "eventId": "evt_123",
  "option": "home",
  "amount": 50
}
```

Response (cuando Core esté listo):
```json
{
  "success": true,
  "bet": {
    "betId": "bet_abc",
    "userId": "user_123",
    "eventId": "evt_123",
    "option": "home",
    "amount": 50,
    "potentialWin": 92.50,
    "oddValue": 1.85,
    "placedAt": "2025-11-01T14:30:00.000Z"
  }
}
```

### 2. GET /wallet/balance/:email
**Obtiene el saldo de una wallet** (requiere token)

Response (cuando Core esté listo):
```json
{
  "success": true,
  "balance": 150.00,
  "email": "user@example.com"
}
```

### 3. POST /wallet/load
**Carga dinero en la wallet** (requiere token + rate limit 5/min)

Request:
```json
{
  "amount": 100,
  "paymentToken": "tok_mock_abc123"
}
```

Response (cuando Core esté listo):
```json
{
  "success": true,
  "newBalance": 250.00,
  "transaction": {
    "transactionId": "txn_xyz",
    "amount": 100,
    "timestamp": "2025-11-01T14:35:00.000Z"
  }
}
```

## 🧪 Testing

### ⚠️ IMPORTANTE
El Core API (puerto 3001) NO está corriendo todavía (lo desarrolla Dev 1).

**Comportamiento esperado por ahora:**
- ✅ Endpoints responden correctamente
- ✅ Autenticación funciona
- ✅ Validaciones funcionan
- ✅ Rate limiting funciona
- ❌ Forward al Core falla con error 503 (ESTO ES NORMAL)

### Para probar:

1. **Iniciar servidor:**
```bash
npm run dev
```

2. **Seguir guía de testing:**
   Ver [TESTING-DIA3.md](./TESTING-DIA3.md) para tests completos

3. **Test rápido:**
```powershell
# Login
$body = '{"code":"test-dia3"}'
$authResponse = Invoke-RestMethod -Uri http://localhost:3000/auth/external/callback -Method POST -ContentType "application/json" -Body $body
$token = $authResponse.token

# Intentar apuesta (fallará porque Core no está)
$betBody = @{eventId = "evt_123"; option = "home"; amount = 50} | ConvertTo-Json
try {
    Invoke-RestMethod -Uri http://localhost:3000/bets -Method POST -ContentType "application/json" -Headers @{Authorization="Bearer $token"} -Body $betBody
} catch {
    Write-Host "Error esperado: Core no disponible"
    $_.ErrorDetails.Message
}
```

## 📊 Estructura de Rate Limiting en Redis

### Keys pattern:
```
rate:{prefix}:{identifier}:{window}
```

### Ejemplos:
```
rate:general:192.168.1.100:28450       # IP en ventana actual
rate:bets:user-123:28450               # Usuario haciendo bets
rate:wallet-load:user-456:28450        # Usuario cargando wallet
rate:auth:192.168.1.100:28450          # IP intentando login
```

### TTL:
- Se establece automáticamente al primer request de la ventana
- Expira cuando termina la ventana (60 segundos para todos)

### Verificación en Redis:
```bash
# Si tienes redis-cli o usando Docker
redis-cli KEYS rate:*
redis-cli GET rate:bets:user-123:28450
redis-cli TTL rate:bets:user-123:28450
```

## 🔄 Flujo de Apuesta (POST /bets)

```
1. Cliente → POST /bets + JWT token
2. Web API:
   - Middleware requestLogger: Agrega requestId
   - Middleware generalRateLimit: Verifica límite general (100/min)
   - Middleware authenticate: Verifica JWT y sesión
   - Middleware betsRateLimit: Verifica límite específico (20/min)
   - Validaciones: campos, tipos, valores
   - Forward a Core: POST /internal/bets
3. Core (cuando esté listo):
   - Verifica evento existe y está en vivo
   - Verifica saldo suficiente
   - Guarda apuesta en DB
   - Deduce saldo
   - Retorna apuesta creada
4. Web API → Cliente: Response del Core
```

## 📝 Logs Estructurados

### Bet placement:
```json
{
  "type": "bet",
  "action": "forward_to_core",
  "userId": "user-123",
  "eventId": "evt_456",
  "option": "home",
  "amount": 50,
  "requestId": "req-abc",
  "timestamp": "2025-11-01T14:30:00.000Z"
}
```

### Wallet load:
```json
{
  "type": "wallet",
  "action": "load",
  "userId": "user-123",
  "email": "user@example.com",
  "amount": 100,
  "hasPaymentToken": true,
  "requestId": "req-xyz",
  "timestamp": "2025-11-01T14:35:00.000Z"
}
```

### Rate limit blocked:
```json
{
  "type": "rate_limit",
  "action": "blocked",
  "identifier": "user-123",
  "prefix": "bets",
  "current": 21,
  "max": 20,
  "requestId": "req-def",
  "timestamp": "2025-11-01T14:36:00.000Z"
}
```

## 🎯 Entregables del Día 3 - Verificación

- [x] POST /bets implementado ✅
- [x] GET /wallet/balance/:email implementado ✅
- [x] POST /wallet/load implementado ✅
- [x] Rate limiting funcionando ✅
- [x] Validaciones de campos ✅
- [x] Forward al Core (intento, aunque falle) ✅
- [x] Manejo de errores ✅
- [x] Logging estructurado ✅
- [x] Headers de rate limit ✅

## 📊 Métricas del Día 3

- ✅ **Endpoints bets**: 2h
- ✅ **Endpoints wallet**: 2h
- ✅ **Rate limiting middleware**: 2h
- ✅ **Validaciones**: 1h
- ✅ **Testing + docs**: 1h

**Total**: 8h (según plan) ✅

## 🔄 Próximo Día (Día 4 - Cache + Payment Mock)

- [ ] Cache Redis: email:{email}, wallet:{userId}
- [ ] Payment Adapter mock básico
- [ ] Endpoint dev: POST /dev/payment/mock-token
- [ ] Tests: Generar token → cargar wallet

## 🔗 Integración Futura

**Sprint 1 Día 5**: Cuando Dev 1 complete el Core, estos endpoints funcionarán end-to-end.

**Sprint 2 Día 6**: Se agregará firma JWS en los forwards al Core para seguridad.

---

**Estado**: ✅ **COMPLETADO**
**Siguiente paso**: Día 4 - Cache + Payment Mock
