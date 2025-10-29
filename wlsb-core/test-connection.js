// test-connection.js
const config = require('./src/config/env');
const mysql = require('mysql2/promise');

async function testMySQL() {
  console.log('Testing MySQL connection...');
  console.log('Config:', {
    host: config.mysql.host,
    port: config.mysql.port,
    user: config.mysql.user,
    database: config.mysql.database
  });
  
  try {
    const connection = await mysql.createConnection({
      host: config.mysql.host,
      port: config.mysql.port,
      user: config.mysql.user,
      password: config.mysql.password,
      database: config.mysql.database
    });
    
    console.log('✅ MySQL connection successful!');
    await connection.end();
  } catch (error) {
    console.error('❌ MySQL connection failed:', error.message);
  }
}

testMySQL();
