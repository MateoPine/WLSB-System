import { sequelize } from '../config/database';
import EventRepository from '../repositories/EventRepository';
import BetRepository from '../repositories/BetRepository';
import WalletRepository from '../repositories/WalletRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import { BetOption, EventStatus } from '../types';
import auditPayloadBuilder from '../builders/auditPayloadBuilder';

/**
 * Input para establecer resultado de un evento
 */
interface SetResultInput {
  eventId: string;
  homeGoals: number;
  awayGoals: number;
}

/**
 * Output del servicio SetResult
 */
interface SetResultOutput {
  success: boolean;
  message: string;
  result: {
    eventId: string;
    homeGoals: number;
    awayGoals: number;
    winningOption: BetOption;
    totalBets: number;
    winningBets: number;
    losingBets: number;
    totalStaked: number;
    totalPaidOut: number;
    operatorProfitLoss: number;
  };
}

/**
 * Service para establecer el resultado de un evento
 * Responsabilidades:
 * - Actualizar resultado del evento
 * - Calcular ganadores
 * - Pagar a ganadores (actualizar wallets)
 * - Calcular P&L del operador
 * - Publicar eventos de auditoría
 */
class SetResultService {

  async execute(input: SetResultInput): Promise<SetResultOutput> {
    // Validar entrada
    this.validateInput(input);

    const { eventId, homeGoals, awayGoals } = input;

    // Determinar opción ganadora basada en el resultado
    const winningOption = this.determineWinningOption(homeGoals, awayGoals);

    // Inicializar métricas
    let totalBets = 0;
    let winningBets = 0;
    let losingBets = 0;
    let totalStaked = 0;
    let totalPaidOut = 0;

    // Ejecutar todo en una transacción ACID
    await sequelize.transaction(async (t) => {
      // 1. Verificar que el evento existe y está en estado válido
      const event = await EventRepository.findById(eventId);
      if (!event) {
        throw new Error('Event not found');
      }

      // Permitir establecer resultado si está LIVE o FINISHED (para correcciones)
      if (event.status !== EventStatus.LIVE && event.status !== EventStatus.FINISHED) {
        throw new Error(`Cannot set result for event with status: ${event.status}`);
      }

      // 2. Actualizar resultado del evento
      await EventRepository.setResult(eventId, homeGoals, awayGoals, t);

      // 3. Obtener todas las apuestas pendientes del evento
      const pendingBets = await BetRepository.findPendingBetsByEvent(eventId);
      totalBets = pendingBets.length;

      // 4. Procesar cada apuesta (calcular ganadores y actualizar wallets)
      for (const bet of pendingBets) {
        const betAmount = parseFloat(bet.amount.toString());
        const potentialWin = parseFloat(bet.potential_win.toString());

        totalStaked += betAmount;

        if (bet.option === winningOption) {
          // Apuesta ganadora
          winningBets++;
          totalPaidOut += potentialWin;

          // Actualizar status de la apuesta a 'won'
          await BetRepository.updateStatus(bet.id, 'won', t);

          // Pagar al ganador: incrementar wallet con potential_win
          await WalletRepository.incrementBalance(bet.user_id, potentialWin, t);

          // Registrar en outbox para auditoría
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

          // Notificación para el usuario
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
          // Apuesta perdedora
          losingBets++;

          // Actualizar status de la apuesta a 'lost'
          await BetRepository.updateStatus(bet.id, 'lost', t);

          // Registrar en outbox para auditoría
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

      // 5. Calcular rentabilidad del operador (P&L)
      const operatorProfitLoss = totalStaked - totalPaidOut;

      // 6. Publicar evento de resultado establecido a outbox para auditoría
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

      // 7. Publicar reporte de rentabilidad a notification-service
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

    // Retornar resultado con métricas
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
   * Determina la opción ganadora basada en los goles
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
   * Valida la entrada del servicio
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
