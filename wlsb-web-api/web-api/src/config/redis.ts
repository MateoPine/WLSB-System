import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

class RedisClient {
  private client: Redis | null = null;

  connect(): Redis {
    try {
      this.client = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: Number(process.env.REDIS_PORT) || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        retryStrategy: (times: number) => {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
        reconnectOnError: (err: Error) => {
          console.error('❌ Redis reconnect on error:', err.message);
          return true;
        }
      });

      this.client.on('connect', () => {
        console.log('✅ Redis connected successfully');
      });

      this.client.on('error', (err: Error) => {
        console.error('❌ Redis connection error:', err.message);
      });

      this.client.on('ready', () => {
        console.log('✅ Redis ready to accept commands');
      });

      return this.client;
    } catch (error) {
      console.error('❌ Failed to create Redis client:', (error as Error).message);
      throw error;
    }
  }

  getClient(): Redis {
    if (!this.client) {
      throw new Error('Redis client not initialized. Call connect() first.');
    }
    return this.client;
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      console.log('✅ Redis disconnected');
    }
  }
}

// Singleton instance
const redisClient = new RedisClient();

export default redisClient;
