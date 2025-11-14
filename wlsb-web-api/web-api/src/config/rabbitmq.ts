// config/rabbitmq.ts

export const rabbitmqConfig = {
  url: process.env.RABBITMQ_URL || 'amqp://wlsb:wlsb_rabbitmq_2024@rabbitmq:5672',
  exchange: 'events.topic',
  exchangeType: 'topic' as const,
  queues: {
    webUpdates: 'web.updates.queue'
  },
  routingKeys: {
    oddsUpdated: 'odds.updated'
  },
  options: {
    durable: true,
    reconnectDelay: 5000,
    heartbeat: 30
  }
};
