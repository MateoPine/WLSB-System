import { NotificationAdapter, NotificationData, MessageType, RabbitMQMessage } from '../types';

export class NotificationService {
  private adapters: NotificationAdapter[];

  constructor(adapters: NotificationAdapter[]) {
    this.adapters = adapters;
    console.log(`[NotificationService] Initialized with ${adapters.length} adapter(s)`);
  }

  /**
   * Process message received from RabbitMQ
   */
  async processMessage(message: RabbitMQMessage): Promise<void> {
    const { routingKey, data } = message;

    console.log(`[NotificationService] Processing message with routing key: ${routingKey}`);

    try {
      switch (routingKey) {
        case MessageType.RESULT_SET:
          await this.sendEventReport(data);
          break;

        case MessageType.WEEK_REPORT:
          await this.sendWeeklyReport(data);
          break;

        default:
          console.warn(`[NotificationService] Unknown routing key: ${routingKey}`);
      }
    } catch (error) {
      console.error('[NotificationService] Error processing message:', error);
      throw error;
    }
  }

  /**
   * Send event report to all adapters
   */
  private async sendEventReport(data: NotificationData): Promise<void> {
    console.log('[NotificationService] Sending event report...');
    await this.sendToAllAdapters('event_report', data);
  }

  /**
   * Send weekly report to all adapters
   */
  private async sendWeeklyReport(data: NotificationData): Promise<void> {
    console.log('[NotificationService] Sending weekly report...');
    await this.sendToAllAdapters('weekly_report', data);
  }

  /**
   * Send notification to all registered adapters
   */
  private async sendToAllAdapters(type: string, data: NotificationData): Promise<void> {
    const promises = this.adapters.map(async (adapter) => {
      try {
        console.log(`[NotificationService] Sending to ${adapter.getName()}...`);
        await adapter.send(type, data);
        console.log(`[NotificationService] Successfully sent to ${adapter.getName()}`);
      } catch (error) {
        console.error(`[NotificationService] Failed to send to ${adapter.getName()}:`, error);
        // Continue with other adapters even if one fails
      }
    });

    await Promise.all(promises);
  }

  /**
   * Check health of all adapters
   */
  async checkHealth(): Promise<{ adapter: string; healthy: boolean }[]> {
    const healthChecks = await Promise.all(
      this.adapters.map(async (adapter) => ({
        adapter: adapter.getName(),
        healthy: await adapter.isHealthy(),
      }))
    );

    return healthChecks;
  }

  /**
   * Get list of registered adapters
   */
  getAdapters(): string[] {
    return this.adapters.map((adapter) => adapter.getName());
  }
}
