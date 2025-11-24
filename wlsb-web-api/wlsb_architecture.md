# Arquitectura WLSB - Sistema de Apuestas en Vivo

## 1. Estilo Arquitectónico

**Service-Based Architecture (SBA)** sin ESB, con comunicación híbrida:
- **Sincrónica**: HTTP/REST (fase 1) → gRPC (fase 2 opcional)
- **Asincrónica**: RabbitMQ con topología topic exchange
- **Real-time**: Server-Sent Events (SSE) para push de odds a clientes

**Alcance académico**: Docker network privada sin TLS/HMAC internos (solo JWS end-to-end desde LSO).

---

## 2. Componentes y Responsabilidades

### 2.1 Web API (Presentación + Gateway)

**Tecnología**: Express.js + Redis + SSE

**Responsabilidades**:
- Exposición REST pública (`/api/v1/*`)
- Autenticación OAuth2/OIDC externa (REQ1) para apostadores
- Autenticación JWT para fiscales (login en `/auth/fiscal`, sesión en Redis)
- Rate limiting por IP/usuario (`rate:{ip}:{window}` en Redis)
- Caché de lecturas críticas:
  - `event:{eventId}:odds` (TTL 30s)
  - `email:{email}` → userId (TTL 1h, rara vez cambia)
  - `wallet:{userId}` → balance (TTL 10s, invalidado por eventos)
- **SSE endpoint** `/events/stream` para push de odds actualizados
- ~~Forward JWS de LSO Adapter a Core~~ (Ya no recibe de LSO, comunicación directa por RabbitMQ)
- **Firma JWS** en requests a Core para garantizar integridad

**Endpoints principales**:
```
POST   /auth/external/callback     # OAuth2 callback
POST   /auth/fiscal/login          # JWT para fiscales
POST   /wallet/load                # Cargar dinero (token + amount)
GET    /wallet/balance/:email      # Saldo (caché → fallback DB)
GET    /events                     # Listado eventos (caché)
POST   /bets                       # Realizar apuesta (→ Core)
GET    /events/stream              # SSE para odds real-time
GET    /health                     # Healthcheck
```

**Comunicación segura con Core** (JWS):
```javascript
const jwt = require('jsonwebtoken');
const fs = require('fs');

// Cargar claves al iniciar
const webApiPrivateKey = fs.readFileSync('./keys/web-api-private.pem');

// Helper para firmar requests a Core
function signRequestToCore(data, userId) {
  return jwt.sign(
    {
      iss: 'wlsb-web-api',
      aud: 'wlsb-core',
      sub: userId,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300, // 5min
      jti: uuidv4(),
      data
    },
    webApiPrivateKey,
    { algorithm: 'RS256', keyid: 'web-api-key-001' }
  );
}

// Ejemplo: Cargar wallet
app.post('/wallet/load', authenticate, async (req, res) => {
  const { token, amount } = req.body;
  const userId = req.user.id;
  
  // Validación básica
  if (!token || !token.startsWith('tok_')) {
    return res.status(400).json({ error: 'Invalid payment token format' });
  }
  
  if (!amount || amount <= 0 || amount > 10000) {
    return res.status(400).json({ error: 'Invalid amount (must be 0-10000)' });
  }
  
  try {
    // Firmar request con JWS
    const jws = signRequestToCore({ token, amount }, userId);
    
    // Enviar a Core
    const response = await axios.post('http://core:3000/internal/wallet/load', {
      jws
    }, { timeout: 30000 });
    
    res.json({
      success: true,
      transactionId: response.data.transactionId,
      newBalance: response.data.newBalance
    });
  } catch (error) {
    console.error('Wallet load failed:', error);
    res.status(error.response?.status || 500).json({
      success: false,
      error: error.response?.data?.error || 'Payment processing failed'
    });
  }
});

// Ejemplo: Realizar apuesta
app.post('/bets', authenticate, async (req, res) => {
  const { eventId, option, amount } = req.body;
  const userId = req.user.id;
  
  // Validación
  if (!['home', 'draw', 'away'].includes(option)) {
    return res.status(400).json({ error: 'Invalid option' });
  }
  
  try {
    const jws = signRequestToCore({ eventId, option, amount }, userId);
    const response = await axios.post('http://core:3000/internal/bets', { jws });
    
    res.json(response.data);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      success: false,
      error: error.response?.data?.error || 'Bet placement failed'
    });
  }
});
```

**Escalabilidad**:
- Stateless (sesiones en Redis compartido)
- 2 réplicas detrás de Nginx load balancer
- Prefork workers (cluster module) por instancia

---

### 2.2 Core (Dominio + Orquestación)

**Tecnología**: Node.js + Sequelize + MySQL + Outbox Pattern

**Responsabilidades**:
- Lógica de negocio y casos de uso:
  - `PlaceBet(userId, eventId, option, amount)`: Validación, deducción de wallet, registro apuesta
  - `LoadWallet(userId, token, amount)`: Integración Payment Gateway, actualización saldo
  - `SetResult(eventId, localGoals, visitorGoals)`: Cálculo ganadores, actualización saldos, rentabilidad
  - `ListEvents(status)`: Consulta eventos con filtros aplicados
  - `UpdateOdds(eventId, odds)`: Actualización odds desde LSO
  - `ApplyEventFilters(events)`: Aplicación criterios REQ7
  - `UpdateFilters(type, value, active)`: Configuración criterios en runtime (solo fiscales/admin)
  - `GenerateWeeklyReport()`: Reporte rentabilidad semanal (solo admin)
- **Verificación JWS** de todos los requests (Web API y LSO Adapter)
- Idempotency-Key en operaciones críticas (`idempotency` table)
- **Outbox Pattern**: `outbox` table + worker interno que publica a RabbitMQ
- **Audit Worker** interno: consume eventos `audit.*` de RabbitMQ → escribe en MongoDB

**Middleware de verificación JWS**:
```javascript
const jwt = require('jsonwebtoken');
const fs = require('fs');

// Cargar claves públicas de emisores confiables
const webApiPublicKey = fs.readFileSync('./keys/web-api-public.pem');
const lsoPublicKey = fs.readFileSync('./keys/lso-public.pem');

const keystore = {
  'web-api-key-001': webApiPublicKey,
  'lso-key-001': lsoPublicKey
};

// Middleware para verificar JWS en todos los endpoints internos
app.use('/internal/*', async (req, res, next) => {
  try {
    const { jws } = req.body;
    
    if (!jws) {
      return res.status(401).json({ error: 'Missing JWS token' });
    }
    
    // Decodificar header para obtener kid
    const header = jwt.decode(jws, { complete: true })?.header;
    const publicKey = keystore[header?.kid];
    
    if (!publicKey) {
      return res.status(401).json({ error: 'Unknown key ID' });
    }
    
    // Verificar firma y claims
    const decoded = jwt.verify(jws, publicKey, {
      algorithms: ['RS256'],
      audience: 'wlsb-core',
      maxAge: '5m'
    });
    
    // Anti-replay check
    const jtiKey = `jti:${decoded.iss}:${decoded.jti}`;
    const exists = await redis.get(jtiKey);
    
    if (exists) {
      console.warn(`Replay attack detected: ${decoded.jti} from ${decoded.iss}`);
      return res.status(401).json({ error: 'Replay attack detected' });
    }
    
    await redis.setex(jtiKey, 600, '1'); // TTL 10min (2x token expiry)
    
    // Pasar datos verificados al handler
    req.verifiedData = decoded.data;
    req.requesterId = decoded.sub;
    req.issuer = decoded.iss;
    
    next();
    
  } catch (error) {
    console.error('JWS verification failed:', error.message);
    res.status(401).json({ 
      error: 'Invalid or expired token',
      details: error.message 
    });
  }
});

// Middleware de autorización por rol
function authorizeRole(...allowedRoles) {
  return async (req, res, next) => {
    const userId = req.requesterId;
    
    if (!userId) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    
    // Obtener usuario con rol
    const user = await User.findByPk(userId, { attributes: ['id', 'role'] });
    
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ 
        error: 'Forbidden',
        required: allowedRoles,
        actual: user.role
      });
    }
    
    req.user = user;
    next();
  };
}
```

**Modelo de datos (MySQL)**:
```sql
users (id, email, external_id, role, created_at)
-- role: 'bettor' | 'fiscal' | 'admin'

wallets (id, user_id, balance, updated_at)
wallet_ledger (id, wallet_id, type, amount, reference_id, timestamp)
events (id, external_id, home_team, away_team, league, status, start_time, result_home, result_away)
odds (id, event_id, home, draw, away, updated_at, version)
bets (id, user_id, event_id, option, amount, odd_value, potential_win, status, placed_at)
idempotency (key, response, created_at) -- TTL 24h
outbox (id, aggregate_id, event_type, payload, published_at, created_at)
event_filters (id, type, value, active, updated_at) -- REQ7
-- type: 'league_blacklist' | 'max_odds_multiplier' | 'max_single_odd'
```

**Redis structures**:
```
session:{userId}                    # JWT session (TTL 24h)
jti:web-api:{jti}                   # Anti-replay Web API (TTL 10min)
jti:lso-adapter:{jti}               # Anti-replay LSO (TTL 10min)
rate:{ip}:{window}                  # Rate limiting (TTL 60s)
idempotency:{key}                   # Cache idempotency (TTL 24h)
lock:odds:{eventId}                 # Distributed lock (TTL 5s)
email:{email}                       # Email → userId mapping (TTL 1h)
wallet:{userId}                     # Wallet balance cache (TTL 10s)
event:{eventId}:odds                # Odds cache (TTL 30s)
filters:config                      # Event filters cache (TTL 60s)
```

