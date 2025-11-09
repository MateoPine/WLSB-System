import 'dotenv/config';
import * as cron from 'node-cron';
import * as fs from 'fs/promises';
import * as path from 'path';
import matchStateService from '../services/matchStateService';
import oddsCalculatorService from '../services/oddsCalculatorService';
import rabbitmqClient from '../config/rabbitmq';
import { WeeklyFixtures, Odds, Event } from '../types';

/**
 * LSO Odds Updater - Simulates a real LSO
 * Updates odds every X seconds based on match state
 *
 * Usage: npm run start-odds-updater
 */

let originalFixtures: WeeklyFixtures | null = null;
let liveMatches: Event[] = [];
let updateCount = 0;

/**
 * Load original fixtures
 */
async function loadFixtures(): Promise<void> {
  console.log('📂 Loading fixtures...');

  try {
    const generatedDir = path.resolve('./generated');
    const files = await fs.readdir(generatedDir);
    const jsonFiles = files.filter((f) => f.startsWith('fixtures-') && f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      console.error('❌ No fixtures found in ./generated/');
      console.error('   Run: npm run generate');
      process.exit(1);
    }

    const filesWithStats = await Promise.all(
      jsonFiles.map(async (f) => {
        const filePath = path.join(generatedDir, f);
        const stats = await fs.stat(filePath);
        return { file: f, mtime: stats.mtime, path: filePath };
      })
    );

    filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const latestFile = filesWithStats[0];

    const content = await fs.readFile(latestFile.path, 'utf-8');
    originalFixtures = JSON.parse(content);

  console.log(`✅ Fixtures loaded: ${latestFile.file}`);
  console.log(`   Total events: ${originalFixtures!.fixtures.length}`);
  } catch (error) {
  console.error('❌ Error loading fixtures:', error);
    process.exit(1);
  }
}

/**
 * Identify matches that are live now
 */
function identifyLiveMatches(): Event[] {
  if (!originalFixtures) return [];

  const liveEvents = originalFixtures.fixtures
    .map((f) => f.event)
    .filter((event) => matchStateService.isMatchLive(event));

  liveEvents.forEach((event) => {
    if (!matchStateService.getMatchState(event.eventId)) {
      const state = matchStateService.initializeMatch(event);
      const currentMinute = matchStateService.calculateCurrentMinute(event);
      
      for (let i = 0; i < currentMinute; i++) {
        matchStateService.advanceMatch(event.eventId);
      }

      console.log(`\n🟢 Live match detected:`);
      console.log(`   ${event.homeTeam} vs ${event.awayTeam}`);
      console.log(`   Minute: ${state.minute}'`);
      console.log(`   Score: ${state.score.home} - ${state.score.away}`);
    }
  });

  return liveEvents;
}

/**
 * Generates odds updates for all live matches
 */
async function generateOddsUpdates(): Promise<void> {
  updateCount++;
  const timestamp = new Date().toISOString();

  console.log(`\n⏰ [${new Date().toLocaleTimeString()}] Update #${updateCount}`);

  liveMatches = identifyLiveMatches();

  if (liveMatches.length === 0) {
    console.log('⏸️  No live matches at the moment');
    console.log('   Waiting for scheduled matches...');
    return;
  }

  console.log(`\n⚽ Live matches: ${liveMatches.length}`);

  const allOddsUpdates: Odds[] = [];

   for (const event of liveMatches) {
    const state = matchStateService.getMatchState(event.eventId)!;
    
    matchStateService.advanceMatch(event.eventId);

    const recentEvents = matchStateService.getRecentEvents(state, 1);

  console.log(`\n   ${state.homeTeam} vs ${state.awayTeam}`);
  console.log(`   Minute: ${state.minute}' | Score: ${state.score.home}-${state.score.away}`);
    
    if (recentEvents.length > 0) {
      recentEvents.forEach((evt) => {
        const impact = oddsCalculatorService.getEventImpact(evt);
        console.log(`   ${impact.description} (${evt.team === 'home' ? state.homeTeam : state.awayTeam})`);
      });
    }

    const updatedOdds = oddsCalculatorService.calculateOdds(state);
    allOddsUpdates.push(...updatedOdds);

    const homeOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'home');
    const drawOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'draw');
    const awayOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'away');

    console.log(`   Odds: ${homeOdd?.odds.toFixed(2)} | ${drawOdd?.odds.toFixed(2)} | ${awayOdd?.odds.toFixed(2)}`);
  }

  const output = await saveOddsUpdates(allOddsUpdates, timestamp);

  // Publish to RabbitMQ if connected
  if (rabbitmqClient.getConfig().connected) {
    try {
      await rabbitmqClient.publishOddsUpdate(output);
    } catch (error) {
      console.warn('⚠️  Could not publish to RabbitMQ:', error instanceof Error ? error.message : error);
    }
  }

  console.log(`\n✅ Update completed: ${allOddsUpdates.length} odds generated`);
}

