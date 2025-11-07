# Tests LSO Flow - Día 7 (8h)

## 📋 Descripción

Suite completa de tests de integración para el flujo LSO (Live Sports Odds), incluyendo:
- Tests de publicación de eventos y persistencia en MySQL
- Tests de actualización de odds con cache Redis
- Tests de verificación JWS (firma digital)
- Tests de detección de replay attacks

## 🗂️ Archivos Creados

### `tests/integration/lsoFlow.test.ts`
**Propósito**: Tests end-to-end del flujo completo LSO → Core

**Cobertura**:
- ✅ LSO publica evento → Core guarda → MySQL
- ✅ LSO publica odds → Core actualiza → cache Redis
- ✅ JWS inválido → rechazado por Core
- ✅ Replay attack → detectado por anti-replay
- ✅ Flujo completo integrado

**Test Suites**:
1. **LSO publica evento → MySQL** (4 tests)
2. **LSO publica odds → Redis** (5 tests)
3. **JWS inválido → rechazado** (6 tests)
4. **Replay attack → detectado** (6 tests)
5. **Integration: Complete LSO Flow** (1 test)

**Total**: 22 tests

## 🚀 Ejecutar Tests

### Pre-requisitos

Asegurarse de que MySQL y Redis estén corriendo:

```bash
docker-compose up -d mysql redis
```

### Ejecutar todos los tests de LSO

```bash
cd wlsb-core
npm test -- lsoFlow.test.ts
```

### Ejecutar con cobertura

```bash
npm test -- lsoFlow.test.ts --coverage
```

### Ejecutar tests específicos

```bash
# Solo eventos → MySQL
npm test -- lsoFlow.test.ts -t "LSO publica evento"

# Solo odds → Redis
npm test -- lsoFlow.test.ts -t "LSO publica odds"

# Solo JWS
npm test -- lsoFlow.test.ts -t "JWS inválido"

# Solo replay attacks
npm test -- lsoFlow.test.ts -t "Replay attack"
```

## 📊 Escenarios de Test

### Test 1: LSO publica evento → Core guarda → MySQL

```typescript
// Simular evento del LSO Adapter
const lsoEvent = {
  id: 'evt_lso_001',
  league: 'Premier League',
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  startTime: new Date().toISOString(),
  status: EventStatus.PENDING,
  sport: 'football',
  country: 'England'
};

// Procesar con Core
const result = await processingService.processEvent(lsoEvent);

// Verificar
expect(result.success).toBe(true);

// Verificar en MySQL
const savedEvent = await Event.findOne({
  where: { external_id: 'evt_lso_001' }
});
expect(savedEvent).toBeDefined();
```

**Verifica**:
- ✅ Evento es guardado en MySQL
- ✅ No hay duplicados (idempotencia)
- ✅ Batch processing funciona
- ✅ Filtros de eventos aplican correctamente

### Test 2: LSO publica odds → Core actualiza → cache Redis

```typescript
// Crear evento primero
const event = await Event.create({
  external_id: 'evt_odds_test',
  league: 'Test League',
  home_team: 'Team A',
  away_team: 'Team B',
  start_time: new Date(),
  status: EventStatus.LIVE
});

// Publicar odds
const lsoOdds = {
  eventId: 'evt_odds_test',
  home: 2.50,
  draw: 3.20,
  away: 2.80
};

const result = await processingService.processOdds(lsoOdds);

// Verificar
expect(result.success).toBe(true);

const savedOdds = await Odds.findOne({
  where: { event_id: event.id }
});
expect(savedOdds.home).toBe(2.50);
```

**Verifica**:
- ✅ Odds guardados en MySQL
- ✅ Updates no crean duplicados
- ✅ Distributed locks previenen race conditions
- ✅ Maneja eventos inexistentes gracefully

### Test 3: JWS inválido → rechazado por Core

```typescript
// JWS con firma inválida
const invalidJWS = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...invalid_signature';

const result = await jwsVerificationService.verify(invalidJWS);

// Verificar rechazo
expect(result.valid).toBe(false);
expect(result.error).toBeDefined();
```

**Verifica**:
- ✅ Firma inválida es rechazada
- ✅ Algoritmo incorrecto es rechazado
- ✅ Tokens expirados son rechazados
- ✅ JWS válidos son aceptados
- ✅ JWKS fetch failures se manejan

### Test 4: Replay attack → detectado por anti-replay

```typescript
const jti = 'jti_replay_test_001';

// Primera vez: OK
const check1 = await antiReplayService.checkAndMark(jti);
expect(check1.isNew).toBe(true);

// Segunda vez: Replay attack
const check2 = await antiReplayService.checkAndMark(jti);
expect(check2.isNew).toBe(false);
expect(check2.reason).toBe('JTI already processed');
```

**Verifica**:
- ✅ Replay attacks son detectados
- ✅ JTI guardado en Redis con TTL
- ✅ Mismo JTI permitido después de expirar
- ✅ Concurrent replay attempts manejados
- ✅ Múltiples JTIs independientes

## 🧪 Estructura de Tests