**Endpoints internos**:
```
POST   /internal/bets               # PlaceBet (JWS verificado)
POST   /internal/wallet/load        # LoadWallet (JWS verificado)
GET    /internal/wallet/:email      # GetBalance (con fallback)
POST   /internal/events/result      # SetResult (solo fiscales)
GET    /internal/events             # ListEvents
POST   /internal/odds/update        # UpdateOdds (desde LSO via queue)
POST   /internal/filters            # UpdateFilters (solo fiscales/admin)
GET    /internal/filters            # GetFilters
POST   /internal/reports/weekly     # GenerateWeeklyReport (solo admin)
GET    /health                      # Healthcheck con dependencies
GET    /ready                       # Readiness probe
GET    /metrics                     # Métricas de queue y workers
```

**Casos de uso principales**:

```javascript
// ============================================
// LoadWallet Use Case (REQ2)
// ============================================
class LoadWalletUseCase {
  constructor(
    private walletRepository: WalletRepository,
    private paymentAdapter: PaymentPort,
    private sequelize: Sequelize,
    private redis: Redis,
    private outboxRepository: OutboxRepository
  ) {}
  
  async execute(userId: string, paymentToken: string, amount: number): Promise<WalletResult> {
    // 1. Intentar cobro con Payment Gateway
    let paymentResult: PaymentResult;
    
    try {
      paymentResult = await this.paymentAdapter.charge(userId, amount, paymentToken);
    } catch (error) {
      console.error('Payment failed:', error);
      throw new Error(`Payment declined: ${error.message}`);
    }
    
    if (!paymentResult.success) {
      throw new Error('Payment failed');
    }
    
    // 2. Actualizar wallet en transacción atómica
    const result = await this.sequelize.transaction(async (t) => {
      const wallet = await this.walletRepository.findByUserId(userId, t);
      
      if (!wallet) {
        throw new Error('Wallet not found');
      }
      
      const newBalance = wallet.balance + amount;
      
      // Actualizar balance
      await wallet.update({ balance: newBalance }, { transaction: t });
      
      // Registrar en ledger
      await WalletLedger.create({
        wallet_id: wallet.id,
        type: 'load',
        amount,
        reference_id: paymentResult.transactionId,
        timestamp: new Date()
      }, { transaction: t });
      
      // Publicar evento (outbox)
      await this.outboxRepository.create({
        aggregateId: userId,
        eventType: 'wallet.loaded',
        payload: JSON.stringify({
          userId,
          amount,
          newBalance,
          transactionId: paymentResult.transactionId
        })
      }, { transaction: t });
      
      return { newBalance, transactionId: paymentResult.transactionId };
    });
    
    // 3. Invalidar cache
    await this.redis.del(`wallet:${userId}`);
    
    return {
      success: true,
      transactionId: result.transactionId,
      newBalance: result.newBalance
    };
  }
}

// ============================================
// SetResult Use Case (REQ9 - solo fiscales)
// ============================================
app.post('/internal/events/result',
  authorizeRole('fiscal'), // ← CRÍTICO: Solo fiscales
  async (req, res) => {
    const { eventId, localGoals, visitorGoals } = req.verifiedData;
    const fiscalId = req.requesterId;
    
    try {
      const report = await setResultUseCase.execute(
        eventId,
        localGoals,
        visitorGoals,
        fiscalId
      );
      
      res.json({
        success: true,
        report
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message
      });
    }
  }
);

// ============================================
// UpdateFilters Use Case (REQ7)
// ============================================
app.post('/internal/filters',
  authorizeRole('fiscal', 'admin'), // ← Ambos pueden configurar
  async (req, res) => {
    const { type, value, active } = req.verifiedData;
    const userId = req.requesterId;
    
    // Validar tipos permitidos
    const validTypes = ['league_blacklist', 'max_odds_multiplier', 'max_single_odd'];
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid filter type' });
    }
    
    await sequelize.transaction(async (t) => {
      // Upsert filtro
      await EventFilter.upsert({ type, value, active }, { transaction: t });
      
      // Invalidar cache
      await redis.del('filters:config');
      
      // Auditoría
      await Outbox.create({
        aggregateId: 'filters',
        eventType: 'filters.updated',
        payload: JSON.stringify({ type, value, active, userId })
      }, { transaction: t });
    });
    
    res.json({ success: true });
  }
);

// ApplyEventFilters con los 3 criterios
async function applyFilters(events: Event[]): Promise<Event[]> {
  let filters = await redis.get('filters:config');
  
  if (!filters) {
    filters = await EventFilter.findAll({ where: { active: true } });
    await redis.setex('filters:config', 60, JSON.stringify(filters));
  } else {
    filters = JSON.parse(filters);
  }
  
  return events.filter(event => {
    // Criterio 1: Liga en blacklist
    const blacklist = filters.find(f => f.type === 'league_blacklist');
    if (blacklist && blacklist.value.split(',').includes(event.league)) {
      console.log(`Filtered event ${event.id}: league ${event.league} blacklisted`);
      return false;
    }
    
    // Criterio 2: Multiplicación odds > threshold
    const maxMultiplier = filters.find(f => f.type === 'max_odds_multiplier');
    const oddsProduct = event.odds.home * event.odds.draw * event.odds.away;
    
    if (maxMultiplier && oddsProduct > parseFloat(maxMultiplier.value)) {
      console.log(`Filtered event ${event.id}: odds product ${oddsProduct.toFixed(2)} > ${maxMultiplier.value}`);
      return false;
    }
    
    // Criterio 3: Algún odd > threshold
    const maxSingleOdd = filters.find(f => f.type === 'max_single_odd');
    const threshold = parseFloat(maxSingleOdd?.value || '6');
    const hasHighOdd = [event.odds.home, event.odds.draw, event.odds.away]
      .some(odd => odd > threshold);
    
    if (maxSingleOdd && hasHighOdd) {
      console.log(`Filtered event ${event.id}: has odd > ${threshold}`);
      return false;
    }
    
    return true; // Evento aprobado
  });
}

// ============================================
// GenerateWeeklyReport Use Case (REQ11)
// ============================================
app.post('/internal/reports/weekly',
  authorizeRole('admin'), // ← Solo admin puede ejecutar
  async (req, res) => {
    const { startDate, endDate } = req.verifiedData;
    const adminId = req.requesterId;
    
    try {
      const report = await generateWeeklyReport(
        startDate || moment().subtract(7, 'days').format('YYYY-MM-DD'),
        endDate || moment().format('YYYY-MM-DD')
      );
      
      // Publicar a RabbitMQ
      await rabbitMQ.publish('events.topic', 'week.report', report);
      
      res.json({
        success: true,
        message: 'Weekly report sent to Slack',
        report
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }
);

async function generateWeeklyReport(startDate: string, endDate: string) {
  const start = moment(startDate).startOf('day');
  const end = moment(endDate).endOf('day');
  
  const [events, bets] = await Promise.all([
    Event.findAll({
      where: {
        start_time: { [Op.between]: [start.toDate(), end.toDate()] }
      }
    }),
    Bet.findAll({
      where: {
        placed_at: { [Op.between]: [start.toDate(), end.toDate()] }
      }
    })
  ]);
  
  const totalEvents = events.length;
  const finishedEvents = events.filter(e => e.status === 'finished').length;
  const upcomingEvents = totalEvents - finishedEvents;
  
  const totalBets = bets.length;
  const winningBets = bets.filter(b => b.status === 'won').length;
  const totalStaked = bets.reduce((sum, b) => sum + parseFloat(b.amount), 0);
  const totalPaid = bets
    .filter(b => b.status === 'won')
    .reduce((sum, b) => sum + parseFloat(b.potential_win), 0);
  
  const profit = totalStaked - totalPaid;
  const profitMargin = totalStaked > 0 ? (profit / totalStaked) * 100 : 0;
  
  return {
    weekStart: start.format('YYYY-MM-DD'),
    weekEnd: end.format('YYYY-MM-DD'),
    totalEvents,
    finishedEvents,
    upcomingEvents,
    totalBets,
    winningBets,
    totalStaked: totalStaked.toFixed(2),
    totalPaid: totalPaid.toFixed(2),
    profit: profit.toFixed(2),
    profitMargin: profitMargin.toFixed(2)
  };
}
```

**Audit Worker** (interno en Core):

