const OutboxRepository = require('../repositories/OutboxRepository');
const { publishEvent } = require('../config/rabbitmq');

class OutboxPublisher {
  constructor() {
    this.isRunning = false;
    this.intervalMs = 5000; // 5 segundos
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
    
    // Ejecutar inmediatamente
    await this.processOutbox();
    
    // Luego ejecutar cada 5 segundos
    this.intervalId = setInterval(async () => {
      await this.processOutbox();
    }, this.intervalMs);
  }
  
  async processOutbox() {
    try {
      // Obtener eventos pendientes
      const pendingEvents = await OutboxRepository.findPending(100);
      
      if (pendingEvents.length === 0) {
        // No hay eventos pendientes
        return;
      }
      
      console.log(`[OutboxPublisher] Processing ${pendingEvents.length} pending events`);
      
      for (const event of pendingEvents) {
        try {
          // Parsear payload
          const payload = JSON.parse(event.payload);
          
          // Publicar a RabbitMQ
          await publishEvent(event.event_type, payload);
          
          // Marcar como publicado
          await OutboxRepository.markAsPublished(event.id);
          
          console.log(`[OutboxPublisher] ✅ Published: ${event.event_type} (${event.aggregate_id})`);
          
        } catch (error) {
          console.error(`[OutboxPublisher] ❌ Failed to publish event ${event.id}:`, error.message);
          // No marcar como publicado, se reintentará en el próximo ciclo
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