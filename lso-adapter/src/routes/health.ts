import { Router, Request, Response } from 'express';
import jwsService from '../services/jwsService';
import redisClient from '../config/redis';
import rabbitmqClient from '../config/rabbitmq';

const router = Router();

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

export default router;
