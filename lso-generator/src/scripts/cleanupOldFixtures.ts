import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';

/**
 * Script to cleanup old fixture files (older than 2 weeks)
 * This prevents disk space issues and keeps only relevant data
 * 
 * Usage: npm run cleanup
 */
async function cleanupOldFixtures() {
  console.log('🧹 Starting cleanup of old fixtures...\n');

  const outputDir = process.env.OUTPUT_DIR || './generated';
  const retentionDays = parseInt(process.env.RETENTION_DAYS || '14', 10);
  const retentionMs = retentionDays * 24 * 60 * 60 * 1000;
  const now = Date.now();

  try {
    try {
      await fs.access(outputDir);
    } catch {
      console.log(`⚠️  Directory ${outputDir} does not exist. Nothing to clean.`);
      return;
    }

    const files = await fs.readdir(outputDir);
    const fixtureFiles = files.filter(f => 
      f.startsWith('fixtures-') && f.endsWith('.json')
    );

    if (fixtureFiles.length === 0) {
      console.log('ℹ️  No fixture files found.');
      return;
    }

    console.log(`📂 Found ${fixtureFiles.length} fixture file(s)`);
    console.log(`🕒 Retention policy: ${retentionDays} days\n`);

    let deletedCount = 0;
    let keptCount = 0;

    for (const file of fixtureFiles) {
      const filepath = path.join(outputDir, file);
      const stats = await fs.stat(filepath);
      const fileAge = now - stats.mtimeMs;
      const daysOld = Math.floor(fileAge / (24 * 60 * 60 * 1000));

      if (fileAge > retentionMs) {
        await fs.unlink(filepath);
        console.log(`🗑️  Deleted: ${file} (${daysOld} days old)`);
        deletedCount++;
      } else {
        console.log(`✅ Kept: ${file} (${daysOld} days old)`);
        keptCount++;
      }
    }

    console.log('\n╔════════════════════════════════════════╗');
    console.log('║   🧹 Cleanup Completed                ║');
    console.log('╚════════════════════════════════════════╝');
    console.log(`\n📊 Summary:`);
    console.log(`   Deleted: ${deletedCount} file(s)`);
    console.log(`   Kept: ${keptCount} file(s)`);
    console.log('');

  } catch (error) {
    console.error('❌ Error during cleanup:', error);
    process.exit(1);
  }
}

cleanupOldFixtures()
  .then(() => {
    console.log('✨ Cleanup process finished successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Fatal error:', error);
    process.exit(1);
  });