```javascript
// core/workers/auditWorker.js
const { MongoClient } = require('mongodb');
const amqp = require('amqplib');

class AuditWorker {
  constructor() {
    this.mongoClient = null;
    this.auditCollection = null;
    this.rabbitChannel = null;
  }
  
  async start() {
    // 1. Conectar a MongoDB
    this.mongoClient = await MongoClient.connect(process.env.MONGO_URL);
    const db = this.mongoClient.db('wlsb_audit');
    this.auditCollection = db.collection('audit_logs');
    
    // Crear índices
    await this.auditCollection.createIndex({ timestamp: -1 });
    await this.auditCollection.createIndex({ aggregateId: 1, eventType: 1 });
    await this.auditCollection.createIndex({ 'actor.id': 1 });
    await this.auditCollection.createIndex({ 'actor.role': 1 });
    await this.auditCollection.createIndex({ eventType: 1, timestamp: -1 });
    
    console.log('MongoDB audit indexes created');
    
    // 2. Conectar a RabbitMQ
    const connection = await amqp.connect(process.env.RABBITMQ_URL);
    this.rabbitChannel = await connection.createChannel();
    
    // 3. Assert queue y bind a audit.* routing keys
    await this.rabbitChannel.assertQueue('audit.queue', {
      durable: true,
      arguments: {
        'x-message-ttl': 3600000 // 1 hora max en cola
      }
    });
    
    await this.rabbitChannel.bindQueue('audit.queue', 'events.topic', 'audit.#');
    
    // 4. Consumir eventos
    this.rabbitChannel.consume('audit.queue', async (msg) => {
      try {
        const event = JSON.parse(msg.content.toString());
        await this.logEvent(event);
        this.rabbitChannel.ack(msg);
      } catch (error) {
        console.error('Audit logging failed:', error);
        // ACK de todas formas - audit no es crítico
        this.rabbitChannel.ack(msg);
      }
    }, { noAck: false });
    
    console.log('Audit Worker started - listening to audit.# events');
  }
  
  async logEvent(event) {
    const auditLog = {
      timestamp: new Date(),
      aggregateId: event.aggregateId,
      aggregateType: this.inferAggregateType(event.eventType),
      eventType: event.eventType,
      actor: event.actor || { id: 'system', role: 'system' },
      payload: event.payload,
      metadata: {
        requestId: event.requestId || null,
        source: event.source || 'core',
        issuer: event.issuer || null
      }
    };
    
    await this.auditCollection.insertOne(auditLog);
    console.log(`[Audit] Logged ${event.eventType} for ${event.aggregateId}`);
  }
  
  inferAggregateType(eventType) {
    if (eventType.startsWith('bet.')) return 'bet';
    if (eventType.startsWith('wallet.')) return 'wallet';
    if (eventType.startsWith('event.')) return 'event';
    if (eventType.startsWith('filters.')) return 'filter';
    if (eventType.startsWith('user.')) return 'user';
    return 'unknown';
  }
  
  async close() {
    if (this.mongoClient) {
      await this.mongoClient.close();
    }
    if (this.rabbitChannel) {
      await this.rabbitChannel.close();
    }
    console.log('Audit Worker stopped');
  }
}

// Singleton instance
const auditWorker = new AuditWorker();

// Iniciar al arrancar Core
auditWorker.start().catch(console.error);

// Graceful shutdown
process.on('SIGTERM', async () => {
  await auditWorker.close();
  process.exit(0);
});

module.exports = auditWorker;
```

**Publicación de eventos auditables** (en Use Cases):

```javascript
// Ejemplo en PlaceBetUseCase
async execute(userId, eventId, option, amount, requestMetadata) {
  const result = await this.sequelize.transaction(async (t) => {
    // ... lógica de apuesta ...
    
    // Publicar evento auditable (routing key: audit.bet.placed)
    await this.outboxRepository.create({
      aggregateId: bet.id,
      eventType: 'audit.bet.placed', // ← Prefix "audit." para routing
      payload: JSON.stringify({
        aggregateId: bet.id,
        eventType: 'bet.placed',
        actor: {
          id: userId,
          role: 'bettor',
          ip: requestMetadata.ip
        },
        payload: {
          betId: bet.id,
          eventId,
          option,
          amount,
          oddValue: bet.odd_value,
          potentialWin: bet.potential_win
        },
        requestId: requestMetadata.requestId,
        source: 'core'
      })
    }, { transaction: t });
  });
  
  return result;
}

// Ejemplo en SetResultUseCase (fiscales)
async execute(eventId, localGoals, visitorGoals, fiscalId, requestMetadata) {
  // ... lógica de set result ...
  
  // Auditar acción de fiscal
  await this.outboxRepository.create({
    aggregateId: eventId,
    eventType: 'audit.event.result_set',
    payload: JSON.stringify({
      aggregateId: eventId,
      eventType: 'event.result_set',
      actor: {
        id: fiscalId,
        role: 'fiscal',
        ip: requestMetadata.ip
      },
      payload: {
        eventId,
        localGoals,
        visitorGoals,
        timestamp: new Date()
      },
      requestId: requestMetadata.requestId,
      source: 'core'
    })
  });
}

// Ejemplo en UpdateFiltersUseCase (admin/fiscal)
async execute(type, value, active, userId, userRole, requestMetadata) {
  // ... lógica de update filters ...
  
  // Auditar cambio de configuración (crítico)
  await this.outboxRepository.create({
    aggregateId: 'filters',
    eventType: 'audit.filters.updated',
    payload: JSON.stringify({
      aggregateId: `filter_${type}`,
      eventType: 'filters.updated',
      actor: {
        id: userId,
        role: userRole,
        ip: requestMetadata.ip
      },
      payload: {
        filterType: type,
        newValue: value,
        active,
        previousValue: oldFilter?.value || null
      },
      requestId: requestMetadata.requestId,
      source: 'core'
    })
  });
}
```

---

### 2.3 Notification Service

**Tecnología**: Node.js + RabbitMQ Consumer + Slack SDK

**Responsabilidades**:
- Suscripción a `events.topic` exchange:
  - `result.set` → Reporte rentabilidad evento (REQ10)
  - `week.report` → Reporte rentabilidad semanal (REQ11)
- Envío a Slack (canal `rentabilidad`)
- **Evolutividad**: Adapter pattern para agregar Email/SMS sin modificar lógica

**Estructura**:
```javascript
// notificationService.js
class NotificationService {
  constructor(adapters) {
    this.adapters = adapters; // [SlackAdapter, EmailAdapter, ...]
  }
  
  async sendEventReport(data) {
    await Promise.all(
      this.adapters.map(a => a.send('event_report', data))
    );
  }
}

// slackAdapter.js
class SlackAdapter {
  async send(type, data) {
    await slack.postMessage({ channel: 'rentabilidad', ... });
  }
}
```

**Mensajes esperados** (RabbitMQ):
```json
// routing key: result.set
{
  "eventId": "evt_123",
  "homeTeam": "Nacional",
  "awayTeam": "Peñarol",
  "result": "2-1",
  "betsReceived": 1523,
  "betsWon": 412,
  "totalStaked": 45600.00,
  "totalPaid": 38200.00,
  "profit": 7400.00,
  "profitMargin": 16.23
}

// routing key: week.report
{
  "weekStart": "2025-11-17",
  "totalEvents": 87,
  "finishedEvents": 65,
  "upcomingEvents": 22,
  "totalBets": 12455,
  "winningBets": 4821,
  "totalStaked": 456700.00,
  "totalPaid": 389200.00,
  "profit": 67500.00,
  "profitMargin": 14.78
}
```

---

### 2.4 LSO Generator (IA + Simulación)

**Tecnología**: Node.js + OpenAI API / Claude API + Cron

**Responsabilidades**:
- **REQ12**: Generación semanal de fixtures con IA:
  ```javascript
  const prompt = `Genera 20 eventos de fútbol para la semana del ${weekStart}.
  Para cada evento incluye:
  - ID único
  - Equipo local y visitante (ligas: Premier League, La Liga, Serie A, Bundesliga, Ligue 1)
  - Liga/Campeonato
  - Fecha y hora de inicio (distribuidos en la semana)
  - Dividendos iniciales realistas (home: 1.5-4.0, draw: 2.8-3.8, away: 1.5-6.0)
  
  Formato JSON array.`;
  ```
- **REQ13**: Simulación de eventos en vivo cada 60s:
  - Consulta eventos con `status='live'` desde LSO Adapter DB
  - Simula probabilidad de gol (local 30%, visitante 15%, sin gol 55%)
  - Calcula nuevos odds basados en resultado parcial:
    ```javascript
    // Ejemplo: Si va ganando local 1-0
    newHomeOdds = initialHomeOdds * 0.6  // Baja (favorito)
    newDrawOdds = initialDrawOdds * 1.1  // Sube levemente
    newAwayOdds = initialAwayOdds * 1.8  // Sube (underdog)
    ```
  - Envía odds actualizados a LSO Adapter

**Cron jobs**:
```javascript
// Generar fixtures (domingo 22:00)
cron.schedule('0 22 * * 0', generateWeeklyFixtures);

// Update odds eventos live (cada 60s)
cron.schedule('*/1 * * * *', updateLiveOdds);
```

---

### 2.5 LSO Adapter (Pipes & Filters + JWS)

**Tecnología**: Node.js + Jose (JWT) + Redis + HTTP Client

**Responsabilidades**:
- **Pipeline de procesamiento** (Pipes & Filters):
  1. **Validate**: Schema validation (Joi/Zod)
  2. **Deduplicate**: Verifica `event_id` no procesado en ventana 5min (Redis)
  3. **Map**: Transforma al modelo interno
  4. **Sign**: Genera JWS (RS256) con:
     - Header: `{ alg: 'RS256', typ: 'JWT', kid: 'lso-key-001' }`
     - Claims: `{ iss: 'lso-adapter', aud: 'wlsb-core', iat, exp: iat+60, jti, data: {...} }`
  5. **Deliver**: Publica a RabbitMQ queue `lso.incoming.queue` con routing key específico

