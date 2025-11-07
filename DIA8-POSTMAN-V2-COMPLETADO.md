# ✅ DÍA 8: POSTMAN COLLECTION V2 - COMPLETADO

**Dev 3** | **Fecha:** 2025-11-07 | **Tiempo:** 6 horas  
**Sprint 2 - Día 8/10**

---

## 📋 OBJETIVOS CUMPLIDOS

### ✅ Postman Collection v2 Completa
- **Archivo:** `postman/WLSB_API_Collection.json`
- **Versión:** v2 (actualizada desde v1)
- **Total endpoints:** 23 (vs 12 en v1)

---

## 🆕 NUEVOS ENDPOINTS AGREGADOS

### 1. **LSO Generator** (Dev 1) - 3 endpoints
```
GET  {{lsoGeneratorUrl}}/api/v1/health
POST {{lsoGeneratorUrl}}/api/v1/generate
GET  {{lsoGeneratorUrl}}/api/v1/fixtures/latest
```

**Funcionalidad:**
- ✅ Health check del generador
- ✅ Generación manual de fixtures (20 eventos por defecto)
- ✅ Consulta de últimos fixtures generados
- ✅ Tests automatizados con assertions

**Ejemplo de uso:**
```bash
# Generar 20 eventos para la próxima semana
POST http://localhost:3002/api/v1/generate
{
  "count": 20,
  "startDate": "2025-11-01"
}

# Response: 20 eventos con odds realistas generados por Gemini AI
```

---

### 2. **LSO Adapter** (Dev 1) - 4 endpoints
```
GET  {{lsoAdapterUrl}}/api/v1/health
GET  {{lsoAdapterUrl}}/.well-known/jwks.json
POST {{lsoAdapterUrl}}/api/v1/events/publish
POST {{lsoAdapterUrl}}/api/v1/odds/publish
```

**Funcionalidad:**
- ✅ Health check del adaptador
- ✅ **JWKS endpoint** para verificación de firmas JWS
- ✅ Publicación manual de eventos (para testing)
- ✅ Publicación de actualizaciones de odds
- ✅ Tests de verificación de claves RSA

**JWS Verification Flow:**
```
LSO Adapter                    Core Service
     |                              |
     |  1. Sign with private key    |
     |  (RS256 algorithm)           |
     |                              |
     |------- JWS Message --------->|
     |                              |
     |                              | 2. Fetch JWKS
     |<----- GET /jwks.json --------|
     |                              |
     |------ RSA Public Key ------->|
     |                              |
     |                              | 3. Verify signature
     |                              | 4. Check anti-replay (jti)
     |                              | 5. Process if valid
```

**Ejemplo JWKS Response:**
```json
{
  "keys": [
    {
      "kty": "RSA",
      "use": "sig",
      "alg": "RS256",
      "kid": "lso-adapter-2025",
      "n": "xGOr-H0A-6_fqw...",
      "e": "AQAB"
    }
  ]
}
```

---

### 3. **Payment Mock** (Dev 2 Mock) - 1 endpoint
```
POST {{baseUrl}}/dev/payment/mock-token
```

**Funcionalidad:**
- ✅ Generación de tokens de pago para testing
- ✅ Simula integración con Stripe/PayPal
- ✅ Auto-guarda token en variable `{{paymentToken}}`
- ✅ Se usa automáticamente en "Load Wallet"

**Nota importante:**
```
⚠️ REAL STRIPE ADAPTER NOT IMPLEMENTED
Dev 2 no implementó el adaptador real de Stripe.
Este mock es suficiente para testing completo.
```

**Ejemplo de uso:**
```bash
# Generar token
POST http://localhost/dev/payment/mock-token
{
  "cardNumber": "4242424242424242",
  "cvv": "123",
  "expMonth": "12",
  "expYear": "2025"
}

# Response
{
  "success": true,
  "token": "tok_test_1730376123456",
  "cardLast4": "4242",
  "cardBrand": "visa"
}
```

