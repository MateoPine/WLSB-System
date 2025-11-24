# ADR 8: RabbitMQ como message broker central

La arquitectura multi-servicio de WLSB (ver ADR-004 y ADR-005) requiere mensajería asíncrona robusta para varios flujos clave: patrón Outbox (Core publica eventos de dominio hacia auditoría y notificaciones), pipeline LSO completo (Generator → Adapter Worker → Adapter → LSO Workers), notificaciones hacia Slack (Notification Service), actualizaciones en tiempo real vía SSE (Core → Web API) y registro de eventos auditables en MongoDB.

Los requisitos principales son: routing flexible con distintos consumidores según tipo de evento, soporte de reintentos con ACK/NACK y requeue, durabilidad de mensajes ante reinicios del broker, control de backpressure mediante `prefetch`, uso de dead-letter queues (DLQ) para fallos permanentes, interfaz de administración rica para monitoreo de colas/exchanges/consumidores y ejecución on-premise sin depender de servicios cloud.

## Decisión

Adoptar **RabbitMQ 3.12** con plugin de management como message broker central del sistema.

Se definen **tres exchanges principales** que orquestan la comunicación asíncrona:

### 1. Exchange `events.topic` (tipo *topic*)

Maneja eventos de dominio del Core (patrón Outbox) y actualizaciones en tiempo real (SSE).

**Routing keys publicadas (ejemplos):**

- `audit.bet.placed`, `audit.bet.won`, `audit.bet.lost` (apuestas)
- `audit.wallet.loaded` (carga de saldo)
- `audit.result.set` (resultado de evento deportivo)
- `audit.reports.generated` (reportes semanales)
- `audit.filters.created/updated/deleted` (gestión de filtros)
- `notification.bet.placed`, `notification.wallet.loaded` (notificaciones de negocio)
- `notification.profitability.report`, `notification.week.report` (rentabilidad)
- `odds.updated` (actualización de odds para SSE)
- `result.set` (resultado de eventos para SSE)

**Bindings:**

- `audit.#` → `audit.queue` (consumido por Audit Worker en Core)
- `notification.#` → `notifications.queue` (consumido por Notification Service)
- `odds.updated` → fan-out SSE en Web API (múltiples réplicas)
- `result.set` → fan-out SSE en Web API (múltiples réplicas)

### 2. Exchange `lso.generator.output` (tipo *direct*)

Pipeline de generación de fixtures deportivos.

- Routing key: `fixtures`  
- Binding: `fixtures` → `lso.generator.output.queue` (consumido por LSO Adapter Worker)

Flujo: **LSO Generator** publica fixtures → **LSO Adapter Worker** consume y envía al Adapter para firma JWS.

### 3. Exchange `lso.incoming` (tipo *direct*)

Pipeline de procesamiento de mensajes LSO firmados.

- Routing key: `events`  
- Binding: `events` → `lso.incoming.queue` (consumido por LSO Workers; 2 réplicas × 2 workers PM2)

Flujo: **LSO Adapter** firma mensajes → publica en `lso.incoming` → **LSO Workers** consumen aplicando verificación JWS, anti-replay en Redis y locks distribuidos antes de escribir en MySQL.

### Configuración de colas

Todas las colas se configuran como durables (`durable: true`) y los mensajes como persistentes (`persistent: true`) para garantizar supervivencia ante reinicios del broker. Los consumidores utilizan:

- **ACK/NACK manual con requeue** para reintentos automáticos en errores transitorios (timeouts, deadlocks, fallos de red)
- **Prefetch limitado** (5–10 mensajes por worker) para aplicar backpressure y proteger workers lentos
- **DLQ** (dead-lettering) a través de estrategias de requeue limitado y colas dedicadas para mensajes con fallos permanentes

## Justificación

Se evaluó y descartó usar BullMQ (Redis-based) como mecanismo principal de colas:

- No ofrece routing por topic de forma nativa, lo que obliga a multiplicar colas para cubrir escenarios con varios consumidores.
- No dispone de una abstracción de exchanges ni de un modelo tan expresivo para pub/sub como AMQP.
- Funcionalidades avanzadas como DLQ y colas con prioridad son más limitadas o exigen lógica adicional.
- La interfaz de administración es menos completa que la Management UI de RabbitMQ.

BullMQ sería razonable si solo se necesitaran colas sencillas apoyadas en Redis, pero en WLSB se requiere una backbone de eventos con routing complejo y soporte explícito para patrones como Outbox y pipelines LSO.

RabbitMQ, en cambio:

- Proporciona routing flexible mediante exchanges `topic` y `direct`.
- Soporta reintentos sin lógica custom usando NACK + requeue.
- Ofrece una Management UI muy completa para monitorear colas, exchanges y consumidores en tiempo real.
- Garantiza durabilidad de mensajes en disco, sobreviviendo a reinicios del broker.
- Permite controlar backpressure vía `prefetch`, evitando que workers saturados colapsen el sistema.
- Implementa el protocolo estándar AMQP 0-9-1, con amplia adopción, tooling maduro y buena documentación.

