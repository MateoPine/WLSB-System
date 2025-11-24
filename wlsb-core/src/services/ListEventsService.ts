import EventRepository from '../repositories/EventRepository';
import OddsRepository from '../repositories/OddsRepository';
import { EventStatus } from '../types';
import { IListEventsInput, IListEventsOutput } from '../types/dtos';
import EventMapper from '../mappers/EventMapper';

/**
 * Service para listar eventos
 * Responsabilidad: Orquestar la obtención y presentación de eventos
 */
class ListEventsService {
  /**
   * Lista eventos con sus odds
   * @param input - Filtros opcionales (status)
   * @returns Lista de eventos con odds
   */
  async execute(input: IListEventsInput = {}): Promise<IListEventsOutput> {
    const { status } = input;
    
    // 1. Obtener eventos según el filtro
    const events = await this.getEventsByStatus(status);
    
    // 2. Obtener odds para todos los eventos
    const eventIds = events.map(e => e.id);
    const oddsList = await OddsRepository.findByEventIds(eventIds);
    
    // Crear mapa de odds por eventId para acceso eficiente
    const oddsMap = new Map(oddsList.map(odds => [odds.event_id, odds]));
    
    // 3. Mapear a DTOs
    const eventsWithOdds = EventMapper.toDTOList(events, oddsMap);
    
    return {
      success: true,
      count: eventsWithOdds.length,
      events: eventsWithOdds
    };
  }
  
  private async getEventsByStatus(status?: 'live' | 'upcoming' | 'finished') {
    if (status === 'live') {
      return await EventRepository.findLiveEvents();
    } else if (status === 'upcoming') {
      return await EventRepository.findUpcoming();
    } else if (status === 'finished') {
      return await EventRepository.findByStatus(EventStatus.FINISHED);
    } else {
      return await EventRepository.findAll();
    }
  }
}

// Named export - mejor práctica en TypeScript
export { ListEventsService };
