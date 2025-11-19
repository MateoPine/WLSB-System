import { sequelize } from '../../src/config/database';
import { connectMongo, getMongoDb, closeMongo } from '../../src/config/mongodb';
import { connectRabbitMQ, closeRabbitMQ } from '../../src/config/rabbitmq';
import UserRepository from '../../src/repositories/UserRepository';
import EventRepository from '../../src/repositories/EventRepository';
import BetRepository from '../../src/repositories/BetRepository';
import WalletRepository from '../../src/repositories/WalletRepository';
import OddsRepository from '../../src/repositories/OddsRepository';
import OutboxRepository from '../../src/repositories/OutboxRepository';
import { PlaceBetService } from '../../src/services/PlaceBetService';
import { SetResultService } from '../../src/services/SetResultService';
import outboxPublisher from '../../src/workers/outboxPublisher';
import auditWorker from '../../src/workers/auditWorker';
import User from '../../src/models/User';
import Event from '../../src/models/Event';
import { UserRole, EventStatus, BetOption } from '../../src/types';

// Instanciar services
const placeBetService = new PlaceBetService();
const setResultService = new SetResultService();

// Increase timeout for this test
jest.setTimeout(30000);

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

    // Wait for workers to be fully initialized
    console.log('[Test] Waiting for workers to initialize...');
    await new Promise(resolve => setTimeout(resolve, 2000));

  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
});

