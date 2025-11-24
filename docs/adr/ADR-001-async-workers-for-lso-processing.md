# ADR 1: Workers Asíncronos para Procesamiento de Eventos LSO

El sistema WLSB necesita procesar eventos deportivos en tiempo real provenientes del sistema LSO (Live Sports Odds). El flujo incluye generación de fixtures con Gemini AI, firma de mensajes con JWS, y persistencia en MySQL. Los requisitos críticos incluyen alto volumen de fixtures en batch (10-50 eventos por request), firma criptográfica costosa con RS256, validación estricta de JWS y anti-replay, idempotencia con distributed locks, y resiliencia ante fallos.

La arquitectura base SOA con comunicación HTTP síncrona presenta problemas significativos: acoplamiento temporal (si Core está caído, el generator falla), timeouts en procesamiento largo (firmar 50 eventos puede tomar > 30 s), sin retry automático si falla un evento, dificultad para escalar horizontalmente, y backpressure que bloquea todo el pipeline.

## Decisión

Nosotros implementaremos workers asíncronos que consumen mensajes de RabbitMQ en lugar de comunicación HTTP síncrona para el flujo LSO. Desplegaremos dos workers principales: lso-adapter-worker que consume de lso.generator.output.queue, firma mensajes con JWS y publica a lso.incoming.queue; y lso-worker en wlsb-core que consume de lso.incoming.queue, verifica firmas JWS, realiza checks anti-replay en Redis, y persiste en MySQL con transacciones.

## Justificación

Rechazamos SOA puro (HTTP síncrono) porque causa timeouts en batches grandes, no ofrece retry automático, genera acoplamiento temporal entre servicios, es difícil de escalar y no tiene control de backpressure.

Rechazamos webhooks con retry manual porque requiere implementar retry logic compleja, necesita base de datos adicional para tracking, no garantiza orden y dificulta debugging.

Rechazamos polling desde Core porque genera latencia alta (hasta X segundos), desperdicia recursos en polling vacío, no es apto para tiempo real y complica sincronización.

Rechazamos arquitectura event-driven pura (todo vía RabbitMQ incluyendo web-api ↔ core) porque es sobreingeniería para requests síncronos simples, agrega complejidad innecesaria en flows read-only, dificulta debugging y es inconsistente con la arquitectura SOA existente.

Los workers asíncronos con RabbitMQ son ideales porque permiten procesamiento batch con firma criptográfica costosa, no requieren respuesta inmediata, necesitan retry automático y manejan alto volumen de mensajes.

## Estado

Aceptado

## Consecuencias

*Positivas:*
- Desacoplamiento temporal: Generator y Core pueden estar down independientemente
- Retry automático: RabbitMQ reintenta mensajes en caso de fallo con NACK + requeue
- Escalabilidad horizontal: lso-worker con 2 réplicas Docker (deploy.replicas) más N workers en paralelo
- Backpressure controlado: Prefetch configurado en 5 mensajes simultáneos (tuned en Sprint 17)
- Observabilidad: RabbitMQ Management UI muestra estado de colas
- Exactly-once semantics: Anti-replay con Redis y distributed locks previenen duplicados
- Resiliencia: Mensajes persisten en disco si RabbitMQ se reinicia
- Separación de responsabilidades: Workers dedicados a procesamiento intensivo

*Negativas:*
- Complejidad arquitectónica: Mezcla SOA (HTTP) con Event-Driven (RabbitMQ), requiere documentar claramente qué flows son síncronos vs asíncronos
- Dependencia adicional: RabbitMQ como infraestructura crítica
- Debugging más difícil: Flujo asíncrono requiere correlationIds (JTI) y logs distribuidos estructurados
- Latencia: Tiempo de procesamiento mayor que HTTP síncrono por estar en queue, aunque aceptable para LSO donde eventos cambian cada minutos
- Consistencia eventual: Core puede estar temporalmente out-of-sync con generator
- Operational overhead: Monitoreo de colas, dead letters, memoria/disco de RabbitMQ; requiere healthchecks en workers y alertas en queue depth