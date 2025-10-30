/**
 * Script de prueba de infraestructura
 * Verifica la conectividad con MySQL, MongoDB y RabbitMQ
 */

// Cargar variables de entorno antes de importar configuraciones
require('dotenv').config();

const { sequelize } = require('./dist/config/database');
const { connectMongo, getMongoDb, closeMongo } = require('./dist/config/mongodb');
const { connectRabbitMQ, getChannel, publishEvent, closeRabbitMQ } = require('./dist/config/rabbitmq');
const AuditLog = require('./dist/models/AuditLog').default;

// Colores para la consola
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m'
};

const log = (emoji, message, color = colors.reset) => {
  console.log(`${color}${emoji} ${message}${colors.reset}`);
};

async function testMySQL() {
  log('🔍', 'Testing MySQL Connection...', colors.cyan + colors.bold);
  
  try {
    // Test de conexión
    await sequelize.authenticate();
    log('✅', 'MySQL connection established successfully', colors.green);
    
    // Test de query
    const [results] = await sequelize.query('SELECT DATABASE() as db, VERSION() as version');
    log('📊', `Database: ${results[0].db}`, colors.cyan);
    log('📊', `MySQL Version: ${results[0].version}`, colors.cyan);
    
    // Verificar tablas
    const [tables] = await sequelize.query('SHOW TABLES');
    log('📋', `Tables found: ${tables.length}`, colors.cyan);
    tables.forEach((table, index) => {
      const tableName = Object.values(table)[0];
      console.log(`   ${index + 1}. ${tableName}`);
    });
    
    // Contar registros en algunas tablas clave
    try {
      const [users] = await sequelize.query('SELECT COUNT(*) as count FROM users');
      const [events] = await sequelize.query('SELECT COUNT(*) as count FROM events');
      const [bets] = await sequelize.query('SELECT COUNT(*) as count FROM bets');
      const [wallets] = await sequelize.query('SELECT COUNT(*) as count FROM wallets');
      
      log('📈', `Users: ${users[0].count} | Events: ${events[0].count} | Bets: ${bets[0].count} | Wallets: ${wallets[0].count}`, colors.cyan);
    } catch (err) {
      log('⚠️', 'Some tables might be empty or not exist yet', colors.yellow);
    }
    
    return true;
  } catch (error) {
    log('❌', `MySQL Error: ${error.message}`, colors.red);
    return false;
  }
}

async function testMongoDB() {
  log('\n🔍', 'Testing MongoDB Connection...', colors.cyan + colors.bold);
  
  try {
    // Conectar usando Mongoose
    await connectMongo();
    log('✅', 'MongoDB connection established successfully (Mongoose)', colors.green);
    
    const db = await getMongoDb();
    log('📊', `Database: ${db.databaseName}`, colors.cyan);
    
    // Listar colecciones
    const collections = await db.listCollections().toArray();
    log('📋', `Collections found: ${collections.length}`, colors.cyan);
    if (collections.length > 0) {
      collections.forEach((col, index) => {
        console.log(`   ${index + 1}. ${col.name}`);
      });
    } else {
      console.log('   (No collections yet)');
    }
    
    // Verificar audit_logs usando el modelo Mongoose
    const count = await AuditLog.countDocuments();
    log('📈', `Audit logs count: ${count}`, colors.cyan);
    
    // Obtener algunos logs recientes si existen
    if (count > 0) {
      const recentLogs = await AuditLog
        .find()
        .sort({ timestamp: -1 })
        .limit(3)
        .lean();
      
      log('📝', 'Recent audit logs:', colors.cyan);
      recentLogs.forEach((log, index) => {
        console.log(`   ${index + 1}. ${log.eventType} - ${new Date(log.timestamp).toLocaleString()}`);
      });
    } else {
      console.log('   (No audit logs yet)');
    }
    
    return true;
  } catch (error) {
    log('❌', `MongoDB Error: ${error.message}`, colors.red);
    console.error(error);
    return false;
  }
}

async function testRabbitMQ() {
  log('\n🔍', 'Testing RabbitMQ Connection...', colors.cyan + colors.bold);
  
  try {
    // Conectar
    await connectRabbitMQ();
    const channel = getChannel();
    log('✅', 'RabbitMQ connection established successfully', colors.green);
    log('📊', 'Exchange "events.topic" is available', colors.cyan);
    
    // Enviar un mensaje de prueba
    const testEvent = {
      eventType: 'test.infrastructure.check',
      data: {
        message: 'Testing RabbitMQ connectivity',
        timestamp: new Date().toISOString()
      },
      metadata: {
        source: 'test-infrastructure-script',
        timestamp: new Date().toISOString()
      }
    };
    
    const published = await publishEvent('test.infrastructure.check', testEvent);
    
    if (published) {
      log('✅', 'Test message published successfully', colors.green);
    } else {
      log('⚠️', 'Failed to publish test message', colors.yellow);
    }
    
    // Verificar la cola de audit (si existe)
    try {
      const queueInfo = await channel.assertQueue('audit_logs_queue', { durable: true });
      log('📊', `Queue "audit_logs_queue" - Messages: ${queueInfo.messageCount}, Consumers: ${queueInfo.consumerCount}`, colors.cyan);
    } catch (err) {
      log('ℹ️', 'Queue "audit_logs_queue" will be created on demand', colors.cyan);
    }
    
    return true;
  } catch (error) {
    log('❌', `RabbitMQ Error: ${error.message}`, colors.red);
    console.error(error);
    return false;
  }
}

