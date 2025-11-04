import express, { Request, Response } from 'express';
import { NotificationService } from '../services/NotificationService';
import { RabbitMQConsumer } from '../infrastructure/RabbitMQConsumer';

export function createHealthRouter(
  notificationService: NotificationService,
  rabbitMQConsumer: RabbitMQConsumer
) {
  const router = express.Router();

  /**
   * Health check endpoint
   * Verifies connection to RabbitMQ and Slack
   */
  router.get('/health', async (_req: Request, res: Response) => {
    try {
      // Check RabbitMQ connection
      const rabbitMQStatus = await rabbitMQConsumer.isHealthy();

      // Check all notification adapters
      const adaptersHealth = await notificationService.checkHealth();

      const allHealthy =
        rabbitMQStatus && adaptersHealth.every((adapter) => adapter.healthy);

      const response = {
        status: allHealthy ? 'healthy' : 'unhealthy',
        timestamp: new Date().toISOString(),
        checks: {
          rabbitmq: {
            status: rabbitMQStatus ? 'up' : 'down',
            details: rabbitMQConsumer.getConnectionStatus(),
          },
          adapters: adaptersHealth,
        },
      };

      if (allHealthy) {
        res.status(200).json(response);
      } else {
        res.status(503).json(response);
      }
    } catch (error) {
      console.error('[Health] Health check failed:', error);
      res.status(503).json({
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  /**
   * Readiness check endpoint
   */
  router.get('/ready', async (_req: Request, res: Response) => {
    try {
      const rabbitMQStatus = await rabbitMQConsumer.isHealthy();

      if (rabbitMQStatus) {
        res.status(200).json({
          status: 'ready',
          timestamp: new Date().toISOString(),
        });
      } else {
        res.status(503).json({
          status: 'not ready',
          timestamp: new Date().toISOString(),
          reason: 'RabbitMQ not connected',
        });
      }
    } catch (error) {
      res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  /**
   * Info endpoint
   */
  router.get('/info', (_req: Request, res: Response) => {
    res.json({
      service: 'notification-service',
      version: '1.0.0',
      adapters: notificationService.getAdapters(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  return router;
}
