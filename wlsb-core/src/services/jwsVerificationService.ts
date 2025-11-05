import * as jose from 'jose';
import axios from 'axios';

interface JWKSResponse {
  keys: jose.JWK[];
}

/**
 * Servicio para verificar firmas JWS del LSO Adapter
 */
export class JWSVerificationService {
  private jwksCache: jose.JWK[] | null = null;
  private cacheExpiry: number = 0;
  private cacheTTL: number = 3600000; // 1 hora en ms

  private adapterUrl: string;

  constructor() {
    this.adapterUrl = process.env.LSO_ADAPTER_URL || 'http://localhost:3001';
  }

  /**
   * Obtiene JWKS del Adapter (con cache)
   */
  private async fetchJWKS(): Promise<jose.JWK[]> {
    const now = Date.now();

    // Usar cache si no ha expirado
    if (this.jwksCache && now < this.cacheExpiry) {
      return this.jwksCache;
    }

    console.log('🔑 Fetching JWKS del Adapter...');

    try {
      const response = await axios.get<JWKSResponse>(
        `${this.adapterUrl}/.well-known/jwks.json`,
        {
          timeout: 5000,
        }
      );

      this.jwksCache = response.data.keys;
      this.cacheExpiry = now + this.cacheTTL;

      console.log(`✅ JWKS obtenido (${this.jwksCache.length} keys)`);

      return this.jwksCache;
    } catch (error) {
      console.error('❌ Error fetching JWKS:', error);
      throw new Error('Failed to fetch JWKS from Adapter');
    }
  }

  /**
   * Verifica un JWS y retorna el payload
   */
  async verify(jws: string): Promise<{
    valid: boolean;
    payload: any;
    jti?: string;
    error?: string;
  }> {
    try {
      // Obtener JWKS
      const jwks = await this.fetchJWKS();

      if (jwks.length === 0) {
        return {
          valid: false,
          payload: null,
          error: 'No keys available in JWKS',
        };
      }

      // Intentar verificar con cada key (en caso de rotación)
      let lastError: Error | null = null;

      for (const jwk of jwks) {
        try {
          const publicKey = await jose.importJWK(jwk, 'RS256');
          const { payload } = await jose.jwtVerify(jws, publicKey, {
            algorithms: ['RS256'],
          });

          console.log('✅ JWS verificado exitosamente');

          return {
            valid: true,
            payload,
            jti: payload.jti as string,
          };
        } catch (error) {
          lastError = error as Error;
          continue; // Intentar con la siguiente key
        }
      }

      // Si llegamos aquí, ninguna key funcionó
      return {
        valid: false,
        payload: null,
        error: lastError?.message || 'JWS verification failed',
      };
    } catch (error) {
      console.error('❌ Error verificando JWS:', error);
      return {
        valid: false,
        payload: null,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Limpia el cache de JWKS (útil para testing o force refresh)
   */
  clearCache(): void {
    this.jwksCache = null;
    this.cacheExpiry = 0;
    console.log('🗑️  JWKS cache limpiado');
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    try {
      await this.fetchJWKS();
      return true;
    } catch {
      return false;
    }
  }
}

export default new JWSVerificationService();
