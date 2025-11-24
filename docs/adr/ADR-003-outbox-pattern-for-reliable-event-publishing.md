# ADR 3: Outbox Pattern para publicación confiable de eventos

## Estado

Aceptado – 2025-11-19

## Contexto

El sistema WLSB multi-servicio (ver ADR-005 y ADR-008) necesita publicar eventos de negocio desde el **Core Service** hacia múltiples consumidores:

- **Audit Worker** → persiste eventos en MongoDB.
- **Notification Service** → envía alertas a Slack (apuestas, wallets, rentabilidad).
- **Web API** → empuja actualizaciones en tiempo real vía SSE (odds, resultados).

Si el Core escribe en MySQL y luego publica directamente a RabbitMQ en dos pasos separados (dual write), aparecen problemas clásicos de sistemas distribuidos:

1. **Pérdida de eventos si RabbitMQ está caído**: MySQL commitea, pero `publish()` falla → la apuesta existe, el evento no.
2. **Crash post-commit**: se guarda la apuesta, el proceso muere antes de publicar → auditoría y notificaciones quedan incompletas.
3. **Inconsistencia si se publica pero la transacción de MySQL hace rollback**: consumidores ven eventos que no corresponden a ninguna entidad real.
4. **Orden no garantizado** para eventos de un mismo aggregate cuando hay varias réplicas de Core.

El sistema requiere:

- Atomicidad entre operación de negocio y generación del evento.
- Garantía de **at-least-once**: si la operación persiste, el evento debe publicarse eventualmente.
- Orden razonable por aggregate (p. ej. todos los eventos de una misma apuesta en orden cronológico).
- Resiliencia ante caídas temporales de RabbitMQ, sin detener el flujo de negocio.

## Decisión

Implementar el **Outbox Pattern** en el Core:

- Introducir una tabla `outbox` en la misma base MySQL que las entidades de negocio.
- Insertar un registro en `outbox` dentro de la **misma transacción** que opera sobre `bets`, `wallets`, `events`, etc.
- Ejecutar un **Outbox Publisher Worker** que, periódicamente (p. ej. cada 3 segundos), lee los eventos pendientes, los publica en RabbitMQ y marca su `published_at`.

### Diseño adoptado

1. **Tabla `outbox` transaccional**

   Tabla en MySQL que actúa como cola de salida:

   - `aggregate_type`, `aggregate_id`: identifican el agregado de dominio (bet, wallet, event…).
   - `event_type`: tipo de evento de dominio (`audit.bet.placed`, `notification.week.report`, `odds.updated`, etc.).
   - `payload`: JSON con el evento serializado.
   - `created_at`: fecha de creación.
   - `published_at`: `NULL` mientras está pendiente; se completa al publicarse.

2. **Inserción en la misma transacción de negocio**

   En cada operación crítica (crear apuesta, cargar saldo, setear resultado):

   - Se ejecutan las operaciones de dominio sobre MySQL (INSERT/UPDATE).
   - Se inserta un registro en `outbox` con el evento correspondiente.
   - **Todo commitea o rollbackea junto**: si falla algo, ni la operación ni el evento quedan persistidos.

3. **Worker de publicación (`outboxPublisher`)**

   Proceso en background que:

   - Lee periódicamente los registros con `published_at IS NULL`, ordenados por `created_at`.
   - Publica cada evento a RabbitMQ (exchange `events.topic`) usando `event_type` como routing key.
   - Actualiza `published_at` al publicarse correctamente.
   - Si la publicación falla (RabbitMQ caído, error de red), deja el registro como pendiente para reintento posterior.

4. **Eventos de dominio publicados**

   Algunos ejemplos:

   - `audit.bet.placed`, `audit.bet.won`, `audit.bet.lost`, `audit.wallet.loaded`, `audit.result.set` → consumidos por Audit Worker.
   - `notification.profitability.report`, `notification.week.report`, `notification.bet.placed`, `notification.wallet.loaded` → consumidos por Notification Service.
   - `odds.updated`, `result.set` → consumidos por Web API para broadcast vía SSE.

De esta forma, mientras MySQL esté disponible, el sistema puede seguir aceptando operaciones de negocio, incluso si RabbitMQ está temporalmente caído: los eventos quedan en `outbox` y se publican cuando el broker vuelve a estar operativo.

## Alternativas consideradas

