import { sequelize } from '../config/database';
import EventRepository from '../repositories/EventRepository';
import BetRepository from '../repositories/BetRepository';
import WalletRepository from '../repositories/WalletRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import { BetOption, EventStatus } from '../types';
import auditPayloadBuilder from '../builders/auditPayloadBuilder';
import { SetResultInput, SetResultOutput } from '../types/dtos/setResult.dto';

/**
 * Service to set the result of an event
 * Responsibilities:
 * - Update event result
 * - Calculate winners
 * - Pay winners (update wallets)
 * - Calculate operator P&L
 * - Publish audit events
 */
class SetResultService {

  async execute(input: SetResultInput): Promise<SetResultOutput> {
    // Validate input
    this.validateInput(input);

    const { eventId, homeGoals, awayGoals } = input;

    // Determine winning option based on the result
    const winningOption = this.determineWinningOption(homeGoals, awayGoals);

    // Initialize metrics
    let totalBets = 0;
    let winningBets = 0;
    let losingBets = 0;
    let totalStaked = 0;
    let totalPaidOut = 0;

    // Execute everything in an ACID transaction
    await sequelize.transaction(async (t) => {
      // 1. Verify that the event exists and is in a valid state
      const event = await EventRepository.findById(eventId);
      if (!event) {
        throw new Error('Event not found');
      }

      // Allow setting result if LIVE or FINISHED (for corrections)
      if (event.status !== EventStatus.LIVE && event.status !== EventStatus.FINISHED) {
        throw new Error(`Cannot set result for event with status: ${event.status}`);
      }

      // 2. Update event result
      await EventRepository.setResult(eventId, homeGoals, awayGoals, t);

      // 3. Get all pending bets for the event
      const pendingBets = await BetRepository.findPendingBetsByEvent(eventId);
      totalBets = pendingBets.length;

      // 4. Process each bet (calculate winners and update wallets)
      for (const bet of pendingBets) {
        const betAmount = parseFloat(bet.amount.toString());
        const potentialWin = parseFloat(bet.potential_win.toString());

        totalStaked += betAmount;

        if (bet.option === winningOption) {
          // Winning bet
          winningBets++;
          totalPaidOut += potentialWin;

          // Update bet status to 'won'
          await BetRepository.updateStatus(bet.id, 'won', t);

          // Pay winner: increment wallet with potential_win
          await WalletRepository.incrementBalance(bet.user_id, potentialWin, t);

          // Register in outbox for audit
          await OutboxRepository.create({
            aggregateId: bet.id,
            eventType: 'audit.bet.won',
            payload: auditPayloadBuilder.buildBetWonPayload({
              betId: bet.id,
              userId: bet.user_id,
              eventId: bet.event_id,
              option: bet.option,
              amount: betAmount,
              oddValue: parseFloat(bet.odd_value.toString()),
              payout: potentialWin,
              homeGoals,
              awayGoals,
              winningOption
            })
          }, t);

          // Notification for the user
          await OutboxRepository.create({
            aggregateId: bet.id,
            eventType: 'notification.bet.won',
            payload: {
              betId: bet.id,
              userId: bet.user_id,
              eventName: `${event.home_team} vs ${event.away_team}`,
              result: `${homeGoals}-${awayGoals}`,
              payout: potentialWin,
              timestamp: new Date().toISOString()
            }
          }, t);

        } else {
          // Losing bet
          losingBets++;

          // Update bet status to 'lost'
          await BetRepository.updateStatus(bet.id, 'lost', t);

          // Register in outbox for audit
          await OutboxRepository.create({
            aggregateId: bet.id,
            eventType: 'audit.bet.lost',
            payload: auditPayloadBuilder.buildBetLostPayload({
              betId: bet.id,
              userId: bet.user_id,
              eventId: bet.event_id,
              option: bet.option,
              amount: betAmount,
              oddValue: parseFloat(bet.odd_value.toString()),
              homeGoals,
              awayGoals,
              winningOption
            })
          }, t);
        }
      }

      // 5. Calculate operator profitability (P&L)
      const operatorProfitLoss = totalStaked - totalPaidOut;

      // 6. Publish result set event to outbox for audit
      await OutboxRepository.create({
        aggregateId: eventId,
        eventType: 'audit.result.set',
        payload: {
          eventId,
          eventName: `${event.home_team} vs ${event.away_team}`,
          league: event.league,
          homeGoals,
          awayGoals,
          winningOption,
          metrics: {
            totalBets,
            winningBets,
            losingBets,
            totalStaked,
            totalPaidOut,
            operatorProfitLoss
          },
          timestamp: new Date().toISOString()
        }
      }, t);

      // 7. Publish profitability report to notification-service
      await OutboxRepository.create({
        aggregateId: eventId,
        eventType: 'notification.profitability.report',
        payload: {
          event: {
            id: eventId,
            externalId: event.external_id,
            homeTeam: event.home_team,
            awayTeam: event.away_team,
            league: event.league,
            startTime: event.start_time.toISOString(),
            result: {
              home: homeGoals,
              away: awayGoals
            },
            winningOption
          },
          metrics: {
            totalBets,
            winningBets,
            losingBets,
            totalStaked,
            totalPaidOut,
            profitability: operatorProfitLoss,
            profitMargin: totalStaked > 0 ? ((operatorProfitLoss / totalStaked) * 100).toFixed(2) : '0.00'
          },
          timestamp: new Date().toISOString()
        }
      }, t);
    });

    // Return result with metrics
    return {
      success: true,
      message: 'Event result set successfully',
      result: {
        eventId,
        homeGoals,
        awayGoals,
        winningOption,
        totalBets,
        winningBets,
        losingBets,
        totalStaked,
        totalPaidOut,
        operatorProfitLoss: totalStaked - totalPaidOut
      }
    };
  }

  /**
   * Determine the winning option based on goals
   */
  private determineWinningOption(homeGoals: number, awayGoals: number): BetOption {
    if (homeGoals > awayGoals) {
      return BetOption.HOME;
    } else if (awayGoals > homeGoals) {
      return BetOption.AWAY;
    } else {
      return BetOption.DRAW;
    }
  }

  /**
   * Validate service input
   */
  private validateInput(input: SetResultInput): void {
    const { eventId, homeGoals, awayGoals } = input;

    if (!eventId || typeof eventId !== 'string') {
      throw new Error('Event ID is required and must be a string');
    }

    if (typeof homeGoals !== 'number' || homeGoals < 0 || !Number.isInteger(homeGoals)) {
      throw new Error('Home goals must be a non-negative integer');
    }

    if (typeof awayGoals !== 'number' || awayGoals < 0 || !Number.isInteger(awayGoals)) {
      throw new Error('Away goals must be a non-negative integer');
    }
  }
}

// Named export
export { SetResultService, SetResultInput, SetResultOutput };
