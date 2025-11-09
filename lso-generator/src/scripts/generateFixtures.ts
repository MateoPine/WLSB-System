import 'dotenv/config';
import { FixtureGeneratorService } from '../services/fixtureGeneratorService';
import rabbitmqClient from '../config/rabbitmq';

/**
 * Main script to generate football fixtures
 * Usage: npm run generate
 */
async function main() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⚽ LSO Generator v1.0 - Gemini       ║');
  console.log('╚════════════════════════════════════════╝\n');

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error(`❌ Error: Missing Google AI Studio API key`);
    console.error(`\n💡 How to fix:`);
    console.error(`   1. Get a FREE API key at:`);
    console.error(`      https://aistudio.google.com/app/apikey`);
    console.error(`   2. Copy .env.example to .env:`);
    console.error(`      cp .env.example .env`);
    console.error(`   3. Edit .env and add your API key:`);
    console.error(`      GEMINI_API_KEY=your-key-here`);
    console.error(`   4. Run again: npm run generate\n`);
    process.exit(1);
  }

  const eventsCount = parseInt(process.env.EVENTS_PER_WEEK || '20', 10);
  const outputDir = process.env.OUTPUT_DIR || './generated';

  console.log('⚙️  Configuration:');
  console.log(`   Provider: Google Gemini (FREE)`);
  console.log(`   Matches to generate: ${eventsCount}`);
  console.log(`   Output directory: ${outputDir}`);
  console.log(`   API Key: ${apiKey.substring(0, 10)}...${apiKey.substring(apiKey.length - 4)}`);
  console.log('');

  const service = new FixtureGeneratorService(apiKey, outputDir);

  try {
    console.log('⏳ Starting generation...\n');
    const { fixtures, filepath } = await service.generateAndSave(eventsCount);

    console.log('\n🔍 Validating fixtures...');
    const validation = service.validateFixtures(fixtures);

    if (validation.valid) {
      console.log('✅ All validations passed successfully');
    } else {
      console.log('❌ Validation errors found:');
      validation.errors.forEach((error, index) => {
        console.log(`   ${index + 1}. ${error}`);
      });
    }

    if (validation.warnings.length > 0) {
      console.log('\n⚠️  Warnings:');
      validation.warnings.slice(0, 5).forEach((warning, index) => {
        console.log(`   ${index + 1}. ${warning}`);
      });
      if (validation.warnings.length > 5) {
        console.log(`   ... and ${validation.warnings.length - 5} more warnings`);
      }
    }

    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   ✨ Generation Completed             ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📁 File: ${filepath}`);
    console.log(`⚽ Total matches: ${fixtures.fixtures.length}`);
    console.log(`📅 Period: ${new Date(fixtures.weekStart).toLocaleDateString()} - ${new Date(fixtures.weekEnd).toLocaleDateString()}`);
    console.log('');

    const rabbitmqUrl = process.env.RABBITMQ_URL;
    if (rabbitmqUrl) {
      try {
        console.log('\n📡 Publishing fixtures to RabbitMQ...');
        await rabbitmqClient.connect();
        await rabbitmqClient.publishFixtures(fixtures);
        await rabbitmqClient.disconnect();
      } catch (error) {
        console.warn('⚠️  Could not publish to RabbitMQ (optional):', error instanceof Error ? error.message : error);
      }
    } else {
      console.log('\n💡 RabbitMQ not configured (optional). To publish automatically:');
      console.log('   Add RABBITMQ_URL to .env');
    }

    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error during generation:');
    
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
      
      if (error.message.includes('API key')) {
        console.error('\n💡 Verify your API key in the .env file');
        console.error('   Get a free one at: https://aistudio.google.com/app/apikey');
      } else if (error.message.includes('No JSON')) {
        console.error('\n💡 Gemini response did not contain valid JSON. Try again.');
      } else if (error.message.includes('quota')) {
        console.error('\n💡 You may have exceeded the API quota.');
      }
      
      // Stack trace only in development
      if (process.env.NODE_ENV === 'development') {
        console.error('\n📚 Stack trace:');
        console.error(error.stack);
      }
    } else {
      console.error('   Unknown error:', error);
    }
    
    console.error('');
    
    try {
      await rabbitmqClient.disconnect();
    } catch {}
    
    process.exit(1);
  }
}

main();
