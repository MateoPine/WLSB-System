# ADR-005: Separación de Web API y Core Service

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB necesita exponer una API pública a internet mientras protege la lógica de negocio crítica. Los requisitos incluyen:

### Capa Pública (Frontend/Internet)
- Autenticación OAuth2 + JWT
- Rate limiting por IP
- Cache de respuestas frecuentes
- Validación de entrada
- CORS y headers de seguridad

### Capa de Negocio (Backend Interno)
- Lógica de dominio (apuestas, wallets, eventos)
- Transacciones ACID en MySQL
- Outbox pattern para eventos
- Workers background (audit, LSO)
- Migraciones de base de datos

### Problema

Si ponemos todo en un solo servicio monolítico:

```
┌─────────────────────────────────────────┐
│         MONOLITO (Puerto 3000)          │
├─────────────────────────────────────────┤
│  • OAuth2 + JWT                         │
│  • Rate limiting                        │
│  • Cache Redis                          │
│  • Validación HTTP                      │
│  • Lógica de negocio                    │
│  • MySQL transactions                   │
│  • Outbox workers                       │
│  • RabbitMQ publishers                  │
│  • Migrations                           │
└─────────────────────────────────────────┘
```

**Problemas**:
1. **Exposición de lógica interna**: Todo el código de dominio accesible desde internet
2. **Escalabilidad ineficiente**: No puedes escalar auth/cache independiente de lógica de negocio
3. **Deployment acoplado**: Cambio en rate limiting requiere redeploy de toda la lógica de negocio
4. **Testing complicado**: Tests de integración requieren levantar todo el stack
5. **Seguridad**: Un CVE en librería de auth expone toda la base de datos

## Decisión

**Separar en dos servicios independientes:**

### 1. Web API (Puerto 3000) - Gateway/Security Layer

**Responsabilidades**:
- ✅ Autenticación OAuth2 mock
- ✅ Generación y validación de JWT
- ✅ Rate limiting (100 req/s por IP)
- ✅ Cache Redis de respuestas
- ✅ CORS y security headers
- ✅ Validación de entrada (schemas)
- ✅ Proxy HTTP a Core

**NO hace**:
- ❌ Lógica de negocio
- ❌ Acceso directo a MySQL
- ❌ Outbox pattern
- ❌ Workers background

**Tecnología**:
- Framework: Express + TypeScript
- Auth: `jsonwebtoken`
- Cache: `ioredis`
- Proxy: `node-fetch` a `http://core:3001`

### 2. Core Service (Puerto 3001) - Business Logic Layer

**Responsabilidades**:
- ✅ Lógica de dominio (apuestas, wallets, eventos, odds)
- ✅ Transacciones MySQL (Sequelize)
- ✅ Outbox pattern
- ✅ Workers (audit, LSO, outbox publisher)
- ✅ Migraciones de BD
- ✅ MongoDB para audit logs
- ✅ RabbitMQ publishers/consumers

**NO hace**:
- ❌ Autenticación OAuth2 (solo valida JWT)
- ❌ Rate limiting
- ❌ Cache (devuelve datos frescos siempre)
- ❌ CORS (no recibe requests directos de internet)

**Tecnología**:
- Framework: Express + TypeScript
- ORM: Sequelize (MySQL)
- ODM: Mongoose (MongoDB)
- Message Broker: `amqplib` (RabbitMQ)

### Arquitectura Implementada

