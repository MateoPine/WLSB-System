import { v4 as uuidv4 } from 'uuid';
import { Fixture } from '../types/Fixture';
import { InternalEvent, InternalOdds } from '../types/InternalTypes';

/**
 * Service to map Generator fixtures into the internal format
 */
export class MappingService {
  /**
   * Maps fixtures into internal format
   */
  map(fixtures: Fixture[]): {
    events: InternalEvent[];
    odds: InternalOdds[];
  } {
    const events: InternalEvent[] = [];
    const odds: InternalOdds[] = [];

    fixtures.forEach((fixture) => {
      if (!this.isDummyEvent(fixture.event)) {
        const internalEvent = this.mapEvent(fixture);
        events.push(internalEvent);
      }

      const internalOdds = this.mapOdds(fixture);
      odds.push(...internalOdds);
    });

    return { events, odds };
  }

  /**
   * Checks whether an event is a dummy container (used for odds updates)
   */
  private isDummyEvent(event: any): boolean {
    return event.league === '__ODDS_UPDATE__' || 
           event.homeTeam === '__DUMMY__' ||
           event.awayTeam === '__DUMMY__';
  }

  /**
   * Maps a single fixture event to InternalEvent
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
   * Maps odds from a fixture to InternalOdds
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
   * Maps a single event (useful for unit processing)
   */
  mapSingleEvent(fixture: Fixture): InternalEvent {
    return this.mapEvent(fixture);
  }

  /**
   * Maps single odds entries (useful for unit processing)
   */
  mapSingleOdds(fixture: Fixture): InternalOdds[] {
    return this.mapOdds(fixture);
  }
}

export default new MappingService();
