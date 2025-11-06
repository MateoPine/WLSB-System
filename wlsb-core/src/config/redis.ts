import Redis from 'ioredis';
import config from './env';

// Cliente Redis principal
const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
});

redis.on('connect', () => {
  console.log('[Redis] ✅ Connected successfully');
});

redis.on('error', (err) => {
  console.error('[Redis] ❌ Connection error:', err);
});

redis.on('reconnecting', () => {
  console.log('[Redis] 🔄 Reconnecting...');
});

export default redis;
export { redis };
