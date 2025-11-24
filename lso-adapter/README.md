# 🔐 LSO Adapter - Live Sports Oracle Adapter

Adaptador que procesa eventos deportivos del LSO Generator mediante un pipeline de validación, deduplicación, mapeo y firma JWS, publicando los mensajes firmados a RabbitMQ para consumo del Core.

**Patrón Arquitectónico**: Pipes & Filters
**Integración**: LSO Generator → LSO Adapter → RabbitMQ → Core Workers

---

## 📋 Descripción

El LSO Adapter es un componente crítico del sistema WLSB que actúa como intermediario entre el LSO Generator y el Core. Su responsabilidad principal es garantizar la **integridad** y **autenticidad** de los eventos deportivos mediante:

- **Validación** de esquemas con Zod
- **Deduplicación** de eventos con Redis
- **Mapeo** al formato interno del sistema
- **Firma JWS** con RS256 para garantizar integridad
- **Publicación** a RabbitMQ con routing keys específicos

---

## 🏗️ Arquitectura

### Pipeline de Procesamiento (Pipes & Filters)

```
┌─────────────────┐
│ LSO Generator   │ Genera fixtures y actualizaciones de odds
└────────┬────────┘
         │ Publica a lso.generator.output.queue
         ▼
┌─────────────────────────────────────────────────────────┐
│              LSO Adapter Worker                         │
├─────────────────────────────────────────────────────────┤
│  1️⃣  Validate   │ Schema validation (Zod)              │
│  2️⃣  Deduplicate│ Redis cache check (TTL 24h)          │
│  3️⃣  Map        │ Transform to internal format          │
│  4️⃣  Sign       │ JWS signature (RS256)                 │
│  5️⃣  Deliver    │ Publish to RabbitMQ                   │
└────────┬────────────────────────────────────────────────┘
         │ Publica a lso.incoming exchange
         ▼
┌─────────────────────────────────────────────────────────┐
│  RabbitMQ - lso.incoming exchange (topic)               │
│  ├─ lso.events.batch  (fixtures semanales)              │
│  └─ lso.odds.update   (actualizaciones cada 60s)        │
└────────┬────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────┐
│ Core LSO Worker │ Verifica JWS y persiste en MySQL
└─────────────────┘
```

### Componentes del Servicio

| Componente | Descripción |
|------------|-------------|
| **HTTP Server** | Expone JWKS endpoint y health checks (puerto 3003) |
| **Generator Consumer Worker** | Consume de `lso.generator.output.queue` |
| **Pipeline Services** | Validate, Deduplicate, Map, Sign |
| **Publisher Service** | Publica mensajes firmados a RabbitMQ |
| **JWS Service** | Firma y verifica JWS con RS256 |

---

## ✨ Características

- ✅ **Pipeline Pipes & Filters**: 5 etapas de procesamiento
- ✅ **JWS Signing**: Firma RS256 (RSA 2048 bits + SHA-256)
- ✅ **JWKS Endpoint**: `.well-known/jwks.json` para verificación
- ✅ **Deduplicación Redis**: TTL configurable, evita procesamiento duplicado
- ✅ **RabbitMQ Integration**: Publisher con routing keys específicos
- ✅ **Anti-replay Protection**: JTI único por mensaje
- ✅ **TypeScript**: Tipado estricto con Zod schemas
- ✅ **Worker Pattern**: Consumidor asíncrono de Generator
- ✅ **Health Checks**: Estado de JWS, Redis y RabbitMQ
- ✅ **Observabilidad**: Estadísticas de procesamiento

---

## 🚀 Inicio Rápido

### Prerrequisitos

- Node.js 18+
- Redis 7
- RabbitMQ 3.12
- Docker (opcional)

### Instalación

```bash
# 1. Instalar dependencias
cd lso-adapter
npm install

# 2. Generar claves RSA
npm run generate-keys

# 3. Configurar variables de entorno
cp .env.example .env
```

### Configuración (.env)

