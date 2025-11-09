import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import rabbitmqClient from '../config/rabbitmq';
import publisherService from '../services/publisherService';

/**
 * Script to publish fixtures to RabbitMQ
 * Usage: npm run publish-to-queue [file.json]
 */
async function publishToQueue() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   📡 RabbitMQ Publisher                ║');
  console.log('║   LSO Adapter → Queue                  ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await rabbitmqClient.connect();

    const inputFile = process.argv[2];
    let inputPath: string;

    if (inputFile) {
      inputPath = path.resolve(inputFile);
    } else {
      const outputDir = path.resolve('./output');
      const files = await fs.readdir(outputDir);
      const jsonFiles = files.filter((f) => f.startsWith('signed-') && f.endsWith('.json'));

      if (jsonFiles.length === 0) {
        console.error('❌ No signed files found in ./output/');
        console.error('\n💡 Fix:');
        console.error('   1. Process fixtures: npm run process-fixtures');
        console.error('   2. Or specify a file: npm run publish-to-queue ./output/signed-XXX.json');
        process.exit(1);
      }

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

    console.log(`📁 File: ${inputPath}\n`);

    const fileContent = await fs.readFile(inputPath, 'utf-8');
    const data = JSON.parse(fileContent);

    if (!data.jws || !data.payload) {
      console.error('❌ Invalid file: must contain jws and payload');
      process.exit(1);
    }

    const { jws, payload, metadata } = data;

    console.log('📊 File content:');
    console.log(`   Events: ${payload.events.length}`);
    console.log(`   Odds: ${payload.odds.length}`);
    console.log(`   Algorithm: ${metadata.algorithm}`);
    console.log(`   Signed at: ${new Date(metadata.signedAt).toLocaleString()}`);

    if (payload.events.length === 0 && payload.odds.length === 0) {
      console.log('\n⚠️  No data to publish');
      await rabbitmqClient.disconnect();
      process.exit(0);
    }

    const result = await publisherService.publishAll(
      payload.events,
      payload.odds
    );

    console.log('\n📊 Queue statistics:');
    const stats = await publisherService.getQueueStats();
    if (stats) {
      console.log(`   Queue: ${stats.queue}`);
      console.log(`   Messages in queue: ${stats.messageCount}`);
      console.log(`   Consumers: ${stats.consumerCount}`);
    }

    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Publish Successful                ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📈 Summary:`);
    console.log(`   Events published: ${result.eventsPublished}`);
    console.log(`   Odds published: ${result.oddsPublished}`);
    console.log(`   Total messages: ${result.total}`);
    console.log('');

    console.log('💡 Next steps:');
    console.log('   1. Messages are in the lso.incoming.queue');
    console.log('   2. Core Workers (Day 9) will consume and process them');
    console.log('   3. For odds updates: npm run start-odds-updater');
    console.log('');

    await rabbitmqClient.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error during publish:');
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

// Run
publishToQueue();
