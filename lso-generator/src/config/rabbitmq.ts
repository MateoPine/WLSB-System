import amqp from 'amqplib';

/**
 * RabbitMQ singleton client for LSO Generator
 * Publishes generated fixtures to a queue for the adapter to process
 */
class RabbitMQClient {
  private static instance: RabbitMQClient;
  private connection: any = null;
  private channel: amqp.Channel | null = null;
  private isConnected: boolean = false;

  private exchangeName: string;
  private queueName: string;

  private constructor() {
    this.exchangeName = process.env.RABBITMQ_EXCHANGE || 'lso.generator.output';
    this.queueName = process.env.RABBITMQ_QUEUE || 'lso.generator.output.queue';
  }

  static getInstance(): RabbitMQClient {
    if (!RabbitMQClient.instance) {
      RabbitMQClient.instance = new RabbitMQClient();
    }
    return RabbitMQClient.instance;
  }

  /**
   * Connect to RabbitMQ and configure exchange + queue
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

      await channel.assertExchange(this.exchangeName, 'direct', { durable: true });
      console.log(`✅ Exchange created: ${this.exchangeName} (type: direct)`);

      await channel.assertQueue(this.queueName, { durable: true });
      console.log(`✅ Queue created: ${this.queueName}`);

      await channel.bindQueue(this.queueName, this.exchangeName, 'fixtures');
      console.log('✅ Queue bound with routing key "fixtures"');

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
   * Publish generated fixtures to the exchange
   */
  async publishFixtures(fixtures: any): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      throw new Error('Not connected to RabbitMQ. Call connect() first.');
    }

    try {
      const content = Buffer.from(JSON.stringify(fixtures));

      const published = this.channel.publish(
        this.exchangeName,
        'fixtures',
        content,
        {
          persistent: true,
          contentType: 'application/json',
          timestamp: Date.now(),
        }
      );

      if (published) {
        console.log(`✅ Fixtures published to RabbitMQ (${fixtures.fixtures?.length || 0} events)`);
      }

      return published;
    } catch (error) {
      console.error('❌ Error publishing fixtures:', error);
      throw error;
    }
  }

  /**
   * Publish odds updates to the exchange
   */
  async publishOddsUpdate(update: any): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      throw new Error('Not connected to RabbitMQ. Call connect() first.');
    }

    try {
      const content = Buffer.from(JSON.stringify(update));

      const published = this.channel.publish(
        this.exchangeName,
        'odds_update',
        content,
        {
          persistent: true,
          contentType: 'application/json',
          timestamp: Date.now(),
        }
      );

      if (published) {
        console.log(`✅ Odds update published to RabbitMQ (${update.odds?.length || 0} odds)`);
      }

      return published;
    } catch (error) {
      console.error('❌ Error publishing odds update:', error);
      throw error;
    }
  }

  /**
   * Disconnect from RabbitMQ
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
   * Get configuration info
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
