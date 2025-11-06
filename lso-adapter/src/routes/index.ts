import { Router, Request, Response } from 'express';
import jwsService from '../services/jwsService';
import redisClient from '../config/redis';
import rabbitmqClient from '../config/rabbitmq';
import publisherService from '../services/publisherService';

const router = Router();

/**
 * GET /.well-known/jwks.json
 * Endpoint público para exponer la clave pública en formato JWKS
 */
router.get('/.well-known/jwks.json', async (req: Request, res: Response) => {
  try {
    if (!jwsService.isInitialized()) {
      return res.status(503).json({
        error: 'JWS Service not initialized',
      });
    }

    const jwks = await jwsService.getJWKS();
    res.json(jwks);
  } catch (error) {
    console.error('Error generating JWKS:', error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

/**
 * GET /health
 * Health check endpoint
 */
router.get('/health', async (req: Request, res: Response) => {
  const redisHealthy = await redisClient.ping();
  const rabbitmqHealthy = await rabbitmqClient.ping();

  const allHealthy = redisHealthy && rabbitmqHealthy && jwsService.isInitialized();

  const health = {
    status: allHealthy ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    services: {
      jws: jwsService.isInitialized(),
      redis: redisHealthy,
      rabbitmq: rabbitmqHealthy,
    },
  };

  const statusCode = health.status === 'healthy' ? 200 : 503;
  res.status(statusCode).json(health);
});

/**
 * GET /stats
 * Estadísticas del adapter
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const redisStats = await redisClient.getStats();
    const jwsInfo = jwsService.getKeyInfo();
    const rabbitmqConfig = rabbitmqClient.getConfig();
    const queueStats = await publisherService.getQueueStats();

    res.json({
      timestamp: new Date().toISOString(),
      jws: jwsInfo,
      redis: redisStats,
      rabbitmq: {
        ...rabbitmqConfig,
        queue: queueStats,
      },
    });
  } catch (error) {
    console.error('Error getting stats:', error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

export default router;
