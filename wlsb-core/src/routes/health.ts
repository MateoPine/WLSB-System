import express, { Request, Response, Router } from 'express';
import { sequelize } from '../config/database';
import { getMongoose } from '../config/mongodb';
import redisClient from '../config/redis';
import { getConnection } from '../config/rabbitmq';
import { logger } from '../utils/logger';
import MetricsService from '../services/MetricsService';

const router: Router = express.Router();

// Track startup time
const startupTime = Date.now();
let isReady = false;

/**
 * GET /health
 * DÍA 15: Health check avanzado con verificación de dependencias
 */
router.get('/health', async (req: Request, res: Response) => {
  const checks: Record<string, string> = {};
  let status: 'ok' | 'degraded' | 'unhealthy' = 'ok';
  
  // 1. Check MySQL (crítico)
  try {
    await sequelize.authenticate();
    checks.mysql = 'ok';
  } catch (error) {
    checks.mysql = 'error';
    status = 'unhealthy';
    logger.error('Health check: MySQL unavailable', error as Error, { requestId: req.requestId });
  }
  
  // 2. Check MongoDB (importante pero no crítico para operaciones básicas)
  try {
    const mongoose = await getMongoose();
    if (mongoose.connection.readyState === 1) {
      checks.mongodb = 'ok';
    } else {
      throw new Error('MongoDB not connected');
    }
  } catch (error) {
    checks.mongodb = 'error';
    if (status === 'ok') {
      status = 'degraded'; // Auditoría no funciona, pero el resto sí
    }
    logger.error('Health check: MongoDB unavailable', error as Error, { requestId: req.requestId });
  }

  // 3. Check Redis (crítico para anti-replay y caché)
  try {
    await redisClient.ping();
    checks.redis = 'ok';
  } catch (error) {
    checks.redis = 'error';
    status = 'unhealthy';
    logger.error('Health check: Redis unavailable', error as Error, { requestId: req.requestId });
  }

  // 4. Check RabbitMQ (crítico para eventos)
  try {
    const connection = getConnection();
    if (connection) {
      checks.rabbitmq = 'ok';
    } else {
      throw new Error('RabbitMQ not connected');
    }
  } catch (error) {
    checks.rabbitmq = 'error';
    if (status === 'ok') {
      status = 'degraded'; // Eventos no se publican, pero requests síncronos funcionan
    }
    logger.error('Health check: RabbitMQ unavailable', error as Error, { requestId: req.requestId });
  }

  const uptime = Math.floor((Date.now() - startupTime) / 1000);
  const response = {
    status,
    timestamp: new Date().toISOString(),
    uptime: `${uptime}s`,
    service: 'wlsb-core',
    version: '1.0.0',
    dependencies: checks
  };

  logger.health(status, checks, { requestId: req.requestId });
  
  const statusCode = status === 'ok' ? 200 : 
                     status === 'degraded' ? 200 : 503;
  
  res.status(statusCode).json(response);
});

/**
 * GET /ready
 * DÍA 15: Readiness probe - verifica que todas las dependencias críticas estén listas
 */
router.get('/ready', async (req: Request, res: Response) => {
  const checks: Record<string, string> = {};
  let ready = true;

  // 1. Check MySQL
  try {
    await sequelize.authenticate();
    checks.mysql = 'ok';
  } catch (error) {
    checks.mysql = 'error';
    ready = false;
  }

  // 2. Check Redis
  try {
    await redisClient.ping();
    checks.redis = 'ok';
  } catch (error) {
    checks.redis = 'error';
    ready = false;
  }

  // 3. Check RabbitMQ
  try {
    const connection = getConnection();
    if (connection) {
      checks.rabbitmq = 'ok';
    } else {
      checks.rabbitmq = 'error';
      ready = false;
    }
  } catch (error) {
    checks.rabbitmq = 'error';
    ready = false;
  }

  if (ready && !isReady) {
    isReady = true;
    logger.info('Service is now ready', { requestId: req.requestId });
  }
  
  const statusCode = checks.status === 'ok' ? 200 :
                     checks.status === 'degraded' ? 200 : 503;

  res.status(statusCode).json(checks);

  const response = {
    ready,
    timestamp: new Date().toISOString(),
    checks
  };

  logger.debug('Readiness probe', { ready, checks, requestId: req.requestId });

  res.status(ready ? 200 : 503).json(response);
});

// Metrics endpoint - detailed system metrics
router.get('/metrics', async (_req: Request, res: Response) => {
  try {
    const metrics = await MetricsService.collect();
    res.json(metrics);
  } catch (error) {
    console.error('[Metrics] Failed to collect metrics:', error);
    res.status(500).json({
      error: 'Failed to collect metrics',
      message: (error as Error).message
    });
  }
});

export default router;
