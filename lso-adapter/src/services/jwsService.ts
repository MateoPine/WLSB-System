import * as jose from 'jose';
import * as fs from 'fs/promises';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { SignedPayload } from '../types/InternalTypes';
import { JWSPayload, JWKS } from '../types/JWS';

/**
 * Service to sign and verify JWS (JSON Web Signature)
 * Uses RS256 (RSA with SHA-256)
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
   * Initializes the service by loading the RSA keys
   */
  async initialize(): Promise<void> {
    console.log('🔐 Initializing JWS Service...');

    const privateKeyPath = process.env.PRIVATE_KEY_PATH || './keys/private.key';
    const publicKeyPath = process.env.PUBLIC_KEY_PATH || './keys/public.key';

    try {
      const privatePEM = await fs.readFile(
        path.resolve(privateKeyPath),
        'utf-8'
      );
  this.privateKey = await jose.importPKCS8(privatePEM, 'RS256');
  console.log('✅ Private key loaded');

      const publicPEM = await fs.readFile(
        path.resolve(publicKeyPath),
        'utf-8'
      );
  this.publicKey = await jose.importSPKI(publicPEM, 'RS256');
  console.log('✅ Public key loaded');

    } catch (error) {
      console.error('❌ Error loading RSA keys:');
      if (error instanceof Error) {
        console.error(`   ${error.message}`);
      }
      console.error('\n💡 Fix:');
      console.error('   1. Run: npm run generate-keys');
      console.error('   2. Verify that ./keys/private.key and ./keys/public.key exist');
      throw error;
    }
  }

  /**
   * Signs a payload with JWS
   */
  async sign(payload: SignedPayload): Promise<string> {
    if (!this.privateKey) {
      throw new Error('JWS Service not initialized. Call initialize() first.');
    }

    const jwtPayload: JWSPayload = {
      ...payload,
      iss: this.issuer,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      jti: uuidv4(),
    };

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
   * Verifies a JWS and extracts the payload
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
   * Decodes a JWS without verifying (useful for debugging)
   */
  decode(jws: string): { header: any; payload: any } {
    const decoded = jose.decodeJwt(jws);
    const header = jose.decodeProtectedHeader(jws);

    return { header, payload: decoded };
  }

  /**
   * Generates the JWKS (JSON Web Key Set) to expose the public key
   */
  async getJWKS(): Promise<JWKS> {
    if (!this.publicKey) {
      throw new Error('JWS Service not initialized. Call initialize() first.');
    }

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
   * Gets information about the current key
   */
  getKeyInfo(): { keyId: string; issuer: string; algorithm: string } {
    return {
      keyId: this.keyId,
      issuer: this.issuer,
      algorithm: 'RS256',
    };
  }

  /**
   * Checks whether the service is initialized
   */
  isInitialized(): boolean {
    return this.privateKey !== null && this.publicKey !== null;
  }
}

export default new JWSService();
