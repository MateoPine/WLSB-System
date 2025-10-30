import * as amqp from 'amqplib';
import { createChannel } from '../config/rabbitmq';
import { connectMongo } from '../config/mongodb';
import AuditLog from '../models/AuditLog';

type AmqpChannel = amqp.Channel;

class AuditWorker {
  private isRunning: boolean = false;
  private queueName: string = 'audit_logs_queue';
  private channel: AmqpChannel | null = null;
  
  async start(): Promise<void> {
    if (this.isRunning) {
      console.log('[AuditWorker] Already running');
      return;
    }
    
    try {
      this.isRunning = true;
      console.log('[AuditWorker] 🚀 Starting worker...');
      
      this.channel = await createChannel();
      await connectMongo();
      
      // Assert queue
      await this.channel.assertQueue(this.queueName, {
        durable: true,
        autoDelete: false
      });
      
      console.log(`[AuditWorker] Queue "${this.queueName}" asserted`);
      
      // Bind queue to exchange with pattern audit.# (not audit.*)
      await this.channel.bindQueue(this.queueName, 'events.topic', 'audit.#');
      
      console.log(`[AuditWorker] Listening to queue: ${this.queueName}`);
      console.log('[AuditWorker] Bound to pattern: audit.#');
      
      // Consume messages
      console.log('[AuditWorker] Calling channel.consume...');
      await this.channel.consume(this.queueName, async (msg: amqp.ConsumeMessage | null) => {
        if (!msg) {
          console.log('[AuditWorker] ⚠️ Received null message');
          return;
        }
        
        try {
          console.log(`[AuditWorker] 📨 Received message: ${msg.fields.routingKey}`);
          const eventData = JSON.parse(msg.content.toString());
          
          // Crear documento usando modelo Mongoose
          const auditLog = new AuditLog({
            aggregateId: eventData.aggregateId,
            aggregateType: eventData.aggregateType,
            eventType: eventData.eventType,
            data: eventData.data || eventData.payload || eventData,
            metadata: {
              timestamp: new Date(),
              source: eventData.source || eventData.metadata?.source || 'core',
              correlationId: eventData.metadata?.correlationId,
              ...eventData.metadata
            },
            actor: eventData.actor,
            timestamp: new Date()
          });
          
          // Save to MongoDB usando Mongoose
          await auditLog.save();
          console.log(`[AuditWorker] ✅ Saved to MongoDB: ${eventData.eventType}`);

          this.channel!.ack(msg);
          
        } catch (error) {
          console.error('[AuditWorker] ❌ Error processing message:', error);
          this.channel!.nack(msg, false, true);
        }
      }, { noAck: false });
      
      console.log('[AuditWorker] ✅ Worker started successfully');
      
    } catch (error) {
      console.error('[AuditWorker] ❌ Failed to start:', error);
      this.isRunning = false;
      throw error;
    }
  }
  
  async stop(): Promise<void> {
    try {
      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }
      this.isRunning = false;
      console.log('[AuditWorker] 🛑 Worker stopped');
    } catch (error) {
      console.error('[AuditWorker] Error stopping:', error);
    }
  }
}

// Singleton
const auditWorker = new AuditWorker();

export default auditWorker;