Dado que el volumen esperado es moderado (< 1.000 mensajes/segundo), la menor velocidad teórica frente a soluciones basadas en Redis no representa un problema en este contexto.

## Estado

Aceptado

## Consecuencias

**Positivas**

- **Routing flexible con topic exchanges**  
  `events.topic` permite patrones como `audit.#` y `notification.#`, enviando un mismo evento a múltiples consumidores (Audit Worker, Notification Service, Web API para SSE) sin acoplar productores a consumidores específicos.

- **Desacoplamiento entre servicios**  
  - Core publica eventos de dominio vía Outbox sin conocer quién los consume.  
  - Web API recibe actualizaciones de odds/resultados desde RabbitMQ y las reenvía vía SSE sin hacer llamadas síncronas al Core.  
  - Notification Service consume eventos sin bloquear el flujo de negocio.  
  - El pipeline LSO (Generator → Adapter Worker → Adapter → LSO Workers) opera de forma completamente asíncrona.

- **Reintentos automáticos sin lógica ad-hoc**  
  El uso de ACK/NACK con requeue permite que errores transitorios (timeouts de MySQL, deadlocks temporales) se reintenten automáticamente sin repetir lógica de retry en cada worker.

- **Backpressure y protección frente a sobrecarga**  
  El `prefetch` configurado en los consumidores (p. ej. 5 mensajes por LSO Worker) evita que estos reciban más mensajes de los que pueden procesar, protegiendo memoria y evitando fallas en cascada.

- **Visibilidad operativa**  
  La Management UI (puerto 15672) permite:  
  - Ver tasas de consumo y mensajes en cola en tiempo real.  
  - Detectar cuellos de botella (por ejemplo, acumulación en `lso.incoming.queue`).  
  - Realizar acciones manuales (purge, requeue) en entornos de testing o incidentes.  

- **Durabilidad y soporte al patrón Outbox**  
  Colas durables + mensajes persistentes garantizan que eventos críticos (apuestas, cargas de saldo, resultados) sobreviven a reinicios del broker. El patrón Outbox asegura at-least-once delivery desde el Core incluso si RabbitMQ tiene fallos transitorios.

- **Soporte directo para SSE en tiempo real**  
  Eventos `odds.updated` y `result.set` se publican en `events.topic`, RabbitMQ hace fan-out a las réplicas de Web API y estas retransmiten vía SSE a los clientes conectados, evitando polling periódico.

**Negativas**

- **Single Point of Failure (SPOF)**  
  En modo single-node, RabbitMQ es un SPOF. Si el broker cae:  
  - El Core no puede publicar el Outbox (los eventos se acumulan en MySQL).  
  - LSO Workers dejan de procesar fixtures.  
  - Notification Service no envía notificaciones.  
  - Web API no recibe nuevas actualizaciones para SSE.  

  *Mitigación aceptada:* para el contexto académico se asume este riesgo; en producción se necesitaría un cluster RabbitMQ con quorum queues.

- **Más infraestructura a operar**  
  Se suma un servicio adicional a desplegar, monitorear y respaldar (Docker Compose, health checks, configuración, logs). El broker consume memoria adicional (~500 MB bajo carga moderada).  

- **Curva de aprendizaje**  
  El equipo debe entender exchanges, queues, bindings, routing keys, semántica de ACK/NACK, `prefetch`, durabilidad vs rendimiento, etc. Se mitiga con este ADR, documentación interna y ejemplos en código.

- **Mayor complejidad de debugging distribuido**  
  Problemas pueden aparecer en distintos puntos: publicaciones fallidas, consumidores que reintentan indefinidamente, mensajes inválidos atascados, particiones de red, etc. Se necesita logging estructurado, correlación por `X-Request-ID` y uso activo de la Management UI.

- **Overhead de serialización/deserialización**  
  Cada mensaje implica serializar JSON, transmitir vía AMQP y deserializar en el consumidor, añadiendo unos milisegundos frente a llamadas directas en memoria. Para eventos asíncronos (auditoría, notificaciones, LSO) es aceptable, pero no sería adecuado para flujos ultra-latency-sensitive.

- **Gestión de mensajes con errores permanentes**  
  Sin configuración explícita de DLQ, mensajes con errores no transitorios podrían reintentarse indefinidamente. Actualmente se confía en límites de requeue y manejo manual desde la UI; como mejora futura se plantea configurar DLQs con `x-dead-letter-exchange` y políticas de retry bien definidas.

- **Rendimiento inferior a colas basadas en Redis**  
  RabbitMQ ofrece throughput del orden de 10–50k mensajes/s en hardware estándar, frente a >100k msgs/s posible con Redis. Para el volumen previsto en WLSB (<1k msgs/s) esto no es limitante, pero sí sería un factor a considerar en escenarios de escalado extremo.
