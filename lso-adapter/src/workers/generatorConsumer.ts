import 'dotenv/config';
import rabbitmqClient from '../config/rabbitmq';
import amqp from 'amqplib';
import publisherService from '../services/publisherService';
import jwsService from '../services/jwsService';

/**
 * Worker que consume fixtures del generator y los procesa
 * Este worker escucha la cola lso.generator.output.queue
 */

const GENERATOR_EXCHANGE = process.env.GENERATOR_EXCHANGE || 'lso.generator.output';
const GENERATOR_QUEUE = process.env.GENERATOR_QUEUE || 'lso.generator.output.queue';

async function startConsumer() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   🎯 LSO Adapter - Generator Consumer ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // IMPORTANTE: Inicializar JWS Service antes de procesar mensajes
    console.log('🔑 Inicializando JWS Service...');
    await jwsService.initialize();
    console.log('✅ JWS Service inicializado correctamente\n');

    // Conectar a RabbitMQ (esto crea el exchange lso.incoming y queue)
    await rabbitmqClient.connect();

    // Ahora crear un channel separado para consumir del generator
    const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    const channel = await connection.createChannel();

    // Asegurar que existe el exchange y queue del generator
    await channel.assertExchange(GENERATOR_EXCHANGE, 'direct', { durable: true });
    await channel.assertQueue(GENERATOR_QUEUE, { durable: true });
    await channel.bindQueue(GENERATOR_QUEUE, GENERATOR_EXCHANGE, 'fixtures');

    console.log(`📡 Escuchando fixtures del generator en: ${GENERATOR_QUEUE}`);
    console.log('⏳ Esperando mensajes...\n');

    // Configurar prefetch
    await channel.prefetch(1);

    // Consumir mensajes
    await channel.consume(
      GENERATOR_QUEUE,
      async (msg) => {
        if (!msg) return;

        try {
          const content = msg.content.toString();
          const fixtures = JSON.parse(content);

          console.log(`\n📥 Recibido: ${fixtures.fixtures?.length || 0} fixtures`);
          console.log(`   Período: ${fixtures.weekStart} → ${fixtures.weekEnd}`);

          // Helper para derivar país de la liga
          const getCountryFromLeague = (league: string): string | undefined => {
            const leagueCountryMap: Record<string, string> = {
              'Premier League': 'England',
              'La Liga': 'Spain',
              'Serie A': 'Italy',
              'Bundesliga': 'Germany',
              'Ligue 1': 'France',
            };
            return leagueCountryMap[league];
          };

          // Recolectar todos los eventos y odds
          const allEvents: any[] = [];
          const oddsMap = new Map<string, any>(); // Agrupar odds por eventId

          for (const fixture of fixtures.fixtures) {
            // El generador usa "event" (singular), no "events" (plural)
            if (fixture.event) {
              // Mapear del formato del generador al formato interno
              const mappedEvent = {
                id: fixture.event.eventId, // Mapear eventId -> id
                sport: fixture.event.sport,
                league: fixture.event.league,
                country: getCountryFromLeague(fixture.event.league), // Derivar país
                homeTeam: fixture.event.homeTeam,
                awayTeam: fixture.event.awayTeam,
                startTime: fixture.event.scheduledAt, // Mapear scheduledAt -> startTime
                venue: fixture.event.venue,
                status: fixture.event.status === 'scheduled' ? 'pending' : fixture.event.status, // Mapear scheduled -> pending
                source: 'lso-generator',
                processedAt: new Date().toISOString(),
              };
              allEvents.push(mappedEvent);
            }
            
            // Transformar odds individuales a formato agregado (home/draw/away)
            if (fixture.odds && Array.isArray(fixture.odds)) {
              const eventId = fixture.event.eventId;
              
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
              
              const aggregatedOdd = oddsMap.get(eventId);
              
              // Extraer valores de match_winner
              for (const odd of fixture.odds) {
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
          }

          // Convertir odds Map a array
          const allOdds = Array.from(oddsMap.values());

          // Publicar - cada mensaje se firmará individualmente con su propio JWS/JTI
          const result = await publisherService.publishAll(allEvents, allOdds);
          
          console.log(`✅ Publicado: ${result.eventsPublished} eventos, ${result.oddsPublished} odds`);

          // ACK el mensaje
          channel.ack(msg);

        } catch (error) {
          console.error('❌ Error procesando mensaje:', error);
          // NACK y requeue
          channel.nack(msg, false, true);
        }
      },
      {
        noAck: false, // Requiere ACK manual
      }
    );

    console.log('✅ Consumer iniciado correctamente\n');

  } catch (error) {
    console.error('❌ Error iniciando consumer:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\n👋 Cerrando consumer...');
  await rabbitmqClient.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n👋 Cerrando consumer...');
  await rabbitmqClient.disconnect();
  process.exit(0);
});

// Iniciar consumer
startConsumer();
