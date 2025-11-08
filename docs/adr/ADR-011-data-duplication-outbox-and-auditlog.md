# ADR-011: Duplicación Parcial de Datos entre Outbox y AuditLog

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB utiliza dos mecanismos para tracking de eventos:

### 1. Tabla Outbox (MySQL)
**Propósito**: Garantizar publicación confiable de eventos a RabbitMQ (Outbox Pattern)

```sql
CREATE TABLE outbox (
  id INT PRIMARY KEY AUTO_INCREMENT,
  aggregate_id VARCHAR(255) NOT NULL,     -- bet.id, wallet.id
  event_type VARCHAR(100) NOT NULL,       -- 'bet.placed', 'wallet.loaded'
  payload JSON NOT NULL,                  -- Event data
  published_at DATETIME DEFAULT NULL,     -- NULL = pending
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Características**:
- Transaccional con operaciones de negocio (misma transacción MySQL)
- Polling por worker cada 5 segundos
- Marcado como `published_at` después de publicar
- Lifecycle: Crear → Publicar → Cleanup (después de 30 días)

### 2. Colección AuditLog (MongoDB)
**Propósito**: Event Sourcing para auditoría inmutable y reconstrucción de estado

```javascript
{
  _id: ObjectId,
  eventType: "bet.placed",
  aggregateId: "bet-12345",
  aggregateType: "Bet",
  data: { /* full bet data */ },
  metadata: { ip, userAgent },
  actor: { id, email },
  timestamp: ISODate
}
```

**Características**:
- Schema flexible (Mongoose)
- Inmutable (no se modifican, solo se agregan)
- Indexado por timestamp, eventType, aggregateId
- Lifecycle: Persist forever (o retention policy de años)

### El Problema: Aparente Duplicación

Cuando se crea una apuesta:

```typescript
// 1. MySQL Transaction
await sequelize.transaction(async (t) => {
  // Operación de negocio
  const bet = await Bet.create(betData, { transaction: t });

  // Outbox entry (MySQL)
  await Outbox.create({
    aggregateId: bet.id,
    eventType: 'bet.placed',
    payload: { betId: bet.id, amount: bet.amount, ... }
  }, { transaction: t });
});

// 2. Outbox Publisher Worker (polling)
const events = await Outbox.findPending();
await rabbitmq.publish('audit.bet.placed', events[0].payload);
await Outbox.markAsPublished(events[0].id);

// 3. Audit Worker (consume RabbitMQ)
rabbitmq.consume('audit.#', async (msg) => {
  await AuditLog.create({
    eventType: msg.routingKey,
    aggregateId: msg.content.betId,
    data: msg.content,
    timestamp: new Date()
  });
});
```

**Resultado**: Mismo evento en 2 lugares:
- Outbox (MySQL) → `{ aggregate_id: bet-123, event_type: 'bet.placed', payload: {...}, published_at: '2025-11-07 10:00' }`
- AuditLog (MongoDB) → `{ eventType: 'bet.placed', aggregateId: 'bet-123', data: {...}, timestamp: ISODate('2025-11-07T10:00:00Z') }`

### ¿Por qué esto parece problemático?

**Preocupaciones típicas**:
1. Almacenamiento duplicado
2. Inconsistencia si uno falla
3. Complejidad de mantener 2 sistemas
4. Confusión sobre cuál es "source of truth"

## Decisión

**Aceptar la duplicación parcial como necesaria - ambos sistemas tienen propósitos distintos**

### Justificación: Diferentes Responsabilidades

| Característica | Outbox (MySQL) | AuditLog (MongoDB) |
|----------------|----------------|-------------------|
| **Propósito** | Delivery guarantee | Event sourcing |
| **Duración** | Temporal (~30 días) | Permanente (años) |
| **Modificable** | Sí (`published_at`) | No (inmutable) |
| **Transaccional** | Sí (con operación de negocio) | No (async) |
| **Performance** | Polling worker | Real-time streaming |
| **Query pattern** | `WHERE published_at IS NULL` | Time-series queries |
| **Schema** | Rígido (SQL) | Flexible (JSON) |
| **Eliminable** | Sí (cleanup job) | No (compliance) |

### Analogía: Email Sent Items vs Email Archive

```
Outbox = "Sent Items" (Gmail)
  - Mensajes pendientes de enviar
  - Se marcan como enviados
  - Se pueden borrar después de X días

