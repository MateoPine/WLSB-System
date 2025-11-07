import 'dotenv/config';
import express from 'express';
import healthRoutes from './routes/health';
import infoRoutes from './routes/info';
import generatorRoutes from './routes/generator';

const app = express();
const PORT = process.env.PORT || 3004;

app.use(express.json());

// Mount routes
app.use(healthRoutes);
app.use(infoRoutes);
app.use(generatorRoutes);

app.listen(PORT, () => {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚽ LSO Generator v1.0 - Gemini       ║');
  console.log('║   Football Only - FREE                 ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`   Health:   http://localhost:${PORT}/health`);
  console.log(`   Info:     http://localhost:${PORT}/`);
  console.log(`   Generate: POST http://localhost:${PORT}/generate`);
  console.log('');
  console.log('📋 Available endpoints:');
  console.log('');
  console.log('  GET  /health     →  Health check');
  console.log('  GET  /           →  Service information');
  console.log('  POST /generate   →  Generate fixtures');
  console.log('');
  console.log('💡 To generate fixtures via HTTP:');
  console.log('   curl -X POST http://localhost:3004/generate');
  console.log('');
  console.log('🎁 FREE API Key at:');
  console.log('   https://aistudio.google.com/app/apikey');
  console.log('');
});
