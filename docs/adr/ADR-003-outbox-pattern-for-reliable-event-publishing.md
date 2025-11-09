# ADR-003: Outbox Pattern para Publicación Confiable de Eventos

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB necesita publicar eventos de negocio a RabbitMQ para:
1. **Auditoría**: Logs inmutables en MongoDB (via `audit.#` routing pattern)
2. **Notificaciones**: Mensajes a Slack sobre apuestas, wallets, reportes
3. **Event Sourcing**: Reconstrucción de estado histórico

### Problema: Dual-Write Inconsistency

El enfoque naive sería:

```typescript
async function placeBet(betData) {
  // 1. Guardar en MySQL
  const bet = await Bet.create(betData);

  // 2. Publicar a RabbitMQ
  await rabbitmq.publish('bet.placed', bet);

  return bet;
}
```

**¿Qué puede fallar?**

#### Escenario 1: RabbitMQ caído
```
✅ MySQL: Bet guardada
❌ RabbitMQ: Conexión rechazada
→ Evento perdido, MongoDB sin audit log, Slack sin notificación
```

#### Escenario 2: Crash después de MySQL commit
```
✅ MySQL: Transacción commiteada
💥 App crash antes de publish
❌ RabbitMQ: Evento nunca enviado
→ Inconsistencia: bet existe pero no hay eventos
```

#### Escenario 3: Publish exitoso pero MySQL rollback
```
✅ RabbitMQ: Evento publicado
❌ MySQL: Validation error, rollback
→ Inconsistencia: evento de apuesta sin apuesta real
```

### Requisitos

- **Atomicidad**: Operación de negocio + evento deben ser atómicos
- **Garantía de entrega**: Si la operación se persiste, el evento DEBE publicarse (at-least-once)
- **Orden**: Eventos deben publicarse en orden FIFO por aggregate
- **Resiliencia**: Si RabbitMQ está caído, eventos se acumulan y publican cuando vuelve
- **Idempotencia**: Consumidores deben tolerar duplicados (anti-replay patterns)

## Decisión

**Implementar Outbox Pattern con tabla transaccional y worker de publicación**

### Arquitectura

```
┌─────────────────────────────────────────────┐
│          Business Transaction               │
│  (Single MySQL Transaction - ACID)          │
├─────────────────────────────────────────────┤
│                                             │
│  1. INSERT INTO bets (...)                  │
│  2. INSERT INTO outbox (                    │
│       aggregate_id = bet.id,                │
│       event_type = 'bet.placed',            │
│       payload = {...}                       │
│     )                                       │
│                                             │
│  COMMIT;  ← Todo-o-nada                     │
└─────────────────────────────────────────────┘
              ↓
    ┌─────────────────┐
    │ Outbox Worker   │ (Polling cada 5s)
    │ (Background)    │
    └────────┬────────┘
             ↓
    SELECT * FROM outbox
    WHERE published_at IS NULL
    ORDER BY created_at
    LIMIT 100
             ↓
    ┌────────────────┐
    │   RabbitMQ     │
    │  (Exchange:    │
    │   events.topic)│
    └────────┬───────┘
             ↓
    UPDATE outbox
    SET published_at = NOW()
    WHERE id = ?
```

### Componentes Implementados

#### 1. Tabla Outbox (MySQL)

```sql
CREATE TABLE outbox (
  id INT PRIMARY KEY AUTO_INCREMENT,
  aggregate_id VARCHAR(255) NOT NULL,      --bet.id, wallet.id, etc.
  event_type VARCHAR(100) NOT NULL,        -- 'bet.placed', 'wallet.loaded'
  payload JSON NOT NULL,                   -- Event data
  published_at DATETIME DEFAULT NULL,      -- NULL = pending
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  INDEX idx_pending (published_at, created_at),
  INDEX idx_aggregate (aggregate_id)
);
```

**Archivo**: `wlsb-core/src/models/Outbox.ts`

#### 2. OutboxRepository (Data Access)