```bash
# HTTP Server
PORT=3003
NODE_ENV=production

# Redis (Deduplicación)
REDIS_HOST=redis
REDIS_PORT=6379

# RabbitMQ
RABBITMQ_URL=amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672
RABBITMQ_EXCHANGE=lso.incoming
RABBITMQ_QUEUE=lso.incoming.queue

# Generator Queue (consume from)
GENERATOR_EXCHANGE=lso.generator.output
GENERATOR_QUEUE=lso.generator.output.queue

# JWS Keys
PRIVATE_KEY_PATH=/app/keys/private.key
PUBLIC_KEY_PATH=/app/keys/public.key
PUBLIC_JWK_PATH=/app/keys/public.jwk

# Deduplicación TTL (segundos)
DEDUP_TTL=86400  # 24 horas
```

### Ejecución

```bash
# Desarrollo (HTTP server)
npm run dev

# Producción (HTTP server)
npm start

# Worker (consumidor de Generator)
npm run worker

# Con Docker Compose (recomendado)
docker-compose up lso-adapter lso-adapter-worker
```

---

## 📍 Endpoints HTTP

### GET /.well-known/jwks.json

Expone la clave pública en formato JWKS (JSON Web Key Set) para que otros servicios puedan verificar las firmas JWS.

**Ejemplo de Respuesta:**
```json
{
  "keys": [
    {
      "kty": "RSA",
      "use": "sig",
      "kid": "lso-key-001",
      "alg": "RS256",
      "n": "xGOr1Tv_...",
      "e": "AQAB"
    }
  ]
}
```

**Uso en Core:**
```javascript
const jwksUrl = 'http://lso-adapter:3003/.well-known/jwks.json';
const jwks = await fetch(jwksUrl).then(r => r.json());
const publicKey = await jose.importJWK(jwks.keys[0]);
const { payload } = await jose.jwtVerify(jws, publicKey);
```

### GET /health

Health check del servicio con estado de dependencias.

**Respuesta:**
```json
{
  "status": "healthy",
  "timestamp": "2025-01-15T10:00:00.000Z",
  "uptime": 3600,
  "services": {
    "jws": true,
    "redis": true,
    "rabbitmq": true
  }
}
```

### GET /stats

Estadísticas de procesamiento y métricas del adapter.

**Respuesta:**
```json
{
  "timestamp": "2025-01-15T10:00:00.000Z",
  "jws": {
    "keyId": "lso-key-001",
    "issuer": "lso-adapter",
    "algorithm": "RS256",
    "audience": "wlsb-core"
  },
  "deduplication": {
    "totalProcessed": 1523,
    "duplicatesFiltered": 45,
    "cacheHitRate": 0.97
  },
  "rabbitmq": {
    "messagesPublished": 1478,
    "publishRate": 24.6
  }
}
```

---

## 🔄 Pipeline Detallado

### 1️⃣ Validate (Validación)

Valida la estructura del mensaje con Zod schemas.

**Checks realizados:**
- ✅ Esquema JSON válido
- ✅ Tipo de mensaje: `weekly_fixtures` o `odds_update`
- ✅ UUIDs válidos (v4)
- ✅ Odds positivos (> 1.0)
- ✅ Fechas futuras para eventos upcoming
- ✅ Equipos y ligas presentes

**Ejemplo de Error:**
```javascript
{
  "error": "Validation failed",
  "details": [
    {
      "path": ["events", 0, "odds", "home"],
      "message": "Expected number greater than 1.0, received 0.5"
    }
  ]
}
```

### 2️⃣ Deduplicate (Deduplicación)

Verifica contra Redis cache para evitar procesamiento duplicado.

**Funcionamiento:**
```javascript
const key = `lso:event:${eventId}`;
const exists = await redis.get(key);

if (exists) {
  console.log(`Event ${eventId} already processed, skipping`);
  return false; // Filtrar
}

await redis.setex(key, DEDUP_TTL, JSON.stringify({
  processedAt: Date.now(),
  messageType: 'weekly_fixtures'
}));

return true; // Procesar
```

