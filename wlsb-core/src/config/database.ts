import { Sequelize } from 'sequelize';
import config from './env';

const sequelize = new Sequelize(
  config.mysql.database,
  config.mysql.user,
  config.mysql.password,
  {
    host: config.mysql.host,
    port: config.mysql.port,
    dialect: 'mysql',
    logging: config.nodeEnv === 'test' ? false : console.log,
    pool: {
      max: 50,
      min: 10,
      acquire: 30000,
      idle: 10000
    }
  }
);

async function testConnection(): Promise<void> {
  try {
    await sequelize.authenticate();
    if (config.nodeEnv !== 'test') {
      console.log('[MySQL] Connection established successfully');
    }
  } catch (error) {
    console.error('[MySQL] Unable to connect:', (error as Error).message);
    throw error;
  }
}

export { sequelize, testConnection };
