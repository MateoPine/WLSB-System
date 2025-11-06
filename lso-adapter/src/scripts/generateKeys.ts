import * as jose from 'jose';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Genera par de claves RSA para firmar JWS
 * Uso: npm run generate-keys
 */
async function generateKeys() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🔐 Generador de Claves RSA           ║');
  console.log('║   LSO Adapter - JWS Signing            ║');
  console.log('╚════════════════════════════════════════╝\n');

  const keysDir = path.join(process.cwd(), 'keys');
  const privateKeyPath = path.join(keysDir, 'private.key');
  const publicKeyPath = path.join(keysDir, 'public.key');

  try {
    // Verificar si ya existen claves
    try {
      await fs.access(privateKeyPath);
      console.log('⚠️  Ya existen claves en ./keys/');
      console.log('');
      
      const readline = require('readline').createInterface({
        input: process.stdin,
        output: process.stdout
      });

      const answer = await new Promise<string>((resolve) => {
        readline.question('¿Deseas sobrescribirlas? (s/N): ', resolve);
      });
      readline.close();

      if (answer.toLowerCase() !== 's' && answer.toLowerCase() !== 'si') {
        console.log('❌ Operación cancelada. Las claves existentes se mantienen.');
        process.exit(0);
      }
      console.log('');
    } catch {
      // No existen claves, continuar
    }

    // Crear directorio si no existe
    await fs.mkdir(keysDir, { recursive: true });

    console.log('🔄 Generando par de claves RSA (2048 bits)...');
    
    // Generar par de claves con jose
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256', {
      modulusLength: 2048,
    });

    console.log('✅ Par de claves generado');

    // Exportar clave privada en formato PEM
    console.log('💾 Guardando clave privada...');
    const privatePEM = await jose.exportPKCS8(privateKey);
    await fs.writeFile(privateKeyPath, privatePEM, 'utf-8');
    console.log(`   → ${privateKeyPath}`);

    // Exportar clave pública en formato PEM
    console.log('💾 Guardando clave pública...');
    const publicPEM = await jose.exportSPKI(publicKey);
    await fs.writeFile(publicKeyPath, publicPEM, 'utf-8');
    console.log(`   → ${publicKeyPath}`);

    // Exportar clave pública en formato JWK (para JWKS endpoint)
    const publicJWK = await jose.exportJWK(publicKey);
    const jwkPath = path.join(keysDir, 'public.jwk');
    await fs.writeFile(jwkPath, JSON.stringify(publicJWK, null, 2), 'utf-8');
    console.log(`   → ${jwkPath}`);

    // Mostrar información de la clave pública
    console.log('\n📊 Información de las claves:');
    console.log(`   Algoritmo: RS256`);
    console.log(`   Tamaño: 2048 bits`);
    console.log(`   Formato: PEM + JWK`);

    // Mostrar extracto de la clave pública
    const publicLines = publicPEM.split('\n');
    console.log('\n🔑 Clave pública (extracto):');
    console.log(`   ${publicLines[0]}`);
    console.log(`   ${publicLines[1].substring(0, 50)}...`);
    console.log(`   ...`);
    console.log(`   ${publicLines[publicLines.length - 2]}`);

    console.log('\n⚠️  IMPORTANTE:');
    console.log('   ✅ Clave pública: Se puede compartir (JWKS endpoint)');
    console.log('   ❌ Clave privada: NUNCA commitear a git');
    console.log('   📝 Ya está en .gitignore: keys/private.key');

    console.log('\n✨ Claves generadas exitosamente!');
    console.log('\n💡 Próximos pasos:');
    console.log('   1. Las claves están listas para usar');
    console.log('   2. Copia .env.example a .env si no lo hiciste');
    console.log('   3. El adapter ya puede firmar con JWS');
    console.log('   4. El endpoint JWKS expondrá la clave pública');
    console.log('');

  } catch (error) {
    console.error('\n❌ Error al generar claves:');
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
    } else {
      console.error('   Error desconocido');
    }
    process.exit(1);
  }
}

// Ejecutar
generateKeys();