afterAll(async () => {
  try {
    // Wait a bit before closing so messages are processed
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

describe('End-to-End: Bet Placement → Set Result → Payout', () => {

  let user1: User;
  let user2: User;
  let user3: User;
  let testEvent: Event;

  beforeEach(async () => {
    // Create 3 users with wallets
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);

    user1 = await UserRepository.create({
      email: `user1-${timestamp}-${random}@example.com`,
      role: UserRole.BETTOR
    });

    user2 = await UserRepository.create({
      email: `user2-${timestamp}-${random}@example.com`,
      role: UserRole.BETTOR
    });

    user3 = await UserRepository.create({
      email: `user3-${timestamp}-${random}@example.com`,
      role: UserRole.BETTOR
    });

    // Load money into the wallets
    await WalletRepository.incrementBalance(user1.id, 1000);
    await WalletRepository.incrementBalance(user2.id, 1000);
    await WalletRepository.incrementBalance(user3.id, 1000);

    // Create event
    testEvent = await EventRepository.create({
      externalId: `evt-test-${timestamp}`,
      homeTeam: 'Real Madrid',
      awayTeam: 'Barcelona',
      league: 'La Liga',
      status: EventStatus.LIVE,
      startTime: new Date()
    });

    // Create odds for the event
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 2.5,  // User1 apostará aquí
      draw: 3.0,  // User2 apostará aquí
      away: 2.0   // User3 apostará aquí
    });
  });

  test('should handle complete flow: place bets → set result → payout winners', async () => {
    console.log('\n[Test] 🎯 Starting complete flow test\n');

    // ========================================
    // STEP 1: Place bets from 3 different users
    // ========================================
    console.log('[Test] 📝 Step 1: Placing bets...');

    // User 1 bets 100 on HOME (Real Madrid)
    const bet1 = await placeBetService.execute(
      user1.id,
      testEvent.id,
      BetOption.HOME,
      100
    );
    expect(bet1.success).toBe(true);
    expect(bet1.bet.option).toBe('home');
    console.log(`  - User1 bet 100 on HOME at odds 2.5 (potential win: ${bet1.bet.potentialWin})`);

    // User 2 bets 200 on DRAW
    const bet2 = await placeBetService.execute(
      user2.id,
      testEvent.id,
      BetOption.DRAW,
      200
    );
    expect(bet2.success).toBe(true);
    expect(bet2.bet.option).toBe('draw');
    console.log(`  - User2 bet 200 on DRAW at odds 3.0 (potential win: ${bet2.bet.potentialWin})`);

    // User 3 bets 150 on AWAY (Barcelona)
    const bet3 = await placeBetService.execute(
      user3.id,
      testEvent.id,
      BetOption.AWAY,
      150
    );
    expect(bet3.success).toBe(true);
    expect(bet3.bet.option).toBe('away');
    console.log(`  - User3 bet 150 on AWAY at odds 2.0 (potential win: ${bet3.bet.potentialWin})`);

    // Verify wallets were debited
    const wallet1Before = await WalletRepository.findByUserId(user1.id);
    const wallet2Before = await WalletRepository.findByUserId(user2.id);
    const wallet3Before = await WalletRepository.findByUserId(user3.id);

    expect(parseFloat(wallet1Before!.balance.toString())).toBe(900); // 1000 - 100
    expect(parseFloat(wallet2Before!.balance.toString())).toBe(800); // 1000 - 200
    expect(parseFloat(wallet3Before!.balance.toString())).toBe(850); // 1000 - 150
    console.log('[Test] ✅ Wallets debited correctly\n');

    // ========================================
    // STEP 2: Set event result (AWAY wins 1-2)
    // ========================================
    console.log('[Test] 🏆 Step 2: Setting event result (Real Madrid 1 - 2 Barcelona)...');

    const resultOutput = await setResultService.execute({
      eventId: testEvent.id,
      homeGoals: 1,
      awayGoals: 2
    });

    expect(resultOutput.success).toBe(true);
    expect(resultOutput.result.winningOption).toBe('away');
    expect(resultOutput.result.totalBets).toBe(3);
    expect(resultOutput.result.winningBets).toBe(1); // Only user3
    expect(resultOutput.result.losingBets).toBe(2);   // User1 and user2

    console.log(`  - Winning option: ${resultOutput.result.winningOption}`);
    console.log(`  - Total bets: ${resultOutput.result.totalBets}`);
    console.log(`  - Winning bets: ${resultOutput.result.winningBets}`);
    console.log(`  - Losing bets: ${resultOutput.result.losingBets}`);
    console.log(`  - Total staked: ${resultOutput.result.totalStaked}`);
    console.log(`  - Total paid out: ${resultOutput.result.totalPaidOut}`);
    console.log(`  - Operator P&L: ${resultOutput.result.operatorProfitLoss}\n`);

    // ========================================
    // STEP 3: Verify bet statuses
    // ========================================
    console.log('[Test] 🔍 Step 3: Verifying bet statuses...');

    const bet1Updated = await BetRepository.findById(bet1.bet.id);
    const bet2Updated = await BetRepository.findById(bet2.bet.id);
    const bet3Updated = await BetRepository.findById(bet3.bet.id);

    expect(bet1Updated!.status).toBe('lost'); // User1 bet on HOME
    expect(bet2Updated!.status).toBe('lost'); // User2 bet on DRAW
    expect(bet3Updated!.status).toBe('won');  // User3 bet on AWAY ✅

    console.log(`  - Bet1 (HOME): ${bet1Updated!.status}`);
    console.log(`  - Bet2 (DRAW): ${bet2Updated!.status}`);
    console.log(`  - Bet3 (AWAY): ${bet3Updated!.status}\n`);

    // ========================================
    // STEP 4: Verify wallet balances (payouts)
    // ========================================
    console.log('[Test] 💰 Step 4: Verifying wallet balances...');

    const wallet1After = await WalletRepository.findByUserId(user1.id);
    const wallet2After = await WalletRepository.findByUserId(user2.id);
    const wallet3After = await WalletRepository.findByUserId(user3.id);

    // User1: Lost 100, balance should be 900
    expect(parseFloat(wallet1After!.balance.toString())).toBe(900);
    console.log(`  - User1 (lost): ${wallet1After!.balance} (was 1000, bet 100, lost)`);

    // User2: Lost 200, balance should be 800
    expect(parseFloat(wallet2After!.balance.toString())).toBe(800);
    console.log(`  - User2 (lost): ${wallet2After!.balance} (was 1000, bet 200, lost)`);

    // User3: Won! Balance should be 850 (original) + 300 (payout) = 1150
    // Payout = amount * oddValue = 150 * 2.0 = 300
    expect(parseFloat(wallet3After!.balance.toString())).toBe(1150);
    console.log(`  - User3 (won): ${wallet3After!.balance} (was 1000, bet 150, won 300)\n`);

    // ========================================
    // STEP 5: Verify P&L calculation
    // ========================================
    console.log('[Test] 📊 Step 5: Verifying P&L calculation...');

    const totalStaked = 100 + 200 + 150; // 450
    const totalPaidOut = 300; // Only user3 won
    const expectedPL = totalStaked - totalPaidOut; // 450 - 300 = 150

    expect(resultOutput.result.totalStaked).toBe(totalStaked);
    expect(resultOutput.result.totalPaidOut).toBe(totalPaidOut);
    expect(resultOutput.result.operatorProfitLoss).toBe(expectedPL);

    console.log(`  - Total staked: ${totalStaked}`);
    console.log(`  - Total paid out: ${totalPaidOut}`);
    console.log(`  - Operator profit: ${expectedPL}\n`);

    // ========================================
    // STEP 6: Verify event result was updated
    // ========================================
    console.log('[Test] 🎯 Step 6: Verifying event result...');

    const eventUpdated = await EventRepository.findById(testEvent.id);

    expect(eventUpdated!.status).toBe(EventStatus.FINISHED);
    expect(eventUpdated!.result_home).toBe(1);
    expect(eventUpdated!.result_away).toBe(2);

    console.log(`  - Event status: ${eventUpdated!.status}`);
    console.log(`  - Final score: ${eventUpdated!.result_home} - ${eventUpdated!.result_away}\n`);

    // ========================================
    // STEP 7: Verify outbox events were created
    // ========================================
    console.log('[Test] 📮 Step 7: Verifying outbox events...');

    const outboxEvents = await OutboxRepository.findPending();

    // Should have outbox events for:
    // - 3 bet.placed (from placing bets)
    // - 3 bet notifications (from placing bets)
    // - 1 bet.won (user3)
    // - 2 bet.lost (user1, user2)
    // - 1 result.set
    // - 1 bet.won notification (user3)
    // - 1 profitability.report (NEW!)
    // Total: 12 events (if not yet published)

    const resultSetEvent = outboxEvents.find(e => e.event_type === 'audit.result.set');
    expect(resultSetEvent).toBeDefined();
    console.log(`  - Found 'audit.result.set' event in outbox`);

    const betWonEvents = outboxEvents.filter(e => e.event_type === 'audit.bet.won');
    expect(betWonEvents.length).toBeGreaterThanOrEqual(1);
    console.log(`  - Found ${betWonEvents.length} 'audit.bet.won' event(s) in outbox`);

    const betLostEvents = outboxEvents.filter(e => e.event_type === 'audit.bet.lost');
    expect(betLostEvents.length).toBeGreaterThanOrEqual(2);
    console.log(`  - Found ${betLostEvents.length} 'audit.bet.lost' event(s) in outbox`);

    const profitabilityReportEvent = outboxEvents.find(e => e.event_type === 'notification.profitability.report');
    expect(profitabilityReportEvent).toBeDefined();
    console.log(`  - Found 'notification.profitability.report' event in outbox`);

    // Verify profitability report payload
    if (profitabilityReportEvent) {
      const reportPayload = profitabilityReportEvent.payload as any;
      expect(reportPayload.event).toBeDefined();
      expect(reportPayload.event.homeTeam).toBe('Real Madrid');
      expect(reportPayload.event.awayTeam).toBe('Barcelona');
      expect(reportPayload.metrics.totalBets).toBe(3);
      expect(reportPayload.metrics.winningBets).toBe(1);
      expect(reportPayload.metrics.profitability).toBe(150);
      console.log(`  - Profitability report validated: P&L = ${reportPayload.metrics.profitability}, Margin = ${reportPayload.metrics.profitMargin}%\n`);
    }

    // ========================================
    // SUCCESS
    // ========================================
    console.log('[Test] ✅ Complete flow verified successfully!');
    console.log('[Test] 🎉 Apostar → Resultado → Cobrar WORKS!\n');
  });

  test('should handle HOME win scenario correctly', async () => {
    console.log('\n[Test] 🏠 Testing HOME win scenario\n');

    // Place bets
    await placeBetService.execute(user1.id, testEvent.id, BetOption.HOME, 100);
    await placeBetService.execute(user2.id, testEvent.id, BetOption.AWAY, 100);

    // Set result: HOME wins 3-1
    const result = await setResultService.execute({
      eventId: testEvent.id,
      homeGoals: 3,
      awayGoals: 1
    });

    expect(result.result.winningOption).toBe('home');
    expect(result.result.winningBets).toBe(1);
    expect(result.result.losingBets).toBe(1);

    // User1 should win
    const wallet1 = await WalletRepository.findByUserId(user1.id);
    expect(parseFloat(wallet1!.balance.toString())).toBe(1150); // 1000 - 100 + 250

    // User2 should lose
    const wallet2 = await WalletRepository.findByUserId(user2.id);
    expect(parseFloat(wallet2!.balance.toString())).toBe(900); // 1000 - 100

    console.log('[Test] ✅ HOME win scenario verified\n');
  });

  test('should handle DRAW scenario correctly', async () => {
    console.log('\n[Test] 🤝 Testing DRAW scenario\n');

    // Place bets
    await placeBetService.execute(user1.id, testEvent.id, BetOption.DRAW, 100);
    await placeBetService.execute(user2.id, testEvent.id, BetOption.HOME, 100);

    // Set result: DRAW 2-2
    const result = await setResultService.execute({
      eventId: testEvent.id,
      homeGoals: 2,
      awayGoals: 2
    });

    expect(result.result.winningOption).toBe('draw');
    expect(result.result.winningBets).toBe(1);
    expect(result.result.losingBets).toBe(1);

    // User1 should win (bet on DRAW)
    const wallet1 = await WalletRepository.findByUserId(user1.id);
    expect(parseFloat(wallet1!.balance.toString())).toBe(1200); // 1000 - 100 + 300

    console.log('[Test] ✅ DRAW scenario verified\n');
  });
});
