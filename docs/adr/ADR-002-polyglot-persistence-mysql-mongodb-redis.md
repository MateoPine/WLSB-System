# ADR 2: Polyglot Persistence - MySQL, MongoDB y Redis

El sistema WLSB maneja diferentes tipos de datos con requisitos muy distintos. Los datos transaccionales (usuarios, apuestas, wallets, eventos deportivos, odds) requieren ACID, relaciones complejas e integridad referencial crítica. Los logs de auditoría necesitan alto volumen de escrituras append-only, schema flexible y consultas por tiempo y tipo de evento. Los datos temporales (cache, sesiones, locks, anti-replay tokens) requieren TTL automático, operaciones atómicas y baja latencia (<10ms).

Si usáramos una sola base de datos (MySQL), tendríamos sobrecarga por logs de auditoría saturando la BD transaccional, ineficiencia en cache/locks sin TTL nativo y escalabilidad limitada sin poder escalar reads/writes independientemente por tipo de dato. Los requisitos específicos son: apuestas <100ms de latencia con ACID estricto, auditoría >10,000 eventos/hora con schema flexible, anti-replay con millones de JTIs con TTL de 1 hora, y locks distribuidos con operaciones atómicas.

## Decisión

Nosotros implementaremos Polyglot Persistence con 3 bases de datos especializadas. Usaremos MySQL 8.0 para datos transaccionales (usuarios, apuestas, wallets, eventos, odds, outbox) con Sequelize ORM, transacciones ACID, foreign keys y constraints. Usaremos MongoDB 4.4 para audit logs y abastecimiento de eventos con Mongoose ODM, schema flexible e índices compuestos. Usaremos Redis 7 alpine para cache, locks y anti-replay con ioredis, aprovechando TTL automático, operaciones atómicas SET NX EX y persistencia AOF.

## Justificación

Rechazamos usar solo MySQL porque la sobrecarga de audit logs saturaría la BD transaccional, millones de eventos competirían con transacciones críticas por locks, requiere jobs de cleanup manual para TTL, los locks distribuidos con SELECT FOR UPDATE son ineficientes, y no hay separación de carga entre auditoría y apuestas.

Rechazamos PostgreSQL con extensiones (TimescaleDB + pg_cron) porque presenta la misma sobrecarga sin resolver la separación de responsabilidades, extensiones agregan overhead de mantenimiento, pg_cron requiere configuración manual y no compite con Redis en latencia de cache.

Rechazamos MongoDB para todo porque sus transacciones ACID tienen performance inferior a MySQL, las foreign keys deben simularse con application-level logic, solo soporta índices TTL simples sin operaciones atómicas como SET NX EX de Redis, y los locks distribuidos son débiles sin primitivas equivalentes.

Cada base de datos está optimizada para su carga específica: MySQL para ACID y relaciones, MongoDB para escrituras append-only y schema flexible, Redis para latencia <5ms y operaciones atómicas.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Separación de responsabilidades: MySQL no se satura con logs de auditoría, cada BD optimizada para su carga específica, escalabilidad independiente por tipo de dato
- Performance óptima: Transacciones ACID en MySQL sin interferencia de audit logs, Redis cache < 5ms de latencia, MongoDB optimizado para escrituras append-only
- TTL automático: Redis maneja expiración sin jobs de cleanup, anti-replay tokens desaparecen automáticamente después de 1 hora, sessions y locks se autolimpian
- Operaciones atómicas eficientes: SET NX EX para distributed locks sin race conditions, Redis pipelines para operaciones batch, MySQL transactions para apuestas críticas
- Schema flexibility: MongoDB permite evolucionar eventos de auditoría sin migraciones, nuevos tipos de eventos no requieren ALTER TABLE

**Negativas:**
- Complejidad operacional: 3 bases de datos que monitorear, backup y actualizar; más superficie de ataque; expertise requerido en 3 tecnologías diferentes. Mitigación: Docker Compose orquesta todo con un solo comando
- Consistencia distribuida: No hay transacciones ACID entre MySQL y MongoDB; requiere patrones como Outbox para garantizar consistencia eventual; debugging más complejo con datos en 3 lugares. Mitigación: Outbox Pattern garantiza entrega de eventos (ver ADR-003)
- Costo de infraestructura: 3 contenedores Docker vs 1, más memoria RAM y CPU necesarios
- Duplicación de datos: Eventos en Outbox (MySQL) y AuditLog (MongoDB), requiere sincronización con workers