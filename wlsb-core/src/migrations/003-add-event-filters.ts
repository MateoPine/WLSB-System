import { sequelize } from '../config/database';
import { EventFilter } from '../models/EventFilter';

export async function up(): Promise<void> {
  console.log('[Migration 003] Creating event_filters table...');
  
  try {
    // Create the EventFilter table
    await EventFilter.sync({ force: false, alter: false });
    
    console.log('[Migration 003] ✅ event_filters table created successfully');
  } catch (error) {
    console.error('[Migration 003] ❌ Error:', error);
    throw error;
  }
}

export async function down(): Promise<void> {
  console.log('[Migration 003] Dropping event_filters table...');
  
  try {
    await sequelize.getQueryInterface().dropTable('event_filters');
    console.log('[Migration 003] ✅ event_filters table dropped');
  } catch (error) {
    console.error('[Migration 003] ❌ Error:', error);
    throw error;
  }
}
