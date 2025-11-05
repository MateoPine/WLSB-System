import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import pipelineService from '../services/pipelineService';
import jwsService from '../services/jwsService';

/**
 * Script específico para procesar odds updates
 * Busca automáticamente el archivo odds-update-*.json más reciente
 */
async function processOddsUpdate() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🔄 LSO Adapter - Odds Updates       ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // Buscar archivo odds-update más reciente
    const generatedDir = path.resolve('./generated');
    const files = await fs.readdir(generatedDir);
    const oddsFiles = files.filter((f) => f.startsWith('odds-update-') && f.endsWith('.json'));

    if (oddsFiles.length === 0) {
      console.error('❌ No se encontraron archivos odds-update-*.json en ./generated/');
      console.error('\n💡 Solución:');
      console.error('   1. Copia odds updates del Generator:');
      console.error('      cp ../lso-generator/generated/odds-update-*.json ./generated/');
      console.error('   2. O inicia el Generator updater:');
      console.error('      cd ../lso-generator && npm run start-odds-updater');
      process.exit(1);
    }

    // Obtener el más reciente
    const filesWithStats = await Promise.all(
      oddsFiles.map(async (f) => {
        const filePath = path.join(generatedDir, f);
        const stats = await fs.stat(filePath);
        return { file: f, mtime: stats.mtime, path: filePath };
      })
    );

    filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const latestFile = filesWithStats[0];

    console.log(`📁 Archivo: ${latestFile.file}\n`);

    // Leer archivo
    const content = await fs.readFile(latestFile.path, 'utf-8');
    const data = JSON.parse(content);

    // Validar que sea odds update
    if (data.type !== 'odds_update') {
      console.error('❌ El archivo no es un odds update');
      process.exit(1);
    }

    console.log('📊 Contenido:');
    console.log(`   Update #: ${data.updateNumber}`);
    console.log(`   Partidos live: ${data.liveMatchesCount}`);
    console.log(`   Odds: ${data.odds.length}`);

    // Inicializar JWS
    await jwsService.initialize();

    // Procesar con el pipeline
    const result = await pipelineService.process(data);

    if (!result.valid) {
      console.error('\n❌ Pipeline falló:');
      result.errors.forEach((err) => console.error(`   - ${err}`));
      process.exit(1);
    }

    // Firmar payload
    console.log('\n🔐 Firmando con JWS...');
    const payload = {
      events: result.events,
      odds: result.odds,
      metadata: {
        source: 'lso-adapter',
        processedAt: new Date().toISOString(),
        totalEvents: result.events.length,
        totalOdds: result.odds.length,
      },
    };

    const jws = await jwsService.sign(payload);

    // Guardar
    const outputDir = path.resolve('./output');
    await fs.mkdir(outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('.')[0];
    const outputFilename = `signed-odds-update-${timestamp}.json`;
    const outputPath = path.join(outputDir, outputFilename);

    const output = {
      jws,
      payload,
      metadata: {
        signedAt: new Date().toISOString(),
        algorithm: 'RS256',
        keyId: jwsService.getKeyInfo().keyId,
      },
    };

    await fs.writeFile(outputPath, JSON.stringify(output, null, 2), 'utf-8');

    console.log(`💾 Guardado: ${outputFilename}`);
    console.log('\n✅ Procesamiento completado\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error:', error);
    process.exit(1);
  }
}

processOddsUpdate();