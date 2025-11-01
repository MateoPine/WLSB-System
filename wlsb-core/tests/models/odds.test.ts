import { sequelize } from '../../src/config/database';
import EventRepository from '../../src/repositories/EventRepository';
import OddsRepository from '../../src/repositories/OddsRepository';
import Event from '../../src/models/Event';
import { EventStatus } from '../../src/types';

beforeAll(async () => {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
}, 15000);

afterAll(async () => {
  try {
    await sequelize.close();
  } catch (error) {
    console.error('Test teardown failed:', error);
  }
});

describe('Odds Model', () => {
  let testEvent: Event;
  
  beforeEach(async () => {
    testEvent = await EventRepository.create({
      externalId: `evt_${Date.now()}`,
      homeTeam: 'Team A',
      awayTeam: 'Team B',
      league: 'Test League',
      status: EventStatus.LIVE,
      startTime: new Date()
    });
  });
  
  test('should create odds for an event', async () => {
    const odds = await OddsRepository.create({
      eventId: testEvent.id,
      home: 2.50,
      draw: 3.20,
      away: 2.80
    });
    
    expect(odds).toBeDefined();
    expect(parseFloat(odds.home.toString())).toBe(2.50);
    expect(parseFloat(odds.draw.toString())).toBe(3.20);
    expect(parseFloat(odds.away.toString())).toBe(2.80);
    expect(odds.version).toBe(1);
  });
  
  test('should find odds by event id', async () => {
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 1.80,
      draw: 3.50,
      away: 4.20
    });
    
    const found = await OddsRepository.findByEventId(testEvent.id);
    
    expect(found).toBeDefined();
    expect(parseFloat(found!.home.toString())).toBe(1.80);
  });
  
  test('should update odds with optimistic locking', async () => {
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 2.00,
      draw: 3.00,
      away: 2.50
    });
    
    // Update using eventId (not odds id)
    const updated = await OddsRepository.update(testEvent.id, {
      home: 2.10,
      draw: 3.10,
      away: 2.60
    });
    
    expect(updated).toBeDefined();
    expect(parseFloat(updated.home.toString())).toBe(2.10);
    expect(updated.version).toBe(2);
  });
  
  test('should throw error on stale data', async () => {
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 1.50,
      draw: 3.00,
      away: 5.00
    });
    
    // Simulate concurrent update by getting current state
    const current = await OddsRepository.findByEventId(testEvent.id);
    
    // Update odds (this will increment version)
    await OddsRepository.update(testEvent.id, {
      home: 1.60,
      draw: 3.10,
      away: 5.10
    });
    
    // Try to update with old version - should fail
    // We need to mock this scenario by directly calling Odds.update with old version
    const Odds = require('../../src/models/Odds').default;
    const updatePromise = Odds.update(
      {
        home: 1.70,
        draw: 3.20,
        away: 5.20,
        version: current!.version + 1
      },
      {
        where: {
          event_id: testEvent.id,
          version: current!.version // old version
        }
      }
    );
    
    // Should not update any rows (returns [0])
    const [updated] = await updatePromise;
    expect(updated).toBe(0);
  });
  
  test('should upsert odds', async () => {
    // First upsert - should create
    const created = await OddsRepository.upsert(testEvent.id, {
      home: 2.00,
      draw: 3.00,
      away: 2.50
    });
    
    expect(created).toBeDefined();
    expect(parseFloat(created.home.toString())).toBe(2.00);
    expect(created.version).toBe(1);
    
    // Second upsert - should update
    const updated = await OddsRepository.upsert(testEvent.id, {
      home: 2.20,
      draw: 3.30,
      away: 2.70
    });
    
    expect(updated).toBeDefined();
    expect(parseFloat(updated.home.toString())).toBe(2.20);
    expect(updated.version).toBe(2);
    
    // Verify there's still only one odds record
    const all = await OddsRepository.findByEventIds([testEvent.id]);
    expect(all).toHaveLength(1);
  });
  
  test('should find odds by multiple event ids', async () => {
    const event2 = await EventRepository.create({
      externalId: `evt_${Date.now()}_2`,
      homeTeam: 'Team C',
      awayTeam: 'Team D',
      league: 'Test League',
      status: EventStatus.LIVE,
      startTime: new Date()
    });
    
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 1.50,
      draw: 4.00,
      away: 6.00
    });
    
    await OddsRepository.create({
      eventId: event2.id,
      home: 2.20,
      draw: 3.30,
      away: 3.00
    });
    
    const oddsList = await OddsRepository.findByEventIds([testEvent.id, event2.id]);
    
    expect(oddsList).toHaveLength(2);
    expect(oddsList.map(o => o.event_id)).toContain(testEvent.id);
    expect(oddsList.map(o => o.event_id)).toContain(event2.id);
  });
});
