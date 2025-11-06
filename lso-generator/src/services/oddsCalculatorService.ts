import { Odds } from '../types';
import { MatchState, MatchEvent } from './matchStateService';
import { v4 as uuidv4 } from 'uuid';

/**
 * Servicio para calcular odds realistas basado en el estado del partido
 * Simula un sistema profesional de pricing de odds
 */
export class OddsCalculatorService {
  /**
   * Calcula odds actualizados para un partido basado en su estado
   */
  calculateOdds(state: MatchState): Odds[] {
    const odds: Odds[] = [];
    const now = new Date().toISOString();

    // 1. Match Winner (1X2)
    const matchWinnerOdds = this.calculateMatchWinnerOdds(state);
    odds.push(
      {
        eventId: state.eventId,
        market: 'match_winner',
        selection: 'home',
        odds: matchWinnerOdds.home,
        timestamp: now,
      },
      {
        eventId: state.eventId,
        market: 'match_winner',
        selection: 'draw',
        odds: matchWinnerOdds.draw,
        timestamp: now,
      },
      {
        eventId: state.eventId,
        market: 'match_winner',
        selection: 'away',
        odds: matchWinnerOdds.away,
        timestamp: now,
      }
    );

    // 2. Over/Under 2.5
    const overUnderOdds = this.calculateOverUnderOdds(state);
    odds.push({
      eventId: state.eventId,
      market: 'over_under',
      selection: overUnderOdds.likelyOutcome,
      odds: overUnderOdds.odds,
      timestamp: now,
    });

    // 3. Both Teams Score
    const btsOdds = this.calculateBothTeamsScoreOdds(state);
    odds.push({
      eventId: state.eventId,
      market: 'both_teams_score',
      selection: btsOdds.likelyOutcome,
      odds: btsOdds.odds,
      timestamp: now,
    });

    return odds;
  }

  /**
   * Calcula odds de Match Winner basado en marcador y tiempo
   */
  private calculateMatchWinnerOdds(state: MatchState): {
    home: number;
    draw: number;
    away: number;
  } {
    const scoreDiff = state.score.home - state.score.away;
    const timeRemaining = Math.max(0, 90 - state.minute);
    const timeProgress = state.minute / 90;

    // Odds base (sin marcador)
    let homeProb = 0.4;
    let drawProb = 0.3;
    let awayProb = 0.3;

    // Ajustar por marcador actual
    if (scoreDiff > 0) {
      // Home ganando
      homeProb += scoreDiff * 0.2;
      drawProb -= scoreDiff * 0.1;
      awayProb -= scoreDiff * 0.1;
    } else if (scoreDiff < 0) {
      // Away ganando
      awayProb += Math.abs(scoreDiff) * 0.2;
      drawProb -= Math.abs(scoreDiff) * 0.1;
      homeProb -= Math.abs(scoreDiff) * 0.1;
    }

    // Ajustar por tiempo transcurrido (menos tiempo = menos probable remontada)
    if (scoreDiff !== 0 && timeProgress > 0.7) {
      const winner = scoreDiff > 0 ? 'home' : 'away';
      if (winner === 'home') {
        homeProb += 0.15 * (timeProgress - 0.7);
        awayProb -= 0.15 * (timeProgress - 0.7);
      } else {
        awayProb += 0.15 * (timeProgress - 0.7);
        homeProb -= 0.15 * (timeProgress - 0.7);
      }
    }

    // Ajustar por tarjetas rojas
    const redCardDiff = state.redCards.home - state.redCards.away;
    if (redCardDiff > 0) {
      // Home con desventaja numérica
      homeProb -= 0.15 * redCardDiff;
      awayProb += 0.12 * redCardDiff;
    } else if (redCardDiff < 0) {
      // Away con desventaja numérica
      awayProb -= 0.15 * Math.abs(redCardDiff);
      homeProb += 0.12 * Math.abs(redCardDiff);
    }

    // Ajustar por momentum
    if (state.momentum === 'home') {
      homeProb += 0.05;
      awayProb -= 0.03;
    } else if (state.momentum === 'away') {
      awayProb += 0.05;
      homeProb -= 0.03;
    }

    // Normalizar para que sumen ~100% (+ margen de la casa 5%)
    const total = homeProb + drawProb + awayProb;
    homeProb = homeProb / total;
    drawProb = drawProb / total;
    awayProb = awayProb / total;

    // Convertir probabilidades a odds (con margen)
    const margin = 1.05; // 5% margen de la casa
    const homeOdds = this.roundOdds((1 / homeProb) * margin);
    const drawOdds = this.roundOdds((1 / drawProb) * margin);
    const awayOdds = this.roundOdds((1 / awayProb) * margin);

    return {
      home: homeOdds,
      draw: drawOdds,
      away: awayOdds,
    };
  }

