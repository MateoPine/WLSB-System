# ADR 7: Redis como capa de estado compartido distribuido

El sistema WLSB multi-servicio (ver ADR-005) requiere una capa de estado compartido rápida y de baja latencia para varios casos críticos repartidos entre 9 servicios. En particular:

1. **Pipeline LSO (Core / LSO Workers)**  
   - Proteger contra **replay attacks** (mensajes válidos reenviados con mismo JTI).  
   - Evitar **race conditions** en la actualización de odds cuando múltiples workers escriben al mismo evento.

2. **Web API (2 réplicas)**  
   - Aplicar **rate limiting distribuido** (5000 req/s por IP, consistente entre réplicas).  
   - Gestionar **sesiones compartidas** (JWT / user state) entre réplicas.  
   - Implementar **caching** para reducir carga sobre Core (lookups de email→userId, balances de wallet, etc.).

3. **Servicios especializados**  
   - LSO Adapter: **deduplicar** fixtures para no firmar/publicar eventos repetidos.  
   - Payment Service: **tokenización efímera** de tarjetas para simular pasarela de pagos.

Los requisitos transversales son: operaciones atómicas (sin race conditions), TTL automático (expiración sin procesos de cleanup), baja latencia (<5 ms), persistencia opcional para datos críticos (anti-replay), acceso concurrente desde varios servicios y operaciones nativas sencillas (`INCR`, `SET NX EX`, `EXPIRE`) sin scripts complejos.

## Decisión

Adoptar **Redis 7 (Alpine)** como datastore in-memory compartido para todos los servicios, con persistencia AOF (append-only file) habilitada para datos críticos.

### Casos de uso por servicio

#### 1. Web API (2 réplicas) – Gateway / Security Layer

- **Rate limiting distribuido (sliding window)**  
  - Key: `rate:{prefix}:{identifier}:{windowStart}` (ej.: `rate:bets:192.168.1.10:1678901234`).  
  - Operaciones: `INCR` + `EXPIRE` según la ventana (p. ej. 60 s).  
  - Resultado: límite por IP consistente entre réplicas, sin bypass vía Nginx.

- **Cache de respuestas frecuentes**  
  - Keys:  
    - `email:{email}` → `userId` (TTL ≈ 1h)  
    - `wallet:{userId}` → balance (TTL ≈ 5 min)  
  - Operaciones: `SETEX` / `GET` / `DEL` al mutar.  
  - Resultado: drena tráfico al Core en consultas repetitivas.

- **Gestión de sesiones**  
  - Key: `session:{userId}` → JSON (email, role, loginAt).  
  - Operación: `SETEX` con TTL ≈ 24h, renovación con `EXPIRE`.  
  - Resultado: logout distribuido con `DEL session:{userId}` válido en ambas réplicas.

#### 2. Core / LSO Workers (2 réplicas × 2 PM2)

- **Anti-replay (JWS / LSO)**  
  - Key: `jti:lso-adapter:{jti}`.  
  - Operación: `SET {key} "1" NX EX {ttl}` (atómico).  
  - TTL: ≈ 1800 s (30 min, configurable).  
  - Resultado: un JTI solo se procesa una vez, incluso con múltiples workers.

- **Distributed locks para odds update**  
  - Key: `lock:odds:{eventId}` → `lockValue` (UUID).  
  - Operación: `SET {key} {uuid} EX {ttl} NX` (adquisición) + `GET`+`DEL` verificado (liberación).  
  - TTL: ≈ 5 s, con reintentos y backoff.  
  - Resultado: evita que dos workers actualicen simultáneamente odds del mismo evento.

#### 3. LSO Adapter – Servicio de firma JWS

- **Deduplicación de eventos**  
  - Key: `processed:lso:{eventId}` → timestamp.  
  - Operación: `SET NX EX` con TTL ≈ 7 días.  
  - Resultado: un fixture se firma y publica una sola vez.

#### 4. Payment Service – Mock Payment Gateway

- **Storage de tokens de pago efímeros**  
  - Key: `payment:token:{tokenId}` → JSON (last4, expiresAt, metadata).  
  - Operación: `SETEX` con TTL ≈ 1h.  
  - Resultado: simula tokenización real tipo Stripe/PayPal de un solo uso.

### Configuración de Redis

- Imagen: `redis:7-alpine`.  
- Persistencia: AOF habilitada (`--appendonly yes`) para datos críticos (JTIs, sesiones).  
- Límite de memoria: 512 MB en Docker Compose.  
- Puerto: 6379, solo accesible en red interna Docker.  
- Cliente: `ioredis` (Node.js) reutilizado por los servicios.  
- Healthcheck: `redis-cli ping` periódico.