/**
 * Saves odds updates to a JSON file
 */
async function saveOddsUpdates(odds: Odds[], timestamp: string): Promise<any> {
  const outputDir = path.resolve('./generated');
  await fs.mkdir(outputDir, { recursive: true });

  const filename = `odds-update-${timestamp.replace(/[:.]/g, '-').split('.')[0]}.json`;
  const filepath = path.join(outputDir, filename);

  const output = {
    type: 'odds_update',
    generatedAt: timestamp,
    updateNumber: updateCount,
    liveMatchesCount: liveMatches.length,
    odds: odds,
  };

  await fs.writeFile(filepath, JSON.stringify(output, null, 2), 'utf-8');

  console.log(`💾 Saved: ${filename}`);
  
  return output;
}

/**
 * Starts the odds updater
 */
async function start() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   📡 LSO Odds Updater                  ║');
  console.log('║   Real LSO Simulation                 ║');
  console.log('╚════════════════════════════════════════╝\n');

  await loadFixtures();

  const intervalSeconds = parseInt(process.env.ODDS_UPDATE_INTERVAL_SECONDS || '60', 10);

  console.log('⚙️  Configuration:');
  console.log(`   Interval: ${intervalSeconds}s`);
  console.log(`   Output: ./generated/odds-update-*.json`);
  console.log('');

  console.log('🎬 Starting LSO updater...');
  console.log('   (Press Ctrl+C to stop)\n');

  // Connect to RabbitMQ if configured
  const rabbitmqUrl = process.env.RABBITMQ_URL;
  if (rabbitmqUrl) {
    try {
      console.log('📡 Connecting to RabbitMQ...');
      await rabbitmqClient.connect();
      console.log('✅ RabbitMQ connected - odds will be published automatically\n');
    } catch (error) {
      console.warn('⚠️  Could not connect to RabbitMQ (will only save to disk):', error instanceof Error ? error.message : error);
      console.log('');
    }
  } else {
    console.log('💡 RabbitMQ not configured - odds will only be saved to disk');
    console.log('   Add RABBITMQ_URL to .env to enable automatic publishing\n');
  }

  await generateOddsUpdates();

  const cronExpression = `*/${intervalSeconds} * * * * *`;
  
  cron.schedule(cronExpression, async () => {
    await generateOddsUpdates();
  });

  console.log(`\n✅ LSO active - Next update in ${intervalSeconds}s`);

  setInterval(async () => {
    console.log('\n🔄 Reloading fixtures...');
    await loadFixtures();
  }, 10 * 60 * 1000);
}

process.on('SIGINT', async () => {
  console.log('\n\n👋 Stopping LSO updater...');
  console.log(`📊 Total updates generated: ${updateCount}`);
  
  try {
    await rabbitmqClient.disconnect();
  } catch {}
  
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n\n👋 Stopping LSO updater...');
  console.log(`📊 Total updates generated: ${updateCount}`);
  
  try {
    await rabbitmqClient.disconnect();
  } catch {}
  
  process.exit(0);
});

start().catch((error) => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});