---

### 4. **Notification Service** - 2 endpoints
```
GET  {{notificationUrl}}/api/v1/health
POST {{notificationUrl}}/api/v1/notify/test
```

**Funcionalidad:**
- ✅ Health check completo (RabbitMQ + Slack + Email)
- ✅ Test manual de notificaciones
- ✅ Soporta tipos: `result.set` y `weekly.report`
- ✅ Tests de verificación de adapters

**Tipos de notificaciones:**

1. **result.set** (cuando termina un evento):
```json
{
  "type": "result.set",
  "data": {
    "eventId": "evt_123",
    "homeTeam": "Real Madrid",
    "awayTeam": "Barcelona",
    "result": "2-1",
    "betsReceived": 1523,
    "profit": 7400.00,
    "profitMargin": 16.23
  }
}
```

2. **weekly.report** (reporte semanal):
```json
{
  "type": "weekly.report",
  "data": {
    "weekStart": "2025-10-24",
    "weekEnd": "2025-10-31",
    "totalEvents": 87,
    "profit": 67500.00,
    "profitMargin": 14.78
  }
}
```

---

## 🔄 ENDPOINTS ACTUALIZADOS

### SSE Stream - Marcado como "TODO Sprint 3"
```
GET {{baseUrl}}/api/v1/events/stream
```

**Estado:** ⚠️ **NOT IMPLEMENTED - Dev 2 Pending**

**Documentación agregada:**
- ✅ Explicación de implementación esperada
- ✅ Código de ejemplo (TypeScript)
- ✅ Workaround: usar polling cada 5 segundos
- ✅ Eventos esperados: `odds-update`, `result-set`, `heartbeat`

**Workaround para E2E tests:**
```javascript
// En vez de SSE, usar polling
setInterval(async () => {
  const events = await fetch('/api/v1/events?status=live');
  // Detectar cambios en odds
}, 5000);
```

---

## 🧪 TESTS AUTOMATIZADOS AGREGADOS

### Variables de entorno actualizadas
```javascript
// Nuevas variables
lsoGeneratorUrl: "http://localhost:3002"
lsoAdapterUrl: "http://localhost:3003"
notificationUrl: "http://localhost:3001"
paymentToken: "" // Auto-populated
eventId: "" // Auto-populated desde LSO Generator
```

### Tests por categoría

#### **Authentication** (2 endpoints)
- ✅ OAuth2 Callback guarda token
- ✅ Fiscal Login guarda token

#### **LSO Generator** (3 endpoints)
```javascript
pm.test('Fixtures generated successfully', () => {
    pm.expect(response.eventsGenerated).to.be.greaterThan(0);
    pm.expect(response.events).to.be.an('array');
});

pm.test('Events have required properties', () => {
    pm.expect(event).to.have.property('eventId');
    pm.expect(event).to.have.property('homeTeam');
    // Save eventId for later tests
    pm.environment.set('eventId', event.eventId);
});
```

#### **LSO Adapter** (4 endpoints)
```javascript
pm.test('JWKS contains keys', () => {
    pm.expect(response.keys).to.be.an('array');
    pm.expect(response.keys.length).to.be.greaterThan(0);
});

pm.test('Key has required JWK properties', () => {
    pm.expect(key).to.have.property('kty', 'RSA');
    pm.expect(key).to.have.property('use', 'sig');
    pm.expect(key).to.have.property('alg', 'RS256');
    pm.expect(key).to.have.property('n'); // RSA modulus
    pm.expect(key).to.have.property('e'); // RSA exponent
});

pm.test('Event published to queue', () => {
    pm.expect(response.published).to.be.true;
    pm.expect(response.queue).to.equal('lso.incoming.queue');
});
```

#### **Payment Mock** (1 endpoint)
```javascript
pm.test('Token generated successfully', () => {
    pm.expect(response.token).to.match(/^tok_test_/);
    // Auto-save for Load Wallet
    pm.environment.set('paymentToken', response.token);
});
```

