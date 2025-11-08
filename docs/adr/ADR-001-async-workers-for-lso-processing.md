# ADR-001: Workers Asíncronos para Procesamiento de Eventos LSO

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB (Web Live Sports Betting) necesita procesar eventos deportivos en tiempo real provenientes del sistema LSO (Live Sports Odds). El flujo de datos incluye:

1. **LSO Generator** genera fixtures usando Gemini AI
2. **LSO Adapter** firma los mensajes con JWS (JSON Web Signature)
3. **Core** valida, procesa y persiste eventos/odds en MySQL

### Requisitos del Sistema

- **Alto volumen**: El generator produce fixtures en batch (10-50 eventos por request)
- **Firma criptográfica**: Cada mensaje debe ser firmado con RS256 (operación costosa)
- **Validación estricta**: JWS verification + anti-replay + schema validation
- **Idempotencia**: Prevenir procesamiento duplicado (distributed locks + Redis)
- **Resiliencia**: No perder eventos si falla el procesamiento
- **Escalabilidad**: Debe soportar múltiples ligas/deportes simultáneamente

### Arquitectura Base

El sistema sigue una arquitectura basada en servicios (SOA) donde:
- **web-api** ↔ **core** se comunican vía HTTP síncrono
- **nginx** actúa como reverse proxy
- Servicios exponen APIs REST bien definidas

### Problema

La arquitectura SOA pura implicaría:
```
lso-generator → HTTP POST → lso-adapter → HTTP POST → core
```

Esto genera los siguientes problemas:
1. **Acoplamiento temporal**: Si core está caído, el generator falla
2. **Timeouts**: Firmar 50 eventos + procesarlos puede tomar >30s
3. **Sin retry automático**: Si falla un evento, se pierde
4. **No escalable**: No puedes paralelizar el procesamiento fácilmente
5. **Backpressure**: Si core está lento, bloquea todo el pipeline

## Decisión

**Implementar workers asíncronos que consuman mensajes de RabbitMQ** en lugar de comunicación HTTP síncrona para el flujo LSO.

### Arquitectura Implementada

```
┌─────────────────┐      Queue: lso.generator.output      ┌────────────────────┐
│  lso-generator  │────────────────────────────────────────▶│ lso-adapter-worker │
│   (Puerto 3004) │                                        │  (no HTTP port)    │
└─────────────────┘                                        └──────────┬─────────┘
                                                                      │
                                                                      │ Firma JWS
                                                                      │ Valida schema
                                                                      │ Deduplicación
                                                                      ▼
                                                           Queue: lso.incoming
                                                                      │
┌─────────────────┐                                                  │
│   wlsb-core     │◀─────────────────────────────────────────────────┘
│ (Puerto 3001)   │
└────────┬────────┘                      ┌──────────────┐
         │                               │  lso-worker  │
         │                               │ (no HTTP)    │
         │                               └──────┬───────┘
         │                                      │
         │                                      │ Verifica JWS
         │                                      │ Anti-replay (Redis)
         │                                      │ Distributed locks
         │                                      │ Persiste MySQL
         │                                      │
         └──────────────────────────────────────┘
```

### Componentes

#### 1. lso-adapter-worker
- **Tipo**: Consumer de RabbitMQ (no expone HTTP)
- **Responsabilidad**: Procesar fixtures del generator
- **Código**: `lso-adapter/src/workers/generatorConsumer.ts`
- **Comando**: `npm run worker`

#### 2. lso-worker
- **Tipo**: Consumer de RabbitMQ (no expone HTTP)
- **Responsabilidad**: Validar y persistir eventos/odds
- **Código**: `wlsb-core/src/workers/lsoWorker.ts`
- **Comando**: `npm run migrate && npm run worker`

### Patrón de Procesamiento

```typescript
// lso-adapter-worker
1. Consume de lso.generator.output.queue
2. Mapea formato generator → formato interno
3. Firma cada mensaje con JWS + JTI único
4. Publica a lso.incoming.queue
5. ACK mensaje del generator

// lso-worker
1. Consume de lso.incoming.queue
2. Verifica firma JWS (RS256)
3. Anti-replay check (JTI en Redis)
4. Distributed lock por eventId
5. Persiste en MySQL con transacciones
6. ACK mensaje procesado
```

## Alternativas Consideradas

### Alternativa 1: SOA Puro (HTTP Síncrono)
```
lso-generator → POST /process → lso-adapter → POST /events → core
```

**Rechazada por**:
- ❌ Timeouts en procesamiento de batches grandes
- ❌ No hay retry automático
- ❌ Acoplamiento temporal entre servicios
- ❌ Difícil de escalar horizontalmente
- ❌ Sin backpressure control

