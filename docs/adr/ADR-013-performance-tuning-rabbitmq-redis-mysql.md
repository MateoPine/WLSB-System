# ADR-013: Performance Tuning - RabbitMQ, Redis y MySQL

## Estado
*Aceptado* - 2025-11-19

## Contexto

Con la implementación de réplicas del Core (ADR-012), el sistema ahora tiene:
- 2 réplicas del Core API
- 2 réplicas del LSO Worker
- Load balancing via Nginx y RabbitMQ

### Problema

Los valores por defecto de configuración no estaban optimizados para un ambiente con múltiples workers:

1. *RabbitMQ Prefetch = 10*: Un worker podía acaparar muchos mensajes
2. *Anti-replay TTL = 3600s*: Demasiado tiempo, consumo innecesario de memoria Redis
3. *Lock TTL = 10s*: Locks largos causaban esperas innecesarias
4. *Outbox interval = 5s*: Latencia alta en publicación de eventos
5. *Índices MySQL*: Faltaban índices para consultas por status

### Requisitos

- *Fair dispatch*: Distribuir mensajes equitativamente entre workers
- *Menor latencia*: Reducir tiempo de respuesta del sistema
- *Uso eficiente de recursos*: Menos memoria en Redis, menos locks
- *Queries optimizados*: Índices para consultas frecuentes

## Decisión

### 1. RabbitMQ Prefetch: 10 → 5

yaml
# docker-compose.yml
PREFETCH_COUNT: 5


*Justificación*:

Con prefetch=10 y 2 workers:

Worker 1: [msg1, msg2, msg3, msg4, msg5, msg6, msg7, msg8, msg9, msg10]
Worker 2: []  # Sin mensajes hasta que Worker 1 haga ACK


Con prefetch=5 y 2 workers:

Worker 1: [msg1, msg2, msg3, msg4, msg5]
Worker 2: [msg6, msg7, msg8, msg9, msg10]  # Distribución justa


*Trade-offs*:
- Mejor distribución de carga
- Failover más rápido (menos mensajes perdidos si worker muere)
- Ligeramente más round-trips al broker
- *Conclusión*: Beneficio > Costo para 2-4 workers

### 2. Anti-replay TTL: 3600s → 1800s

yaml
ANTI_REPLAY_TTL_SECONDS: 1800


*Justificación*:

El anti-replay guarda JTI (JWT ID) para prevenir replay attacks:
- JWS del LSO Adapter expira en 5 minutos
- TTL de 30 minutos = 6x el tiempo de expiración
- Suficiente margen para clock skew y retries

*Cálculo de memoria Redis*:

Antes: 3600s × 100 msg/min = 360,000 keys máximo
Después: 1800s × 100 msg/min = 180,000 keys máximo
Ahorro: 50% menos memoria en Redis


*Trade-offs*:
- 50% menos uso de memoria Redis
- Cleanup más rápido de keys expirados
- Menor ventana para detectar replays tardíos
- *Conclusión*: 30 min es más que suficiente para el caso de uso

### 3. Lock TTL: 10s → 5s

yaml
LOCK_TTL_SECONDS: 5


*Justificación*:

Los locks distribuidos protegen operaciones críticas:
- Actualización de odds
- Procesamiento de eventos duplicados

Operación típica: < 500ms

Con TTL=10s:
- Si un worker muere con lock, otros esperan hasta 10s
- Latencia máxima por lock = 10s

Con TTL=5s:
- Latencia máxima reducida a 5s
- Aún 10x el tiempo de operación típica

typescript
// distributedLockService.ts
this.lockTTL = parseInt(process.env.LOCK_TTL_SECONDS || '5', 10);


*Trade-offs*:
- Menor tiempo de espera si worker muere
- Detección más rápida de deadlocks
- Riesgo de lock expiration en operaciones lentas
- *Mitigación*: Operaciones > 5s deben renovar el lock

### 4. Lock Max Retries: 50 → 30

yaml
LOCK_MAX_RETRIES: 30


*Justificación*:

Con retry delay de 100ms:
- Antes: 50 × 100ms = 5s máximo de espera
- Después: 30 × 100ms = 3s máximo de espera

Combinado con Lock TTL de 5s, el sistema falla rápido si hay contención excesiva.

### 5. Outbox Interval: 5000ms → 3000ms

typescript
// outboxPublisher.ts
private intervalMs: number = parseInt(process.env.OUTBOX_INTERVAL_MS || '3000', 10);


*Justificación*:

El Outbox Pattern garantiza at-least-once delivery:


Transacción → Outbox table → Publisher → RabbitMQ


Latencia de publicación:
- Antes: 0-5000ms (promedio 2500ms)
- Después: 0-3000ms (promedio 1500ms)

