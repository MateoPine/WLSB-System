const { sequelize, testConnection } = require('../config/database');
const UserRepository = require('../repositories/UserRepository');
const EventRepository = require('../repositories/EventRepository');
const WalletRepository = require('../repositories/WalletRepository');
const OddsRepository = require('../repositories/OddsRepository'); // ← AGREGAR

async function seed() {
  try {
    console.log('[Seed] Starting...');
    
    await testConnection();
    
    // 1. Crear usuarios (sin cambios)
    console.log('[Seed] Creating users...');
    
    const bettor1 = await UserRepository.create({
      email: 'apostador1@test.com',
      role: 'bettor'
    });
    console.log(`[Seed] ✅ Created bettor: ${bettor1.email}`);
    
    const bettor2 = await UserRepository.create({
      email: 'apostador2@test.com',
      role: 'bettor'
    });
    console.log(`[Seed] ✅ Created bettor: ${bettor2.email}`);
    
    const fiscal = await UserRepository.create({
      email: 'fiscal@wlsb.com',
      role: 'fiscal'
    });
    console.log(`[Seed] ✅ Created fiscal: ${fiscal.email}`);
    
    const admin = await UserRepository.create({
      email: 'admin@wlsb.com',
      role: 'admin'
    });
    console.log(`[Seed] ✅ Created admin: ${admin.email}`);
    
    // 2. Cargar dinero (sin cambios)
    console.log('[Seed] Loading wallets...');
    
    await WalletRepository.incrementBalance(bettor1.id, 1000);
    console.log(`[Seed] ✅ Loaded $1000 to ${bettor1.email}`);
    
    await WalletRepository.incrementBalance(bettor2.id, 500);
    console.log(`[Seed] ✅ Loaded $500 to ${bettor2.email}`);
    
    // 3. Crear eventos
    console.log('[Seed] Creating events...');
    
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    
    const event1 = await EventRepository.create({
      externalId: 'evt_001',
      homeTeam: 'Nacional',
      awayTeam: 'Peñarol',
      league: 'Primera División Uruguay',
      status: 'live',
      startTime: new Date(now.getTime() - 30 * 60 * 1000)
    });
    // Crear odds para evento 1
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
      status: 'live',
      startTime: new Date(now.getTime() - 60 * 60 * 1000)
    });
    // Crear odds para evento 2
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
      status: 'upcoming',
      startTime: tomorrow
    });
    // Crear odds para evento 3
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
      status: 'upcoming',
      startTime: nextWeek
    });
    // Crear odds para evento 4
    await OddsRepository.create({
      eventId: event4.id,
      home: 1.80,
      draw: 3.80,
      away: 4.20
    });
    console.log(`[Seed] ✅ Created upcoming event: ${event4.home_team} vs ${event4.away_team} (odds: 1.80/3.80/4.20)`);
    
    // 4. Resumen
    console.log('\n[Seed] ✅ Seeding completed successfully!');
    console.log('\n=== SUMMARY ===');
    console.log('Users created: 4');
    console.log('  - apostador1@test.com (bettor, $1000)');
    console.log('  - apostador2@test.com (bettor, $500)');
    console.log('  - fiscal@wlsb.com (fiscal)');
    console.log('  - admin@wlsb.com (admin)');
    console.log('\nEvents created: 4 (with odds)');
    console.log('  - 2 live events');
    console.log('  - 2 upcoming events');
    console.log('\n=== TESTING ===');
    console.log(`User IDs:`);
    console.log(`  Bettor 1: ${bettor1.id}`);
    console.log(`  Bettor 2: ${bettor2.id}`);
    console.log(`  Event 1 (live): ${event1.id}`);
    console.log(`  Event 2 (live): ${event2.id}`);
    
    process.exit(0);
  } catch (error) {
    console.error('[Seed] ❌ Error:', error);
    process.exit(1);
  }
}

seed();