const express = require('express');
const config = require('./config/env');
const { testConnection, sequelize } = require('./config/database');
const { connectMongo } = require('./config/mongodb');
const healthRoutes = require('./routes/health');
const internalRoutes = require('./routes/internal');
const { connectRabbitMQ, closeRabbitMQ } = require('./config/rabbitmq');
const outboxPublisher = require('./workers/outboxPublisher');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  const requestId = req.headers['x-request-id'] || 
                    `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  req.requestId = requestId;
  
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} - RequestID: ${requestId}`);
  next();
});

app.use('/', healthRoutes);
app.use('/internal', internalRoutes);

app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.path} not found`
  });
});

app.use((err, req, res, next) => {
  console.error('[Error]', err);
  
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    requestId: req.requestId
  });
});

// Start server
async function start() {
  try {
    // Connect to databases
    console.log('[Core] Connecting to databases...');
    await testConnection(); // MySQL
    await connectMongo();   // MongoDB
    
    // Connect to RabbitMQ (solo si no estamos en test)
    if (config.nodeEnv !== 'test') {
      console.log('[Core] Connecting to RabbitMQ...');
      await connectRabbitMQ();
      
      // Start Outbox Publisher Worker
      await outboxPublisher.start();
    }
    
    // Start HTTP server
    const port = config.port;
    app.listen(port, () => {
      console.log(`[Core] 🚀 Server running on port ${port}`);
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
  
  // Close connections
  await sequelize.close();
  const { closeMongo } = require('./config/mongodb');
  await closeMongo();
  await closeRabbitMQ();
  
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('[Core] SIGTERM received, shutting down gracefully...');
  
  await sequelize.close();
  const { closeMongo } = require('./config/mongodb');
  await closeMongo();
  
  process.exit(0);
});

if (require.main === module) {
  start();
}

module.exports = app;