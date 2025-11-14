import express, { Application, Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import paymentRoutes from './routes/payment';
import redisClient from './config/redis';

// Load environment variables
dotenv.config();

const app: Application = express();
const PORT = process.env.PORT || 3005;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req: Request, res: Response, next: NextFunction) => {
  console.log(JSON.stringify({
    type: 'http',
    method: req.method,
    path: req.path,
    timestamp: new Date().toISOString()
  }));
  next();
});

// Routes
app.use('/payment', paymentRoutes);

// Root endpoint
app.get('/', (req: Request, res: Response) => {
  res.json({
    service: 'Payment Service Mock',
    version: '1.0.0',
    endpoints: {
      token: 'POST /payment/token',
      charge: 'POST /payment/charge',
      health: 'GET /payment/health'
    },
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error('[Server] ❌ Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: err.message
  });
});

// Graceful shutdown
const shutdown = async () => {
  console.log('\n[Server] 🛑 Shutting down gracefully...');
  
  try {
    await redisClient.quit();
    console.log('[Server] ✅ Redis connection closed');
  } catch (error) {
    console.error('[Server] ❌ Error closing Redis:', error);
  }
  
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Start server
const startServer = async () => {
  try {
    // Wait for Redis to be ready
    await new Promise<void>((resolve, reject) => {
      if (redisClient.status === 'ready') {
        resolve();
      } else {
        redisClient.once('ready', () => resolve());
        redisClient.once('error', reject);
        
        // Timeout after 10 seconds
        setTimeout(() => reject(new Error('Redis connection timeout')), 10000);
      }
    });

    app.listen(PORT, () => {
      console.log(`[Server] 🚀 Payment Service running on port ${PORT}`);
      console.log(`[Server] 📍 Endpoints:`);
      console.log(`[Server]    - POST /payment/token`);
      console.log(`[Server]    - POST /payment/charge`);
      console.log(`[Server]    - GET /payment/health`);
    });
  } catch (error) {
    console.error('[Server] ❌ Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
