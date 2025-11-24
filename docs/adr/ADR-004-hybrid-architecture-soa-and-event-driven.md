# ADR 4: Arquitectura Híbrida SOA + Event-Driven

El sistema WLSB necesita manejar dos tipos de interacciones fundamentalmente diferentes. Las interacciones síncronas user-facing (login, apuestas, consulta de balance) requieren latencia crítica <500ms, cliente espera respuesta, request/response claro y transacciones ACID. Las interacciones asíncronas de background e integraciones (eventos LSO en batch, auditoría en MongoDB, notificaciones a Slack, reportes semanales) toleran latencia >1s, cliente no espera respuesta, son fire-and-forget con consistencia eventual, y necesitan alta resiliencia con retry.

Forzar todo a un solo paradigma crea problemas. Si usamos solo SOA HTTP: notificaciones Slack bloquean transacciones críticas, MongoDB caído hace que apuestas fallen, procesamiento LSO batch causa timeouts, y no hay retry automático. Si usamos solo Event-Driven: usuario espera eventos asincrónicos para login, consulta de balance requiere reconstruir estado desde eventos, hay complejidad innecesaria en flows read-only, y debugging es difícil por flujo distribuido.

## Decisión

Nosotros implementaremos arquitectura híbrida que usa SOA (HTTP) para interacciones síncronas y Event-Driven (RabbitMQ) para asíncronas. Usaremos HTTP cuando el cliente espera respuesta inmediata, la latencia <500ms es requerida, el request/response es simple, y las operaciones son idempotentes y rápidas (login, GET /events, GET /wallets/:id/balance, POST /bets). Usaremos RabbitMQ cuando el procesamiento puede ser batch o intensivo, la latencia >1s es aceptable, se requiere retry automático, hay alto volumen de mensajes, o integraciones externas (auditoría en MongoDB, notificaciones Slack, procesamiento LSO, reportes semanales).

## Justificación

Rechazamos SOA puro (solo HTTP) porque genera acoplamiento temporal (MongoDB caído bloquea Core), cadena de llamadas HTTP acumula latencia, HTTP requiere retry manual en cada capa, fallo en Slack bloquea todo el pipeline, y no se puede paralelizar consumidores fácilmente.

Rechazamos Event-Driven puro (todo RabbitMQ) porque genera latencia inaceptable donde usuario espera mientras evento se procesa, complejidad innecesaria para GET /events que no necesita mensajería, llamadas síncronos se vuelven asincrónicos sin razón dificultando debugging.

Rechazamos Microservicios puros (1 servicio por dominio) porque genera complejidad extrema con >10 servicios independientes para desarrollarlo en 1 mes con un equipo de 3 desarroladores.

La arquitectura híbrida usa cada patrón donde aporta más valor: latencia baja con HTTP, resiliencia en background con RabbitMQ.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Lo mejor de dos mundos: Latencia baja (HTTP <500ms) y resiliencia en background (RabbitMQ retry)
- Simplicidad donde importa: GET /events no necesita reconstruir estado desde eventos, login no requiere event sourcing
- Resiliencia en integraciones: Slack caído no bloquea apuestas, MongoDB caido no impide transacciones en MySQL
- Escalabilidad selectiva: HTTP services escalan horizontalmente con Nginx, workers escalan con múltiples consumers de RabbitMQ
- Debugging razonable: llamadas HTTP tienen logs lineales fáciles de seguir

**Negativas:**
- Dos paradigmas que aprender: Equipo debe entender HTTP REST + Event-Driven.
- Complejidad arquitectónica: No es una arquitectura que el equipo este acostumbrado
- Consistencia eventual parcial: Los dato en MySQL pueden estar adelantados a MongoDB (auditoría); ademas notificaciones Slack tienen delay
- Dos sistemas de comunicación que monitorear: HTTP endpoints + RabbitMQ queues; alertas en ambos lados. Mitigado con monitoreo unificado via healthchecks en docker-compose
