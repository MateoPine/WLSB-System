# ADR 15: Mongoose como ODM para MongoDB

Después de decidir usar MongoDB para audit logs y event sourcing (ver ADR-002 y ADR-021), necesitamos elegir cómo interactuar con MongoDB desde Node.js/TypeScript. Las opciones son Native MongoDB Driver con control total y bajo nivel, u ODM (Object-Document Mapper) como Mongoose, Typegoose o Prisma.

El sistema WLSB Core necesita registrar eventos de auditoría con schema flexible para diferentes tipos de eventos con estructuras variables, type safety con TypeScript para prevenir errores, validations garantizando campos requeridos (eventType, timestamp), indexes para queries eficientes por aggregateId, eventType y timestamp, timestamps automáticos con createdAt para todos los logs, y bulk inserts para alto volumen de eventos desde workers.

## Decisión

Nosotros usaremos Mongoose 6.x como ODM para interactuar con MongoDB desde TypeScript. Implementaremos schemas con campos comunes validados (eventType, timestamp) y flexibilidad en el campo data usando Schema.Types.Mixed. Definiremos indexes declarativos para queries eficientes, usaremos hooks pre/post para normalización y logging, y configuraremos connection pooling con retry automático.

## Justificación

Rechazamos Native MongoDB Driver porque no hay schema validation permitiendo cualquier campo sin validación, no hay type safety donde todo es 'any', indexes requieren creación manual separada del código, y no hay hooks ni middleware para lógica automática.

Rechazamos Typegoose porque requiere decorators experimentales de TypeScript (experimentalDecorators: true), tiene overhead adicional por runtime reflection para decorators, y presenta complejidad sin beneficio claro para nuestro caso de un solo modelo.

Rechazamos Prisma con MongoDB porque tiene soporte limitado de MongoDB sin aggregation pipeline completo ni índices compuestos complejos, requiere build step adicional con prisma generate, y el JSON type es menos potente que Mixed de Mongoose para schema flexible.

Mongoose ofrece schema definition con flexibilidad balanceada donde campos comunes son validados y data: Mixed permite estructuras variables, type safety con interfaces TypeScript e intellisense, validaciones declarativas y custom, indexes declarativos en schema, hooks pre/post para lógica automática, bulk inserts eficientes con insertMany (50x faster), y connection pooling automático con retry.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Schema con flexibilidad balanceada: Campos comunes validados (eventType, timestamp) con data: Mixed permitiendo estructuras variables y type safety donde importa
- Developer productivity: Schemas declarativos y legibles, hooks para lógica automática, query helpers chainables
- Performance optimizada: Bulk inserts para alto volumen (50x faster que inserts individuales), .lean() para queries de solo lectura, connection pooling automático
- Validaciones garantizadas: Required fields validados, custom validators para reglas de negocio, pre-save hooks para normalización
- Ecosistema maduro: Comunidad amplia, documentación extensa, plugins disponibles

**Negativas:**
- Overhead de abstracción: Mongoose agrega latencia de ~5-10ms por operación, hidratación de documentos consume CPU. Mitigado usando .lean() para queries de solo lectura
- Schema.Types.Mixed pierde type safety: Campo data es 'any' en runtime, no hay validación de estructura interna. Mitigado creando interfaces específicas por eventType
- Complejidad para operaciones avanzadas: Aggregations complejas requieren raw MongoDB syntax. Mitigado usando AuditLog.collection para acceso al native driver
- Footprint de memoria: Modelos Mongoose consumen más memoria que plain objects. Aceptable porque carga de auditoría no es extrema
