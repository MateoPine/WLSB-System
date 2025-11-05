import { Router, Request, Response } from 'express';
import jwsService from '../services/jwsService';
import redisClient from '../config/redis';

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

  const health = {
    status: redisHealthy && jwsService.isInitialized() ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    services: {
      jws: jwsService.isInitialized(),
      redis: redisHealthy,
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

    res.json({
      timestamp: new Date().toISOString(),
      jws: jwsInfo,
      deduplication: redisStats,
    });
  } catch (error) {
    console.error('Error getting stats:', error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

export default router;
