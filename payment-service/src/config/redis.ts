import Redis from 'ioredis';

const redisClient = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  retryStrategy: (times: number) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
});

redisClient.on('connect', () => {
  console.log('[PaymentService] ✅ Redis connected');
});

redisClient.on('error', (err) => {
  console.error('[PaymentService] ❌ Redis error:', err);
});

redisClient.on('ready', () => {
  console.log('[PaymentService] 🔄 Redis ready');
});

export default redisClient;
