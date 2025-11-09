import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import redisClient from '../config/redis';
import jwsService from '../services/jwsService';
import pipelineService from '../services/pipelineService';
import { SignedPayload } from '../types/InternalTypes';

/**
 * Script to process fixtures from the Generator
 * Usage: npm run process-fixtures [file.json]
 */
async function processFixtures() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚙️  LSO Adapter - Processor          ║');
  console.log('║   Pipeline + JWS Signing               ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    console.log('🚀 Initializing services...');
    await redisClient.connect();
    await jwsService.initialize();
    console.log('✅ Services initialized\n');

    const inputFile = process.argv[2];
    let inputPath: string;

    if (inputFile) {
      inputPath = path.resolve(inputFile);
    } else {
      const generatedDir = path.resolve('./generated');
      const files = await fs.readdir(generatedDir);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));

      if (jsonFiles.length === 0) {
        console.error('❌ No JSON files found in ./generated/');
        console.error('\n💡 Fix:');
        console.error('   1. Generate fixtures with lso-generator');
        console.error('   2. Copy the file to ./generated/');
        console.error('   3. Or specify the file: npm run process-fixtures file.json');
        process.exit(1);
      }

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

    console.log(`📁 Input file: ${inputPath}`);

    console.log('📖 Reading fixtures...');
    const fileContent = await fs.readFile(inputPath, 'utf-8');
    const data = JSON.parse(fileContent);
    console.log('✅ File read successfully\n');

    const result = await pipelineService.process(data);

    if (!result.valid) {
      console.error('\n❌ Pipeline failed:');
      result.errors.forEach((error, index) => {
        console.error(`   ${index + 1}. ${error}`);
      });
      process.exit(1);
    }

    if (result.warnings.length > 0) {
      console.log('\n⚠️  Warnings:');
      result.warnings.forEach((warning, index) => {
        console.log(`   ${index + 1}. ${warning}`);
      });
    }

    if (result.events.length === 0) {
      console.log('\n⚠️  No new events to process');
      await redisClient.disconnect();
      process.exit(0);
    }

    console.log('\n4️⃣  Preparing payload for JWS signing...');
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

    console.log('5️⃣  Signing with JWS (RS256)...');
    const jws = await jwsService.sign(payload);
    console.log('✅ JWS generated');
    console.log(`   Length: ${jws.length} characters`);

    const parts = jws.split('.');
    console.log(`   Header: ${parts[0].substring(0, 30)}...`);
    console.log(`   Payload: ${parts[1].substring(0, 30)}...`);
    console.log(`   Signature: ${parts[2].substring(0, 30)}...`);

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
    console.log(`\n💾 Result saved: ${outputFile}`);

    console.log('\n6️⃣  Verifying signature (test)...');
    const verified = await jwsService.verify(jws);
    console.log('✅ Signature verified successfully');
    console.log(`   Issuer: ${verified.iss}`);
    console.log(`   JWT ID: ${verified.jti}`);
    console.log(`   Issued at: ${new Date(verified.iat * 1000).toISOString()}`);
    console.log(`   Expires at: ${new Date(verified.exp * 1000).toISOString()}`);

    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Processing Completed              ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📊 Summary:`);
    console.log(`   Input: ${result.stats.totalInput} events`);
    console.log(`   Duplicates removed: ${result.stats.duplicatesRemoved}`);
    console.log(`   Events processed: ${result.stats.validEvents}`);
    console.log(`   Odds processed: ${result.stats.totalOdds}`);
    console.log(`   Output file: ${outputFile}`);
    console.log('');

    console.log('💡 Next steps:');
    console.log('   1. The JWS is ready to publish to RabbitMQ (Day 8)');
    console.log('   2. Check the JWKS endpoint: http://localhost:3001/.well-known/jwks.json');
    console.log('   3. Core can verify the signature using the JWKS');
    console.log('');

    await redisClient.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error during processing:');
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

processFixtures();