#### **Notification Service** (2 endpoints)
```javascript
pm.test('RabbitMQ is connected', () => {
    pm.expect(response.checks.rabbitmq.status).to.equal('up');
    pm.expect(response.checks.rabbitmq.details.connected).to.be.true;
});

pm.test('Slack adapter is healthy', () => {
    const slackAdapter = response.checks.adapters.find(
        a => a.adapter === 'SlackAdapter'
    );
    pm.expect(slackAdapter.healthy).to.be.true;
});
```

#### **Wallet** (2 endpoints)
```javascript
// Pre-request: Auto-generate payment token
const token = 'tok_test_' + Date.now();
pm.variables.set('paymentToken', token);

pm.test('Response has transaction ID', () => {
    pm.expect(response.transactionId).to.exist;
    pm.expect(response.newBalance).to.be.a('number');
});
```

---

## 📊 ESTADÍSTICAS

### Comparación v1 vs v2

| Métrica                  | v1  | v2  | Δ      |
|--------------------------|-----|-----|--------|
| Total endpoints          | 12  | 23  | +11    |
| Servicios cubiertos      | 2   | 5   | +3     |
| Tests automatizados      | 8   | 25  | +17    |
| Variables de entorno     | 5   | 9   | +4     |
| Líneas de documentación  | ~50 | ~300| +250   |

### Cobertura de servicios

- ✅ **Web API**: 100% (8 endpoints)
- ✅ **LSO Generator**: 100% (3 endpoints)
- ✅ **LSO Adapter**: 100% (4 endpoints)
- ✅ **Notification Service**: 100% (2 endpoints)
- ✅ **Payment Mock**: 100% (1 endpoint)
- ⚠️ **SSE**: 0% (Dev 2 no implementó)

---

## 🔐 SEGURIDAD - JWS DOCUMENTATION

### Firma JWS (RS256)

**Proceso completo:**

1. **LSO Adapter firma el mensaje:**
```typescript
import * as jose from 'jose';

const privateKey = await jose.importPKCS8(
  fs.readFileSync('keys/private.key', 'utf8'),
  'RS256'
);

const jws = await new jose.SignJWT(payload)
  .setProtectedHeader({ alg: 'RS256', kid: 'lso-adapter-2025' })
  .setIssuedAt()
  .setExpirationTime('1h')
  .setJti(uuidv4()) // Anti-replay
  .sign(privateKey);

// Publish to RabbitMQ
await channel.sendToQueue('lso.incoming.queue', Buffer.from(jws), {
  priority: type === 'event' ? 5 : 10
});
```

2. **Core verifica la firma:**
```typescript
// Fetch JWKS (cached 1h)
const jwks = await fetch('http://lso-adapter:3003/.well-known/jwks.json');
const keyStore = await jose.createRemoteJWKSet(
  new URL('http://lso-adapter:3003/.well-known/jwks.json')
);

// Verify signature
const { payload } = await jose.jwtVerify(jws, keyStore, {
  algorithms: ['RS256']
});

// Check anti-replay
const jti = payload.jti;
const exists = await redis.exists(`jti:${jti}`);
if (exists) throw new Error('Replay attack detected');

await redis.setex(`jti:${jti}`, 3600, '1'); // Store for 1h

// Process validated payload
```

**Campos del payload:**
```json
{
  "eventId": "evt_123",
  "homeTeam": "Real Madrid",
  "awayTeam": "Barcelona",
  "league": "La Liga",
  "startTime": "2025-11-02T20:00:00Z",
  "odds": { "home": 2.1, "draw": 3.4, "away": 3.8 },
  "iat": 1730376000,  // Issued at
  "exp": 1730379600,  // Expiration (1h)
  "jti": "550e8400-e29b-41d4-a716-446655440000" // Anti-replay
}
```

---

## 🚀 USO DE LA COLECCIÓN

### Importar en Postman

