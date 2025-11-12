/**
 * Script para generar claves RSA para JWS signing
 * Usado por Web API para firmar requests al Core
 * 
 * Genera:
 * - private.key: Clave privada RSA (PKCS8, NUNCA commitear)
 * - public.key: Clave pública RSA (SPKI)
 * - public.jwk: Clave pública en formato JWK para JWKS endpoint
 * 
 * Uso: npm run generate-keys
 */

import { generateKeyPairSync } from 'crypto';
import fs from 'fs';
import path from 'path';

const KEY_ID = 'web-api-key-001';
const KEYS_DIR = path.join(__dirname, '../../keys');

console.log('🔑 Generando claves RSA para Web API JWS signing...\n');

// Generar par de claves RSA 2048 bits
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: {
    type: 'spki',
    format: 'pem'
  },
  privateKeyEncoding: {
    type: 'pkcs8',
    format: 'pem'
  }
});

// Crear directorio si no existe
if (!fs.existsSync(KEYS_DIR)) {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
}

// Guardar clave privada
const privateKeyPath = path.join(KEYS_DIR, 'private.key');
fs.writeFileSync(privateKeyPath, privateKey);
console.log(`✅ Clave privada guardada: ${privateKeyPath}`);
console.log('   ⚠️  NUNCA commitear esta clave al repositorio!\n');

// Guardar clave pública
const publicKeyPath = path.join(KEYS_DIR, 'public.key');
fs.writeFileSync(publicKeyPath, publicKey);
console.log(`✅ Clave pública guardada: ${publicKeyPath}\n`);

// Generar JWK desde la clave pública
// Extraer módulo (n) y exponente (e) del PEM
const publicKeyObj = require('crypto').createPublicKey(publicKey);
const jwk = publicKeyObj.export({ format: 'jwk' });

// Construir JWK con metadata
const publicJWK = {
  kty: jwk.kty,
  n: jwk.n,
  e: jwk.e,
  alg: 'RS256',
  use: 'sig',
  kid: KEY_ID
};

// Guardar JWK
const jwkPath = path.join(KEYS_DIR, 'public.jwk');
fs.writeFileSync(jwkPath, JSON.stringify(publicJWK, null, 2));
console.log(`✅ JWK guardado: ${jwkPath}\n`);

console.log('🎉 Claves RSA generadas exitosamente!');
console.log('\n📝 Próximos pasos:');
console.log('   1. Verificar que private.key está en .gitignore');
console.log('   2. Iniciar Web API (inicializará JWS service)');
console.log('   3. Verificar JWKS endpoint: GET /.well-known/jwks.json');
