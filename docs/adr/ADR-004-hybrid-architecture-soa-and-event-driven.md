# ADR-004: Arquitectura Híbrida SOA + Event-Driven

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB necesita manejar dos tipos de interacciones fundamentalmente diferentes:

### 1. Interacciones Síncronas (User-Facing)
- Usuario hace login → respuesta inmediata con JWT
- Usuario apuesta → confirmación inmediata
- Usuario consulta balance → respuesta instantánea

**Características**:
- Latencia crítica: <500ms
- Cliente espera respuesta
- Request/Response claro
- Transacciones ACID

### 2. Interacciones Asíncronas (Background/Integrations)
- Eventos LSO llegan del generator → procesamiento batch
- Apuesta creada → auditoría en MongoDB
- Wallet cargado → notificación a Slack
- Reportes de rentabilidad semanales

**Características**:
- Latencia tolerante: >1s aceptable
- Cliente no espera respuesta
- Fire-and-forget o eventual consistency
- Alta resiliencia (retry, DLQ)

### Problema

Forzar todo a un solo paradigma arquitectónico crea problemas:

**Si usamos solo SOA (HTTP):**
- ❌ Notificaciones Slack bloquean transacciones críticas
- ❌ Si MongoDB está caído, apuestas fallan (tight coupling)
- ❌ Procesamiento LSO batch causa timeouts
- ❌ Sin retry automático en integraciones

**Si usamos solo Event-Driven:**
- ❌ Usuario debe esperar eventos asincrónicos para login
- ❌ Consulta de balance requiere reconstruir estado desde eventos
- ❌ Complejidad innecesaria en flows read-only
- ❌ Debugging más difícil (flujo distribuido)

## Decisión

**Implementar arquitectura híbrida que usa SOA (HTTP) para interacciones síncronas y Event-Driven (RabbitMQ) para asíncronas**

### Criterios de Decisión

```
┌──────────────────────────────────────────────────────────┐
│  ¿Cuándo usar HTTP (SOA)?                                │
├──────────────────────────────────────────────────────────┤
│  ✅ Cliente espera respuesta inmediata                   │
│  ✅ Latencia <500ms requerida                            │
│  ✅ Request/Response simple                              │
│  ✅ Operaciones idempotentes y rápidas                   │
│                                                           │
│  Ejemplos:                                                │
│    • Login / Autenticación                               │
│    • Consultar eventos disponibles (GET /events)         │
│    • Consultar balance (GET /wallets/:id/balance)        │
│    • Crear apuesta (POST /bets) - respuesta síncrona     │
└──────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────┐
│  ¿Cuándo usar RabbitMQ (Event-Driven)?                   │
├──────────────────────────────────────────────────────────┤
│  ✅ Procesamiento batch o intensivo                      │
│  ✅ Latencia >1s aceptable                               │
│  ✅ Requiere retry automático                            │
│  ✅ Alto volumen de mensajes                             │
│  ✅ Integraciones externas                               │
│                                                           │
│  Ejemplos:                                                │
│    • Auditoría en MongoDB (después de apuesta)          │
│    • Notificaciones Slack                                │
│    • Procesamiento LSO (generator → adapter → core)     │
│    • Reportes semanales de rentabilidad                  │
└──────────────────────────────────────────────────────────┘
```

### Arquitectura Implementada

```
┌─────────────────────────────────────────────────────────────┐
│                     NGINX (Puerto 80)                       │
│                  Reverse Proxy / Load Balancer             │
└──────────────────────┬──────────────────────────────────────┘
                       │
        ┌──────────────┴──────────────┐
        │                             │
   HTTP │                        HTTP │
        ▼                             ▼
┌───────────────┐              ┌──────────────┐
│   Web API     │─────HTTP────▶│     Core     │
│  (Puerto 3000)│              │ (Puerto 3001)│
│               │              │              │
│ • Auth (JWT)  │              │ • Domain     │
│ • Rate Limit  │              │ • MySQL      │
│ • Cache       │              │ • Outbox     │
└───────┬───────┘              └──────┬───────┘
        │                             │
        │ Redis                       │ Outbox Pattern
        ▼                             ▼
   ┌─────────┐              ┌──────────────────┐
   │  Redis  │              │  MySQL + MongoDB │
   └─────────┘              └──────────────────┘
                                     │
                          Publishes  │  Events
                                     ▼
                            ┌─────────────────┐
                            │    RabbitMQ     │
                            │ (Message Broker)│
                            └────────┬────────┘
                                     │
              ┌──────────────────────┼────────────────────┐
              │                      │                    │
         Consumes               Consumes            Consumes
              ▼                      ▼                    ▼
    ┌──────────────────┐  ┌──────────────────┐  ┌───────────────┐
    │  Audit Worker    │  │ Notification     │  │  LSO Worker   │
    │  (Background)    │  │ Service          │  │ (Background)  │
    │                  │  │ (Port 3002)      │  │               │
    │ → MongoDB        │  │ → Slack API      │  │ → MySQL       │
    └──────────────────┘  └──────────────────┘  └───────────────┘
```

