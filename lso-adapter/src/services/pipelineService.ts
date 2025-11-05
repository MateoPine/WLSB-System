import validationService from './validationService';
import deduplicationService from './deduplicationService';
import mappingService from './mappingService';
import { PipelineResult, OddsUpdate, WeeklyFixtures, Fixture } from '../types';

/**
 * Pipeline completo para procesar fixtures O odds updates
 * Etapas: Validate → Deduplicate → Map
 */
export class PipelineService {
  /**
   * Ejecuta el pipeline completo
   */
  async process(data: unknown): Promise<PipelineResult> {
    console.log('\n🔄 Iniciando pipeline...');
    const errors: string[] = [];
    const warnings: string[] = [];

    // ===== ETAPA 1: VALIDATE =====
    console.log('1️⃣  Validando estructura...');
    const validation = validationService.validate(data);

    if (!validation.valid || !validation.input) {
      return {
        valid: false,
        events: [],
        odds: [],
        errors: validation.errors,
        warnings,
        stats: {
          totalInput: 0,
          duplicatesRemoved: 0,
          validEvents: 0,
          totalOdds: 0,
        },
      };
    }

    console.log(`   ✅ Tipo detectado: ${validation.type}`);

    let fixtures: Fixture[] = [];

    // Manejar según tipo
    if (validation.type === 'fixtures') {
      const weeklyFixtures = validation.input as WeeklyFixtures;
      fixtures = weeklyFixtures.fixtures;
      console.log(`   ✅ ${fixtures.length} fixtures válidos`);
    } else if (validation.type === 'odds_update') {
      const oddsUpdate = validation.input as OddsUpdate;
      console.log(`   ✅ ${oddsUpdate.odds.length} odds updates válidos`);
      console.log(`   📊 Update #${oddsUpdate.updateNumber} (${oddsUpdate.liveMatchesCount} partidos live)`);
      
      // Para odds updates, crear fixtures "vacíos" solo con odds
      fixtures = this.createFixturesFromOddsUpdate(oddsUpdate);
    }

    const totalInput = fixtures.length;

    // ===== ETAPA 2: DEDUPLICATE (solo para fixtures completos) =====
    let deduplication;
    
    if (validation.type === 'fixtures') {
      console.log('2️⃣  Deduplicando eventos...');
      deduplication = await deduplicationService.deduplicate(fixtures);
      console.log(`   ✅ ${deduplication.stats.unique} únicos, ${deduplication.stats.duplicates} duplicados`);
      
      if (deduplication.stats.duplicates > 0) {
        warnings.push(`${deduplication.stats.duplicates} eventos duplicados fueron filtrados`);
      }
      
      fixtures = deduplication.unique;
    } else {
      // Odds updates no se deduplican (siempre son nuevos)
      console.log('2️⃣  Saltando deduplicación (odds update siempre nuevos)');
      deduplication = {
        unique: fixtures,
        duplicates: [],
        stats: { total: fixtures.length, unique: fixtures.length, duplicates: 0 },
      };
    }

    if (fixtures.length === 0) {
      warnings.push('No hay datos nuevos para procesar');
      return {
        valid: true,
        events: [],
        odds: [],
        errors,
        warnings,
        stats: {
          totalInput,
          duplicatesRemoved: deduplication.stats.duplicates,
          validEvents: 0,
          totalOdds: 0,
        },
      };
    }

    // ===== ETAPA 3: MAP =====
    console.log('3️⃣  Mapeando a formato interno...');
    const mapped = mappingService.map(fixtures);

    console.log(`   ✅ ${mapped.events.length} eventos mapeados`);
    console.log(`   ✅ ${mapped.odds.length} odds mapeados`);

    // Estadísticas finales
    const stats = {
      totalInput,
      duplicatesRemoved: deduplication.stats.duplicates,
      validEvents: mapped.events.length,
      totalOdds: mapped.odds.length,
    };

    console.log('\n✨ Pipeline completado');
    console.log(`   Total input: ${stats.totalInput}`);
    console.log(`   Duplicados removidos: ${stats.duplicatesRemoved}`);
    console.log(`   Eventos válidos: ${stats.validEvents}`);
    console.log(`   Total odds: ${stats.totalOdds}`);

    return {
      valid: true,
      events: mapped.events,
      odds: mapped.odds,
      errors,
      warnings,
      stats,
    };
  }

  /**
   * Convierte odds update en fixtures "dummy" solo para procesamiento
   * Los eventos son marcadores para agrupar odds, el Core ya tiene los eventos reales
   */
  private createFixturesFromOddsUpdate(update: OddsUpdate): Fixture[] {
    // Agrupar odds por eventId
    const oddsMap = new Map<string, any[]>();
    
    update.odds.forEach((odd) => {
      if (!oddsMap.has(odd.eventId)) {
        oddsMap.set(odd.eventId, []);
      }
      oddsMap.get(odd.eventId)!.push(odd);
    });

    // Crear fixtures "dummy" (sin eventos reales, solo contenedores para odds)
    const fixtures: Fixture[] = [];
    
    oddsMap.forEach((odds, eventId) => {
      fixtures.push({
        event: {
          eventId: eventId,
          sport: 'football',
          league: '__ODDS_UPDATE__', // Marcador especial
          homeTeam: '__DUMMY__',
          awayTeam: '__DUMMY__',
          scheduledAt: new Date().toISOString(),
          venue: '__DUMMY__',
          status: 'scheduled',
        },
        odds: odds,
      });
    });

    console.log(`   📦 Creados ${fixtures.length} contenedores para odds`);
    return fixtures;
  }

  /**
   * Obtiene estadísticas del pipeline
   */
  async getStats() {
    return await deduplicationService.getStats();
  }

  /**
   * Limpia el cache de deduplicación
   */
  async clearCache() {
    await deduplicationService.clearAll();
  }
}

export default new PipelineService();
