const { testConnection } = require('../config/database');
const migration = require('./001-initial-schema');

async function runMigrations() {
  try {
    await testConnection();
    
    console.log('[Migrations] Starting...');
    await migration.up();
    console.log('[Migrations] ✅ Completed successfully');
    
    process.exit(0);
  } catch (error) {
    console.error('[Migrations] ❌ Failed:', error);
    process.exit(1);
  }
}

runMigrations();