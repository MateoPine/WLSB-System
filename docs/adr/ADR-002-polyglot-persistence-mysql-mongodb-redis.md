# ADR-002: Polyglot Persistence - MySQL, MongoDB y Redis

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB maneja diferentes tipos de datos con requisitos muy distintos:

1. **Datos transaccionales**: Usuarios, apuestas, wallets, eventos deportivos, odds
   - Requieren ACID (atomicidad, consistencia, aislamiento, durabilidad)
   - Relaciones complejas entre entidades
   - Integridad referencial crítica

2. **Logs de auditoría**: Eventos inmutables para compliance y trazabilidad
   - Alto volumen de escrituras (append-only)
   - Schema flexible (diferentes tipos de eventos)
   - Consultas por tiempo y tipo de evento

3. **Datos temporales**: Cache, sesiones, locks, anti-replay tokens
   - TTL automático (expiración)
   - Operaciones atómicas (INCR, SET NX)
   - Baja latencia (<10ms)

### Problema

Si usáramos una sola base de datos (por ejemplo, solo MySQL), tendríamos los siguientes problemas:

1. **Sobrecarga de MySQL**:
   - Logs de auditoría saturarían la BD transaccional
   - Millones de eventos de auditoría compitiendo por locks con transacciones críticas
   - Degradación de performance en apuestas/wallets por carga de audit logs

2. **Ineficiencia en Cache/Locks**:
   - MySQL no soporta TTL automático (requiere jobs de limpieza)
   - Locks distribuidos requieren queries complejas con `SELECT ... FOR UPDATE`
   - Anti-replay necesitaría tabla con millones de JTIs y cleanup manual

3. **Escalabilidad limitada**:
   - No puedes escalar reads/writes independientemente por tipo de dato
   - Schema rígido dificulta evolución de eventos de auditoría

### Requisitos del Sistema

- **Apuestas**: <100ms de latencia, ACID estricto
- **Auditoría**: >10,000 eventos/hora, schema flexible
- **Anti-replay**: Millones de JTIs con TTL de 1 hora
- **Distributed locks**: Operaciones atómicas con retry

## Decisión

**Implementar Polyglot Persistence con 3 bases de datos especializadas:**

### 1. MySQL 8.0 - Datos Transaccionales

**Responsabilidad**:
- Usuarios, apuestas, wallets, eventos deportivos, odds, outbox

**Características utilizadas**:
- Transacciones ACID
- Foreign keys y constraints
- Índices compuestos
- Isolation levels (READ COMMITTED)

**Implementación**:
- ORM: Sequelize
- Pool: min 0, max 10, acquire 30s
- Migraciones: `wlsb-core/src/migrations/`

### 2. MongoDB 4.4 - Audit Logs (Event Sourcing)

**Responsabilidad**:
- Logs inmutables de todos los eventos del sistema
- Event Sourcing para reconstrucción de estado

**Características utilizadas**:
- Schema flexible con Mongoose
- Índices compuestos: `{ aggregateId: 1, eventType: 1 }`
- Timestamps automáticos
- Write-ahead log

**Implementación**:
- ODM: Mongoose
- Colección: `audit_logs`
- Worker: `auditWorker.ts` consume de RabbitMQ

### 3. Redis 7 - Cache, Locks y Anti-Replay

**Responsabilidad**:
- Cache de sesiones JWT (Web API)
- Anti-replay tokens (JTI tracking)
- Distributed locks (odds updates)
- Deduplicación LSO Adapter

**Características utilizadas**:
- TTL automático con `EXPIRE`
- Operaciones atómicas: `SET NX EX`, `DEL`
- Persistencia AOF (append-only file)

**Implementación**:
- Cliente: `ioredis`
- Servicios: `antiReplayService.ts`, `distributedLockService.ts`

## Alternativas Consideradas

### Alternativa 1: Solo MySQL (Base de Datos Única)

**Rechazada por**:
- ❌ **Sobrecarga**: Audit logs saturarían la BD transaccional
- ❌ **Performance degradada**: Millones de eventos compitiendo con transacciones críticas
- ❌ **Complejidad de TTL**: Requiere jobs de cleanup manual para cache/locks
- ❌ **Locks ineficientes**: `SELECT FOR UPDATE` no es óptimo para distributed locks
- ❌ **Sin separación de carga**: Reads/writes de auditoría impactan apuestas

### Alternativa 2: PostgreSQL Único con Extensiones

```sql
-- PostgreSQL + TimescaleDB (time-series) + pg_cron (TTL)
CREATE EXTENSION timescaledb;
CREATE EXTENSION pg_cron;
```

**Rechazada por**:
- ❌ **Misma sobrecarga**: No resuelve el problema fundamental de separación de responsabilidades
- ❌ **Complejidad operativa**: Extensiones agregan overhead de mantenimiento
- ❌ **TTL no nativo**: `pg_cron` requiere configuración manual
- ❌ **Cache ineficiente**: PostgreSQL no compite con Redis en latencia

### Alternativa 3: MongoDB para Todo

```javascript
// MongoDB con colecciones separadas
db.users, db.bets, db.wallets  // Transaccional
db.audit_logs                   // Auditoría
db.cache, db.locks              // Temporal
```

