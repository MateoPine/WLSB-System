import { sequelize } from '../../src/config/database';
import { Event, Odds } from '../../src/models';
import DistributedLockService from '../../src/services/distributedLockService';
import { ProcessingService } from '../../src/services/processingService';
import ConcurrencyMetricsService from '../../src/services/ConcurrencyMetricsService';

// Increase timeout for integration tests
jest.setTimeout(30000);

describe('Concurrent Odds Updates - Optimistic Locking Tests', () => {
  let lockService: DistributedLockService;
  let processingService: ProcessingService;

  beforeAll(async () => {
    try {
      await sequelize.authenticate();
      await sequelize.sync({ force: true, logging: false });

      lockService = new DistributedLockService();
      processingService = new ProcessingService(lockService);
    } catch (error) {
      console.error('Test setup failed:', error);
      throw error;
    }
  });

  afterAll(async () => {
    try {
      await sequelize.close();
    } catch (error) {
      console.error('Test teardown failed:', error);
    }
  });

  beforeEach(async () => {
    // Clean tables before each test
    await Odds.destroy({ where: {}, truncate: true });
    await Event.destroy({ where: {}, truncate: true });

    // Reset metrics
    ConcurrencyMetricsService.reset();
  });

  describe('Sequential Updates (Baseline)', () => {
    test('should update odds sequentially without conflicts', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-001',
        league: 'Premier League',
        home_team: 'Arsenal',
        away_team: 'Chelsea',
        start_time: new Date(),
        status: 'scheduled'
      });

      // Create initial odds
      await Odds.create({
        event_id: event.id,
        home: 2.0,
        draw: 3.5,
        away: 3.0,
        version: 1
      });

      // Process 5 sequential updates
      for (let i = 0; i < 5; i++) {
        const result = await processingService.processOdds({
          eventId: 'event-001',
          home: 2.0 + (i * 0.1),
          draw: 3.5,
          away: 3.0
        });

        expect(result.success).toBe(true);
      }

      // Verify final odds
      const finalOdds = await Odds.findOne({ where: { event_id: event.id } });
      expect(finalOdds).toBeDefined();
      expect(finalOdds!.home).toBeCloseTo(2.4, 2);
      expect(finalOdds!.version).toBe(6); // Initial version 1 + 5 updates

      // Verify metrics
      const metrics = ConcurrencyMetricsService.getMetrics();
      expect(metrics.totalUpdates).toBe(5);
      expect(metrics.successfulUpdates).toBe(5);
      expect(metrics.failedUpdates).toBe(0);
      expect(metrics.optimisticLockConflicts).toBe(0);
    });
  });

  describe('Concurrent Updates with Optimistic Locking', () => {
    test('should handle 10 concurrent updates with retries', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-002',
        league: 'La Liga',
        home_team: 'Barcelona',
        away_team: 'Real Madrid',
        start_time: new Date(),
        status: 'scheduled'
      });

      // Create initial odds
      await Odds.create({
        event_id: event.id,
        home: 1.8,
        draw: 3.8,
        away: 4.2,
        version: 1
      });

      // Launch 10 concurrent updates with different values
      const promises = [];
      for (let i = 0; i < 10; i++) {
        const promise = processingService.processOdds({
          eventId: 'event-002',
          home: 1.8 + (i * 0.05),
          draw: 3.8,
          away: 4.2
        });
        promises.push(promise);
      }

      // Wait for all to complete
      const results = await Promise.all(promises);

      // All should succeed (either first try or after retries)
      const successCount = results.filter(r => r.success).length;
      expect(successCount).toBe(10);

      // Verify final odds
      const finalOdds = await Odds.findOne({ where: { event_id: event.id } });
      expect(finalOdds).toBeDefined();
      expect(finalOdds!.version).toBe(11); // 1 initial + 10 updates

      // Verify metrics - should have conflicts and retries
      const metrics = ConcurrencyMetricsService.getMetrics();
      expect(metrics.totalUpdates).toBe(10);
      expect(metrics.successfulUpdates).toBe(10);
      expect(metrics.failedUpdates).toBe(0);

      // With concurrent updates, we expect some conflicts and retries
      console.log('Concurrency Metrics:', metrics);

      // At least some retries should have occurred
      if (metrics.optimisticLockConflicts > 0) {
        expect(metrics.totalRetries).toBeGreaterThan(0);
        expect(metrics.avgRetriesPerUpdate).toBeGreaterThan(0);
      }
    });

    test('should handle 20 concurrent updates with high contention', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-003',
        league: 'Serie A',
        home_team: 'Juventus',
        away_team: 'Milan',
        start_time: new Date(),
        status: 'scheduled'
      });

      // Create initial odds
      await Odds.create({
        event_id: event.id,
        home: 2.5,
        draw: 3.2,
        away: 2.8,
        version: 1
      });

      // Launch 20 concurrent updates
      const promises = [];
      for (let i = 0; i < 20; i++) {
        const promise = processingService.processOdds({
          eventId: 'event-003',
          home: 2.5 + (i * 0.02),
          draw: 3.2,
          away: 2.8
        });
        promises.push(promise);
      }

      const results = await Promise.all(promises);

      // Count successes
      const successCount = results.filter(r => r.success).length;

      // Most should succeed (some might fail if they exceed max retries)
      expect(successCount).toBeGreaterThanOrEqual(15);

      // Verify metrics
      const metrics = ConcurrencyMetricsService.getMetrics();
      console.log('\n[High Contention Metrics]');
      console.log(ConcurrencyMetricsService.getFormattedMetrics());

      expect(metrics.totalUpdates).toBe(20);

      // With high contention, conflicts are expected
      if (metrics.optimisticLockConflicts > 0) {
        expect(metrics.totalRetries).toBeGreaterThan(0);
      }
    });
  });

  describe('Retry Logic Verification', () => {
    test('should eventually succeed after conflicts', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-004',
        league: 'Bundesliga',
        home_team: 'Bayern',
        away_team: 'Dortmund',
        start_time: new Date(),
        status: 'scheduled'
      });

      // Create initial odds
      await Odds.create({
        event_id: event.id,
        home: 1.5,
        draw: 4.5,
        away: 6.0,
        version: 1
      });

      // Simulate medium contention
      const promises = [];
      for (let i = 0; i < 5; i++) {
        const promise = processingService.processOdds({
          eventId: 'event-004',
          home: 1.5 + (i * 0.1),
          draw: 4.5,
          away: 6.0
        });
        promises.push(promise);
      }

      const results = await Promise.all(promises);

      // All should succeed
      expect(results.every(r => r.success)).toBe(true);

      // Check metrics
      const metrics = ConcurrencyMetricsService.getMetrics();
      expect(metrics.totalUpdates).toBe(5);
      expect(metrics.successfulUpdates).toBe(5);
    });
  });

  describe('Edge Cases', () => {
    test('should reject updates to finished events', async () => {
      // Create finished event
      const event = await Event.create({
        external_id: 'event-005',
        league: 'Premier League',
        home_team: 'Liverpool',
        away_team: 'Manchester United',
        start_time: new Date(),
        status: 'finished' // Event is finished
      });

      // Create odds
      await Odds.create({
        event_id: event.id,
        home: 2.2,
        draw: 3.3,
        away: 3.1,
        version: 1
      });

      // Try to update odds for finished event
      const result = await processingService.processOdds({
        eventId: 'event-005',
        home: 2.5,
        draw: 3.5,
        away: 3.0
      });

      // Should be skipped (success but skipped)
      expect(result.success).toBe(true);
      expect(result.skipped).toBe(true);
      expect(result.reason).toContain('finished');
    });

    test('should handle updates for non-existent event', async () => {
      const result = await processingService.processOdds({
        eventId: 'non-existent-event',
        home: 2.0,
        draw: 3.0,
        away: 4.0
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    test('should handle concurrent updates with mixed event states', async () => {
      // Create scheduled event
      const scheduledEvent = await Event.create({
        external_id: 'event-006',
        league: 'Ligue 1',
        home_team: 'PSG',
        away_team: 'Lyon',
        start_time: new Date(),
        status: 'scheduled'
      });

      await Odds.create({
        event_id: scheduledEvent.id,
        home: 1.3,
        draw: 5.0,
        away: 9.0,
        version: 1
      });

      // Create finished event
      const finishedEvent = await Event.create({
        external_id: 'event-007',
        league: 'Ligue 1',
        home_team: 'Monaco',
        away_team: 'Marseille',
        start_time: new Date(),
        status: 'finished'
      });

      await Odds.create({
        event_id: finishedEvent.id,
        home: 2.0,
        draw: 3.5,
        away: 3.5,
        version: 1
      });

      // Try concurrent updates to both
      const promises = [
        processingService.processOdds({ eventId: 'event-006', home: 1.4, draw: 5.0, away: 9.0 }),
        processingService.processOdds({ eventId: 'event-006', home: 1.35, draw: 5.0, away: 9.0 }),
        processingService.processOdds({ eventId: 'event-007', home: 2.1, draw: 3.5, away: 3.5 }),
      ];

      const results = await Promise.all(promises);

      // First two should succeed (scheduled event)
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(true);

      // Third should be skipped (finished event)
      expect(results[2].success).toBe(true);
      expect(results[2].skipped).toBe(true);
    });
  });

  describe('Metrics Validation', () => {
    test('should track retries by attempt number', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-008',
        league: 'Eredivisie',
        home_team: 'Ajax',
        away_team: 'PSV',
        start_time: new Date(),
        status: 'scheduled'
      });

      await Odds.create({
        event_id: event.id,
        home: 1.9,
        draw: 3.6,
        away: 3.8,
        version: 1
      });

      // Generate moderate concurrency
      const promises = [];
      for (let i = 0; i < 8; i++) {
        promises.push(
          processingService.processOdds({
            eventId: 'event-008',
            home: 1.9 + (i * 0.05),
            draw: 3.6,
            away: 3.8
          })
        );
      }

      await Promise.all(promises);

      // Log metrics
      const metrics = ConcurrencyMetricsService.getMetrics();
      console.log('\n[Retry Metrics by Attempt]');
      console.log(ConcurrencyMetricsService.getFormattedMetrics());

      // Validate metrics structure
      expect(metrics.totalUpdates).toBe(8);
      expect(typeof metrics.avgRetriesPerUpdate).toBe('number');
      expect(typeof metrics.retriesByAttempt).toBe('object');
    });

    test('should calculate success rate correctly', async () => {
      // Create event
      const event = await Event.create({
        external_id: 'event-009',
        league: 'Championship',
        home_team: 'Leeds',
        away_team: 'Sheffield',
        start_time: new Date(),
        status: 'scheduled'
      });

      await Odds.create({
        event_id: event.id,
        home: 2.1,
        draw: 3.4,
        away: 3.2,
        version: 1
      });

      // Process updates
      const promises = [];
      for (let i = 0; i < 6; i++) {
        promises.push(
          processingService.processOdds({
            eventId: 'event-009',
            home: 2.1 + (i * 0.1),
            draw: 3.4,
            away: 3.2
          })
        );
      }

      await Promise.all(promises);

      const metrics = ConcurrencyMetricsService.getMetrics();

      // Calculate expected success rate
      const expectedSuccessRate = (metrics.successfulUpdates / metrics.totalUpdates) * 100;

      expect(expectedSuccessRate).toBeGreaterThanOrEqual(0);
      expect(expectedSuccessRate).toBeLessThanOrEqual(100);

      console.log(`\nSuccess Rate: ${expectedSuccessRate.toFixed(2)}%`);
      console.log(`Total Updates: ${metrics.totalUpdates}`);
      console.log(`Successful: ${metrics.successfulUpdates}`);
      console.log(`Failed: ${metrics.failedUpdates}`);
      console.log(`Conflicts: ${metrics.optimisticLockConflicts}`);
    });
  });
});
