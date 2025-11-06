import 'dotenv/config';
import express from 'express';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const app = express();
const PORT = process.env.PORT || 3004;

app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'lso-generator',
    timestamp: new Date().toISOString()
  });
});

// Info endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'LSO Generator v1.0 - Gemini',
    description: 'Solo Fútbol - GRATIS',
    endpoints: {
      health: 'GET /health',
      generate: 'POST /generate',
      info: 'GET /'
    },
    commands: {
      generate: 'npm run generate',
      test: 'npm test',
      build: 'npm run build',
      dev: 'npm run dev'
    },
    apiKeyUrl: 'https://aistudio.google.com/app/apikey'
  });
});

// Generate fixtures endpoint
app.post('/generate', async (req, res) => {
  try {
    console.log('📋 Iniciando generación de fixtures...');
    
    const { stdout, stderr } = await execAsync('npm run generate', {
      cwd: '/app',
      timeout: 300000 // 5 minutos timeout
    });

    console.log('✅ Generación completada');
    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);

    res.json({
      status: 'success',
      message: 'Fixtures generados correctamente',
      timestamp: new Date().toISOString(),
      output: stdout
    });
  } catch (error: any) {
    console.error('❌ Error generando fixtures:', error);
    res.status(500).json({
      status: 'error',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.listen(PORT, () => {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚽ LSO Generator v1.0 - Gemini       ║');
  console.log('║   Solo Fútbol - GRATIS                 ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`   Health:   http://localhost:${PORT}/health`);
  console.log(`   Info:     http://localhost:${PORT}/`);
  console.log(`   Generate: POST http://localhost:${PORT}/generate`);
  console.log('');
  console.log('📋 Endpoints disponibles:');
  console.log('');
  console.log('  GET  /health     →  Health check');
  console.log('  GET  /           →  Información del servicio');
  console.log('  POST /generate   →  Generar fixtures');
  console.log('');
  console.log('💡 Para generar fixtures via HTTP:');
  console.log('   curl -X POST http://localhost:3004/generate');
  console.log('');
  console.log('🎁 API Key GRATIS en:');
  console.log('   https://aistudio.google.com/app/apikey');
  console.log('');
});
