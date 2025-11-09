import 'dotenv/config';
import rabbitmqClient from '../config/rabbitmq';
import amqp from 'amqplib';
import publisherService from '../services/publisherService';
import jwsService from '../services/jwsService';

/**
 * Worker that consumes fixtures from the generator and processes them.
 * This worker listens on the `lso.generator.output.queue` queue.
 */

const GENERATOR_EXCHANGE = process.env.GENERATOR_EXCHANGE || 'lso.generator.output';
const GENERATOR_QUEUE = process.env.GENERATOR_QUEUE || 'lso.generator.output.queue';

const LEAGUE_COUNTRY_MAP: Record<string, string> = {
  'Premier League': 'England',
  'La Liga': 'Spain',
  'Serie A': 'Italy',
  'Bundesliga': 'Germany',
  'Ligue 1': 'France',
};

/**
 * Map a league to its corresponding country
 */
function getCountryFromLeague(league: string): string | undefined {
  return LEAGUE_COUNTRY_MAP[league];
}

/**
 * Transform a generator-format event into the internal format
 */
function mapEvent(fixtureEvent: any): any {
  return {
    id: fixtureEvent.eventId,
    sport: fixtureEvent.sport,
    league: fixtureEvent.league,
    country: getCountryFromLeague(fixtureEvent.league),
    homeTeam: fixtureEvent.homeTeam,
    awayTeam: fixtureEvent.awayTeam,
    startTime: fixtureEvent.scheduledAt,
    venue: fixtureEvent.venue,
    status: fixtureEvent.status === 'scheduled' ? 'pending' : fixtureEvent.status,
    source: 'lso-generator',
    processedAt: new Date().toISOString(),
  };
}

/**
 * Add a fixture's odds to the aggregation map
 */
function aggregateOdds(oddsMap: Map<string, any>, eventId: string, fixtureOdds: any[]): void {
  if (!oddsMap.has(eventId)) {
    oddsMap.set(eventId, {
      eventId: eventId,
      home: null,
      draw: null,
      away: null,
      source: 'lso-generator',
      processedAt: new Date().toISOString(),
    });
  }

  const aggregatedOdd = oddsMap.get(eventId)!;

  for (const odd of fixtureOdds) {
    if (odd.market === 'match_winner') {
      if (odd.selection === 'home') {
        aggregatedOdd.home = odd.odds;
      } else if (odd.selection === 'draw') {
        aggregatedOdd.draw = odd.odds;
      } else if (odd.selection === 'away') {
        aggregatedOdd.away = odd.odds;
      }
    }
  }
}

/**
 * Process an array of fixtures and return transformed events and odds
 */
function processFixtures(fixtures: any[]): { events: any[], odds: any[] } {
  const events: any[] = [];
  const oddsMap = new Map<string, any>();

  for (const fixture of fixtures) {
    if (fixture.event) {
      const mappedEvent = mapEvent(fixture.event);
      events.push(mappedEvent);
    }

    if (fixture.odds && Array.isArray(fixture.odds) && fixture.event) {
      aggregateOdds(oddsMap, fixture.event.eventId, fixture.odds);
    }
  }

  return {
    events,
    odds: Array.from(oddsMap.values()),
  };
}

async function startConsumer() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🎯 LSO Adapter - Generator Consumer ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    console.log('🔑 Initializing JWS Service...');
    await jwsService.initialize();
    console.log('✅ JWS Service initialized successfully\n');

    await rabbitmqClient.connect();

    const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    const channel = await connection.createChannel();

    await channel.assertExchange(GENERATOR_EXCHANGE, 'direct', { durable: true });
    await channel.assertQueue(GENERATOR_QUEUE, { durable: true });
    await channel.bindQueue(GENERATOR_QUEUE, GENERATOR_EXCHANGE, 'fixtures');
    await channel.bindQueue(GENERATOR_QUEUE, GENERATOR_EXCHANGE, 'odds_update');

    console.log(`📡 Listening for fixtures from generator on: ${GENERATOR_QUEUE}`);
    console.log(`   Routing keys: fixtures, odds_update`);
    console.log('⏳ Waiting for messages...\n');    await channel.prefetch(1);

    await channel.consume(
      GENERATOR_QUEUE,
      async (msg) => {
        if (!msg) return;

        try {
          const content = msg.content.toString();
          const data = JSON.parse(content);

          // Detect type
          const isOddsUpdate = data.type === 'odds_update';
          const isFixtures = data.fixtures && Array.isArray(data.fixtures);

          if (isOddsUpdate) {
            console.log(`\n📥 Received odds update: ${data.odds?.length || 0} odds`);
            console.log(`   Update #${data.updateNumber} (${data.liveMatchesCount} live matches)`);

            // Process odds update directly through pipeline
            // The pipeline will create dummy fixtures internally
            const { events: allEvents, odds: allOdds } = processFixtures(data.odds.map((odd: any) => ({
              event: {
                eventId: odd.eventId,
                sport: 'football',
                league: '__ODDS_UPDATE__',
                homeTeam: '__DUMMY__',
                awayTeam: '__DUMMY__',
                scheduledAt: new Date().toISOString(),
                venue: '__DUMMY__',
                status: 'scheduled',
              },
              odds: [odd],
            })));

            const result = await publisherService.publishAll(allEvents, allOdds);
            console.log(`✅ Published: ${result.eventsPublished} events, ${result.oddsPublished} odds`);

          } else if (isFixtures) {
            console.log(`\n📥 Received: ${data.fixtures?.length || 0} fixtures`);
            console.log(`   Period: ${data.weekStart} → ${data.weekEnd}`);

            const { events: allEvents, odds: allOdds } = processFixtures(data.fixtures);
            const result = await publisherService.publishAll(allEvents, allOdds);
            
            console.log(`✅ Published: ${result.eventsPublished} events, ${result.oddsPublished} odds`);
          } else {
            console.warn('⚠️  Unknown message format, skipping');
          }

          channel.ack(msg);

        } catch (error) {
          console.error('❌ Error processing message:', error);

          channel.nack(msg, false, true);
        }
      },
      {
        noAck: false,
      }
    );

  console.log('✅ Consumer started successfully\n');

  } catch (error) {
    console.error('❌ Error starting consumer:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\n👋 Shutting down consumer...');
  await rabbitmqClient.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n👋 Shutting down consumer...');
  await rabbitmqClient.disconnect();
  process.exit(0);
});

// Iniciar consumer
startConsumer();
