import { sequelize } from '../config/database';
import '../models';

export async function up(): Promise<void> {
  console.log('[Migration] Creating tables...');
  
  try {
    await sequelize.sync({ force: false, alter: false });
    console.log('[Migration] ✅ All tables created successfully');
  } catch (error) {
    console.error('[Migration] ❌ Error creating tables:', error);
    throw error;
  }
}

export async function down(): Promise<void> {
  console.log('[Migration] Dropping all tables...');
  
  try {
    await sequelize.drop();
    console.log('[Migration] ✅ All tables dropped');
  } catch (error) {
    console.error('[Migration] ❌ Error dropping tables:', error);
    throw error;
  }
}