**TTL configurables:**
- Fixtures semanales: 7 días (604800s)
- Odds updates: 30 minutos (1800s)

### 3️⃣ Map (Mapeo)

Transforma del formato del Generator al formato interno del Core.

**Transformaciones:**
```javascript
// Generator format
{
  "scheduledAt": "2025-01-20T15:00:00Z",
  "homeTeam": "Team A",
  "awayTeam": "Team B"
}

// Internal format (después del mapeo)
{
  "startTime": "2025-01-20T15:00:00Z",
  "home_team": "Team A",
  "away_team": "Team B",
  "status": "upcoming"
}
```

**Agregados:**
- Genera `odds_id` únicos (UUID v4)
- Agrega timestamps de procesamiento
- Normaliza nombres de equipos
- Calcula multiplicador de odds (home × draw × away)

### 4️⃣ Sign (Firma JWS)

Firma el mensaje con JWS usando RS256.

**Estructura del JWS:**

```
HEADER.PAYLOAD.SIGNATURE
```

**Header:**
```json
{
  "alg": "RS256",
  "typ": "JWT",
  "kid": "lso-key-001"
}
```

**Payload:**
```json
{
  "iss": "lso-adapter",
  "aud": "wlsb-core",
  "iat": 1736933400,
  "exp": 1736937000,
  "jti": "550e8400-e29b-41d4-a716-446655440000",
  "type": "weekly_fixtures",
  "data": {
    "events": [...],
    "odds": [...],
    "metadata": {
      "generatedBy": "lso-generator",
      "processedBy": "lso-adapter",
      "version": "1.0"
    }
  }
}
```

**Claims importantes:**
- `iss` (Issuer): `lso-adapter`
- `aud` (Audience): `wlsb-core`
- `iat` (Issued At): Timestamp de emisión
- `exp` (Expiration): iat + 1 hora
- `jti` (JWT ID): UUID único para anti-replay

### 5️⃣ Deliver (Entrega)

Publica el mensaje firmado a RabbitMQ con routing key específico.

**Routing Keys:**
- `lso.events.batch`: Fixtures semanales (20 eventos)
- `lso.odds.update`: Actualizaciones individuales de odds

**Configuración de mensaje:**
```javascript
await channel.publish(
  'lso.incoming',           // Exchange
  'lso.events.batch',       // Routing key
  Buffer.from(JSON.stringify({
    jws,
    messageType: 'weekly_fixtures',
    messageId: uuidv4(),
    timestamp: Date.now()
  })),
  {
    persistent: true,       // Mensaje durable
    priority: 5,            // Prioridad (0-10)
    expiration: 120000,     // TTL 2 minutos
    contentType: 'application/json',
    headers: {
      'x-source': 'lso-adapter',
      'x-batch-size': events.length
    }
  }
);
```

---

## 🔐 Seguridad

### Generación de Claves RSA

```bash
npm run generate-keys
```

**Archivos generados:**

| Archivo | Propósito | Compartir |
|---------|-----------|-----------|
| `keys/private.key` | Firma JWS | ❌ NUNCA |
| `keys/public.key` | Verificación (formato PEM) | ✅ Sí |
| `keys/public.jwk` | Verificación (formato JWK) | ✅ Sí (vía JWKS endpoint) |

**⚠️ IMPORTANTE:**
- `private.key` está en `.gitignore`
- Rotar claves cada 6 meses en producción
- Backup de claves en vault seguro

### Anti-Replay Protection

El `jti` (JWT ID) garantiza que cada mensaje solo se procese una vez:

```javascript
// En Core Worker
const jtiKey = `jti:lso-adapter:${payload.jti}`;
const exists = await redis.get(jtiKey);

if (exists) {
  console.warn(`Replay attack detected: ${payload.jti}`);
  throw new Error('Replay attack');
}

await redis.setex(jtiKey, 120, '1'); // TTL 2 minutos
```

### Validación en Core

