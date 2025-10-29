const express = require('express');
const { sequelize } = require('../config/database');
const { getMongoDb } = require('../config/mongodb');

const router = express.Router();

router.get('/health', async (req, res) => {
  const checks = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    service: 'wlsb-core',
    dependencies: {}
  };
  
  // Check MySQL
  try {
    await sequelize.authenticate();
    checks.dependencies.mysql = 'ok';
  } catch (error) {
    checks.dependencies.mysql = 'error';
    checks.status = 'unhealthy';
    console.error('[Health] MySQL check failed:', error.message);
  }
  
  // Check MongoDB
  try {
    const db = await getMongoDb();
    await db.admin().ping();
    checks.dependencies.mongodb = 'ok';
  } catch (error) {
    checks.dependencies.mongodb = 'error';
    checks.status = 'degraded';
    console.error('[Health] MongoDB check failed:', error.message);
  }
  
  const statusCode = checks.status === 'ok' ? 200 : 
                     checks.status === 'degraded' ? 200 : 503;
  
  res.status(statusCode).json(checks);
});

module.exports = router;