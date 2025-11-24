# ADR 22: Sequelize como ORM para MySQL

Después de decidir usar MySQL 8.0 para datos transaccionales (ver ADR-021), necesitamos elegir cómo interactuar con la base de datos desde Node.js/TypeScript. Las opciones son raw SQL queries con control total pero propenso a errores, Query Builders como Knex.js que son más seguros pero verbosos, u ORMs como Sequelize, TypeORM o Prisma con abstracción de modelos orientados a objetos.

El sistema WLSB Core requiere type safety con TypeScript end-to-end, migrations para versionado de schema, associations con relaciones entre entidades (User → Wallet, Bet → Event), transaction management para operaciones ACID complejas, connection pooling para manejo eficiente de conexiones, y query optimization con lazy loading, eager loading y caching.

## Decisión

Nosotros usaremos Sequelize 6.x como ORM para interactuar con MySQL desde TypeScript. Implementaremos modelos tipados con interfaces UserAttributes y UserCreationAttributes, definiremos asociaciones con hasOne, hasMany y belongsTo, usaremos transacciones managed con auto-commit/rollback, gestionaremos schema con Sequelize CLI migrations, y configuraremos connection pooling con max 10 conexiones.

## Justificación

Rechazamos Raw SQL Queries porque no hay type safety donde queries son strings sin detección de typos, son propensos a SQL injection si no se parametrizan correctamente, no tienen manejo automático de transactions, no tienen sistema de migrations, y cada query requiere parsing manual de resultados.

Rechazamos Knex.js Query Builder porque tiene type safety limitado sin validación de nombres de columnas, no tiene models con clases User y métodos, no tiene relaciones integradas requiriendo joins manuales, no tiene validaciones built-in, y las transacciones son más verbosas.

Rechazamos TypeORM porque requiere decorators experimentales de TypeScript, tiene mezcla confusa de Active Record y Data Mapper, tiene historial de breaking changes frecuentes, y tiene overhead de decorators en runtime.

Rechazamos Prisma porque tiene schema DSL propietario que no es TypeScript ni SQL, requiere build step adicional con prisma generate, tiene migrations con menos control que Sequelize CLI, y es menos flexible para queries complejas.

Sequelize 6.x ofrece tipado completo con autocompletado en IDE, transacciones managed con rollback automático, asociaciones declarativas con eager/lazy loading, migrations con CLI para schema versionado, hooks para lógica pre/post operaciones, connection pooling configurado, y es maduro y estable desde 2011.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Type safety end-to-end: Cambios en modelos reflejados en TypeScript, autocompletado en IDE, errores en compile-time
- Developer productivity: Menos boilerplate que raw SQL, migrations automatizadas, association helpers
- Seguridad: Prevención de SQL injection automática, validaciones a nivel de modelo, transaction rollback automático
- Mantenibilidad: Schema versionado en Git, código más legible que raw SQL, debugging más fácil con logging de queries
- Ecosistema maduro: Amplia comunidad y plugins, documentación extensa, soporte para múltiples dialectos SQL

**Negativas:**
- Abstraction overhead: Queries complejas pueden ser difíciles de expresar, generated SQL puede no ser óptimo, necesidad de raw queries ocasionalmente. Mitigado usando sequelize.query() para raw SQL cuando sea necesario
- Curva de aprendizaje: Requiere entender concepts de ORM como lazy/eager loading, N+1 problem si se usa incorrectamente, transaction management puede ser confuso. Mitigado con educación del equipo
- Performance overhead: Parsing de resultados a objetos JavaScript, overhead de hydration, más lento que raw SQL. Mitigado porque overhead es marginal y aceptable
- Lock-in: Cambiar ORM requiere reescribir modelos, dependencia de Sequelize ecosystem. Aceptable porque beneficios superan costos