```javascript
const jwks = await fetch('http://lso-adapter:3003/.well-known/jwks.json');
const publicKey = await jose.importJWK(jwks.keys[0]);

const { payload } = await jose.jwtVerify(jws, publicKey, {
  algorithms: ['RS256'],
  audience: 'wlsb-core',
  issuer: 'lso-adapter',
  maxTokenAge: '1h'
});

// Payload verificado e íntegro
const events = payload.data.events;
```

---

## 📁 Estructura del Proyecto

```
lso-adapter/
├── src/
│   ├── config/
│   │   ├── redis.ts              # Cliente Redis
│   │   └── rabbitmq.ts           # Cliente RabbitMQ
│   ├── services/
│   │   ├── jwsService.ts         # Firma/verifica JWS
│   │   ├── validationService.ts  # Validación con Zod
│   │   ├── deduplicationService.ts  # Deduplicación Redis
│   │   ├── mappingService.ts     # Mapeo al formato interno
│   │   ├── pipelineService.ts    # Orquestación del pipeline
│   │   └── publisherService.ts   # Publicación a RabbitMQ
│   ├── routes/
│   │   ├── health.ts             # GET /health
│   │   ├── jwks.ts               # GET /.well-known/jwks.json
│   │   └── stats.ts              # GET /stats
│   ├── scripts/
│   │   ├── generateKeys.ts       # Generar claves RSA
│   │   ├── processFixtures.ts    # Procesar archivo local
│   │   ├── publishToQueue.ts     # Publicar manualmente
│   │   └── oddsUpdater.ts        # Actualizar odds
│   ├── workers/
│   │   └── generatorConsumer.ts  # Consumidor de Generator queue
│   ├── types/
│   │   ├── Event.ts              # Tipos de eventos
│   │   ├── Odds.ts               # Tipos de odds
│   │   ├── Fixture.ts            # Tipos de fixtures
│   │   ├── JWS.ts                # Tipos JWS
│   │   ├── InternalTypes.ts      # Formato interno
│   │   └── PipelineResult.ts     # Resultado del pipeline
│   └── index.ts                  # HTTP Server Express
├── keys/                         # Claves RSA (generadas)
│   ├── private.key               # ❌ No commitear
│   ├── public.key                # ✅ OK
│   └── public.jwk                # ✅ OK
├── generated/                    # Input local (opcional)
├── output/                       # Output JWS (debugging)
├── tests/
│   └── adapter.test.ts           # Tests unitarios
├── .env.example                  # Template de configuración
├── .gitignore
├── Dockerfile
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🧪 Testing

### Tests Unitarios

```bash
npm test
```

**Coverage incluido:**
- ✅ JWS Service (sign/verify)
- ✅ Validation Service (Zod schemas)
- ✅ Deduplication Service (Redis)
- ✅ Mapping Service (transformations)
- ✅ Pipeline Service (integración)
- ✅ Publisher Service (RabbitMQ)

### Tests de Integración

```bash
# Con Docker Compose
docker-compose up -d redis rabbitmq
npm run test:integration
```

### Testing Manual

```bash
# 1. Generar fixtures (LSO Generator)
docker exec lso-generator npm run generate

# 2. Procesar y publicar (LSO Adapter)
docker exec lso-adapter npm run publish-to-queue

# 3. Ver logs del worker
docker logs -f lso-adapter-worker

