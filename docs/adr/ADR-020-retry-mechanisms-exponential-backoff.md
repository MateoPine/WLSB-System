# ADR 20: Mecanismos de Retry con Exponential Backoff y Jitter

El sistema WLSB enfrenta fallos transitorios que pueden resolverse con reintentos: optimistic locking conflicts cuando múltiples workers actualizan las mismas odds simultáneamente, database deadlocks cuando transacciones compiten por los mismos recursos, network timeouts con Redis/RabbitMQ/APIs externas, y servicios temporarily unavailable durante MySQL restarting, Redis failover, o rate limits 429.

Sin retry mechanism, fallos transitorios causan pérdida de operaciones permanentemente: odds desactualizadas donde usuarios apuestan con información incorrecta, eventos perdidos donde audit trail queda incompleto, pagos fallidos donde usuario no recibe payout, y métricas incorrectas que dificultan debugging.

Los requisitos son: reintentar operaciones que fallen por causas transitorias, no reintentar fallos permanentes (validation errors), evitar thundering herd con múltiples workers reintentando simultáneamente, backoff exponencial para reducir carga durante problemas, jitter para prevenir sincronización de reintentos, límite de reintentos para fail-fast después de N intentos, y observabilidad con logging de reintentos.

## Decisión

Nosotros implementaremos retry mechanism con exponential backoff y jitter aleatorio para operaciones que puedan fallar transitoriamente. La fórmula será: delay = min(maxDelay, baseDelay * (2^attempt)) + random(0, jitter). Los parámetros típicos serán: initialDelayMs 50 ms, maxDelay Ms 1000 ms, jitterMs 20 ms, maxRetries 3, backoffMultiplier 2. Implementaremos función retryWithBackoff genérica con predicates para detectar errores retryables: isOptimisticLockError (version conflicts), isDeadlockError (MySQL deadlocks), e isRetryableError (combinado). Usaremos onRetry callback para métricas con ConcurrencyMetricsService que trackea totalUpdates, optimisticLockConflicts, successfulUpdates, failedUpdates, totalRetries, retriesByAttempt, avgRetriesPerUpdate y maxRetriesReached.

## Justificación

Rechazamos Retry Infinito porque puede colgar indefinidamente si error es permanente, consume recursos indefinidamente, no es fail-fast, y no proporciona feedback de cuánto tiempo esperar.

Rechazamos Fixed Delay Retry (siempre mismo delay) porque causa thundering herd donde todos los workers reintentan al mismo tiempo amplificando el problema, delay fijo no es adaptativo a severidad del problema, y puede ser muy corto (desperdicia CPU) o muy largo (latencia alta).

Rechazamos Circuit Breaker sin Retry porque no resuelve fallos transitorios (un fallo único causa que operación falle), aunque es complementario para servicios externos que fallan frecuentemente.

Rechazamos Library de Retry (p-retry, async-retry) porque agrega dependencia adicional para ~50 LOC, ofrece menos control sobre predicates y métricas custom, y retry con backoff es fácil de implementar.

Exponential backoff con jitter es best practice de industria (AWS, Google Cloud, Microsoft), previene thundering herd distribuyendo reintentos en el tiempo, reduce carga durante problemas aumentando delays progresivamente, y es configurable con predicates para diferentes tipos de errores.

## Estado

Aceptado

## Consecuencias

*Positivas:*
- Resiliencia mejorada: Fallos transitorios resueltos automáticamente, 95% + success rate con retry vs 85% sin retry
- Thundering herd prevenido: Jitter aleatorio (0-20 ms) distribuye reintentos, reduce contención en recursos compartidos
- Observabilidad: Logs estructurados muestran reintentos y delays, ConcurrencyMetricsService rastrea optimisticLockConflicts y avgRetriesPerUpdate, fácil identificar problemas sistémicos
- Configurabilidad: maxRetries, baseDelay, maxDelay ajustables, predicates custom para diferentes errores, onRetry callback
- Fail-fast para errores permanentes: Validation errors no se reintentan, previene loops infinitos

*Negativas:*
- Latencia adicional: Operaciones con conflictos toman más tiempo, con 3 retries hasta ~370 ms adicionales. Aceptable para mayoría de casos
- Complejidad de debugging: Logs con múltiples reintentos pueden confundir. Mitigado con correlation IDs y structured logging
- Overhead de CPU: Reintentos consumen CPU durante backoff. Marginal y acumulativo con alto volumen pero reintentos son infrecuentes (< 5%)
- Risk de retry storms: Si error es sistémico (MySQL down) todos reintentan. Mitigado con circuit breaker como safety net (futuro)