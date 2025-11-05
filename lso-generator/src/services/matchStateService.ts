import { Event } from '../types';

/**
 * Representa el estado actual de un partido de fútbol
 */
export interface MatchState {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  minute: number; // Minuto actual (0-90+)
  score: {
    home: number;
    away: number;
  };
  matchEvents: MatchEvent[];
  momentum: 'home' | 'neutral' | 'away';
  redCards: {
    home: number;
    away: number;
  };
}

export interface MatchEvent {
  minute: number;
  type: 'goal' | 'red_card' | 'yellow_card' | 'penalty' | 'substitution' | 'injury';
  team: 'home' | 'away';
  description: string;
  impactLevel: 'high' | 'medium' | 'low';
}

/**
 * Servicio que simula el estado de partidos en tiempo real
 * Como si estuviéramos conectados a un LSO real
 */
export class MatchStateService {
  private matchStates: Map<string, MatchState> = new Map();

  /**
   * Inicializa el estado de un partido
   */
  initializeMatch(event: Event): MatchState {
    const state: MatchState = {
      eventId: event.eventId,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      minute: 0,
      score: { home: 0, away: 0 },
      matchEvents: [],
      momentum: 'neutral',
      redCards: { home: 0, away: 0 },
    };

    this.matchStates.set(event.eventId, state);
    return state;
  }

  /**
   * Avanza el minuto del partido y simula eventos
   */
  advanceMatch(eventId: string): MatchState {
    const state = this.matchStates.get(eventId);
    if (!state) {
      throw new Error(`Match state not found for event ${eventId}`);
    }

    // Avanzar 1 minuto
    state.minute += 1;

    // Simular eventos del partido
    this.simulateMatchEvents(state);

    // Actualizar momentum
    this.updateMomentum(state);

    return state;
  }

  /**
   * Simula eventos del partido basado en probabilidades
   */
  private simulateMatchEvents(state: MatchState): void {
    const random = Math.random();

    // Probabilidad de gol: ~3% por minuto (2-3 goles por partido)
    if (random < 0.03) {
      const team = this.getTeamByMomentum(state);
      state.score[team]++;
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'goal',
        team,
        description: `⚽ GOL de ${team === 'home' ? state.homeTeam : state.awayTeam}!`,
        impactLevel: 'high',
      });

      // El momentum cambia después de un gol
      state.momentum = team;
      return;
    }

    // Probabilidad de tarjeta roja: ~1% por minuto
    if (random > 0.97 && random < 0.98) {
      const team = Math.random() < 0.5 ? 'home' : 'away';
      state.redCards[team]++;
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'red_card',
        team,
        description: `🟥 TARJETA ROJA para ${team === 'home' ? state.homeTeam : state.awayTeam}`,
        impactLevel: 'high',
      });

      // Tarjeta roja cambia momentum al equipo contrario
      state.momentum = team === 'home' ? 'away' : 'home';
      return;
    }

    // Probabilidad de penalty: ~0.5% por minuto
    if (random > 0.985 && random < 0.99) {
      const team = this.getTeamByMomentum(state);
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'penalty',
        team,
        description: `🎯 PENALTY para ${team === 'home' ? state.homeTeam : state.awayTeam}`,
        impactLevel: 'medium',
      });
      return;
    }

    // Probabilidad de tarjeta amarilla: ~5% por minuto
    if (random > 0.95 && random < 0.98) {
      const team = Math.random() < 0.5 ? 'home' : 'away';
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'yellow_card',
        team,
        description: `🟨 Tarjeta amarilla`,
        impactLevel: 'low',
      });
    }
  }

  /**
   * Obtiene el equipo más probable de marcar basado en momentum
   */
  private getTeamByMomentum(state: MatchState): 'home' | 'away' {
    if (state.momentum === 'neutral') {
      return Math.random() < 0.5 ? 'home' : 'away';
    }

    // 70% probabilidad al equipo con momentum
    const favoredTeam = state.momentum as 'home' | 'away';
    return Math.random() < 0.7 ? favoredTeam : (favoredTeam === 'home' ? 'away' : 'home');
  }

  /**
   * Actualiza el momentum basado en el estado del partido
   */
  private updateMomentum(state: MatchState): void {
    const scoreDiff = state.score.home - state.score.away;

    // Si hay diferencia de 2+ goles, el equipo ganador tiene momentum
    if (scoreDiff >= 2) {
      state.momentum = 'home';
    } else if (scoreDiff <= -2) {
      state.momentum = 'away';
    }

    // Si hay ventaja numérica (tarjetas rojas), el otro equipo tiene momentum
    const redCardDiff = state.redCards.home - state.redCards.away;
    if (redCardDiff >= 1) {
      state.momentum = 'away';
    } else if (redCardDiff <= -1) {
      state.momentum = 'home';
    }

    // Cambio aleatorio de momentum (15% probabilidad)
    if (Math.random() < 0.15) {
      const options: ('home' | 'neutral' | 'away')[] = ['home', 'neutral', 'away'];
      state.momentum = options[Math.floor(Math.random() * 3)];
    }
  }

  /**
   * Obtiene el estado actual de un partido
   */
  getMatchState(eventId: string): MatchState | undefined {
    return this.matchStates.get(eventId);
  }

  /**
   * Verifica si un partido está "live" (en juego)
   */
  isMatchLive(event: Event): boolean {
    const now = new Date();
    const startTime = new Date(event.scheduledAt);
    const endTime = new Date(startTime.getTime() + 110 * 60 * 1000); // +110 min

    return startTime <= now && now <= endTime;
  }

  /**
   * Calcula el minuto actual del partido
   */
  calculateCurrentMinute(event: Event): number {
    const now = new Date();
    const startTime = new Date(event.scheduledAt);
    const elapsedMs = now.getTime() - startTime.getTime();
    const elapsedMinutes = Math.floor(elapsedMs / 60000);

    // Limitar a 90 minutos + tiempo extra
    return Math.min(elapsedMinutes, 95);
  }

  /**
   * Obtiene eventos recientes (últimos 5 minutos)
   */
  getRecentEvents(state: MatchState, minutes: number = 5): MatchEvent[] {
    return state.matchEvents.filter(
      (event) => state.minute - event.minute <= minutes
    );
  }
}

export default new MatchStateService();
