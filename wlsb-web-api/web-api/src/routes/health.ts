import { Router, Request, Response } from 'express';
import axios from 'axios';
import redisClient from '../config/redis';
import rabbitmqService from '../services/rabbitmq.service';
import { logger } from '../utils/logger';

const router = Router();

// Track startup time
const startupTime = Date.now();
let isReady = false;

/**
 * GET /health
 * DÍA 15: Health check avanzado - verifica dependencias críticas
 * Redis (crítico), Core (crítico), RabbitMQ (opcional)
 */
router.get('/health', async (req: Request, res: Response) => {
  const checks: Record<string, string> = {};
  let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

  // 1. Check Redis (crítico)
  try {
    const redis = redisClient.getClient();
    await redis.ping();
    checks.redis = 'ok';
  } catch (error) {
    checks.redis = 'error';
    status = 'unhealthy';
    logger.error('Health check: Redis unavailable', error as Error, { requestId: req.requestId });
  }

  // 2. Check Core API (crítico)
  try {
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    const response = await axios.get(`${coreUrl}/health`, { timeout: 5000 });
    checks.core = response.status === 200 ? 'ok' : 'error';
    if (response.status !== 200) {
      status = 'unhealthy';
    }
  } catch (error) {
    checks.core = 'error';
    status = 'unhealthy';
    logger.error('Health check: Core API unavailable', error as Error, { requestId: req.requestId });
  }

  // 3. Check RabbitMQ (opcional, no afecta status crítico)
  try {
    const rabbitmqStatus = rabbitmqService.isReady();
    checks.rabbitmq = rabbitmqStatus ? 'ok' : 'disconnected';
    if (!rabbitmqStatus && status === 'healthy') {
      status = 'degraded'; // No crítico, pero degradado
    }
  } catch (error) {
    checks.rabbitmq = 'error';
    if (status === 'healthy') {
      status = 'degraded';
    }
  }

  const uptime = Math.floor((Date.now() - startupTime) / 1000);
  const response = {
    status,
    service: 'wlsb-web-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: `${uptime}s`,
    dependencies: checks
  };

  logger.health(status, checks, { requestId: req.requestId });

  const statusCode = status === 'healthy' ? 200 : status === 'degraded' ? 200 : 503;
  res.status(statusCode).json(response);
});

/**
 * GET /ready
 * DÍA 15: Readiness probe - indica si el servicio está listo para recibir tráfico
 * Verifica que todas las dependencias críticas estén disponibles
 */
router.get('/ready', async (req: Request, res: Response) => {
  const checks: Record<string, string> = {};
  let ready = true;

  // 1. Check Redis
  try {
    const redis = redisClient.getClient();
    await redis.ping();
    checks.redis = 'ok';
  } catch (error) {
    checks.redis = 'error';
    ready = false;
  }

  // 2. Check Core API
  try {
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    const response = await axios.get(`${coreUrl}/health`, { timeout: 3000 });
    checks.core = response.status === 200 ? 'ok' : 'error';
    if (response.status !== 200) {
      ready = false;
    }
  } catch (error) {
    checks.core = 'error';
    ready = false;
  }

  if (ready && !isReady) {
    isReady = true;
    logger.info('Service is now ready', { requestId: req.requestId });
  }

  const response = {
    ready,
    timestamp: new Date().toISOString(),
    checks
  };

  logger.debug('Readiness probe', { ready, checks, requestId: req.requestId });

  res.status(ready ? 200 : 503).json(response);
});

export default router;
