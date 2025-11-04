import { GeminiClient } from '../clients/geminiClient';
import { WeeklyFixtures } from '../types';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Servicio principal para generar fixtures de fútbol
 */
export class FixtureGeneratorService {
  private client: GeminiClient;
  private outputDir: string;

  constructor(apiKey: string, outputDir: string = './generated') {
    console.log(`🚀 Inicializando FixtureGeneratorService con Gemini`);
    this.client = new GeminiClient(apiKey);
    this.outputDir = outputDir;
  }

  /**
   * Genera fixtures semanales usando Gemini
   */
  async generateWeeklyFixtures(eventsCount: number = 20): Promise<WeeklyFixtures> {
    console.log(`\n⚽ Generando ${eventsCount} partidos de fútbol...`);
    
    const startTime = Date.now();
    const fixtures = await this.client.generateWeeklyFixtures(eventsCount);
    const duration = Date.now() - startTime;

    console.log(`\n✅ Generación completada en ${(duration / 1000).toFixed(2)}s`);
    console.log(`📊 Partidos generados: ${fixtures.fixtures.length}`);
    console.log(`📅 Semana: ${new Date(fixtures.weekStart).toLocaleDateString()} - ${new Date(fixtures.weekEnd).toLocaleDateString()}`);

    // Mostrar resumen por liga
    const leagueCounts = this.getLeaguesSummary(fixtures);
    console.log('\n🏆 Distribución por liga:');
    Object.entries(leagueCounts).forEach(([league, count]) => {
      console.log(`   ${league}: ${count} partidos`);
    });

    return fixtures;
  }

  /**
   * Guarda fixtures en un archivo JSON
   */
  async saveFixtures(fixtures: WeeklyFixtures): Promise<string> {
    // Crear directorio si no existe
    await fs.mkdir(this.outputDir, { recursive: true });

    // Nombre del archivo basado en timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('.')[0];
    const filename = `fixtures-${timestamp}.json`;
    const filepath = path.join(this.outputDir, filename);

    // Guardar JSON con formato legible
    await fs.writeFile(
      filepath, 
      JSON.stringify(fixtures, null, 2), 
      'utf-8'
    );

    console.log(`\n💾 Fixtures guardados en: ${filepath}`);
    
    // Mostrar tamaño del archivo
    const stats = await fs.stat(filepath);
    console.log(`📦 Tamaño del archivo: ${(stats.size / 1024).toFixed(2)} KB`);
    
    return filepath;
  }

  /**
   * Genera y guarda fixtures en un solo paso
   */
  async generateAndSave(eventsCount: number = 20): Promise<{ fixtures: WeeklyFixtures; filepath: string }> {
    const fixtures = await this.generateWeeklyFixtures(eventsCount);
    const filepath = await this.saveFixtures(fixtures);

    return { fixtures, filepath };
  }

  /**
   * Valida fixtures generados
   */
  validateFixtures(fixtures: WeeklyFixtures): { valid: boolean; errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validar cantidad de eventos
    if (fixtures.fixtures.length === 0) {
      errors.push('No se generaron fixtures');
      return { valid: false, errors, warnings };
    }

    // Validar cada fixture
    fixtures.fixtures.forEach((fixture, index) => {
      const eventId = fixture.event.eventId;

      // Verificar que sea fútbol
      if (fixture.event.sport !== 'football') {
        errors.push(`Fixture ${index} (${eventId}): NO es fútbol (sport: ${fixture.event.sport})`);
      }

      // Verificar que tenga al menos 3 odds (idealmente 5)
      if (fixture.odds.length < 3) {
        errors.push(`Fixture ${index} (${eventId}): tiene menos de 3 mercados de odds`);
      }

      if (fixture.odds.length < 5) {
        warnings.push(`Fixture ${index} (${eventId}): tiene solo ${fixture.odds.length} odds (idealmente 5)`);
      }

      // Validar rango de odds
      fixture.odds.forEach((odd) => {
        if (odd.odds < 1.01 || odd.odds > 100) {
          errors.push(`Odds inválido ${odd.odds} para evento ${eventId}, mercado ${odd.market}`);
        }
        
        // Warning si odds muy bajos o muy altos
        if (odd.odds < 1.10) {
          warnings.push(`Odds muy bajo (${odd.odds}) para ${eventId} - ${odd.market}/${odd.selection}`);
        }
        if (odd.odds > 50) {
          warnings.push(`Odds muy alto (${odd.odds}) para ${eventId} - ${odd.market}/${odd.selection}`);
        }
      });

      // Verificar que el evento ID de cada odd coincida con el evento
      fixture.odds.forEach((odd) => {
        if (odd.eventId !== eventId) {
          errors.push(`Odd con eventId ${odd.eventId} no coincide con evento ${eventId}`);
        }
      });

      // Validar que scheduledAt es futuro
      const scheduledDate = new Date(fixture.event.scheduledAt);
      const now = new Date();
      
      if (scheduledDate < now) {
        errors.push(`Evento ${eventId} programado en el pasado: ${fixture.event.scheduledAt}`);
      }

      // Validar que está dentro de la semana
      const weekStart = new Date(fixtures.weekStart);
      const weekEnd = new Date(fixtures.weekEnd);
      
      if (scheduledDate < weekStart || scheduledDate > weekEnd) {
        warnings.push(`Evento ${eventId} fuera del rango semanal`);
      }
    });

    // Verificar UUIDs únicos
    const eventIds = fixtures.fixtures.map(f => f.event.eventId);
    const uniqueIds = new Set(eventIds);
    
    if (uniqueIds.size !== eventIds.length) {
      errors.push(`Se encontraron eventIds duplicados`);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Obtiene resumen de fixtures por liga
   */
  private getLeaguesSummary(fixtures: WeeklyFixtures): Record<string, number> {
    return fixtures.fixtures.reduce((acc, fixture) => {
      const league = fixture.event.league;
      acc[league] = (acc[league] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  /**
   * Obtiene estadísticas de odds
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
