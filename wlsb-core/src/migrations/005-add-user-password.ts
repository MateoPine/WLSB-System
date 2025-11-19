import { QueryInterface, DataTypes } from 'sequelize';
import { sequelize } from '../config/database';

export async function up(): Promise<void> {
  console.log('[Migration 005] Adding password column to users table...');
  
  const queryInterface: QueryInterface = sequelize.getQueryInterface();
  
  try {
    // Check if column already exists
    const tableDescription = await queryInterface.describeTable('users');
    
    if (tableDescription.password) {
      console.log('[Migration 005] ⚠️  Password column already exists, skipping...');
      return;
    }
    
    // Add password column
    await queryInterface.addColumn('users', 'password', {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: 'Hashed password for local authentication (fiscal/admin users)'
    });
    
    console.log('[Migration 005] ✅ Password column added successfully');
  } catch (error) {
    console.error('[Migration 005] ❌ Error:', error);
    throw error;
  }
}

export async function down(): Promise<void> {
  console.log('[Migration 005] Removing password column from users table...');
  
  const queryInterface: QueryInterface = sequelize.getQueryInterface();
  
  try {
    await queryInterface.removeColumn('users', 'password');
    console.log('[Migration 005] ✅ Password column removed');
  } catch (error) {
    console.error('[Migration 005] ❌ Error:', error);
    throw error;
  }
}
