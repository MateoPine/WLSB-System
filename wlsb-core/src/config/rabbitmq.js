const amqp = require('amqplib');
const config = require('./env');

let connection = null;
let channel = null;

async function connectRabbitMQ() {
  try {
    if (connection && channel) {
      console.log('[RabbitMQ] Already connected');
      return channel;
    }
    
    console.log('[RabbitMQ] Connecting to:', config.rabbitmq.url);
    connection = await amqp.connect(config.rabbitmq.url);
    
    // Handle connection errors
    connection.on('error', (err) => {
      console.error('[RabbitMQ] Connection error:', err);
    });
    
    connection.on('close', () => {
      console.log('[RabbitMQ] Connection closed');
      connection = null;
      channel = null;
    });
    
    // Create channel
    channel = await connection.createChannel();
    
    // Assert exchange (topic for event routing)
    await channel.assertExchange('events.topic', 'topic', {
      durable: true,
      autoDelete: false
    });
    
    console.log('[RabbitMQ] ✅ Connected successfully');
    console.log('[RabbitMQ] Exchange "events.topic" ready');
    
    return channel;
  } catch (error) {
    console.error('[RabbitMQ] Connection failed:', error.message);
    throw error;
  }
}

async function getChannel() {
  if (!channel) {
    return await connectRabbitMQ();
  }
  return channel;
}

// Create a new channel for consumers (workers need their own channels)
async function createChannel() {
  if (!connection) {
    await connectRabbitMQ();
  }
  const newChannel = await connection.createChannel();
  return newChannel;
}

async function publishEvent(routingKey, eventData) {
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
    console.error(`[RabbitMQ] ❌ Failed to publish ${routingKey}:`, error.message);
    throw error;
  }
}

async function closeRabbitMQ() {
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

module.exports = {
  connectRabbitMQ,
  getChannel,
  createChannel,
  publishEvent,
  closeRabbitMQ
};