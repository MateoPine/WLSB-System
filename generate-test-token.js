const jwt = require('jsonwebtoken');

// Mismo secret que en .env
const JWT_SECRET = 'dev-jwt-secret-wlsb-2024-change-in-production-32chars';

// Crear token de prueba (apostador)
const payload = {
  userId: 'test-user-123',
  email: 'test@sse.com',
  role: 'bettor',
  authProvider: 'test'
};

const token = jwt.sign(payload, JWT_SECRET, {
  expiresIn: '24h',
  issuer: 'wlsb-web-api'
});

console.log('Token JWT generado:');
console.log(token);
console.log('\nGuardando en token.txt...');

const fs = require('fs');
fs.writeFileSync('./token.txt', token, 'utf8');

console.log('✓ Token guardado en token.txt');
console.log('\nPayload:');
console.log(JSON.stringify(payload, null, 2));
