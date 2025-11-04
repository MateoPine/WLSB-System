/**
 * Cache Service
 * Maneja el cache de Redis para datos frecuentemente accedidos
 * Patterns:
 * - email:{email} -> userId (para resolver email a userId)
 * - wallet:{userId} -> balance (para cachear saldos de wallet)
 */

import redisClient from '../config/redis';

export class CacheService {
  /**
   * Guarda el mapeo email -> userId en cache
   * TTL: 1 hora (los emails no cambian frecuentemente)
   */
  async cacheEmailToUserId(email: string, userId: string): Promise<void> {
    try {
      const key = `email:${email}`;
      const client = redisClient.getClient();
      await client.setex(key, 3600, userId); // 1 hora
      console.log(JSON.stringify({
        type: 'cache',
        action: 'set',
        key,
        ttl: 3600,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      console.error('Error caching email to userId:', error);
      // Fail silently - cache is not critical
    }
  }

  /**
   * Obtiene userId desde email cacheado
   */
  async getUserIdByEmail(email: string): Promise<string | null> {
    try {
      const key = `email:${email}`;
      const client = redisClient.getClient();
      const userId = await client.get(key);
      
      console.log(JSON.stringify({
        type: 'cache',
        action: 'get',
        key,
        hit: !!userId,
        timestamp: new Date().toISOString()
      }));

      return userId;
    } catch (error) {
      console.error('Error getting userId from cache:', error);
      return null;
    }
  }

  /**
   * Guarda el balance de wallet en cache
   * TTL: 5 minutos (los balances cambian con cada transacción)
   */
  async cacheWalletBalance(userId: string, balance: number): Promise<void> {
    try {
      const key = `wallet:${userId}`;
      const client = redisClient.getClient();
      await client.setex(key, 300, balance.toString()); // 5 minutos
      console.log(JSON.stringify({
        type: 'cache',
        action: 'set',
        key,
        value: balance,
        ttl: 300,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      console.error('Error caching wallet balance:', error);
      // Fail silently - cache is not critical
    }
  }

  /**
   * Obtiene balance de wallet desde cache
   */
  async getWalletBalance(userId: string): Promise<number | null> {
    try {
      const key = `wallet:${userId}`;
      const client = redisClient.getClient();
      const balance = await client.get(key);
      
      console.log(JSON.stringify({
        type: 'cache',
        action: 'get',
        key,
        hit: !!balance,
        timestamp: new Date().toISOString()
      }));

      return balance ? parseFloat(balance) : null;
    } catch (error) {
      console.error('Error getting wallet balance from cache:', error);
      return null;
    }
  }

  /**
   * Invalida el cache de wallet cuando hay una transacción
   */
  async invalidateWalletCache(userId: string): Promise<void> {
    try {
      const key = `wallet:${userId}`;
      const client = redisClient.getClient();
      await client.del(key);
      console.log(JSON.stringify({
        type: 'cache',
        action: 'invalidate',
        key,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      console.error('Error invalidating wallet cache:', error);
      // Fail silently
    }
  }

  /**
   * Invalida el cache de email
   */
  async invalidateEmailCache(email: string): Promise<void> {
    try {
      const key = `email:${email}`;
      const client = redisClient.getClient();
      await client.del(key);
      console.log(JSON.stringify({
        type: 'cache',
        action: 'invalidate',
        key,
        timestamp: new Date().toISOString()
      }));
    } catch (error) {
      console.error('Error invalidating email cache:', error);
      // Fail silently
    }
  }
}

export default new CacheService();
