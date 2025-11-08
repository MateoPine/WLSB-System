import * as jose from 'jose';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Generates an RSA key pair for signing JWS
 * Usage: npm run generate-keys
 */
async function generateKeys() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🔐 RSA Key Pair Generator             ║');
  console.log('║   LSO Adapter - JWS Signing            ║');
  console.log('╚════════════════════════════════════════╝\n');

  const keysDir = path.join(process.cwd(), 'keys');
  const privateKeyPath = path.join(keysDir, 'private.key');
  const publicKeyPath = path.join(keysDir, 'public.key');

    try {
      // Check if keys already exist
      try {
        await fs.access(privateKeyPath);
        console.log('⚠️  Keys already exist in ./keys/');
        console.log('');

        const readline = require('readline').createInterface({
          input: process.stdin,
          output: process.stdout
        });

        const answer = await new Promise<string>((resolve) => {
          readline.question('Overwrite them? (y/N): ', resolve);
        });
        readline.close();

        if (answer.toLowerCase() !== 'y' && answer.toLowerCase() !== 'yes') {
          console.log('❌ Operation cancelled. Existing keys retained.');
          process.exit(0);
        }
        console.log('');
      } catch {
        // Keys do not exist, continue
      }

    // Crear directorio si no existe
    await fs.mkdir(keysDir, { recursive: true });

  console.log('🔄 Generating RSA key pair (2048 bits)...');
    
    // Generar par de claves con jose
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256', {
      modulusLength: 2048,
    });

  console.log('✅ Key pair generated');

    // Exportar clave privada en formato PEM
  console.log('💾 Saving private key...');
    const privatePEM = await jose.exportPKCS8(privateKey);
    await fs.writeFile(privateKeyPath, privatePEM, 'utf-8');
  console.log(`   → ${privateKeyPath}`);

    // Exportar clave pública en formato PEM
  console.log('💾 Saving public key...');
    const publicPEM = await jose.exportSPKI(publicKey);
    await fs.writeFile(publicKeyPath, publicPEM, 'utf-8');
  console.log(`   → ${publicKeyPath}`);

  // Export public key in JWK format (for JWKS endpoint)
    const publicJWK = await jose.exportJWK(publicKey);
    const jwkPath = path.join(keysDir, 'public.jwk');
    await fs.writeFile(jwkPath, JSON.stringify(publicJWK, null, 2), 'utf-8');
  console.log(`   → ${jwkPath}`);

    // Mostrar información de la clave pública
  console.log('\n📊 Key information:');
  console.log(`   Algorithm: RS256`);
  console.log(`   Size: 2048 bits`);
  console.log(`   Format: PEM + JWK`);

    // Mostrar extracto de la clave pública
    const publicLines = publicPEM.split('\n');
  console.log('\n🔑 Public key (excerpt):');
  console.log(`   ${publicLines[0]}`);
  console.log(`   ${publicLines[1].substring(0, 50)}...`);
  console.log(`   ...`);
  console.log(`   ${publicLines[publicLines.length - 2]}`);

  console.log('\n⚠️  IMPORTANT:');
  console.log('   ✅ Public key: can be shared (JWKS endpoint)');
  console.log('   ❌ Private key: NEVER commit to git');
  console.log('   📝 Already in .gitignore: keys/private.key');

  console.log('\n✨ Keys generated successfully!');
  console.log('\n💡 Next steps:');
  console.log('   1. Keys are ready to use');
  console.log('   2. Copy .env.example to .env if you haven\'t');
  console.log('   3. The adapter can now sign with JWS');
  console.log('   4. The JWKS endpoint will expose the public key');
  console.log('');

  } catch (error) {
    console.error('\n❌ Error generating keys:');
    if (error instanceof Error) {
      console.error(`   ${error.message}`);
    } else {
      console.error('   Unknown error');
    }
    process.exit(1);
  }
}

// Ejecutar
generateKeys();