AuditLog = "Email Archive" (Compliance)
  - Copia inmutable de todos los emails
  - Para auditoría legal
  - Retención de 7 años
```

Nadie dice que "Sent Items duplica Email Archive" - son **diferentes sistemas con diferentes propósitos**.

## Alternativas Consideradas

### Alternativa 1: Solo Outbox (Sin MongoDB)

```typescript
// No AuditLog, solo Outbox
await Outbox.create(event);
// Consultas de auditoría directo desde Outbox
const history = await Outbox.findAll({
  where: { aggregateId: 'bet-123' },
  order: [['created_at', 'DESC']]
});
```

**Rechazada por**:
- ❌ **Outbox se limpia**: Eventos antiguos se borran después de 30 días
- ❌ **Performance**: MySQL no optimizado para time-series queries
- ❌ **Schema rígido**: No puedes evolucionar eventos fácilmente
- ❌ **No inmutable**: `published_at` se modifica, no es event sourcing verdadero

### Alternativa 2: Solo AuditLog (Sin Outbox)

```typescript
// Publicar directo a RabbitMQ, sin Outbox
await sequelize.transaction(async (t) => {
  const bet = await Bet.create(betData, { transaction: t });
  await rabbitmq.publish('audit.bet.placed', bet);  // ← Problema!
});
```

**Rechazada por**:
- ❌ **Dual-write problem**: No hay atomicidad entre MySQL y RabbitMQ
- ❌ **Eventos perdidos**: Si RabbitMQ está caído, evento nunca llega a MongoDB
- ❌ **No retry**: Sin Outbox, no hay worker que reintente publicar
- ❌ **Ver ADR-003**: Outbox Pattern es necesario para garantías de entrega

### Alternativa 3: Outbox en MongoDB (En lugar de MySQL)

```javascript
// Outbox como colección MongoDB
await session.withTransaction(async () => {
  await Bet.create(betData);
  await OutboxMongo.create({
    aggregateId: bet.id,
    eventType: 'bet.placed',
    published: false
  });
});
```

**Rechazada por**:
- ❌ **Transacciones distribuidas**: Bet está en MySQL, Outbox en MongoDB (2 sistemas!)
- ❌ **Outbox debe estar en misma BD**: Patrón require atomicidad con operación de negocio
- ❌ **Complejidad extrema**: Saga pattern requerido para consistencia

## Consecuencias

### Positivas ✅

1. **Separation of Concerns perfecto**:
   - Outbox: Delivery mechanism
   - AuditLog: Immutable history

2. **Cada sistema optimizado para su caso**:
   - Outbox: Transaccional, polling, cleanup automático
   - AuditLog: Time-series, inmutable, retention largo

3. **Resiliencia**:
   - Si MongoDB cae, Outbox sigue funcionando
   - Eventos se acumulan en Outbox y publican cuando MongoDB vuelve

4. **Compliance**:
   - AuditLog cumple requisitos legales (inmutable, 7 años retention)
   - Outbox no necesita retention largo

5. **Performance**:
   - Outbox: Queries rápidos de pending events (índice en `published_at`)
   - AuditLog: Queries históricos sin impactar Outbox

### Negativas ❌

1. **Almacenamiento "duplicado"**:
   - Mismo evento en 2 lugares (temporalmente)
   - **Mitigado**: Outbox se limpia después de 30 días
   - **Costo**: MySQL ~1KB/evento × 30 días = ~2.5MB/mes (1k eventos/día)

2. **Mantenimiento de 2 sistemas**:
   - Outbox cleanup job (MySQL)
   - AuditLog indexes (MongoDB)
   - **Aceptable**: Scripts automatizados

3. **Posible inconsistencia temporal**:
   - Outbox tiene evento pero AuditLog aún no (delay de ~5s)
   - **Aceptable**: Consistencia eventual, no es problema para auditoría

4. **Complejidad conceptual**:
   - Nuevos devs pueden confundirse sobre propósito de cada uno
   - **Mitigado**: Este ADR documenta claramente la distinción

## Diferencias en Contenido

**Importante**: No es duplicación 100%, hay diferencias:

| Dato | Outbox | AuditLog |
|------|--------|----------|
| Event ID | `id` (INT) | `_id` (ObjectId) |
| Published status | `published_at` (mutable) | No tiene (inmutable) |
| Metadata | No | `actor`, `ip`, `userAgent` |
| Payload structure | Optimizado para RabbitMQ | Enriquecido para auditoría |
| Timestamps | `created_at` | `timestamp` |

**Ejemplo**:

```sql
-- Outbox (MySQL)
{
  id: 123,
  aggregate_id: "bet-456",
  event_type: "bet.placed",
  payload: { betId: "bet-456", amount: 100 },
  published_at: "2025-11-07 10:05:23",
  created_at: "2025-11-07 10:05:20"
}
```

```javascript
// AuditLog (MongoDB)
{
  _id: ObjectId("..."),
  eventType: "bet.placed",
  aggregateId: "bet-456",
  aggregateType: "Bet",
  data: {
    betId: "bet-456",
    amount: 100,
    userId: "user-789",
    eventId: "evt-123",
    odds: 2.5
  },
  metadata: {
    ip: "192.168.1.100",
    userAgent: "Mozilla/5.0..."
  },
  actor: {
    id: "user-789",
    email: "user@example.com"
  },
  timestamp: ISODate("2025-11-07T10:05:25Z")
}
```

**AuditLog tiene más contexto** (actor, metadata) que Outbox no necesita.

## Lifecycle Comparison

```
Outbox Lifecycle:
  1. CREATE (in transaction with business operation)
  2. PUBLISH (worker marks published_at)
  3. CLEANUP (delete after 30 days)
  Duration: 30 days

