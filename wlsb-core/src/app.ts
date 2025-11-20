import express, { Request, Response, NextFunction, Application } from 'express';
import http from 'http';
import config from './config/env';
import { testConnection, sequelize } from './config/database';
import { connectMongo, closeMongo } from './config/mongodb';
import healthRoutes from './routes/health';
import internalRoutes from './routes/internal';
import { connectRabbitMQ, closeRabbitMQ } from './config/rabbitmq';
import outboxPublisher from './workers/outboxPublisher';
import auditWorker from './workers/auditWorker';
import lsoWorker from './workers/lsoWorker';
import { logger } from './utils/logger';

const app: Application = express();

// Track server instance for graceful shutdown
let server: http.Server;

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

// DÍA 15: Request logger con logs estructurados
app.use((req: Request, _res: Response, next: NextFunction) => {
  const requestId = req.headers['x-request-id'] as string || 
                    `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  req.requestId = requestId;
  
  logger.request(req.method, req.path, { requestId });
  next();
});

// Response logger
app.use((req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.response(req.method, req.path, res.statusCode, duration, { requestId: req.requestId });
  });
  
  next();
});

app.use('/', healthRoutes);
app.use('/internal', internalRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.path} not found`,
    requestId: req.requestId
  });
});

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  logger.error('Request error', err, { requestId: req.requestId });
  
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    requestId: req.requestId
  });
});

// Start server
async function start(): Promise<void> {
  try {
    // Connect to databases
    logger.info('Connecting to databases...');
    await testConnection(); // MySQL
    await connectMongo();   // MongoDB
    
    // Connect to RabbitMQ
    if (config.nodeEnv !== 'test') {
      logger.info('Connecting to RabbitMQ...');
      await connectRabbitMQ();
      
      // Start LSO Worker (consume LSO messages) - Optional
      try {
        await lsoWorker.start();
        logger.info('LSO Worker started');
      } catch (error: any) {
        logger.warn('LSO Worker not started', { error: error.message });
        logger.warn('Continuing without LSO Worker (LSO Adapter may not be available)');
      }
      
      // Start Outbox Publisher Worker
      await outboxPublisher.start();
      logger.info('Outbox Publisher Worker started');
      
      // Start Audit Worker
      await auditWorker.start();
      logger.info('Audit Worker started');
    }
    
    // Start HTTP server
    const port = config.port;
    server = app.listen(port, () => {
      logger.info('Core server started successfully', {
        port,
        environment: config.nodeEnv,
        healthCheck: `http://localhost:${port}/health`,
        readinessProbe: `http://localhost:${port}/ready`
      });
    });
  } catch (error) {
    logger.error('Failed to start server', error as Error);
    process.exit(1);
  }
}

// DÍA 15: Graceful shutdown mejorado
let isShuttingDown = false;

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    logger.warn('Shutdown already in progress, ignoring signal', { signal });
    return;
  }

  isShuttingDown = true;
  logger.shutdown(`${signal} received`, { signal });

  try {
    // 1. Stop accepting new connections
    if (server) {
      server.close(() => {
        logger.info('HTTP server closed');
      });
    }

    // 2. Stop workers
    logger.info('Stopping workers...');
    lsoWorker.stop();
    logger.info('LSO Worker stopped');
    
    outboxPublisher.stop();
    logger.info('Outbox Publisher stopped');
    
    await auditWorker.stop();
    logger.info('Audit Worker stopped');
    
    // 3. Close database connections
    logger.info('Closing database connections...');
    await sequelize.close();
    logger.info('MySQL connection closed');
    
    await closeMongo();
    logger.info('MongoDB connection closed');
    
    // 4. Close RabbitMQ connection
    logger.info('Closing RabbitMQ connection...');
    await closeRabbitMQ();
    logger.info('RabbitMQ connection closed');
    
    logger.info('Graceful shutdown completed successfully');
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown', error as Error);
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught errors
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught exception', error);
  gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason: any) => {
  logger.error('Unhandled rejection', new Error(String(reason)));
  gracefulShutdown('unhandledRejection');
});

if (require.main === module) {
  start();
}

export default app;
