# ADR-008: RabbitMQ como Message Broker

## Estado
**Aceptado** - 2025-11-07

## Contexto

La arquitectura híbrida de WLSB (ADR-004) requiere mensajería asíncrona para:

1. **Outbox Pattern**: Core publica eventos a auditoría y notificaciones
2. **LSO Pipeline**: Generator → Adapter Worker → LSO Worker
3. **Notificaciones**: Eventos de negocio → Slack
4. **Event Sourcing**: Eventos auditables a MongoDB

### Requisitos

- **Routing flexible**: Diferentes consumers para diferentes tipos de eventos
- **Retry automático**: ACK/NACK con requeue
- **Durabilidad**: Mensajes persisten si broker se reinicia
- **Backpressure**: Prefetch limit para controlar carga
- **Management UI**: Monitoreo de colas, exchanges, consumers
- **On-premise**: Sin dependencias cloud (AWS, Azure)

## Decisión

**Usar RabbitMQ 3.12 con management plugin**

### Arquitectura Implementada

```
┌──────────────────────────────────────────────────────────┐
│                RabbitMQ (Puerto 5672)                    │
│          Management UI (Puerto 15672)                    │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  Exchange: events.topic (type: topic)                    │
│    │                                                      │
│    ├─ binding: audit.# → audit.queue                     │
│    ├─ binding: notification.# → notifications.queue      │
│    └─ binding: bet.# → (future consumers)                │
│                                                           │
│  Exchange: lso.generator.output (type: direct)           │
│    └─ binding: fixtures → lso.generator.output.queue     │
│                                                           │
│  Exchange: lso.incoming (type: direct)                   │
│    └─ binding: events → lso.incoming.queue               │
│                                                           │
└──────────────────────────────────────────────────────────┘
         ↑ Publish                    ↓ Consume
    ┌────┴────┐               ┌───────┴────────┐
    │Publishers│               │    Consumers   │
    ├─────────┤               ├────────────────┤
    │• Core   │               │• Audit Worker  │
    │  (Outbox)│               │• Notification  │
    │• LSO    │               │  Service       │
    │  Adapter│               │• LSO Worker    │
    └─────────┘               └────────────────┘
```

### Exchanges y Queues

```yaml
# 1. events.topic - Eventos de negocio
Exchange: events.topic
Type: topic
Bindings:
  - routing_key: audit.#
    queue: audit.queue
  - routing_key: notification.#
    queue: notifications.queue

Ejemplos de routing keys:
  - audit.bet.placed
  - audit.wallet.loaded
  - notification.bet.placed
  - notification.wallet.loaded

# 2. lso.generator.output - Fixtures del generator
Exchange: lso.generator.output
Type: direct
Bindings:
  - routing_key: fixtures
    queue: lso.generator.output.queue

# 3. lso.incoming - Eventos LSO firmados
Exchange: lso.incoming
Type: direct
Bindings:
  - routing_key: events
    queue: lso.incoming.queue
```

### Características Utilizadas

#### 1. ACK/NACK con Requeue

```typescript
// Consumer con manual ACK
channel.consume('lso.incoming.queue', async (msg) => {
  try {
    await processMessage(msg);
    channel.ack(msg);  // ✅ Success
  } catch (error) {
    if (isPermanentError(error)) {
      channel.nack(msg, false, false);  // ❌ Discard (DLQ)
    } else {
      channel.nack(msg, false, true);   // 🔄 Requeue para retry
    }
  }
}, { noAck: false });
```

#### 2. Prefetch Limit (Backpressure)

```typescript
await channel.prefetch(10);  // Max 10 mensajes sin ACK
```

**Beneficio**: Worker lento no recibe más mensajes hasta procesar los actuales.

#### 3. Durabilidad

```typescript
// Queue durable
await channel.assertQueue('lso.incoming.queue', {
  durable: true  // Persiste en disco
});

// Mensaje persistente
channel.publish(exchange, routingKey, buffer, {
  persistent: true
});
```

#### 4. Topic Routing

```typescript
// Publisher
channel.publish('events.topic', 'audit.bet.placed', data);
channel.publish('events.topic', 'notification.bet.placed', data);

// Consumer 1: Solo auditoría
channel.bindQueue('audit.queue', 'events.topic', 'audit.#');

// Consumer 2: Solo notificaciones
channel.bindQueue('notifications.queue', 'events.topic', 'notification.#');
```

## Alternativas Consideradas

### Alternativa 1: BullMQ (Redis-based)

```typescript
// Bull queue con Redis
const queue = new Queue('lso-processing', {
  connection: { host: 'redis', port: 6379 }
});

queue.add('process-event', eventData);
```