AuditLog Lifecycle:
  1. CREATE (consumed from RabbitMQ)
  2. EXISTS FOREVER (immutable)
  3. (Optional) ARCHIVE (after 7 years to cold storage)
  Duration: Years
```

## Cleanup Strategy

```typescript
// Outbox cleanup job (runs weekly)
async function cleanupOutbox() {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  await Outbox.destroy({
    where: {
      published_at: { [Op.lt]: thirtyDaysAgo }
    }
  });
}
```

**MongoDB**: No cleanup (retention indefinido o años según compliance)

## Referencias

- ADR-002: Polyglot Persistence
- ADR-003: Outbox Pattern
- [Event Sourcing Pattern](https://martinfowler.com/eaaDev/EventSourcing.html)
- [Outbox Pattern - Microservices.io](https://microservices.io/patterns/data/transactional-outbox.html)
- Código fuente:
  - `wlsb-core/src/models/Outbox.ts` (MySQL)
  - `wlsb-core/src/models/AuditLog.ts` (MongoDB)
  - `wlsb-core/src/workers/outboxPublisher.ts`
  - `wlsb-core/src/workers/auditWorker.ts`

## Notas

- La "duplicación" es temporal (Outbox se limpia) y necesaria
- Outbox y AuditLog tienen **propósitos fundamentalmente diferentes**
- No se considera anti-pattern - es **Separation of Concerns** correcto
- Future: Outbox podría limpiarse incluso más aggressivamente (7 días)

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
