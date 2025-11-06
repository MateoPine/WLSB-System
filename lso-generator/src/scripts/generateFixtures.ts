import 'dotenv/config';
import { FixtureGeneratorService } from '../services/fixtureGeneratorService';
import rabbitmqClient from '../config/rabbitmq';

/**
 * Script principal para generar fixtures de fútbol
 * Uso: npm run generate
 */
async function main() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚽ LSO Generator v1.0 - Gemini       ║');
  console.log('║   Solo Fútbol                          ║');
  console.log('╚════════════════════════════════════════╝\n');

  // Leer configuración de .env
  const apiKey = process.env.GEMINI_API_KEY;

  // Validar API key
  if (!apiKey) {
    console.error(`❌ Error: Falta la API key de Google AI Studio`);
    console.error(`\n💡 Solución:`);
    console.error(`   1. Obtén tu API key GRATIS en:`);
    console.error(`      https://aistudio.google.com/app/apikey`);
    console.error(`   2. Copia .env.example a .env:`);
    console.error(`      cp .env.example .env`);
    console.error(`   3. Edita .env y agrega tu API key:`);
    console.error(`      GEMINI_API_KEY=tu-key-aqui`);
    console.error(`   4. Vuelve a ejecutar: npm run generate\n`);
    process.exit(1);
  }

  const eventsCount = parseInt(process.env.EVENTS_PER_WEEK || '20', 10);
  const outputDir = process.env.OUTPUT_DIR || './generated';

  // Mostrar configuración
  console.log('⚙️  Configuración:');
  console.log(`   Provider: Google Gemini (GRATIS)`);
  console.log(`   Deporte: Solo Fútbol ⚽`);
  console.log(`   Partidos a generar: ${eventsCount}`);
  console.log(`   Directorio output: ${outputDir}`);
  console.log(`   API Key: ${apiKey.substring(0, 10)}...${apiKey.substring(apiKey.length - 4)}`);
  console.log('');

  // Crear servicio
  const service = new FixtureGeneratorService(apiKey, outputDir);

  try {
    // Generar y guardar fixtures
    console.log('⏳ Iniciando generación...\n');
    const { fixtures, filepath } = await service.generateAndSave(eventsCount);

    // Validar fixtures
    console.log('\n🔍 Validando fixtures...');
    const validation = service.validateFixtures(fixtures);

    if (validation.valid) {
      console.log('✅ Todas las validaciones pasaron correctamente');
    } else {
      console.log('❌ Se encontraron errores de validación:');
      validation.errors.forEach((error, index) => {
        console.log(`   ${index + 1}. ${error}`);
      });
    }

    // Mostrar warnings si existen
    if (validation.warnings.length > 0) {
      console.log('\n⚠️  Warnings:');
      validation.warnings.slice(0, 5).forEach((warning, index) => {
        console.log(`   ${index + 1}. ${warning}`);
      });
      if (validation.warnings.length > 5) {
        console.log(`   ... y ${validation.warnings.length - 5} warnings más`);
      }
    }

    // Estadísticas de odds
    console.log('\n📊 Estadísticas de Odds:');
    const stats = service.getOddsStatistics(fixtures);
    console.log(`   Total odds generados: ${stats.total}`);
    console.log(`   Odds mínimo: ${stats.min.toFixed(2)}`);
    console.log(`   Odds máximo: ${stats.max.toFixed(2)}`);
    console.log(`   Odds promedio: ${stats.avg.toFixed(2)}`);
    console.log(`   Odds mediano: ${stats.median.toFixed(2)}`);

    // Resumen final
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Generación Completada             ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📁 Archivo: ${filepath}`);
    console.log(`⚽ Total partidos: ${fixtures.fixtures.length}`);
    console.log(`📅 Período: ${new Date(fixtures.weekStart).toLocaleDateString()} - ${new Date(fixtures.weekEnd).toLocaleDateString()}`);
    console.log('');

    // Sugerencias
    console.log('💡 Próximos pasos:');
    console.log('   1. Revisa el archivo JSON generado');
    console.log('   2. Los fixtures se publicarán a RabbitMQ si está configurado');
    console.log('   3. Ejecuta los tests: npm test');
    console.log('');

    // Publicar a RabbitMQ si está configurado
    const rabbitmqUrl = process.env.RABBITMQ_URL;
    if (rabbitmqUrl) {
      try {
        console.log('\n📡 Publicando fixtures a RabbitMQ...');
        await rabbitmqClient.connect();
        await rabbitmqClient.publishFixtures(fixtures);
        await rabbitmqClient.disconnect();
      } catch (error) {
        console.warn('⚠️  No se pudo publicar a RabbitMQ (opcional):', error instanceof Error ? error.message : error);
      }
    } else {
      console.log('\n💡 RabbitMQ no configurado (opcional). Para publicar automáticamente:');
      console.log('   Agrega RABBITMQ_URL en .env');
    }

    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error durante la generación:');
    
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
      
      // Ayuda específica para errores comunes
      if (error.message.includes('API key')) {
        console.error('\n💡 Verifica que tu API key sea correcta en el archivo .env');
        console.error('   Obtén una gratis en: https://aistudio.google.com/app/apikey');
      } else if (error.message.includes('No JSON')) {
        console.error('\n💡 La respuesta de Gemini no contiene JSON válido. Intenta de nuevo.');
      } else if (error.message.includes('quota')) {
        console.error('\n💡 Has excedido el límite de la API (poco probable con Gemini Free).');
      }
      
      // Stack trace solo en modo desarrollo
      if (process.env.NODE_ENV === 'development') {
        console.error('\n📚 Stack trace:');
        console.error(error.stack);
      }
    } else {
      console.error('   Error desconocido:', error);
    }
    
    console.error('');
    
    // Cleanup RabbitMQ
    try {
      await rabbitmqClient.disconnect();
    } catch {}
    
    process.exit(1);
  }
}

// Ejecutar script
main();
