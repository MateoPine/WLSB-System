import redis from '../config/redis';
import { sequelize } from '../config/database';
import axios from 'axios';
import { QueueMetrics, RedisMetrics, MySQLMetrics, WorkerMetrics, SystemMetrics } from '../types';

class MetricsService {
  private startTime: number = Date.now();
  private rabbitMQUrl: string;
  private rabbitMQUser: string;
  private rabbitMQPassword: string;

  constructor() {
    const url = process.env.RABBITMQ_URL || 'amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672';
    const match = url.match(/amqp:\/\/([^:]+):([^@]+)@([^:]+)/);
    this.rabbitMQUser = match?.[1] || 'wlsb';
    this.rabbitMQPassword = match?.[2] || 'wlsb_rabbitmq_password';
    const host = match?.[3] || 'rabbitmq';
    this.rabbitMQUrl = `http://${host}:15672/api`;
  }

  async collect(): Promise<SystemMetrics> {
    const [rabbitMetrics, redisMetrics, mysqlMetrics] = await Promise.all([
      this.getRabbitMQMetrics(),
      this.getRedisMetrics(),
      this.getMySQLMetrics()
    ]);

    return {
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.floor((Date.now() - this.startTime) / 1000),
      node_env: process.env.NODE_ENV || 'development',
      rabbitmq: rabbitMetrics,
      redis: redisMetrics,
      mysql: mysqlMetrics,
      workers: this.getWorkerMetrics()
    };
  }

  private async getRabbitMQMetrics(): Promise<{ connected: boolean; queues: QueueMetrics[] }> {
    try {
      const response = await axios.get(`${this.rabbitMQUrl}/queues`, {
        auth: {
          username: this.rabbitMQUser,
          password: this.rabbitMQPassword
        },
        timeout: 5000
      });

      const queues: QueueMetrics[] = response.data
        .filter((q: any) => q.name.includes('lso') || q.name.includes('notification') || q.name.includes('audit'))
        .map((q: any) => ({
          name: q.name,
          messages_ready: q.messages_ready || 0,
          messages_unacked: q.messages_unacknowledged || 0,
          consumers: q.consumers || 0
        }));

      return { connected: true, queues };
    } catch (error) {
      return { connected: false, queues: [] };
    }
  }

  private async getRedisMetrics(): Promise<RedisMetrics> {
    try {
      const info = await redis.info();
      const dbInfo = await redis.info('keyspace');

      // Parse INFO response
      const usedMemory = info.match(/used_memory_human:(\S+)/)?.[1] || '0B';
      const connectedClients = parseInt(info.match(/connected_clients:(\d+)/)?.[1] || '0');
      const keyspaceHits = parseInt(info.match(/keyspace_hits:(\d+)/)?.[1] || '0');
      const keyspaceMisses = parseInt(info.match(/keyspace_misses:(\d+)/)?.[1] || '0');

      // Parse keyspace for key count
      const keysMatch = dbInfo.match(/keys=(\d+)/);
      const keysCount = keysMatch ? parseInt(keysMatch[1]) : 0;

      // Calculate hit rate
      const totalOps = keyspaceHits + keyspaceMisses;
      const hitRate = totalOps > 0 ? (keyspaceHits / totalOps) * 100 : 0;

      return {
        connected: true,
        used_memory_human: usedMemory,
        connected_clients: connectedClients,
        keys_count: keysCount,
        hit_rate: Math.round(hitRate * 100) / 100
      };
    } catch (error) {
      return {
        connected: false,
        used_memory_human: '0B',
        connected_clients: 0,
        keys_count: 0,
        hit_rate: 0
      };
    }
  }

  private async getMySQLMetrics(): Promise<MySQLMetrics> {
    try {
      const pool = (sequelize as any).connectionManager.pool;

      return {
        connected: true,
        pool_size: pool?.size || 0,
        pool_available: pool?.available || 0,
        pool_waiting: pool?.pending || 0
      };
    } catch (error) {
      return {
        connected: false,
        pool_size: 0,
        pool_available: 0,
        pool_waiting: 0
      };
    }
  }

  private getWorkerMetrics(): WorkerMetrics {
    // These would ideally be tracked by the actual workers
    return {
      outbox_publisher: {
        status: 'running',
        last_run: new Date().toISOString()
      },
      audit_worker: {
        status: 'running',
        last_run: new Date().toISOString()
      }
    };
  }
}

export default new MetricsService();