**Rechazada por**:
- ❌ **Sin ACID multi-documento**: MongoDB 4.4 tiene transacciones pero performance inferior a MySQL
- ❌ **Sin relaciones nativas**: Foreign keys simuladas con application-level logic
- ❌ **TTL limitado**: Solo soporta índices TTL simples, no operaciones atómicas como Redis
- ❌ **Locks distribuidos débiles**: No tiene primitivas como `SET NX EX`

## Consecuencias

### Positivas ✅

1. **Separación de responsabilidades**:
   - MySQL no se satura con logs de auditoría
   - Cada BD optimizada para su carga específica
   - Escalabilidad independiente por tipo de dato

2. **Performance óptima**:
   - Transacciones ACID en MySQL sin interferencia de audit logs
   - Redis cache <5ms de latencia
   - MongoDB optimizado para escrituras append-only

3. **TTL automático**:
   - Redis maneja expiración sin jobs de cleanup
   - Anti-replay tokens desaparecen automáticamente después de 1 hora
   - Sessions y locks se autolimpian

4. **Operaciones atómicas eficientes**:
   - `SET NX EX` para distributed locks sin race conditions
   - Redis pipelines para operaciones batch
   - MySQL transactions para apuestas críticas

5. **Schema flexibility**:
   - MongoDB permite evolucionar eventos de auditoría sin migraciones
   - Nuevos tipos de eventos no requieren ALTER TABLE

### Negativas ❌

1. **Complejidad operacional**:
   - 3 bases de datos que monitorear, backup, actualizar
   - Más superficie de ataque (3 sistemas vs 1)
   - Expertise requerido en 3 tecnologías diferentes

2. **Consistencia distribuida**:
   - No hay transacciones ACID entre MySQL y MongoDB
   - Requiere patrones como Outbox para garantizar consistencia eventual
   - Debugging más complejo (datos en 3 lugares)

3. **Costo de infraestructura**:
   - 3 contenedores Docker vs 1
   - Más memoria RAM y CPU necesarios
   - Licenciamiento (aunque todas son open-source)

4. **Duplicación de datos**:
   - Eventos en Outbox (MySQL) y AuditLog (MongoDB)
   - Requiere sincronización con workers

### Mitigaciones

- **Complejidad**: Docker Compose orquesta todo con un solo comando
- **Consistencia**: Outbox Pattern garantiza entrega de eventos (ver ADR-003)
- **Monitoreo**: Healthchecks unificados en docker-compose.yml
- **Backups**: Scripts automatizados para las 3 BDs

## Justificación de Cada Tecnología

| Requisito | MySQL | MongoDB | Redis |
|-----------|-------|---------|-------|
| ACID Transactions | ✅ Nativo | ⚠️ Limitado | ❌ No |
| Relaciones (FK) | ✅ Nativo | ❌ Manual | ❌ No aplica |
| Schema Flexible | ❌ Migrations | ✅ Nativo | ✅ Key-Value |
| TTL Automático | ❌ Manual | ⚠️ Índices | ✅ Nativo |
| Latencia <10ms | ❌ 10-50ms | ❌ 20-100ms | ✅ <5ms |
| Escrituras append-only | ⚠️ OK | ✅ Optimizado | ✅ AOF |
| Distributed Locks | ⚠️ Complejo | ❌ Débil | ✅ SET NX |
| Event Sourcing | ❌ No óptimo | ✅ Ideal | ❌ No aplica |

## Estrategia de Separación de Datos

```
┌─────────────────────────────────────────────────────────┐
│                    WLSB APPLICATION                     │
└─────────────────────────────────────────────────────────┘
              │                │              │
              │                │              │
    ┌─────────▼────────┐  ┌───▼────────┐  ┌─▼─────────┐
    │  MySQL (ACID)    │  │  MongoDB   │  │   Redis   │
    │                  │  │  (Events)  │  │  (Temp)   │
    ├──────────────────┤  ├────────────┤  ├───────────┤
    │ • users          │  │ • audit_   │  │ • jti:*   │
    │ • bets           │  │   logs     │  │ • lock:*  │
    │ • wallets        │  │            │  │ • session:│
    │ • events         │  │ Schema:    │  │   *       │
    │ • odds           │  │ flexible   │  │           │
    │ • outbox         │  │            │  │ TTL: auto │
    │                  │  │            │  │           │
    │ Relations: FK    │  │ Indexes:   │  │ Ops:      │
    │ ACID: Strict     │  │ compound   │  │ atomic    │
    └──────────────────┘  └────────────┘  └───────────┘
```

## Referencias

- [Polyglot Persistence - Martin Fowler](https://martinfowler.com/bliki/PolyglotPersistence.html)
- [MySQL vs MongoDB Use Cases](https://www.mongodb.com/compare/mongodb-mysql)
- [Redis as a Distributed Lock Manager](https://redis.io/docs/manual/patterns/distributed-locks/)
- Código fuente:
  - `wlsb-core/src/config/database.ts` (MySQL + Sequelize)
  - `wlsb-core/src/config/mongodb.ts` (MongoDB + Mongoose)
  - `wlsb-core/src/config/redis.ts` (Redis + ioredis)
  - `docker-compose.yml` (líneas 12-100)

## Notas

- Esta decisión es fundamental para la arquitectura del sistema
- La separación de responsabilidades **reduce la carga** en MySQL permitiéndole enfocarse en transacciones críticas
- Cada BD se puede escalar independientemente según su carga
- No se considera "sobreingeniería" dado el volumen esperado (>10k eventos/hora)

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