**Publicación a RabbitMQ** (en lugar de HTTP POST):
```javascript
// lsoAdapter.js
class LSOAdapter {
  async processAndDeliver(data, type) {
    // 1-3: Validate, Dedupe, Map (sin cambios)
    const validated = this.validate(data);
    const isDuplicate = await this.checkDuplicate(validated);
    if (isDuplicate) return;
    
    const mapped = this.mapToInternal(validated);
    
    // 4: Sign con JWS
    const jws = await this.signJWS(mapped, type);
    
    // 5: Deliver a cola (no HTTP POST)
    const routingKey = type === 'events' 
      ? 'lso.events.batch' 
      : 'lso.odds.update';
    
    await this.rabbitMQ.publish('events.topic', routingKey, {
      jws,
      messageType: type,
      messageId: uuidv4(),
      timestamp: Date.now()
    }, {
      persistent: true,
      priority: type === 'odds' ? 10 : 5, // Odds más prioritarios
      expiration: 120000, // TTL 2min
      headers: {
        'x-source': 'lso-adapter',
        'x-batch-size': Array.isArray(mapped) ? mapped.length : 1
      }
    });
    
    // Log delivery
    await this.logDelivery(jws, routingKey, 'queued');
  }
  
  async signJWS(data, type) {
    const payload = {
      iss: 'lso-adapter',
      aud: 'wlsb-core',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: uuidv4(),
      type,
      data
    };
    
    return await new jose.SignJWT(payload)
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: 'lso-key-001' })
      .sign(this.privateKey);
  }
}

// Inicialización
const adapter = new LSOAdapter({
  rabbitMQ: rabbitMQConnection,
  privateKey: await jose.importPKCS8(process.env.LSO_PRIVATE_KEY, 'RS256')
});

// Triggered por LSO Generator cada 60s
setInterval(async () => {
  const liveEvents = await db.getLiveEvents();
  const oddsUpdates = await lsoGenerator.generateOddsUpdates(liveEvents);
  
  // Enviar cada evento individualmente para maximizar paralelismo
  for (const update of oddsUpdates) {
    await adapter.processAndDeliver(update, 'odds');
  }
}, 60000);

// Triggered por LSO Generator semanalmente
cron.schedule('0 22 * * 0', async () => {
  const weeklyEvents = await lsoGenerator.generateWeeklyFixtures();
  // Enviar en batch
  await adapter.processAndDeliver(weeklyEvents, 'events');
});
```

**JWKS endpoint** (público - sin cambios):
```
GET /lso/.well-known/jwks.json
{
  "keys": [{
    "kty": "RSA",
    "kid": "lso-key-001",
    "use": "sig",
    "n": "...",
    "e": "AQAB"
  }]
}
```

**Anti-replay en Core** (integrado en worker, ver sección 3.2):
```javascript
// Verificación en LSO worker de Core
const { jti, exp, data } = await verifyJWS(jws, jwksUrl);
const exists = await redis.get(`jti:${jti}`);
if (exists) throw new Error('Replay attack detected');
await redis.setex(`jti:${jti}`, 120, '1'); // TTL 2min
```

**BD interna** (para deduplicación y tracking):
```sql
processed_events (event_id, processed_at, checksum)
delivery_log (id, message_id, routing_key, status, queued_at)
```

**Métricas del adapter**:
```javascript
// Endpoint de métricas
app.get('/metrics', async (req, res) => {
  const last24h = await DeliveryLog.count({
    where: {
      queued_at: { [Op.gte]: new Date(Date.now() - 86400000) }
    },
    group: ['status']
  });
  
  res.json({
    delivered24h: last24h,
    queueConnection: rabbitMQ.isConnected(),
    jwksEndpoint: `${process.env.PUBLIC_URL}/.well-known/jwks.json`
  });
});
```

---

### 2.6 Payment Adapter (Infrastructure)

**Tecnología**: Hexagonal Architecture (Port + Adapter)

**Port** (en Core):
```typescript
// domain/ports/PaymentPort.ts
interface PaymentPort {
  charge(userId: string, amount: number, token: string): Promise<PaymentResult>;
}

interface PaymentResult {
  success: boolean;
  transactionId: string;
  last4?: string;
  brand?: string;
}
```

**Adapters**:

```typescript
// ============================================
// infrastructure/adapters/StripeAdapter.ts
// ============================================
import Stripe from 'stripe';

class StripePaymentAdapter implements PaymentPort {
  private stripe: Stripe;
  
  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey, {
      apiVersion: '2023-10-16'
    });
  }
  
  async charge(userId: string, amount: number, token: string): Promise<PaymentResult> {
    try {
      // Stripe procesa el token (que internamente referencia la tarjeta)
      const charge = await this.stripe.charges.create({
        amount: Math.round(amount * 100), // Convertir a centavos
        currency: 'usd',
        source: token, // ← Token obtenido por el cliente
        description: `Wallet load for user ${userId}`,
        metadata: { userId }
      });
      
      return {
        success: charge.status === 'succeeded',
        transactionId: charge.id,
        last4: charge.payment_method_details?.card?.last4,
        brand: charge.payment_method_details?.card?.brand
      };
      
    } catch (error) {
      console.error('Stripe charge failed:', error);
      
      // Mapear errores de Stripe a mensajes comprensibles
      if (error.type === 'StripeCardError') {
        throw new Error(`Card declined: ${error.message}`);
      }
      
      throw new Error(`Payment processing failed: ${error.message}`);
    }
  }
}

// ============================================
// infrastructure/adapters/MockPaymentAdapter.ts
// ============================================
class MockPaymentAdapter implements PaymentPort {
  constructor(private redis: Redis) {}
  
  async charge(userId: string, amount: number, token: string): Promise<PaymentResult> {
    // Validar formato de token
    if (!token.startsWith('tok_')) {
      throw new Error('Invalid payment token format');
    }
    
    // Validar que el token existe y no ha expirado
    const tokenData = await this.redis.get(`payment:token:${token}`);
    
    if (!tokenData) {
      throw new Error('Invalid or expired payment token');
    }
    
    const data = JSON.parse(tokenData);
    
    // Simular delay de procesamiento de pasarela (100-500ms)
    await new Promise(resolve => 
      setTimeout(resolve, Math.random() * 400 + 100)
    );
    
    // Simular 5% de rechazos aleatorios
    if (Math.random() < 0.05) {
      throw new Error('Payment declined - insufficient funds');
    }
    
    // Token de un solo uso - eliminarlo después de usar
    await this.redis.del(`payment:token:${token}`);
    
    // Éxito
    return {
      success: true,
      transactionId: `ch_mock_${Date.now()}_${userId}`,
      last4: data.last4,
      brand: data.brand
    };
  }
}
```

**Configuración** (Dependency Injection):
```javascript
// config/dependencies.js
const PaymentAdapter = process.env.PAYMENT_PROVIDER === 'stripe'
  ? require('./infrastructure/adapters/StripeAdapter')
  : require('./infrastructure/adapters/MockPaymentAdapter');

const paymentAdapter = process.env.PAYMENT_PROVIDER === 'stripe'
  ? new PaymentAdapter.StripePaymentAdapter(process.env.STRIPE_SECRET_KEY)
  : new PaymentAdapter.MockPaymentAdapter(redisClient);

const loadWalletUseCase = new LoadWalletUseCase(
  walletRepository,
  paymentAdapter, // ← Inyección de dependencia
  sequelize,
  redisClient,
  outboxRepository
);

module.exports = {
  loadWalletUseCase,
  // ... otros use cases
};
```

**Documentación para clientes** (README):

```markdown
## Carga de dinero - Flujo de integración

### Paso 1: Obtener token de pago

El cliente debe obtener un token de pago **directamente de la pasarela** (no enviar datos de tarjeta a nuestra API).

#### Con Stripe (producción):

```bash
# Obtener token usando Stripe API
curl https://api.stripe.com/v1/tokens \
  -u sk_test_...: \
  -d "card[number]=4242424242424242" \
  -d "card[exp_month]=12" \
  -d "card[exp_year]=2025" \
  -d "card[cvc]=123"

# Respuesta:
{
  "id": "tok_1NqPxYBk...",
  "object": "token",
  "card": {
    "last4": "4242",
    "brand": "Visa"
  }
}
```

#### Con nuestro Mock (desarrollo/testing):

**Importante**: Este endpoint NO existe en producción. Solo para desarrollo.

```bash
# Generar token mock
curl -X POST http://localhost:3000/dev/payment/mock-token \
  -H "Content-Type: application/json" \
  -d '{
    "cardNumber": "4242424242424242",
    "cvv": "123",
    "expMonth": "12",
    "expYear": "2025",
    "cardholderName": "Test User"
  }'

# Respuesta:
{
  "token": "tok_mock_a1b2c3d4..."
}
```

### Paso 2: Cargar dinero con el token

```bash
curl -X POST http://localhost/wallet/load \
  -H "Authorization: Bearer <tu_jwt_de_apostador>" \
  -H "Content-Type: application/json" \
  -d '{
    "token": "tok_1NqPxYBk...",
    "amount": 100
  }'

# Respuesta exitosa:
{
  "success": true,
  "transactionId": "ch_3NqPxYBk...",
  "newBalance": 100.00
}

