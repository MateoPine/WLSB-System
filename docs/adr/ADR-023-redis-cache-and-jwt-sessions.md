# ADR 23: Redis para Cache y Sesiones JWT

El sistema WLSB Web API necesita gestionar tres casos de uso críticos de estado temporal: cache de respuestas HTTP para reducir carga en Core Service, sesiones de usuario para validar tokens JWT y permitir logout efectivo, y datos temporales con TTL automático que expiren sin intervención manual.

Las sesiones JWT stateless tienen una limitación fundamental: no permiten revocar tokens antes de su expiración. Si un usuario hace logout o un admin revoca acceso, el token JWT sigue siendo válido hasta que expire (24h). Con solo JWT stateless tendríamos que no es posible invalidar tokens antes de expiración, logout no funciona realmente, y cambio de contraseña no revoca sesiones existentes.

Los requisitos son: invalidación inmediata de sesiones, sliding expiration para mantener usuarios activos logueados, TTL automático sin jobs de cleanup, baja latencia (<5ms para validación de sesión), y escalabilidad horizontal donde múltiples instancias de Web API comparten estado de sesiones.

## Decisión

Nosotros usaremos Redis como store para sesiones JWT y cache de respuestas. Implementaremos un Session Service que almacena sesiones en Redis con TTL de 24 horas usando la estructura `session:{userId}`. Cada request autenticado verificará existencia de sesión y renovará TTL (sliding expiration). En logout, eliminaremos la sesión de Redis inmediatamente. También implementaremos cache de respuestas frecuentes con TTL apropiado.

## Justificación

Rechazamos JWT stateless puro (sin sesiones en Redis) porque no permite logout efectivo donde token sigue válido hasta expiración, no permite revocación por admin o cambio de contraseña, y la única opción de invalidar token es cambiar el JWT secret global afectando a todos los usuarios.

Rechazamos sesiones en MySQL porque no tiene TTL nativo requiriendo job de cleanup manual, latencia de 10-50ms vs Redis <5ms, y SELECT por cada request impacta la BD transaccional.

Rechazamos sesiones en memoria de aplicación porque no persiste entre restarts, no funciona con múltiples instancias (no compartido), y consume RAM del proceso Node.js.

Redis ofrece TTL automático con SETEX para sesiones sin cleanup manual, operaciones atómicas con GET/SET/DEL <5ms de latencia, escalabilidad horizontal donde múltiples instancias de Web API comparten Redis, y persistencia AOF donde sesiones sobreviven restart de Redis.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Logout efectivo: Eliminar key de Redis invalida token inmediatamente, próximo request con ese JWT falla en session validation
- Sliding expiration: EXPIRE renueva TTL en cada request, usuarios activos permanecen logueados
- Revocación por admin: Admin puede DELETE session:userId para forzar re-login
- Baja latencia: Redis GET <5ms, no impacta tiempo de respuesta
- Escalabilidad: Estado de sesiones compartido entre instancias de Web API
- TTL automático: Sesiones expiran sin intervención manual

**Negativas:**
- Dependencia de Redis: Si Redis cae, sesiones no se validan. Mitigado con fail-open donde si Redis está caído se confía en JWT con healthcheck y restart automático
- Overhead por request: Cada request autenticado hace GET + EXPIRE a Redis agregando ~5-10ms. Aceptable porque latencia total sigue siendo <100ms
- Memoria en Redis: Sesiones consumen memoria de ~1KB por sesión activa. Aceptable porque con 10k usuarios activos son ~10MB
- Consistencia: Si Redis pierde datos, usuarios deben re-login. Mitigado con persistencia AOF