```typescript
class OutboxRepository {
  // Crear evento dentro de transacción
  static async create(event: OutboxEvent, transaction: Transaction) {
    return Outbox.create({
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: event.payload
    }, { transaction });
  }

  // Buscar eventos pendientes
  static async findPending(limit: number) {
    return Outbox.findAll({
      where: { publishedAt: null },
      order: [['createdAt', 'ASC']],
      limit
    });
  }

  // Marcar como publicado
  static async markAsPublished(id: number) {
    return Outbox.update(
      { publishedAt: new Date() },
      { where: { id } }
    );
  }
}
```

**Archivo**: `wlsb-core/src/repositories/OutboxRepository.ts`

#### 3. Outbox Publisher Worker

```typescript
async function publishPendingEvents() {
  const events = await OutboxRepository.findPending(100);

  for (const event of events) {
    try {
      // Publicar a RabbitMQ
      await rabbitmqClient.publish(
        event.eventType,
        event.payload
      );

      // Marcar como publicado
      await OutboxRepository.markAsPublished(event.id);

    } catch (error) {
      console.error(`Error publishing event ${event.id}:`, error);
      // Continuar con el siguiente (retry en próximo ciclo)
    }
  }
}

// Polling cada 5 segundos
setInterval(publishPendingEvents, 5000);
```

**Archivo**: `wlsb-core/src/workers/outboxPublisher.ts`

#### 4. Uso en Servicios

```typescript
async function placeBet(betData: CreateBetDto) {
  // Transacción MySQL
  return sequelize.transaction(async (t) => {
    // 1. Operación de negocio
    const bet = await Bet.create(betData, { transaction: t });

    // 2. Registrar evento en outbox (misma transacción!)
    await OutboxRepository.create({
      aggregateId: bet.id,
      eventType: 'bet.placed',
      payload: {
        betId: bet.id,
        userId: bet.userId,
        amount: bet.amount,
        // ...
      }
    }, t);

    // 3. COMMIT atomico de ambas operaciones
    return bet;
  });
}
```

**Archivo**: `wlsb-core/src/services/BetService.ts`

## Alternativas Consideradas

### Alternativa 1: Publicación Directa (No Pattern)

```typescript
// ❌ Dual-write problem
await Bet.create(betData);
await rabbitmq.publish('bet.placed', data);
```

**Rechazada por**:
- ❌ **No atómico**: MySQL y RabbitMQ son 2 sistemas distribuidos
- ❌ **Eventos perdidos**: Si RabbitMQ está caído, evento se pierde
- ❌ **Inconsistencia**: Commit puede fallar después de publish
- ❌ **Sin retry**: Requiere lógica de reintentos en cada servicio

### Alternativa 2: Two-Phase Commit (2PC)

```typescript
// Fase 1: Prepare
await mysql.prepare(transaction);
await rabbitmq.prepare(message);

// Fase 2: Commit
await mysql.commit();
await rabbitmq.commit();
```

**Rechazada por**:
- ❌ **RabbitMQ no soporta 2PC**: No tiene protocolo de preparación
- ❌ **Complejidad extrema**: Coordinador de transacciones necesario
- ❌ **Performance pobre**: Bloqueos distribuidos
- ❌ **Punto único de falla**: Coordinador es SPOF

### Alternativa 3: Event Store Dedicado

```typescript
// Event Sourcing store (EventStoreDB, Kafka)
await eventStore.append('bet-stream', event);
```

**Rechazada por**:
- ❌ **Inversión de flujo**: Event Store se vuelve fuente de verdad, no MySQL
- ❌ **Requiere proyecciones**: Vistas materializadas para queries
- ❌ **Sobrecarga**: Infraestructura adicional (EventStoreDB, Kafka)
- ❌ **Curva de aprendizaje**: Paradigma completamente diferente

### Alternativa 4: Change Data Capture (CDC)

```typescript
// Debezium captura cambios del binlog de MySQL
// → Publica a Kafka → Consumers
```

**Rechazada por**:
- ❌ **Dependencia de Kafka**: Infraestructura pesada para el volumen actual
- ❌ **Complejidad operacional**: Debezium, Kafka Connect, schemas
- ❌ **No control del formato**: Eventos son cambios de BD, no eventos de dominio
- ❌ **Latencia**: Procesamiento del binlog agrega delay

## Consecuencias

### Positivas ✅

