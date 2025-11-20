import OutboxRepository from '../repositories/OutboxRepository';
import { publishEvent } from '../config/rabbitmq';

class OutboxPublisher {
  private isRunning: boolean = false;
  private intervalMs: number = parseInt(process.env.OUTBOX_INTERVAL_MS || '3000', 10);
  private intervalId: NodeJS.Timeout | null = null;
  
  async start(): Promise<void> {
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
  
  private async processOutbox(): Promise<void> {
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
          console.error(`[OutboxPublisher] ❌ Failed to publish event ${event.id}:`, (error as Error).message);
        }
      }
      
    } catch (error) {
      console.error('[OutboxPublisher] ❌ Error processing outbox:', error);
    }
  }
  
  stop(): void {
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

export default outboxPublisher;