### Flows Implementados

#### Flow 1: User-Facing (SOA HTTP)

```
Cliente → Nginx → Web API → Core → MySQL
  ↓                                   ↓
JWT                              ACID Transaction
  ↓                                   ↓
200 OK                           Response <500ms
```

**Ejemplos**:
- `POST /auth/login` → JWT inmediato
- `GET /events` → Lista de eventos desde MySQL
- `POST /bets` → Apuesta creada, respuesta inmediata

#### Flow 2: Background Processing (Event-Driven)

```
Core → Outbox (MySQL)
        ↓ (Worker polling)
      RabbitMQ
        ↓
   ┌────┴─────┬──────────┐
   ▼          ▼          ▼
Audit    Notification  LSO
Worker      Service    Worker
   ↓          ↓          ↓
MongoDB    Slack      MySQL
```

**Ejemplos**:
- Bet creado → Evento en outbox → RabbitMQ → MongoDB audit log
- Wallet cargado → RabbitMQ → Notification Service → Slack
- LSO fixtures → RabbitMQ → LSO Worker → MySQL

#### Flow 3: LSO Pipeline (Hybrid)

```
LSO Generator (HTTP API)
        ↓ publishes
      RabbitMQ (lso.generator.output.queue)
        ↓ consumes
LSO Adapter Worker
        ↓ signs (JWS) + publishes
      RabbitMQ (lso.incoming.queue)
        ↓ consumes
LSO Worker (wlsb-core)
        ↓ verifies + persists
      MySQL (events, odds)
```

**Justificación**: Ver ADR-001 (Workers Asíncronos para LSO)

## Alternativas Consideradas

### Alternativa 1: SOA Puro (Solo HTTP)

```
Todo servicio expone HTTP API
Web API → Core → Audit Service → Notification Service → ...
```

**Rechazada por**:
- ❌ **Acoplamiento temporal**: Si Audit Service está caído, Core no puede procesar bets
- ❌ **Timeouts**: Cadena de HTTP calls acumula latencia (500ms + 200ms + 300ms = 1s)
- ❌ **Sin retry**: HTTP require retry manual en cada capa
- ❌ **Cascading failures**: Fallo en Slack bloquea todo el pipeline
- ❌ **No escalable**: No puedes paralelizar consumidores fácilmente

### Alternativa 2: Event-Driven Puro (Todo RabbitMQ)

```
Todo evento → RabbitMQ
Login → Event → Consumer → Response Event → Web API → Cliente
```

**Rechazada por**:
- ❌ **Latencia inaceptable**: Usuario espera mientras evento se procesa (>1s)
- ❌ **Complejidad innecesaria**: GET /events no necesita mensajería
- ❌ **Debugging difícil**: Flows síncronos se vuelven asincrónicos sin razón
- ❌ **Sobreingeniería**: Read-only queries no requieren event sourcing
- ❌ **Costo operacional**: RabbitMQ es SPOF para todo

### Alternativa 3: Microservicios Puros (1 servicio por dominio)

```
User Service, Bet Service, Wallet Service, Event Service, Odds Service...
Cada uno con su BD, API Gateway, Service Mesh
```

**Rechazada por**:
- ❌ **Complejidad extrema**: >10 servicios independientes para 5 entidades
- ❌ **Overhead de red**: Transacciones requieren orquestación distribuida
- ❌ **Eventual consistency everywhere**: Sagas complejas para transacciones simples
- ❌ **Team size**: Microservicios requieren equipos dedicados por servicio
- ❌ **Operacional**: Deployment, monitoring, debugging multiplicado por N

## Consecuencias

### Positivas ✅

1. **Best of both worlds**:
   - Latencia baja para user-facing (HTTP <500ms)
   - Resiliencia en background (RabbitMQ retry)

