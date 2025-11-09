import { Router, Request, Response } from 'express';
import jwsService from '../services/jwsService';
import redisClient from '../config/redis';
import rabbitmqClient from '../config/rabbitmq';
import publisherService from '../services/publisherService';

const router = Router();

/**
 * GET /stats
 * Adapter statistics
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
