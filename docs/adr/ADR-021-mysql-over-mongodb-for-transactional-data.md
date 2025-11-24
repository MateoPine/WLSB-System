# ADR 21: MySQL sobre MongoDB para Datos Transaccionales

El sistema WLSB maneja datos críticos que requieren garantías ACID estrictas: usuarios con email único y relaciones con wallets/apuestas, wallets con balance que no puede ser negativo y actualizaciones concurrentes, apuestas que requieren transacción atómica con deducción de wallet y referencia a eventos, y eventos con odds que tienen múltiples apuestas referenciando cada evento.

Los requisitos específicos son: atomicidad donde operaciones complejas (placeBet) son todo-o-nada, consistencia con constraints garantizando reglas de negocio (balance >= 0, email único), aislamiento para manejar transacciones concurrentes sin corromper datos, durabilidad garantizando que transacciones confirmadas persisten ante fallos, foreign keys con relaciones explícitas entre entidades, y optimistic locking para manejar actualizaciones concurrentes de odds.

## Decisión

Nosotros usaremos MySQL 8.0 como base de datos principal para todos los datos transaccionales del sistema (usuarios, wallets, apuestas, eventos, odds, outbox). MongoDB se usará exclusivamente para audit logs donde la flexibilidad de schema y las características de time-series son más apropiadas.

## Justificación

Rechazamos MongoDB para transacciones porque las transacciones MongoDB 4.0+ tienen performance inferior con mayor latencia que MySQL, no tiene foreign keys requiriendo que relaciones se manejen con application-level logic, optimistic locking requiere implementación manual, y MongoDB está optimizado para documentos denormalizados no relaciones complejas.

Rechazamos PostgreSQL porque el equipo tiene más experiencia con MySQL, performance es comparable para nuestro caso de uso, MySQL es más simple de operar y configurar, y el ecosistema de herramientas (MySQL Workbench, phpMyAdmin) es más familiar.

MySQL 8.0 ofrece ACID completo con InnoDB por defecto, foreign keys con CASCADE y RESTRICT para integridad referencial, CHECK constraints para reglas de negocio (balance >= 0), transacciones eficientes con performance optimizada para OLTP, optimistic locking nativo con columna version, y JSON support para campos flexibles si se necesitan.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- ACID garantizado: Transacciones atómicas para operaciones críticas como placeBet
- Integridad referencial: Foreign keys previenen datos huérfanos
- Constraints: CHECK y UNIQUE garantizan reglas de negocio a nivel de BD
- Queries complejas: JOINs eficientes para reportes y auditoría
- Madurez: MySQL es battle-tested con décadas de estabilidad
- Herramientas: MySQL Workbench, GUI clients, amplia documentación

**Negativas:**
- Schema rígido: Cambios requieren migraciones. Mitigado con Sequelize migrations que permiten cambios controlados
- Escalabilidad horizontal más compleja: MySQL escala verticalmente más fácilmente que horizontalmente. Aceptable porque volumen actual no requiere sharding
- No optimizado para time-series: Audit logs serían ineficientes. Mitigado usando MongoDB para audit logs (ver ADR-002)
