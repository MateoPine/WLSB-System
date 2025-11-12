#!/usr/bin/env node
/**
 * Test JWS Verification en Core
 * Prueba el middleware verifyJWS() con diferentes escenarios
 */

const jwt = require('jsonwebtoken');
const http = require('http');
const crypto = require('crypto');

// Configuración
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
const CORE_URL = 'localhost';
const CORE_PORT = 3001;

// Colores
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

// Helper para hacer requests HTTP
function makeRequest(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: body ? JSON.parse(body) : null
          });
        } catch (e) {
          resolve({ statusCode: res.statusCode, headers: res.headers, body });
        }
      });
    });
    
    req.on('error', reject);
    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
    
    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    
    req.end();
  });
}

// Generar JWT válido (formato tradicional, NO es JWS todavía)
function generateJWT(userId = 'test-user-123', email = 'test@test.com') {
  return jwt.sign(
    { userId, email },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

// Test 1: Request sin JWS
async function testWithoutJWS() {
  log('🔍', 'Test 1: Request SIN JWS (debe retornar 401)', colors.cyan + colors.bold);
  
  try {
    const response = await makeRequest({
      hostname: CORE_URL,
      port: CORE_PORT,
      path: '/internal/events',
      method: 'GET'
    });
    
    if (response.statusCode === 401) {
      log('✅', `PASÓ: Retornó 401 como esperado`, colors.green);
      if (response.body) {
        log('ℹ️', `Mensaje: ${response.body.error || response.body.message || JSON.stringify(response.body)}`, colors.cyan);
      }
      return true;
    } else {
      log('❌', `FALLÓ: Esperaba 401, recibió ${response.statusCode}`, colors.red);
      return false;
    }
  } catch (error) {
    log('❌', `ERROR: ${error.message}`, colors.red);
    return false;
  }
}

// Test 2: Request con JWT tradicional (no es JWS)
async function testWithTraditionalJWT() {
  log('🔍', 'Test 2: Request CON JWT tradicional (debe retornar 401 - no es JWS firmado)', colors.cyan + colors.bold);
  
  try {
    const token = generateJWT();
    log('ℹ️', `JWT generado: ${token.substring(0, 50)}...`, colors.cyan);
    
    const response = await makeRequest({
      hostname: CORE_URL,
      port: CORE_PORT,
      path: '/internal/events',
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (response.statusCode === 401) {
      log('✅', `PASÓ: Retornó 401 como esperado (JWT tradicional != JWS)`, colors.green);
      if (response.body) {
        log('ℹ️', `Mensaje: ${response.body.error || response.body.message || JSON.stringify(response.body)}`, colors.cyan);
      }
      return true;
    } else {
      log('❌', `FALLÓ: Esperaba 401, recibió ${response.statusCode}`, colors.red);
      log('ℹ️', `Response: ${JSON.stringify(response.body)}`, colors.yellow);
      return false;
    }
  } catch (error) {
    log('❌', `ERROR: ${error.message}`, colors.red);
    return false;
  }
}

// Test 3: Request con JWS inválido (manipulado)
async function testWithInvalidJWS() {
  log('🔍', 'Test 3: Request CON JWS inválido/manipulado (debe retornar 401)', colors.cyan + colors.bold);
  
  try {
    // Crear un JWS falso (simplemente alterando un JWT válido)
    const validJWT = generateJWT();
    const invalidJWS = validJWT.slice(0, -10) + 'INVALID123';
    
    const response = await makeRequest({
      hostname: CORE_URL,
      port: CORE_PORT,
      path: '/internal/events',
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${invalidJWS}`
      }
    });
    
    if (response.statusCode === 401) {
      log('✅', `PASÓ: Retornó 401 como esperado`, colors.green);
      if (response.body) {
        log('ℹ️', `Mensaje: ${response.body.error || response.body.message || JSON.stringify(response.body)}`, colors.cyan);
      }
      return true;
    } else {
      log('❌', `FALLÓ: Esperaba 401, recibió ${response.statusCode}`, colors.red);
      return false;
    }
  } catch (error) {
    log('❌', `ERROR: ${error.message}`, colors.red);
    return false;
  }
}

// Main
async function runTests() {
  log('🚀', '=== INICIANDO TESTS DE JWS VERIFICATION ===', colors.bold + colors.cyan);
  console.log();
  
  const results = [];
  
  // Test 1
  results.push(await testWithoutJWS());
  console.log();
  
  // Test 2
  results.push(await testWithTraditionalJWT());
  console.log();
  
  // Test 3
  results.push(await testWithInvalidJWS());
  console.log();
  
  // Resumen
  const passed = results.filter(r => r).length;
  const total = results.length;
  
  log('📊', '=== RESUMEN ===', colors.bold + colors.cyan);
  log('✅', `Tests Pasados: ${passed}/${total}`, passed === total ? colors.green : colors.yellow);
  
  if (passed === total) {
    log('🎉', 'TODOS LOS TESTS PASARON!', colors.green + colors.bold);
  } else {
    log('⚠️', `Algunos tests fallaron (${total - passed})`, colors.yellow + colors.bold);
  }
  
  console.log();
  log('ℹ️', 'NOTA: Para probar con un JWS VÁLIDO de Web API, necesitas:', colors.cyan);
  log('  ', '1. Hacer una petición a Web API (ej: GET /api/events)', colors.cyan);
  log('  ', '2. Web API generará un JWS firmado y lo enviará a Core', colors.cyan);
  log('  ', '3. Verificar los logs de Core para ver la verificación exitosa', colors.cyan);
  
  process.exit(passed === total ? 0 : 1);
}

// Ejecutar
runTests().catch(error => {
  log('❌', `Error fatal: ${error.message}`, colors.red + colors.bold);
  process.exit(1);
});