```
Internet
    ↓
┌───────────────────────┐
│   NGINX (Puerto 80)   │
└───────┬───────────────┘
        │
        ▼ /api/*
┌────────────────────────────┐         ┌────────────────────────┐
│   Web API (Puerto 3000)    │  HTTP   │   Core (Puerto 3001)   │
├────────────────────────────┤────────▶├────────────────────────┤
│                            │         │                        │
│  • OAuth2 mock             │         │  • BetService          │
│  • JWT generate/verify     │         │  • WalletService       │
│  • Rate limit 100 req/s    │         │  • EventService        │
│  • Redis cache             │         │  • OddsService         │
│  • CORS headers            │         │                        │
│  • Input validation        │         │  • MySQL (Sequelize)   │
│                            │         │  • MongoDB (Mongoose)  │
│  Proxy requests to Core ───┼────────▶│  • RabbitMQ publish    │
│                            │         │  • Outbox pattern      │
│                            │         │  • Workers background  │
└────────┬───────────────────┘         └────────┬───────────────┘
         │                                      │
         ▼                                      ▼
    ┌─────────┐                        ┌────────────────┐
    │  Redis  │                        │ MySQL + Mongo  │
    │ (Cache) │                        │  + RabbitMQ    │
    └─────────┘                        └────────────────┘
```

### Flujo de Request

```
1. Client → Nginx (puerto 80)
2. Nginx → Web API (puerto 3000)
3. Web API:
   - Valida JWT (redis session)
   - Rate limiting check
   - Cache check (si GET)
4. Web API → Core (puerto 3001) via HTTP
5. Core:
   - Procesa lógica de negocio
   - MySQL transactions
   - Outbox events
6. Core → Web API (response)
7. Web API:
   - Cache response (si GET)
   - Add security headers
8. Web API → Client
```

## Alternativas Consideradas

### Alternativa 1: Monolito Único

```
Single service (puerto 3000)
Auth + Business Logic + DB en un solo proceso
```

**Rechazada por**:
- ❌ **No escalable**: Auth cache debe escalar diferente que lógica de negocio
- ❌ **Deployment acoplado**: Cambio en JWT requiere redeploy de todo
- ❌ **Seguridad**: Todo el código expuesto a internet
- ❌ **Testing**: No puedes testear Core sin levantar auth layer
- ❌ **Team paralelo**: No permite trabajo independiente en auth vs business logic

### Alternativa 2: Microservicios Múltiples

```
User Service | Bet Service | Wallet Service | Event Service | Odds Service
Cada uno con su BD, deployment, equipo
```

**Rechazada por**:
- ❌ **Overhead extremo**: >5 servicios independientes para dominio cohesivo
- ❌ **Transacciones distribuidas**: Apuesta requiere coordinar User + Wallet + Bet services
- ❌ **Complejidad de deployment**: 5+ pipelines CI/CD
- ❌ **Team size**: Requiere equipos dedicados por servicio (no tenemos)
- ❌ **Latencia**: Múltiples network hops para operación simple

### Alternativa 3: API Gateway Externo (AWS API Gateway, Kong)

```
Kong API Gateway
   ↓
Single Core Service
```

**Rechazada por**:
- ❌ **Vendor lock-in**: Dependencia de AWS/Kong
- ❌ **Costo**: Kong Enterprise o AWS API Gateway no es gratis
- ❌ **Control limitado**: Logic de auth/cache debe adaptarse a features de gateway
- ❌ **Local development**: Requiere emular gateway localmente
- ❌ **Overkill**: No necesitamos features avanzadas (rate limiting complejo, API analytics)

## Consecuencias

### Positivas ✅

1. **Separación de responsabilidades clara**:
   - Web API: Security, caching, proxying
   - Core: Business logic, persistence, workers

2. **Escalabilidad independiente**:
   - Web API: Scale horizontalmente para manejar 1000s req/s
   - Core: Scale verticalmente para procesamiento intensivo

3. **Deployment independiente**:
   - Cambio en rate limiting → solo redeploy Web API
   - Nueva feature de apuestas → solo redeploy Core

4. **Seguridad por capas**:
   - Core NO expuesto a internet directamente
   - Solo Web API tiene surface de ataque pública

5. **Testing aislado**:
   - Core tests: no necesitan auth/cache setup
   - Web API tests: pueden mockear Core responses