### 1. Dual write (MySQL + RabbitMQ directo)

**Descripción:** ejecutar la transacción en MySQL y, después del commit, llamar a `RabbitMQ.publish()`.

**Problemas:**

- Puede haber apuesta sin evento (RabbitMQ caído o crash post-commit).
- Puede haber evento sin entidad (publicar y luego rollback).
- Cada servicio que produce eventos debería implementar su propia lógica de retry y almacenamiento temporal.
- Con varias réplicas de Core, el orden entre eventos del mismo aggregate no está controlado.

**Resultado:** Rechazada por inconsistencia y complejidad repartida en todos los servicios.

### 2. Two-Phase Commit (2PC) MySQL + RabbitMQ

**Descripción:** coordinar una transacción distribuida entre MySQL y RabbitMQ.

**Problemas:**

- RabbitMQ no soporta 2PC real con MySQL.
- Introducir un transaction coordinator añade otro SPOF y mucha complejidad operativa.
- Penaliza el rendimiento de cada transacción (más round-trips, locks más largos).

**Resultado:** Rechazada por inviabilidad técnica y sobrecarga para el contexto del proyecto.

### 3. Event Sourcing / Event Store dedicado

**Descripción:** usar un event store (Kafka, EventStoreDB) como fuente de verdad y derivar el estado de MySQL como proyección.

**Problemas:**

- Exige cambiar el modelo mental y la arquitectura completa (event-first).
- Requiere más infraestructura crítica (nuevo datastore, proyecciones, snapshots, etc.).
- Sobredimensionado para el alcance y volumen de WLSB.

**Resultado:** Rechazada; se mantiene MySQL como fuente de verdad (ver ADR-013).

### 4. Change Data Capture (CDC) con Debezium

**Descripción:** capturar cambios en el binlog de MySQL y convertirlos en eventos.

**Problemas:**

- Requiere Kafka, Kafka Connect, Debezium y configuración compleja.
- Los cambios son de bajo nivel (row-level), no eventos de dominio; hay que transformarlos.
- Latencia y operatividad desproporcionadas para el volumen actual.

**Resultado:** Rechazada; no se justifica para este proyecto académico.

## Consecuencias

### Positivas

- **Atomicidad fuerte:** La operación de negocio y la creación del evento forman parte de la misma transacción ACID de MySQL. No hay modo de que exista una apuesta sin su evento o al revés.
- **At-least-once delivery:** Mientras el registro siga en `outbox` con `published_at = NULL`, el worker seguirá intentando publicarlo. Si RabbitMQ se cae y luego vuelve, los eventos acumulados se envían en bloque.
- **Aislamiento de la complejidad:** Toda la lógica de publicación confiable vive en el Core y en un único worker. Otros servicios se limitan a consumir de RabbitMQ.
- **Desacoplamiento temporal:** El Core no depende del tiempo de respuesta de RabbitMQ ni de los consumidores para completar la operación de negocio.
- **Observabilidad simple:** El número de eventos pendientes (`COUNT(*) FROM outbox WHERE published_at IS NULL`) se expone como métrica en `/metrics` (ver ADR-014) y permite detectar rápidamente problemas de publicación.

### Negativas

- **Latencia añadida en eventos asíncronos:** Los eventos no se publican “al milisegundo”; dependen del intervalo del worker (p. ej. hasta ~3s de delay). Aceptable para auditoría y notificaciones, no tanto para casos de “tiempo real duro”.
- **Posibles duplicados:** Es un sistema **at-least-once**, no exactly-once. Si el worker crashea después de publicar pero antes de marcar `published_at`, el evento puede enviarse dos veces. Los consumidores deben ser idempotentes.
- **Carga de mantenimiento de la tabla `outbox`:** Sin tareas de limpieza, la tabla crecería indefinidamente. Es necesario definir políticas de purge/archivado (p. ej. borrar eventos antiguos de más de X días).
- **Nuevo SPOF lógico (worker de outbox):** Si el Outbox Publisher está caído, las operaciones de negocio siguen funcionando, pero los eventos dejan de salir hacia RabbitMQ. Hay que monitorizarlo y reiniciarlo automáticamente (Docker `restart: unless-stopped` + métricas).

---

**Última actualización:** 2025-11-19  
**Autor:** Equipo WLSB  
**Estado:** Aceptado
