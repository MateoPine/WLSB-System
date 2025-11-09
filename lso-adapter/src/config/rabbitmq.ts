import amqp, { Channel } from 'amqplib';

/**
 * RabbitMQ singleton client
 * Manages connection, channel, exchange and queue
 */
class RabbitMQClient {
  private static instance: RabbitMQClient;
  private connection: any = null;
  private channel: Channel | null = null;
  private isConnected: boolean = false;

  private exchangeName: string;
  private queueName: string;

  private constructor() {
    this.exchangeName = process.env.RABBITMQ_EXCHANGE || 'lso.incoming';
    this.queueName = process.env.RABBITMQ_QUEUE || 'lso.incoming.queue';
  }

  static getInstance(): RabbitMQClient {
    if (!RabbitMQClient.instance) {
      RabbitMQClient.instance = new RabbitMQClient();
    }
    return RabbitMQClient.instance;
  }

  /**
   * Connects to RabbitMQ and configures the exchange + queue
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      console.log('⚠️  Already connected to RabbitMQ');
      return;
    }

    const url = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
  console.log(`📡 Connecting to RabbitMQ: ${url}`);

    try {
      const connection = await amqp.connect(url);
      this.connection = connection;
  console.log('✅ Connection established');

      const channel = await connection.createChannel();
      this.channel = channel;
  console.log('✅ Channel created');

      await channel.assertExchange(this.exchangeName, 'topic', {
        durable: true,
      });
  console.log(`✅ Exchange created: ${this.exchangeName} (type: topic)`);

      await channel.assertQueue(this.queueName, {
        durable: true,
        arguments: {
          'x-max-priority': 10,
        },
      });
  console.log(`✅ Queue created: ${this.queueName} (max-priority: 10)`);

      await channel.bindQueue(
        this.queueName,
        this.exchangeName,
        'lso.events.*'
      );
      await channel.bindQueue(
        this.queueName,
        this.exchangeName,
        'lso.odds.*'
      );
  console.log('✅ Queue bound: lso.events.*, lso.odds.*');

      this.isConnected = true;

      connection.on('error', (err: Error) => {
        console.error('❌ RabbitMQ connection error:', err);
        this.isConnected = false;
      });

      connection.on('close', () => {
        console.log('👋 RabbitMQ connection closed');
        this.isConnected = false;
      });

    } catch (error) {
      console.error('❌ Error connecting to RabbitMQ:', error);
      throw error;
    }
  }

  /**
   * Publishes a message to the exchange with a routing key and priority
   */
  async publish(
    routingKey: string,
    message: object,
    priority: number = 5
  ): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      throw new Error('RabbitMQ not connected. Call connect() first.');
    }

    try {
      const content = Buffer.from(JSON.stringify(message));

      const published = this.channel.publish(
        this.exchangeName,
        routingKey,
        content,
        {
          persistent: true,
          priority: priority,
          contentType: 'application/json',
          timestamp: Date.now(),
        }
      );

      return published;
    } catch (error) {
      console.error('❌ Error publishing message:', error);
      throw error;
    }
  }

  /**
   * Publishes multiple messages as a batch
   */
  async publishBatch(
    messages: Array<{
      routingKey: string;
      message: object;
      priority: number;
    }>
  ): Promise<number> {
    let published = 0;

    for (const msg of messages) {
      const success = await this.publish(
        msg.routingKey,
        msg.message,
        msg.priority
      );
      if (success) published++;
    }

    return published;
  }

  /**
   * Gets statistics for the queue
   */
  async getQueueStats(): Promise<{
    queue: string;
    messageCount: number;
    consumerCount: number;
  } | null> {
    if (!this.channel || !this.isConnected) {
      return null;
    }

    try {
      const info = await this.channel.checkQueue(this.queueName);
      return {
        queue: this.queueName,
        messageCount: info.messageCount,
        consumerCount: info.consumerCount,
      };
    } catch (error) {
      console.error('❌ Error getting stats:', error);
      return null;
    }
  }

  /**
   * Disconnects from RabbitMQ
   */
  async disconnect(): Promise<void> {
    if (this.channel) {
      await this.channel.close();
      this.channel = null;
    }

    if (this.connection) {
      await this.connection.close();
      this.connection = null;
    }

    this.isConnected = false;
    console.log('👋 Disconnected from RabbitMQ');
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    return this.isConnected;
  }

  /**
   * Gets configuration info
   */
  getConfig(): {
    exchange: string;
    queue: string;
    connected: boolean;
  } {
    return {
      exchange: this.exchangeName,
      queue: this.queueName,
      connected: this.isConnected,
    };
  }
}

export default RabbitMQClient.getInstance();
