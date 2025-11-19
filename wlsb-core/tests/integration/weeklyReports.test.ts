import { sequelize } from '../../src/config/database';
import { connectMongo, getMongoDb, closeMongo } from '../../src/config/mongodb';
import { connectRabbitMQ, closeRabbitMQ } from '../../src/config/rabbitmq';
import { WeeklyReportService } from '../../src/services/WeeklyReportService';
import UserRepository from '../../src/repositories/UserRepository';
import EventRepository from '../../src/repositories/EventRepository';
import WalletRepository from '../../src/repositories/WalletRepository';
import OddsRepository from '../../src/repositories/OddsRepository';
import OutboxRepository from '../../src/repositories/OutboxRepository';
import WeeklyReport from '../../src/models/WeeklyReport';
import { SetResultService } from '../../src/services/SetResultService';
import { PlaceBetService } from '../../src/services/PlaceBetService';
import { UserRole, EventStatus, BetOption } from '../../src/types';
import outboxPublisher from '../../src/workers/outboxPublisher';
import auditWorker from '../../src/workers/auditWorker';

// Increase timeout for integration tests
jest.setTimeout(30000);

const weeklyReportService = new WeeklyReportService();
const setResultService = new SetResultService();
const placeBetService = new PlaceBetService();

beforeAll(async () => {
  try {
    // Connect to databases
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
    await connectMongo();
    await connectRabbitMQ();

    // Clean MongoDB
    const db = await getMongoDb();
    if (db) {
      await db.collection('audit_logs').deleteMany({});
    }

    // Start workers
    await outboxPublisher.start();
    await auditWorker.start();

    console.log('[Test] Waiting for workers to initialize...');
    await new Promise(resolve => setTimeout(resolve, 2000));

  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
});

afterAll(async () => {
  try {
    await new Promise(resolve => setTimeout(resolve, 2000));

    outboxPublisher.stop();
    auditWorker.stop();

    await sequelize.close();
    await closeMongo();
    await closeRabbitMQ();
  } catch (error) {
    console.error('Test teardown failed:', error);
  }
});

describe('Weekly Reports Integration Tests', () => {

  beforeEach(async () => {
    // Clean tables before each test
    await WeeklyReport.destroy({ where: {}, truncate: true });
  });

  describe('Generate Weekly Report', () => {

    test('should generate weekly report with complete cycle data', async () => {
      // Setup: Create complete betting cycle
      const timestamp = Date.now();
      const random = Math.random().toString(36).substr(2, 9);

      // Create users
      const user1 = await UserRepository.create({
        email: `user1-${timestamp}-${random}@test.com`,
        role: UserRole.BETTOR
      });

      const user2 = await UserRepository.create({
        email: `user2-${timestamp}-${random}@test.com`,
        role: UserRole.BETTOR
      });

      const admin = await UserRepository.create({
        email: `admin-${timestamp}-${random}@test.com`,
        role: UserRole.ADMIN
      });

      // Load wallets
      await WalletRepository.incrementBalance(user1.id, 1000);
      await WalletRepository.incrementBalance(user2.id, 1000);

      // Create events
      const weekStart = new Date();
      weekStart.setHours(0, 0, 0, 0);

      const event1 = await EventRepository.create({
        externalId: `evt1-${timestamp}`,
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        league: 'La Liga',
        status: EventStatus.LIVE,
        startTime: weekStart
      });

      const event2 = await EventRepository.create({
        externalId: `evt2-${timestamp}`,
        homeTeam: 'Liverpool',
        awayTeam: 'Manchester United',
        league: 'Premier League',
        status: EventStatus.LIVE,
        startTime: weekStart
      });

      // Create odds
      await OddsRepository.create({
        eventId: event1.id,
        home: 2.0,
        draw: 3.0,
        away: 2.5
      });

      await OddsRepository.create({
        eventId: event2.id,
        home: 1.8,
        draw: 3.2,
        away: 3.5
      });

      // Place bets
      await placeBetService.execute(user1.id, event1.id, BetOption.HOME, 100); // Win 200
      await placeBetService.execute(user2.id, event1.id, BetOption.AWAY, 200); // Lose
      await placeBetService.execute(user1.id, event2.id, BetOption.HOME, 150); // Win 270
      await placeBetService.execute(user2.id, event2.id, BetOption.DRAW, 100); // Lose

      // Set results
      await setResultService.execute({
        eventId: event1.id,
        homeGoals: 2,
        awayGoals: 1
      }); // HOME wins

      await setResultService.execute({
        eventId: event2.id,
        homeGoals: 3,
        awayGoals: 0
      }); // HOME wins

      // Generate report
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);

      const result = await weeklyReportService.generateWeeklyReport(
        { weekStart, weekEnd },
        admin.id
      );

      // Assertions
      expect(result.success).toBe(true);
      expect(result.report).toBeDefined();

      const report = result.report!;

      // Summary metrics
      expect(report.summary.totalEvents).toBe(2);
      expect(report.summary.totalBets).toBe(4);
      expect(report.summary.totalStaked).toBe(550); // 100+200+150+100
      expect(report.summary.totalPaidOut).toBe(470); // 200+270
      expect(report.summary.profitLoss).toBe(80); // 550-470

      // Metrics by league
      expect(report.metricsByLeague['La Liga']).toBeDefined();
      expect(report.metricsByLeague['La Liga'].totalBets).toBe(2);
      expect(report.metricsByLeague['La Liga'].totalStaked).toBe(300);
      expect(report.metricsByLeague['La Liga'].profitLoss).toBe(100); // 300-200

      expect(report.metricsByLeague['Premier League']).toBeDefined();
      expect(report.metricsByLeague['Premier League'].totalBets).toBe(2);
      expect(report.metricsByLeague['Premier League'].totalStaked).toBe(250);
      expect(report.metricsByLeague['Premier League'].profitLoss).toBe(-20); // 250-270

      // Top events
      expect(report.topEvents.length).toBeGreaterThan(0);
      expect(report.topEvents[0].totalBets).toBe(2);

      // Filter stats
      expect(report.filterStats).toBeDefined();
      expect(report.filterStats.activeFilters).toBeGreaterThanOrEqual(0);

      // Verify saved to database
      const savedReport = await WeeklyReport.findByPk(report.id);
      expect(savedReport).toBeDefined();
      expect(savedReport?.totalEvents).toBe(2);

      // Verify notification event published
      const outboxEvents = await OutboxRepository.findPending();
      const notificationEvent = outboxEvents.find(e => e.event_type === 'notification.week.report');
      expect(notificationEvent).toBeDefined();

      // Verify audit event published
      const auditEvent = outboxEvents.find(e => e.event_type === 'audit.reports.generated');
      expect(auditEvent).toBeDefined();
    });

    test('should handle week with no bets', async () => {
      const admin = await UserRepository.create({
        email: `admin-nobets-${Date.now()}@test.com`,
        role: UserRole.ADMIN
      });

      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - 14); // 2 weeks ago
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);

      const result = await weeklyReportService.generateWeeklyReport(
        { weekStart, weekEnd },
        admin.id
      );

      expect(result.success).toBe(true);
      expect(result.report?.summary.totalBets).toBe(0);
      expect(result.report?.summary.totalStaked).toBe(0);
      expect(result.report?.summary.profitLoss).toBe(0);
    });

    test('should use current week if no dates provided', async () => {
      const admin = await UserRepository.create({
        email: `admin-currentweek-${Date.now()}@test.com`,
        role: UserRole.ADMIN
      });

      const result = await weeklyReportService.generateWeeklyReport({}, admin.id);

      expect(result.success).toBe(true);
      expect(result.report).toBeDefined();

      // Verify weekStart is a Monday
      const weekStart = result.report!.weekStart;
      expect(weekStart.getDay()).toBe(1); // Monday = 1

      // Verify weekEnd is a Sunday
      const weekEnd = result.report!.weekEnd;
      expect(weekEnd.getDay()).toBe(0); // Sunday = 0
    });

    test('should calculate profit/loss correctly for all losing bets', async () => {
      const timestamp = Date.now();

      const user = await UserRepository.create({
        email: `user-allloss-${timestamp}@test.com`,
        role: UserRole.BETTOR
      });

      const admin = await UserRepository.create({
        email: `admin-allloss-${timestamp}@test.com`,
        role: UserRole.ADMIN
      });

      await WalletRepository.incrementBalance(user.id, 500);

      const event = await EventRepository.create({
        externalId: `evt-allloss-${timestamp}`,
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        league: 'Test League',
        status: EventStatus.LIVE,
        startTime: new Date()
      });

      await OddsRepository.create({
        eventId: event.id,
        home: 2.0,
        draw: 3.0,
        away: 2.0
      });

      // All users bet on AWAY
      await placeBetService.execute(user.id, event.id, BetOption.AWAY, 100);
      await placeBetService.execute(user.id, event.id, BetOption.AWAY, 150);

      // But HOME wins
      await setResultService.execute({
        eventId: event.id,
        homeGoals: 2,
        awayGoals: 0
      });

      const result = await weeklyReportService.generateWeeklyReport({}, admin.id);

      expect(result.success).toBe(true);
      expect(result.report?.summary.totalPaidOut).toBe(0);
      expect(result.report?.summary.profitLoss).toBe(250); // All bets lost = pure profit
    });

    test('should include top events sorted by volume', async () => {
      const timestamp = Date.now();

      const user = await UserRepository.create({
        email: `user-topevents-${timestamp}@test.com`,
        role: UserRole.BETTOR
      });

      const admin = await UserRepository.create({
        email: `admin-topevents-${timestamp}@test.com`,
        role: UserRole.ADMIN
      });

      await WalletRepository.incrementBalance(user.id, 2000);

      // Event 1: High volume
      const event1 = await EventRepository.create({
        externalId: `evt-high-${timestamp}`,
        homeTeam: 'High A',
        awayTeam: 'High B',
        league: 'Top League',
        status: EventStatus.LIVE,
        startTime: new Date()
      });

      await OddsRepository.create({ eventId: event1.id, home: 2.0, draw: 3.0, away: 2.0 });

      // Event 2: Low volume
      const event2 = await EventRepository.create({
        externalId: `evt-low-${timestamp}`,
        homeTeam: 'Low A',
        awayTeam: 'Low B',
        league: 'Low League',
        status: EventStatus.LIVE,
        startTime: new Date()
      });

      await OddsRepository.create({ eventId: event2.id, home: 2.0, draw: 3.0, away: 2.0 });

      // Place bets (event1 gets more)
      await placeBetService.execute(user.id, event1.id, BetOption.HOME, 500);
      await placeBetService.execute(user.id, event1.id, BetOption.AWAY, 400);
      await placeBetService.execute(user.id, event2.id, BetOption.HOME, 100);

      // Set results
      await setResultService.execute({ eventId: event1.id, homeGoals: 1, awayGoals: 0 });
      await setResultService.execute({ eventId: event2.id, homeGoals: 0, awayGoals: 1 });

      const result = await weeklyReportService.generateWeeklyReport({}, admin.id);

      expect(result.success).toBe(true);
      expect(result.report?.topEvents.length).toBeGreaterThan(0);

      // Event1 should be first (highest volume)
      const topEvent = result.report!.topEvents[0];
      expect(topEvent.totalStaked).toBe(900);
      expect(topEvent.homeTeam).toBe('High A');
    });
  });

  describe('List Reports', () => {

    test('should list all reports ordered by date', async () => {
      const admin = await UserRepository.create({
        email: `admin-list-${Date.now()}@test.com`,
        role: UserRole.ADMIN
      });

      // Generate 3 reports
      await weeklyReportService.generateWeeklyReport({}, admin.id);
      await new Promise(resolve => setTimeout(resolve, 100));
      await weeklyReportService.generateWeeklyReport({}, admin.id);
      await new Promise(resolve => setTimeout(resolve, 100));
      await weeklyReportService.generateWeeklyReport({}, admin.id);

      const result = await weeklyReportService.listReports(10);

      expect(result.success).toBe(true);
      expect(result.reports.length).toBe(3);
      expect(result.total).toBe(3);

      // Verify ordered by createdAt DESC
      expect(new Date(result.reports[0].createdAt).getTime())
        .toBeGreaterThanOrEqual(new Date(result.reports[1].createdAt).getTime());
    });

    test('should respect limit parameter', async () => {
      const admin = await UserRepository.create({
        email: `admin-limit-${Date.now()}@test.com`,
        role: UserRole.ADMIN
      });

      // Generate 5 reports
      for (let i = 0; i < 5; i++) {
        await weeklyReportService.generateWeeklyReport({}, admin.id);
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      const result = await weeklyReportService.listReports(2);

      expect(result.success).toBe(true);
      expect(result.reports.length).toBe(2);
      expect(result.total).toBe(5);
    });
  });

  describe('Get Report by ID', () => {

    test('should retrieve specific report', async () => {
      const admin = await UserRepository.create({
        email: `admin-getid-${Date.now()}@test.com`,
        role: UserRole.ADMIN
      });

      const generated = await weeklyReportService.generateWeeklyReport({}, admin.id);
      expect(generated.success).toBe(true);

      const reportId = generated.report!.id;

      const result = await weeklyReportService.getReportById(reportId);

      expect(result.success).toBe(true);
      expect(result.report).toBeDefined();
      expect(result.report?.id).toBe(reportId);
    });

    test('should return error for non-existent report', async () => {
      const result = await weeklyReportService.getReportById('non-existent-id-12345');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });
});
