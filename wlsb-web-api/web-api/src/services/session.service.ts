import redisClient from '../config/redis';
import { SessionData } from '../types/auth.types';

class SessionService {
  private readonly SESSION_PREFIX = 'session:';
  private readonly SESSION_TTL = 24 * 60 * 60; // 24 horas en segundos

  /**
   * Guarda una sesión en Redis
   */
  async saveSession(userId: string, sessionData: SessionData): Promise<void> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    await redis.setex(
      key,
      this.SESSION_TTL,
      JSON.stringify(sessionData)
    );

    console.log(JSON.stringify({
      type: 'session',
      action: 'created',
      userId,
      timestamp: new Date().toISOString()
    }));
  }

  /**
   * Obtiene una sesión desde Redis
   */
  async getSession(userId: string): Promise<SessionData | null> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    const data = await redis.get(key);
    
    if (!data) {
      return null;
    }

    return JSON.parse(data) as SessionData;
  }

  /**
   * Elimina una sesión (logout)
   */
  async deleteSession(userId: string): Promise<void> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    await redis.del(key);

    console.log(JSON.stringify({
      type: 'session',
      action: 'deleted',
      userId,
      timestamp: new Date().toISOString()
    }));
  }

  /**
   * Renueva el TTL de una sesión existente
   */
  async renewSession(userId: string): Promise<boolean> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    const result = await redis.expire(key, this.SESSION_TTL);
    return result === 1;
  }

  /**
   * Verifica si una sesión existe
   */
  async sessionExists(userId: string): Promise<boolean> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    const exists = await redis.exists(key);
    return exists === 1;
  }

  /**
   * Obtiene el tiempo restante de una sesión (en segundos)
   */
  async getSessionTTL(userId: string): Promise<number> {
    const redis = redisClient.getClient();
    const key = this.getSessionKey(userId);
    
    return await redis.ttl(key);
  }

  /**
   * Genera la key de Redis para una sesión
   */
  private getSessionKey(userId: string): string {
    return `${this.SESSION_PREFIX}${userId}`;
  }
}

// Singleton instance
const sessionService = new SessionService();

export default sessionService;
