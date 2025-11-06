import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import redisClient from '../config/redis';
import jwsService from '../services/jwsService';
import pipelineService from '../services/pipelineService';
import { SignedPayload } from '../types';

/**
 * Script para procesar fixtures del Generator
 * Uso: npm run process-fixtures [archivo.json]
 */
async function processFixtures() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚙️  LSO Adapter - Processor          ║');
  console.log('║   Pipeline + JWS Signing               ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // 1. Inicializar servicios
    console.log('🚀 Inicializando servicios...');
    await redisClient.connect();
    await jwsService.initialize();
    console.log('✅ Servicios inicializados\n');

    // 2. Determinar archivo de entrada
    const inputFile = process.argv[2];
    let inputPath: string;

    if (inputFile) {
      inputPath = path.resolve(inputFile);
    } else {
      // Buscar el archivo más reciente en ./generated
      const generatedDir = path.resolve('./generated');
      const files = await fs.readdir(generatedDir);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));

      if (jsonFiles.length === 0) {
        console.error('❌ No se encontraron archivos JSON en ./generated/');
        console.error('\n💡 Solución:');
        console.error('   1. Genera fixtures con lso-generator');
        console.error('   2. Copia el archivo a ./generated/');
        console.error('   3. O especifica el archivo: npm run process-fixtures archivo.json');
        process.exit(1);
      }

      // Ordenar por fecha de modificación (más reciente primero)
      const filesWithStats = await Promise.all(
        jsonFiles.map(async (f) => {
          const filePath = path.join(generatedDir, f);
          const stats = await fs.stat(filePath);
          return { file: f, mtime: stats.mtime };
        })
      );

      filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
      inputPath = path.join(generatedDir, filesWithStats[0].file);
    }

    console.log(`📁 Archivo de entrada: ${inputPath}`);

    // 3. Leer archivo
    console.log('📖 Leyendo fixtures...');
    const fileContent = await fs.readFile(inputPath, 'utf-8');
    const data = JSON.parse(fileContent);
    console.log('✅ Archivo leído correctamente\n');

    // 4. Procesar con pipeline
    const result = await pipelineService.process(data);

    if (!result.valid) {
      console.error('\n❌ Pipeline falló:');
      result.errors.forEach((error, index) => {
        console.error(`   ${index + 1}. ${error}`);
      });
      process.exit(1);
    }

    // Mostrar warnings si existen
    if (result.warnings.length > 0) {
      console.log('\n⚠️  Warnings:');
      result.warnings.forEach((warning, index) => {
        console.log(`   ${index + 1}. ${warning}`);
      });
    }

    // Si no hay eventos para procesar
    if (result.events.length === 0) {
      console.log('\n⚠️  No hay eventos nuevos para procesar');
      await redisClient.disconnect();
      process.exit(0);
    }

    // 5. Crear payload para firmar
    console.log('\n4️⃣  Preparando payload para firma JWS...');
    const payload: SignedPayload = {
      events: result.events,
      odds: result.odds,
      metadata: {
        source: 'lso-adapter',
        processedAt: new Date().toISOString(),
        totalEvents: result.events.length,
        totalOdds: result.odds.length,
      },
    };

    // 6. Firmar con JWS
    console.log('5️⃣  Firmando con JWS (RS256)...');
    const jws = await jwsService.sign(payload);
    console.log('✅ JWS generado');
    console.log(`   Longitud: ${jws.length} caracteres`);

    // Mostrar extracto del JWS
    const parts = jws.split('.');
    console.log(`   Header: ${parts[0].substring(0, 30)}...`);
    console.log(`   Payload: ${parts[1].substring(0, 30)}...`);
    console.log(`   Signature: ${parts[2].substring(0, 30)}...`);

    // 7. Guardar resultado
    const outputDir = path.resolve('./output');
    await fs.mkdir(outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('.')[0];
    const outputFile = path.join(outputDir, `signed-${timestamp}.json`);

    const output = {
      jws,
      payload: payload,
      metadata: {
        signedAt: new Date().toISOString(),
        algorithm: 'RS256',
        keyId: jwsService.getKeyInfo().keyId,
        stats: result.stats,
      },
    };

    await fs.writeFile(outputFile, JSON.stringify(output, null, 2), 'utf-8');
    console.log(`\n💾 Resultado guardado: ${outputFile}`);

    // 8. Verificar firma (test)
    console.log('\n6️⃣  Verificando firma (test)...');
    const verified = await jwsService.verify(jws);
    console.log('✅ Firma verificada correctamente');
    console.log(`   Issuer: ${verified.iss}`);
    console.log(`   JWT ID: ${verified.jti}`);
    console.log(`   Issued at: ${new Date(verified.iat * 1000).toISOString()}`);
    console.log(`   Expires at: ${new Date(verified.exp * 1000).toISOString()}`);

    // Resumen final
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Procesamiento Completado          ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📊 Resumen:`);
    console.log(`   Input: ${result.stats.totalInput} eventos`);
    console.log(`   Duplicados removidos: ${result.stats.duplicatesRemoved}`);
    console.log(`   Eventos procesados: ${result.stats.validEvents}`);
    console.log(`   Odds procesados: ${result.stats.totalOdds}`);
    console.log(`   Archivo de salida: ${outputFile}`);
    console.log('');

    console.log('💡 Próximos pasos:');
    console.log('   1. El JWS está listo para publicar a RabbitMQ (Día 8)');
    console.log('   2. Verifica el endpoint JWKS: http://localhost:3001/.well-known/jwks.json');
    console.log('   3. Core puede verificar la firma usando el JWKS');
    console.log('');

    await redisClient.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error durante el procesamiento:');
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
      if (process.env.NODE_ENV === 'development') {
        console.error('\n📚 Stack trace:');
        console.error(error.stack);
      }
    }
    
    await redisClient.disconnect();
    process.exit(1);
  }
}

// Ejecutar
processFixtures();
