// Jest setup file for integration tests
process.env.NODE_ENV = 'test';
process.env.MYSQL_HOST = 'localhost';
process.env.MYSQL_PORT = '3306';
process.env.MYSQL_USER = 'wlsb_user';
process.env.MYSQL_PASSWORD = 'wlsb_secret';
process.env.MYSQL_DATABASE = 'wlsb_core_test';
process.env.MONGO_URL = 'mongodb://localhost:27017/wlsb_audit_test';
process.env.RABBITMQ_URL = 'amqp://wlsb:wlsb_rabbitmq_password@localhost:5672';

console.log('[Jest Setup] Environment configured for testing');
console.log('[Jest Setup] Database:', process.env.MYSQL_DATABASE);

// Set longer timeout for integration tests
jest.setTimeout(10000);
