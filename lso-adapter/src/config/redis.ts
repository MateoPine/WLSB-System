import { createClient, RedisClientType } from 'redis';

/**
 * Redis singleton client for deduplication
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

  console.log(`📡 Connecting to Redis: ${redisHost}:${redisPort}`);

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
      console.log('✅ Connected to Redis');
    });

    await this.client.connect();
    this.isConnected = true;
  }

  async disconnect(): Promise<void> {
    if (this.client && this.isConnected) {
      await this.client.quit();
      this.isConnected = false;
      console.log('👋 Disconnected from Redis');
    }
  }

  /**
   * Checks if an event already exists (deduplication)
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
   * Marks an event as processed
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
   * Gets information for an event
   */
  async getEventInfo(eventId: string): Promise<string | null> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    return await this.client.get(key);
  }

  /**
   * Removes an event (useful for testing)
   */
  async removeEvent(eventId: string): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const key = `event:${eventId}`;
    await this.client.del(key);
  }

  /**
   * Clears all event keys (useful for testing)
   */
  async clearAllEvents(): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const keys = await this.client.keys('event:*');
    if (keys.length > 0) {
      await this.client.del(keys);
      console.log(`🗑️  Removed ${keys.length} events from Redis`);
    }
  }

  /**
   * Gets Redis statistics
   */
  async getStats(): Promise<{ totalEvents: number; memoryUsed: string }> {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }

    const keys = await this.client.keys('event:*');
    const info = await this.client.info('memory');
    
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
