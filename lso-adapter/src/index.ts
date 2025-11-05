import 'dotenv/config';
import express from 'express';
import routes from './routes';
import redisClient from './config/redis';
import rabbitmqClient from './config/rabbitmq';
import jwsService from './services/jwsService';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json());

// Logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/', routes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path,
  });
});

// Error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
});

// Inicializar y arrancar servidor
async function start() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🚀 LSO Adapter Server                ║');
  console.log('║   JWS Signing & JWKS Endpoint          ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // Inicializar Redis
    await redisClient.connect();

    // Inicializar RabbitMQ
    await rabbitmqClient.connect();

    // Inicializar JWS Service
    await jwsService.initialize();

    // Iniciar servidor
    app.listen(PORT, () => {
      console.log(`\n✅ Servidor escuchando en puerto ${PORT}`);
      console.log(`\n📍 Endpoints disponibles:`);
      console.log(`   GET  http://localhost:${PORT}/.well-known/jwks.json`);
      console.log(`   GET  http://localhost:${PORT}/health`);
      console.log(`   GET  http://localhost:${PORT}/stats`);
      console.log('');
      console.log('💡 Para procesar fixtures:');
      console.log('   npm run process-fixtures');
      console.log('');
    });

  } catch (error) {
    console.error('❌ Error al iniciar servidor:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\n👋 Cerrando servidor...');
  await redisClient.disconnect();
  await rabbitmqClient.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n👋 Cerrando servidor...');
  await redisClient.disconnect();
  await rabbitmqClient.disconnect();
  process.exit(0);
});

// Arrancar
start();
