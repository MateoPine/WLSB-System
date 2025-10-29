const { testConnection } = require('../config/database');
const migration001 = require('./001-initial-schema');
const migration002 = require('./002-add-odds');

async function runMigrations() {
  try {
    await testConnection();
    
    console.log('[Migrations] Starting...');
    
    // Ejecutar migración 001
    await migration001.up();
    
    // Ejecutar migración 002
    await migration002.up();
    
    console.log('[Migrations] ✅ All migrations completed successfully');
    
    process.exit(0);
  } catch (error) {
    console.error('[Migrations] ❌ Failed:', error);
    process.exit(1);
  }
}

runMigrations();