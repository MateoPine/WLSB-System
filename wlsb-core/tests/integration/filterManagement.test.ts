import { sequelize } from '../../src/config/database';
import { connectMongo, getMongoDb, closeMongo } from '../../src/config/mongodb';
import { connectRabbitMQ, closeRabbitMQ } from '../../src/config/rabbitmq';
import { EventFilter } from '../../src/models/EventFilter';
import { FilterManagementService } from '../../src/services/FilterManagementService';
import EventFilterService from '../../src/services/EventFilterService';
import OutboxRepository from '../../src/repositories/OutboxRepository';
import outboxPublisher from '../../src/workers/outboxPublisher';
import auditWorker from '../../src/workers/auditWorker';

// Increase timeout for integration tests
jest.setTimeout(30000);

const filterManagementService = new FilterManagementService();

beforeAll(async () => {
  try {
    // Connect to databases
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
    await connectMongo();
    await connectRabbitMQ();

    // Clean MongoDB collection
    const db = await getMongoDb();
    if (db) {
      await db.collection('audit_logs').deleteMany({});
    }

    // Start workers
    await outboxPublisher.start();
    await auditWorker.start();

    // Wait for workers to initialize
    console.log('[Test] Waiting for workers to initialize...');
    await new Promise(resolve => setTimeout(resolve, 2000));

  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
});

afterAll(async () => {
  try {
    // Wait a bit for messages to process
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Stop workers
    outboxPublisher.stop();
    auditWorker.stop();

    // Close connections
    await sequelize.close();
    await closeMongo();
    await closeRabbitMQ();
  } catch (error) {
    console.error('Test teardown failed:', error);
  }
});

describe('Filter Management Integration Tests', () => {

  beforeEach(async () => {
    // Clean filters table before each test
    await EventFilter.destroy({ where: {}, truncate: true });

    // Force refresh cache
    await EventFilterService.refresh();
  });

  describe('CREATE Filter', () => {

    test('should create a new league filter', async () => {
      const result = await filterManagementService.create({
        filterType: 'league',
        filterValue: 'Premier League',
        isActive: true
      }, 'test-user-123');

      expect(result.success).toBe(true);
      expect(result.filter).toBeDefined();
      expect(result.filter?.filterType).toBe('league');
      expect(result.filter?.filterValue).toBe('Premier League');
      expect(result.filter?.isActive).toBe(true);

      // Verify it was saved to database
      const saved = await EventFilter.findByPk(result.filter!.id);
      expect(saved).toBeDefined();
      expect(saved?.filterValue).toBe('Premier League');

      // Verify audit event was created
      const auditEvents = await OutboxRepository.findPending();
      const createEvent = auditEvents.find(e => e.event_type === 'audit.filters.created');
      expect(createEvent).toBeDefined();
      const payload = typeof createEvent?.payload === 'string' ? JSON.parse(createEvent.payload) : createEvent?.payload;
      expect(payload.filterType).toBe('league');
    });

    test('should create filter with isActive=false', async () => {
      const result = await filterManagementService.create({
        filterType: 'sport',
        filterValue: 'basketball',
        isActive: false
      });

      expect(result.success).toBe(true);
      expect(result.filter?.isActive).toBe(false);
    });

    test('should reject duplicate filter (same type + value)', async () => {
      // Create first filter
      await filterManagementService.create({
        filterType: 'country',
        filterValue: 'Spain',
        isActive: true
      });

      // Try to create duplicate
      const result = await filterManagementService.create({
        filterType: 'country',
        filterValue: 'Spain',
        isActive: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('already exists');
    });

    test('should reject invalid filterType', async () => {
      const result = await filterManagementService.create({
        filterType: 'invalid' as any,
        filterValue: 'test',
        isActive: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid filterType');
    });

    test('should reject missing fields', async () => {
      const result = await filterManagementService.create({
        filterType: 'league',
        filterValue: '',
        isActive: true
      });

      expect(result.success).toBe(false);
    });
  });

  describe('LIST Filters', () => {

    test('should list all filters', async () => {
      // Create multiple filters
      await filterManagementService.create({ filterType: 'league', filterValue: 'La Liga', isActive: true });
      await filterManagementService.create({ filterType: 'sport', filterValue: 'football', isActive: true });
      await filterManagementService.create({ filterType: 'country', filterValue: 'England', isActive: false });

      const result = await filterManagementService.list();

      expect(result.success).toBe(true);
      expect(result.total).toBe(3);
      expect(result.filters).toHaveLength(3);
    });

    test('should filter by filterType', async () => {
      await filterManagementService.create({ filterType: 'league', filterValue: 'Serie A', isActive: true });
      await filterManagementService.create({ filterType: 'league', filterValue: 'Bundesliga', isActive: true });
      await filterManagementService.create({ filterType: 'sport', filterValue: 'tennis', isActive: true });

      const result = await filterManagementService.list('league');

      expect(result.success).toBe(true);
      expect(result.total).toBe(2);
      expect(result.filters.every(f => f.filterType === 'league')).toBe(true);
    });

    test('should filter by isActive', async () => {
      await filterManagementService.create({ filterType: 'country', filterValue: 'France', isActive: true });
      await filterManagementService.create({ filterType: 'country', filterValue: 'Germany', isActive: false });
      await filterManagementService.create({ filterType: 'country', filterValue: 'Italy', isActive: true });

      const result = await filterManagementService.list(undefined, true);

      expect(result.success).toBe(true);
      expect(result.total).toBe(2);
      expect(result.filters.every(f => f.isActive === true)).toBe(true);
    });

    test('should return empty list when no filters exist', async () => {
      const result = await filterManagementService.list();

      expect(result.success).toBe(true);
      expect(result.total).toBe(0);
      expect(result.filters).toHaveLength(0);
    });
  });

  describe('UPDATE Filter', () => {

    test('should update filter value', async () => {
      const created = await filterManagementService.create({
        filterType: 'league',
        filterValue: 'Premier Leage', // Typo
        isActive: true
      });

      const result = await filterManagementService.update(
        created.filter!.id,
        { filterValue: 'Premier League' },
        'test-user-456'
      );

      expect(result.success).toBe(true);
      expect(result.filter?.filterValue).toBe('Premier League');

      // Verify audit event
      const auditEvents = await OutboxRepository.findPending();
      const updateEvent = auditEvents.find(e => e.event_type === 'audit.filters.updated');
      expect(updateEvent).toBeDefined();
      const updatePayload = typeof updateEvent?.payload === 'string' ? JSON.parse(updateEvent.payload) : updateEvent?.payload;
      expect(updatePayload.previousValues.filterValue).toBe('Premier Leage');
      expect(updatePayload.newValues.filterValue).toBe('Premier League');
    });

    test('should toggle isActive status', async () => {
      const created = await filterManagementService.create({
        filterType: 'sport',
        filterValue: 'basketball',
        isActive: true
      });

      const result = await filterManagementService.update(
        created.filter!.id,
        { isActive: false }
      );

      expect(result.success).toBe(true);
      expect(result.filter?.isActive).toBe(false);
    });

    test('should update both value and status', async () => {
      const created = await filterManagementService.create({
        filterType: 'country',
        filterValue: 'UK',
        isActive: false
      });

      const result = await filterManagementService.update(
        created.filter!.id,
        { filterValue: 'England', isActive: true }
      );

      expect(result.success).toBe(true);
      expect(result.filter?.filterValue).toBe('England');
      expect(result.filter?.isActive).toBe(true);
    });

    test('should reject update with no fields', async () => {
      const created = await filterManagementService.create({
        filterType: 'league',
        filterValue: 'La Liga',
        isActive: true
      });

      const result = await filterManagementService.update(created.filter!.id, {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('At least one field must be provided');
    });

    test('should reject update to non-existent filter', async () => {
      const result = await filterManagementService.update(99999, { isActive: false });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    test('should reject duplicate filterValue', async () => {
      await filterManagementService.create({ filterType: 'league', filterValue: 'Serie A', isActive: true });
      const second = await filterManagementService.create({ filterType: 'league', filterValue: 'La Liga', isActive: true });

      const result = await filterManagementService.update(
        second.filter!.id,
        { filterValue: 'Serie A' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('already exists');
    });
  });

  describe('DELETE Filter', () => {

    test('should soft delete (deactivate) filter', async () => {
      const created = await filterManagementService.create({
        filterType: 'sport',
        filterValue: 'cricket',
        isActive: true
      });

      const result = await filterManagementService.delete(created.filter!.id, 'test-user-789');

      expect(result.success).toBe(true);
      expect(result.filter?.isActive).toBe(false);

      // Verify filter still exists in database
      const saved = await EventFilter.findByPk(created.filter!.id);
      expect(saved).toBeDefined();
      expect(saved?.isActive).toBe(false);

      // Verify audit event
      const auditEvents = await OutboxRepository.findPending();
      const deleteEvent = auditEvents.find(e => e.event_type === 'audit.filters.deleted');
      expect(deleteEvent).toBeDefined();
    });

    test('should reject delete of non-existent filter', async () => {
      const result = await filterManagementService.delete(99999);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Cache Invalidation', () => {

    test('should invalidate cache after creating filter', async () => {
      // Get initial stats
      const statsBefore = await EventFilterService.getStats();
      expect(statsBefore.totalActive).toBe(0);

      // Create filter
      await filterManagementService.create({
        filterType: 'league',
        filterValue: 'Champions League',
        isActive: true
      });

      // Stats should update immediately (cache was refreshed)
      const statsAfter = await EventFilterService.getStats();
      expect(statsAfter.totalActive).toBe(1);
      expect(statsAfter.byType.league).toBe(1);
    });

    test('should invalidate cache after updating filter', async () => {
      const created = await filterManagementService.create({
        filterType: 'sport',
        filterValue: 'volleyball',
        isActive: true
      });

      const statsBefore = await EventFilterService.getStats();
      expect(statsBefore.totalActive).toBe(1);

      // Deactivate filter
      await filterManagementService.update(created.filter!.id, { isActive: false });

      // Cache should be refreshed
      const statsAfter = await EventFilterService.getStats();
      expect(statsAfter.totalActive).toBe(0);
    });

    test('should invalidate cache after deleting filter', async () => {
      await filterManagementService.create({ filterType: 'country', filterValue: 'Brazil', isActive: true });
      await filterManagementService.create({ filterType: 'country', filterValue: 'Argentina', isActive: true });

      const created = await filterManagementService.create({
        filterType: 'country',
        filterValue: 'Uruguay',
        isActive: true
      });

      const statsBefore = await EventFilterService.getStats();
      expect(statsBefore.totalActive).toBe(3);

      // Delete filter
      await filterManagementService.delete(created.filter!.id);

      // Cache should be refreshed
      const statsAfter = await EventFilterService.getStats();
      expect(statsAfter.totalActive).toBe(2);
    });
  });

  describe('Real-world Scenario: Update filter and verify it applies to new events', () => {

    test('should reject event after activating filter', async () => {
      // Initially no filters - all events pass
      const testEvent = {
        league: 'La Liga',
        sport: 'football',
        country: 'Spain'
      };

      const passedBefore = await EventFilterService.applyEventFilters(testEvent);
      expect(passedBefore).toBe(true);

      // Create a filter for Premier League only
      await filterManagementService.create({
        filterType: 'league',
        filterValue: 'Premier League',
        isActive: true
      });

      // Now La Liga should be rejected
      const passedAfter = await EventFilterService.applyEventFilters(testEvent);
      expect(passedAfter).toBe(false);

      // But Premier League should pass
      const premierLeagueEvent = { ...testEvent, league: 'Premier League' };
      const premierPassed = await EventFilterService.applyEventFilters(premierLeagueEvent);
      expect(premierPassed).toBe(true);
    });

    test('should accept event after deactivating filter', async () => {
      // Create active filter
      const created = await filterManagementService.create({
        filterType: 'sport',
        filterValue: 'football',
        isActive: true
      });

      const testEvent = {
        league: 'NBA',
        sport: 'basketball',
        country: 'USA'
      };

      // Basketball should be rejected
      const rejectedBefore = await EventFilterService.applyEventFilters(testEvent);
      expect(rejectedBefore).toBe(false);

      // Deactivate filter
      await filterManagementService.update(created.filter!.id, { isActive: false });

      // Now basketball should pass (no active filters)
      const passedAfter = await EventFilterService.applyEventFilters(testEvent);
      expect(passedAfter).toBe(true);
    });

    test('should update filter value and apply new criteria', async () => {
      // Create filter for "La Liga"
      const created = await filterManagementService.create({
        filterType: 'league',
        filterValue: 'La Liga',
        isActive: true
      });

      const laLigaEvent = { league: 'La Liga', sport: 'football', country: 'Spain' };
      const serieAEvent = { league: 'Serie A', sport: 'football', country: 'Italy' };

      expect(await EventFilterService.applyEventFilters(laLigaEvent)).toBe(true);
      expect(await EventFilterService.applyEventFilters(serieAEvent)).toBe(false);

      // Update filter to "Serie A"
      await filterManagementService.update(created.filter!.id, { filterValue: 'Serie A' });

      // Now Serie A should pass, La Liga should fail
      expect(await EventFilterService.applyEventFilters(laLigaEvent)).toBe(false);
      expect(await EventFilterService.applyEventFilters(serieAEvent)).toBe(true);
    });
  });
});
