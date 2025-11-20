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

/**
 * DÍA 15: Get connection for health checks
 */
function getConnection(): AmqpConnection | null {
  return connection;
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

/**
 * Crea un canal consumer con prefetch configurado
 */
async function createConsumerChannel(prefetchCount: number = 10): Promise<AmqpChannel> {
  if (!connection) {
    await connectRabbitMQ();
  }
  
  const consumerChannel = await connection.createChannel();
  
  // Configurar prefetch para QoS
  await consumerChannel.prefetch(prefetchCount);
  
  console.log(`[RabbitMQ] Consumer channel created with prefetch=${prefetchCount}`);
  
  return consumerChannel;
}

/**
 * Consume mensajes de una cola
 */
async function consumeQueue(
  queueName: string,
  onMessage: (msg: amqp.ConsumeMessage) => Promise<void>,
  prefetchCount: number = 10
): Promise<{ channel: AmqpChannel; consumerTag: string }> {
  const consumerChannel = await createConsumerChannel(prefetchCount);
  
  // Asegurar que la cola existe (con mismos argumentos que el adapter)
  await consumerChannel.assertQueue(queueName, {
    durable: true,
    arguments: {
      'x-max-priority': 10, // Debe coincidir con el adapter
    },
  });
  
  console.log(`[RabbitMQ] Waiting for messages in queue: ${queueName}`);
  
  // Consumir mensajes
  const { consumerTag } = await consumerChannel.consume(
    queueName,
    async (msg) => {
      if (msg) {
        try {
          await onMessage(msg);
          // El ACK debe ser manual en el handler
        } catch (error) {
          console.error('[RabbitMQ] Error processing message:', error);
          // El NACK debe ser manual en el handler
        }
      }
    },
    {
      noAck: false, // Requerir ACK manual
    }
  );
  
  return { channel: consumerChannel, consumerTag };
}

export {
  connectRabbitMQ,
  getChannel,
  getConnection,
  createChannel,
  createConsumerChannel,
  consumeQueue,
  publishEvent,
  closeRabbitMQ
};
