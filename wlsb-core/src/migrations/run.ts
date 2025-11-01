import { testConnection } from '../config/database';
import * as migration001 from './001-initial-schema';
import * as migration002 from './002-add-odds';

async function runMigrations(): Promise<void> {
  try {
    await testConnection();
    
    console.log('[Migrations] Starting...');
   
    await migration001.up();
    
    await migration002.up();
    
    console.log('[Migrations] ✅ All migrations completed successfully');
    
    process.exit(0);
  } catch (error) {
    console.error('[Migrations] ❌ Failed:', error);
    process.exit(1);
  }
}

runMigrations();
