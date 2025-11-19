import express, { Request, Response, Router } from 'express';
import { sequelize } from '../config/database';
import { getMongoose } from '../config/mongodb';
import MetricsService from '../services/MetricsService';

const router: Router = express.Router();

router.get('/health', async (_req: Request, res: Response) => {
  const checks = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    service: 'wlsb-core',
    dependencies: {} as Record<string, string>
  };
  
  // Check MySQL
  try {
    await sequelize.authenticate();
    checks.dependencies.mysql = 'ok';
  } catch (error) {
    checks.dependencies.mysql = 'error';
    checks.status = 'unhealthy';
    console.error('[Health] MySQL check failed:', (error as Error).message);
  }
  
  // Check MongoDB usando Mongoose
  try {
    const mongoose = await getMongoose();
    if (mongoose.connection.readyState === 1) {
      checks.dependencies.mongodb = 'ok';
    } else {
      throw new Error('MongoDB not connected');
    }
  } catch (error) {
    checks.dependencies.mongodb = 'error';
    checks.status = 'degraded';
    console.error('[Health] MongoDB check failed:', (error as Error).message);
  }
  
  const statusCode = checks.status === 'ok' ? 200 :
                     checks.status === 'degraded' ? 200 : 503;

  res.status(statusCode).json(checks);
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
