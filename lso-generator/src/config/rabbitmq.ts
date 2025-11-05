import amqp from 'amqplib';

/**
 * Cliente singleton de RabbitMQ para LSO Generator
 * Publica fixtures generados a una cola para que el adapter los procese
 */
class RabbitMQClient {
  private static instance: RabbitMQClient;
  private connection: any = null;
  private channel: amqp.Channel | null = null;
  private isConnected: boolean = false;

  private exchangeName: string;
  private queueName: string;

  private constructor() {
    // Cola donde el generator publica fixtures sin firmar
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

      // Configurar exchange (tipo direct para routing simple)
      await channel.assertExchange(this.exchangeName, 'direct', {
        durable: true,
      });
      console.log(`✅ Exchange creado: ${this.exchangeName} (tipo: direct)`);

      // Configurar queue
      await channel.assertQueue(this.queueName, {
        durable: true,
      });
      console.log(`✅ Queue creada: ${this.queueName}`);

      // Bind queue al exchange
      await channel.bindQueue(
        this.queueName,
        this.exchangeName,
        'fixtures' // routing key
      );
      console.log('✅ Queue bindeada: routing key "fixtures"');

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
   * Publica fixtures generados al exchange
   */
  async publishFixtures(fixtures: any): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      throw new Error('No conectado a RabbitMQ. Llama connect() primero.');
    }

    try {
      const content = Buffer.from(JSON.stringify(fixtures));

      const published = this.channel.publish(
        this.exchangeName,
        'fixtures', // routing key
        content,
        {
          persistent: true,
          contentType: 'application/json',
          timestamp: Date.now(),
        }
      );

      if (published) {
        console.log(`✅ Fixtures publicados a RabbitMQ (${fixtures.fixtures?.length || 0} eventos)`);
      }

      return published;
    } catch (error) {
      console.error('❌ Error publicando fixtures:', error);
      throw error;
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
