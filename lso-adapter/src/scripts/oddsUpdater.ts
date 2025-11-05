import 'dotenv/config';
import * as cron from 'node-cron';
import * as fs from 'fs/promises';
import * as path from 'path';
import rabbitmqClient from '../config/rabbitmq';
import redisClient from '../config/redis';
import jwsService from '../services/jwsService';
import publisherService from '../services/publisherService';
import oddsSimulatorService from '../services/oddsSimulatorService';
import { InternalEvent, InternalOdds } from '../types';

/**
 * Cron job para actualizar odds periódicamente
 * Simula cambios de odds en eventos "live"
 * Uso: npm run start-odds-updater
 */

// Estado en memoria de eventos y odds
let eventsCache: InternalEvent[] = [];
let oddsCache: InternalOdds[] = [];
let isRunning = false;

/**
 * Carga eventos y odds del último archivo procesado
 */
async function loadLatestData(): Promise<void> {
  console.log('📂 Cargando datos...');

  try {
    const outputDir = path.resolve('./output');
    const files = await fs.readdir(outputDir);
    const jsonFiles = files.filter((f) => f.startsWith('signed-') && f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      console.warn('⚠️  No hay archivos procesados en ./output/');
      return;
    }

    // Archivo más reciente
    const filesWithStats = await Promise.all(
      jsonFiles.map(async (f) => {
        const filePath = path.join(outputDir, f);
        const stats = await fs.stat(filePath);
        return { file: f, mtime: stats.mtime, path: filePath };
      })
    );

    filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const latestFile = filesWithStats[0];

    // Leer archivo
    const content = await fs.readFile(latestFile.path, 'utf-8');
    const data = JSON.parse(content);

    eventsCache = data.payload.events || [];
    oddsCache = data.payload.odds || [];

    console.log(`✅ Datos cargados de: ${latestFile.file}`);
    console.log(`   Eventos: ${eventsCache.length}`);
    console.log(`   Odds: ${oddsCache.length}`);
  } catch (error) {
    console.error('❌ Error cargando datos:', error);
  }
}

/**
 * Actualiza odds de eventos live
 */
async function updateOdds(): Promise<void> {
  if (isRunning) {
    console.log('⚠️  Update ya en progreso, saltando...');
    return;
  }

  isRunning = true;

  try {
    // 1. Filtrar eventos live
    const liveEvents = oddsSimulatorService.getLiveEvents(eventsCache);

    if (liveEvents.length === 0) {
      console.log('⏸️  No hay eventos live en este momento');
      isRunning = false;
      return;
    }

    console.log(`\n⚽ Eventos live: ${liveEvents.length}`);

    // 2. Para cada evento live, actualizar sus odds
    const updatedOdds: InternalOdds[] = [];

    for (const event of liveEvents) {
      // Obtener odds del evento
      const eventOdds = oddsCache.filter((odd) => odd.eventId === event.id);

      if (eventOdds.length === 0) continue;

      // Simular evento del partido (gol, tarjeta, etc)
      const matchEvent = oddsSimulatorService.simulateMatchEvent();

      if (matchEvent) {
        console.log(`   🎯 ${event.homeTeam} vs ${event.awayTeam}: ${matchEvent.description}`);
      }

      // Actualizar odds
      const newOdds = matchEvent
        ? eventOdds.map((odd) =>
            oddsSimulatorService.adjustOddsForMatchEvent(odd, matchEvent)
          )
        : oddsSimulatorService.simulateEventOddsUpdate(eventOdds);

      updatedOdds.push(...newOdds);

      // Actualizar cache
      oddsCache = oddsCache.filter((odd) => odd.eventId !== event.id);
      oddsCache.push(...newOdds);
    }

    if (updatedOdds.length === 0) {
      console.log('   No hay odds para actualizar');
      isRunning = false;
      return;
    }

    // 3. Firmar odds actualizados con JWS
    const payload = {
      events: [], // Solo odds, no eventos
      odds: updatedOdds,
      metadata: {
        source: 'lso-adapter-updater',
        processedAt: new Date().toISOString(),
        totalEvents: 0,
        totalOdds: updatedOdds.length,
      },
    };

    const jws = await jwsService.sign(payload);

    // 4. Publicar a RabbitMQ
    const published = await publisherService.publishOdds(updatedOdds, jws);

    console.log(`✅ Actualización completada: ${published} odds publicados`);

  } catch (error) {
    console.error('❌ Error actualizando odds:', error);
  } finally {
    isRunning = false;
  }
}

/**
 * Inicia el cron job
 */
async function startOddsUpdater() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   ⏰ Odds Updater - Cron Job          ║');
  console.log('║   Actualización automática de odds    ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    // Inicializar servicios
    console.log('🚀 Inicializando servicios...');
    await redisClient.connect();
    await rabbitmqClient.connect();
    await jwsService.initialize();
    console.log('✅ Servicios inicializados\n');

    // Cargar datos iniciales
    await loadLatestData();

    if (eventsCache.length === 0) {
      console.error('❌ No hay eventos cargados. Ejecuta primero:');
      console.error('   1. npm run process-fixtures');
      console.error('   2. npm run publish-to-queue');
      process.exit(1);
    }

    // Configurar intervalo
    const intervalSeconds = parseInt(
      process.env.ODDS_UPDATE_INTERVAL_SECONDS || '60',
      10
    );

    console.log('⚙️  Configuración:');
    console.log(`   Intervalo: ${intervalSeconds}s`);
    console.log(`   Variación: ±${process.env.ODDS_VARIATION_PERCENT || 15}%`);
    console.log('');

    console.log('🎬 Iniciando cron job...');
    console.log(`⏰ Próxima ejecución en ${intervalSeconds} segundos`);
    console.log('   (Presiona Ctrl+C para detener)\n');

    // Ejecutar inmediatamente la primera vez
    await updateOdds();

    // Configurar cron job (cada X segundos)
    const cronExpression = `*/${intervalSeconds} * * * * *`;
    
    cron.schedule(cronExpression, async () => {
      const now = new Date().toLocaleTimeString();
      console.log(`\n⏰ [${now}] Ejecutando actualización de odds...`);
      await updateOdds();
    });

    console.log('✅ Cron job activo\n');

    // Recargar datos cada 5 minutos
    setInterval(async () => {
      console.log('\n🔄 Recargando datos...');
      await loadLatestData();
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error('\n❌ Error iniciando odds updater:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n👋 Deteniendo odds updater...');
  await rabbitmqClient.disconnect();
  await redisClient.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n\n👋 Deteniendo odds updater...');
  await rabbitmqClient.disconnect();
  await redisClient.disconnect();
  process.exit(0);
});

// Iniciar
startOddsUpdater();
