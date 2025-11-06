import { createClient, RedisClientType } from 'redis';

/**
 * Cliente singleton de Redis para deduplicación
 */
class RedisClient {
  private static instance: RedisClient;
  private client: RedisClientType | null = null;
  private isConnected: boolean = false;

  private constructor() {}

  static getInstance(): RedisClient {
    if (!RedisClient.instance) {
      RedisClient.instance = new RedisClient();
    }
    return RedisClient.instance;
  }

  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    const redisHost = process.env.REDIS_HOST || 'localhost';
    const redisPort = parseInt(process.env.REDIS_PORT || '6379', 10);
    const redisPassword = process.env.REDIS_PASSWORD;

    console.log(`📡 Conectando a Redis: ${redisHost}:${redisPort}`);

    this.client = createClient({
      socket: {
        host: redisHost,
        port: redisPort,
      },
      password: redisPassword || undefined,
    });

    this.client.on('error', (err) => {
      console.error('❌ Redis error:', err);
    });

    this.client.on('connect', () => {
      console.log('✅ Conectado a Redis');
    });

    await this.client.connect();
    this.isConnected = true;
  }

  async disconnect(): Promise<void> {
    if (this.client && this.isConnected) {
      await this.client.quit();
      this.isConnected = false;
      console.log('👋 Desconectado de Redis');
    }
  }

  /**
   * Verifica si un evento ya existe (deduplicación)
   */
  async isDuplicate(eventId: string): Promise<boolean> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    const exists = await this.client.exists(key);
    return exists === 1;
  }

  /**
   * Marca un evento como procesado
   */
  async markAsProcessed(eventId: string, ttlDays: number = 7): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    const ttlSeconds = ttlDays * 24 * 60 * 60;
    
    await this.client.set(key, '1', {
      EX: ttlSeconds,
    });
  }

  /**
   * Obtiene información de un evento
   */
  async getEventInfo(eventId: string): Promise<string | null> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    return await this.client.get(key);
  }

  /**
   * Elimina un evento (útil para testing)
   */
  async removeEvent(eventId: string): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    await this.client.del(key);
  }

  /**
   * Limpia todas las keys de eventos (útil para testing)
   */
  async clearAllEvents(): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const keys = await this.client.keys('event:*');
    if (keys.length > 0) {
      await this.client.del(keys);
      console.log(`🗑️  Eliminados ${keys.length} eventos de Redis`);
    }
  }

  /**
   * Obtiene estadísticas de Redis
   */
  async getStats(): Promise<{ totalEvents: number; memoryUsed: string }> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const keys = await this.client.keys('event:*');
    const info = await this.client.info('memory');
    
    // Parsear memoria usada
    const memoryMatch = info.match(/used_memory_human:([^\r\n]+)/);
    const memoryUsed = memoryMatch ? memoryMatch[1] : 'Unknown';

    return {
      totalEvents: keys.length,
      memoryUsed,
    };
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    if (!this.client) {
      return false;
    }

    try {
      const result = await this.client.ping();
      return result === 'PONG';
    } catch {
      return false;
    }
  }
}

export default RedisClient.getInstance();
