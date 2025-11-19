export interface QueueMetrics {
  name: string;
  messages_ready: number;
  messages_unacked: number;
  consumers: number;
}

export interface RedisMetrics {
  connected: boolean;
  used_memory_human: string;
  connected_clients: number;
  keys_count: number;
  hit_rate: number;
}

export interface MySQLMetrics {
  connected: boolean;
  pool_size: number;
  pool_available: number;
  pool_waiting: number;
}

export interface WorkerMetrics {
  outbox_publisher: {
    status: string;
    last_run: string | null;
  };
  audit_worker: {
    status: string;
    last_run: string | null;
  };
}

export interface SystemMetrics {
  timestamp: string;
  uptime_seconds: number;
  node_env: string;
  rabbitmq: {
    connected: boolean;
    queues: QueueMetrics[];
  };
  redis: RedisMetrics;
  mysql: MySQLMetrics;
  workers: WorkerMetrics;
}
