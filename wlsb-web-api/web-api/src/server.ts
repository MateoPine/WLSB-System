import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import passport from 'passport';
import redisClient from './config/redis';
import { configurePassport, validateOAuthConfig } from './config/oauth';
import { requestLogger } from './middlewares/requestLogger';
import { generalRateLimit } from './middlewares/rateLimit';
import healthRouter from './routes/health';
import eventsRouter from './routes/events';
import authRouter from './routes/auth';
import betsRouter from './routes/bets';
import walletRouter from './routes/wallet';
import devRouter from './routes/dev';
import jwksRouter from './routes/jwks';
import jwsService from './services/jws.service';
import sseService from './services/sse.service';
import rabbitmqService from './services/rabbitmq.service';

// Cargar variables de entorno
dotenv.config();

const app: Application = express();
const PORT = process.env.PORT || 3000;

// ===================================
// Configurar Passport (OAuth2)
// ===================================
try {
  validateOAuthConfig();
  configurePassport();
} catch (error) {
  console.error('❌ OAuth configuration error:', error);
  console.warn('⚠️  OAuth2 endpoints will not be available');
}

// ===================================
// Middlewares de seguridad
// ===================================
app.use(helmet()); // Seguridad headers HTTP
app.use(cors()); // CORS habilitado

// ===================================
// Passport initialization
// ===================================
app.use(passport.initialize());

// ===================================
// Middlewares de parseo
// ===================================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ===================================
// Middleware de logging (requestId)
// ===================================
app.use(requestLogger);

// ===================================
// Rate limiting general
// ===================================
app.use(generalRateLimit);

// ===================================
// Rutas
// ===================================
app.use(healthRouter);  // Monta las rutas directamente (el router ya define /health)
app.use('/events', eventsRouter);  // Rutas de eventos (/events, /events/stream)
app.use(authRouter);    // Rutas de autenticación (/auth/*)
app.use(betsRouter);    // Rutas de apuestas (/bets)
app.use(walletRouter);  // Rutas de wallet (/wallet/*)
app.use(devRouter);     // Rutas de desarrollo (/dev/*) - Solo en dev/test
app.use(jwksRouter);    // JWKS endpoint (/.well-known/jwks.json) - Sprint 2 Día 6

// Ruta raíz
app.get('/', (_req, res) => {
  res.json({
    service: 'WLSB Web API',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      health: '/health',
      events: '/events',
      eventsStream: 'GET /events/stream (SSE)',
      auth: {
        callback: 'POST /auth/external/callback',
        logout: 'POST /auth/logout',
        me: 'GET /auth/me'
      },
      bets: 'POST /bets',
      wallet: {
        balance: 'GET /wallet/balance/:email',
        load: 'POST /wallet/load'
      },
      dev: process.env.NODE_ENV !== 'production' ? {
        info: 'GET /dev/info',
        mockToken: 'POST /dev/payment/mock-token'
      } : 'Not available in production'
    }
  });
});

// ===================================
// Manejo de rutas no encontradas
// ===================================
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    path: req.path,
    timestamp: new Date().toISOString()
  });
});

// ===================================
// Inicialización del servidor
// ===================================
async function startServer() {
  try {
    // Conectar a Redis
    console.log('🔄 Connecting to Redis...');
    redisClient.connect();
    
    // Inicializar JWS Service (Sprint 2 Día 6)
    console.log('🔑 Initializing JWS Service...');
    await jwsService.initialize();
    
    // Inicializar SSE Service (Sprint 2 Día 9)
    const sseStats = sseService.getStats();
    console.log(`🔌 SSE Service: READY (uptime: 0ms, clients: ${sseStats.totalClients})`);
    
    // Inicializar RabbitMQ Service (Sprint 2 Día 10) - Opcional en desarrollo
    let rabbitmqConnected = false;
    try {
      console.log('🐰 Connecting to RabbitMQ...');
      await rabbitmqService.connect();
      
      // Configurar consumer: odds.updated → cache Redis → broadcast SSE
      await rabbitmqService.setupWebUpdatesConsumer(async (data) => {
        const { eventId, odds } = data;
        
        console.log('[Server] 📢 Broadcasting odds update via SSE', {
          eventId,
          odds,
          connectedClients: sseService.getStats().totalClients
        });
        
        // 💾 DÍA 14: Cache Redis de odds (TTL 30s)
        try {
          const cacheKey = `event:${eventId}:odds`;
          await redisClient.setex(cacheKey, 30, JSON.stringify(odds));
          console.log(`[Server] 💾 Cached odds for event ${eventId} (TTL 30s)`);
        } catch (error: any) {
          console.error(`[Server] ❌ Failed to cache odds:`, error.message);
        }
        
        // Broadcast a todos los clientes SSE conectados
        sseService.broadcast('odds-update', { eventId, odds });
      });
      
      console.log(`🐰 RabbitMQ Service: READY (consumer: web.updates.queue)`);
      rabbitmqConnected = true;
    } catch (error) {
      console.warn('⚠️  RabbitMQ connection failed (optional in development):', (error as Error).message);
      console.log('📡 Server will continue without RabbitMQ-based broadcasting');
    }
    
    // Iniciar servidor HTTP
    app.listen(PORT, () => {
      console.log(`✅ Web API running on port ${PORT}`);
      console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Core API URL: ${process.env.CORE_API_URL || 'http://localhost:3001'}`);
      console.log(`🔐 JWS Signing: ${jwsService.isReady() ? 'ENABLED' : 'DISABLED'}`);
      console.log(`🔌 SSE Service: ENABLED (heartbeat: 30s)`);
      console.log(`🐰 RabbitMQ Consumer: ${rabbitmqConnected ? 'ENABLED (queue: web.updates.queue)' : 'DISABLED (dev mode)'}`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// ===================================
// Graceful shutdown
// ===================================
process.on('SIGTERM', async () => {
  console.log('📴 SIGTERM received, shutting down gracefully...');
  sseService.disconnectAll(); // Desconectar clientes SSE
  await rabbitmqService.close(); // Cerrar conexión RabbitMQ
  await redisClient.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('📴 SIGINT received, shutting down gracefully...');
  sseService.disconnectAll(); // Desconectar clientes SSE
  await rabbitmqService.close(); // Cerrar conexión RabbitMQ
  await redisClient.disconnect();
  process.exit(0);
});

// Iniciar servidor
startServer();

export default app;