### Alternativa 2: Webhooks con Retry Manual
```
lso-generator → POST webhook → lso-adapter → Store & Forward → core
```

**Rechazada por**:
- ❌ Complejidad de implementar retry logic
- ❌ Necesitas una base de datos adicional para tracking
- ❌ No hay garantías de orden
- ❌ Dificulta debugging (estado distribuido)

### Alternativa 3: Polling desde Core
```
core → GET /fixtures → lso-adapter (cada X segundos)
```

**Rechazada por**:
- ❌ Latencia alta (hasta X segundos de delay)
- ❌ Desperdicio de recursos (polling en vacío)
- ❌ No apto para "tiempo real"
- ❌ Complejidad en sincronización de estado

### Alternativa 4: Arquitectura Event-Driven Pura
```
Todo evento → RabbitMQ (incluido web-api ↔ core)
```

**Rechazada por**:
- ❌ Sobreingeniería para requests síncronos simples
- ❌ Complejidad innecesaria en flows read-only
- ❌ Debugging más complejo
- ❌ Inconsistente con arquitectura SOA existente

## Consecuencias

### Positivas ✅

1. **Desacoplamiento temporal**: Generator y core pueden estar down independientemente
2. **Retry automático**: RabbitMQ reintenta mensajes en caso de fallo (NACK + requeue)
3. **Escalabilidad horizontal**: Podemos correr N workers en paralelo
4. **Backpressure**: Prefetch limit controla cuántos mensajes procesar simultáneamente
5. **Observabilidad**: RabbitMQ Management UI muestra estado de colas
6. **Exactly-once semantics**: Anti-replay (Redis) + distributed locks previenen duplicados
7. **Resiliencia**: Mensajes persisten en disco si RabbitMQ se reinicia
8. **Separation of concerns**: Workers dedicados a procesamiento intensivo

### Negativas ❌

1. **Complejidad arquitectónica**: Mezcla SOA (HTTP) con Event-Driven (RabbitMQ)
2. **Dependencia adicional**: RabbitMQ como infraestructura crítica
3. **Debugging más difícil**: Flujo asíncrono requiere correlationIds y logs distribuidos
4. **Latencia**: Processing time > HTTP síncrono (por estar en queue)
5. **Consistencia eventual**: Core puede estar temporalmente out-of-sync con generator
6. **Operational overhead**: Monitoreo de colas, dead letters, memory/disk de RabbitMQ

### Mitigaciones

- **Complejidad**: Documentar claramente qué flows son síncronos vs asíncronos
- **Debugging**: Logs estructurados con `jti` como correlationId en todo el pipeline
- **Latencia**: Aceptable para LSO (eventos deportivos cambian cada minutos, no milisegundos)
- **Monitoring**: Healthchecks en workers + alertas en RabbitMQ queue depth

## Justificación de Arquitectura Híbrida

### Cuando usar HTTP (SOA)
- ✅ Request/Response síncronos (GET /events, POST /bet)
- ✅ Necesitas respuesta inmediata para el cliente
- ✅ Operaciones idempotentes y rápidas (<100ms)

### Cuando usar Workers (Event-Driven)
- ✅ Procesamiento batch o intensivo (firma criptográfica, AI)
- ✅ No necesitas respuesta inmediata
- ✅ Requieres retry automático y resiliencia
- ✅ Alto volumen de mensajes

### Criterios de Decisión

| Característica          | HTTP SOA | Workers + RabbitMQ |
|------------------------|----------|-------------------|
| Latencia requerida     | <500ms   | >1s               |
| Volumen                | <10 req/s| >100 msg/s        |
| Retry automático       | ❌        | ✅                 |
| Procesamiento costoso  | ❌        | ✅                 |
| Cliente necesita respuesta | ✅    | ❌                 |

## Referencias

- [RabbitMQ Reliability Guide](https://www.rabbitmq.com/reliability.html)
- [Outbox Pattern](https://microservices.io/patterns/data/transactional-outbox.html)
- [Anti-Replay Token Pattern](https://www.rfc-editor.org/rfc/rfc8725#section-2.8)
- [JWS Specification (RFC 7515)](https://www.rfc-editor.org/rfc/rfc7515)
- Código fuente:
  - `lso-adapter/src/workers/generatorConsumer.ts`
  - `wlsb-core/src/workers/lsoWorker.ts`
  - `docker-compose.yml` (líneas 323-415)

## Notas

- Este ADR documenta una decisión **ya implementada** y en producción
- La arquitectura híbrida (SOA + Event-Driven) es intencional y justificada
- Futuros flows intensivos (ej: machine learning, analytics) deberían seguir el patrón de workers
- Mantener simplicidad: no migrar todo a event-driven sin justificación clara

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB (Devs 1, 2, 3)
**Estado**: Aceptado
