import amqp, { Channel, Connection, ConsumeMessage } from 'amqplib';
import { RabbitMQConfig, RabbitMQMessage } from '../types';

export class RabbitMQConsumer {
  private connection: Connection | null = null;
  private channel: Channel | null = null;
  private config: RabbitMQConfig;
  private isConnected: boolean = false;

  constructor(config: RabbitMQConfig) {
    this.config = config;
  }

  /**
   * Connect to RabbitMQ and setup channel
   */
  async connect(): Promise<void> {
    try {
      console.log(`[RabbitMQ] Connecting to ${this.config.url}...`);
      this.connection = await amqp.connect(this.config.url) as any;
      this.channel = await (this.connection as any).createChannel();

      // Assert queue with durability
      await this.channel!.assertQueue(this.config.queue, {
        durable: true,
        arguments: {
          'x-message-ttl': 3600000, // 1 hour max in queue
        },
      });

      // Bind queue to exchange with routing keys
      // Listen to all notification events (notification.*)
      await this.channel!.bindQueue(this.config.queue, this.config.exchange, 'notification.#');
      
      // Also listen to result and report events (backward compatibility)
      await this.channel!.bindQueue(this.config.queue, this.config.exchange, 'result.set');
      await this.channel!.bindQueue(this.config.queue, this.config.exchange, 'week.report');

      this.isConnected = true;
      console.log(`[RabbitMQ] Connected successfully`);
      console.log(`[RabbitMQ] Queue: ${this.config.queue}`);
      console.log(`[RabbitMQ] Listening to routing keys: notification.#, result.set, week.report`);

      // Handle connection errors
      this.connection!.on('error', (err) => {
        console.error('[RabbitMQ] Connection error:', err);
        this.isConnected = false;
      });

      this.connection!.on('close', () => {
        console.log('[RabbitMQ] Connection closed');
        this.isConnected = false;
        // Auto-reconnect after 5 seconds
        setTimeout(() => this.connect(), 5000);
      });
    } catch (error) {
      console.error('[RabbitMQ] Failed to connect:', error);
      this.isConnected = false;
      throw error;
    }
  }

  /**
   * Start consuming messages
   */
  async consume(handler: (message: RabbitMQMessage) => Promise<void>): Promise<void> {
    if (!this.channel) {
      throw new Error('Channel not initialized. Call connect() first.');
    }

    // Set prefetch to 1 to process one message at a time
    await this.channel.prefetch(1);

    // Start consuming
    await this.channel.consume(
      this.config.queue,
      async (msg: ConsumeMessage | null) => {
        if (!msg) {
          return;
        }

        const startTime = Date.now();
        try {
          // Parse message content
          const content = JSON.parse(msg.content.toString());
          const routingKey = msg.fields.routingKey;

          console.log(`[RabbitMQ] Received message with routing key: ${routingKey}`);

          const rabbitMQMessage: RabbitMQMessage = {
            routingKey,
            data: content,
            timestamp: Date.now(),
            messageId: msg.properties.messageId,
          };

          // Process message with handler
          await handler(rabbitMQMessage);

          // ACK message after successful processing
          this.channel?.ack(msg);

          const duration = Date.now() - startTime;
          console.log(`[RabbitMQ] Message processed successfully in ${duration}ms`);
        } catch (error) {
          console.error('[RabbitMQ] Error processing message:', error);

          // Retry logic with exponential backoff
          const retries = (msg.properties.headers?.['x-retry-count'] as number) || 0;

          if (retries < 3) {
            console.log(`[RabbitMQ] Retrying message (attempt ${retries + 1}/3)`);
            // NACK with requeue after delay
            setTimeout(() => {
              if (this.channel) {
                msg.properties.headers = msg.properties.headers || {};
                msg.properties.headers['x-retry-count'] = retries + 1;
                this.channel.nack(msg, false, true);
              }
            }, Math.pow(2, retries) * 1000); // 1s, 2s, 4s
          } else {
            // Max retries reached, send to DLQ
            console.error('[RabbitMQ] Max retries reached, rejecting message');
            this.channel?.nack(msg, false, false);
          }
        }
      },
      { noAck: false }
    );

    console.log(`[RabbitMQ] Consumer started on queue: ${this.config.queue}`);
  }

  /**
   * Check if connection is healthy
   */
  async isHealthy(): Promise<boolean> {
    return this.isConnected && this.connection !== null && this.channel !== null;
  }

  /**
   * Close connection gracefully
   */
  async close(): Promise<void> {
    try {
      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }
      if (this.connection) {
        await (this.connection as any).close();
        this.connection = null;
      }
      this.isConnected = false;
      console.log('[RabbitMQ] Connection closed successfully');
    } catch (error) {
      console.error('[RabbitMQ] Error closing connection:', error);
      throw error;
    }
  }

  /**
   * Get connection status
   */
  getConnectionStatus(): { connected: boolean; queue: string } {
    return {
      connected: this.isConnected,
      queue: this.config.queue,
    };
  }
}
