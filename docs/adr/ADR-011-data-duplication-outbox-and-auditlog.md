# ADR 11: Duplicación Parcial de Datos entre Outbox y AuditLog

El sistema WLSB utiliza dos mecanismos para tracking de eventos: tabla Outbox en MySQL que garantiza publicación confiable de eventos a RabbitMQ (Outbox Pattern), y colección AuditLog en MongoDB para Event Sourcing con auditoría inmutable y reconstrucción de estado. Cuando se crea una apuesta, el evento aparece en ambos lugares: primero en Outbox (transaccionalmente con la operación de negocio), luego publicado a RabbitMQ por el worker, y finalmente persistido en AuditLog por el Audit Worker.

Esto genera aparente duplicación con preocupaciones típicas: almacenamiento duplicado, inconsistencia si uno falla, complejidad de mantener 2 sistemas, y confusión sobre cuál es source of truth. Sin embargo, los dos sistemas tienen propósitos fundamentalmente diferentes: Outbox es para delivery guarantee (temporal, modificable, transaccional, cleanup después de 30 días), mientras AuditLog es para event sourcing (permanente, inmutable, async, retention de años).

## Decisión

Nosotros aceptaremos la duplicación parcial como necesaria dado que ambos sistemas tienen propósitos distintos. Outbox permanecerá en MySQL para mantener atomicidad con operaciones de negocio, con cleanup manual recomendado después de 30 días (recomendado). AuditLog permanecerá en MongoDB como registro inmutable para compliance y event sourcing, con datos enriquecidos (actor, metadata) y retention de años. Los dos sistemas coexistirán con diferentes lifecycles y contenidos.

## Justificación

Rechazamos usar solo Outbox (sin MongoDB) porque Outbox se limpia después de 30 días perdiendo historia, MySQL no está optimizado para time-series queries, el schema es rígido sin poder evolucionar eventos fácilmente, y published_at se modifica por lo que no es event sourcing verdadero inmutable.

Rechazamos usar solo AuditLog (sin Outbox) porque genera el dual-write problem sin atomicidad entre MySQL y RabbitMQ, los eventos se pierden si RabbitMQ está caído, y sin Outbox no hay worker que reintente publicar (ver ADR-003 que explica por qué Outbox Pattern es necesario para garantías de entrega).

Rechazamos Outbox en MongoDB (en lugar de MySQL) porque generaría transacciones distribuidas con Bet en MySQL y Outbox en MongoDB (2 sistemas diferentes), el Outbox Pattern requiere atomicidad con la operación de negocio en la misma BD, y requeriría Saga pattern complejo para consistencia.

La analogía correcta es: Outbox es como "Sent Items" de Gmail (mensajes pendientes de enviar, se marcan como enviados, se pueden borrar después de X días), AuditLog es como "Email Archive" para compliance (copia inmutable de todos los emails, para auditoría legal, retención de 7 años). Nadie dice que "Sent Items duplica Email Archive" - son diferentes sistemas con diferentes propósitos.

## Estado

Aceptado

## Consecuencias

*Positivas:*
- Separation of Concerns perfecto: Outbox maneja delivery mechanism, AuditLog maneja immutable history
- Cada sistema optimizado para su caso: Outbox es transaccional con polling y cleanup automático; AuditLog es time-series, inmutable con retention largo
- Resiliencia: Si MongoDB cae, Outbox sigue funcionando; eventos se acumulan en Outbox y publican cuando MongoDB vuelve
- Compliance: AuditLog cumple requisitos legales (inmutable, 7 años retention); Outbox no necesita retention largo
- Performance: Outbox tiene queries rápidos de pending events (índice en published_at); AuditLog tiene queries históricos sin impactar Outbox

*Negativas:*
- Almacenamiento "duplicado": Mismo evento en 2 lugares temporalmente. Mitigado porque Outbox puede limpiarse después de 30 días (requiere implementar cleanup); costo es ~2.5MB/mes para 1k eventos/día
- Mantenimiento de 2 sistemas: Outbox cleanup job pendiente (MySQL) y AuditLog indexes (MongoDB). Requiere implementar cron job o scheduled task para eliminar eventos publicados > 30 días
- Posible inconsistencia temporal: Outbox tiene evento pero AuditLog aún no (delay de ~5s). Aceptable porque es consistencia eventual y no es problema para auditoría
- Complejidad conceptual: Nuevos devs pueden confundirse sobre propósito de cada uno. Mitigado con este ADR que documenta claramente la distinción