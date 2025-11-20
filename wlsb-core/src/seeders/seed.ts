import { testConnection } from '../config/database';
import UserRepository from '../repositories/UserRepository';
import EventRepository from '../repositories/EventRepository';
import WalletRepository from '../repositories/WalletRepository';
import OddsRepository from '../repositories/OddsRepository';
import { EventFilter } from '../models/EventFilter';
import { UserRole, EventStatus } from '../types';
import User from '../models/User';

async function seed(): Promise<void> {
  try {
    console.log('[Seed] Starting...');
    
    await testConnection();
    
    // 1. Create users
    console.log('[Seed] Creating users...');
    
    const bettor1 = await UserRepository.create({
      email: 'apostador1@test.com',
      role: UserRole.BETTOR
    });
    console.log(`[Seed] ✅ Created bettor: ${bettor1.email}`);
    
    const bettor2 = await UserRepository.create({
      email: 'apostador2@test.com',
      role: UserRole.BETTOR
    });
    console.log(`[Seed] ✅ Created bettor: ${bettor2.email}`);
    
    // Create fiscal user with password
    console.log('[Seed] Creating fiscal user with password...');
    const fiscalPassword = await User.hashPassword('fiscal123');
    const fiscal = await UserRepository.create({
      email: 'fiscal@wlsb.com',
      role: UserRole.FISCAL,
      password: fiscalPassword
    });
    console.log(`[Seed] ✅ Created fiscal: ${fiscal.email} (password: fiscal123)`);
    
    // Create admin user with password
    console.log('[Seed] Creating admin user with password...');
    const adminPassword = await User.hashPassword('admin123');
    const admin = await UserRepository.create({
      email: 'admin@wlsb.com',
      role: UserRole.ADMIN,
      password: adminPassword
    });
    console.log(`[Seed] ✅ Created admin: ${admin.email} (password: admin123)`);
    
    // 2. Load wallets
    console.log('[Seed] Loading wallets...');
    
    await WalletRepository.incrementBalance(bettor1.id, 1000);
    console.log(`[Seed] ✅ Loaded $1000 to ${bettor1.email}`);
    
    await WalletRepository.incrementBalance(bettor2.id, 500);
    console.log(`[Seed] ✅ Loaded $500 to ${bettor2.email}`);
    
    // 3. Create events
    console.log('[Seed] Creating events...');
    
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    
    const event1 = await EventRepository.create({
      externalId: 'evt_001',
      homeTeam: 'Nacional',
      awayTeam: 'Peñarol',
      league: 'Primera División Uruguay',
      status: EventStatus.LIVE,
      startTime: new Date(now.getTime() - 30 * 60 * 1000)
    });
    // Create odds for event 1
    await OddsRepository.create({
      eventId: event1.id,
      home: 2.50,
      draw: 3.20,
      away: 2.80
    });
    console.log(`[Seed] ✅ Created live event: ${event1.home_team} vs ${event1.away_team} (odds: 2.50/3.20/2.80)`);
    
    const event2 = await EventRepository.create({
      externalId: 'evt_002',
      homeTeam: 'Liverpool FC',
      awayTeam: 'Manchester City',
      league: 'Premier League',
      status: EventStatus.LIVE,
      startTime: new Date(now.getTime() - 60 * 60 * 1000)
    });
    // Create odds for event 2
    await OddsRepository.create({
      eventId: event2.id,
      home: 3.10,
      draw: 3.40,
      away: 2.20
    });
    console.log(`[Seed] ✅ Created live event: ${event2.home_team} vs ${event2.away_team} (odds: 3.10/3.40/2.20)`);
    
    const event3 = await EventRepository.create({
      externalId: 'evt_003',
      homeTeam: 'Real Madrid',
      awayTeam: 'Barcelona',
      league: 'La Liga',
      status: EventStatus.PENDING,
      startTime: tomorrow
    });
    // Create odds for event 3
    await OddsRepository.create({
      eventId: event3.id,
      home: 2.10,
      draw: 3.50,
      away: 3.20
    });
    console.log(`[Seed] ✅ Created upcoming event: ${event3.home_team} vs ${event3.away_team} (odds: 2.10/3.50/3.20)`);
    
    const event4 = await EventRepository.create({
      externalId: 'evt_004',
      homeTeam: 'Bayern Munich',
      awayTeam: 'Borussia Dortmund',
      league: 'Bundesliga',
      status: EventStatus.PENDING,
      startTime: nextWeek
    });
    // Create odds for event 4
    await OddsRepository.create({
      eventId: event4.id,
      home: 1.80,
      draw: 3.80,
      away: 4.20
    });
    console.log(`[Seed] ✅ Created upcoming event: ${event4.home_team} vs ${event4.away_team} (odds: 1.80/3.80/4.20)`);
    
    // 4. Summary
    console.log('\n[Seed] ✅ Seeding completed successfully!');
    console.log('\n=== SUMMARY ===');
    console.log('Users created: 4');
    console.log('  - apostador1@test.com (bettor, $1000)');
    console.log('  - apostador2@test.com (bettor, $500)');
    console.log('  - fiscal@wlsb.com (fiscal, password: fiscal123)');
    console.log('  - admin@wlsb.com (admin, password: admin123)');
    console.log('\nEvents created: 4 (with odds)');
    console.log('  - 2 live events');
    console.log('  - 2 upcoming events');
    console.log('\n=== TESTING ===');
    console.log(`User IDs:`);
    console.log(`  Bettor 1: ${bettor1.id}`);
    console.log(`  Bettor 2: ${bettor2.id}`);
    console.log(`  Fiscal: ${fiscal.id}`);
    console.log(`  Admin: ${admin.id}`);
    console.log(`  Event 1 (live): ${event1.id}`);
    console.log(`  Event 2 (live): ${event2.id}`);
    
    // 7. Seed event filters
    console.log('[Seed] Creating event filters...');
    
    const filters = [
      // Leagues
      { filterType: 'league' as const, filterValue: 'Premier League', isActive: true },
      { filterType: 'league' as const, filterValue: 'La Liga', isActive: true },
      { filterType: 'league' as const, filterValue: 'Serie A', isActive: true },
      { filterType: 'league' as const, filterValue: 'Bundesliga', isActive: true },
      { filterType: 'league' as const, filterValue: 'Ligue 1', isActive: true },
      
      // Sports
      { filterType: 'sport' as const, filterValue: 'football', isActive: true },
      { filterType: 'sport' as const, filterValue: 'basketball', isActive: true },
      { filterType: 'sport' as const, filterValue: 'tennis', isActive: false }, // Desactivado
      
      // Countries
      { filterType: 'country' as const, filterValue: 'England', isActive: true },
      { filterType: 'country' as const, filterValue: 'Spain', isActive: true },
      { filterType: 'country' as const, filterValue: 'Italy', isActive: true },
      { filterType: 'country' as const, filterValue: 'Germany', isActive: true },
      { filterType: 'country' as const, filterValue: 'France', isActive: true },
    ];
    
    for (const filter of filters) {
      await EventFilter.create(filter);
      const status = filter.isActive ? '✅' : '⏸️';
      console.log(`[Seed] ${status} Filter: ${filter.filterType}=${filter.filterValue}`);
    }
    
    console.log('[Seed] ✅ All seeds completed successfully');
    console.log('');
    console.log('Summary:');
    console.log(`  Users: ${[bettor1.email, bettor2.email, fiscal.email, admin.email].length}`);
    console.log(`  Events: 2 (1 pending, 1 live)`);
    console.log(`  Event Filters: ${filters.length} (${filters.filter(f => f.isActive).length} active)`);
    console.log(`  Event 1 (live): ${event1.id}`);
    console.log(`  Event 2 (live): ${event2.id}`);
    
    process.exit(0);
  } catch (error) {
    console.error('[Seed] ❌ Error:', error);
    process.exit(1);
  }
}

seed();