6. **Team paralelo**:
   - Dev 1 trabaja en Core business logic
   - Dev 2 trabaja en Web API auth/caching
   - Commits independientes, menos merge conflicts

### Negativas ❌

1. **Latencia adicional**:
   - Network hop extra: Web API → Core (HTTP)
   - ~10-30ms overhead por request
   - **Mitigado**: Cache en Web API reduce calls a Core

2. **Complejidad operacional**:
   - 2 servicios que monitorear, deployar, escalar
   - Logs distribuidos requieren correlation IDs

3. **Duplicación de código compartido**:
   - DTOs y types pueden duplicarse
   - **Mitigado**: Shared npm package o monorepo

4. **Debugging distribuido**:
   - Error puede estar en Web API o Core
   - **Mitigado**: `requestId` en headers, logs estructurados

### Mitigaciones Implementadas

```typescript
// Web API proxy con requestId
app.use((req, res, next) => {
  req.id = uuidv4(); // Correlation ID
  next();
});

app.post('/bets', async (req, res) => {
  const coreResponse = await fetch('http://core:3001/bets', {
    headers: {
      'X-Request-ID': req.id,  // Propagate for tracing
      'Authorization': req.headers.authorization
    }
  });
});
```

```yaml
# docker-compose.yml
web-api:
  environment:
    CORE_API_URL: http://core:3001
  depends_on:
    core:
      condition: service_healthy  # Wait for Core before starting
```

## Decisiones de Diseño

### ¿Por qué Web API hace proxy en lugar de client directo a Core?

```
Option A (Current):
Client → Web API → Core

Option B (Alternative):
Client → Web API (auth/cache only)
Client → Core (business logic)
```

**Elegimos A porque**:
- ✅ Single entry point (Nginx solo expone puerto 80)
- ✅ Core no expuesto a internet (seguridad)
- ✅ Web API puede agregar lógica (cache, transform responses)
- ❌ B requiere CORS en Core y exponer puerto 3001 públicamente

### ¿Por qué Core tiene su propio Express en lugar de ser librería?

```
Option A (Current):
Core como servicio HTTP independiente

Option B (Alternative):
Core como npm package importado en Web API
```

**Elegimos A porque**:
- ✅ Deployment independiente (Core puede actualizarse sin Web API)
- ✅ Workers background requieren proceso separado
- ✅ Escalabilidad independiente (Core necesita más CPU, Web API más réplicas)
- ❌ B acopla deployment y hace workers más complejos

## Límites de Responsabilidad

| Operación | Web API | Core |
|-----------|---------|------|
| Validar JWT | ✅ Sí | ✅ Sí (también) |
| Generar JWT | ✅ Sí | ❌ No |
| OAuth2 mock | ✅ Sí | ❌ No |
| Rate limiting | ✅ Sí | ❌ No |
| Cache Redis | ✅ Sí | ❌ No |
| Validación input | ✅ Sí | ✅ Sí (también) |
| Lógica de negocio | ❌ No | ✅ Sí |
| MySQL transactions | ❌ No | ✅ Sí |
| Outbox pattern | ❌ No | ✅ Sí |
| Workers | ❌ No | ✅ Sí |

## Referencias

- [Backend for Frontend Pattern](https://samnewman.io/patterns/architectural/bff/)
- [API Gateway Pattern](https://microservices.io/patterns/apigateway.html)
- ADRs relacionados:
  - ADR-004: Arquitectura Híbrida
  - ADR-010: Nginx Reverse Proxy
- Código fuente:
  - `wlsb-web-api/web-api/src/` (Web API)
  - `wlsb-core/src/` (Core)
  - `docker-compose.yml` (líneas 105-193)

## Notas

- La separación NO es microservicios (dominio cohesivo)
- Es un patrón de **layered architecture** con network boundary
- Future: Core podría exponerse internamente para otros servicios
- Web API es un **reverse proxy inteligente** con auth/cache/rate limiting

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
