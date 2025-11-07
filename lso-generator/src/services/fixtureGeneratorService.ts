import { GeminiClient } from '../clients/geminiClient';
import { WeeklyFixtures } from '../types';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Main service to generate fixtures
 */
export class FixtureGeneratorService {
  private client: GeminiClient;
  private outputDir: string;

  constructor(apiKey: string, outputDir: string = './generated') {
    console.log(`🚀 Initializing FixtureGeneratorService`);
    this.client = new GeminiClient(apiKey);
    this.outputDir = outputDir;
  }

  /**
   * Generate weekly fixtures using Gemini
   */
  async generateWeeklyFixtures(eventsCount: number = 20): Promise<WeeklyFixtures> {
    console.log(`\n⚽ Generating ${eventsCount} football matches...`);
    
    const startTime = Date.now();
    const fixtures = await this.client.generateWeeklyFixtures(eventsCount);
    const duration = Date.now() - startTime;

    console.log(`\n✅ Generation completed in ${(duration / 1000).toFixed(2)}s`);
    console.log(`📊 Matches generated: ${fixtures.fixtures.length}`);
    console.log(`📅 Week: ${new Date(fixtures.weekStart).toLocaleDateString()} - ${new Date(fixtures.weekEnd).toLocaleDateString()}`);

    // Show summary by league
    const leagueCounts = this.getLeaguesSummary(fixtures);
    console.log('\n🏆 League distribution:');
    Object.entries(leagueCounts).forEach(([league, count]) => {
      console.log(`   ${league}: ${count} matches`);
    });

    return fixtures;
  }

  /**
   * Save fixtures to a JSON file
   */
  async saveFixtures(fixtures: WeeklyFixtures): Promise<string> {
    
    await fs.mkdir(this.outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('.')[0];
    const filename = `fixtures-${timestamp}.json`;
    const filepath = path.join(this.outputDir, filename);

    await fs.writeFile(
      filepath, 
      JSON.stringify(fixtures, null, 2), 
      'utf-8'
    );

    console.log(`\n💾 Fixtures saved to: ${filepath}`);
    
    return filepath;
  }

  /**
   * Generate and save fixtures in a single step
   */
  async generateAndSave(eventsCount: number = 20): Promise<{ fixtures: WeeklyFixtures; filepath: string }> {
    const fixtures = await this.generateWeeklyFixtures(eventsCount);
    const filepath = await this.saveFixtures(fixtures);

    return { fixtures, filepath };
  }

  /**
   * Validate generated fixtures
   */
  validateFixtures(fixtures: WeeklyFixtures): { valid: boolean; errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (fixtures.fixtures.length === 0) {
      errors.push('No fixtures were generated');
      return { valid: false, errors, warnings };
    }

    fixtures.fixtures.forEach((fixture, index) => {
      const eventId = fixture.event.eventId;

      if (fixture.event.sport !== 'football') {
        errors.push(`Fixture ${index} (${eventId}): NOT football (sport: ${fixture.event.sport})`);
      }

      if (fixture.odds.length < 3) {
        errors.push(`Fixture ${index} (${eventId}): has less than 3 odds markets`);
      }

      if (fixture.odds.length < 5) {
        warnings.push(`Fixture ${index} (${eventId}): has only ${fixture.odds.length} odds (ideally 5)`);
      }

      fixture.odds.forEach((odd) => {
        if (odd.odds < 1.01 || odd.odds > 100) {
          errors.push(`Invalid odds ${odd.odds} for event ${eventId}, market ${odd.market}`);
        }
        
        if (odd.odds < 1.10) {
          warnings.push(`Odds too low (${odd.odds}) for ${eventId} - ${odd.market}/${odd.selection}`);
        }
        if (odd.odds > 50) {
          warnings.push(`Odds too high (${odd.odds}) for ${eventId} - ${odd.market}/${odd.selection}`);
        }
      });

      fixture.odds.forEach((odd) => {
        if (odd.eventId !== eventId) {
          errors.push(`Odd with eventId ${odd.eventId} does not match event ${eventId}`);
        }
      });

      const scheduledDate = new Date(fixture.event.scheduledAt);
      const now = new Date();
      
      if (scheduledDate < now) {
        errors.push(`Event ${eventId} scheduled in the past: ${fixture.event.scheduledAt}`);
      }

      const weekStart = new Date(fixtures.weekStart);
      const weekEnd = new Date(fixtures.weekEnd);
      
      if (scheduledDate < weekStart || scheduledDate > weekEnd) {
        warnings.push(`Event ${eventId} outside weekly range`);
      }
    });

    const eventIds = fixtures.fixtures.map(f => f.event.eventId);
    const uniqueIds = new Set(eventIds);
    
    if (uniqueIds.size !== eventIds.length) {
      errors.push(`Duplicate eventIds found`);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Get fixtures summary by league
   */
  private getLeaguesSummary(fixtures: WeeklyFixtures): Record<string, number> {
    return fixtures.fixtures.reduce((acc, fixture) => {
      const league = fixture.event.league;
      acc[league] = (acc[league] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  /**
   * Get odds statistics
   */
  getOddsStatistics(fixtures: WeeklyFixtures) {
    const allOdds = fixtures.fixtures.flatMap(f => f.odds.map(o => o.odds));
    
    return {
      total: allOdds.length,
      min: Math.min(...allOdds),
      max: Math.max(...allOdds),
      avg: allOdds.reduce((a, b) => a + b, 0) / allOdds.length,
      median: this.getMedian(allOdds),
    };
  }

  private getMedian(numbers: number[]): number {
    const sorted = [...numbers].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }
}
