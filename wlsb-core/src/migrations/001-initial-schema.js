const { sequelize } = require('../config/database');
const models = require('../models');

async function up() {
  console.log('[Migration] Creating tables...');
  
  try {
    await sequelize.sync({ force: false, alter: false });
    console.log('[Migration] ✅ All tables created successfully');
  } catch (error) {
    console.error('[Migration] ❌ Error creating tables:', error);
    throw error;
  }
}

async function down() {
  console.log('[Migration] Dropping all tables...');
  
  try {
    await sequelize.drop();
    console.log('[Migration] ✅ All tables dropped');
  } catch (error) {
    console.error('[Migration] ❌ Error dropping tables:', error);
    throw error;
  }
}

module.exports = { up, down };