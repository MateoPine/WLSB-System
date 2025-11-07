import { Odds } from '../types';
import { MatchState, MatchEvent } from './matchStateService';
import { v4 as uuidv4 } from 'uuid';

/**
 * Service to calculate realistic odds based on match state
 * Simulates a professional odds pricing system
 */
export class OddsCalculatorService {
  /**
   * Calculates updated odds for a match based on its state
   */
  calculateOdds(state: MatchState): Odds[] {
    const odds: Odds[] = [];
    const now = new Date().toISOString();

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

    const overUnderOdds = this.calculateOverUnderOdds(state);
    odds.push({
      eventId: state.eventId,
      market: 'over_under',
      selection: overUnderOdds.likelyOutcome,
      odds: overUnderOdds.odds,
      timestamp: now,
    });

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
   * Calculates Match Winner odds based on score and time
   */
  private calculateMatchWinnerOdds(state: MatchState): {
    home: number;
    draw: number;
    away: number;
  } {
    const scoreDiff = state.score.home - state.score.away;
    const timeRemaining = Math.max(0, 90 - state.minute);
    const timeProgress = state.minute / 90;

    let homeProb = 0.4;
    let drawProb = 0.3;
    let awayProb = 0.3;

    if (scoreDiff > 0) {
      // Home winning
      homeProb += scoreDiff * 0.2;
      drawProb -= scoreDiff * 0.1;
      awayProb -= scoreDiff * 0.1;
    } else if (scoreDiff < 0) {
      // Away winning
      awayProb += Math.abs(scoreDiff) * 0.2;
      drawProb -= Math.abs(scoreDiff) * 0.1;
      homeProb -= Math.abs(scoreDiff) * 0.1;
    }

    // Adjust for elapsed time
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

    // Adjust for red cards
    const redCardDiff = state.redCards.home - state.redCards.away;
    if (redCardDiff > 0) {
      // Home at numerical disadvantage
      homeProb -= 0.15 * redCardDiff;
      awayProb += 0.12 * redCardDiff;
    } else if (redCardDiff < 0) {
      // Away at numerical disadvantage
      awayProb -= 0.15 * Math.abs(redCardDiff);
      homeProb += 0.12 * Math.abs(redCardDiff);
    }

    // Adjust for momentum
    if (state.momentum === 'home') {
      homeProb += 0.05;
      awayProb -= 0.03;
    } else if (state.momentum === 'away') {
      awayProb += 0.05;
      homeProb -= 0.03;
    }

    const total = homeProb + drawProb + awayProb;
    homeProb = homeProb / total;
    drawProb = drawProb / total;
    awayProb = awayProb / total;

  const margin = 1.05;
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
   * Calculates Over/Under 2.5 odds
   */
  private calculateOverUnderOdds(state: MatchState): {
    likelyOutcome: 'over_2.5' | 'under_2.5';
    odds: number;
  } {
    const totalGoals = state.score.home + state.score.away;
    const timeProgress = state.minute / 90;
    const timeRemaining = 90 - state.minute;

    const goalsPerMinute = totalGoals / Math.max(state.minute, 1);
    const projectedFinalGoals = goalsPerMinute * 90;

  // Probability of over 2.5 goals
    let overProb = 0.5;

    if (totalGoals >= 3) {
      overProb = 0.95;
    } else if (totalGoals === 2) {
      overProb = 0.5 + (timeRemaining / 90) * 0.3;
    } else if (totalGoals === 1) {
      overProb = 0.4 + (timeRemaining / 90) * 0.2;
    } else {
      overProb = 0.3 + (timeRemaining / 90) * 0.2;
    }

    if (projectedFinalGoals > 2.5) {
      overProb += 0.1;
    }

    const likelyOutcome = overProb > 0.5 ? 'over_2.5' : 'under_2.5';
    const prob = overProb > 0.5 ? overProb : (1 - overProb);

    const odds = this.roundOdds((1 / prob) * 1.05);

    return { likelyOutcome, odds };
  }

  /**
   * Calculates Both Teams To Score odds
   */
  private calculateBothTeamsScoreOdds(state: MatchState): {
    likelyOutcome: 'yes' | 'no';
    odds: number;
  } {
    const homeScored = state.score.home > 0;
    const awayScored = state.score.away > 0;
    const timeProgress = state.minute / 90;

  let yesProb = 0.5;

    if (homeScored && awayScored) {
      yesProb = 0.95;
    } else if (homeScored || awayScored) {
      yesProb = 0.4 + (90 - state.minute) / 90 * 0.4;
    } else {
      yesProb = 0.5 - timeProgress * 0.2;
    }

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
   * Rounds odds to realistic increments
   */
  private roundOdds(odds: number): number {
    // Limits
    odds = Math.max(1.01, Math.min(100, odds));

    // Round to 2 decimals first
    odds = Math.round(odds * 100) / 100;

    // Then snap to common market increments
    if (odds < 2) {
      odds = Math.round(odds * 20) / 20;
    } else if (odds < 5) {
      odds = Math.round(odds * 10) / 10;
    } else {
      odds = Math.round(odds * 2) / 2;
    }

    return odds;
  }

  /**
   * Calculates the impact of a recent match event on odds
   */
  getEventImpact(event: MatchEvent): {
    description: string;
    oddsImpact: 'high' | 'medium' | 'low';
  } {
    const impacts = {
      goal: { description: '⚽ Goal scored', oddsImpact: 'high' as const },
      red_card: { description: '🟥 Red card', oddsImpact: 'high' as const },
      penalty: { description: '🎯 Penalty awarded', oddsImpact: 'medium' as const },
      yellow_card: { description: '🟨 Yellow card', oddsImpact: 'low' as const },
      substitution: { description: '↔️ Substitution', oddsImpact: 'low' as const },
      injury: { description: '🚑 Injury', oddsImpact: 'medium' as const },
    };

    return impacts[event.type] || { description: 'Event', oddsImpact: 'low' };
  }
}

export default new OddsCalculatorService();
