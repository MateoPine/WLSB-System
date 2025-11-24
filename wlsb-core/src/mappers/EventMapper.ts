import Event from '../models/Event';
import Odds from '../models/Odds';
import { EventStatus } from '../types';
import { EventWithOddsDTO } from '../types/dtos';

/**
 * Mapper para convertir entre entidades Event y DTOs
 * 
 * Responsabilidad: Transformación compleja de datos con agregación de odds
 * 
 * Nota: Este mapper está separado (no en event.dto.ts) porque:
 * - Maneja lógica compleja de agregación (Event + Odds)
 * - Tiene múltiples métodos con diferentes estrategias de mapeo
 * - Justifica su propia clase por complejidad
 */
class EventMapper {
  
  /**
   * Convierte una entidad Event (con odds opcional) a EventWithOddsDTO
   */
  toDTO(event: Event, odds?: Odds | null): EventWithOddsDTO {
    return {
      id: event.id,
      externalId: event.external_id,
      homeTeam: event.home_team,
      awayTeam: event.away_team,
      league: event.league,
      status: event.status,
      startTime: event.start_time,
      result: event.status === EventStatus.FINISHED ? {
        home: event.result_home ?? 0,
        away: event.result_away ?? 0
      } : null,
      odds: odds ? {
        home: parseFloat(odds.home.toString()),
        draw: parseFloat(odds.draw.toString()),
        away: parseFloat(odds.away.toString()),
        version: odds.version,
        updatedAt: odds.updated_at
      } : null
    };
  }

  /**
   * Convierte múltiples entidades Event a DTOs
   */
  toDTOList(events: Event[], oddsMap: Map<string, Odds>): EventWithOddsDTO[] {
    return events.map(event => this.toDTO(event, oddsMap.get(event.id)));
  }
}

export default new EventMapper();