*Mejora*: 40% reducción en latencia promedio de eventos

*Trade-offs*:
- Eventos publicados más rápido
- Mejor experiencia de usuario (notificaciones más rápidas)
- Más queries a la tabla outbox
- *Conclusión*: Impacto en DB mínimo con índice en published_at

### 6. Índices MySQL Adicionales

typescript
// Bet.ts
indexes: [
  { fields: ['user_id', 'event_id'] },     // Existente
  { fields: ['user_id', 'status'] },       // NUEVO
  { fields: ['event_id', 'status'] },      // NUEVO
  { fields: ['placed_at'] }                // Existente
]


*Justificación*:

Consultas frecuentes que se benefician:

sql
-- Bets pendientes de un usuario
SELECT * FROM bets WHERE user_id = ? AND status = 'pending';

-- Bets de un evento para liquidación
SELECT * FROM bets WHERE event_id = ? AND status = 'pending';


Sin índice: Full table scan
Con índice: Index seek (O(log n))

*Trade-offs*:
- Consultas 10-100x más rápidas
- Más espacio en disco para índices
- Inserts ligeramente más lentos
- *Conclusión*: Lecturas > Escrituras en este caso de uso

## Configuración Final

yaml
# docker-compose.yml - lso-worker
environment:
  # Worker Configuration (Performance Tuned - Sprint 17)
  PREFETCH_COUNT: 5
  ANTI_REPLAY_TTL_SECONDS: 1800
  LOCK_TTL_SECONDS: 5
  LOCK_MAX_RETRIES: 30
  OUTBOX_ENABLED: true
  OUTBOX_INTERVAL_MS: 3000


*Nota importante*: Los valores por defecto en el código (distributedLockService.ts, antiReplayService.ts) permanecen conservadores (LOCK_TTL=10s, LOCK_MAX_RETRIES=50, ANTI_REPLAY_TTL=3600s) para entornos de desarrollo local. Los valores optimizados arriba se aplican en producción via docker-compose.yml y son resultado del tuning de Sprint 17.

## Métricas Esperadas

| Métrica | Antes | Después | Mejora |
|---------|-------|---------|--------|
| Latencia eventos | ~2500ms | ~1500ms | 40% |
| Memoria Redis (anti-replay) | ~360K keys | ~180K keys | 50% |
| Lock wait time (worst case) | 5s | 3s | 40% |
| Message distribution fairness | 50% | 90%+ | 80% |

## Alternativas Consideradas

### Alternativa 1: Prefetch = 1

*Rechazada*: Demasiados round-trips al broker, throughput bajo.

### Alternativa 2: Anti-replay TTL = 300s (5 min)

*Rechazada*: Muy cerca del tiempo de expiración del JWS, riesgo de falsos negativos con clock skew.

### Alternativa 3: Outbox con triggers en lugar de polling

*Rechazada*: Mayor complejidad, dependencia de features específicos de MySQL.

## Consecuencias

### Positivas

1. *Mejor distribución de carga*: Workers procesan cantidades similares
2. *Menor latencia*: Eventos publicados 40% más rápido
3. *Uso eficiente de Redis*: 50% menos memoria
4. *Failover más rápido*: Locks y mensajes se liberan antes
5. *Queries optimizados*: Índices para consultas frecuentes

### Negativas

1. *Más configuración*: Variables de entorno adicionales
   - *Mitigación*: Valores por defecto sensatos
2. *Tuning específico*: Valores óptimos dependen de la carga
   - *Mitigación*: Monitoreo y ajuste iterativo

## Monitoreo Recomendado

bash
# RabbitMQ - Ver distribución de mensajes
curl -u user:pass http://localhost:15672/api/queues/%2F/lso.incoming.queue | jq '.consumer_details'

# Redis - Ver uso de memoria
redis-cli INFO memory | grep used_memory_human

# MySQL - Ver uso de índices
EXPLAIN SELECT * FROM bets WHERE user_id = 'x' AND status = 'pending';


## Referencias

- [RabbitMQ Consumer Prefetch](https://www.rabbitmq.com/consumer-prefetch.html)
- [Redis Memory Optimization](https://redis.io/docs/management/optimization/memory-optimization/)
- [MySQL Index Best Practices](https://dev.mysql.com/doc/refman/8.0/en/optimization-indexes.html)
- ADR-012: Nginx + Docker Replicas
- Código fuente:
  - docker-compose.yml (líneas 479-485)
  - wlsb-core/src/workers/outboxPublisher.ts
  - wlsb-core/src/models/Bet.ts

---

*Última actualización*: 2025-11-19
*Autor*: Equipo WLSB
*Estado*: Aceptado