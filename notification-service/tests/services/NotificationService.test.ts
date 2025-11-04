import { NotificationService } from '../../src/services/NotificationService';
import { NotificationAdapter, EventReport, WeeklyReport, RabbitMQMessage } from '../../src/types';

// Mock adapter for testing
class MockAdapter implements NotificationAdapter {
  public sentMessages: Array<{ type: string; data: any }> = [];
  private healthy: boolean = true;
  private name: string;

  constructor(name: string = 'MockAdapter', healthy: boolean = true) {
    this.name = name;
    this.healthy = healthy;
  }

  async send(type: string, data: any): Promise<void> {
    this.sentMessages.push({ type, data });
  }

  getName(): string {
    return this.name;
  }

  async isHealthy(): Promise<boolean> {
    return this.healthy;
  }

  setHealthy(healthy: boolean): void {
    this.healthy = healthy;
  }
}

describe('NotificationService', () => {
  let mockAdapter: MockAdapter;
  let notificationService: NotificationService;

  beforeEach(() => {
    mockAdapter = new MockAdapter();
    notificationService = new NotificationService([mockAdapter]);
  });

  describe('processMessage', () => {
    it('should process event report message (result.set)', async () => {
      const eventReport: EventReport = {
        eventId: 'evt_123',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        result: '2-1',
        betsReceived: 100,
        betsWon: 30,
        totalStaked: 5000,
        totalPaid: 3500,
        profit: 1500,
        profitMargin: 30,
      };

      const message: RabbitMQMessage = {
        routingKey: 'result.set',
        data: eventReport,
        timestamp: Date.now(),
      };

      await notificationService.processMessage(message);

      expect(mockAdapter.sentMessages).toHaveLength(1);
      expect(mockAdapter.sentMessages[0].type).toBe('event_report');
      expect(mockAdapter.sentMessages[0].data).toEqual(eventReport);
    });

    it('should process weekly report message (week.report)', async () => {
      const weeklyReport: WeeklyReport = {
        weekStart: '2025-10-24',
        weekEnd: '2025-10-31',
        totalEvents: 50,
        finishedEvents: 40,
        upcomingEvents: 10,
        totalBets: 5000,
        winningBets: 1500,
        totalStaked: 250000,
        totalPaid: 200000,
        profit: 50000,
        profitMargin: 20,
      };

      const message: RabbitMQMessage = {
        routingKey: 'week.report',
        data: weeklyReport,
        timestamp: Date.now(),
      };

      await notificationService.processMessage(message);

      expect(mockAdapter.sentMessages).toHaveLength(1);
      expect(mockAdapter.sentMessages[0].type).toBe('weekly_report');
      expect(mockAdapter.sentMessages[0].data).toEqual(weeklyReport);
    });

    it('should handle unknown routing keys gracefully', async () => {
      const message: RabbitMQMessage = {
        routingKey: 'unknown.key',
        data: {
          eventId: 'test',
          profitMargin: 0,
          totalBets: 0,
          totalAmount: 0,
        } as any,
        timestamp: Date.now(),
      };

      // Should not throw
      await expect(notificationService.processMessage(message)).resolves.not.toThrow();
      expect(mockAdapter.sentMessages).toHaveLength(0);
    });

    it('should handle adapter errors gracefully', async () => {
      const errorAdapter = new MockAdapter('ErrorAdapter');
      errorAdapter.send = jest.fn().mockRejectedValue(new Error('Adapter failed'));

      const service = new NotificationService([errorAdapter]);

      const message: RabbitMQMessage = {
        routingKey: 'result.set',
        data: {} as EventReport,
        timestamp: Date.now(),
      };

      // Should not throw, errors are logged but don't stop processing
      await expect(service.processMessage(message)).resolves.not.toThrow();
    });
  });

  describe('checkHealth', () => {
    it('should return health status of all adapters', async () => {
      const adapter1 = new MockAdapter('Adapter1', true);
      const adapter2 = new MockAdapter('Adapter2', false);

      const service = new NotificationService([adapter1, adapter2]);

      const health = await service.checkHealth();

      expect(health).toHaveLength(2);
      expect(health[0]).toEqual({ adapter: 'Adapter1', healthy: true });
      expect(health[1]).toEqual({ adapter: 'Adapter2', healthy: false });
    });

    it('should handle empty adapters list', async () => {
      const service = new NotificationService([]);
      const health = await service.checkHealth();

      expect(health).toHaveLength(0);
    });
  });

  describe('getAdapters', () => {
    it('should return list of adapter names', () => {
      const adapter1 = new MockAdapter('Adapter1');
      const adapter2 = new MockAdapter('Adapter2');

      const service = new NotificationService([adapter1, adapter2]);

      const names = service.getAdapters();

      expect(names).toEqual(['Adapter1', 'Adapter2']);
    });
  });

  describe('multiple adapters', () => {
    it('should send to all adapters', async () => {
      const adapter1 = new MockAdapter('Adapter1');
      const adapter2 = new MockAdapter('Adapter2');

      const service = new NotificationService([adapter1, adapter2]);

      const message: RabbitMQMessage = {
        routingKey: 'result.set',
        data: {} as EventReport,
        timestamp: Date.now(),
      };

      await service.processMessage(message);

      expect(adapter1.sentMessages).toHaveLength(1);
      expect(adapter2.sentMessages).toHaveLength(1);
    });

    it('should continue sending to other adapters if one fails', async () => {
      const successAdapter = new MockAdapter('SuccessAdapter');
      const failAdapter = new MockAdapter('FailAdapter');
      failAdapter.send = jest.fn().mockRejectedValue(new Error('Fail'));

      const service = new NotificationService([failAdapter, successAdapter]);

      const message: RabbitMQMessage = {
        routingKey: 'result.set',
        data: {} as EventReport,
        timestamp: Date.now(),
      };

      // Should not throw even if one adapter fails
      await service.processMessage(message);

      // Success adapter should still receive the message
      expect(successAdapter.sentMessages).toHaveLength(1);
    });
  });
});
