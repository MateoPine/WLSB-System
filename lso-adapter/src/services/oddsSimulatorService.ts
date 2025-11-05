import { InternalOdds, InternalEvent } from '../types';
import { v4 as uuidv4 } from 'uuid';

/**
 * Simulador de actualizaciones de odds
 * Simula cambios realistas basados en "eventos del partido"
 */
export class OddsSimulatorService {
  private variationPercent: number;

  constructor() {
    this.variationPercent = parseInt(
      process.env.ODDS_VARIATION_PERCENT || '15',
      10
    );
  }

  /**
   * Simula actualización de odds para un evento
   * Genera variación aleatoria realista
   */
  simulateOddsUpdate(originalOdd: InternalOdds): InternalOdds {
    // Variación: ±variationPercent% (default: ±15%)
    const variation = (Math.random() - 0.5) * 2 * (this.variationPercent / 100);
    
    let newOdds = originalOdd.odds * (1 + variation);

    // Límites realistas
    newOdds = Math.max(1.01, Math.min(100, newOdds));

    // Redondear a 2 decimales
    newOdds = Math.round(newOdds * 100) / 100;

    return {
      id: uuidv4(), // Nuevo ID para el odd actualizado
      eventId: originalOdd.eventId,
      market: originalOdd.market,
      selection: originalOdd.selection,
      odds: newOdds,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Simula actualización de todos los odds de un evento
   */
  simulateEventOddsUpdate(odds: InternalOdds[]): InternalOdds[] {
    return odds.map((odd) => this.simulateOddsUpdate(odd));
  }

  /**
   * Simula "eventos del partido" que causan cambios de odds
   * Ej: gol, tarjeta roja, penalti, etc.
   */
  simulateMatchEvent(): {
    eventType: string;
    description: string;
    oddsImpact: 'high' | 'medium' | 'low';
  } | null {
    const random = Math.random();

    // 20% de probabilidad de evento
    if (random > 0.2) {
      return null;
    }

    const events = [
      {
        eventType: 'goal',
        description: 'Gol anotado',
        oddsImpact: 'high' as const,
      },
      {
        eventType: 'red_card',
        description: 'Tarjeta roja',
        oddsImpact: 'high' as const,
      },
      {
        eventType: 'penalty',
        description: 'Penalti otorgado',
        oddsImpact: 'medium' as const,
      },
      {
        eventType: 'injury',
        description: 'Lesión de jugador clave',
        oddsImpact: 'medium' as const,
      },
      {
        eventType: 'near_miss',
        description: 'Oportunidad clara',
        oddsImpact: 'low' as const,
      },
      {
        eventType: 'substitution',
        description: 'Cambio táctico',
        oddsImpact: 'low' as const,
      },
    ];

    const randomEvent = events[Math.floor(Math.random() * events.length)];
    return randomEvent;
  }

  /**
   * Ajusta odds basado en el tipo de evento del partido
   */
  adjustOddsForMatchEvent(
    odd: InternalOdds,
    matchEvent: {
      eventType: string;
      oddsImpact: 'high' | 'medium' | 'low';
    }
  ): InternalOdds {
    let impactMultiplier = 1.0;

    switch (matchEvent.oddsImpact) {
      case 'high':
        impactMultiplier = 1.3; // ±30%
        break;
      case 'medium':
        impactMultiplier = 1.15; // ±15%
        break;
      case 'low':
        impactMultiplier = 1.05; // ±5%
        break;
    }

    const variation =
      (Math.random() - 0.5) * 2 * (this.variationPercent / 100) * impactMultiplier;
    
    let newOdds = odd.odds * (1 + variation);
    newOdds = Math.max(1.01, Math.min(100, newOdds));
    newOdds = Math.round(newOdds * 100) / 100;

    return {
      id: uuidv4(),
      eventId: odd.eventId,
      market: odd.market,
      selection: odd.selection,
      odds: newOdds,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Simula si un evento está "live" (en juego)
   * Solo los eventos live deberían tener actualizaciones de odds
   */
  isEventLive(event: InternalEvent): boolean {
    const now = new Date();
    const startTime = new Date(event.startTime);
    const endTime = new Date(startTime.getTime() + 110 * 60 * 1000); // +110 min

    // El evento está live si:
    // - Ya comenzó (startTime < now)
    // - Aún no terminó (now < endTime)
    return startTime < now && now < endTime;
  }

  /**
   * Filtra eventos que están actualmente en juego
   */
  getLiveEvents(events: InternalEvent[]): InternalEvent[] {
    return events.filter((event) => this.isEventLive(event));
  }

  /**
   * Obtiene estadísticas del simulador
   */
  getSimulatorStats() {
    return {
      variationPercent: this.variationPercent,
      supportedMarkets: ['match_winner', 'over_under', 'both_teams_score'],
      oddsRange: { min: 1.01, max: 100 },
    };
  }
}

export default new OddsSimulatorService();
