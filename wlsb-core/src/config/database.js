const { Sequelize } = require('sequelize');
const config = require('./env');

const sequelize = new Sequelize(
  config.mysql.database,
  config.mysql.user,
  config.mysql.password,
  {
    host: config.mysql.host,
    port: config.mysql.port,
    dialect: 'mysql',
    logging: config.nodeEnv === 'test' ? false : console.log, // ← Sin logs en tests
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000
    }
  }
);

async function testConnection() {
  try {
    await sequelize.authenticate();
    if (config.nodeEnv !== 'test') {
      console.log('[MySQL] Connection established successfully');
    }
  } catch (error) {
    console.error('[MySQL] Unable to connect:', error.message);
    throw error;
  }
}

module.exports = { sequelize, testConnection };