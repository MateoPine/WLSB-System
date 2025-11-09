import { Event } from '../types';

/**
 * Represents the current state of a football match
 */
export interface MatchState {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  minute: number;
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
 * Service that simulates match state in real-time
 * As if we were connected to a real Live Sports Odds (LSO) feed
 */
export class MatchStateService {
  private matchStates: Map<string, MatchState> = new Map();

  /**
   * Initializes the state for a match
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
   * Advances the match minute and simulates events
   */
  advanceMatch(eventId: string): MatchState {
    const state = this.matchStates.get(eventId);
    if (!state) {
      throw new Error(`Match state not found for event ${eventId}`);
    }

    state.minute += 1;

    this.simulateMatchEvents(state);

    this.updateMomentum(state);

    return state;
  }

  /**
   * Simulates match events based on probabilities
   */
  private simulateMatchEvents(state: MatchState): void {
    const random = Math.random();

    // Goal probability: ~3% per minute (roughly 2-3 goals per match)
    if (random < 0.03) {
      const team = this.getTeamByMomentum(state);
      state.score[team]++;
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'goal',
        team,
        description: `⚽ GOAL by ${team === 'home' ? state.homeTeam : state.awayTeam}!`,
        impactLevel: 'high',
      });

      state.momentum = team;
      return;
    }

    // Red card probability: ~1% per minute
    if (random > 0.97 && random < 0.98) {
      const team = Math.random() < 0.5 ? 'home' : 'away';
      state.redCards[team]++;
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'red_card',
        team,
        description: `🟥 RED CARD for ${team === 'home' ? state.homeTeam : state.awayTeam}`,
        impactLevel: 'high',
      });

      state.momentum = team === 'home' ? 'away' : 'home';
      return;
    }

    // Penalty probability: ~0.5% per minute
    if (random > 0.985 && random < 0.99) {
      const team = this.getTeamByMomentum(state);
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'penalty',
        team,
        description: `🎯 PENALTY for ${team === 'home' ? state.homeTeam : state.awayTeam}`,
        impactLevel: 'medium',
      });
      return;
    }

    // Yellow card probability: ~5% per minute
    if (random > 0.95 && random < 0.98) {
      const team = Math.random() < 0.5 ? 'home' : 'away';
      
      state.matchEvents.push({
        minute: state.minute,
        type: 'yellow_card',
        team,
        description: `🟨 Yellow card`,
        impactLevel: 'low',
      });
    }
  }

  /**
   * Gets the most likely scoring team based on momentum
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
   * Updates momentum based on the match state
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

    // Random momentum change (15% probability)
    if (Math.random() < 0.15) {
      const options: ('home' | 'neutral' | 'away')[] = ['home', 'neutral', 'away'];
      state.momentum = options[Math.floor(Math.random() * 3)];
    }
  }

  /**
   * Gets the current state for a match
   */
  getMatchState(eventId: string): MatchState | undefined {
    return this.matchStates.get(eventId);
  }

  /**
   * Checks if a match is "live" (in play)
   */
  isMatchLive(event: Event): boolean {
    const now = new Date();
    const startTime = new Date(event.scheduledAt);
    const endTime = new Date(startTime.getTime() + 110 * 60 * 1000); // +110 min

    return startTime <= now && now <= endTime;
  }

  /**
   * Calculates the current minute of the match
   */
  calculateCurrentMinute(event: Event): number {
    const now = new Date();
    const startTime = new Date(event.scheduledAt);
    const elapsedMs = now.getTime() - startTime.getTime();
    const elapsedMinutes = Math.floor(elapsedMs / 60000);

    return Math.min(elapsedMinutes, 95);
  }

  /**
   * Gets recent events (last N minutes)
   */
  getRecentEvents(state: MatchState, minutes: number = 5): MatchEvent[] {
    return state.matchEvents.filter(
      (event) => state.minute - event.minute <= minutes
    );
  }
}

export default new MatchStateService();
