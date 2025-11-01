import { Router, Request, Response } from 'express';
import redisClient from '../config/redis';

const router = Router();

/**
 * GET /health
 * Healthcheck endpoint - verifica que el servicio esté corriendo
 * y que Redis esté conectado
 */
router.get('/health', async (_req: Request, res: Response) => {
  try {
    const redis = redisClient.getClient();
    
    // Verificar conexión a Redis
    await redis.ping();
    
    res.status(200).json({
      status: 'healthy',
      service: 'wlsb-web-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        redis: 'connected'
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      service: 'wlsb-web-api',
      timestamp: new Date().toISOString(),
      error: (error as Error).message,
      dependencies: {
        redis: 'disconnected'
      }
    });
  }
});

export default router;
