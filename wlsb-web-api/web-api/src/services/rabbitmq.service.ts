// services/rabbitmq.service.ts
import * as amqp from 'amqplib';
import { rabbitmqConfig } from '../config/rabbitmq';

type MessageHandler = (data: any) => void | Promise<void>;

class RabbitMQService {
  private connection: any = null; // amqp.Connection
  private channel: any = null; // amqp.Channel
  private isConnected: boolean = false;
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor() {
    console.log('[RabbitMQService] 📬 Initialized');
  }

  /**
   * Conectar a RabbitMQ con retry automático
   */
  async connect(): Promise<void> {
    try {
      console.log('[RabbitMQService] 🔌 Connecting to RabbitMQ...', {
        url: rabbitmqConfig.url.replace(/\/\/.*@/, '//<credentials>@') // Ocultar credenciales en log
      });

      this.connection = await amqp.connect(rabbitmqConfig.url, {
        heartbeat: rabbitmqConfig.options.heartbeat
      });

      this.channel = await this.connection.createChannel();

      // Assert exchange
      await this.channel.assertExchange(
        rabbitmqConfig.exchange,
        rabbitmqConfig.exchangeType,
        { durable: rabbitmqConfig.options.durable }
      );

      this.isConnected = true;

      console.log('[RabbitMQService] ✅ Connected to RabbitMQ', {
        exchange: rabbitmqConfig.exchange,
        exchangeType: rabbitmqConfig.exchangeType
      });

      // Manejar cierre de conexión
      this.connection.on('close', () => {
        console.log('[RabbitMQService] ⚠️ Connection closed, attempting reconnect...');
        this.isConnected = false;
        this.scheduleReconnect();
      });

      this.connection.on('error', (err: any) => {
        console.error('[RabbitMQService] ❌ Connection error:', err.message);
        this.isConnected = false;
      });

    } catch (error: any) {
      console.error('[RabbitMQService] ❌ Failed to connect:', error.message);
      this.isConnected = false;
      this.scheduleReconnect();
      throw error;
    }
  }

  /**
   * Programar reconexión automática
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return; // Ya hay un timer activo
    }

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      console.log('[RabbitMQService] 🔄 Attempting to reconnect...');
      try {
        await this.connect();
      } catch (error) {
        // connect() ya programa el siguiente retry
      }
    }, rabbitmqConfig.options.reconnectDelay);
  }

  /**
   * Configurar consumer para web.updates.queue
   * Callback recibe los datos parseados del mensaje
   */
  async setupWebUpdatesConsumer(handler: MessageHandler): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel not initialized. Call connect() first.');
    }

    const queueName = rabbitmqConfig.queues.webUpdates;
    const routingKey = rabbitmqConfig.routingKeys.oddsUpdated;

    try {
      // Assert queue
      await this.channel.assertQueue(queueName, {
        durable: true,
        arguments: {
          'x-message-ttl': 60000 // Mensajes expiran en 1 minuto (odds stale)
        }
      });

      // Bind queue al exchange con routing key
      await this.channel.bindQueue(queueName, rabbitmqConfig.exchange, routingKey);

      console.log('[RabbitMQService] 📥 Queue setup complete', {
        queue: queueName,
        exchange: rabbitmqConfig.exchange,
        routingKey: routingKey
      });

      // Consumir mensajes
      await this.channel.consume(queueName, async (msg: any) => {
        if (!msg) {
          console.warn('[RabbitMQService] ⚠️ Received null message');
          return;
        }

        try {
          const data = JSON.parse(msg.content.toString());
          
          console.log('[RabbitMQService] 📨 Message received', {
            type: 'odds-update',
            eventId: data.eventId,
            routingKey: msg.fields.routingKey
          });

          // Ejecutar handler
          await handler(data);

          // ACK manual después de procesamiento exitoso
          this.channel?.ack(msg);

        } catch (error: any) {
          console.error('[RabbitMQService] ❌ Error processing message:', {
            error: error.message,
            messageId: msg.properties.messageId
          });

          // ACK de todas formas para evitar requeue infinito
          // En producción: considerar DLQ (Dead Letter Queue)
          this.channel?.ack(msg);
        }
      }, { noAck: false }); // ACK manual

      console.log('[RabbitMQService] 👂 Listening for messages on', queueName);

    } catch (error: any) {
      console.error('[RabbitMQService] ❌ Failed to setup consumer:', error.message);
      throw error;
    }
  }

  /**
   * Verificar si está conectado
   */
  isReady(): boolean {
    return this.isConnected && this.channel !== null;
  }

  /**
   * Cerrar conexión (graceful shutdown)
   */
  async close(): Promise<void> {
    try {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }

      if (this.connection) {
        await this.connection.close();
        this.connection = null;
      }

      this.isConnected = false;
      console.log('[RabbitMQService] 👋 Disconnected');
    } catch (error: any) {
      console.error('[RabbitMQService] ❌ Error during close:', error.message);
    }
  }
}

// Singleton export
export default new RabbitMQService();