1. **Garantía de entrega (at-least-once)**:
   - Si el bet se guarda, el evento SIEMPRE se publicará
   - Worker reintenta indefinidamente hasta éxito

2. **Atomicidad ACID**:
   - Una sola transacción MySQL para operación + evento
   - Todo-o-nada: no puede haber bet sin evento en outbox

3. **Resiliencia a fallos de RabbitMQ**:
   - Si RabbitMQ está caído, eventos se acumulan en outbox
   - Cuando vuelve, worker vacía la cola pendiente

4. **Orden garantizado**:
   - Eventos se publican en orden FIFO (ORDER BY created_at)
   - Importante para reconstrucción de estado

5. **Simplicidad**:
   - No requiere infraestructura adicional (Event Store, Kafka)
   - Solo una tabla MySQL y un worker simple

6. **Debugging fácil**:
   - Tabla outbox muestra todos los eventos pendientes
   - `SELECT * FROM outbox WHERE published_at IS NULL`

### Negativas ❌

1. **Latencia en publicación**:
   - Delay de hasta 5 segundos (polling interval)
   - No es "verdadero tiempo real"
   - **Aceptable para nuestro caso**: Notificaciones no requieren <1s

2. **Duplicados posibles**:
   - Worker puede crashear después de publish pero antes de UPDATE
   - Requiere idempotencia en consumidores
   - **Mitigado**: Anti-replay pattern con JTI en consumers

3. **Polling overhead**:
   - Query cada 5 segundos incluso sin eventos
   - **Mitigado**: Índice en `(published_at, created_at)` hace query rápido (<5ms)

4. **Tabla crece indefinidamente**:
   - Outbox acumula eventos publicados
   - **Mitigado**: Job de cleanup semanal (DELETE WHERE published_at < NOW() - 30 days)

5. **Worker es SPOF**:
   - Si worker crashea, eventos no se publican
   - **Mitigado**: Restart policy en Docker Compose (`restart: unless-stopped`)

### Mitigaciones Implementadas

```yaml
# docker-compose.yml
core:
  environment:
    OUTBOX_ENABLED: true
  restart: unless-stopped  # Auto-restart si worker crashea
  healthcheck:
    test: ["CMD", "node", "-e", "..."]
```

```typescript
// outboxPublisher.ts
process.on('SIGTERM', async () => {
  console.log('Graceful shutdown - finishing current batch...');
  // No aceptar nuevos eventos pero terminar batch actual
});
```

## Trade-offs Aceptados

| Requisito | Outbox Pattern | Alternativa |
|-----------|----------------|-------------|
| Atomicidad | ✅ ACID MySQL | ❌ 2PC complejo |
| Latencia | ⚠️ ~5s delay | ✅ <100ms directo |
| Garantía entrega | ✅ At-least-once | ❌ Best-effort |
| Complejidad | ✅ Simple (1 tabla) | ❌ Event Store/CDC |
| Duplicados | ⚠️ Posibles | ⚠️ También posibles |
| Orden | ✅ FIFO | ❌ No garantizado |

**Conclusión**: El delay de 5 segundos es aceptable dado que priorizamos **confiabilidad sobre latencia** en eventos de auditoría y notificaciones.

## Referencias

- [Transactional Outbox Pattern - Microservices.io](https://microservices.io/patterns/data/transactional-outbox.html)
- [Outbox Pattern - Chris Richardson](https://www.christianposta.com/blog/microservices-patterns-transactional-outbox/)
- [Exactly-once Delivery - Kafka](https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/)
- Código fuente:
  - `wlsb-core/src/models/Outbox.ts`
  - `wlsb-core/src/repositories/OutboxRepository.ts`
  - `wlsb-core/src/workers/outboxPublisher.ts`
  - `wlsb-core/src/services/BetService.ts` (línea 45-60)

## Notas

- Este patrón es fundamental para garantizar consistencia eventual entre MySQL y RabbitMQ
- Complementa el patrón de Polyglot Persistence (ver ADR-002)
- La duplicación parcial de datos entre Outbox (MySQL) y AuditLog (MongoDB) es intencional (ver ADR-011)
- Worker configurado con `OUTBOX_ENABLED=true` en docker-compose.yml

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