2. **Simplicidad donde importa**:
   - GET /events no necesita reconstruir estado desde eventos
   - Login no requiere event sourcing

3. **Resiliencia en integraciones**:
   - Slack caído no bloquea apuestas
   - MongoDB down no impide transacciones en MySQL

4. **Escalabilidad selectiva**:
   - HTTP services: scale horizontalmente con Nginx
   - Workers: scale con múltiples consumers de RabbitMQ

5. **Debugging razonable**:
   - HTTP flows: logs lineales fáciles de seguir
   - Async flows: correlationIds en eventos

### Negativas ❌

1. **Dos paradigmas que aprender**:
   - Equipo debe entender HTTP REST + Event-Driven
   - Documentación debe clarificar cuándo usar cada uno

2. **Complejidad arquitectónica**:
   - No es "pure SOA" ni "pure Event-Driven"
   - Requiere justificación clara de cada decisión

3. **Consistencia eventual parcial**:
   - MySQL puede estar ahead de MongoDB (auditoría)
   - Notificaciones Slack tienen delay

4. **Dos sistemas de comunicación que monitorear**:
   - HTTP endpoints + RabbitMQ queues
   - Alertas en ambos lados

### Mitigaciones

- **Documentación**: ADRs clarifican cuándo usar cada paradigma
- **Criterios claros**: Tabla de decisión en este documento
- **Correlation IDs**: `requestId` en HTTP flows, `jti` en eventos
- **Monitoreo unificado**: Healthchecks en docker-compose

## Justificación por Componente

| Componente | Patrón | Razón |
|------------|--------|-------|
| **Web API ↔ Core** | HTTP Sync | User espera respuesta inmediata |
| **Core → Outbox → RabbitMQ** | Event-Driven | Desacoplar auditoría de transacciones |
| **RabbitMQ → Audit Worker** | Event-Driven | MongoDB down no bloquea Core |
| **RabbitMQ → Notification** | Event-Driven | Slack down no bloquea Core |
| **LSO Generator → Worker** | Event-Driven | Procesamiento batch, retry automático |
| **Nginx → Services** | HTTP Sync | Load balancing, single entry point |

## Trade-offs Aceptados

| Característica | SOA Puro | Event-Driven Puro | **Híbrido (Elegido)** |
|----------------|----------|-------------------|-----------------------|
| Latencia user-facing | ✅ <100ms | ❌ >1s | ✅ <500ms |
| Resiliencia background | ❌ No retry | ✅ Automático | ✅ Automático |
| Complejidad | ✅ Simple | ❌ Alta | ⚠️ Media |
| Debugging | ✅ Fácil | ❌ Difícil | ⚠️ Requiere correlationIds |
| Escalabilidad | ⚠️ Limitada | ✅ Excelente | ✅ Selectiva |
| Consistencia | ✅ Fuerte | ❌ Eventual | ⚠️ Híbrida |

## Reglas de Oro

### ✅ Usa HTTP (SOA) cuando:
1. Cliente espera respuesta inmediata
2. Latencia es crítica (<500ms)
3. Operación es read-only o idempotente
4. No requiere integración externa

### ✅ Usa RabbitMQ (Event-Driven) cuando:
1. Procesamiento puede ser asíncrono
2. Requiere retry automático
3. Alto volumen de mensajes
4. Integración externa (Slack, AI, etc.)
5. Auditoría o logging

### ❌ NO uses RabbitMQ para:
- Login / autenticación
- Consultas simples (GET /events)
- Operaciones que requieren respuesta inmediata

### ❌ NO uses HTTP para:
- Procesamiento batch (>10s)
- Integraciones externas no críticas
- Auditoría

## Referencias

- [SOA vs Microservices vs Event-Driven](https://www.ibm.com/cloud/blog/soa-vs-microservices)
- [When to Use Event-Driven Architecture](https://aws.amazon.com/event-driven-architecture/)
- [Hybrid Architecture Patterns](https://martinfowler.com/articles/201701-event-driven.html)
- ADRs relacionados:
  - ADR-001: Workers Asíncronos para LSO
  - ADR-003: Outbox Pattern
  - ADR-005: Separación Web API vs Core

## Notas

- Esta decisión es fundamental y afecta toda la arquitectura
- Los criterios de decisión son **normativos**: futuros features deben seguirlos
- La arquitectura híbrida NO es "indecisión" - es **pragmatismo**
- Cada patrón se usa donde aporta más valor

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