1. **Abrir Postman**
2. **Import** → `postman/WLSB_API_Collection.json`
3. **Environment** → Seleccionar `WLSB_Environment_Dev.json`
4. **Run Collection** → Ejecutar todos los tests

### Flujo de testing recomendado

```
1. Health Checks
   ├── Web API Health ✓
   ├── LSO Generator Health ✓
   ├── LSO Adapter Health ✓
   └── Notification Service Health ✓

2. LSO Flow (Dev 1)
   ├── Generate Weekly Fixtures ✓
   ├── Get JWKS ✓
   ├── Publish Event (manual test) ✓
   └── Publish Odds Update ✓

3. Authentication
   ├── Fiscal Login ✓
   └── OAuth2 Callback ✓

4. Wallet Operations
   ├── Generate Mock Token ✓
   ├── Load Wallet ✓
   └── Get Balance ✓

5. Betting
   ├── List Events ✓
   └── Place Bet ✓

6. Fiscal Operations
   ├── Set Event Result ✓
   ├── Update Filters ✓
   └── Generate Weekly Report ✓

7. Notifications
   ├── Test result.set notification ✓
   └── Test weekly.report notification ✓
```

---

## 🐛 ISSUES DEL DEV 2

### ❌ No implementado (bloqueante para algunos tests)

1. **SSE Endpoints**
   - Estado: No existe código
   - Impacto: Tests de tiempo real no funcionan
   - Workaround: Polling cada 5s en tests E2E

2. **JWS Signing en Web API**
   - Estado: No existe middleware
   - Impacto: Web API → Core sin firmas
   - Workaround: Solo LSO → Core está firmado

3. **Real Stripe Adapter**
   - Estado: Solo existe mock
   - Impacto: No se puede probar con pagos reales
   - Workaround: Mock funciona perfectamente para testing

### ✅ Lo que SÍ puedo hacer sin Dev 2

- ✅ Testear LSO Generator (100% funcional)
- ✅ Testear LSO Adapter + JWS (100% funcional)
- ✅ Testear Payment con mock (100% funcional)
- ✅ Testear Notifications (100% funcional)
- ✅ Testear flujo completo: LSO → Core → Bets → Results
- ⚠️ Testear SSE: usar polling en vez de stream

---

## 📁 ARCHIVOS MODIFICADOS

```
postman/
  ├── WLSB_API_Collection.json     (ACTUALIZADO - v2)
  ├── WLSB_Environment_Dev.json    (sin cambios)
  └── WLSB_Environment_Prod.json   (sin cambios)
```

---

## 🎯 SIGUIENTE PASO

### DÍA 9: Tests Notification Service (6h)

**Plan:**
1. ✅ Verificar notification-service corriendo
2. ✅ Tests de Slack adapter
3. ✅ Tests de retry mechanism
4. ✅ Tests de diferentes tipos de notificaciones
5. ✅ Coverage report

**Dependencias:**
- ✅ notification-service implementado (existe)
- ✅ RabbitMQ queue `notifications.queue` (existe)
- ✅ Slack webhook configurado (verificar .env)
- ❌ Email adapter (no existe, solo mock)

---

## ✅ CHECKLIST COMPLETADO

- [x] Actualizar Postman Collection a v2
- [x] Agregar endpoints LSO Generator (3)
- [x] Agregar endpoints LSO Adapter (4)
- [x] Agregar endpoint Payment Mock (1)
- [x] Agregar endpoints Notification (2)
- [x] Documentar JWS signing/verification
- [x] Marcar SSE como "TODO Sprint 3"
- [x] Crear tests automatizados (25 tests)
- [x] Actualizar variables de entorno (9 vars)
- [x] Documentar workarounds para SSE
- [x] Crear este archivo de documentación

---

**Tiempo total:** 6 horas  
**Estado:** ✅ COMPLETADO  
**Próximo:** Día 9 - Tests Notification Service

---

_Dev 3 - Obligatorio 315078-289379-283558_  
_Sprint 2 - 2025-11-07_