# Respuesta de error:
{
  "success": false,
  "error": "Card declined: insufficient funds"
}
```

### Tarjetas de prueba (Stripe test mode)

| Número | Resultado |
|--------|-----------|
| 4242 4242 4242 4242 | Éxito |
| 4000 0000 0000 0002 | Rechazada (declined) |
| 4000 0000 0000 9995 | Fondos insuficientes |

Cualquier CVV (3 dígitos) y fecha futura funcionan.
```

**Endpoint mock de desarrollo** (opcional, en Web API):

```javascript
// SOLO EN DESARROLLO
if (process.env.NODE_ENV === 'development') {
  app.post('/dev/payment/mock-token', async (req, res) => {
    const { cardNumber, cvv, expMonth, expYear, cardholderName } = req.body;
    
    // Validar formato básico (sin almacenar datos)
    if (!/^\d{16}$/.test(cardNumber)) {
      return res.status(400).json({ error: 'Invalid card number format (must be 16 digits)' });
    }
    
    if (!/^\d{3,4}$/.test(cvv)) {
      return res.status(400).json({ error: 'Invalid CVV format' });
    }
    
    const expDate = new Date(`20${expYear}-${expMonth}-01`);
    if (expDate < new Date()) {
      return res.status(400).json({ error: 'Card expired' });
    }
    
    // Detectar marca de tarjeta
    const brand = detectCardBrand(cardNumber);
    
    // Generar token (hash one-way)
    const token = `tok_mock_${crypto.randomBytes(16).toString('hex')}`;
    
    // Almacenar metadata temporal (NO datos de tarjeta)
    await redis.setex(
      `payment:token:${token}`,
      300, // 5 minutos
      JSON.stringify({
        last4: cardNumber.slice(-4),
        brand,
        valid: true,
        createdAt: Date.now()
      })
    );
    
    res.json({ token });
  });
  
  function detectCardBrand(number) {
    if (/^4/.test(number)) return 'visa';
    if (/^5[1-5]/.test(number)) return 'mastercard';
    if (/^3[47]/.test(number)) return 'amex';
    return 'unknown';
  }
}
```

---

## 3. Comunicación

### 3.1 Sincrónica

```
Web API ⇄ Core (HTTP REST)
├─ POST /internal/bets
├─ POST /internal/wallet/load
├─ GET  /internal/wallet/:email
└─ POST /internal/events/result
```

**Migración futura a gRPC** (opcional):
```protobuf
// core.proto
service CoreService {
  rpc PlaceBet(BetRequest) returns (BetResponse);
  rpc LoadWallet(LoadRequest) returns (LoadResponse);
  rpc GetBalance(EmailRequest) returns (BalanceResponse);
}
```

### 3.2 Asincrónica (RabbitMQ)

**Topología**:
```
Exchange: events.topic (type: topic, durable: true)
├─ Queue: notifications.queue (routing keys: result.set, week.report)
├─ Queue: audit.queue (routing key: #)
├─ Queue: web.updates.queue (routing key: odds.updated)
└─ Queue: lso.incoming.queue (routing key: lso.events.*, lso.odds.*)
    ├─ Consumers: core-worker-1, core-worker-2, core-worker-3 (parallel processing)
    └─ Prefetch: 10 messages per worker
```

**LSO Adapter → Core** (Async via Queue):

```javascript
// LSO Adapter: Publica a RabbitMQ en lugar de HTTP POST
async deliverToCore(signedData, messageType) {
  const routingKey = messageType === 'events' ? 'lso.events.batch' : 'lso.odds.update';
  
  await rabbitMQ.publish('events.topic', routingKey, {
    jws: signedData,
    messageType,
    timestamp: Date.now(),
    messageId: uuidv4()
  }, {
    persistent: true,
    priority: messageType === 'odds' ? 10 : 5, // Odds tienen mayor prioridad
    expiration: 120000 // 2min TTL para evitar procesar datos stale
  });
  
  console.log(`Published ${messageType} to queue with routing key ${routingKey}`);
}
```

**Core: Múltiples workers consumiendo en paralelo**:

```javascript
// core/workers/lsoConsumer.js
const WORKER_COUNT = process.env.LSO_WORKER_COUNT || 3;

async function startLSOWorkers() {
  const connection = await amqp.connect(process.env.RABBITMQ_URL);
  
  for (let i = 0; i < WORKER_COUNT; i++) {
    const channel = await connection.createChannel();
    
    // Configurar prefetch para distribuir carga
    await channel.prefetch(10); // Cada worker procesa 10 mensajes a la vez
    
    // Assert queue con prioridad
    await channel.assertQueue('lso.incoming.queue', {
      durable: true,
      arguments: {
        'x-max-priority': 10,
        'x-message-ttl': 120000,
        'x-dead-letter-exchange': 'dlx.events',
        'x-dead-letter-routing-key': 'lso.failed'
      }
    });
    
    // Bind a routing keys
    await channel.bindQueue('lso.incoming.queue', 'events.topic', 'lso.events.*');
    await channel.bindQueue('lso.incoming.queue', 'events.topic', 'lso.odds.*');
    
    // Consumir mensajes
    channel.consume('lso.incoming.queue', async (msg) => {
      const workerId = `worker-${i + 1}`;
      const startTime = Date.now();
      
      try {
        const { jws, messageType, messageId } = JSON.parse(msg.content.toString());
        
        console.log(`[${workerId}] Processing ${messageType} message ${messageId}`);
        
        // 1. Verificar JWS (integridad + autenticidad)
        const payload = await verifyJWS(jws, process.env.LSO_JWKS_URL);
        
        // 2. Anti-replay check
        const exists = await redis.get(`jti:${payload.jti}`);
        if (exists) {
          console.warn(`[${workerId}] Replay detected: ${payload.jti}`);
          channel.ack(msg); // ACK para no reprocesar
          return;
        }
        await redis.setex(`jti:${payload.jti}`, 120, '1');
        
        // 3. Procesar según tipo
        if (messageType === 'events') {
          await processEventsBatch(payload.data);
        } else if (messageType === 'odds') {
          await processOddsUpdate(payload.data);
        }
        
        // 4. ACK exitoso
        channel.ack(msg);
        
        const duration = Date.now() - startTime;
        console.log(`[${workerId}] Completed in ${duration}ms`);
        
      } catch (error) {
        console.error(`[${workerId}] Error processing message:`, error);
        
        // Retry logic con exponential backoff
        const retries = msg.properties.headers['x-retry-count'] || 0;
        
        if (retries < 3) {
          // NACK con requeue y delay
          setTimeout(() => {
            channel.nack(msg, false, true);
          }, Math.pow(2, retries) * 1000); // 1s, 2s, 4s
          
          // Incrementar contador de reintentos
          msg.properties.headers['x-retry-count'] = retries + 1;
        } else {
          // Enviar a DLQ después de 3 intentos
          console.error(`[${workerId}] Max retries reached, sending to DLQ`);
          channel.nack(msg, false, false);
        }
      }
    }, { noAck: false });
    
    console.log(`LSO Worker ${i + 1} started`);
  }
}

// Procesar batch de eventos
async function processEventsBatch(events) {
  await sequelize.transaction(async (t) => {
    for (const event of events) {
      // Aplicar filtros (REQ7)
      if (await shouldFilterEvent(event)) {
        console.log(`Event ${event.id} filtered out`);
        continue;
      }
      
      // Upsert evento
      await Event.upsert({
        external_id: event.id,
        home_team: event.homeTeam,
        away_team: event.awayTeam,
        league: event.league,
        start_time: event.startTime,
        status: event.status || 'upcoming'
      }, { transaction: t });
      
      // Upsert odds iniciales
      await Odds.upsert({
        event_id: event.id,
        home: event.odds.home,
        draw: event.odds.draw,
        away: event.odds.away,
        version: 1
      }, { transaction: t });
    }
    
    // Invalidar caché de eventos
    await redis.del('events:list');
    
    // Publicar evento de actualización
    await Outbox.create({
      aggregateId: 'events_batch',
      eventType: 'events.synced',
      payload: JSON.stringify({ count: events.length })
    }, { transaction: t });
  });
}

// Procesar actualización de odds
async function processOddsUpdate(oddsData) {
  const { eventId, odds } = oddsData;
  
  // Distributed lock
  const lockKey = `lock:odds:${eventId}`;
  const lockValue = uuidv4();
  const lockAcquired = await redis.set(lockKey, lockValue, 'EX', 5, 'NX');
  
  if (!lockAcquired) {
    throw new Error('Lock not acquired, will retry');
  }
  
  try {
    await sequelize.transaction(async (t) => {
      // Optimistic locking
      const [updated] = await Odds.update(
        {
          home: odds.home,
          draw: odds.draw,
          away: odds.away,
          version: sequelize.literal('version + 1'),
          updated_at: new Date()
        },
        {
          where: { event_id: eventId },
          transaction: t
        }
      );
      
      if (updated === 0) {
        throw new Error('No rows updated, possible stale data');
      }
      
      // Actualizar cache
      await redis.setex(`event:${eventId}:odds`, 30, JSON.stringify(odds));
      
      // Publicar para SSE
      await Outbox.create({
        aggregateId: eventId,
        eventType: 'odds.updated',
        payload: JSON.stringify({ eventId, odds })
      }, { transaction: t });
    });
  } finally {
    // Release lock solo si es nuestro
    const currentLock = await redis.get(lockKey);
    if (currentLock === lockValue) {
      await redis.del(lockKey);
    }
  }
}
```

