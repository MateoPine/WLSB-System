/**
 * Servicio de firma JWS para Web API
 * Utiliza RSA-256 para firmar requests al Core
 * Anti-replay con JTI único por request
 */

import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

interface JWSPayload {
  data: any;
  userId: string;
  source: string;
  timestamp: number;
}

interface SignOptions {
  expiresIn?: string;
  audience?: string;
}

class JWSService {
  private privateKey: Buffer | null = null;
  private publicKey: Buffer | null = null;
  private readonly keyId = 'web-api-key-001';
  private initialized = false;

  /**
   * Inicializa el servicio cargando las claves RSA
   * Debe llamarse al iniciar la aplicación
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      console.log('⚠️  JWS Service ya está inicializado');
      return;
    }

    try {
      const privateKeyPath = path.join(__dirname, '../../keys/private.key');
      const publicKeyPath = path.join(__dirname, '../../keys/public.key');

      // Verificar que existen las claves
      if (!fs.existsSync(privateKeyPath)) {
        throw new Error(
          `Clave privada no encontrada en ${privateKeyPath}. ` +
          'Ejecuta: npm run generate-keys'
        );
      }

      if (!fs.existsSync(publicKeyPath)) {
        throw new Error(
          `Clave pública no encontrada en ${publicKeyPath}. ` +
          'Ejecuta: npm run generate-keys'
        );
      }

      // Cargar claves
      this.privateKey = fs.readFileSync(privateKeyPath);
      this.publicKey = fs.readFileSync(publicKeyPath);

      this.initialized = true;

      console.log('✅ JWS Service inicializado correctamente');
      console.log(`   Kid: ${this.keyId}`);
      console.log(`   Algoritmo: RS256`);
    } catch (error) {
      console.error('❌ Error inicializando JWS Service:', error);
      throw error;
    }
  }

  /**
   * Firma un request para enviar al Core
   * 
   * @param data - Datos del request (body)
   * @param userId - ID del usuario que realiza la acción
   * @param options - Opciones adicionales
   * @returns JWT firmado (JWS)
   */
  signRequestToCore(
    data: any,
    userId: string,
    options: SignOptions = {}
  ): string {
    if (!this.initialized || !this.privateKey) {
      throw new Error('JWS Service no está inicializado. Llama a initialize() primero');
    }

    const payload: JWSPayload = {
      data,
      userId,
      source: 'web-api',
      timestamp: Date.now()
    };

    // @ts-ignore - keyid es válido pero no está en los tipos
    const jws = jwt.sign(
      payload,
      this.privateKey,
      {
        algorithm: 'RS256',
        issuer: 'wlsb-web-api',
        audience: options.audience || 'wlsb-core',
        expiresIn: options.expiresIn || '2m', // 2 minutos por defecto
        jwtid: uuidv4(), // Anti-replay: JTI único
        keyid: this.keyId
      }
    );

    console.log(JSON.stringify({
      type: 'jws',
      action: 'signed',
      userId,
      kid: this.keyId,
      jti: jwt.decode(jws, { json: true })?.jti,
      timestamp: new Date().toISOString()
    }));

    return jws;
  }

  /**
   * Verifica un JWS (útil para testing)
   * 
   * @param jws - JWT firmado a verificar
   * @returns Payload decodificado
   */
  verifyJWS(jws: string): JWSPayload {
    if (!this.initialized || !this.publicKey) {
      throw new Error('JWS Service no está inicializado');
    }

    try {
      const decoded = jwt.verify(jws, this.publicKey, {
        algorithms: ['RS256'],
        issuer: 'wlsb-web-api',
        audience: 'wlsb-core'
      }) as JWSPayload;

      return decoded;
    } catch (error) {
      console.error('❌ Error verificando JWS:', error);
      throw error;
    }
  }

  /**
   * Obtiene la clave pública para JWKS endpoint
   */
  getPublicKey(): Buffer | null {
    return this.publicKey;
  }

  /**
   * Health check
   */
  isReady(): boolean {
    return this.initialized && this.privateKey !== null;
  }
}

// Singleton instance
export default new JWSService();
