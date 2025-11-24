# ADR 17: Estrategia de Rate Limiting Multi-Capa

El sistema WLSB Web API expone endpoints públicos y autenticados que pueden ser objeto de abuso. Los escenarios de ataque incluyen brute force attacks con intentos masivos de login que saturan la base de datos, resource exhaustion con consultas costosas ejecutadas repetidamente, DDoS attacks con tráfico malicioso desde múltiples IPs, y API scraping para extracción masiva de odds.

Sin rate limiting, un atacante puede ejecutar 10,000 requests de login en 10 segundos, causando 10,000 queries a MySQL, CPU al 100%, latencia de 10+ segundos para usuarios legítimos, y posible compromiso de cuentas. Los requisitos son: prevenir brute force en autenticación, proteger endpoints costosos, permitir tráfico legítimo sin afectar UX, proporcionar feedback claro con 429 y headers RFC, soportar diferentes límites por endpoint, ser escalable horizontalmente sin memoria local, y fail-open para disponibilidad sobre seguridad estricta.

## Decisión

Nosotros implementaremos rate limiting multi-capa con Redis-backed sliding window en application layer y límites adicionales en Nginx. En Layer 1 (Nginx), configuraremos limit_req_zone con 100 req/s por IP, burst de 20 requests, y status 503 para protección global contra DDoS masivos. En Layer 2 (Application), implementaremos sliding window con Redis sorted sets para diferentes límites por endpoint: auth endpoints 10 req/min por IP, general 100 req/min por IP, bets 20 req/min por userId, wallet loads 5 req/min por userId. Incluiremos headers RFC-compliant (X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After).

## Justificación

Rechazamos In-Memory Rate Limiting (express-rate-limit) porque no es escalable horizontalmente donde cada instancia tiene su propio contador (3 instancias = límite real de 300 req/min), pierde estado en restart, y no es apto para load balancer.

Rechazamos Token Bucket Algorithm porque tiene complejidad de implementación mayor, es menos intuitivo de configurar que sliding window, y logra mismo resultado en la práctica para nuestros casos de uso.

Rechazamos Rate Limiting en API Gateway (Kong, AWS API Gateway) porque genera lock-in de infraestructura, tiene costo adicional, y ofrece menos control sobre lógica personalizada.

Sliding window con Redis sorted sets ofrece precisión sin burst at window boundaries que tiene fixed window, es escalable horizontalmente con estado compartido en Redis, permite diferentes límites por endpoint/usuario/plan, y fail-open si Redis falla para priorizar disponibilidad.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Prevención de abuso: Brute force bloqueado después de 10 intentos, DDoS mitigado en Nginx layer, resource exhaustion prevenido
- Protección de recursos: MySQL no saturado con queries maliciosas, CPU controlado, usuarios legítimos no afectados
- Feedback claro al cliente: Headers RFC-compliant, mensajes descriptivos, Retry-After indica cuándo reintentar
- Escalabilidad horizontal: Redis-backed permite múltiples instancias de Web API, límites globales consistentes
- Fail-open para availability: Si Redis falla requests pasan, Nginx layer sigue protegiendo
- Granularidad: Diferentes límites por endpoint, key por IP o userId, fácil ajustar sin code changes

**Negativas:**
- Dependencia de Redis: Si Redis falla rate limiting no funciona (fail-open), requiere Redis alta disponibilidad. Mitigado con Redis Sentinel o cluster
- Overhead de latencia: ~2-5ms por request (Redis roundtrip), sorted set operations O(log N). Aceptable y monitoreable
- Memoria en Redis: Con 100k usuarios activos ~50-100MB, requiere maxmemory-policy. Mitigado con TTL automático y allkeys-lru
- Evasión con IPs rotativas: Atacantes con botnet pueden rotar IPs. Mitigado con WAF o CloudFlare para DDoS masivos
- UX friction: Usuarios legítimos pueden ser rate-limited. Mitigado ajustando límites según telemetría de uso real
