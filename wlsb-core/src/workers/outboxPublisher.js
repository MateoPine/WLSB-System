const OutboxRepository = require('../repositories/OutboxRepository');
const { publishEvent } = require('../config/rabbitmq');

class OutboxPublisher {
  constructor() {
    this.isRunning = false;
    this.intervalMs = 5000;
    this.intervalId = null;
  }
  
  async start() {
    if (this.isRunning) {
      console.log('[OutboxPublisher] Already running');
      return;
    }
    
    this.isRunning = true;
    console.log('[OutboxPublisher] 🚀 Starting worker...');
    console.log(`[OutboxPublisher] Polling every ${this.intervalMs}ms`);
    
    await this.processOutbox();
    
    this.intervalId = setInterval(async () => {
      await this.processOutbox();
    }, this.intervalMs);
  }
  
  async processOutbox() {
    try {
      const pendingEvents = await OutboxRepository.findPending(100);
      
      if (pendingEvents.length === 0) {
        return;
      }
      
      console.log(`[OutboxPublisher] Processing ${pendingEvents.length} pending events`);
      
      for (const event of pendingEvents) {
        try {
          const payload = JSON.parse(event.payload);
          
          await publishEvent(event.event_type, payload);
          
          await OutboxRepository.markAsPublished(event.id);
          
          console.log(`[OutboxPublisher] ✅ Published: ${event.event_type} (${event.aggregate_id})`);
          
        } catch (error) {
          console.error(`[OutboxPublisher] ❌ Failed to publish event ${event.id}:`, error.message);
        }
      }
      
    } catch (error) {
      console.error('[OutboxPublisher] ❌ Error processing outbox:', error);
    }
  }
  
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    
    this.isRunning = false;
    console.log('[OutboxPublisher] 🛑 Worker stopped');
  }
}

// Singleton
const outboxPublisher = new OutboxPublisher();

module.exports = outboxPublisher;