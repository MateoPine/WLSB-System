# 🎲 WLSB Core - Business Logic & Domain Service

Servicio de dominio y lógica de negocio del sistema WLSB (Web Live Sports Betting). Implementa casos de uso críticos, verificación JWS, procesamiento asíncrono con workers y patrones de resiliencia.

**Responsabilidades**: Lógica de negocio + Verificación JWS + LSO Processing + Outbox Pattern + Event Sourcing

---

## 📋 Tabla de Contenidos

- [Descripción](#-descripción)
- [Arquitectura](#-arquitectura)
- [Características](#-características)
- [Casos de Uso](#-casos-de-uso)
- [Workers](#-workers)
- [Seguridad](#-seguridad)
- [Instalación](#-instalación)
- [API Endpoints](#-api-endpoints)
- [Patrones de Diseño](#-patrones-de-diseño)
- [Testing](#-testing)

---

## 📋 Descripción

El Core es el corazón del sistema WLSB. Contiene toda la lógica de negocio, casos de uso y reglas del dominio. Actúa como un servicio interno que:

- **Verifica firmas JWS** de Web API y LSO Adapter
- **Procesa fixtures LSO** con workers paralelos
- **Gestiona apuestas** con validaciones y transacciones ACID
- **Maneja wallets** con integración a Payment Service
- **Establece resultados** y calcula ganadores
- **Genera reportes** de rentabilidad semanal
- **Aplica filtros** de eventos configurables en runtime
- **Audita operaciones** con event sourcing en MongoDB
- **Publica eventos** con Outbox Pattern para garantizar entrega

---

## 🏗️ Arquitectura

### Diagrama de Componentes

```
┌────────────────────────────────────────────────────────────────┐
│                    WLSB CORE (Puerto 3001)                     │
│                        2 Réplicas                              │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │              HTTP API (Express)                          │ │
│  ├──────────────────────────────────────────────────────────┤ │
│  │  Middleware: verifyJWS + authorizeRole                   │ │
│  │  Routes: /internal/* (bets, wallet, events, results)     │ │
│  └────────────────────┬─────────────────────────────────────┘ │
│                       │                                        │
│                       ▼                                        │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │                  Services (Use Cases)                    │ │
│  ├──────────────────────────────────────────────────────────┤ │
│  │  • PlaceBetService        • SetResultService            │ │
│  │  • LoadWalletService      • WeeklyReportService         │ │
│  │  • ListEventsService      • EventFilterService          │ │
│  │  • GetBalanceService      • MetricsService              │ │
│  └────────────────────┬─────────────────────────────────────┘ │
│                       │                                        │
│                       ▼                                        │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │              Repositories (Data Access)                  │ │
│  ├──────────────────────────────────────────────────────────┤ │
│  │  • UserRepository         • BetRepository               │ │
│  │  • WalletRepository       • EventRepository             │ │
│  │  • OddsRepository         • OutboxRepository            │ │
│  └────────────────────┬─────────────────────────────────────┘ │
│                       │                                        │
└───────────────────────┼────────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        │               │               │
   ┌────▼────┐    ┌────▼────┐    ┌─────▼─────┐
   │  MySQL  │    │  Redis  │    │  MongoDB  │
   │  :3306  │    │  :6379  │    │  :27017   │
   └─────────┘    └─────────┘    └───────────┘

┌────────────────────────────────────────────────────────────────┐
│                        WORKERS                                 │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐ │
│  │ LSO Worker (×2)  │  │ Outbox Publisher │  │ Audit Worker │ │
│  ├──────────────────┤  ├──────────────────┤  ├──────────────┤ │
│  │ • Consume LSO    │  │ • Read outbox    │  │ • Consume    │ │
│  │ • Verify JWS     │  │ • Publish to     │  │   audit.*    │ │
│  │ • Anti-replay    │  │   RabbitMQ       │  │ • Write to   │ │
│  │ • Distributed    │  │ • Mark published │  │   MongoDB    │ │
│  │   locks          │  │ • Every 3s       │  │ • Event      │ │
│  │ • Persist MySQL  │  │                  │  │   sourcing   │ │
│  │ • Prefetch=5     │  │                  │  │              │ │
│  └────────┬─────────┘  └─────────┬────────┘  └──────┬───────┘ │
│           │                      │                   │         │
└───────────┼──────────────────────┼───────────────────┼─────────┘
            │                      │                   │
            ▼                      ▼                   ▼
   ┌────────────────┐     ┌────────────────┐  ┌──────────────┐
   │   RabbitMQ     │     │   RabbitMQ     │  │  RabbitMQ    │
   │ lso.incoming   │     │ events.topic   │  │ events.topic │
   └────────────────┘     └────────────────┘  └──────────────┘
```

### Flujo de Datos

```
┌─────────────┐
│  Web API    │ Firma JWS + envia request
└──────┬──────┘
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  CORE - verifyJWS Middleware                            │
│  1. Fetch JWKS from Web API                             │
│  2. Verify signature                                    │
│  3. Extract payload                                     │
└──────┬───────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  Use Case (PlaceBet, LoadWallet, etc.)                  │
│  1. Validaciones de negocio                             │
│  2. Transacción MySQL                                   │
│  3. Evento en outbox table                              │
└──────┬───────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  Outbox Publisher Worker (cada 3s)                      │
│  1. Lee pending events de outbox                        │
│  2. Publica a RabbitMQ                                  │
│  3. Marca como published_at                             │
└──────┬───────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  Audit Worker                                           │
│  1. Consume audit.* de RabbitMQ                         │
│  2. Persiste en MongoDB (event sourcing)                │
└──────────────────────────────────────────────────────────┘
```

---

## ✨ Características

- ✅ **Verificación JWS**: Verifica firmas de Web API y LSO Adapter con JWKS
- ✅ **LSO Worker**: Procesa fixtures del LSO Adapter con prefetch paralelo
- ✅ **Anti-Replay Protection**: Redis-based JTI tracking
- ✅ **Distributed Locks**: Redis SETNX para actualizaciones concurrentes
- ✅ **Outbox Pattern**: Garantiza entrega de eventos a RabbitMQ
- ✅ **Event Sourcing**: Auditoría completa en MongoDB
- ✅ **Transacciones ACID**: MySQL con Sequelize
- ✅ **Event Filters**: Configurables en runtime sin redeploy
- ✅ **Weekly Reports**: Cálculo automático de rentabilidad
- ✅ **Payment Integration**: Stripe + Mock Payment Gateway
- ✅ **Autorización por Roles**: bettor, fiscal, admin
- ✅ **Métricas de Concurrencia**: Tracking de locks y collisions
- ✅ **Alta Escalabilidad**: 2 réplicas + PM2 clustering

---

## 🎯 Casos de Uso

### 1. PlaceBet (Colocar Apuesta)

**Responsabilidad**: Validar y registrar apuesta de un apostador.

**Flujo**:
1. Verifica JWS de Web API
2. Valida que usuario tenga saldo suficiente
3. Valida que evento esté disponible (status = upcoming/live)
4. Verifica que odds no hayan cambiado significativamente
5. Deduce monto de wallet en transacción
6. Registra apuesta en tabla `bets`
7. Crea evento en `outbox` para publicar a RabbitMQ
8. Retorna apuesta con potentialWin calculado

**Código**:
```typescript
// src/services/PlaceBetService.ts
async execute(userId: string, eventId: string, option: BetOption, amount: number) {
  return await sequelize.transaction(async (t) => {
    // 1. Validar wallet
    const wallet = await Wallet.findOne({ where: { userId }, transaction: t });
    if (wallet.balance < amount) throw new Error('Insufficient funds');

    // 2. Validar evento
    const event = await Event.findByPk(eventId, { transaction: t });
    if (!['upcoming', 'live'].includes(event.status)) {
      throw new Error('Event not available for betting');
    }

    // 3. Obtener odds actuales
    const odds = await Odds.findOne({
      where: { eventId, selection: option },
      transaction: t
    });

    // 4. Deducir saldo
    wallet.balance -= amount;
    await wallet.save({ transaction: t });

    // 5. Registrar apuesta
    const bet = await Bet.create({
      userId,
      eventId,
      option,
      amount,
      oddValue: odds.value,
      potentialWin: amount * odds.value,
      status: 'pending'
    }, { transaction: t });

    // 6. Outbox event
    await Outbox.create({
      aggregateId: bet.id,
      eventType: 'bet.placed',
      payload: { betId: bet.id, userId, eventId, amount }
    }, { transaction: t });

    return bet;
  });
}
```

### 2. LoadWallet (Cargar Dinero)

**Responsabilidad**: Procesar pago y actualizar saldo de wallet.

**Flujo**:
1. Verifica JWS de Web API
2. Llama a Payment Service para tokenizar tarjeta
3. Procesa cargo con Payment Gateway (Stripe o Mock)
4. Actualiza saldo de wallet en transacción
5. Crea evento en outbox
6. Retorna nuevo saldo

**Integración Payment Service**:
```typescript
// src/services/LoadWalletService.ts
async execute(userId: string, amount: number, paymentToken: string) {
  // 1. Procesar pago
  const paymentResult = await paymentClient.charge({
    token: paymentToken,
    amount,
    currency: 'USD',
    metadata: { userId }
  });

  if (!paymentResult.success) {
    throw new Error('Payment failed');
  }

  // 2. Actualizar wallet
  return await sequelize.transaction(async (t) => {
    const wallet = await Wallet.findOne({ where: { userId }, transaction: t });
    wallet.balance += amount;
    await wallet.save({ transaction: t });

    await Outbox.create({
      aggregateId: wallet.id,
      eventType: 'wallet.loaded',
      payload: { userId, amount, transactionId: paymentResult.transactionId }
    }, { transaction: t });

    return wallet;
  });
}
```

### 3. SetResult (Establecer Resultado)

**Responsabilidad**: Registrar resultado de evento y calcular ganadores.

**Flujo**:
1. Verifica JWS de Web API
2. Autoriza role=fiscal
3. Valida que evento esté finished
4. Calcula ganadores basado en resultado
5. Actualiza saldos de wallets ganadores en transacción
6. Marca apuestas como won/lost
7. Genera reporte de rentabilidad del evento
8. Publica evento result.set

**Cálculo de Ganadores**:
```typescript
// src/services/SetResultService.ts
async execute(eventId: string, localGoals: number, visitorGoals: number) {
  const result = this.determineResult(localGoals, visitorGoals);
  // result: 'home' | 'draw' | 'away'

  return await sequelize.transaction(async (t) => {
    // 1. Actualizar evento
    const event = await Event.findByPk(eventId, { transaction: t });
    event.status = 'finished';
    event.localGoals = localGoals;
    event.visitorGoals = visitorGoals;
    event.result = result;
    await event.save({ transaction: t });

    // 2. Obtener apuestas
    const bets = await Bet.findAll({ where: { eventId }, transaction: t });

    let totalBets = 0;
    let totalPayouts = 0;

    // 3. Procesar cada apuesta
    for (const bet of bets) {
      totalBets += bet.amount;

      if (bet.option === result) {
        // Ganador
        bet.status = 'won';
        const payout = bet.potentialWin;
        totalPayouts += payout;

        const wallet = await Wallet.findOne({
          where: { userId: bet.userId },
          transaction: t
        });
        wallet.balance += payout;
        await wallet.save({ transaction: t });
      } else {
        // Perdedor
        bet.status = 'lost';
      }

      await bet.save({ transaction: t });
    }

    // 4. Calcular rentabilidad
    const profitability = totalBets - totalPayouts;

    // 5. Outbox event
    await Outbox.create({
      aggregateId: eventId,
      eventType: 'result.set',
      payload: {
        eventId,
        result,
        totalBets,
        totalPayouts,
        profitability,
        winners: bets.filter(b => b.status === 'won').length,
        losers: bets.filter(b => b.status === 'lost').length
      }
    }, { transaction: t });
  });
}
```

### 4. WeeklyReport (Reporte Semanal)

**Responsabilidad**: Generar reporte de rentabilidad de la semana.

**Flujo**:
1. Calcula fecha de inicio/fin de semana
2. Obtiene eventos finalizados de la semana
3. Suma apuestas totales y pagos totales
4. Calcula rentabilidad neta
5. Calcula ROI (Return on Investment)
6. Guarda reporte en tabla `weekly_reports`
7. Publica evento week.report

### 5. ApplyEventFilters (Aplicar Filtros)

**Responsabilidad**: Filtrar eventos basado en criterios configurables.

**Tipos de Filtros**:
- `league`: Filtra por liga específica
- `min_odd`: Filtra eventos con odd mínimo
- `max_odd`: Filtra eventos con odd máximo
- `status`: Filtra por estado (upcoming, live, finished)

**Ejemplo**:
```typescript
// Filtros configurables en runtime
const filters = [
  { type: 'league', value: 'Premier League', active: true },
  { type: 'min_odd', value: 1.5, active: true },
  { type: 'max_odd', value: 5.0, active: false }
];

// Aplicar filtros
const events = await eventFilterService.applyFilters(allEvents, filters);
// Resultado: Solo eventos de Premier League con odd >= 1.5
```

---

## 🔄 Workers

### 1. LSO Worker (×2 Réplicas)

**Responsabilidad**: Procesar fixtures y actualizaciones de odds del LSO Adapter.

**Configuración**:
- **Queue**: `lso.incoming.queue`
- **Prefetch**: 5 mensajes por worker
- **Réplicas**: 2 contenedores × 2 PM2 workers = 4 workers totales
- **Concurrency**: Distributed locks por eventId

**Flujo de Procesamiento**:
```typescript
// src/workers/lsoWorker.ts
async function processLSOMessage(message) {
  const { jws } = JSON.parse(message.content.toString());

  // 1. Verificar JWS
  const payload = await jwsVerificationService.verify(jws, 'lso-adapter');

  // 2. Anti-replay check
  const jtiKey = `jti:lso-adapter:${payload.jti}`;
  const exists = await redis.get(jtiKey);
  if (exists) {
    throw new Error('Replay attack detected');
  }
  await redis.setex(jtiKey, ANTI_REPLAY_TTL, '1');

  // 3. Distributed lock
  const lockKey = `lock:event:${payload.data.events[0].eventId}`;
  const acquired = await distributedLockService.acquire(lockKey, LOCK_TTL);

  if (!acquired) {
    // Otro worker está procesando, retry
    throw new Error('Lock not acquired, will retry');
  }

  try {
    // 4. Procesar eventos y odds
    await processingService.processLSOBatch(payload.data);

    // 5. Invalidar cache
    await redis.del(`cache:events:*`);

    // 6. Publicar evento odds.updated
    await outboxRepository.create({
      eventType: 'odds.updated',
      payload: { events: payload.data.events.map(e => e.eventId) }
    });

    // ACK mensaje
    channel.ack(message);
  } finally {
    // Liberar lock
    await distributedLockService.release(lockKey);
  }
}
```

**Anti-Replay Protection**:
```typescript
// src/services/antiReplayService.ts
class AntiReplayService {
  async check(jti: string, issuer: string): Promise<boolean> {
    const key = `jti:${issuer}:${jti}`;
    const exists = await redis.get(key);

    if (exists) {
      logger.warn(`Replay attack detected: ${jti} from ${issuer}`);
      return false;
    }

    await redis.setex(key, ANTI_REPLAY_TTL_SECONDS, Date.now().toString());
    return true;
  }
}
```

**Distributed Locks**:
```typescript
// src/services/distributedLockService.ts
class DistributedLockService {
  async acquire(key: string, ttl: number): Promise<boolean> {
    const lockKey = `lock:${key}`;
    const lockValue = uuidv4();

    // SETNX con TTL
    const acquired = await redis.set(lockKey, lockValue, 'EX', ttl, 'NX');

    if (acquired) {
      this.locks.set(lockKey, { value: lockValue, acquiredAt: Date.now() });
      metricsService.incrementLocksAcquired();
      return true;
    }

    metricsService.incrementLockCollisions();
    return false;
  }

  async release(key: string): Promise<void> {
    const lockKey = `lock:${key}`;
    const lock = this.locks.get(lockKey);

    if (lock) {
      // Atomic delete only if value matches
      await redis.eval(`
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `, 1, lockKey, lock.value);

      this.locks.delete(lockKey);
      metricsService.incrementLocksReleased();
    }
  }
}
```

### 2. Outbox Publisher Worker

**Responsabilidad**: Garantizar que eventos se publiquen a RabbitMQ.

**Configuración**:
- **Intervalo**: Cada 3 segundos
- **Pattern**: Outbox Pattern para at-least-once delivery

**Flujo**:
```typescript
// src/workers/outboxPublisher.ts
async function publishPendingEvents() {
  const pendingEvents = await Outbox.findAll({
    where: { publishedAt: null },
    limit: 100,
    order: [['createdAt', 'ASC']]
  });

  for (const event of pendingEvents) {
    try {
      await rabbitmq.publish('events.topic', event.eventType, {
        aggregateId: event.aggregateId,
        eventType: event.eventType,
        payload: event.payload,
        timestamp: event.createdAt
      });

      event.publishedAt = new Date();
      await event.save();

      logger.info(`Published event ${event.id} to RabbitMQ`);
    } catch (error) {
      logger.error(`Failed to publish event ${event.id}:`, error);
      // Will retry in next iteration (3s)
    }
  }
}

setInterval(publishPendingEvents, 3000);
```

### 3. Audit Worker

**Responsabilidad**: Persiste eventos de auditoría en MongoDB (event sourcing).

**Configuración**:
- **Queue**: `events.topic`
- **Routing keys**: `audit.*`
- **Database**: MongoDB collection `audit_logs`

**Flujo**:
```typescript
// src/workers/auditWorker.ts
async function processAuditEvent(message) {
  const event = JSON.parse(message.content.toString());

  await AuditLog.create({
    aggregateId: event.aggregateId,
    eventType: event.eventType,
    timestamp: event.timestamp,
    actor: event.actor || { id: 'system', role: 'system' },
    payload: event.payload,
    source: 'core',
    routingKey: message.fields.routingKey
  });

  channel.ack(message);
  logger.info(`Audit event saved: ${event.eventType}`);
}
```

**Event Sourcing en MongoDB**:
```javascript
// Ejemplo de eventos auditados
{
  "_id": ObjectId("..."),
  "aggregateId": "bet-uuid-123",
  "eventType": "bet.placed",
  "timestamp": ISODate("2025-01-15T10:00:00.000Z"),
  "actor": {
    "id": "user-uuid-456",
    "role": "bettor",
    "email": "user@example.com"
  },
  "payload": {
    "betId": "bet-uuid-123",
    "eventId": "event-uuid-789",
    "option": "home",
    "amount": 50,
    "oddValue": 2.5,
    "potentialWin": 125
  },
  "source": "core",
  "routingKey": "audit.bet.placed"
}
```

---

## 🔐 Seguridad

### Verificación JWS

**Middleware**: `verifyJWS`

**Flujo**:
1. Extrae header JWS del request
2. Identifica issuer (web-api o lso-adapter)
3. Fetch JWKS del issuer
4. Importa clave pública
5. Verifica firma con jose.jwtVerify
6. Extrae payload y adjunta a req.jws

**Código**:
```typescript
// src/middlewares/verifyJWS.ts
export async function verifyJWS(req, res, next) {
  const jws = req.headers['x-jws-signature'];

  if (!jws) {
    return res.status(401).json({ error: 'Missing JWS signature' });
  }

  try {
    // Determinar issuer
    const decoded = jose.decodeProtectedHeader(jws);
    const issuer = decoded.iss; // 'web-api' o 'lso-adapter'

    // Fetch JWKS
    const jwksUrl = `http://${issuer}:${PORT}/.well-known/jwks.json`;
    const jwks = await fetch(jwksUrl).then(r => r.json());

    // Importar clave pública
    const publicKey = await jose.importJWK(jwks.keys[0]);

    // Verificar firma
    const { payload } = await jose.jwtVerify(jws, publicKey, {
      algorithms: ['RS256'],
      audience: 'wlsb-core',
      issuer,
      maxTokenAge: '1h'
    });

    req.jws = payload;
    next();
  } catch (error) {
    logger.error('JWS verification failed:', error);
    return res.status(401).json({ error: 'Invalid JWS signature' });
  }
}
```

### Autorización por Roles

**Middleware**: `authorizeRole`

**Roles soportados**:
- `bettor`: Puede colocar apuestas, cargar wallet
- `fiscal`: Puede establecer resultados de eventos
- `admin`: Acceso completo

**Código**:
```typescript
// src/middlewares/authorizeRole.ts
export function authorizeRole(...allowedRoles: string[]) {
  return (req, res, next) => {
    const user = req.jws.user; // Extraído del JWS

    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Role ${user.role} not authorized. Required: ${allowedRoles.join(', ')}`
      });
    }

    next();
  };
}

// Uso en rutas
router.post('/internal/bets', verifyJWS, authorizeRole('bettor'), placeBet);
router.post('/internal/events/:id/result', verifyJWS, authorizeRole('fiscal', 'admin'), setResult);
```

---

## 🚀 Instalación

### Opción 1: Docker Compose (Recomendado)

```bash
# En la raíz del proyecto
docker-compose up --build

# Ver logs del core
docker-compose logs -f core

# Ver logs de workers
docker-compose logs -f lso-worker
```

### Opción 2: Instalación Local

#### Prerequisitos

- Node.js 20+
- MySQL 8.0
- MongoDB 7.0
- Redis 7
- RabbitMQ 3.12

#### Pasos

```bash
# Instalar dependencias
cd wlsb-core
npm install

# Configurar variables de entorno
cp .env.example .env
# Editar .env con credenciales

# Ejecutar migraciones
npm run migrate

# Cargar datos de prueba (opcional)
npm run seed

# Iniciar servidor HTTP
npm start

# Iniciar worker LSO (en otra terminal)
npm run worker

# O en modo desarrollo
npm run dev
npm run worker:dev
```

---

## ⚙️ Configuración

### Variables de Entorno

```env
# Application
NODE_ENV=production
PORT=3001

# MySQL
MYSQL_HOST=mysql
MYSQL_PORT=3306
MYSQL_USER=wlsb_user
MYSQL_PASSWORD=wlsb_secret
MYSQL_DATABASE=wlsb_core

# MongoDB
MONGO_URL=mongodb://mongodb:27017/wlsb_audit

# Redis (Anti-replay + Locks)
REDIS_HOST=redis
REDIS_PORT=6379

# RabbitMQ
RABBITMQ_URL=amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672

# JWS Verification - JWKS URLs
WEB_API_JWKS_URL=http://web-api:3000/.well-known/jwks.json
LSO_ADAPTER_JWKS_URL=http://lso-adapter:3003/.well-known/jwks.json

# Payment Provider
PAYMENT_PROVIDER=mock  # 'mock' o 'stripe'
STRIPE_SECRET_KEY=sk_test_...  # Si PAYMENT_PROVIDER=stripe

# Payment Service URL
PAYMENT_SERVICE_URL=http://payment-service:3005

# Worker Configuration
PREFETCH_COUNT=5              # Mensajes paralelos por worker
ANTI_REPLAY_TTL_SECONDS=1800  # TTL anti-replay (30 min)
LOCK_TTL_SECONDS=5            # TTL distributed locks
LOCK_MAX_RETRIES=30           # Máximo intentos para adquirir lock
OUTBOX_ENABLED=true           # Habilitar outbox pattern
OUTBOX_INTERVAL_MS=3000       # Intervalo outbox worker

# JWT (compartido con Web API)
JWT_SECRET=your-super-secret-jwt-key-change-in-production
```

---

## 📡 API Endpoints

### Health Check

```http
GET /health
```

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2025-01-15T10:00:00.000Z",
  "uptime": 3600,
  "service": "wlsb-core",
  "dependencies": {
    "mysql": "ok",
    "mongodb": "ok",
    "redis": "ok",
    "rabbitmq": "ok"
  },
  "metrics": {
    "locksAcquired": 1523,
    "lockCollisions": 45,
    "activeWorkers": 4
  }
}
```

### Wallet

#### Get Balance

```http
GET /internal/wallet/:userId
Headers: x-jws-signature: <jws-from-web-api>
```

#### Load Wallet

```http
POST /internal/wallet/load
Headers: x-jws-signature: <jws-from-web-api>
Content-Type: application/json

{
  "userId": "uuid",
  "amount": 100,
  "paymentToken": "tok_visa_123"
}
```

### Events

#### List Events

```http
GET /internal/events
GET /internal/events?status=upcoming
GET /internal/events?league=Premier League
```

### Bets

#### Place Bet

```http
POST /internal/bets
Headers: x-jws-signature: <jws-from-web-api>
Content-Type: application/json

{
  "userId": "uuid",
  "eventId": "uuid",
  "option": "home",
  "amount": 50
}
```

### Results (Fiscal Only)

#### Set Result

```http
POST /internal/events/:id/result
Headers: x-jws-signature: <jws-from-web-api>
Content-Type: application/json

{
  "localGoals": 2,
  "visitorGoals": 1
}
```

### Reports

#### Weekly Report

```http
GET /internal/reports/weekly
GET /internal/reports/weekly?week=2025-W03
```

---

## 🎯 Patrones de Diseño

### 1. Outbox Pattern

Garantiza at-least-once delivery de eventos a RabbitMQ.

**Ventajas**:
- Consistencia eventual garantizada
- Sobrevive a caídas de RabbitMQ
- Transacción atómica (DB + evento)

### 2. Event Sourcing

Auditoría completa en MongoDB.

**Ventajas**:
- Trazabilidad completa
- Reconstrucción de estado
- Compliance y regulación

### 3. Repository Pattern

Abstracción de acceso a datos.

**Ventajas**:
- Testabilidad
- Cambio de ORM sin afectar lógica
- Encapsulación

### 4. Use Case / Service Pattern

Lógica de negocio encapsulada.

**Ventajas**:
- Single Responsibility
- Reutilización
- Testabilidad

### 5. Distributed Locks

Redis SETNX para concurrencia.

**Ventajas**:
- Evita race conditions
- Garantiza procesamiento único
- Métricas de colisiones

### 6. Anti-Replay Protection

JTI tracking en Redis.

**Ventajas**:
- Previene ataques de replay
- TTL automático
- Bajo overhead

---

## 🧪 Testing

### Tests Unitarios

```bash
npm test

# Con coverage
npm test -- --coverage

# Watch mode
npm run test:watch
```

### Tests de Integración

```bash
# Requiere Docker Compose
docker-compose up -d mysql mongodb redis rabbitmq
npm run test:integration
```

### Smoke Tests

```powershell
# PowerShell
.\scripts\smoke-test.ps1

# Node.js
node scripts/smoke-test.js
```

---

## 📁 Estructura del Proyecto

```
wlsb-core/
├── src/
│   ├── config/
│   │   ├── database.ts          # Sequelize config
│   │   ├── mongodb.ts           # MongoDB connection
│   │   ├── redis.ts             # Redis client
│   │   ├── rabbitmq.ts          # RabbitMQ connection
│   │   └── env.ts               # Environment variables
│   ├── models/
│   │   ├── User.ts              # Sequelize model
│   │   ├── Wallet.ts
│   │   ├── Bet.ts
│   │   ├── Event.ts
│   │   ├── Odds.ts
│   │   ├── Outbox.ts
│   │   ├── EventFilter.ts
│   │   ├── WeeklyReport.ts
│   │   └── AuditLog.ts          # Mongoose model
│   ├── repositories/
│   │   ├── UserRepository.ts
│   │   ├── WalletRepository.ts
│   │   ├── BetRepository.ts
│   │   ├── EventRepository.ts
│   │   ├── OddsRepository.ts
│   │   └── OutboxRepository.ts
│   ├── services/               # Use Cases
│   │   ├── PlaceBetService.ts
│   │   ├── LoadWalletService.ts
│   │   ├── GetBalanceService.ts
│   │   ├── ListEventsService.ts
│   │   ├── SetResultService.ts
│   │   ├── WeeklyReportService.ts
│   │   ├── EventFilterService.ts
│   │   ├── FilterManagementService.ts
│   │   ├── MetricsService.ts
│   │   ├── ConcurrencyMetricsService.ts
│   │   ├── jwsVerificationService.ts
│   │   ├── antiReplayService.ts
│   │   ├── distributedLockService.ts
│   │   └── processingService.ts
│   ├── workers/
│   │   ├── lsoWorker.ts         # LSO consumer
│   │   ├── outboxPublisher.ts   # Outbox pattern
│   │   └── auditWorker.ts       # Event sourcing
│   ├── middlewares/
│   │   ├── verifyJWS.ts         # JWS verification
│   │   └── authorizeRole.ts     # Role-based auth
│   ├── routes/
│   │   ├── health.ts            # GET /health
│   │   └── internal.ts          # /internal/*
│   ├── clients/
│   │   └── payment.client.ts    # Payment Service client
│   ├── infrastructure/
│   │   └── adapters/
│   │       └── StripePaymentAdapter.ts
│   ├── migrations/              # Sequelize migrations
│   ├── seeders/                 # Test data
│   └── app.ts                   # Express application
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── Dockerfile
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## 📊 Métricas

### Métricas de Concurrencia

```typescript
{
  "locksAcquired": 1523,      // Locks exitosos
  "lockCollisions": 45,        // Intentos fallidos (otro worker procesando)
  "locksReleased": 1520,       // Locks liberados
  "averageLockDuration": 245,  // ms
  "activeWorkers": 4           // LSO workers activos
}
```

### Acceso

```http
GET /health
```

---

## 🐛 Troubleshooting

### Error: JWS verification failed

**Causa:** Clave pública/privada desincronizada.

**Solución:**
```bash
# Regenerar claves en Web API y LSO Adapter
docker-compose restart web-api lso-adapter

# Verificar JWKS
curl http://localhost:3000/.well-known/jwks.json
curl http://localhost:3003/.well-known/jwks.json
```

### Error: Lock acquisition timeout

**Causa:** Otro worker tiene lock por mucho tiempo.

**Solución:** Verificar logs del worker. El lock se libera automáticamente por TTL.

### Error: Replay attack detected

**Causa:** JTI duplicado (comportamiento esperado si se reintenta).

**Acción:** No requiere intervención. El sistema está funcionando correctamente.

---

## 📄 Licencia

Proyecto académico - Universidad ORT Uruguay
Arquitectura de Software - 2025

---

## 👥 Equipo

Desarrollado como parte del sistema WLSB (Web Live Sports Betting).

**Componentes relacionados:**
- [Web API](../wlsb-web-api/web-api/README.md) - Gateway público
- [LSO Generator](../lso-generator/README.md) - Generación de fixtures
- [LSO Adapter](../lso-adapter/README.md) - Validación y firma JWS
- [Payment Service](../payment-service/README.md) - Pasarela de pago
- [Notification Service](../notification-service/README.md) - Notificaciones

---

## 🆘 Soporte

**Logs en Docker:**
```bash
docker logs -f wlsb-core-1        # HTTP server
docker logs -f wlsb-core-2        # HTTP server réplica 2
docker logs -f lso-worker-1       # LSO worker
docker logs -f lso-worker-2       # LSO worker réplica 2
```

**Health Check:**
```bash
curl http://localhost:3001/health
```

**Database Access:**
```bash
# MySQL
docker exec -it wlsb-mysql mysql -u wlsb_user -p

# MongoDB
docker exec -it wlsb-mongodb mongosh wlsb_audit

# Redis
docker exec -it wlsb-redis redis-cli
```

---

**Última actualización:** Sistema completo con JWS verification, LSO Workers y distributed locks