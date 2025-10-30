import * as amqp from 'amqplib';
import { createChannel } from '../config/rabbitmq';
import { getMongoDb } from '../config/mongodb';
import { Collection } from 'mongodb';

type AmqpChannel = amqp.Channel;

interface AuditLog {
  aggregateId: string;
  eventType: string;
  timestamp: Date;
  actor: {
    id: string;
    role: string;
  };
  payload: any;
  source: string;
  routingKey: string;
}

class AuditWorker {
  private isRunning: boolean = false;
  private queueName: string = 'audit_logs_queue';
  private channel: AmqpChannel | null = null;
  private auditCollection: Collection<AuditLog> | null = null;
  
  async start(): Promise<void> {
    if (this.isRunning) {
      console.log('[AuditWorker] Already running');
      return;
    }
    
    try {
      this.isRunning = true;
      console.log('[AuditWorker] 🚀 Starting worker...');
      
      this.channel = await createChannel();
      const db = await getMongoDb();
      this.auditCollection = db.collection<AuditLog>('audit_logs');
      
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
          
          const auditLog: AuditLog = {
            aggregateId: eventData.aggregateId,
            eventType: eventData.eventType,
            timestamp: new Date(),
            actor: eventData.actor,
            payload: eventData.payload,
            source: eventData.source || 'core',
            routingKey: msg.fields.routingKey
          };
          
          // Save to MongoDB
          await this.auditCollection!.insertOne(auditLog);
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
