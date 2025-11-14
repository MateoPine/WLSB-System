import * as jose from 'jose';
import axios from 'axios';

interface JWKSResponse {
  keys: jose.JWK[];
}

interface JWKSCache {
  keys: jose.JWK[];
  expiry: number;
}

type IssuerType = 'web-api' | 'lso-adapter';

/**
 * Servicio para verificar firmas JWS de múltiples emisores
 * Soporta: Web API y LSO Adapter
 */
export class JWSVerificationService {
  private jwksCaches: Map<IssuerType, JWKSCache> = new Map();
  private cacheTTL: number = 3600000; // 1 hora en ms

  private issuerUrls: Record<IssuerType, string>;

  constructor() {
    this.issuerUrls = {
      'web-api': process.env.WEB_API_JWKS_URL || 'http://web-api:3000/.well-known/jwks.json',
      'lso-adapter': process.env.LSO_ADAPTER_JWKS_URL || 'http://lso-adapter:3003/.well-known/jwks.json',
    };
  }

  /**
   * Obtiene JWKS del emisor especificado (con cache)
   */
  private async fetchJWKS(issuer: IssuerType): Promise<jose.JWK[]> {
    const now = Date.now();
    const cached = this.jwksCaches.get(issuer);

    // Usar cache si no ha expirado
    if (cached && now < cached.expiry) {
      return cached.keys;
    }

    console.log(`🔑 Fetching JWKS de ${issuer}...`);

    try {
      const url = this.issuerUrls[issuer];
      const response = await axios.get<JWKSResponse>(url, {
        timeout: 5000,
      });

      const cache: JWKSCache = {
        keys: response.data.keys,
        expiry: now + this.cacheTTL,
      };

      this.jwksCaches.set(issuer, cache);

      console.log(`✅ JWKS obtenido de ${issuer} (${cache.keys.length} keys)`);

      return cache.keys;
    } catch (error) {
      console.error(`❌ Error fetching JWKS de ${issuer}:`, error);
      throw new Error(`Failed to fetch JWKS from ${issuer}`);
    }
  }

  /**
   * Verifica un JWS del emisor especificado
   */
  async verify(
    jws: string,
    issuer: IssuerType
  ): Promise<{
    valid: boolean;
    payload: any;
    jti?: string;
    userId?: string;
    error?: string;
  }> {
    try {
      // Obtener JWKS del emisor
      const jwks = await this.fetchJWKS(issuer);

      if (jwks.length === 0) {
        return {
          valid: false,
          payload: null,
          error: `No keys available in JWKS for ${issuer}`,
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

          console.log(`✅ JWS verificado exitosamente de ${issuer}`);

          return {
            valid: true,
            payload,
            jti: payload.jti as string,
            userId: payload.userId as string,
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
      console.error(`❌ Error verificando JWS de ${issuer}:`, error);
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
  clearCache(issuer?: IssuerType): void {
    if (issuer) {
      this.jwksCaches.delete(issuer);
      console.log(`🗑️  JWKS cache limpiado para ${issuer}`);
    } else {
      this.jwksCaches.clear();
      console.log('🗑️  JWKS cache limpiado (todos los emisores)');
    }
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    try {
      // Verificar ambos emisores
      await this.fetchJWKS('web-api');
      await this.fetchJWKS('lso-adapter');
      return true;
    } catch {
      return false;
    }
  }
}

export default new JWSVerificationService();
