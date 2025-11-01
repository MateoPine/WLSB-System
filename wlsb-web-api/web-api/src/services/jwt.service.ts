import jwt from 'jsonwebtoken';
import { JWTPayload } from '../types/auth.types';

class JWTService {
  private secret: string;
  private expiresIn: string;

  constructor() {
    this.secret = process.env.JWT_SECRET || 'change-this-in-production';
    this.expiresIn = process.env.JWT_EXPIRES_IN || '24h';

    if (this.secret === 'change-this-in-production' && process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be set in production environment');
    }
  }

  /**
   * Genera un JWT token para un usuario
   */
  generateToken(payload: Omit<JWTPayload, 'iat' | 'exp'>): string {
    return jwt.sign(payload, this.secret, {
      expiresIn: this.expiresIn,
      issuer: 'wlsb-web-api'
    } as jwt.SignOptions);
  }

  /**
   * Verifica y decodifica un JWT token
   */
  verifyToken(token: string): JWTPayload {
    try {
      const decoded = jwt.verify(token, this.secret, {
        issuer: 'wlsb-web-api'
      }) as JWTPayload;

      return decoded;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error('Token expired');
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new Error('Invalid token');
      }
      throw error;
    }
  }

  /**
   * Decodifica un token sin verificar (útil para debugging)
   */
  decodeToken(token: string): JWTPayload | null {
    try {
      return jwt.decode(token) as JWTPayload;
    } catch {
      return null;
    }
  }

  /**
   * Obtiene el tiempo de expiración configurado
   */
  getExpiresIn(): string {
    return this.expiresIn;
  }
}

// Singleton instance
const jwtService = new JWTService();

export default jwtService;
