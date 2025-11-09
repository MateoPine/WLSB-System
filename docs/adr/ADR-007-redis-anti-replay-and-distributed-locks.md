# ADR-007: Redis para Anti-Replay Protection y Distributed Locks

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB enfrenta dos problemas de concurrencia en el procesamiento de eventos LSO:

### Problema 1: Replay Attacks
LSO Worker consume mensajes de RabbitMQ. Sin protección anti-replay:

```typescript
// Atacante reenvía mensaje válido ya procesado
const validJWS = "eyJhbGc...";  // Firma válida, JTI: abc-123

rabbitmq.publish('lso.incoming', { jws: validJWS });
rabbitmq.publish('lso.incoming', { jws: validJWS });  // ← Replay!
rabbitmq.publish('lso.incoming', { jws: validJWS });  // ← Replay!
```

**Consecuencia**: Evento se procesa múltiples veces, duplicando datos en MySQL.

### Problema 2: Race Conditions en Odds Update
Múltiples workers procesan eventos concurrentemente:

```
Worker 1: UPDATE odds SET home=2.10 WHERE eventId='evt-123'
Worker 2: UPDATE odds SET home=2.15 WHERE eventId='evt-123'  ← Race!
```

**Consecuencia**: Last-write-wins, odds incorrectas mostradas a usuarios.

### Requisitos

1. **Idempotencia**: Procesar mensaje con mismo JTI solo una vez
2. **TTL automático**: JTIs antiguos deben expirar (no llenar Redis)
3. **Atomicidad**: Lock acquisition debe ser atómico (no race conditions)
4. **Timeout**: Locks deben expirar si worker crashea
5. **Baja latencia**: <5ms para checks de anti-replay y locks

## Decisión

**Usar Redis para ambos casos con operaciones atómicas nativas**

### Componente 1: Anti-Replay Service

```typescript
class AntiReplayService {
  private keyPrefix = 'jti:lso-adapter:';
  private ttlSeconds = 3600;  // 1 hora

  async checkAndMark(jti: string): Promise<{ isNew: boolean }> {
    const key = `${this.keyPrefix}${jti}`;

    // SET NX (Set if Not eXists) - Atómico!
    const result = await redis.set(
      key,
      '1',
      'EX', this.ttlSeconds,
      'NX'  // Solo set si NO existe
    );

    return {
      isNew: result === 'OK'  // true si es primera vez
    };
  }
}
```

**Archivo**: `wlsb-core/src/services/antiReplayService.ts`

### Componente 2: Distributed Lock Service

```typescript
class DistributedLockService {
  private keyPrefix = 'lock:odds:';
  private lockTTL = 10;  // 10 segundos
  private maxRetries = 50;

  async acquireLock(eventId: string): Promise<string | null> {
    const lockKey = `${this.keyPrefix}${eventId}`;
    const lockValue = uuidv4();  // Unique per acquisition

    for (let i = 0; i < this.maxRetries; i++) {
      // SET NX EX - Atómico!
      const acquired = await redis.set(
        lockKey,
        lockValue,
        'EX', this.lockTTL,
        'NX'
      );

      if (acquired === 'OK') {
        return lockValue;  // Lock adquirido
      }

      // Wait 100ms antes de retry
      await sleep(100);
    }

    return null;  // Failed after retries
  }

  async releaseLock(eventId: string, lockValue: string): Promise<void> {
    const lockKey = `${this.keyPrefix}${eventId}`;

    // Lua script para atomic get-and-delete
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;

    await redis.eval(script, 1, lockKey, lockValue);
  }
}
```

**Archivo**: `wlsb-core/src/services/distributedLockService.ts`

### Uso en LSO Worker

```typescript
async function processEvent(event: Event, odds: Odds[]) {
  // 1. Anti-replay check
  const replayCheck = await antiReplayService.checkAndMark(jti);
  if (!replayCheck.isNew) {
    console.warn('⚠️ Replay attack detected');
    return;  // Skip processing
  }

  // 2. Acquire distributed lock
  const lockValue = await lockService.acquireLock(event.id);
  if (!lockValue) {
    throw new Error('Failed to acquire lock');
  }

  try {
    // 3. Critical section (solo 1 worker a la vez)
    await processOdds(event.id, odds);
  } finally {
    // 4. Always release lock
    await lockService.releaseLock(event.id, lockValue);
  }
}
```

## Alternativas Consideradas

### Alternativa 1: MySQL para Anti-Replay