# 4. Verificar en RabbitMQ
# http://localhost:15672 (usuario: wlsb, password: wlsb_rabbitmq_password)
# Ver queue: lso.incoming.queue
```

---

## 📊 Flujo Completo del Sistema

```
┌──────────────────────────────────────────────────────────────┐
│                    LSO GENERATOR                             │
│  - Genera fixtures con Gemini AI                            │
│  - Actualiza odds cada 60s                                  │
│  - Publica a lso.generator.output.queue                     │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│              LSO ADAPTER WORKER (Consumer)                   │
│  1. Consume de lso.generator.output.queue                   │
│  2. Pipeline: Validate → Dedupe → Map → Sign                │
│  3. Publica a lso.incoming exchange                         │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│                      RABBITMQ                                │
│  Exchange: lso.incoming (topic)                             │
│  ├─ Queue: lso.incoming.queue                               │
│  │  ├─ Routing key: lso.events.batch                        │
│  │  └─ Routing key: lso.odds.update                         │
│  └─ Consumers: Core LSO Workers (×2 réplicas)               │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│                 CORE LSO WORKERS (×2)                        │
│  1. Consume lso.incoming.queue con prefetch=5               │
│  2. Verifica JWS con JWKS de LSO Adapter                    │
│  3. Anti-replay check (Redis jti)                           │
│  4. Distributed lock por eventId                            │
│  5. Persiste en MySQL (transacción)                         │
│  6. Invalida cache Redis                                    │
│  7. Publica odds.updated a events.topic                     │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│                      WEB API                                 │
│  - Consume odds.updated de RabbitMQ                         │
│  - Broadcast SSE a clientes conectados                      │
│  - Actualiza cache Redis                                    │
└──────────────────────────────────────────────────────────────┘
```

---

## 🐛 Troubleshooting

### Error: "JWS Service not initialized"

**Causa:** Claves RSA no generadas.

**Solución:**
```bash
npm run generate-keys
# Verifica que existan:
ls -la keys/
```

### Error: "Redis connection refused"

**Causa:** Redis no está corriendo.

**Solución:**
```bash
# Verificar estado
docker ps | grep redis

# Iniciar Redis
docker-compose up -d redis

# Verificar conexión
docker exec wlsb-redis redis-cli ping
# Esperado: PONG
```

### Error: "RabbitMQ connection failed"

**Causa:** RabbitMQ no está corriendo o credenciales incorrectas.

**Solución:**
```bash
# Verificar estado
docker ps | grep rabbitmq

# Ver logs
docker logs wlsb-rabbitmq

# Verificar health
curl http://localhost:15672/api/healthchecks/node
```

### Warning: "Duplicate event detected"

**Causa:** Evento ya fue procesado (comportamiento esperado).

**Acción:** No requiere intervención. El sistema está funcionando correctamente.

### Error: "JWS verification failed in Core"

**Causa:** Claves públicas/privadas desincronizadas.

**Solución:**
```bash
# 1. Regenerar claves
npm run generate-keys

# 2. Reiniciar adapter
docker-compose restart lso-adapter

# 3. Verificar JWKS
curl http://localhost:3003/.well-known/jwks.json

# 4. Reiniciar Core workers
docker-compose restart lso-worker
```

---

## 💡 Scripts Útiles

```bash
# Desarrollo
npm run dev              # HTTP server con hot-reload
npm run worker           # Worker consumidor

# Producción
npm start                # HTTP server
npm run build            # Compilar TypeScript

# Claves RSA
npm run generate-keys    # Generar nuevas claves

# Procesamiento manual
npm run process-fixtures # Procesar archivo local
npm run publish-to-queue # Publicar a RabbitMQ

# Testing
npm test                 # Tests unitarios
npm test -- --coverage   # Con coverage
npm run test:integration # Tests de integración

# Debugging
npm run odds-update      # Actualizar odds manualmente
```

---

## 🔧 Configuración Avanzada

### Ajustar TTL de Deduplicación

```env
# Para fixtures semanales (mantener 7 días)
DEDUP_TTL=604800

# Para odds updates (mantener 30 minutos)
DEDUP_TTL=1800
```

### Configurar Prefetch del Worker

```javascript
// En workers/generatorConsumer.ts
await channel.prefetch(10); // Procesar 10 mensajes a la vez
```

### Configurar Prioridad de Mensajes

```javascript
// En publisherService.ts
const priority = messageType === 'odds_update' ? 10 : 5;

