import 'dotenv/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import pipelineService from '../services/pipelineService';
import jwsService from '../services/jwsService';

/**
 * Script to process odds updates
 * Automatically finds the most recent odds-update-*.json file
 */
async function processOddsUpdate() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🔄 LSO Adapter - Odds Updates       ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // Find latest odds-update file
    const generatedDir = path.resolve('./generated');
    const files = await fs.readdir(generatedDir);
    const oddsFiles = files.filter((f) => f.startsWith('odds-update-') && f.endsWith('.json'));

    if (oddsFiles.length === 0) {
      console.error('❌ No odds-update-*.json files found in ./generated/');
      console.error('\n💡 Fix:');
      console.error('   1. Copy odds updates from the Generator:');
      console.error('      cp ../lso-generator/generated/odds-update-*.json ./generated/');
      console.error('   2. Or start the Generator updater:');
      console.error('      cd ../lso-generator && npm run start-odds-updater');
      process.exit(1);
    }

    // Get the most recent
    const filesWithStats = await Promise.all(
      oddsFiles.map(async (f) => {
        const filePath = path.join(generatedDir, f);
        const stats = await fs.stat(filePath);
        return { file: f, mtime: stats.mtime, path: filePath };
      })
    );

    filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const latestFile = filesWithStats[0];

    console.log(`📁 File: ${latestFile.file}\n`);

    // Read file
    const content = await fs.readFile(latestFile.path, 'utf-8');
    const data = JSON.parse(content);

    // Validate it's an odds update
    if (data.type !== 'odds_update') {
      console.error('❌ File is not an odds update');
      process.exit(1);
    }

    console.log('📊 Content:');
    console.log(`   Update #: ${data.updateNumber}`);
    console.log(`   Live matches: ${data.liveMatchesCount}`);
    console.log(`   Odds: ${data.odds.length}`);

    // Initialize JWS
    await jwsService.initialize();

    // Process with pipeline
    const result = await pipelineService.process(data);

    if (!result.valid) {
      console.error('\n❌ Pipeline failed:');
      result.errors.forEach((err) => console.error(`   - ${err}`));
      process.exit(1);
    }

    // Sign payload
    console.log('\n🔐 Signing with JWS...');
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

    // Save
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

    console.log(`💾 Saved: ${outputFilename}`);
    console.log('\n✅ Processing completed\n');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error:', error);
    process.exit(1);
  }
}

processOddsUpdate();