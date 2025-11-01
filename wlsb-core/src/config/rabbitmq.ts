import * as amqp from 'amqplib';
import config from './env';

type AmqpConnection = any; // Use any for connection due to type issues
type AmqpChannel = amqp.Channel;

let connection: AmqpConnection | null = null;
let channel: AmqpChannel | null = null;

async function connectRabbitMQ(): Promise<AmqpChannel> {
  try {
    if (connection && channel) {
      console.log('[RabbitMQ] Already connected');
      return channel;
    }
    
    console.log('[RabbitMQ] Connecting to:', config.rabbitmq.url);
    connection = await amqp.connect(config.rabbitmq.url);
    
    connection.on('error', (err: Error) => {
      console.error('[RabbitMQ] Connection error:', err);
    });
    
    connection.on('close', () => {
      console.log('[RabbitMQ] Connection closed');
      connection = null;
      channel = null;
    });

    channel = await connection.createChannel();
    
    if (!channel) {
      throw new Error('Failed to create channel');
    }
    
    await channel.assertExchange('events.topic', 'topic', {
      durable: true,
      autoDelete: false
    });
    
    console.log('[RabbitMQ] ✅ Connected successfully');
    console.log('[RabbitMQ] Exchange "events.topic" ready');
    
    return channel;
  } catch (error) {
    console.error('[RabbitMQ] Connection failed:', (error as Error).message);
    throw error;
  }
}

async function getChannel(): Promise<AmqpChannel> {
  if (!channel) {
    return await connectRabbitMQ();
  }
  return channel;
}

async function createChannel(): Promise<AmqpChannel> {
  if (!connection) {
    await connectRabbitMQ();
  }
  const newChannel = await connection.createChannel();
  return newChannel;
}

async function publishEvent(routingKey: string, eventData: any): Promise<boolean> {
  try {
    const ch = await getChannel();
    
    console.log(`[RabbitMQ] 📤 Publishing with routing key: "${routingKey}"`);
    
    const message = Buffer.from(JSON.stringify(eventData));
    
    const published = ch.publish(
      'events.topic',
      routingKey,
      message,
      {
        persistent: true,
        contentType: 'application/json',
        timestamp: Date.now()
      }
    );
    
    if (published) {
      console.log(`[RabbitMQ] ✅ Published event: ${routingKey}`);
    } else {
      console.warn(`[RabbitMQ] ⚠️ Event buffered: ${routingKey}`);
    }
    
    return published;
  } catch (error) {
    console.error(`[RabbitMQ] ❌ Failed to publish ${routingKey}:`, (error as Error).message);
    throw error;
  }
}

async function closeRabbitMQ(): Promise<void> {
  try {
    if (channel) {
      await channel.close();
      channel = null;
    }
    
    if (connection) {
      await connection.close();
      connection = null;
    }
    
    console.log('[RabbitMQ] Connection closed gracefully');
  } catch (error) {
    console.error('[RabbitMQ] Error closing connection:', error);
  }
}

export {
  connectRabbitMQ,
  getChannel,
  createChannel,
  publishEvent,
  closeRabbitMQ
};
