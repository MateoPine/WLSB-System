# ADR 14: Sistema de monitoring, métricas y structured logging

## Estado

Aceptado – 2025-11-19

## Contexto

Con la arquitectura multi-servicio de WLSB (ver ADR-005), que incluye **9 servicios de aplicación** desplegados en múltiples réplicas, se vuelve imprescindible contar con **observabilidad** para:

- Monitorear el estado de todos los componentes (Web API, Core, LSO Workers, Payment Service, Notification Service, LSO Generator, LSO Adapter, LSO Adapter Worker).
- Detectar problemas de infraestructura compartida (RabbitMQ, Redis, MySQL, MongoDB) antes de que impacten a los usuarios.
- Correlacionar requests que atraviesan varios servicios (Nginx → Web API → Core → Payment / Notification).
- Entender el comportamiento de colas, caché y pools de conexiones bajo carga.

Sin un sistema de métricas y logging estructurado, el sistema se vuelve una “caja negra”: es difícil saber qué réplica falla, dónde se acumulan los mensajes o en qué servicio se originó realmente un error.

## Decisión

Implementar un **MVP de observabilidad** basado en:

1. **Endpoints `/metrics` por servicio** con información JSON propia y, en el caso de Core, métricas agregadas de infraestructura compartida.
2. **Logging estructurado en formato JSON** con **Correlation ID** propagado entre servicios mediante `X-Correlation-ID` / `X-Request-ID`.
3. Diferenciación clara entre:
   - `/health`: check rápido para load balancers/probes.
   - `/metrics`: snapshot detallado para debugging y monitoreo manual.

No se adopta aún un stack completo de observabilidad (Prometheus/Grafana, ELK, APM comercial); se deja como evolución futura.

### 1. Endpoints de métricas

Cada servicio expone un endpoint `/metrics` con métricas relevantes:

| Servicio              | Endpoint                               | Métricas principales                                   |
|-----------------------|----------------------------------------|--------------------------------------------------------|
| Core (2 réplicas)     | `http://core:3001/metrics`             | RabbitMQ, Redis, MySQL pool, workers, outbox, negocio |
| Web API (2 réplicas)  | `http://web-api:3000/metrics`          | hit rate Redis, rate limiting, sesiones, Core latency |
| LSO Workers           | Incluidos dentro de métricas de Core   | mensajes procesados, anti-replay, locks, tiempos      |
| Payment Service       | `http://payment-service:3005/metrics`  | tokens en Redis, tasas de tokenización/cobro          |
| Notification Service  | `http://notification-service:3002/metrics` | consumo de RabbitMQ, llamadas a Slack                |
| LSO Generator         | `http://lso-generator:3004/metrics`    | fixtures generados, llamadas a Gemini, publish rate   |
| LSO Adapter           | `http://lso-adapter:3003/metrics`      | JWS signing rate, dedupe, publish a RabbitMQ          |

El **Core** actúa como punto de observabilidad “más rico”, recolectando además métricas de:

- **RabbitMQ**: conexión, colas clave (`audit.queue`, `notifications.queue`, `lso.generator.output.queue`, `lso.incoming.queue`), `messages_ready`, `messages_unacked`, `consumers`, publish/deliver rate.
- **Redis**: memoria usada, `connected_clients`, `hit_rate` (hits vs misses), `expired_keys`, `evicted_keys`, y conteos aproximados por patrones (`rate:*`, `session:*`, `jti:*`, `lock:*`, etc.).
- **MySQL**: estado de conexión, tamaño del pool, conexiones disponibles, conexiones esperando.

Esto permite detectar de forma básica:

- Colas acumulándose (workers caídos o lentos).
- Caché ineficiente (hit rate bajo → sobrecarga al Core).
- Problemas de pool de conexiones (exhaustion / starvation).
- Riesgos de memoria y eviction en Redis.

### 2. Logging estructurado con Correlation ID

Se define un **logger común** (por servicio) que escribe logs en JSON con los campos:

- `timestamp`
- `level` (info, error, warn…)
- `message`
- `correlationId`
- `service`
- `data` (payload opcional)

Se utiliza **AsyncLocalStorage** en Node.js para mantener el `correlationId` y el nombre del servicio a lo largo del flujo asíncrono dentro de cada servicio. De esta forma:

- El middleware HTTP de cada servicio:
  - Lee `X-Request-ID` / `X-Correlation-ID` si viene de upstream o genera uno nuevo.
  - Lo guarda en el contexto de AsyncLocalStorage.
  - Lo devuelve en la respuesta (`X-Correlation-ID`).
