# LSO Core Worker

Worker que consume mensajes firmados del **LSO Adapter** desde RabbitMQ, verifica las firmas JWS, previene replay attacks, y persiste eventos y odds en MySQL.

## 🏗️ Arquitectura

```
LSO Adapter (puerto 3001)
    │
    ├─ Firma mensajes con JWS (RS256)
    ├─ Expone JWKS en /.well-known/jwks.json
    └─ Publica a RabbitMQ queue: lso.incoming.queue
            │
            ▼
    LSO Core Worker (wlsb-core)
            │
            ├─ 1. Consume de cola RabbitMQ
            ├─ 2. Verifica firma JWS con JWKS del Adapter
            ├─ 3. Anti-replay check (JTI en Redis)
            ├─ 4. Distributed locks (Redis) para odds updates
            ├─ 5. Persiste en MySQL (eventos y odds)
            └─ 6. Publica a Outbox (audit trail)
```

## 📦 Servicios Implementados

### 1. **jwsVerificationService.ts**
- Fetches JWKS del LSO Adapter
- Cache de JWKS con TTL de 1 hora
- Verifica firma JWS (RS256)
- Retorna payload si válido

### 2. **antiReplayService.ts**
- Previene ataques de replay
- Usa Redis para trackear JTIs procesados
- TTL configurable (default: 3600s)
- `checkAndMark()` verifica y marca en una operación atómica

### 3. **distributedLockService.ts**
- Locks distribuidos usando Redis
- Previene race conditions al actualizar odds
- Lock TTL configurable (default: 10s)
- Reintentos automáticos con backoff

### 4. **processingService.ts**
- Procesa eventos y odds en transacciones MySQL
- Idempotencia: verifica eventos existentes por `external_id`
- Versionado optimista para odds
- Publica a Outbox para audit trail

## 🚀 Instalación

### 1. Instalar dependencias

```bash
cd wlsb-core
npm install
```

Esto instalará:
- `jose` (^5.2.0) - Verificación JWS/JWT
- `axios` (^1.6.2) - HTTP client para JWKS
- `ioredis` (^5.3.2) - Redis client

### 2. Configurar variables de entorno

Copiar `.env.example` a `.env` y ajustar:

```bash
# Redis
REDIS_HOST=localhost  # o "redis" en Docker
REDIS_PORT=6379

# RabbitMQ
RABBITMQ_URL=amqp://localhost:5672

# LSO Adapter
LSO_ADAPTER_URL=http://localhost:3001

# Worker
LSO_QUEUE_NAME=lso.incoming.queue
PREFETCH_COUNT=10

# Anti-Replay
ANTI_REPLAY_TTL_SECONDS=3600

# Locks
LOCK_TTL_SECONDS=10
LOCK_MAX_RETRIES=50

# Outbox
OUTBOX_ENABLED=true
```

## ▶️ Ejecutar Worker

### Modo desarrollo (con auto-reload)

```bash
npm run worker:dev
```

### Modo producción

```bash
# Compilar TypeScript
npm run build

# Ejecutar
npm run worker
```

## 📊 Flujo de Procesamiento

```
1. Mensaje llega a cola lso.incoming.queue
   ↓
2. Worker consume mensaje
   ↓
3. Verificar firma JWS
   ├─ Inválida → NACK sin requeue
   └─ Válida → Continuar
   ↓
4. Anti-replay check (JTI)
   ├─ Duplicado → ACK (no reprocesar)
   └─ Nuevo → Marcar como procesado
   ↓
5. Procesar eventos
   ├─ Verificar si existe (external_id)
   ├─ Crear evento en MySQL
   └─ Publicar a Outbox
   ↓
6. Procesar odds (con distributed locks)
   ├─ Buscar evento por external_id
   ├─ Actualizar o crear odds
   ├─ Incrementar versión (optimistic locking)
   └─ Publicar a Outbox
   ↓
7. ACK mensaje
```

## 🧪 Testing

### Publicar mensaje de prueba

Desde el **lso-adapter**:

```bash
npm run publish-to-queue
```

Esto:
1. Lee fixture JSON
2. Firma con JWS (clave privada)
3. Publica a `lso.incoming.queue`

### Verificar procesamiento

```bash
# Ver logs del worker
npm run worker:dev

# Verificar eventos en MySQL
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -e "SELECT * FROM events LIMIT 10;"

# Verificar odds
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -e "SELECT * FROM odds LIMIT 10;"

# Verificar JTIs en Redis
docker exec -it wlsb-redis redis-cli KEYS "jti:lso-adapter:*"

# Verificar outbox
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -e "SELECT * FROM outbox WHERE published_at IS NULL;"
```

## 🐳 Docker Integration

El worker se puede ejecutar en Docker junto con el stack WLSB:

```yaml
# docker-compose.yml
lso-worker:
  build: ./wlsb-core
  command: npm run worker
  depends_on:
    - mysql
    - redis
    - rabbitmq
  environment:
    MYSQL_HOST: mysql
    REDIS_HOST: redis
    RABBITMQ_URL: amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672
    LSO_ADAPTER_URL: http://lso-adapter:3001
  networks:
    - wlsb_network
```

## 🔒 Seguridad

### Anti-Replay Protection
- Cada mensaje tiene un JTI único
- JTIs se almacenan en Redis con TTL
- Mensajes duplicados se rechazan automáticamente

### Distributed Locks
- Previene race conditions en actualizaciones de odds
- Lock por evento: `lock:odds:{eventId}`
- Auto-release al finalizar transacción

### JWS Verification
- Verifica firma RS256 del Adapter
- JWKS se cachea 1 hora
- Mensajes con firma inválida se rechazan (NACK sin requeue)

## 📈 Monitoreo

### Estadísticas

```typescript
import ProcessingService from './services/processingService';

const stats = await processingService.getStats();
console.log(stats);
// {
//   totalEvents: 150,
//   totalOdds: 450,
//   unpublishedOutbox: 12
// }
```

### Health Checks

```bash
# Verificar conexiones
docker exec wlsb-core-worker npm run worker:health
```

## 🛑 Graceful Shutdown

El worker maneja señales `SIGTERM` y `SIGINT`:

```bash
# Detener worker
Ctrl+C  # o kill -TERM <pid>
```

Secuencia de shutdown:
1. Cerrar canal RabbitMQ (stop consuming)
2. Cerrar conexión MySQL
3. Cerrar conexión Redis
4. Exit code 0

## 🐛 Troubleshooting

### Worker no consume mensajes

```bash
# Verificar cola existe
docker exec wlsb-rabbitmq rabbitmqctl list_queues

# Verificar mensajes en cola
docker exec wlsb-rabbitmq rabbitmqctl list_queues name messages
```

### Error de firma JWS

```bash
# Verificar JWKS del adapter
curl http://localhost:3001/.well-known/jwks.json

# Limpiar cache de JWKS
jwsVerificationService.clearCache();
```

### Replay attack detectado

```bash
# Limpiar JTI de Redis (solo testing)
docker exec wlsb-redis redis-cli DEL "jti:lso-adapter:<jti>"
```

### Lock timeout

Aumentar `LOCK_MAX_RETRIES` en `.env`:

```bash
LOCK_MAX_RETRIES=100
LOCK_RETRY_DELAY_MS=100
```

## 📚 Referencias

- [jose (JWS/JWT library)](https://github.com/panva/jose)
- [ioredis](https://github.com/redis/ioredis)
- [amqplib](https://github.com/amqp-node/amqplib)
- [WLSB Architecture](../README.md)
