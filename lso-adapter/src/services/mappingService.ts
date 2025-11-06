import { v4 as uuidv4 } from 'uuid';
import { Fixture, InternalEvent, InternalOdds } from '../types';

/**
 * Servicio para mapear fixtures del Generator al formato interno
 */
export class MappingService {
  /**
   * Mapea fixtures a formato interno
   */
  map(fixtures: Fixture[]): {
    events: InternalEvent[];
    odds: InternalOdds[];
  } {
    const events: InternalEvent[] = [];
    const odds: InternalOdds[] = [];

    fixtures.forEach((fixture) => {
      // Solo mapear evento si NO es dummy (odds updates no tienen eventos reales)
      if (!this.isDummyEvent(fixture.event)) {
        const internalEvent = this.mapEvent(fixture);
        events.push(internalEvent);
      }

      // Siempre mapear odds
      const internalOdds = this.mapOdds(fixture);
      odds.push(...internalOdds);
    });

    return { events, odds };
  }

  /**
   * Verifica si un evento es dummy (contenedor de odds update)
   */
  private isDummyEvent(event: any): boolean {
    return event.league === '__ODDS_UPDATE__' || 
           event.homeTeam === '__DUMMY__' ||
           event.awayTeam === '__DUMMY__';
  }

  /**
   * Mapea un evento individual
   */
  private mapEvent(fixture: Fixture): InternalEvent {
    return {
      id: fixture.event.eventId,
      sport: fixture.event.sport,
      league: fixture.event.league,
      homeTeam: fixture.event.homeTeam,
      awayTeam: fixture.event.awayTeam,
      startTime: fixture.event.scheduledAt,
      venue: fixture.event.venue,
      status: fixture.event.status,
      source: 'lso-generator',
      processedAt: new Date().toISOString(),
    };
  }

  /**
   * Mapea odds de un fixture
   */
  private mapOdds(fixture: Fixture): InternalOdds[] {
    return fixture.odds.map((odd) => ({
      id: uuidv4(),
      eventId: odd.eventId,
      market: odd.market,
      selection: odd.selection,
      odds: odd.odds,
      timestamp: odd.timestamp,
    }));
  }

  /**
   * Mapea un evento individual (útil para procesamiento unitario)
   */
  mapSingleEvent(fixture: Fixture): InternalEvent {
    return this.mapEvent(fixture);
  }

  /**
   * Mapea odds individuales (útil para procesamiento unitario)
   */
  mapSingleOdds(fixture: Fixture): InternalOdds[] {
    return this.mapOdds(fixture);
  }
}

export default new MappingService();
