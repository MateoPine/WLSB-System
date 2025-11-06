import amqp, { Channel } from 'amqplib';

/**
 * Cliente singleton de RabbitMQ
 * Maneja conexión, channel, exchange y queue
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
   * Conecta a RabbitMQ y configura exchange + queue
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      console.log('⚠️  Ya conectado a RabbitMQ');
      return;
    }

    const url = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
    console.log(`📡 Conectando a RabbitMQ: ${url}`);

    try {
      // Crear conexión
      const connection = await amqp.connect(url);
      this.connection = connection;
      console.log('✅ Conexión establecida');

      // Crear channel
      const channel = await connection.createChannel();
      this.channel = channel;
      console.log('✅ Channel creado');

      // Configurar exchange (tipo topic para routing)
      await channel.assertExchange(this.exchangeName, 'topic', {
        durable: true,
      });
      console.log(`✅ Exchange creado: ${this.exchangeName} (tipo: topic)`);

      // Configurar queue con soporte de prioridades
      await channel.assertQueue(this.queueName, {
        durable: true,
        arguments: {
          'x-max-priority': 10, // Máxima prioridad: 10
        },
      });
      console.log(`✅ Queue creada: ${this.queueName} (max-priority: 10)`);

      // Bind queue al exchange con routing keys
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
      console.log('✅ Queue bindeada: lso.events.*, lso.odds.*');

      this.isConnected = true;

      // Handlers de eventos
      connection.on('error', (err: Error) => {
        console.error('❌ RabbitMQ connection error:', err);
        this.isConnected = false;
      });

      connection.on('close', () => {
        console.log('👋 RabbitMQ connection closed');
        this.isConnected = false;
      });

    } catch (error) {
      console.error('❌ Error conectando a RabbitMQ:', error);
      throw error;
    }
  }

  /**
   * Publica un mensaje al exchange con routing key y prioridad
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
          persistent: true, // Mensaje persiste en disco
          priority: priority, // Prioridad (0-10)
          contentType: 'application/json',
          timestamp: Date.now(),
        }
      );

      return published;
    } catch (error) {
      console.error('❌ Error publicando mensaje:', error);
      throw error;
    }
  }

  /**
   * Publica múltiples mensajes (batch)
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
   * Obtiene estadísticas de la queue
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
      console.error('❌ Error obteniendo stats:', error);
      return null;
    }
  }

  /**
   * Desconecta de RabbitMQ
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
    console.log('👋 Desconectado de RabbitMQ');
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    return this.isConnected;
  }

  /**
   * Obtiene info de configuración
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
