import 'dotenv/config';
import * as cron from 'node-cron';
import * as fs from 'fs/promises';
import * as path from 'path';
import matchStateService from '../services/matchStateService';
import oddsCalculatorService from '../services/oddsCalculatorService';
import { WeeklyFixtures, Odds, Event } from '../types';

/**
 * LSO Odds Updater - Simula un LSO real
 * Actualiza odds cada 60 segundos basado en el estado del partido
 * 
 * Uso: npm run start-odds-updater
 */

// Estado en memoria
let originalFixtures: WeeklyFixtures | null = null;
let liveMatches: Event[] = [];
let updateCount = 0;

/**
 * Carga fixtures originales
 */
async function loadFixtures(): Promise<void> {
  console.log('📂 Cargando fixtures...');

  try {
    const generatedDir = path.resolve('./generated');
    const files = await fs.readdir(generatedDir);
    const jsonFiles = files.filter((f) => f.startsWith('fixtures-') && f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      console.error('❌ No hay fixtures en ./generated/');
      console.error('   Ejecuta: npm run generate');
      process.exit(1);
    }

    // Archivo más reciente
    const filesWithStats = await Promise.all(
      jsonFiles.map(async (f) => {
        const filePath = path.join(generatedDir, f);
        const stats = await fs.stat(filePath);
        return { file: f, mtime: stats.mtime, path: filePath };
      })
    );

    filesWithStats.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const latestFile = filesWithStats[0];

    // Leer fixtures
    const content = await fs.readFile(latestFile.path, 'utf-8');
    originalFixtures = JSON.parse(content);

    console.log(`✅ Fixtures cargados: ${latestFile.file}`);
    console.log(`   Total eventos: ${originalFixtures!.fixtures.length}`);
  } catch (error) {
    console.error('❌ Error cargando fixtures:', error);
    process.exit(1);
  }
}

/**
 * Identifica partidos que están "live" ahora
 */
function identifyLiveMatches(): Event[] {
  if (!originalFixtures) return [];

  const liveEvents = originalFixtures.fixtures
    .map((f) => f.event)
    .filter((event) => matchStateService.isMatchLive(event));

  // Inicializar estado si es nuevo partido live
  liveEvents.forEach((event) => {
    if (!matchStateService.getMatchState(event.eventId)) {
      const state = matchStateService.initializeMatch(event);
      const currentMinute = matchStateService.calculateCurrentMinute(event);
      
      // Avanzar al minuto actual
      for (let i = 0; i < currentMinute; i++) {
        matchStateService.advanceMatch(event.eventId);
      }

      console.log(`\n🟢 Partido live detectado:`);
      console.log(`   ${event.homeTeam} vs ${event.awayTeam}`);
      console.log(`   Minuto: ${state.minute}'`);
      console.log(`   Marcador: ${state.score.home} - ${state.score.away}`);
    }
  });

  return liveEvents;
}

/**
 * Genera odds updates para todos los partidos live
 */
async function generateOddsUpdates(): Promise<void> {
  updateCount++;
  const timestamp = new Date().toISOString();

  console.log(`\n⏰ [${new Date().toLocaleTimeString()}] Update #${updateCount}`);

  // Identificar partidos live
  liveMatches = identifyLiveMatches();

  if (liveMatches.length === 0) {
    console.log('⏸️  No hay partidos live en este momento');
    console.log('   Esperando partidos programados...');
    return;
  }

  console.log(`\n⚽ Partidos live: ${liveMatches.length}`);

  const allOddsUpdates: Odds[] = [];

  // Para cada partido live
  for (const event of liveMatches) {
    const state = matchStateService.getMatchState(event.eventId)!;
    
    // Avanzar 1 minuto
    matchStateService.advanceMatch(event.eventId);

    // Obtener eventos recientes
    const recentEvents = matchStateService.getRecentEvents(state, 1);

    // Log del estado
    console.log(`\n   ${state.homeTeam} vs ${state.awayTeam}`);
    console.log(`   Minuto: ${state.minute}' | Marcador: ${state.score.home}-${state.score.away}`);
    
    if (recentEvents.length > 0) {
      recentEvents.forEach((evt) => {
        const impact = oddsCalculatorService.getEventImpact(evt);
        console.log(`   ${impact.description} (${evt.team === 'home' ? state.homeTeam : state.awayTeam})`);
      });
    }

    // Calcular nuevos odds
    const updatedOdds = oddsCalculatorService.calculateOdds(state);
    allOddsUpdates.push(...updatedOdds);

    // Log de odds principales
    const homeOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'home');
    const drawOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'draw');
    const awayOdd = updatedOdds.find((o) => o.market === 'match_winner' && o.selection === 'away');

    console.log(`   Odds: ${homeOdd?.odds.toFixed(2)} | ${drawOdd?.odds.toFixed(2)} | ${awayOdd?.odds.toFixed(2)}`);
  }

  // Guardar odds updates
  await saveOddsUpdates(allOddsUpdates, timestamp);

  console.log(`\n✅ Update completado: ${allOddsUpdates.length} odds generados`);
}

/**
 * Guarda odds updates en archivo JSON
 */
async function saveOddsUpdates(odds: Odds[], timestamp: string): Promise<void> {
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

  console.log(`💾 Guardado: ${filename}`);
}

/**
 * Inicia el odds updater
 */
async function start() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   📡 LSO Odds Updater                  ║');
  console.log('║   Simulación de LSO Real               ║');
  console.log('╚════════════════════════════════════════╝\n');

  // Cargar fixtures
  await loadFixtures();

  const intervalSeconds = parseInt(process.env.ODDS_UPDATE_INTERVAL_SECONDS || '60', 10);

  console.log('⚙️  Configuración:');
  console.log(`   Intervalo: ${intervalSeconds}s`);
  console.log(`   Output: ./generated/odds-update-*.json`);
  console.log('');

  console.log('🎬 Iniciando LSO updater...');
  console.log('   (Presiona Ctrl+C para detener)\n');

  // Primera ejecución inmediata
  await generateOddsUpdates();

  // Cron job cada X segundos
  const cronExpression = `*/${intervalSeconds} * * * * *`;
  
  cron.schedule(cronExpression, async () => {
    await generateOddsUpdates();
  });

  console.log(`\n✅ LSO activo - Próximo update en ${intervalSeconds}s`);

  // Recargar fixtures cada 10 minutos
  setInterval(async () => {
    console.log('\n🔄 Recargando fixtures...');
    await loadFixtures();
  }, 10 * 60 * 1000);
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n👋 Deteniendo LSO updater...');
  console.log(`📊 Total updates generados: ${updateCount}`);
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n\n👋 Deteniendo LSO updater...');
  console.log(`📊 Total updates generados: ${updateCount}`);
  process.exit(0);
});

// Iniciar
start().catch((error) => {
  console.error('❌ Error fatal:', error);
  process.exit(1);
});
