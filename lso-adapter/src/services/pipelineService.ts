import validationService from './validationService';
import deduplicationService from './deduplicationService';
import mappingService from './mappingService';
import { PipelineResult } from '../types';

/**
 * Pipeline completo para procesar fixtures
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

    if (!validation.valid || !validation.fixtures) {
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

    console.log(`   ✅ ${validation.fixtures.fixtures.length} fixtures válidos`);
    const totalInput = validation.fixtures.fixtures.length;

    // ===== ETAPA 2: DEDUPLICATE =====
    console.log('2️⃣  Deduplicando eventos...');
    const deduplication = await deduplicationService.deduplicate(
      validation.fixtures.fixtures
    );

    console.log(`   ✅ ${deduplication.stats.unique} únicos, ${deduplication.stats.duplicates} duplicados`);

    if (deduplication.stats.duplicates > 0) {
      warnings.push(
        `${deduplication.stats.duplicates} eventos duplicados fueron filtrados`
      );
    }

    // Si todos fueron duplicados
    if (deduplication.unique.length === 0) {
      warnings.push('Todos los eventos ya fueron procesados anteriormente');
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
    const mapped = mappingService.map(deduplication.unique);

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
