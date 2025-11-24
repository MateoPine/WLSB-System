import { sequelize } from '../config/database';
import { Odds } from '../models';

export async function up(): Promise<void> {
  console.log('[Migration 002] Creating odds table...');
  
  try {
    // Create the Odds table
    await Odds.sync({ force: false, alter: false });
    
    console.log('[Migration 002] ✅ Odds table created successfully');
  } catch (error) {
    console.error('[Migration 002] ❌ Error:', error);
    throw error;
  }
}

export async function down(): Promise<void> {
  console.log('[Migration 002] Dropping odds table...');
  
  try {
    await sequelize.getQueryInterface().dropTable('odds');
    console.log('[Migration 002] ✅ Odds table dropped');
  } catch (error) {
    console.error('[Migration 002] ❌ Error:', error);
    throw error;
  }
}