## Justificación

### Alternativa 1: MySQL como estado compartido

Se descartó porque:

- No ofrece TTL automático → requeriría cronjobs para limpiar JTIs, locks, sesiones y counters antiguos.  
- Tiene latencias mucho mayores (10–50 ms por operación) comparado con Redis (<5 ms), inadecuado para checks en hot path (rate limiting, anti-replay).  
- Anti-replay con `SELECT` + `INSERT` no es atómico y puede sufrir race conditions.  
- Saturaría la base de datos transaccional con datos operacionales (JTIs, locks, cache), compitiendo con el tráfico de apuestas y wallets.

### Alternativa 2: Cache in-memory local (Map, node-cache)

Se descartó porque:

- El estado no se comparte entre réplicas → rate limiting y cache inconsistente.  
- Permite bypass de rate limiting enviando tráfico a distintas réplicas.  
- No soporta anti-replay global: cada worker tendría su propio mapa de JTIs.  
- No resuelve el problema de sesiones compartidas entre instancias de Web API.

### Alternativa 3: Memcached

Se descartó porque:

- Carece de operaciones atómicas ricas como `SET NX EX` para locks y anti-replay.  
- No ofrece persistencia adecuada para JTIs y sesiones críticas.  
- El soporte de TTL y renovación es más limitado.  

### Por qué Redis

Redis aporta:

- **Operaciones atómicas nativas** (`SET NX EX`, `INCR`, `SETEX`) que simplifican locks, rate limiting y cache sin scripts complejos.  
- **TTL automático** por key, eliminando la necesidad de procesos de limpieza.  
- **Latencia muy baja** (<5 ms) apta para checks en cada request o mensaje.  
- **Persistencia AOF opcional** para que JTIs y sesiones sobrevivan reinicios.  
- **Uso multi-servicio** sencillo, con una instancia compartida entre los 9 servicios.

## Estado

Aceptado

## Consecuencias

**Positivas**

- **Operaciones atómicas y seguras**  
  Locks, anti-replay, rate limiting y cache se implementan con primitivas atómicas de Redis, evitando race conditions incluso con varios workers y réplicas.

- **TTL automático y cero cronjobs**  
  JTIs, locks, sesiones, cache y tokens de pago expiran solos en los tiempos configurados, sin scripts de mantenimiento ni tablas “basura” en MySQL.

- **Impacto mínimo en latencia**  
  Los checks adicionales (rate limit, anti-replay, cache) añaden milisegundos despreciables al flujo y descargan significativamente al Core y a MySQL.

- **Estado realmente compartido entre réplicas**  
  Web API y los workers ven el mismo estado de rate limiting, sesiones y JTIs, evitando inconsistencias por tener cachés locales aislados.

- **Persistencia para datos críticos**  
  Con AOF, JTIs de anti-replay y sesiones sobreviven a reinicios controlados de Redis, manteniendo la protección y experiencia de usuario.

- **Preparado para escalado**  
  Mientras el volumen sea moderado, un solo Redis basta. En escenarios futuros de mayor carga se puede escalar verticalmente o migrar a Redis Cluster.

**Negativas**

- **Single Point of Failure (SPOF)**  
  Con un único nodo Redis, si el servicio cae:  
  - Rate limiting y cache dejan de funcionar (la Web API hace fallback al Core).  
  - Anti-replay se degrada o rechaza mensajes por seguridad.  
  - La tokenización de pagos falla.  

  Para el contexto académico se acepta el riesgo; en producción real se requeriría Redis en alta disponibilidad (Sentinel/Cluster) y circuit breakers en los clientes.

- **Consumo de RAM y gestión de TTLs**  
  Todo el estado vive en memoria. Aunque los volúmenes actuales son bajos (pocos MB), en escenarios de muchos usuarios habría que ajustar TTLs y políticas de eviction.

- **Posible expiración prematura de locks**  
  Si un lock expira antes de que el worker termine su trabajo, otro worker podría adquirirlo. El diseño actual confía en que el procesamiento de odds sea rápido y en las garantías de ACID en MySQL; a futuro se podría implementar renovación de lock.

- **Debugging más complejo**  
  Bugs de invalidación de cache, rate limiting o locks requieren observar tanto la lógica de aplicación como el estado en Redis. Es útil contar con métricas y herramientas de monitoreo específicas.

- **Riesgo de colisión de claves**  
  Un mal diseño de naming podría causar colisiones entre servicios. Se mitiga usando prefijos claros (`rate:*`, `session:*`, `jti:lso-adapter:*`, `lock:odds:*`, `payment:token:*`, etc.) y documentando estos contratos.