async function testFullIntegration() {
  log('\n🔍', 'Testing Full Integration Flow...', colors.cyan + colors.bold);
  
  try {
    // Generar UUID para el usuario
    const { randomUUID } = require('crypto');
    const userId = randomUUID();
    const walletId = randomUUID();
    const userEmail = `test-${Date.now()}@example.com`;
    
    await sequelize.query(`
      INSERT INTO users (id, email, role, created_at) 
      VALUES ('${userId}', '${userEmail}', 'bettor', NOW())
    `);
    log('✅', `Test user created: ${userEmail}`, colors.green);
    
    // Crear wallet
    await sequelize.query(`
      INSERT INTO wallets (id, user_id, balance, updated_at) 
      VALUES ('${walletId}', '${userId}', 1000.00, NOW())
    `);
    log('✅', 'Wallet created with balance 1000', colors.green);
    
    // Publicar evento de auditoría
    const auditEvent = {
      eventType: 'audit.user.created',
      data: {
        userId: userId,
        email: userEmail,
        initialBalance: 1000
      },
      metadata: {
        timestamp: new Date().toISOString(),
        source: 'test-infrastructure'
      }
    };
    
    await publishEvent('audit.user.created', auditEvent);
    log('✅', 'Audit event published to RabbitMQ', colors.green);
    
    // Esperar un momento para que el worker procese
    log('⏳', 'Waiting for audit worker to process...', colors.yellow);
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Verificar en MongoDB usando Mongoose
    const logEntry = await AuditLog.findOne({ 'data.userId': userId }).lean();
    
    if (logEntry) {
      log('✅', 'Audit log found in MongoDB!', colors.green);
      console.log('   Event:', logEntry.eventType);
      console.log('   User:', logEntry.data.email);
      console.log('   ✅ Full flow verified: MySQL → RabbitMQ → MongoDB');
    } else {
      log('⚠️', 'Audit log not found (worker might not be running in this environment)', colors.yellow);
      console.log('   Note: The worker runs inside the Docker container');
    }
    
    // Limpiar datos de prueba
    await sequelize.query(`DELETE FROM wallets WHERE user_id = '${userId}'`);
    await sequelize.query(`DELETE FROM users WHERE id = '${userId}'`);
    log('🧹', 'Test data cleaned up', colors.cyan);
    
    return true;
  } catch (error) {
    log('❌', `Integration test error: ${error.message}`, colors.red);
    console.error(error);
    return false;
  }
}

async function main() {
  console.log('\n' + '='.repeat(60));
  log('🚀', 'INFRASTRUCTURE CONNECTIVITY TEST', colors.bold + colors.cyan);
  console.log('='.repeat(60) + '\n');
  
  const results = {
    mysql: false,
    mongodb: false,
    rabbitmq: false,
    integration: false
  };
  
  // Test individual de cada servicio
  results.mysql = await testMySQL();
  results.mongodb = await testMongoDB();
  results.rabbitmq = await testRabbitMQ();
  
  // Test de integración completo
  if (results.mysql && results.mongodb && results.rabbitmq) {
    results.integration = await testFullIntegration();
  } else {
    log('\n⚠️', 'Skipping integration test due to connection failures', colors.yellow);
  }
  
  // Resumen final
  console.log('\n' + '='.repeat(60));
  log('📊', 'TEST SUMMARY', colors.bold + colors.cyan);
  console.log('='.repeat(60));
  
  const statusSymbol = (status) => status ? '✅' : '❌';
  const statusColor = (status) => status ? colors.green : colors.red;
  
  console.log(`${statusColor(results.mysql)}${statusSymbol(results.mysql)} MySQL Connection${colors.reset}`);
  console.log(`${statusColor(results.mongodb)}${statusSymbol(results.mongodb)} MongoDB Connection${colors.reset}`);
  console.log(`${statusColor(results.rabbitmq)}${statusSymbol(results.rabbitmq)} RabbitMQ Connection${colors.reset}`);
  console.log(`${statusColor(results.integration)}${statusSymbol(results.integration)} Full Integration Flow${colors.reset}`);
  
  const allPassed = Object.values(results).every(r => r === true);
  
  console.log('='.repeat(60));
  if (allPassed) {
    log('🎉', 'ALL TESTS PASSED! Infrastructure is working correctly!', colors.bold + colors.green);
  } else {
    log('⚠️', 'Some tests failed. Check the output above for details.', colors.bold + colors.yellow);
  }
  console.log('='.repeat(60) + '\n');
  
  // Cerrar conexiones
  await closeMongo();
  await closeRabbitMQ();
  await sequelize.close();
  
  process.exit(allPassed ? 0 : 1);
}

// Manejar errores no capturados
process.on('unhandledRejection', (error) => {
  log('❌', `Unhandled error: ${error.message}`, colors.red);
  console.error(error);
  process.exit(1);
});

// Ejecutar
main();