- Las llamadas entre servicios (Web API → Core, Core → Payment) siempre incluyen el header `X-Correlation-ID`.
- Los mensajes en RabbitMQ (p. ej. `events.topic`) incluyen el `correlationId` en las propiedades AMQP.
- Los consumers (Notification Service, Audit Worker, etc.) extraen el `correlationId` del mensaje y lo usan para loguear.

Resultado: es posible seguir una request completa en los logs filtrando por un solo `correlationId`, incluso si pasó por 3 servicios HTTP y 2 consumers de RabbitMQ.

### 3. `/health` vs `/metrics`

- `/health`: endpoint muy liviano, pensado para Nginx y futuros probes (solo indica “up/down” y checks básicos).
- `/metrics`: endpoint más pesado que puede realizar llamadas a RabbitMQ, Redis, MySQL y construir un snapshot detallado del estado.

El diseño asume que `/metrics` se invoca esporádicamente (por operadores o herramientas) y no en cada request de usuario.

## Alternativas consideradas

### Alternativa 1: Prometheus + Grafana

- **Ventajas**: scraping periódico de métricas, almacenamiento time-series, dashboards y alertas.
- **Rechazada por ahora**: complejidad operativa extra (exporters, configuración, dashboards) y sobrecarga innecesaria para el alcance académico actual.

Se deja como evolución natural cuando la app requiera monitoreo continuo y alertas automáticas.

### Alternativa 2: ELK (Elasticsearch + Logstash + Kibana)

- **Ventajas**: centralización de logs, búsquedas avanzadas, dashboards.
- **Rechazada para MVP**: coste de infraestructura y configuración elevado; JSON logs + `grep`/`jq` son suficientes en este contexto.

### Alternativa 3: APM comercial (Datadog, New Relic, etc.)

- **Ventajas**: trazas, métricas, logs y alertas integradas.
- **Rechazada**: licenciamiento, dependencia de terceros y sobre-dimensionado para el proyecto.

## Consecuencias

### Positivas

- **Visibilidad básica pero completa**  
  Hay un lugar claro (`/metrics`) donde ver la salud de colas, caché, base de datos y workers sin necesidad de acceder manualmente a cada herramienta.

- **Debugging distribuido más simple**  
  El uso de `correlationId` permite reconstruir el recorrido de una request a través de múltiples servicios y consumidores de mensajes.

- **Detección temprana de problemas**  
  Colas creciendo, `hit_rate` bajo en Redis, pool de MySQL exhausto o falta de consumers se detectan inspeccionando métricas, antes de llegar a un downtime total.

- **Logs parseables y automatizables**  
  El formato JSON posibilita usar herramientas como `jq`, futuros pipelines de logs o integración con ELK sin cambios en el código.

- **Bajo overhead y complejidad**  
  No se introduce Prometheus, ELK ni APM; el sistema de métricas vive dentro de la propia aplicación y se consulta “on demand”.

### Negativas

- **Sin time-series ni alertas automáticas**  
  Las métricas son snapshots puntuales; no hay histórico ni alertas configuradas. La detección de problemas depende de inspecciones manuales o scripts ad-hoc.

- **Cobertura limitada de métricas**  
  El MVP se centra en colas, caché y pool; no cubre en detalle CPU, memoria por proceso o métricas de sistema operativo. Sería necesario complementarlo con herramientas externas.

- **Coste de mantenimiento de código de métricas**  
  La lógica de recolección (RabbitMQ HTTP API, Redis INFO, pools de Sequelize, etc.) vive en el código, y hay que mantenerla si cambian endpoints o librerías.

- **Riesgo de endpoints pesados**  
  Si `/metrics` realiza demasiadas operaciones costosas (p. ej. muchos `SCAN` en Redis), podría volverse lento. Hay que usarlo con moderación y optimizar si se vuelve un cuello de botella.

## Uso recomendado

- **Operaciones**:
  - `curl http://nginx/core/metrics | jq` para snapshot global del Core e infraestructura.
  - Revisar colas RabbitMQ, `hit_rate` de Redis y pool de MySQL como primeros indicadores de problemas.

- **Debugging**:
  - Extraer un `X-Correlation-ID` de una respuesta o de logs.
  - Usar `grep`/`jq` para filtrar todos los logs de todos los servicios por ese `correlationId` y reconstruir la traza.

---

**Última actualización:** 2025-11-19  
**Autor:** Equipo WLSB  
**Estado:** Aceptado
