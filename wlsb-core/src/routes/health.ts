import express, { Request, Response, Router } from 'express';
import { sequelize } from '../config/database';
import { getMongoDb } from '../config/mongodb';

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
  
  // Check MongoDB
  try {
    const db = await getMongoDb();
    await db.admin().ping();
    checks.dependencies.mongodb = 'ok';
  } catch (error) {
    checks.dependencies.mongodb = 'error';
    checks.status = 'degraded';
    console.error('[Health] MongoDB check failed:', (error as Error).message);
  }
  
  const statusCode = checks.status === 'ok' ? 200 : 
                     checks.status === 'degraded' ? 200 : 503;
  
  res.status(statusCode).json(checks);
});

export default router;
