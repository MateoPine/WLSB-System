import express, { Request, Response, NextFunction, Application } from 'express';
import config from './config/env';
import { testConnection, sequelize } from './config/database';
import { connectMongo, closeMongo } from './config/mongodb';
import healthRoutes from './routes/health';
import internalRoutes from './routes/internal';
import { connectRabbitMQ, closeRabbitMQ } from './config/rabbitmq';
import outboxPublisher from './workers/outboxPublisher';
import auditWorker from './workers/auditWorker';
import logger from './utils/logger';

const app: Application = express();

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req: Request, res: Response, next: NextFunction) => {
  const correlationId = req.headers['x-request-id'] as string ||
                    req.headers['x-correlation-id'] as string ||
                    `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  req.requestId = correlationId;

  // Set correlation ID in response header
  res.setHeader('X-Correlation-ID', correlationId);

  // Track request timing
  const startTime = Date.now();

  // Log request with structured logger
  logger.runWithCorrelationId(correlationId, () => {
    logger.info(`${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
      query: req.query,
      userAgent: req.headers['user-agent']
    });
  });

  // Log response on finish
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.runWithCorrelationId(correlationId, () => {
      logger.info(`${req.method} ${req.path} ${res.statusCode}`, {
        statusCode: res.statusCode,
        durationMs: duration
      });
    });
  });

  next();
});

app.use('/', healthRoutes);
app.use('/internal', internalRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.path} not found`
  });
});

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error('[Error]', err);
  
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    requestId: req.requestId
  });
});

// Start server
async function start(): Promise<void> {
  try {
    // Connect to databases
    console.log('[Core] Connecting to databases...');
    await testConnection(); // MySQL
    await connectMongo();   // MongoDB
    
    // Connect to RabbitMQ
    if (config.nodeEnv !== 'test') {
      console.log('[Core] Connecting to RabbitMQ...');
      await connectRabbitMQ();
      
      // Start Outbox Publisher Worker
      await outboxPublisher.start();
      
      // Start Audit Worker
      await auditWorker.start();
    }
    
    // Start HTTP server
    const port = config.port;
    app.listen(port, () => {
      console.log(`[Core] Server running on port ${port}`);
      console.log(`[Core] Environment: ${config.nodeEnv}`);
      console.log(`[Core] Health check: http://localhost:${port}/health`);
    });
  } catch (error) {
    console.error('[Core] Failed to start:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[Core] SIGTERM received, shutting down gracefully...');
  
  // Stop workers
  outboxPublisher.stop();
  await auditWorker.stop();
  
  // Close connections
  await sequelize.close();
  await closeMongo();
  await closeRabbitMQ();
  
  process.exit(0);
});

if (require.main === module) {
  start();
}

export default app;