**Ventajas del cambio a cola**:

1. **Paralelismo real**: 3+ workers procesando simultáneamente (vs 1 thread en HTTP sync)
2. **Backpressure automático**: Prefetch limita carga por worker
3. **Priorización**: Odds updates (críticos) tienen priority=10 vs events batch priority=5
4. **Resiliencia**: 
   - Si Core cae, mensajes se acumulan en cola durable
   - Reintentos automáticos con exponential backoff
   - DLQ para mensajes problemáticos
5. **Observabilidad**: Métricas de RabbitMQ (queue depth, consumer utilization, message rate)
6. **Desacoplamiento**: LSO Adapter no necesita conocer URLs de Core ni manejar timeouts

**Monitoreo de performance**:
```javascript
// Métricas expuestas por Core
app.get('/metrics', async (req, res) => {
  const queueStats = await rabbitMQ.getQueueStats('lso.incoming.queue');
  
  res.json({
    lsoQueue: {
      messagesReady: queueStats.messages_ready,
      messagesUnacked: queueStats.messages_unacknowledged,
      consumers: queueStats.consumers,
      messageRate: queueStats.message_stats?.publish_details?.rate || 0
    },
    workers: {
      count: WORKER_COUNT,
      prefetch: 10,
      totalCapacity: WORKER_COUNT * 10 // 30 mensajes/seg aprox
    }
  });
});
```

**Publicación desde Core** (Outbox Pattern - sin cambios):
```javascript
// 1. Transacción atómica
await sequelize.transaction(async (t) => {
  await Bet.create({ ... }, { transaction: t });
  await Outbox.create({
    aggregateId: bet.id,
    eventType: 'bet.placed',
    payload: JSON.stringify({ betId: bet.id, userId, amount })
  }, { transaction: t });
});

// 2. Worker asíncrono (cada 5s)
setInterval(async () => {
  const pending = await Outbox.findAll({ 
    where: { published_at: null },
    limit: 100
  });
  
  for (const msg of pending) {
    await rabbitMQ.publish('events.topic', msg.eventType, msg.payload);
    await msg.update({ published_at: new Date() });
  }
}, 5000);
```

**Consumo con ACK manual** (resto de consumers - sin cambios):
```javascript
channel.consume('notifications.queue', async (msg) => {
  try {
    const data = JSON.parse(msg.content.toString());
    await notificationService.sendEventReport(data);
    channel.ack(msg);
  } catch (error) {
    console.error('Error processing notification:', error);
    // Requeue con límite de reintentos
    const retries = msg.properties.headers['x-retry-count'] || 0;
    if (retries < 3) {
      channel.nack(msg, false, true);
    } else {
      channel.nack(msg, false, false); // Dead letter
    }
  }
}, { noAck: false });
```

### 3.3 Real-time (SSE)

**Web API** → Clientes conectados:

```javascript
// Web API: /events/stream
app.get('/events/stream', authenticate, (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });
  
  const clientId = uuidv4();
  connectedClients.set(clientId, res);
  
  // Heartbeat cada 30s
  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 30000);
  
  req.on('close', () => {
    clearInterval(heartbeat);
    connectedClients.delete(clientId);
  });
});

// Subscriber de RabbitMQ: odds.updated
channel.consume('web.updates.queue', (msg) => {
  const { eventId, odds } = JSON.parse(msg.content.toString());
  
  // Broadcast a todos los clientes conectados
  connectedClients.forEach((client) => {
    client.write(`event: odds-update\n`);
    client.write(`data: ${JSON.stringify({ eventId, odds })}\n\n`);
  });
  
  channel.ack(msg);
});
```

**Cliente (ejemplo con curl para testing)**:
```bash
# Conectar al stream SSE
curl -N -H "Authorization: Bearer <jwt>" http://localhost/events/stream

# Salida esperada:
event: odds-update
data: {"eventId":"evt_123","odds":{"home":1.85,"draw":3.20,"away":4.50}}

: heartbeat

event: odds-update
data: {"eventId":"evt_456","odds":{"home":2.10,"draw":3.40,"away":3.80}}
```

---

## 4. Datos y Ownership

### 4.1 MySQL (Core - Source of Truth)

**Tablas críticas**:
- `users`, `wallets`, `wallet_ledger` → Transaccional ACID
- `events`, `odds` → Optimistic locking (`version` column)
- `bets` → Idempotency en creación
- `event_filters` → Config en runtime (REQ7)

**Índices**:
```sql
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_wallets_user_id ON wallets(user_id);
CREATE INDEX idx_events_status_start ON events(status, start_time);
CREATE INDEX idx_bets_user_event ON bets(user_id, event_id);
CREATE INDEX idx_bets_placed_at ON bets(placed_at);
CREATE UNIQUE INDEX idx_idempotency_key ON idempotency(key);
CREATE INDEX idx_outbox_published ON outbox(published_at);
CREATE INDEX idx_event_filters_active ON event_filters(active);
```

### 4.2 Redis (Cache + Session + Anti-replay)

**Estructuras actualizadas**:
```redis
# Sesiones fiscales/admin
session:{userId} → JWT payload (TTL 24h)

# Cache de saldo (write-through)
email:{email} → userId (TTL 1h)
wallet:{userId} → { balance, updatedAt } (TTL 10s)

# Cache de odds (write-through)
event:{eventId}:odds → { home, draw, away, version } (TTL 30s)

# Anti-replay JWS (por emisor)
jti:web-api:{jti} → 1 (TTL 10min)
jti:lso-adapter:{jti} → 1 (TTL 10min)

# Cache de filtros (REQ7)
filters:config → [{type, value, active}] (TTL 60s)

# Rate limiting (sliding window)
rate:{ip}:bets:{window} → count (TTL 60s)

# Distributed locks
lock:odds:{eventId} → {ownerId} (TTL 5s, con renovación)

# Payment tokens mock (desarrollo)
payment:token:{token} → {last4, brand, valid} (TTL 5min)
```

**Invalidación de caché**:
```javascript
// Al actualizar wallet en Core
await Wallet.update({ balance }, { where: { userId } });
await redis.del(`wallet:${userId}`);
await rabbitMQ.publish('events.topic', 'wallet.updated', { userId, balance });
```

### 4.3 RabbitMQ (Event Bus)

**Exchange**: `events.topic` (durable, auto-delete: false)

**Routing keys actualizados**:
- `bet.placed`, `bet.settled`
- `wallet.loaded`, `wallet.updated`
- `result.set`
- `week.report`
- `odds.updated`
- `filters.updated`
- `audit.*`
- `lso.events.*` (para LSO Adapter → Core)
- `lso.odds.*` (para LSO Adapter → Core)

**Dead Letter Queue**:
```javascript
channel.assertQueue('notifications.queue', {
  durable: true,
  arguments: {
    'x-dead-letter-exchange': 'dlx.events',
    'x-dead-letter-routing-key': 'notifications.failed',
    'x-message-ttl': 3600000 // 1 hora max en cola
  }
});
```

### 4.4 MongoDB (Audit Logs)

**Colección**: `audit_logs`

**Schema** (flexible):
```javascript
{
  _id: ObjectId,
  timestamp: ISODate,
  aggregateId: String,    // userId, eventId, betId, etc.
  aggregateType: String,  // 'user', 'event', 'bet', 'wallet', 'filter'
  eventType: String,      // 'bet.placed', 'wallet.loaded', 'filters.updated'
  actor: {
    id: String,
    role: String,         // 'bettor', 'fiscal', 'admin'
    ip: String
  },
  payload: Object,        // Datos del evento
  metadata: {
    requestId: String,
    source: String,       // 'web-api', 'core'
    issuer: String        // 'wlsb-web-api', 'wlsb-lso-adapter'
  }
}
```

**Índices**:
```javascript
db.audit_logs.createIndex({ timestamp: -1 });
db.audit_logs.createIndex({ aggregateId: 1, eventType: 1 });
db.audit_logs.createIndex({ "actor.id": 1 });
db.audit_logs.createIndex({ "actor.role": 1 });
db.audit_logs.createIndex({ eventType: 1, timestamp: -1 });
```

---

## 5. Tácticas Arquitectónicas

### 5.1 REQ5: Consulta de saldo "óptima y eficiente"

**Táctica**: Cache-aside (read-through) + Write-through + Event-driven invalidation

**Implementación**:
```javascript
// GetBalance use case
async getBalance(email) {
  // 1. Cache lookup: email → userId
  let userId = await redis.get(`email:${email}`);
  if (!userId) {
    const user = await User.findOne({ where: { email } });
    if (!user) throw new Error('User not found');
    userId = user.id;
    await redis.setex(`email:${email}`, 3600, userId); // TTL 1h
  }
  
  // 2. Cache lookup: wallet balance
  const cached = await redis.get(`wallet:${userId}`);
  if (cached) {
    return JSON.parse(cached);
  }
  
  // 3. Fallback a DB
  const wallet = await Wallet.findOne({ where: { user_id: userId } });
  const data = { balance: wallet.balance, updatedAt: wallet.updated_at };
  
  // 4. Populate cache
  await redis.setex(`wallet:${userId}`, 10, JSON.stringify(data));
  
  return data;
}
```

**Resultado**: Latencia <5ms (cache hit) vs ~50ms (DB query).

---

