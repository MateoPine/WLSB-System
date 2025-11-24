import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import passport from 'passport';
import http from 'http';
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
import fiscalRouter from './routes/fiscal';
import jwsService from './services/jws.service';
import sseService from './services/sse.service';
import rabbitmqService from './services/rabbitmq.service';
import { logger } from './utils/logger';

// Cargar variables de entorno
dotenv.config();

const app: Application = express();
const PORT = process.env.PORT || 3000;

// Track server instance for graceful shutdown
let server: http.Server;

// ===================================
// Configurar Passport (OAuth2)
// ===================================
try {
  validateOAuthConfig();
  configurePassport();
  logger.info('OAuth2 configuration loaded successfully');
} catch (error) {
  logger.error('OAuth configuration error', error as Error);
  logger.warn('OAuth2 endpoints will not be available');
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
app.use('/fiscal', fiscalRouter);  // Rutas fiscales (/fiscal/*)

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
    logger.info('Connecting to Redis...');
    redisClient.connect();
    
    // Inicializar JWS Service (Sprint 2 Día 6)
    logger.info('Initializing JWS Service...');
    await jwsService.initialize();
    
    // Inicializar SSE Service (Sprint 2 Día 9)
    const sseStats = sseService.getStats();
    logger.info('SSE Service initialized', { 
      uptime: 0, 
      clients: sseStats.totalClients 
    });
    
    // Inicializar RabbitMQ Service (Sprint 2 Día 10) - Opcional en desarrollo
    let rabbitmqConnected = false;
    try {
      logger.info('Connecting to RabbitMQ...');
      await rabbitmqService.connect();
      
      // Configurar consumer: odds.updated → cache Redis → broadcast SSE
      await rabbitmqService.setupWebUpdatesConsumer(async (data) => {
        const { eventId, odds } = data;
        
        logger.info('Broadcasting odds update via SSE', {
          eventId,
          odds,
          connectedClients: sseService.getStats().totalClients
        });
        
        // 💾 DÍA 14: Cache Redis de odds (TTL 30s)
        try {
          const cacheKey = `event:${eventId}:odds`;
          const redis = redisClient.getClient();
          await redis.setex(cacheKey, 30, JSON.stringify(odds));
          logger.debug('Cached odds for event', { eventId, ttl: 30 });
        } catch (error: any) {
          logger.error('Failed to cache odds', error, { eventId });
        }
        
        // Broadcast a todos los clientes SSE conectados
        sseService.broadcast('odds-update', { eventId, odds });
      });
      
      logger.info('RabbitMQ Service connected', { consumer: 'web.updates.queue' });
      rabbitmqConnected = true;
    } catch (error) {
      logger.warn('RabbitMQ connection failed (optional in development)', { 
        error: (error as Error).message 
      });
      logger.info('Server will continue without RabbitMQ-based broadcasting');
    }
    
    // Iniciar servidor HTTP
    server = app.listen(PORT, () => {
      logger.info('Web API started successfully', {
        port: PORT,
        environment: process.env.NODE_ENV || 'development',
        coreApiUrl: process.env.CORE_API_URL || 'http://localhost:3001',
        jwsSigning: jwsService.isReady() ? 'enabled' : 'disabled',
        sseService: 'enabled',
        rabbitmqConsumer: rabbitmqConnected ? 'enabled' : 'disabled'
      });
    });
  } catch (error) {
    logger.error('Failed to start server', error as Error);
    process.exit(1);
  }
}

// ===================================
// DÍA 15: Graceful shutdown mejorado
// ===================================
let isShuttingDown = false;

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    logger.warn('Shutdown already in progress, ignoring signal', { signal });
    return;
  }

  isShuttingDown = true;
  logger.shutdown(`${signal} received`, { signal });

  // 1. Stop accepting new connections
  if (server) {
    server.close(() => {
      logger.info('HTTP server closed');
    });
  }

  try {
    // 2. Disconnect all SSE clients gracefully
    logger.info('Disconnecting SSE clients...');
    const clientCount = sseService.getStats().totalClients;
    sseService.disconnectAll();
    logger.info('SSE clients disconnected', { count: clientCount });

    // 3. Close RabbitMQ connection
    logger.info('Closing RabbitMQ connection...');
    await rabbitmqService.close();
    logger.info('RabbitMQ connection closed');

    // 4. Close Redis connection
    logger.info('Closing Redis connection...');
    await redisClient.disconnect();
    logger.info('Redis connection closed');

    logger.info('Graceful shutdown completed successfully');
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown', error as Error);
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught errors
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught exception', error);
  gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason: any) => {
  logger.error('Unhandled rejection', new Error(String(reason)));
  gracefulShutdown('unhandledRejection');
});

// Iniciar servidor
startServer();

export default app;
