const { createChannel } = require('../config/rabbitmq');
const { getMongoDb } = require('../config/mongodb');

class AuditWorker {
  constructor() {
    this.isRunning = false;
    this.queueName = 'audit_logs_queue';
    this.channel = null;
    this.auditCollection = null;
  }
  
  async start() {
    if (this.isRunning) {
      console.log('[AuditWorker] Already running');
      return;
    }
    
    try {
      this.isRunning = true;
      console.log('[AuditWorker] 🚀 Starting worker...');
      
      this.channel = await createChannel();
      const db = await getMongoDb();
      this.auditCollection = db.collection('audit_logs');
      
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
      await this.channel.consume(this.queueName, async (msg) => {
        if (!msg) {
          console.log('[AuditWorker] ⚠️ Received null message');
          return;
        }
        
        try {
          console.log(`[AuditWorker] 📨 Received message: ${msg.fields.routingKey}`);
          const eventData = JSON.parse(msg.content.toString());
          
          // Preparar documento para MongoDB
          const auditLog = {
            aggregateId: eventData.aggregateId,
            eventType: eventData.eventType,
            timestamp: new Date(),
            actor: eventData.actor,
            payload: eventData.payload,
            source: eventData.source || 'core',
            routingKey: msg.fields.routingKey
          };
          
          // Guardar en MongoDB
          await this.auditCollection.insertOne(auditLog);
          console.log(`[AuditWorker] ✅ Saved to MongoDB: ${eventData.eventType}`);
          
          // Acknowledge message
          this.channel.ack(msg);
          
        } catch (error) {
          console.error('[AuditWorker] ❌ Error processing message:', error);
          this.channel.nack(msg, false, true);
        }
      }, { noAck: false });
      
      console.log('[AuditWorker] ✅ Worker started successfully');
      
    } catch (error) {
      console.error('[AuditWorker] ❌ Failed to start:', error);
      this.isRunning = false;
      throw error;
    }
  }
  
  async stop() {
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
  
  async processMessage(msg) {
    try {
      const eventData = JSON.parse(msg.content.toString());
      
      console.log(`[AuditWorker] Processing event: ${eventData.eventType}`);
      console.log(`[AuditWorker] Event data:`, JSON.stringify(eventData, null, 2));
      
      // Preparar documento para MongoDB
      const auditLog = {
        aggregateId: eventData.aggregateId,
        eventType: eventData.eventType,
        timestamp: new Date(),
        actor: eventData.actor,
        payload: eventData.payload,
        source: eventData.source || 'core',
        routingKey: msg.fields.routingKey
      };
      
      // Guardar en MongoDB
      await this.auditCollection.insertOne(auditLog);
      
      console.log(`[AuditWorker] ✅ Saved audit log: ${eventData.eventType} (${eventData.aggregateId})`);
      
      // Acknowledge message
      this.channel.ack(msg);
      
    } catch (error) {
      console.error('[AuditWorker] ❌ Error in processMessage:', error);
      throw error;
    }
  }
}

// Singleton
const auditWorker = new AuditWorker();

module.exports = auditWorker;