  /**
   * Calcula odds de Over/Under 2.5 goles
   */
  private calculateOverUnderOdds(state: MatchState): {
    likelyOutcome: 'over_2.5' | 'under_2.5';
    odds: number;
  } {
    const totalGoals = state.score.home + state.score.away;
    const timeProgress = state.minute / 90;
    const timeRemaining = 90 - state.minute;

    // Proyectar goles finales
    const goalsPerMinute = totalGoals / Math.max(state.minute, 1);
    const projectedFinalGoals = goalsPerMinute * 90;

    // Probabilidad de over 2.5
    let overProb = 0.5;

    // Si ya hay 3+ goles, over es casi seguro
    if (totalGoals >= 3) {
      overProb = 0.95;
    } else if (totalGoals === 2) {
      // Con 2 goles, depende del tiempo restante
      overProb = 0.5 + (timeRemaining / 90) * 0.3;
    } else if (totalGoals === 1) {
      overProb = 0.4 + (timeRemaining / 90) * 0.2;
    } else {
      // Sin goles
      overProb = 0.3 + (timeRemaining / 90) * 0.2;
    }

    // Ajustar por proyección
    if (projectedFinalGoals > 2.5) {
      overProb += 0.1;
    }

    // Determinar outcome más probable
    const likelyOutcome = overProb > 0.5 ? 'over_2.5' : 'under_2.5';
    const prob = overProb > 0.5 ? overProb : (1 - overProb);

    const odds = this.roundOdds((1 / prob) * 1.05);

    return { likelyOutcome, odds };
  }

  /**
   * Calcula odds de Both Teams to Score
   */
  private calculateBothTeamsScoreOdds(state: MatchState): {
    likelyOutcome: 'yes' | 'no';
    odds: number;
  } {
    const homeScored = state.score.home > 0;
    const awayScored = state.score.away > 0;
    const timeProgress = state.minute / 90;

    let yesProb = 0.5;

    // Si ambos ya marcaron
    if (homeScored && awayScored) {
      yesProb = 0.95;
    }
    // Si uno marcó
    else if (homeScored || awayScored) {
      yesProb = 0.4 + (90 - state.minute) / 90 * 0.4;
    }
    // Si ninguno marcó
    else {
      yesProb = 0.5 - timeProgress * 0.2;
    }

    // Ajustar por tarjetas rojas (más difícil marcar)
    if (state.redCards.home > 0 && !homeScored) {
      yesProb -= 0.15;
    }
    if (state.redCards.away > 0 && !awayScored) {
      yesProb -= 0.15;
    }

    const likelyOutcome = yesProb > 0.5 ? 'yes' : 'no';
    const prob = yesProb > 0.5 ? yesProb : (1 - yesProb);

    const odds = this.roundOdds((1 / prob) * 1.05);

    return { likelyOutcome, odds };
  }

  /**
   * Redondea odds a valores realistas
   */
  private roundOdds(odds: number): number {
    // Límites
    odds = Math.max(1.01, Math.min(100, odds));

    // Redondear a 2 decimales
    odds = Math.round(odds * 100) / 100;

    // Ajustar a valores "bonitos" de casas de apuestas
    if (odds < 2) {
      odds = Math.round(odds * 20) / 20; // 0.05 steps
    } else if (odds < 5) {
      odds = Math.round(odds * 10) / 10; // 0.1 steps
    } else {
      odds = Math.round(odds * 2) / 2; // 0.5 steps
    }

    return odds;
  }

  /**
   * Calcula el impacto de un evento reciente en los odds
   */
  getEventImpact(event: MatchEvent): {
    description: string;
    oddsImpact: 'high' | 'medium' | 'low';
  } {
    const impacts = {
      goal: { description: '⚽ GOL marcado', oddsImpact: 'high' as const },
      red_card: { description: '🟥 Tarjeta roja', oddsImpact: 'high' as const },
      penalty: { description: '🎯 Penalty otorgado', oddsImpact: 'medium' as const },
      yellow_card: { description: '🟨 Tarjeta amarilla', oddsImpact: 'low' as const },
      substitution: { description: '↔️ Cambio', oddsImpact: 'low' as const },
      injury: { description: '🚑 Lesión', oddsImpact: 'medium' as const },
    };

    return impacts[event.type] || { description: 'Evento', oddsImpact: 'low' };
  }
}

export default new OddsCalculatorService();