```
LSO Flow Integration Tests
├── Test 1: LSO publica evento → MySQL
│   ├── should process LSO event and save to MySQL
│   ├── should not duplicate events with same external_id
│   ├── should handle multiple events in batch
│   └── should filter events that do not pass criteria
├── Test 2: LSO publica odds → Redis
│   ├── should process odds and update MySQL
│   ├── should update existing odds (not create duplicates)
│   ├── should use distributed locks
│   ├── should handle odds for non-existent event
│   └── should process multiple odds updates in sequence
├── Test 3: JWS inválido → rechazado
│   ├── should reject JWS with invalid signature
│   ├── should reject JWS with wrong algorithm
│   ├── should reject expired JWS tokens
│   ├── should reject JWS without JTI claim
│   ├── should accept valid JWS with correct signature
│   └── should handle JWKS fetch failures
├── Test 4: Replay attack → detectado
│   ├── should detect and reject replay attacks
│   ├── should store JTI in Redis with TTL
│   ├── should allow same JTI after TTL expires
│   ├── should handle concurrent replay attempts
│   ├── should track multiple different JTIs
│   └── should integrate with JWS verification
└── Integration: Complete LSO Flow
    └── should handle complete LSO message
```

## 🔐 Seguridad Implementada

### 1. JWS Verification (RS256)
- Verificación de firma digital con claves RSA
- JWKS cache con TTL de 1 hora
- Soporte para rotación de claves
- Rechazo de algoritmos incorrectos

### 2. Anti-Replay Protection
- JTI tracking en Redis
- TTL configurable (default: 3600s)
- Detección de mensajes duplicados
- Soporte para concurrencia

### 3. Distributed Locks
- Prevención de race conditions en odds updates
- Lock por evento: `lock:odds:{eventId}`
- TTL de 10 segundos
- Auto-release al finalizar

## 📈 Cobertura de Código

### Esperado

- **ProcessingService**: 95%+
- **JWSVerificationService**: 100%
- **AntiReplayService**: 100%
- **DistributedLockService**: 90%+

### Servicios Testeados

```
✅ processingService.processEvent()
✅ processingService.processOdds()
✅ processingService.processEventsBatch()
✅ jwsVerificationService.verify()
✅ antiReplayService.checkAndMark()
✅ lockService (indirect via processOdds)
```

## 🔍 Verificar Tests

### 1. Ejecutar tests

```bash
npm test -- lsoFlow.test.ts

# Output esperado:
# PASS  tests/integration/lsoFlow.test.ts (18.456s)
#   LSO Flow Integration Tests
#     Test 1: LSO publica evento → MySQL
#       ✓ should process LSO event and save to MySQL (234ms)
#       ✓ should not duplicate events (189ms)
#       ... (20 more)
# 
# Tests: 22 passed, 22 total
```

### 2. Verificar en MySQL

```bash
# Después de tests, verificar datos
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core_test \
  -e "SELECT external_id, home_team, away_team FROM events LIMIT 10;"
```

### 3. Verificar en Redis

```bash
# Ver JTIs procesados
docker exec -it wlsb-redis redis-cli KEYS "jti:lso-adapter:*"

# Ver locks activos (debería estar vacío después de tests)
docker exec -it wlsb-redis redis-cli KEYS "lock:odds:*"
```

## 🐛 Troubleshooting

### Redis no conecta

```bash
# Verificar Redis
docker-compose ps redis
docker-compose restart redis

# Test de conexión
docker exec -it wlsb-redis redis-cli ping
```

### JWKS fetch falla

```bash
# Los tests mockeian JWKS, pero si falla:
# Verificar que LSO Adapter esté corriendo
docker-compose ps lso-adapter

# O ajustar mock en test
jest.spyOn(jwsVerificationService, 'fetchJWKS').mockResolvedValue([publicJWK]);
```

### Locks no se liberan

```bash
# Limpiar locks manualmente
docker exec -it wlsb-redis redis-cli --scan --pattern "lock:odds:*" | \
  xargs docker exec -i wlsb-redis redis-cli DEL
```

## 📝 Notas Importantes

1. **Tests usan claves RSA generadas**: Los tests generan claves RSA en runtime con `jose.generateKeyPair()`.

2. **JWKS es mockeado**: Los tests no llaman al LSO Adapter real, sino que mockean el JWKS endpoint.

3. **Redis es real**: Los tests usan Redis real (no mock) para garantizar que anti-replay y locks funcionen.

4. **Cleanup automático**: `beforeEach` limpia JTIs y locks entre tests.

5. **TTL en Redis**: Los JTIs expiran en 3600s (1 hora) por defecto.

## 🎯 Integración con Día 6

Los tests del Día 7 complementan los del Día 6:

| Día 6 (LoadWallet) | Día 7 (LSO Flow) |
|-------------------|------------------|
| Payment processing | Event processing |
| Idempotency en payments | Idempotency en eventos |
| Mock Payment Adapter | Mock JWS signing |
| Transaction rollback | Distributed locks |
| Outbox pattern | Anti-replay pattern |

## 🚀 Próximos Pasos

Para Sprint 2 - Día 8:

- [ ] Tests de SSE (Server-Sent Events)
- [ ] Tests de broadcast de odds updates
- [ ] Tests de integración Web API → Core
- [ ] Tests de RabbitMQ → Web API flow

## 📚 Referencias

- [JWS Specification (RFC 7515)](https://datatracker.ietf.org/doc/html/rfc7515)
- [Jose Library Documentation](https://github.com/panva/jose)
- [Redis Distributed Locks](https://redis.io/docs/manual/patterns/distributed-locks/)
- [LSO Worker Documentation](../../src/workers/lsoWorker.ts)

---

**Desarrollado**: Sprint 2 - Día 7  
**Estado**: ✅ Completado  
**Tests Totales**: 22  
**Cobertura Esperada**: 95%+