**Rechazada por**:
- ❌ **Sin topic routing nativo**: Requiere múltiples queues para diferentes consumers
- ❌ **Sin exchanges**: No hay abstracción para pub/sub patterns
- ❌ **Menos features**: No tiene dead letter queues, priority queues nativas
- ❌ **Menos tooling**: No tiene Management UI comparable a RabbitMQ
- ✅ **Ventaja**: Más simple si ya tienes Redis (no aplica - ya tenemos RabbitMQ workers)

## Consecuencias

### Positivas ✅

1. **Routing flexible**:
   - Topic exchanges permiten patrones como `audit.#`, `notification.bet.#`
   - Un mensaje puede ir a múltiples queues

2. **Retry automático**:
   - NACK + requeue para errores temporales
   - Sin código custom de retry

3. **Management UI excelente**:
   - Monitoreo de queues en tiempo real
   - Ver mensajes sin consumir
   - Purge manual de queues
   - Accesible en `http://localhost:15672`

4. **Durabilidad**:
   - Mensajes persisten en disco
   - Sobreviven a restart de RabbitMQ

5. **Backpressure control**:
   - Prefetch limit previene overload de workers
   - Workers lentos no colapsan el sistema

6. **Estándar de industria**:
   - AMQP 0-9-1 protocol
   - Amplia adopción, mucha documentación

### Negativas ❌

1. **Infraestructura adicional**:
   - Otro servicio que deployar y monitorear
   - Usa ~500MB RAM con cargas moderadas
   - **Mitigado**: Docker Compose orquesta todo

2. **Curva de aprendizaje**:
   - Conceptos: exchanges, queues, bindings, routing keys
   - **Mitigado**: Documentación y ADRs

3. **Performance lower que Redis**:
   - RabbitMQ: ~10-50k msgs/s
   - Redis (BullMQ): ~100k+ msgs/s
   - **Aceptable**: Nuestro volumen es <1k msgs/s

4. **Network partition complexity**:
   - Split-brain scenarios requieren configuration
   - **No aplica**: Single-node deployment

## Configuración

```yaml
# docker-compose.yml
rabbitmq:
  image: rabbitmq:3.12-management
  container_name: wlsb-rabbitmq
  restart: unless-stopped
  environment:
    RABBITMQ_DEFAULT_USER: wlsb
    RABBITMQ_DEFAULT_PASS: wlsb_rabbitmq_password
  ports:
    - "5672:5672"    # AMQP protocol
    - "15672:15672"  # Management UI
  volumes:
    - rabbitmq_data:/var/lib/rabbitmq
  healthcheck:
    test: ["CMD", "rabbitmq-diagnostics", "ping"]
    interval: 10s
    timeout: 5s
    retries: 5
```

### Consumers Configurados

| Service | Queue | Prefetch | Función |
|---------|-------|----------|---------|
| Audit Worker | audit.queue | 5 | Persiste eventos en MongoDB |
| Notification Service | notifications.queue | 10 | Envía a Slack |
| LSO Worker | lso.incoming.queue | 10 | Procesa eventos LSO |
| LSO Adapter Worker | lso.generator.output.queue | 1 | Firma fixtures |

## Monitoreo

### Management UI
- URL: `http://localhost:15672`
- User: `wlsb`
- Password: `wlsb_rabbitmq_password`

### Métricas Claves
- Queue depth (mensajes pendientes)
- Consumer count por queue
- Publish rate / Consume rate
- Message acknowledgement rate

### Alertas Recomendadas
- Queue depth > 1000 mensajes (backlog)
- Consumer count = 0 (worker caído)
- Publish rate > 100 msgs/s (tráfico anómalo)

## Dead Letter Queues (Future)

```typescript
// Config DLQ (no implementado aún)
await channel.assertQueue('lso.incoming.queue', {
  durable: true,
  deadLetterExchange: 'dlx',
  deadLetterRoutingKey: 'lso.incoming.dlq'
});
```

**Uso**: Mensajes que fallan después de N reintentos van a DLQ para análisis manual.

## Referencias

- [RabbitMQ Documentation](https://www.rabbitmq.com/documentation.html)
- [AMQP 0-9-1 Protocol](https://www.rabbitmq.com/amqp-0-9-1-reference.html)
- [RabbitMQ Reliability Guide](https://www.rabbitmq.com/reliability.html)
- [Exchanges and Routing](https://www.rabbitmq.com/tutorials/amqp-concepts.html)
- Código fuente:
  - `wlsb-core/src/config/rabbitmq.ts`
  - `wlsb-core/src/workers/outboxPublisher.ts`
  - `notification-service/src/services/rabbitmq.service.ts`

## Notas

- RabbitMQ NO se usa para comunicación síncrona (ver ADR-004)
- Topic exchanges permiten añadir nuevos consumers sin modificar publishers
- Prefetch de 1 en LSO Adapter Worker porque firmado JWS es intensivo
- Durability activada en producción, opcional en development

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
