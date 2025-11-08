import validationService from './validationService';
import deduplicationService from './deduplicationService';
import mappingService from './mappingService';
import { PipelineResult } from '../types/PipelineResult';
import { OddsUpdate } from '../types/OddsUpdate';
import { WeeklyFixtures } from '../types/WeeklyFixtures';
import { Fixture } from '../types/Fixture';

/**
 * Full pipeline to process fixtures or odds updates
 * Stages: Validate → Deduplicate → Map
 */
export class PipelineService {
  /**
   * Executes the full pipeline
   */
  async process(data: unknown): Promise<PipelineResult> {
    console.log('\n🔄 Starting pipeline...');
    const errors: string[] = [];
    const warnings: string[] = [];

    // ===== ETAPA 1: VALIDATE =====
  console.log('1️⃣  Validating structure...');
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

  console.log(`   ✅ Detected type: ${validation.type}`);

    let fixtures: Fixture[] = [];

    if (validation.type === 'fixtures') {
      const weeklyFixtures = validation.input as WeeklyFixtures;
      fixtures = weeklyFixtures.fixtures;
      console.log(`   ✅ ${fixtures.length} valid fixtures`);
    } else if (validation.type === 'odds_update') {
      const oddsUpdate = validation.input as OddsUpdate;
      console.log(`   ✅ ${oddsUpdate.odds.length} valid odds updates`);
      console.log(`   📊 Update #${oddsUpdate.updateNumber} (${oddsUpdate.liveMatchesCount} live matches)`);
      
      fixtures = this.createFixturesFromOddsUpdate(oddsUpdate);
    }

    const totalInput = fixtures.length;

    // ===== STAGE 2: DEDUPLICATE (only for full fixtures) =====
    let deduplication;
    
    if (validation.type === 'fixtures') {
      console.log('2️⃣  Deduplicating events...');
      deduplication = await deduplicationService.deduplicate(fixtures);
      console.log(`   ✅ ${deduplication.stats.unique} unique, ${deduplication.stats.duplicates} duplicates`);
      
      if (deduplication.stats.duplicates > 0) {
        warnings.push(`${deduplication.stats.duplicates} duplicate events were filtered`);
      }
      
      fixtures = deduplication.unique;
    } else {
      console.log('2️⃣  Skipping deduplication (odds updates are always new)');
      deduplication = {
        unique: fixtures,
        duplicates: [],
        stats: { total: fixtures.length, unique: fixtures.length, duplicates: 0 },
      };
    }

    if (fixtures.length === 0) {
      warnings.push('No new data to process');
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
    // ===== STAGE 3: MAP =====
    console.log('3️⃣  Mapping to internal format...');
    const mapped = mappingService.map(fixtures);

    console.log(`   ✅ ${mapped.events.length} events mapped`);
    console.log(`   ✅ ${mapped.odds.length} odds mapped`);

    const stats = {
      totalInput,
      duplicatesRemoved: deduplication.stats.duplicates,
      validEvents: mapped.events.length,
      totalOdds: mapped.odds.length,
    };

  console.log('\n✨ Pipeline completed');
  console.log(`   Total input: ${stats.totalInput}`);
  console.log(`   Duplicates removed: ${stats.duplicatesRemoved}`);
  console.log(`   Valid events: ${stats.validEvents}`);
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
   * Converts an odds update into "dummy" fixtures for processing
   * Events are placeholders to group odds; the Core already has the real events
   */
  private createFixturesFromOddsUpdate(update: OddsUpdate): Fixture[] {

    const oddsMap = new Map<string, any[]>();
    
    update.odds.forEach((odd) => {
      if (!oddsMap.has(odd.eventId)) {
        oddsMap.set(odd.eventId, []);
      }
      oddsMap.get(odd.eventId)!.push(odd);
    });

    const fixtures: Fixture[] = [];
    
    oddsMap.forEach((odds, eventId) => {
      fixtures.push({
        event: {
          eventId: eventId,
          sport: 'football',
          league: '__ODDS_UPDATE__',
          homeTeam: '__DUMMY__',
          awayTeam: '__DUMMY__',
          scheduledAt: new Date().toISOString(),
          venue: '__DUMMY__',
          status: 'scheduled',
        },
        odds: odds,
      });
    });

    console.log(`   📦 Created ${fixtures.length} containers for odds`);
    return fixtures;
  }

  /**
   * Gets pipeline statistics
   */
  async getStats() {
    return await deduplicationService.getStats();
  }

  /**
   * Clears the deduplication cache
   */
  async clearCache() {
    await deduplicationService.clearAll();
  }
}

export default new PipelineService();