await channel.publish(exchange, routingKey, buffer, {
  priority,
  // ... otras opciones
});
```

---

## 📈 Métricas y Monitoreo

### Métricas Expuestas

| Métrica | Endpoint | Descripción |
|---------|----------|-------------|
| Health Status | `/health` | Estado de dependencias |
| Stats | `/stats` | Estadísticas de procesamiento |
| JWKS | `/.well-known/jwks.json` | Clave pública para verificación |

### Monitoreo Recomendado

1. **RabbitMQ Management UI**: http://localhost:15672
   - Queue depth de `lso.incoming.queue`
   - Consumer utilization
   - Message rate

2. **Redis Monitoring**:
   ```bash
   docker exec wlsb-redis redis-cli INFO memory
   docker exec wlsb-redis redis-cli DBSIZE
   ```

3. **Logs**:
   ```bash
   # Worker logs
   docker logs -f lso-adapter-worker

   # HTTP server logs
   docker logs -f lso-adapter
   ```

---

## 📝 Notas de Desarrollo

### ¿Por qué JWS y no JWT?

JWS (JSON Web Signature) es la especificación de firma de JWT. Usamos JWS porque:
- Solo necesitamos **firmar** el payload (no encriptar)
- Garantiza **integridad** (el mensaje no fue alterado)
- Garantiza **autenticidad** (el mensaje viene del LSO Adapter)
- Soporta **anti-replay** con el claim `jti`

### ¿Por qué RS256?

- **Asimétrico**: Clave privada firma, clave pública verifica
- **Seguro**: RSA 2048 bits + SHA-256
- **Estándar**: RFC 7515 (JOSE)
- **Distribución**: JWKS permite distribuir clave pública fácilmente

### ¿Por qué Redis para Deduplicación?

- **Rápido**: In-memory, operaciones O(1)
- **TTL automático**: Expira eventos viejos sin intervención
- **Simple**: Solo necesitamos GET/SET
- **Eficiente**: Menor overhead que DB relacional

### ¿Por qué RabbitMQ y no HTTP?

- **Desacoplamiento**: LSO Adapter no necesita conocer URLs de Core
- **Resiliencia**: Si Core cae, mensajes se acumulan en cola
- **Paralelismo**: Múltiples workers procesan concurrentemente
- **Backpressure**: Prefetch controla carga de workers
- **Priorización**: Odds updates tienen mayor prioridad

---

## 🔄 Ciclo de Vida de un Mensaje

```javascript
// 1. Generator produce fixture
{
  "type": "weekly_fixtures",
  "data": {
    "events": [...],
    "odds": [...]
  }
}

// 2. Adapter Worker consume y procesa
// Pipeline: Validate → Dedupe → Map → Sign

// 3. Mensaje firmado
{
  "jws": "eyJhbGc...",
  "messageType": "weekly_fixtures",
  "messageId": "550e8400-...",
  "timestamp": 1736933400
}

// 4. RabbitMQ enruta mensaje
// Exchange: lso.incoming
// Routing key: lso.events.batch

// 5. Core Worker consume y verifica
const payload = await jwtVerify(jws, publicKey);
// Anti-replay check
// Distributed lock
// Persiste en MySQL

// 6. Resultado
// Eventos y odds guardados en BD
// Cache invalidado
// Evento odds.updated publicado
```

---

## 📄 Licencia

Proyecto académico - Universidad ORT Uruguay
Arquitectura de Software - 2025

---

## 👥 Equipo

Desarrollado como parte del sistema WLSB (Web Live Sports Betting).

**Componentes relacionados:**
- [LSO Generator](../lso-generator/README.md) - Generación de fixtures con IA
- [Core](../wlsb-core/README.md) - Lógica de negocio
- [Web API](../wlsb-web-api/web-api/README.md) - Gateway público

---

## 🆘 Soporte

**Logs en Docker:**
```bash
docker logs -f lso-adapter        # HTTP server
docker logs -f lso-adapter-worker # Worker consumidor
```

**Health Checks:**
```bash
curl http://localhost:3003/health
curl http://localhost:3003/stats
curl http://localhost:3003/.well-known/jwks.json
```

**RabbitMQ Management:**
http://localhost:15672
Usuario: `wlsb` / Password: `wlsb_rabbitmq_password`

---

**Última actualización:** Sistema completo con RabbitMQ integration