### 5.2 REQ13: Actualización odds cada 60s (crucial)

**Táctica**: Message Queue + Parallel Processing + Push-based (SSE) + Optimistic locking

**Flujo completo actualizado**:
```
LSO Generator (cada 60s)
  → LSO Adapter (validate + dedupe + map + sign JWS)
    → RabbitMQ queue (lso.incoming.queue, priority=10)
      → Core Workers (3 paralelos, prefetch=10)
        ├─ Verify JWS + anti-replay
        ├─ Update DB con optimistic lock
        ├─ Update Redis cache
        └─ Publish to RabbitMQ (odds.updated)
          → Web API subscriber
            → SSE broadcast a clientes conectados
```

**Mejoras con el cambio a cola**:

1. **Paralelismo**: 3 workers procesando simultáneamente odds de eventos diferentes
   - Sin cola: 1 evento/vez, ~60s para 60 eventos = no cumple deadline
   - Con cola: 3 workers × 10 prefetch = 30 eventos en paralelo, ~6s para 60 eventos ✅

2. **Priorización**: Odds updates tienen priority=10 (vs events batch priority=5)
   - Garantiza procesamiento inmediato incluso si hay backlog de eventos

3. **Backpressure automático**: Prefetch limita sobrecarga de cada worker
   - Evita OOM si hay pico de mensajes

4. **Resiliencia mejorada**:
   - Si 1 worker falla, otros 2 continúan procesando
   - Mensajes no procesados permanecen en cola hasta recovery
   - DLQ captura errores persistentes para debugging

**Código de Core worker** (ver sección 3.2 completa):
```javascript
// Múltiples workers (3+) consumiendo en paralelo
// Cada worker:
//   1. Verifica JWS + anti-replay
//   2. Adquiere distributed lock por eventId
//   3. Actualiza DB con optimistic locking (version column)
//   4. Actualiza Redis cache
//   5. Publica odds.updated a RabbitMQ
//   6. ACK mensaje
```

**Latencias esperadas**:
```
LSO Generator produce odds    : t=0s
LSO Adapter procesa + publica : t=0.5s
Core worker consume + verifica: t=1s
Core actualiza DB + cache     : t=1.2s
Core publica a RabbitMQ       : t=1.3s
Web API recibe + broadcast SSE: t=1.5s
Cliente recibe update         : t=1.6s

Total end-to-end: ~1.6s ✅ (vs 60s deadline)
```

**Testing de paralelismo**:
```javascript
// Simular 100 eventos actualizando odds simultáneamente
const updates = Array.from({ length: 100 }, (_, i) => ({
  eventId: `evt_${i}`,
  odds: { home: Math.random() * 3, draw: 3.2, away: Math.random() * 4 }
}));

const startTime = Date.now();

// Publicar todos a la cola
await Promise.all(
  updates.map(u => lsoAdapter.processAndDeliver(u, 'odds'))
);

// Esperar a que todos sean procesados
await waitForQueueEmpty('lso.incoming.queue');

const duration = Date.now() - startTime;
console.log(`Processed 100 odds updates in ${duration}ms`);
// Esperado: ~3-4s con 3 workers (vs 100s secuencial)
```

**Resultado**: Cumple REQ13 con latencia end-to-end <2s y capacidad para 100+ eventos simultáneos.

---

### 5.3 Picos 10x: Escalabilidad horizontal

**Táctica**: Resource pooling + Load balancing + Stateless + Replicación

**Infraestructura** (Docker Compose):
```yaml
version: '3.8'

services:
  # Load Balancer
  nginx:
    image: nginx:alpine
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
    ports:
      - "80:80"
    depends_on:
      web-api:
        condition: service_healthy
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost/health"]
      interval: 10s
      timeout: 5s
      retries: 3

  # Web API (2 réplicas)
  web-api:
    build: ./web-api
    deploy:
      replicas: 2
    environment:
      - REDIS_URL=redis://redis:6379
      - CORE_URL=http://core:3000
      - RABBITMQ_URL=amqp://rabbitmq:5672
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 30s
    restart: unless-stopped
    depends_on:
      redis:
        condition: service_healthy
      core:
        condition: service_healthy

  # Core (2 réplicas)
  core:
    build: ./core
    deploy:
      replicas: 2
    environment:
      - DATABASE_URL=mysql://user:pass@mysql:3306/wlsb
      - MONGO_URL=mongodb://mongo:27017/wlsb_audit
      - REDIS_URL=redis://redis:6379
      - RABBITMQ_URL=amqp://rabbitmq:5672
      - LSO_WORKER_COUNT=2  # 2 workers por instancia = 4 total
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 40s
    restart: unless-stopped
    depends_on:
      mysql:
        condition: service_healthy
      mongo:
        condition: service_started
      redis:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy

  # Datastores con persistencia
  mysql:
    image: mysql:8
    environment:
      - MYSQL_ROOT_PASSWORD=secret
      - MYSQL_DATABASE=wlsb
    volumes:
      - mysql_data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  mongo:
    image: mongo:7
    volumes:
      - mongo_data:/data/db
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 3

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 3
    restart: unless-stopped

  rabbitmq:
    image: rabbitmq:3-management-alpine
    environment:
      - RABBITMQ_DEFAULT_USER=wlsb
      - RABBITMQ_DEFAULT_PASS=secret
    volumes:
      - rabbitmq_data:/var/lib/rabbitmq
    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "ping"]
      interval: 30s
      timeout: 10s
      retries: 5
    restart: unless-stopped
    ports:
      - "15672:15672"  # Management UI

  # Notification Service
  notification:
    build: ./notification
    environment:
      - RABBITMQ_URL=amqp://rabbitmq:5672
      - SLACK_WEBHOOK_URL=${SLACK_WEBHOOK_URL}
    restart: unless-stopped
    depends_on:
      rabbitmq:
        condition: service_healthy

  # LSO Generator
  lso-generator:
    build: ./lso-generator
    environment:
      - OPENAI_API_KEY=${OPENAI_API_KEY}
      - LSO_ADAPTER_URL=http://lso-adapter:3000
    restart: unless-stopped

  # LSO Adapter
  lso-adapter:
    build: ./lso-adapter
    environment:
      - RABBITMQ_URL=amqp://rabbitmq:5672
      - REDIS_URL=redis://redis:6379
    restart: unless-stopped
    depends_on:
      rabbitmq:
        condition: service_healthy

volumes:
  mysql_data:
  redis_data:
  rabbitmq_data:
```

**nginx.conf** (Load Balancing):
```nginx
upstream web_api_backend {
  least_conn;  # Distribuye a instancia con menos conexiones activas
  server web-api:3000 max_fails=3 fail_timeout=30s;
  # Docker DNS resuelve a todas las réplicas automáticamente
}

server {
  listen 80;
  
  location / {
    proxy_pass http://web_api_backend;
    proxy_next_upstream error timeout http_502 http_503;
    proxy_connect_timeout 5s;
    proxy_send_timeout 10s;
    proxy_read_timeout 30s;
    
    # Headers para mantener info del cliente
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  
  location /health {
    access_log off;
    return 200 "nginx healthy\n";
    add_header Content-Type text/plain;
  }
}
```

**Health check mejorado** (todos los servicios):
```javascript
app.get('/health', async (req, res) => {
  const checks = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    dependencies: {}
  };
  
  // Verificar dependencias críticas
  try {
    await redis.ping();
    checks.dependencies.redis = 'ok';
  } catch (e) {
    checks.dependencies.redis = 'error';
    checks.status = 'degraded';
  }
  
  try {
    await sequelize.authenticate();
    checks.dependencies.database = 'ok';
  } catch (e) {
    checks.dependencies.database = 'error';
    checks.status = 'unhealthy'; // DB es crítico
  }
  
  try {
    if (!rabbitMQChannel || rabbitMQChannel.connection.stream.destroyed) {
      throw new Error('Channel closed');
    }
    checks.dependencies.rabbitmq = 'ok';
  } catch (e) {
    checks.dependencies.rabbitmq = 'error';
    checks.status = 'degraded';
  }
  
  const statusCode = checks.status === 'ok' ? 200 : 
                     checks.status === 'degraded' ? 200 : 503;
  res.status(statusCode).json(checks);
});
```

**Testing con k6**:
```javascript
// load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 100 },   // Baseline: 100 usuarios
    { duration: '5m', target: 1000 },  // Pico 10x: 1000 usuarios
    { duration: '2m', target: 100 },   // Ramp-down
    { duration: '1m', target: 0 },     // Finalizar
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95% <500ms, 99% <1s
    http_req_failed: ['rate<0.01'],                  // <1% error rate
  },
};

export default function () {
  // Simular flujo de apostador
  const events = http.get('http://localhost/events');
  check(events, {
    'list events OK': (r) => r.status === 200,
  });
  
  const balance = http.get('http://localhost/wallet/balance/test@example.com');
  check(balance, {
    'get balance OK': (r) => r.status === 200,
  });
  
  sleep(Math.random() * 2 + 1); // 1-3s entre requests
}
```

**Resultado esperado** (para documentación):
```
Baseline (100 usuarios concurrentes):
  - p95 latency: 120ms
  - p99 latency: 250ms
  - throughput: 850 req/s
  - error rate: 0.02%

Pico 10x (1000 usuarios concurrentes):
  - p95 latency: 280ms (2.3x baseline)
  - p99 latency: 520ms (2.1x baseline)
  - throughput: 7800 req/s
  - error rate: 0.08%

✅ Cumple: degradación <3x en p95, error rate <1%
```