```sql
CREATE TABLE processed_jtis (
  jti VARCHAR(255) PRIMARY KEY,
  processed_at TIMESTAMP
);

-- Check
SELECT * FROM processed_jtis WHERE jti = ?
-- Insert
INSERT INTO processed_jtis (jti) VALUES (?)
```

**Rechazada por**:
- ❌ **Sin TTL automático**: Requiere job de cleanup manual
- ❌ **Performance**: Query MySQL ~10-50ms vs Redis <5ms
- ❌ **Carga en MySQL**: Millones de JTIs impactan BD transaccional
- ❌ **Sin operaciones atómicas**: `SELECT` + `INSERT` no es atómico

### Alternativa 2: Base de Datos para Locks

```sql
CREATE TABLE locks (
  resource_id VARCHAR(255) PRIMARY KEY,
  lock_holder VARCHAR(255),
  acquired_at TIMESTAMP
);

-- Acquire
UPDATE locks
SET lock_holder = ?, acquired_at = NOW()
WHERE resource_id = ? AND lock_holder IS NULL
```

**Rechazada por**:
- ❌ **Sin TTL**: Locks quedan forever si worker crashea
- ❌ **Cleanup manual**: Requiere job para borrar locks antiguos
- ❌ **Latency alta**: UPDATE en MySQL ~20-100ms
- ❌ **Contención**: Lock table se vuelve bottleneck

## Consecuencias

### Positivas ✅

1. **Operaciones atómicas nativas**:
   - `SET NX EX` es atómico en Redis
   - No race conditions en anti-replay ni locks

2. **TTL automático**:
   - JTIs expiran después de 1 hora
   - Locks expiran después de 10 segundos (si worker crashea)
   - Sin cleanup manual

3. **Latencia mínima**:
   - Redis in-memory: <5ms por operación
   - No impacta performance de MySQL

4. **Escalabilidad**:
   - Múltiples workers pueden competir por locks
   - Anti-replay centralizado para todos los workers

5. **Persistencia AOF**:
   - Redis con append-only file (docker-compose)
   - JTIs sobreviven a restart de Redis

### Negativas ❌

1. **Memoria limitada**:
   - Redis almacena todo en RAM
   - TTL de 1 hora × 10k JTIs/hora = ~1MB
   - **Aceptable**: memoria no es problema para este volumen

2. **Redis como SPOF**:
   - Si Redis cae, anti-replay y locks fallan
   - **Mitigado**: Healthcheck en docker-compose, restart automático

3. **Locks pueden expirar prematuramente**:
   - Si procesamiento toma >10s, lock expira
   - **Mitigado**: TTL de 10s es suficiente (procesamiento ~1-2s)

4. **Sin persistencia en locks**:
   - Locks en Redis se pierden si Redis crashea
   - **Aceptable**: Locks son temporales por naturaleza

## Configuración

```yaml
# docker-compose.yml
redis:
  image: redis:7-alpine
  command: redis-server --appendonly yes  # Persistencia AOF
  volumes:
    - redis_data:/data

lso-worker:
  environment:
    REDIS_HOST: redis
    REDIS_PORT: 6379
    ANTI_REPLAY_TTL_SECONDS: 3600  # 1 hora
    LOCK_TTL_SECONDS: 10
    LOCK_MAX_RETRIES: 50
```

## Estructura de Datos en Redis

```
# Anti-Replay
Key: jti:lso-adapter:550e8400-e29b-41d4-a716-446655440000
Value: "1"
TTL: 3600 seconds

# Distributed Lock
Key: lock:odds:evt-12345
Value: "7c9e6679-7425-40de-944b-e07fc1f90ae7"  # lockValue (uuid)
TTL: 10 seconds
```

## Referencias

- [Redis Distributed Locks](https://redis.io/docs/manual/patterns/distributed-locks/)
- [Redlock Algorithm](https://redis.io/topics/distlock)
- [SET command with NX and EX options](https://redis.io/commands/set/)
- Código fuente:
  - `wlsb-core/src/services/antiReplayService.ts`
  - `wlsb-core/src/services/distributedLockService.ts`
  - `wlsb-core/src/workers/lsoWorker.ts`

## Notas

- Redis configurado con AOF (append-only file) para durabilidad
- Locks usan `lockValue` (uuid) para evitar liberar lock de otro worker
- Anti-replay TTL de 1 hora es conservador (eventos se procesan en ~5 minutos)

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
