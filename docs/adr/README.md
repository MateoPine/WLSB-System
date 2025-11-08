# Architecture Decision Records (ADRs)

Este directorio contiene los registros de decisiones arquitectónicas (ADRs) del sistema WLSB.

## ¿Qué es un ADR?

Un ADR documenta una decisión arquitectónica significativa junto con su contexto y consecuencias. Sirve para:

- 📚 **Documentar el "por qué"** detrás de decisiones técnicas importantes
- 🧭 **Guiar a nuevos desarrolladores** en el razonamiento arquitectónico
- 🔍 **Facilitar auditorías** y revisiones de arquitectura
- 💡 **Evitar reconsiderar** decisiones ya tomadas sin contexto

## Formato

Seguimos el formato de Michael Nygard:

```markdown
# ADR-XXX: Título Descriptivo

## Estado
[Propuesto | Aceptado | Rechazado | Deprecado | Superseded by ADR-YYY]

## Contexto
¿Qué problema estamos resolviendo? ¿Qué restricciones tenemos?

## Decisión
¿Qué decidimos hacer?

## Alternativas Consideradas
¿Qué otras opciones evaluamos y por qué las rechazamos?

## Consecuencias
¿Cuáles son las ventajas y desventajas de esta decisión?
```

## Índice de ADRs

| #   | Título | Estado | Fecha |
|-----|--------|--------|-------|
| [001](./ADR-001-async-workers-for-lso-processing.md) | Workers Asíncronos para Procesamiento de Eventos LSO | Aceptado | 2025-11-07 |
| [002](./ADR-002-polyglot-persistence-mysql-mongodb-redis.md) | Polyglot Persistence - MySQL, MongoDB y Redis | Aceptado | 2025-11-07 |
| [003](./ADR-003-outbox-pattern-for-reliable-event-publishing.md) | Outbox Pattern para Publicación Confiable de Eventos | Aceptado | 2025-11-07 |
| [004](./ADR-004-hybrid-architecture-soa-and-event-driven.md) | Arquitectura Híbrida SOA + Event-Driven | Aceptado | 2025-11-07 |
| [005](./ADR-005-separation-web-api-and-core-services.md) | Separación de Web API y Core Service | Aceptado | 2025-11-07 |
| [006](./ADR-006-jws-rs256-for-lso-message-signing.md) | JWS con RS256 para Firma de Mensajes LSO | Aceptado | 2025-11-07 |
| [007](./ADR-007-redis-anti-replay-and-distributed-locks.md) | Redis para Anti-Replay Protection y Distributed Locks | Aceptado | 2025-11-07 |
| [008](./ADR-008-rabbitmq-as-message-broker.md) | RabbitMQ como Message Broker | Aceptado | 2025-11-07 |
| [009](./ADR-009-gemini-ai-for-fixture-generation.md) | Google Gemini AI para Generación de Fixtures | Aceptado | 2025-11-07 |
| [010](./ADR-010-nginx-as-reverse-proxy.md) | Nginx como Reverse Proxy | Aceptado | 2025-11-07 |
| [011](./ADR-011-data-duplication-outbox-and-auditlog.md) | Duplicación Parcial de Datos entre Outbox y AuditLog | Aceptado | 2025-11-07 |

## Cuándo Crear un ADR

Crea un ADR cuando tomes decisiones sobre:

- ✅ Patrones arquitectónicos (microservicios, event-driven, SOA)
- ✅ Tecnologías de infraestructura (bases de datos, message brokers)
- ✅ Integraciones externas (APIs de terceros, servicios cloud)
- ✅ Decisiones de seguridad (autenticación, encriptación, firmas)
- ✅ Cambios significativos en el diseño del sistema

No necesitas un ADR para:

- ❌ Cambios menores de implementación
- ❌ Refactors que no afectan la arquitectura
- ❌ Fixes de bugs
- ❌ Decisiones reversibles sin costo

## Cómo Crear un Nuevo ADR

1. Copia la plantilla de un ADR existente
2. Asigna el siguiente número secuencial (ADR-002, ADR-003, etc.)
3. Usa un título descriptivo en el formato: `ADR-XXX-descripcion-con-guiones.md`
4. Completa todas las secciones con detalle
5. Actualiza este README con el nuevo ADR en el índice
6. Commitea el ADR junto con el código que implementa la decisión

## Proceso de Aprobación

1. **Propuesto**: El ADR se crea y se discute en PR
2. **Aceptado**: El equipo aprueba la decisión (merge del PR)
3. **Rechazado**: Se documenta por qué no se siguió esa dirección
4. **Deprecado**: La decisión ya no aplica, pero se mantiene el historial
5. **Superseded**: Reemplazado por un ADR más nuevo (referencia cruzada)

## Referencias

- [ADRs de Michael Nygard](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [ADR GitHub Organization](https://adr.github.io/)
- [Ejemplos de ADRs](https://github.com/joelparkerhenderson/architecture-decision-record)

---

**Mantenido por**: Equipo WLSB
**Última actualización**: 2025-11-07