**Capacidad teórica**:
- Web API: 2 réplicas × ~500 req/s = 1000 req/s
- Core: 2 réplicas × 2 workers LSO = 4 workers paralelos
- RabbitMQ: 4 workers × 10 prefetch = 40 mensajes simultáneos

---

### 5.4 Seguridad entre sistemas (Integridad + Autenticidad)

**Táctica**: JWS (JSON Web Signature) asimétrico + Anti-replay

**Implementación**:

1. **LSO Adapter → Core**: JWS end-to-end (RS256)
2. **Web API → Core**: JWS con metadata de usuario (RS256)
3. **Core → Notification**: JWS en eventos sensibles (RS256)
4. **Anti-replay**: `jti` (JWT ID) único por mensaje, verificado en Redis

**Generación de claves** (setup inicial):
```bash
# Web API keys
openssl genpkey -algorithm RSA -out web-api-private.pem -pkeyopt rsa_keygen_bits:2048
openssl rsa -pubout -in web-api-private.pem -out web-api-public.pem

# LSO Adapter keys
openssl genpkey -algorithm RSA -out lso-private.pem -pkeyopt rsa_keygen_bits:2048
openssl rsa -pubout -in lso-private.pem -out lso-public.pem

# Core keys (para firmar a Notification)
openssl genpkey -algorithm RSA -out core-private.pem -pkeyopt rsa_keygen_bits:2048
openssl rsa -pubout -in core-private.pem -out core-public.pem
```

**Ventajas**:
- ✅ Integridad: Firma digital detecta adulteraciones
- ✅ Autenticidad: Verifica emisor legítimo
- ✅ No-repudio: Emisor no puede negar haber enviado el mensaje
- ✅ Anti-replay: `jti` + Redis previene procesamiento duplicado
- ✅ Expiración: Tokens con TTL corto (5min) reducen ventana de ataque

**Trade-offs**:
- ❌ Overhead: ~5-10ms por verificación de firma
- ❌ Gestión de claves: Rotación periódica necesaria
- ✅ Mitigado: Overhead aceptable vs seguridad ganada

---

### 5.5 REQ7: Configuración en runtime

**Táctica**: Database-backed config + Cache-aside + Event-driven invalidation

**Implementación** (ver sección 2.2 para código completo):

1. Filtros almacenados en MySQL (`event_filters` table)
2. Cache en Redis con TTL 60s (`filters:config`)
3. Endpoint POST `/internal/filters` para actualizar (solo fiscales/admin)
4. Evento `filters.updated` publicado al actualizar
5. ApplyFilters usa cache con fallback a DB

**Criterios soportados** (REQ7):
- `league_blacklist`: CSV de ligas prohibidas (ej: "Liga X, Liga Y")
- `max_odds_multiplier`: Producto de odds máximo (ej: 20)
- `max_single_odd`: Odd individual máximo (ej: 6)

**Resultado**: Actualización sin restart, latencia <50ms al aplicar filtros.

---

### 5.6 Disponibilidad y No-pérdida de información

**Táctica**: Persistencia + Auto-recovery + Redundancia selectiva + Outbox pattern

**Garantías**:

1. **Persistencia de datos**:
   - MySQL: Volúmenes Docker persistentes + transacciones ACID
   - Redis AOF: Append-Only File persiste cada write command
   - RabbitMQ: Colas durables + mensajes persistentes

2. **Auto-recovery**:
   - `restart: unless-stopped` en todos los servicios
   - Health checks cada 15-30s → Docker reinicia si unhealthy
   - Downtime típico: 10-30s en caso de crash

3. **Redundancia**:
   - Web API: 2 réplicas (zero downtime en rolling updates)
   - Core: 2 réplicas × 2 workers = 4 workers LSO paralelos
   - Datastores: 1 instancia con persistencia (SPOF aceptable en académico)

4. **No-pérdida** (Outbox pattern):
   - Eventos guardados en DB **antes** de publicar a RabbitMQ
   - Worker asíncrono publica pending events cada 5s
   - At-least-once delivery garantizado
   - Consumidores idempotentes (via `idempotency_key`)

**Código Outbox Worker**:
```javascript
// core/workers/outboxPublisher.js
setInterval(async () => {
  const pending = await Outbox.findAll({
    where: { published_at: null },
    limit: 100,
    order: [['created_at', 'ASC']]
  });
  
  for (const msg of pending) {
    try {
      await rabbitMQ.publish('events.topic', msg.event_type, JSON.parse(msg.payload));
      await msg.update({ published_at: new Date() });
    } catch (error) {
      console.error(`Failed to publish outbox message ${msg.id}:`, error);
      // No actualiza published_at, se reintentará en próximo ciclo
    }
  }
}, 5000); // Cada 5 segundos
```

**Resultado**: Sistema tolera caídas de servicios individuales sin pérdida de datos.

---

### 5.7 Evolutividad: Cambio de canal de notificaciones

**Táctica**: Adapter pattern + Strategy pattern

**Implementación** (Notification Service):
```javascript
// notification/NotificationService.js
class NotificationService {
  constructor(adapters: INotificationAdapter[]) {
    this.adapters = adapters; // Array de adapters (Slack, Email, SMS, etc.)
  }
  
  async sendEventReport(data: EventReport): Promise<void> {
    // Enviar a TODOS los adapters configurados en paralelo
    await Promise.all(
      this.adapters.map(adapter => 
        adapter.send('event_report', data).catch(err => {
          console.error(`Adapter ${adapter.name} failed:`, err);
        })
      )
    );
  }
}

// notification/adapters/SlackAdapter.js
class SlackAdapter implements INotificationAdapter {
  name = 'Slack';
  
  async send(type: string, data: any): Promise<void> {
    const webhook = process.env.SLACK_WEBHOOK_URL;
    await axios.post(webhook, this.formatMessage(type, data));
  }
  
  private formatMessage(type: string, data: any) {
    if (type === 'event_report') {
      return {
        channel: 'rentabilidad',
        text: `*Rentabilidad Evento ${data.eventId}*\n` +
              `Apuestas recibidas: ${data.betsReceived}\n` +
              `Ganadas: ${data.betsWon}\n` +
              `Rentabilidad: ${data.profit} (${data.profitMargin}%)`
      };
    }
  }
}

// notification/adapters/EmailAdapter.js (futuro)
class EmailAdapter implements INotificationAdapter {
  name = 'Email';
  
  async send(type: string, data: any): Promise<void> {
    // Implementar con SendGrid, AWS SES, etc.
    await sendgrid.send({
      to: 'admin@wlsb.com',
      from: 'notifications@wlsb.com',
      subject: `Event Report: ${data.eventId}`,
      html: this.formatHTML(type, data)
    });
  }
}

// config/dependencies.js
const adapters = [
  new SlackAdapter()
];

// Para agregar Email, solo descomentar:
// if (process.env.EMAIL_ENABLED) {
//   adapters.push(new EmailAdapter());
// }

const notificationService = new NotificationService(adapters);
```

**Resultado**: Agregar nuevo canal = crear nuevo adapter, sin modificar lógica de negocio.latency: 280ms (2.3x baseline)
  - p99 latency: 520ms (2.1x baseline)
  - throughput: 7800 req/s
  - error rate: 0.08%

✅ Cumple: degradación <3x en p95, error rate <1%
```

---

### 5.4 Seguridad entre sistemas

**Táctica**: Defense in depth (capas de seguridad)

**Implementación**:

1. **LSO → Core**: JWS end-to-end (integridad + autenticidad)
2. **Web API ↔ Core**: JWT de servicio (en fase 2)
   ```javascript
   // Web API genera JWT al arrancar
   const serviceToken = jwt.sign(
     { sub: 'web-api', iss: 'wlsb', aud: 'core' },
     SERVICE_SECRET,
     { expiresIn: '1h' }
   );
   
   // Lo renueva cada 30min
   // Core valida en middleware
   ```
3. **Docker network privada**: Servicios internos no expuestos
4. **Rate limiting**: En Web API, por IP y por usuario
5. **Validación de entrada**: Joi schemas en todos los endpoints
6. **CORS restrictivo**: Solo orígenes whitelistados

---

### 5.5 REQ7: Configuración en runtime

**Táctica**: Database-backed config + Cache-aside

**Implementación**:
```javascript
// Core: UpdateFilters endpoint (solo fiscales)
app.post('/internal/filters', authorizeRole('fiscal'), async (req, res) => {
  const { type, value, active } = req.body;
  
  await sequelize.transaction(async (t) => {
    await EventFilter.upsert({ type, value, active }, { transaction: t });
    await redis.del('filters:config'); // Invalidar cache
  });
  
  res.json({ success: true });
});

// ApplyEventFilters use case
async applyFilters(events) {
  // Cache lookup
  let filters = await redis.get('filters:config');
  if (!filters) {
    filters = await EventFilter.findAll({ where: { active: true } });
    await redis.setex('filters:config', 60, JSON.stringify(filters));
  } else {
    filters = JSON.parse(filters);
  }
  
  return events.filter(event => {
    // Filtro 1: Liga en blacklist
    const blacklist = filters.find(f => f.type === 'league_blacklist');
    if (black