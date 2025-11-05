import * as jose from 'jose';
import * as fs from 'fs/promises';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { SignedPayload, JWSPayload, JWKS } from '../types';

/**
 * Servicio para firmar y verificar JWS (JSON Web Signature)
 * Usa RS256 (RSA con SHA-256)
 */
export class JWSService {
  private privateKey: jose.KeyLike | null = null;
  private publicKey: jose.KeyLike | null = null;
  private keyId: string;
  private issuer: string;

  constructor() {
    this.keyId = process.env.JWS_KEY_ID || 'lso-key-1';
    this.issuer = process.env.JWS_ISSUER || 'lso-adapter';
  }

  /**
   * Inicializa el servicio cargando las claves
   */
  async initialize(): Promise<void> {
    console.log('🔐 Inicializando JWS Service...');

    const privateKeyPath = process.env.PRIVATE_KEY_PATH || './keys/private.key';
    const publicKeyPath = process.env.PUBLIC_KEY_PATH || './keys/public.key';

    try {
      // Cargar clave privada
      const privatePEM = await fs.readFile(
        path.resolve(privateKeyPath),
        'utf-8'
      );
      this.privateKey = await jose.importPKCS8(privatePEM, 'RS256');
      console.log('✅ Clave privada cargada');

      // Cargar clave pública
      const publicPEM = await fs.readFile(
        path.resolve(publicKeyPath),
        'utf-8'
      );
      this.publicKey = await jose.importSPKI(publicPEM, 'RS256');
      console.log('✅ Clave pública cargada');

    } catch (error) {
      console.error('❌ Error al cargar claves RSA:');
      if (error instanceof Error) {
        console.error(`   ${error.message}`);
      }
      console.error('\n💡 Solución:');
      console.error('   1. Ejecuta: npm run generate-keys');
      console.error('   2. Verifica que existan ./keys/private.key y ./keys/public.key');
      throw error;
    }
  }

  /**
   * Firma un payload con JWS
   */
  async sign(payload: SignedPayload): Promise<string> {
    if (!this.privateKey) {
      throw new Error('JWS Service not initialized. Call initialize() first.');
    }

    // Crear JWT payload con claims estándar
    const jwtPayload: JWSPayload = {
      ...payload,
      iss: this.issuer,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600, // 1 hora
      jti: uuidv4(), // JWT ID único para anti-replay
    };

    // Firmar con RS256
    const jws = await new jose.SignJWT(jwtPayload as any)
      .setProtectedHeader({
        alg: 'RS256',
        typ: 'JWT',
        kid: this.keyId,
      })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(this.privateKey);

    return jws;
  }

  /**
   * Verifica un JWS y extrae el payload
   */
  async verify(jws: string): Promise<JWSPayload> {
    if (!this.publicKey) {
      throw new Error('JWS Service not initialized. Call initialize() first.');
    }

    try {
      const { payload } = await jose.jwtVerify(jws, this.publicKey, {
        algorithms: ['RS256'],
        issuer: this.issuer,
      });

      return payload as unknown as JWSPayload;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`JWS verification failed: ${error.message}`);
      }
      throw new Error('JWS verification failed');
    }
  }

  /**
   * Decodifica un JWS sin verificar (útil para debugging)
   */
  decode(jws: string): { header: any; payload: any } {
    const decoded = jose.decodeJwt(jws);
    const header = jose.decodeProtectedHeader(jws);

    return { header, payload: decoded };
  }

  /**
   * Genera el JWKS (JSON Web Key Set) para exponer la clave pública
   */
  async getJWKS(): Promise<JWKS> {
    if (!this.publicKey) {
      throw new Error('JWS Service not initialized. Call initialize() first.');
    }

    // Exportar clave pública como JWK
    const jwk = await jose.exportJWK(this.publicKey);

    return {
      keys: [
        {
          kty: 'RSA',
          use: 'sig',
          kid: this.keyId,
          alg: 'RS256',
          n: jwk.n!,
          e: jwk.e!,
        },
      ],
    };
  }

  /**
   * Obtiene información de la clave actual
   */
  getKeyInfo(): { keyId: string; issuer: string; algorithm: string } {
    return {
      keyId: this.keyId,
      issuer: this.issuer,
      algorithm: 'RS256',
    };
  }

  /**
   * Verifica si el servicio está inicializado
   */
  isInitialized(): boolean {
    return this.privateKey !== null && this.publicKey !== null;
  }
}

// Singleton
export default new JWSService();
