import { SlackAdapter } from '../../src/adapters/SlackAdapter';
import { WebClient } from '@slack/web-api';
import { EventReport, WeeklyReport } from '../../src/types';

// Mock Slack WebClient
jest.mock('@slack/web-api');

describe('SlackAdapter', () => {
  let slackAdapter: SlackAdapter;
  let mockWebClient: jest.Mocked<WebClient>;

  beforeEach(() => {
    // Clear all mocks
    jest.clearAllMocks();

    // Create mock WebClient with proper typing
    mockWebClient = {
      auth: {
        test: jest.fn().mockResolvedValue({ ok: true, user: 'test-bot' }),
      },
      chat: {
        postMessage: jest.fn().mockResolvedValue({ ok: true }),
      },
    } as any;

    // Replace constructor to return our mock
    (WebClient as jest.MockedClass<typeof WebClient>).mockImplementation(() => mockWebClient);

    slackAdapter = new SlackAdapter('test-token', 'test-channel');
  });

  describe('initialize', () => {
    it('should initialize successfully with valid token', async () => {
      await expect(slackAdapter.initialize()).resolves.not.toThrow();
      expect(mockWebClient.auth.test).toHaveBeenCalled();
    });

    it('should throw error if authentication fails', async () => {
      (mockWebClient.auth.test as jest.Mock).mockRejectedValueOnce(new Error('Invalid token'));

      await expect(slackAdapter.initialize()).rejects.toThrow('Invalid token');
    });
  });

  describe('send', () => {
    beforeEach(async () => {
      await slackAdapter.initialize();
    });

    it('should send event report notification', async () => {
      const eventReport: EventReport = {
        eventId: 'evt_123',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        result: '2-1',
        betsReceived: 1523,
        betsWon: 412,
        totalStaked: 45600,
        totalPaid: 38200,
        profit: 7400,
        profitMargin: 16.23,
      };

      await slackAdapter.send('event_report', eventReport);

      expect(mockWebClient.chat.postMessage).toHaveBeenCalledTimes(1);
      expect(mockWebClient.chat.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'test-channel',
          text: expect.stringContaining('Real Madrid vs Barcelona'),
        })
      );
    });

    it('should send weekly report notification', async () => {
      const weeklyReport: WeeklyReport = {
        weekStart: '2025-10-24',
        weekEnd: '2025-10-31',
        totalEvents: 87,
        finishedEvents: 65,
        upcomingEvents: 22,
        totalBets: 12455,
        winningBets: 4821,
        totalStaked: 456700,
        totalPaid: 389200,
        profit: 67500,
        profitMargin: 14.78,
      };

      await slackAdapter.send('weekly_report', weeklyReport);

      expect(mockWebClient.chat.postMessage).toHaveBeenCalledTimes(1);
      expect(mockWebClient.chat.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'test-channel',
          text: expect.stringContaining('2025-10-24 - 2025-10-31'),
        })
      );
    });

    it('should handle unknown notification types', async () => {
      await slackAdapter.send('unknown_type', {
        eventId: 'test',
        profitMargin: 0,
        totalBets: 0,
        totalAmount: 0,
      } as any);

      // Should not call postMessage for unknown types
      expect(mockWebClient.chat.postMessage).not.toHaveBeenCalled();
    });

    it('should throw error if not initialized', async () => {
      const uninitializedAdapter = new SlackAdapter('test-token', 'test-channel');

      await expect(
        uninitializedAdapter.send('event_report', {} as EventReport)
      ).rejects.toThrow('not initialized');
    });

    it('should propagate Slack API errors', async () => {
      (mockWebClient.chat.postMessage as jest.Mock).mockRejectedValueOnce(new Error('Slack API error'));

      const eventReport: EventReport = {
        eventId: 'evt_test',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        result: '1-0',
        betsReceived: 100,
        betsWon: 30,
        totalStaked: 5000,
        totalPaid: 3500,
        profit: 1500,
        profitMargin: 30,
      };

      await expect(
        slackAdapter.send('event_report', eventReport)
      ).rejects.toThrow('Slack API error');
    });
  });

  describe('getName', () => {
    it('should return adapter name', () => {
      expect(slackAdapter.getName()).toBe('SlackAdapter');
    });
  });

  describe('isHealthy', () => {
    it('should return true when initialized and Slack is reachable', async () => {
      await slackAdapter.initialize();

      const healthy = await slackAdapter.isHealthy();

      expect(healthy).toBe(true);
      expect(mockWebClient.auth.test).toHaveBeenCalled();
    });

    it('should return false when not initialized', async () => {
      const uninitializedAdapter = new SlackAdapter('test-token', 'test-channel');

      const healthy = await uninitializedAdapter.isHealthy();

      expect(healthy).toBe(false);
    });

    it('should return false when Slack API is unreachable', async () => {
      await slackAdapter.initialize();

      (mockWebClient.auth.test as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

      const healthy = await slackAdapter.isHealthy();

      expect(healthy).toBe(false);
    });
  });

  describe('profit formatting', () => {
    beforeEach(async () => {
      await slackAdapter.initialize();
    });

    it('should format positive profit correctly', async () => {
      const eventReport: EventReport = {
        eventId: 'evt_positive',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        result: '1-0',
        betsReceived: 100,
        betsWon: 30,
        totalStaked: 10000,
        totalPaid: 7000,
        profit: 3000,
        profitMargin: 30,
      };

      await slackAdapter.send('event_report', eventReport);

      const postMessageMock = mockWebClient.chat.postMessage as jest.Mock;
      const call = postMessageMock.mock.calls[0][0];
      expect(call.attachments[0].color).toBe('#36a64f'); // Green for profit
    });

    it('should format negative profit (loss) correctly', async () => {
      const eventReport: EventReport = {
        eventId: 'evt_negative',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        result: '0-3',
        betsReceived: 100,
        betsWon: 80,
        totalStaked: 10000,
        totalPaid: 15000,
        profit: -5000,
        profitMargin: -50,
      };

      await slackAdapter.send('event_report', eventReport);

      const postMessageMock = mockWebClient.chat.postMessage as jest.Mock;
      const call = postMessageMock.mock.calls[0][0];
      expect(call.attachments[0].color).toBe('#ff0000'); // Red for loss
    });
  });
});
