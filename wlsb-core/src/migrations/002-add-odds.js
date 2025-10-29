const { sequelize } = require('../config/database');
const { Odds } = require('../models');

async function up() {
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

async function down() {
  console.log('[Migration 002] Dropping odds table...');
  
  try {
    await sequelize.getQueryInterface().dropTable('odds');
    console.log('[Migration 002] ✅ Odds table dropped');
  } catch (error) {
    console.error('[Migration 002] ❌ Error:', error);
    throw error;
  }
}

module.exports = { up, down };