import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import rabbitmqClient from '../config/rabbitmq';
import publisherService from '../services/publisherService';

/**
 * Script para publicar fixtures a RabbitMQ
 * Uso: npm run publish-to-queue [archivo.json]
 */
async function publishToQueue() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   📡 RabbitMQ Publisher                ║');
  console.log('║   LSO Adapter → Queue                  ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // 1. Conectar a RabbitMQ
    await rabbitmqClient.connect();

    // 2. Determinar archivo de entrada
    const inputFile = process.argv[2];
    let inputPath: string;

    if (inputFile) {
      inputPath = path.resolve(inputFile);
    } else {
      // Buscar el archivo más reciente en ./output
      const outputDir = path.resolve('./output');
      const files = await fs.readdir(outputDir);
      const jsonFiles = files.filter((f) => f.startsWith('signed-') && f.endsWith('.json'));

      if (jsonFiles.length === 0) {
        console.error('❌ No se encontraron archivos firmados en ./output/');
        console.error('\n💡 Solución:');
        console.error('   1. Procesa fixtures: npm run process-fixtures');
        console.error('   2. O especifica archivo: npm run publish-to-queue ./output/signed-XXX.json');
        process.exit(1);
      }

      // Ordenar por fecha (más reciente primero)
      const filesWithStats = await Promise.all(
        jsonFiles.map(async (f) => {
          const filePath = path.join(outputDir, f);
          const stats = await fs.stat(filePath);
          return { file: f, mtime: stats.mtime };
        })
      );

      filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
      inputPath = path.join(outputDir, filesWithStats[0].file);
    }

    console.log(`📁 Archivo: ${inputPath}\n`);

    // 3. Leer archivo firmado
    const fileContent = await fs.readFile(inputPath, 'utf-8');
    const data = JSON.parse(fileContent);

    // Validar estructura
    if (!data.jws || !data.payload) {
      console.error('❌ Archivo inválido: debe contener jws y payload');
      process.exit(1);
    }

    const { jws, payload, metadata } = data;

    console.log('📊 Contenido del archivo:');
    console.log(`   Eventos: ${payload.events.length}`);
    console.log(`   Odds: ${payload.odds.length}`);
    console.log(`   Algoritmo: ${metadata.algorithm}`);
    console.log(`   Firmado: ${new Date(metadata.signedAt).toLocaleString()}`);

    // 4. Verificar que hay datos para publicar
    if (payload.events.length === 0 && payload.odds.length === 0) {
      console.log('\n⚠️  No hay datos para publicar');
      await rabbitmqClient.disconnect();
      process.exit(0);
    }

    // 5. Publicar a RabbitMQ (ahora sin JWS, se firma individualmente)
    const result = await publisherService.publishAll(
      payload.events,
      payload.odds
    );

    // 6. Verificar queue stats
    console.log('\n📊 Estadísticas de la cola:');
    const stats = await publisherService.getQueueStats();
    if (stats) {
      console.log(`   Queue: ${stats.queue}`);
      console.log(`   Mensajes en cola: ${stats.messageCount}`);
      console.log(`   Consumidores: ${stats.consumerCount}`);
    }

    // 7. Resumen final
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Publicación Exitosa               ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📈 Resumen:`);
    console.log(`   Eventos publicados: ${result.eventsPublished}`);
    console.log(`   Odds publicados: ${result.oddsPublished}`);
    console.log(`   Total mensajes: ${result.total}`);
    console.log('');

    console.log('💡 Próximos pasos:');
    console.log('   1. Los mensajes están en la cola lso.incoming.queue');
    console.log('   2. Core Workers (Día 9) los consumirá y procesará');
    console.log('   3. Para odds updates: npm run start-odds-updater');
    console.log('');

    await rabbitmqClient.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error durante la publicación:');
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
      if (process.env.NODE_ENV === 'development') {
        console.error('\n📚 Stack trace:');
        console.error(error.stack);
      }
    }

    await rabbitmqClient.disconnect();
    process.exit(1);
  }
}

// Ejecutar
publishToQueue();
